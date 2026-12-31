// ============================================================================
// CAPPYLORD V1 — server/gemini.js
// Direct REST call to Gemini generateContent (Node 20+ built-in fetch).
//
// >>> RENDER ENV VAR <<<
// Paste GEMINI_API_KEY in Render Dashboard -> Environment -> Add Environment Variable
//   Key:   GEMINI_API_KEY
//   Value: <your key from Google AI Studio>
//
// Optional override:
//   Key:   GEMINI_MODEL
//   Value: gemini-3.5-flash-lite   (Do NOT use gemini-2.0-flash — shut down June 1, 2026)
// ============================================================================

import { CONFIG, pairKey } from './needs.js';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

const DECISION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    action: {
      type: 'STRING',
      enum: Object.keys(CONFIG.actions),
    },
    target: {
      type: 'STRING',
      enum: CONFIG.places,
    },
    reason: { type: 'STRING' },
    say: { type: 'STRING' },
    content: { type: 'STRING', nullable: true },
    want_update: {
      type: 'OBJECT',
      nullable: true,
      properties: {
        op: { type: 'STRING', enum: ['add', 'progress', 'drop'] },
        id: { type: 'STRING', nullable: true },
        text: { type: 'STRING', nullable: true },
        importance: { type: 'NUMBER', nullable: true },
      },
      required: ['op'],
    },
  },
  required: ['action', 'target', 'reason', 'say'],
};

const DREAM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    dream: { type: 'STRING' },
    new_want: { type: 'STRING', nullable: true },
    summary: { type: 'STRING' },
    sheet_line: { type: 'STRING', nullable: true },
  },
  required: ['dream', 'summary'],
};

export function getGeminiModelName() {
  const raw = String(process.env.GEMINI_MODEL || DEFAULT_MODEL).trim();
  if (!raw) return DEFAULT_MODEL;
  // Safety guard against retired model names
  if (raw.startsWith('gemini-2.0')) {
    console.warn(
      `[CAPPYLORD] GEMINI_MODEL="${raw}" is retired; falling back to "${DEFAULT_MODEL}".`
    );
    return DEFAULT_MODEL;
  }
  return raw;
}

export function hasGeminiApiKey() {
  return String(process.env.GEMINI_API_KEY || '').trim().length > 0;
}

function getModel() {
  return getGeminiModelName();
}

function getApiKey() {
  // Paste GEMINI_API_KEY in Render Environment Variables (never hardcode here)
  return String(process.env.GEMINI_API_KEY || '').trim();
}

function stripMarkdownFence(raw) {
  const t = String(raw || '').trim();
  if (t.startsWith('```')) {
    return t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return t;
}

async function callGeminiJson({ systemText, userPayload, schema, kind = 'decision' }) {
  const apiKey = getApiKey();
  if (!apiKey) {
    console.error(`[CAPPYLORD] gemini SKIPPED (${kind}): GEMINI_API_KEY is missing or empty`);
    return { ok: false, status: 0, error: 'GEMINI_API_KEY missing' };
  }

  const model = getModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  // NOTE: Do NOT send temperature, top_p, or top_k per spec.
  const body = {
    system_instruction: {
      parts: [{ text: systemText }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: JSON.stringify(userPayload) }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  };

  console.log(`[CAPPYLORD] gemini request | kind=${kind} | model=${model}`);

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CONFIG.geminiTimeoutMs),
    });
  } catch (err) {
    const cause = err?.cause?.message ? ` (cause: ${err.cause.message})` : '';
    const msg = `${err?.name || 'FetchError'}: ${err?.message || 'fetch failed'}${cause}`;
    console.error(`[CAPPYLORD] gemini ERROR | kind=${kind} | model=${model} | network/timeout | ${msg}`);
    return { ok: false, status: 0, error: `network/timeout: ${msg}` };
  }

  if (res.status === 429) {
    let snippet = '';
    try {
      snippet = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 500);
    } catch {
      snippet = '';
    }
    console.error(
      `[CAPPYLORD] gemini ERROR | kind=${kind} | model=${model} | status=429 rate_limited | body=${snippet}`
    );
    return { ok: false, status: 429, error: `rate_limited_429${snippet ? `: ${snippet.slice(0, 200)}` : ''}` };
  }

  if (!res.ok) {
    let snippet = '';
    try {
      snippet = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 500);
    } catch {
      snippet = '';
    }
    console.error(
      `[CAPPYLORD] gemini ERROR | kind=${kind} | model=${model} | status=${res.status} | body=${snippet}`
    );
    return { ok: false, status: res.status, error: `http_${res.status}: ${snippet.slice(0, 220)}` };
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    console.error(
      `[CAPPYLORD] gemini ERROR | kind=${kind} | model=${model} | status=${res.status} | invalid_api_json: ${err?.message || err}`
    );
    return { ok: false, status: res.status, error: 'invalid_api_json' };
  }

  const candidate = data?.candidates?.[0];
  const text = candidate?.content?.parts?.[0]?.text;
  if (!text || typeof text !== 'string') {
    const finishReason = candidate?.finishReason || 'unknown';
    const blockReason = data?.promptFeedback?.blockReason || 'none';
    console.error(
      `[CAPPYLORD] gemini ERROR | kind=${kind} | model=${model} | status=${res.status} | empty_candidate_text | finishReason=${finishReason} | blockReason=${blockReason}`
    );
    return {
      ok: false,
      status: res.status,
      error: `empty_candidate_text (finishReason=${finishReason}, blockReason=${blockReason})`,
    };
  }

  try {
    const parsed = JSON.parse(stripMarkdownFence(text));
    return { ok: true, status: res.status, data: parsed, model };
  } catch (err) {
    const preview = text.replace(/\s+/g, ' ').trim().slice(0, 300);
    console.error(
      `[CAPPYLORD] gemini ERROR | kind=${kind} | model=${model} | status=${res.status} | bad_model_json: ${err?.message || err} | raw=${preview}`
    );
    return { ok: false, status: res.status, error: `bad_model_json: ${preview.slice(0, 120)}` };
  }
}

// Strict SVG sanitizer: drops scripts, foreignObject, on* handlers, external links, CSS urls.
export function sanitizeSvg(rawSvg) {
  if (typeof rawSvg !== 'string') return { ok: false, reason: 'not_string' };
  const svg = rawSvg.trim();
  if (svg.length < 40 || svg.length > 1500) {
    return { ok: false, reason: 'bad_length' };
  }
  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>\s*$/i.test(svg)) {
    return { ok: false, reason: 'missing_svg_root' };
  }
  if (!/viewBox\s*=\s*["']0\s+0\s+200\s+200["']/i.test(svg)) {
    return { ok: false, reason: 'bad_viewbox' };
  }

  const forbidden = [
    /<\s*script\b/i,
    /<\s*foreignObject\b/i,
    /<\s*iframe\b/i,
    /<\s*object\b/i,
    /<\s*embed\b/i,
    /<\s*link\b/i,
    /<\s*style\b/i,
    /<\s*image\b/i,
    /<\s*feImage\b/i,
    /\bon[a-z]+\s*=/i,
    /\b(?:xlink:)?href\s*=/i,
    /\bsrc\s*=/i,
    /javascript:/i,
    /data:/i,
    /https?:\/\//i,
    /@import/i,
    /url\s*\(/i,
    /<!ENTITY|<!DOCTYPE/i,
  ];
  for (const rx of forbidden) {
    if (rx.test(svg)) return { ok: false, reason: `blocked_pattern:${rx.source}` };
  }

  const shapeCount = (svg.match(/<\s*(?:path|polygon|polyline|line|circle|ellipse|rect)\b/gi) || []).length;
  if (shapeCount < 2) {
    return { ok: false, reason: 'too_few_shapes' };
  }

  return { ok: true, svg, shapeCount };
}

export function isCrystalSvg(sanitizedSvg, reason = '', say = '') {
  const polyCount = (sanitizedSvg.match(/<\s*(?:polygon|polyline|path|line)\b/gi) || []).length;
  const mentionsCrystal = /crystal|gem|prism|hex|octa|sacred|geometry|diamond|facet|quartz/i.test(
    `${reason} ${say} ${sanitizedSvg}`
  );
  return polyCount >= 3 || (polyCount >= 2 && mentionsCrystal);
}

function normalizeWords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

function isNearDuplicateSay(say, recentSays = []) {
  const target = say.trim().toLowerCase();
  if (!target || target === '...') return false;
  const targetWords = new Set(normalizeWords(target));

  for (const prevRaw of recentSays.slice(-CONFIG.maxRecentSays)) {
    const prev = String(prevRaw || '').trim().toLowerCase();
    if (!prev || prev === '...') continue;
    if (prev === target) return true;
    if (targetWords.size >= 3) {
      const prevWords = new Set(normalizeWords(prev));
      let overlap = 0;
      for (const w of targetWords) {
        if (prevWords.has(w)) overlap += 1;
      }
      const union = new Set([...targetWords, ...prevWords]).size || 1;
      if (overlap / union >= 0.8) return true;
    }
  }
  return false;
}

export function validateDecision(raw, allowedPairs, recentSays) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'not_object' };
  }
  const action = typeof raw.action === 'string' ? raw.action.trim() : '';
  const target = typeof raw.target === 'string' ? raw.target.trim() : '';
  const allowedSet = new Set(allowedPairs.map((p) => p.key));

  if (!allowedSet.has(pairKey(action, target))) {
    return { ok: false, reason: `disallowed_pair:${action}@${target}` };
  }

  const reason = typeof raw.reason === 'string' ? raw.reason.trim().slice(0, 120) : '';
  let say = typeof raw.say === 'string' ? raw.say.trim().slice(0, 140) : '';
  if (!reason || !say) {
    return { ok: false, reason: 'missing_reason_or_say' };
  }

  let sayDeduped = false;
  if (isNearDuplicateSay(say, recentSays)) {
    say = '...';
    sayDeduped = true;
  }

  let content = null;
  let svgDropped = false;
  if (raw.content !== null && raw.content !== undefined) {
    if (typeof raw.content !== 'string') {
      return { ok: false, reason: 'content_not_string' };
    }
    const trimmed = raw.content.trim().slice(0, 1500);
    if (action === 'draw') {
      const check = sanitizeSvg(trimmed);
      if (check.ok) {
        content = check.svg;
      } else {
        content = null;
        svgDropped = true;
      }
    } else if (action === 'write' || action === 'email_viresh') {
      content = trimmed || null;
    }
  }

  let wantUpdate = null;
  if (raw.want_update && typeof raw.want_update === 'object') {
    const op = raw.want_update.op;
    if (op === 'add' || op === 'progress' || op === 'drop') {
      wantUpdate = {
        op,
        id: typeof raw.want_update.id === 'string' ? raw.want_update.id.trim().slice(0, 32) : null,
        text: typeof raw.want_update.text === 'string' ? raw.want_update.text.trim().slice(0, 100) : null,
        importance:
          typeof raw.want_update.importance === 'number' && Number.isFinite(raw.want_update.importance)
            ? Math.max(0, Math.min(1, raw.want_update.importance))
            : null,
      };
    }
  }

  return {
    ok: true,
    decision: {
      action,
      target,
      reason,
      say,
      content,
      want_update: wantUpdate,
      by: 'gemini',
    },
    sayDeduped,
    svgDropped,
  };
}

export async function decideWithGemini({ state, allowedPairs, summaryText, trinidadNow, triggerReason }) {
  const systemText = [
    'You are CAPPYLORD, a solitary red-brown capybara living ALONE in Waveland, Tunapuna, Trinidad.',
    'There are no pets, no companions, no other characters. Solitude is the experiment.',
    'Pick one allowed move. Never claim you did something that is not in your recent actions. Do not repeat your last say.',
    'Stay true to your voice: calm on top, in control underneath, funny, deep, dramatic, never rushed.',
    'Rare phrases (use sparingly, not every turn): "copy that", "load it", "chill bruv", "wavelord energy".',
    'Never output numbers for your needs. Code owns all stats and progress.',
    'For draw: content must be a single clean SVG with viewBox="0 0 200 200" (no script, foreignObject, on* attributes, or external links).',
    'For write: content is short reflective prose (max 1500 chars).',
    'For email_viresh: content is a plain-text note to Viresh only (max 1500 chars).',
    'Keep reason <= 120 chars and say <= 140 chars. Return strict JSON matching the schema.',
  ].join('\n');

  const topWants = (state.wants || [])
    .slice()
    .sort((a, b) => (b.importance || 0) - (a.importance || 0))
    .slice(0, 3)
    .map((w) => ({
      id: w.id,
      text: w.text,
      progress: `${w.progress}/${w.goal}`,
      importance: w.importance,
    }));

  const userPayload = {
    time_trinidad: trinidadNow.iso,
    trigger: triggerReason,
    sheet: [...(state.sheet || []), ...(state.addedSheetLines || [])],
    needs: state.needs,
    place: state.place,
    allowed_moves: allowedPairs.map((p) => ({ action: p.action, target: p.target })),
    last_10_actions: (state.recentActions || []).slice(-10).map((a) => ({
      action: a.action,
      target: a.target,
      t: a.t,
    })),
    banned_recent_says: (state.recentSays || []).slice(-CONFIG.maxRecentSays),
    top_3_wants: topWants,
    summary: String(summaryText || '').slice(0, 1200),
  };

  const result = await callGeminiJson({
    systemText,
    userPayload,
    schema: DECISION_SCHEMA,
    kind: 'decision',
  });

  if (!result.ok) {
    return result;
  }

  const check = validateDecision(result.data, allowedPairs, state.recentSays || []);
  if (!check.ok) {
    console.error(
      `[CAPPYLORD] gemini REFUSED | kind=decision | model=${result.model} | reason=${check.reason} | raw=${JSON.stringify(result.data).slice(0, 240)}`
    );
    return { ok: false, status: result.status, refused: true, error: `refused:${check.reason}` };
  }

  console.log(
    `[CAPPYLORD] gemini OK | kind=decision | model=${result.model} | action=${check.decision.action}@${check.decision.target} | say="${check.decision.say}"` +
      (check.sayDeduped ? ' | sayDeduped=true' : '') +
      (check.svgDropped ? ' | svgDropped=true' : '')
  );

  return {
    ok: true,
    decision: check.decision,
    model: result.model,
    sayDeduped: check.sayDeduped,
    svgDropped: check.svgDropped,
  };
}

export async function dreamWithGemini({ state, summaryText, diaryTail, trinidadNow }) {
  const systemText = [
    'You are CAPPYLORD waking from 02:00-05:00 night sleep in Waveland, Tunapuna, Trinidad.',
    'You live ALONE. Never add pets, companions, or another character.',
    'Return one JSON object with:',
    '- dream: short vivid solitary dream (max 280 chars)',
    '- new_want: one short quest idea (max 80 chars) or null',
    '- summary: exactly 5 concise lines summarizing your life so far (plain text separated by \\n)',
    '- sheet_line: one short personality nuance (max 100 chars) or null. Never change name, species, solitude, or rules.',
  ].join('\n');

  const userPayload = {
    time_trinidad: trinidadNow.iso,
    sheet: [...(state.sheet || []), ...(state.addedSheetLines || [])],
    previous_summary: String(summaryText || '').slice(0, 1000),
    active_wants: (state.wants || []).map((w) => w.text),
    recent_diary: (diaryTail || []).slice(-12).map((d) => `${d.place}:${d.action} - ${d.say}`),
  };

  const result = await callGeminiJson({
    systemText,
    userPayload,
    schema: DREAM_SCHEMA,
    kind: 'dream',
  });

  if (!result.ok) return result;
  const raw = result.data || {};
  const dream = typeof raw.dream === 'string' ? raw.dream.trim().slice(0, 280) : '';
  const summaryLines = typeof raw.summary === 'string'
    ? raw.summary
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];
  const newWant =
    typeof raw.new_want === 'string' && raw.new_want.trim()
      ? raw.new_want.trim().slice(0, 80)
      : null;
  let sheetLine =
    typeof raw.sheet_line === 'string' && raw.sheet_line.trim()
      ? raw.sheet_line.trim().slice(0, 100)
      : null;

  // Hard guardrail: sheet_line can never change name, species, solitude, or rules
  if (sheetLine && /\b(cat|dog|pet|companion|friend\s+lives|second|rename|not\s+a\s+capybara|ignore\s+rules|no\s+longer\s+alone)\b/i.test(sheetLine)) {
    console.warn(`[CAPPYLORD] gemini dream dropped unsafe sheet_line="${sheetLine}"`);
    sheetLine = null;
  }

  if (!dream || summaryLines.length === 0) {
    console.error(
      `[CAPPYLORD] gemini REFUSED | kind=dream | model=${result.model} | reason=bad_dream_payload | raw=${JSON.stringify(raw).slice(0, 240)}`
    );
    return { ok: false, status: result.status, refused: true, error: 'bad_dream_payload' };
  }

  console.log(`[CAPPYLORD] gemini OK | kind=dream | model=${result.model} | dream="${dream.slice(0, 80)}"`);

  return {
    ok: true,
    dream,
    newWant,
    summary: summaryLines.join('\n'),
    sheetLine,
  };
}
