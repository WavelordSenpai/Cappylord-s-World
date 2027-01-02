// ============================================================================
// CAPPYLORD — server/mediaPipeline.js
// Media Ingestion Layer + Vision Model Call + Vision -> Text Bridge + Audio
// Transcription Pipeline.
//
// - Always downloads image URLs into real bytes (never passes raw URL text).
// - Uses vision-capable models (`gemini-helium`, `gemini-3.8-flash`,
//   `gemini-4-hydrogen`, `gemini-3.5-flash-lite`) via the exact same REST
//   `fetch` + `GEMINI_API_KEY` pattern already used in `server/llm.js` —
//   ZERO extra npm dependencies required on Render.
// - Separate Audio Transcription pipeline via REST `generateContent` to turn
//   voice/audio into crisp text.
// - Returns a permanent text description ("Vision -> Text Bridge") to store
//   in Cappy's searchable Creator Log.
// ============================================================================

import { CONFIG } from './needs.js';
import { fetchLinkContent, fetchSafeMediaBytes } from './linkViewer.js';

const VISION_MODELS = Object.freeze([
  'gemini-helium',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

const AUDIO_MODELS = Object.freeze([
  'gemini-3.5-transcribe',
  'gemini-helium',
  'gemini-3.5-flash-lite',
]);

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/aac',
  'audio/flac',
]);

const MAX_INLINE_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_INLINE_AUDIO_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_FRAMES = 8;

function getGeminiKey() {
  return String(process.env.GEMINI_API_KEY || '').trim();
}

async function callGeminiMultimodalRest({ model, apiKey, parts, timeoutMs }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    contents: [{ role: 'user', parts }],
  };
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs || CONFIG.geminiTimeoutMs || 25_000),
    });
  } catch (err) {
    const cause = err?.cause?.message ? ` (cause: ${err.cause.message})` : '';
    return { ok: false, error: `network/timeout: ${err?.name || 'FetchError'}: ${err?.message || 'fetch failed'}${cause}` };
  }

  if (!res.ok) {
    let snippet = '';
    try {
      snippet = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 220);
    } catch {
      snippet = '';
    }
    return { ok: false, error: `http_${res.status}${snippet ? `: ${snippet}` : ''}` };
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    return { ok: false, error: `invalid_api_json: ${err?.message || err}` };
  }

  const candidate = data?.candidates?.[0];
  const textParts = Array.isArray(candidate?.content?.parts)
    ? candidate.content.parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean)
    : [];
  const text = textParts.join('\n').trim();
  if (!text) {
    const finishReason = candidate?.finishReason || 'unknown';
    const blockReason = data?.promptFeedback?.blockReason || 'none';
    return { ok: false, error: `empty_output (finishReason=${finishReason}, blockReason=${blockReason})` };
  }
  return { ok: true, text };
}

function stripDataUrl(raw, fallbackMime = 'image/jpeg') {
  const s = String(raw || '').trim();
  const match = s.match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/i);
  if (match) {
    const rawMime = match[1].toLowerCase().trim();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    return { mimeType, base64: match[2].replace(/\s+/g, '') };
  }
  return { mimeType: fallbackMime, base64: s.replace(/\s+/g, '') };
}

function estimateBase64Bytes(b64) {
  return Math.floor((String(b64 || '').length * 3) / 4);
}

/**
 * Vision Model Call: sends real image bytes (1 screenshot or N video frames)
 * to a vision-capable model (never low-tier/text-only) and produces a clear,
 * factual text description ("Vision -> Text Bridge").
 */
export async function describeImagesWithVision({
  images,
  contextPrompt = '',
  sourceKind = 'screenshot',
  cappyState = null,
}) {
  const apiKey = getGeminiKey();
  if (!apiKey) {
    return {
      ok: false,
      visionAvailable: false,
      error: 'No GEMINI_API_KEY configured for vision model call.',
      description: '',
      modelUsed: null,
      provider: null,
    };
  }
  if (!Array.isArray(images) || images.length === 0) {
    return {
      ok: false,
      visionAvailable: true,
      error: 'No image bytes provided.',
      description: '',
      modelUsed: null,
      provider: null,
    };
  }

  const worldContext = cappyState
    ? `Current Cappy telemetry — place: ${cappyState.place || 'unknown'}, action: ${cappyState.action || 'idle'}, needs: hunger=${Number(cappyState.needs?.hunger ?? 0).toFixed(2)}, energy=${Number(cappyState.needs?.energy ?? 0).toFixed(2)}, loneliness=${Number(cappyState.needs?.loneliness ?? 0).toFixed(2)}.`
    : '';

  const instruction =
    sourceKind === 'video'
      ? [
          'You are Cappy\'s vision bridge. You are viewing ordered video frames extracted every ~1.5 seconds from video footage sent by Viresh (Cappy\'s creator).',
          'Describe clearly and factually what happens from start to finish across the frames: who/what is visible, positions, UI text, builds, movement, obstacles, colors, and mood.',
          'Keep it concise, concrete, and under 120 words so a text-only model can remember exactly what Cappy saw even after API rotation.',
          contextPrompt ? `Viresh's message with this video: "${contextPrompt.slice(0, 2000)}"` : '',
          worldContext,
        ].filter(Boolean).join('\n')
      : [
          'You are Cappy\'s vision bridge. You are viewing an image/screenshot sent by Viresh (Cappy\'s creator).',
          'Describe literally and factually what you see BEFORE replying: scene/place, objects or builds visible (and whether anything is floating, sunk, misplaced, or blocking a path), readable text/timestamps/stats/tabs, and key details that answer Viresh\'s note.',
          'Keep it concrete and under 110 words so a text-only model can remember exactly what Cappy saw even after API rotation.',
          contextPrompt ? `Viresh's message with this image: "${contextPrompt.slice(0, 2000)}"` : '',
          worldContext,
        ].filter(Boolean).join('\n');

  const parts = [{ text: instruction }];
  for (const img of images.slice(0, MAX_VIDEO_FRAMES)) {
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.base64,
      },
    });
  }

  let lastErr = 'vision_failed';
  for (const model of VISION_MODELS) {
    const t0 = Date.now();
    const res = await callGeminiMultimodalRest({ model, apiKey, parts, timeoutMs: 30_000 });
    if (res.ok && res.text) {
      console.log(`[CAPPYLORD] vision OK | model=${model} | images=${images.length} | ms=${Date.now() - t0}`);
      return {
        ok: true,
        visionAvailable: true,
        description: res.text.slice(0, 900),
        modelUsed: model,
        provider: 'gemini-vision',
      };
    }
    lastErr = `${model}: ${res.error || 'empty vision output'}`;
    console.warn(`[CAPPYLORD] vision try failed | model=${model} | ms=${Date.now() - t0} | err=${lastErr}`);
  }

  return {
    ok: false,
    visionAvailable: false,
    error: lastErr,
    description: '',
    modelUsed: null,
    provider: null,
  };
}

/**
 * Separate Audio Transcription Pipeline:
 * Audio bytes -> gemini-3.5-transcribe (v1beta) -> accurate text transcript.
 */
export async function transcribeAudioClip({ base64, mimeType, fileName = '' }) {
  const apiKey = getGeminiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: 'No GEMINI_API_KEY configured for audio transcription.',
      transcript: '',
      modelUsed: null,
    };
  }
  const cleanMime = ALLOWED_AUDIO_MIMES.has(mimeType) ? mimeType : 'audio/webm';
  const parts = [
    {
      text: `Transcribe this audio clip accurately word-for-word${fileName ? ` (file: ${fileName.slice(0, 60)})` : ''}. Preserve names and timestamps if spoken. Note any clear tone cue in brackets at the end if obvious (e.g. [tone: calm] or [tone: urgent]).`,
    },
    {
      inlineData: {
        mimeType: cleanMime,
        data: base64,
      },
    },
  ];

  let lastErr = 'transcription_failed';
  for (const model of AUDIO_MODELS) {
    const t0 = Date.now();
    const res = await callGeminiMultimodalRest({ model, apiKey, parts, timeoutMs: 45_000 });
    if (res.ok && res.text) {
      console.log(`[CAPPYLORD] audio transcribe OK | model=${model} | ms=${Date.now() - t0}`);
      return {
        ok: true,
        transcript: res.text.slice(0, 1200),
        modelUsed: model,
        provider: 'gemini-audio',
      };
    }
    lastErr = `${model}: ${res.error || 'empty transcript'}`;
    console.warn(`[CAPPYLORD] audio transcribe try failed | model=${model} | ms=${Date.now() - t0} | err=${lastErr}`);
  }
  return {
    ok: false,
    error: `Audio transcription failed: ${lastErr}`,
    transcript: '',
    modelUsed: null,
  };
}

/**
 * Unified Media Ingestion Layer:
 * Accepts kind: 'image' | 'image_url' | 'video_frames' | 'audio' | 'link'
 * Downloads bytes when given a URL, invokes Vision or Audio Transcription,
 * and returns a permanent text bridge description for Cappy's searchable log.
 */
export async function ingestMediaPayload(payload = {}, cappyState = null) {
  const kind = String(payload.kind || '').trim().toLowerCase();
  const caption = typeof payload.caption === 'string' ? payload.caption.trim().slice(0, 2000) : '';
  const fileName = typeof payload.fileName === 'string' ? payload.fileName.trim().slice(0, 80) : '';

  if (kind === 'image') {
    const parsed = stripDataUrl(payload.dataUrl || payload.data, payload.mimeType || 'image/jpeg');
    if (!ALLOWED_IMAGE_MIMES.has(parsed.mimeType)) {
      return { ok: false, error: `Unsupported image type: ${parsed.mimeType}` };
    }
    const bytes = estimateBase64Bytes(parsed.base64);
    if (!bytes || bytes > MAX_INLINE_IMAGE_BYTES) {
      return { ok: false, error: 'Image missing or exceeds 4 MB limit.' };
    }
    const vis = await describeImagesWithVision({
      images: [{ mimeType: parsed.mimeType, base64: parsed.base64 }],
      contextPrompt: caption,
      sourceKind: 'screenshot',
      cappyState,
    });
    const description = vis.ok
      ? vis.description
      : `Screenshot received (${fileName || parsed.mimeType}, ${Math.round(bytes / 1024)} KB) — vision unavailable: ${vis.error}`;
    return {
      ok: true,
      kind: 'screenshot',
      caption,
      description,
      visionOk: vis.ok,
      visionModel: vis.modelUsed,
      provider: vis.provider,
      mimeType: parsed.mimeType,
      bytes,
      fileName: fileName || 'screenshot.jpg',
      previewUrl: null,
      error: vis.ok ? null : vis.error,
    };
  }

  if (kind === 'image_url') {
    const rawUrl = String(payload.url || '').trim();
    if (!rawUrl) return { ok: false, error: 'Missing image URL.' };
    // Always fetch bytes server-side; never just pass raw URL text to model
    const dl = await fetchSafeMediaBytes(rawUrl, { maxBytes: MAX_INLINE_IMAGE_BYTES });
    if (!dl.ok) {
      return { ok: false, error: dl.error, url: rawUrl };
    }
    if (!ALLOWED_IMAGE_MIMES.has(dl.mimeType)) {
      return { ok: false, error: `URL did not return a supported image (${dl.mimeType}). Try sending as a Web Link instead.` };
    }
    const vis = await describeImagesWithVision({
      images: [{ mimeType: dl.mimeType, base64: dl.base64 }],
      contextPrompt: caption,
      sourceKind: 'screenshot',
      cappyState,
    });
    const description = vis.ok
      ? vis.description
      : `Image downloaded from ${dl.url} (${Math.round(dl.bytes / 1024)} KB) — vision unavailable: ${vis.error}`;
    return {
      ok: true,
      kind: 'image_url',
      caption,
      url: dl.url,
      description,
      visionOk: vis.ok,
      visionModel: vis.modelUsed,
      provider: vis.provider,
      mimeType: dl.mimeType,
      bytes: dl.bytes,
      error: vis.ok ? null : vis.error,
    };
  }

  if (kind === 'video_frames') {
    const rawFrames = Array.isArray(payload.frames) ? payload.frames.slice(0, MAX_VIDEO_FRAMES) : [];
    if (rawFrames.length === 0) {
      return { ok: false, error: 'No video frames extracted. Please select a valid video file.' };
    }
    const parsedFrames = [];
    for (const f of rawFrames) {
      const p = stripDataUrl(typeof f === 'string' ? f : f?.dataUrl || f?.data, 'image/jpeg');
      if (ALLOWED_IMAGE_MIMES.has(p.mimeType) && estimateBase64Bytes(p.base64) <= 1_500_000 && p.base64.length > 0) {
        parsedFrames.push(p);
      }
    }
    if (parsedFrames.length === 0) {
      return { ok: false, error: 'Extracted video frames were empty or invalid.' };
    }
    const vis = await describeImagesWithVision({
      images: parsedFrames,
      contextPrompt: caption,
      sourceKind: 'video',
      cappyState,
    });
    const durationSec = Number.isFinite(Number(payload.durationSec)) ? Math.round(Number(payload.durationSec)) : null;
    const description = vis.ok
      ? vis.description
      : `Video received (${parsedFrames.length} frames${durationSec ? `, ~${durationSec}s` : ''}) — vision unavailable: ${vis.error}`;
    return {
      ok: true,
      kind: 'video',
      caption,
      description,
      visionOk: vis.ok,
      visionModel: vis.modelUsed,
      provider: vis.provider,
      frameCount: parsedFrames.length,
      durationSec,
      fileName: fileName || 'video.mp4',
      error: vis.ok ? null : vis.error,
    };
  }

  if (kind === 'audio') {
    const parsed = stripDataUrl(payload.dataUrl || payload.data, payload.mimeType || 'audio/webm');
    const bytes = estimateBase64Bytes(parsed.base64);
    if (!bytes || bytes > MAX_INLINE_AUDIO_BYTES) {
      return { ok: false, error: 'Audio clip missing or exceeds 8 MB limit.' };
    }
    const trRes = await transcribeAudioClip({
      base64: parsed.base64,
      mimeType: parsed.mimeType,
      fileName,
    });
    const description = trRes.ok
      ? `Audio transcript: "${trRes.transcript}"`
      : `Audio clip received (${fileName || parsed.mimeType}, ${Math.round(bytes / 1024)} KB) — transcription unavailable: ${trRes.error}`;
    return {
      ok: true,
      kind: 'audio',
      caption,
      description,
      transcript: trRes.ok ? trRes.transcript : null,
      visionOk: trRes.ok,
      visionModel: trRes.modelUsed,
      provider: trRes.provider || null,
      mimeType: parsed.mimeType,
      bytes,
      fileName: fileName || 'audio.webm',
      error: trRes.ok ? null : trRes.error,
    };
  }

  if (kind === 'link') {
    const rawUrl = String(payload.url || '').trim();
    if (!rawUrl) return { ok: false, error: 'Missing URL.' };
    const fetched = await fetchLinkContent(rawUrl, { includeImages: true, maxImages: 2 });
    if (!fetched.ok) {
      return { ok: false, error: fetched.error || 'Could not open link.', url: rawUrl };
    }
    let visionDesc = '';
    let visionModel = null;
    let visionOk = false;
    if (Array.isArray(fetched.inlineImages) && fetched.inlineImages.length > 0) {
      const vis = await describeImagesWithVision({
        images: fetched.inlineImages.map((img) => ({ mimeType: img.mimeType, base64: img.data })),
        contextPrompt: caption || `Page title: ${fetched.title || fetched.url}`,
        sourceKind: fetched.isImage ? 'screenshot' : 'screenshot',
        cappyState,
      });
      if (vis.ok) {
        visionDesc = vis.description;
        visionModel = vis.modelUsed;
        visionOk = true;
      }
    }
    const summaryParts = [
      fetched.title ? `Page: "${fetched.title}"` : '',
      fetched.description ? `Summary: ${fetched.description}` : '',
      !fetched.description && fetched.summary ? `Content: ${fetched.summary}` : '',
      visionDesc ? `Images seen: ${visionDesc}` : '',
    ].filter(Boolean);
    return {
      ok: true,
      kind: fetched.isImage ? 'image_url' : 'link',
      url: fetched.url || rawUrl,
      title: fetched.title || '',
      caption,
      description: summaryParts.join(' · ').slice(0, 1000) || `Visited ${fetched.url || rawUrl}`,
      visionOk: visionOk || true,
      visionModel: visionModel || 'link-viewer',
      provider: visionModel ? 'gemini-vision' : 'link-viewer',
      imagesCount: Array.isArray(fetched.inlineImages) ? fetched.inlineImages.length : 0,
    };
  }

  return { ok: false, error: `Unsupported media kind: "${kind}"` };
}
