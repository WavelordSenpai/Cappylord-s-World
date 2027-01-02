// ============================================================================
// CAPPYLORD V1 — server/llm.js
// Dual-provider LLM rotation engine:
//   - Job 1 (unchanged): Gemini rotation across 6 models with GEMINI_API_KEY
//   - Job 2 (added):     Groq fallback/forced provider with GROQ_API_KEY
//                        (llama-3.3-70b-versatile -> llama-3.1-8b-instant)
// No cap, no cooldown, no throttle. Never hardcodes API keys.
// ============================================================================

import { CONFIG } from './needs.js';

export const GEMINI_MODELS = Object.freeze([
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

export const GROQ_MODELS = Object.freeze([
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
]);

export const VALID_PROVIDERS = Object.freeze(['auto', 'gemini', 'groq']);
export const VALID_PROVIDER_MODES = Object.freeze(['auto', 'gemini', 'groq', ...GEMINI_MODELS, ...GROQ_MODELS]);

export function isValidProvider(provider) {
  return typeof provider === 'string' && VALID_PROVIDERS.includes(provider.trim().toLowerCase());
}

export function isValidProviderMode(mode) {
  return typeof mode === 'string' && VALID_PROVIDER_MODES.includes(mode.trim());
}

export function hasGeminiApiKey() {
  return String(process.env.GEMINI_API_KEY || '').trim().length > 0;
}

export function hasGroqApiKey() {
  return String(process.env.GROQ_API_KEY || '').trim().length > 0;
}

function getGeminiApiKey() {
  return String(process.env.GEMINI_API_KEY || '').trim();
}

function getGroqApiKey() {
  return String(process.env.GROQ_API_KEY || '').trim();
}

export function getGeminiModelName() {
  return GEMINI_MODELS[0];
}

export function createInitialProviderStats() {
  return {
    gemini: { calls: 0, ok: 0, errors: 0 },
    groq: { calls: 0, ok: 0, errors: 0 },
  };
}

export function normalizeProviderStats(existing) {
  const base = createInitialProviderStats();
  if (!existing || typeof existing !== 'object') return base;
  for (const p of ['gemini', 'groq']) {
    const prev = existing[p];
    if (!prev || typeof prev !== 'object') continue;
    base[p] = {
      calls: Number(prev.calls) || 0,
      ok: Number(prev.ok) || 0,
      errors: Number(prev.errors) || 0,
    };
  }
  return base;
}

export function createInitialModelStats(date = '') {
  const stats = {};
  for (const model of [...GEMINI_MODELS, ...GROQ_MODELS]) {
    stats[model] = {
      calls: 0,
      ok: 0,
      errors: 0,
      notFoundCount: 0,
      retiredDate: null,
      lastError: null,
      lastUsedAt: null,
      statsDate: date || null,
    };
  }
  return stats;
}

export function normalizeModelStats(existing, date) {
  const base = createInitialModelStats(date);
  if (!existing || typeof existing !== 'object') return base;
  for (const model of [...GEMINI_MODELS, ...GROQ_MODELS]) {
    const prev = existing[model];
    if (!prev || typeof prev !== 'object') continue;
    const sameDay = prev.statsDate === date;
    base[model] = {
      calls: Number(prev.calls) || 0,
      ok: Number(prev.ok) || 0,
      errors: Number(prev.errors) || 0,
      notFoundCount: sameDay ? Number(prev.notFoundCount) || 0 : 0,
      retiredDate: sameDay && prev.retiredDate === date ? date : null,
      lastError: prev.lastError || null,
      lastUsedAt: prev.lastUsedAt || null,
      statsDate: date,
    };
  }
  return base;
}

export function resetDailyModelRetirements(stats, date) {
  const normalized = normalizeModelStats(stats, date);
  for (const model of [...GEMINI_MODELS, ...GROQ_MODELS]) {
    if (normalized[model].statsDate !== date) {
      normalized[model].notFoundCount = 0;
      normalized[model].retiredDate = null;
      normalized[model].statsDate = date;
    }
  }
  return normalized;
}

function stripMarkdownFence(raw) {
  const t = String(raw || '').trim();
  if (t.startsWith('```')) {
    return t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return t;
}

function buildGroqJsonInstruction(kind) {
  if (kind === 'dream') {
    return (
      '\n\nReturn ONLY a valid JSON object with keys: ' +
      'dream (string, max 280 chars), newGoal (string or null), ' +
      'summary (string, up to 5 concise lines separated by \\n), sheetLine (string or null).'
    );
  }
  return (
    '\n\nReturn ONLY a valid JSON object with keys: ' +
    'reflection (string <=160), learned (string|null), curiosityQuestion (string|null), ' +
    'action (string, 2-5 words, never repeat last_action_banned), ' +
    'category (one of: eat, sleep, float, draw, write, read, explore, exercise, play, music, rest, email_viresh), ' +
    'target (one of world_places ids), travelMode ("boat"|"plane"|"train"|null), reason (string <=180), say (string <=800 — full complete reply, never cut off mid-sentence), ' +
    'content (string|null), newInterest (string|null), newLike (string|null), ' +
    'newDislike (string|null), askCreator (string|null), ' +
    'inviteReply ("yes"|"no"|"later"|null), ' +
    'toolCall ({name:string, args:{name,kind,place,mode,connects_to,description,note,meaning,direction,size,terrain,mood,time_of_day,url,id,x,z,rotation,scale,objects}}|null), ' +
    'goalUpdate ({op:"add"|"progress"|"drop", id:string|null, text:string|null, importance:number|null}|null).'
  );
}

async function callSingleGeminiModel({ model, apiKey, systemText, userPayload, schema, kind, inlineImages = [] }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const parts = [{ text: JSON.stringify(userPayload) }];
  if (Array.isArray(inlineImages)) {
    for (const img of inlineImages.slice(0, 2)) {
      if (img && typeof img.mimeType === 'string' && typeof img.data === 'string' && img.data.length > 0) {
        parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
      }
    }
  }

  // NOTE: Do NOT send temperature, top_p, or top_k per spec.
  const body = {
    system_instruction: { parts: [{ text: systemText }] },
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  };

  console.log(`[CAPPYLORD] llm try | provider=gemini | kind=${kind} | model=${model}`);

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
    return { ok: false, status: 0, error: `network/timeout: ${msg}` };
  }

  if (!res.ok) {
    let snippet = '';
    try {
      snippet = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 400);
    } catch {
      snippet = '';
    }
    const label = res.status === 429 ? 'rate_limited_429' : `http_${res.status}`;
    return { ok: false, status: res.status, error: `${label}${snippet ? `: ${snippet.slice(0, 220)}` : ''}` };
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    return { ok: false, status: res.status, error: `invalid_api_json: ${err?.message || err}` };
  }

  const candidate = data?.candidates?.[0];
  const text = candidate?.content?.parts?.[0]?.text;
  if (!text || typeof text !== 'string') {
    const finishReason = candidate?.finishReason || 'unknown';
    const blockReason = data?.promptFeedback?.blockReason || 'none';
    return {
      ok: false,
      status: res.status,
      error: `empty_candidate_text (finishReason=${finishReason}, blockReason=${blockReason})`,
    };
  }

  try {
    const parsed = JSON.parse(stripMarkdownFence(text));
    return { ok: true, status: res.status, data: parsed, model, provider: 'gemini' };
  } catch {
    const preview = text.replace(/\s+/g, ' ').trim().slice(0, 180);
    return { ok: false, status: res.status, error: `bad_model_json: ${preview}` };
  }
}

async function callSingleGroqModel({ model, apiKey, systemText, userPayload, kind }) {
  const url = 'https://api.groq.com/openai/v1/chat/completions';
  const body = {
    model,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemText + buildGroqJsonInstruction(kind) },
      { role: 'user', content: JSON.stringify(userPayload) },
    ],
  };

  console.log(`[CAPPYLORD] llm try | provider=groq | kind=${kind} | model=${model}`);

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CONFIG.geminiTimeoutMs),
    });
  } catch (err) {
    const cause = err?.cause?.message ? ` (cause: ${err.cause.message})` : '';
    const msg = `${err?.name || 'FetchError'}: ${err?.message || 'fetch failed'}${cause}`;
    return { ok: false, status: 0, error: `network/timeout: ${msg}` };
  }

  if (!res.ok) {
    let snippet = '';
    try {
      snippet = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 400);
    } catch {
      snippet = '';
    }
    const label = res.status === 429 ? 'rate_limited_429' : `http_${res.status}`;
    return { ok: false, status: res.status, error: `${label}${snippet ? `: ${snippet.slice(0, 220)}` : ''}` };
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    return { ok: false, status: res.status, error: `invalid_api_json: ${err?.message || err}` };
  }

  const text = data?.choices?.[0]?.message?.content;
  if (!text || typeof text !== 'string') {
    const finishReason = data?.choices?.[0]?.finish_reason || 'unknown';
    return {
      ok: false,
      status: res.status,
      error: `empty_choice_content (finish_reason=${finishReason})`,
    };
  }

  try {
    const parsed = JSON.parse(stripMarkdownFence(text));
    return { ok: true, status: res.status, data: parsed, model, provider: 'groq' };
  } catch {
    const preview = text.replace(/\s+/g, ' ').trim().slice(0, 180);
    return { ok: false, status: res.status, error: `bad_model_json: ${preview}` };
  }
}

/**
 * Call Gemini (Job 1 rotation) and optionally Groq (Job 2) in the same tick.
 * - auto:   try Gemini models in order (Job 1 logic); if ALL fail, try Groq models if GROQ_API_KEY is set.
 * - gemini: try Gemini models only.
 * - groq:   try Groq models only.
 * - specific model string: try that exact model only.
 */
export async function callGeminiWithRotation({
  systemText,
  userPayload,
  schema,
  kind = 'decision',
  providerMode = 'auto',
  modelStats = null,
  providerStats = null,
  trinidadDate = '',
  trinidadIso = '',
  inlineImages = [],
}) {
  const stats = resetDailyModelRetirements(modelStats, trinidadDate);
  const pStats = normalizeProviderStats(providerStats);
  const mode = isValidProviderMode(providerMode) ? providerMode.trim() : 'auto';
  const geminiKey = getGeminiApiKey();
  const groqKey = getGroqApiKey();

  const tryGeminiList = [];
  const tryGroqList = [];

  if (mode === 'auto') {
    if (geminiKey) {
      let gCandidates = GEMINI_MODELS.filter((m) => stats[m].retiredDate !== trinidadDate);
      if (gCandidates.length === 0) {
        console.warn('[CAPPYLORD] llm all Gemini models retired for today — retrying full list');
        for (const m of GEMINI_MODELS) {
          stats[m].retiredDate = null;
          stats[m].notFoundCount = 0;
        }
        gCandidates = [...GEMINI_MODELS];
      }
      tryGeminiList.push(...gCandidates);
    }
    if (groqKey) {
      tryGroqList.push(...GROQ_MODELS);
    }
  } else if (mode === 'gemini') {
    if (geminiKey) {
      let gCandidates = GEMINI_MODELS.filter((m) => stats[m].retiredDate !== trinidadDate);
      if (gCandidates.length === 0) {
        for (const m of GEMINI_MODELS) {
          stats[m].retiredDate = null;
          stats[m].notFoundCount = 0;
        }
        gCandidates = [...GEMINI_MODELS];
      }
      tryGeminiList.push(...gCandidates);
    }
  } else if (mode === 'groq') {
    if (groqKey) {
      tryGroqList.push(...GROQ_MODELS);
    }
  } else if (GEMINI_MODELS.includes(mode)) {
    if (geminiKey) tryGeminiList.push(mode);
  } else if (GROQ_MODELS.includes(mode)) {
    if (groqKey) tryGroqList.push(mode);
  }

  if (tryGeminiList.length === 0 && tryGroqList.length === 0) {
    const missingErr =
      mode === 'groq' || GROQ_MODELS.includes(mode)
        ? 'No GROQ_API_KEY in Render'
        : 'GEMINI_API_KEY missing';
    console.error(`[CAPPYLORD] llm SKIPPED (${kind}): ${missingErr}`);
    return {
      ok: false,
      status: 0,
      error: missingErr,
      attempts: [],
      modelStats: stats,
      providerStats: pStats,
    };
  }

  const attempts = [];
  let lastError = 'all_models_failed';
  let lastStatus = 0;

  // 1) Gemini models (Job 1 rotation logic — untouched)
  for (const model of tryGeminiList) {
    const rec = stats[model];
    rec.calls += 1;
    rec.lastUsedAt = trinidadIso || new Date().toISOString();
    pStats.gemini.calls += 1;

    const res = await callSingleGeminiModel({
      model,
      apiKey: geminiKey,
      systemText,
      userPayload,
      schema,
      kind,
      inlineImages,
    });

    if (res.ok) {
      rec.ok += 1;
      rec.notFoundCount = 0;
      rec.lastError = null;
      pStats.gemini.ok += 1;
      attempts.push({ provider: 'gemini', model, ok: true, status: res.status });
      return {
        ok: true,
        status: res.status,
        data: res.data,
        model,
        provider: 'gemini',
        attempts,
        modelStats: stats,
        providerStats: pStats,
      };
    }

    rec.errors += 1;
    rec.lastError = res.error;
    pStats.gemini.errors += 1;
    lastError = `gemini/${model}: ${res.error}`;
    lastStatus = res.status || 0;
    attempts.push({ provider: 'gemini', model, ok: false, status: res.status || 0, error: res.error });

    if (res.status === 404) {
      rec.notFoundCount += 1;
      if (rec.notFoundCount >= 2) {
        rec.retiredDate = trinidadDate;
        console.warn(
          `[CAPPYLORD] llm RETIRED for today (${trinidadDate}) | provider=gemini | model=${model} | reason=404 x${rec.notFoundCount}`
        );
      }
    }

    console.error(
      `[CAPPYLORD] llm ERROR | provider=gemini | kind=${kind} | model=${model} | status=${res.status || 0} | error=${res.error}`
    );
  }

  // 2) Groq models (same tick fallback when ALL Gemini models fail, or when forced to Groq)
  for (const model of tryGroqList) {
    const rec = stats[model];
    rec.calls += 1;
    rec.lastUsedAt = trinidadIso || new Date().toISOString();
    pStats.groq.calls += 1;

    const res = await callSingleGroqModel({
      model,
      apiKey: groqKey,
      systemText,
      userPayload,
      kind,
    });

    if (res.ok) {
      rec.ok += 1;
      rec.lastError = null;
      pStats.groq.ok += 1;
      attempts.push({ provider: 'groq', model, ok: true, status: res.status });
      return {
        ok: true,
        status: res.status,
        data: res.data,
        model,
        provider: 'groq',
        attempts,
        modelStats: stats,
        providerStats: pStats,
      };
    }

    rec.errors += 1;
    rec.lastError = res.error;
    pStats.groq.errors += 1;
    lastError = `groq/${model}: ${res.error}`;
    lastStatus = res.status || 0;
    attempts.push({ provider: 'groq', model, ok: false, status: res.status || 0, error: res.error });

    console.error(
      `[CAPPYLORD] llm ERROR | provider=groq | kind=${kind} | model=${model} | status=${res.status || 0} | error=${res.error}`
    );
  }

  return {
    ok: false,
    status: lastStatus,
    error: lastError,
    attempts,
    modelStats: stats,
    providerStats: pStats,
  };
}
