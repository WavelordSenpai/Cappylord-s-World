// ============================================================================
// CAPPYLORD V1 — server/llm.js
// Active Seek Multi-Provider LLM Router:
//   STRICT ROTATION ORDER:
//     1. OpenRouter  (OPENROUTER_API_KEY) -> verified HTTP 200 $0 free models (45s timeout, 2-min cooldown on 2 consecutive timeouts)
//     2. Gemini Low  (GEMINI_API_KEY)     -> gemini-3.5-flash-lite, gemini-3.1-flash-lite
//     3. Gemini High (GEMINI_API_KEY)     -> gemini-helium, gemini-3.8-flash, gemini-3.6-flash, gemini-4-hydrogen
//     4. Groq        (GROQ_API_KEY)       -> openai/gpt-oss-120b (hard-trimmed <=5 diary entries, 413 retry once at 3 entries)
//     5. Mistral     (MISTRAL_API_KEY)    -> LAST RESORT ONLY if free model works (402 pay-only -> auto-disconnected)
//
//   - Active Seek: never repeats same provider twice in a row in same tick.
//   - Max 2 full loops across providers before returning failure.
//   - NEVER uses OpenAI ($0 credits, always 429) — removed from ALL rotation.
//   - Cerebras stays DISCONNECTED (setup + key kept, never used).
// ============================================================================

import { CONFIG } from './needs.js';

export const OPENROUTER_TIMEOUT_MS = 45_000;
export const OPENROUTER_COOLDOWN_MS = 120_000; // 2 minutes after 2 consecutive timeouts

// Checked live against OpenRouter /api/v1/models/<id>/endpoints:
// meta-llama/llama-3.3-70b-instruct:free, qwen/qwen3-235b-a22b:free, deepseek/deepseek-chat:free ALL 404.
// Only keep verified HTTP 200 $0 free models (auto-retires any future 404 on first hit):
export const OPENROUTER_MODELS = Object.freeze([
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'z-ai/glm-5.3:free',
  'nvidia/nemotron-3.5-lightning:free',
]);
export const OPENROUTER_AUTO_MODELS = OPENROUTER_MODELS;

export const GEMINI_LOW_MODELS = Object.freeze([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
]);

export const GEMINI_HIGH_MODELS = Object.freeze([
  'gemini-helium',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-4-hydrogen',
]);

export const GEMINI_MODELS = Object.freeze([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-helium',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-4-hydrogen',
]);
export const GEMINI_AUTO_MODELS = GEMINI_LOW_MODELS;

// Auto rotation uses GPT-OSS 120B on Groq exclusively (hard-trimmed for 8k TPM limit)
export const GROQ_AUTO_MODELS = Object.freeze(['openai/gpt-oss-120b']);
export const GROQ_MODELS = Object.freeze([
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
]);

// Mistral free check candidates in exact order; disconnected immediately if all require subscription (402)
export const MISTRAL_FREE_CANDIDATES = Object.freeze([
  'mistral-small-3.1-24b-instruct-2503',
  'mistral-tiny',
  'mistral-small',
]);
export const MISTRAL_MODELS = MISTRAL_FREE_CANDIDATES;

// Cerebras stays DISCONNECTED (setup kept, never used unless explicitly reconnected)
export const CEREBRAS_MODELS = Object.freeze(['llama-3.3-70b']);

// OpenAI removed from all rotation ($0 credits, always 429s)
export const OPENAI_MODELS = Object.freeze([]);
export const OPENAI_AUTO_MODELS = OPENAI_MODELS;

export const LAST_RESORT_PROVIDERS = Object.freeze(['mistral']);
export const DEFAULT_PROVIDER_CONNECTIONS = Object.freeze({
  cerebras: false,
  mistral: true,
});

export function normalizeProviderConnections(existing) {
  return {
    cerebras: Boolean(existing && typeof existing === 'object' && existing.cerebras === true),
    mistral:
      existing && typeof existing === 'object' && typeof existing.mistral === 'boolean'
        ? existing.mistral
        : true,
  };
}

// Strict Active Seek Rotation Order (NEVER change):
// OpenRouter -> Gemini Low -> Gemini High -> Groq -> Mistral (only if free)
export const AUTO_PROVIDER_ORDER = Object.freeze([
  'openrouter',
  'gemini_low',
  'gemini_high',
  'groq',
  'mistral',
]);

export const VALID_PROVIDERS = Object.freeze([
  'auto',
  'openrouter',
  'gemini',
  'groq',
  'mistral',
  'cerebras',
]);

export const VALID_PROVIDER_MODES = Object.freeze([
  'auto',
  'openrouter',
  'gemini',
  'groq',
  'mistral',
  'cerebras',
  ...OPENROUTER_MODELS,
  ...GEMINI_MODELS,
  ...GROQ_MODELS,
  ...MISTRAL_MODELS,
  ...CEREBRAS_MODELS,
]);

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

export function hasOpenRouterApiKey() {
  return String(process.env.OPENROUTER_API_KEY || '').trim().length > 0;
}

export function hasCerebrasApiKey() {
  return String(process.env.CEREBRAS_API_KEY || '').trim().length > 0;
}

export function hasMistralApiKey() {
  return String(process.env.MISTRAL_API_KEY || '').trim().length > 0;
}

// OpenAI removed from all rotation
export function hasOpenAiApiKey() {
  return false;
}

// Separate xAI Grok check — NEVER treat Groq as Grok.
export function hasGrokApiKey() {
  return String(process.env.GROK_API_KEY || process.env.XAI_API_KEY || '').trim().length > 0;
}

export function getPresentKeyNames() {
  const names = [];
  if (hasOpenRouterApiKey()) names.push('OPENROUTER_API_KEY');
  if (hasGeminiApiKey()) names.push('GEMINI_API_KEY');
  if (hasGroqApiKey()) names.push('GROQ_API_KEY');
  if (hasMistralApiKey()) names.push('MISTRAL_API_KEY');
  if (hasCerebrasApiKey()) names.push('CEREBRAS_API_KEY');
  if (String(process.env.GROK_API_KEY || '').trim().length > 0) names.push('GROK_API_KEY');
  if (String(process.env.XAI_API_KEY || '').trim().length > 0) names.push('XAI_API_KEY');
  return names;
}

function getGeminiApiKey() {
  return String(process.env.GEMINI_API_KEY || '').trim();
}

function getGroqApiKey() {
  return String(process.env.GROQ_API_KEY || '').trim();
}

function getOpenRouterApiKey() {
  return String(process.env.OPENROUTER_API_KEY || '').trim();
}

function getCerebrasApiKey() {
  return String(process.env.CEREBRAS_API_KEY || '').trim();
}

function getMistralApiKey() {
  return String(process.env.MISTRAL_API_KEY || '').trim();
}

export function getGeminiModelName() {
  return GEMINI_MODELS[0];
}

export function getGroqDefaultModelName() {
  return GROQ_AUTO_MODELS[0];
}

export function getProviderForMode(mode) {
  const m = String(mode || '').trim();
  if (m === 'openrouter' || OPENROUTER_MODELS.includes(m)) return 'openrouter';
  if (m === 'gemini' || GEMINI_MODELS.includes(m)) return 'gemini';
  if (m === 'groq' || GROQ_MODELS.includes(m)) return 'groq';
  if (m === 'mistral' || MISTRAL_MODELS.includes(m)) return 'mistral';
  if (m === 'cerebras' || CEREBRAS_MODELS.includes(m)) return 'cerebras';
  return 'auto';
}

export function isNoCreditsOrSubscriptionError(status, errorText = '') {
  if (status === 402) return true;
  const txt = String(errorText || '');
  if (/subscription|upgrade|pay-only|payment required|insufficient_quota|no credits|credits?\s*remaining|out of credits|billing/i.test(txt)) {
    return true;
  }
  return false;
}

export function isTimeoutError(status, errorText = '') {
  if (status === 408 || status === 504) return true;
  if (status === 0 && /timeout|aborted|TimeoutError/i.test(String(errorText || ''))) return true;
  return false;
}

export function createInitialProviderStats() {
  return {
    openrouter: {
      calls: 0,
      ok: 0,
      errors: 0,
      consecutiveTimeouts: 0,
      cooldownUntilMs: 0,
      cooldownReason: null,
    },
    gemini: { calls: 0, ok: 0, errors: 0 },
    groq: { calls: 0, ok: 0, errors: 0 },
    mistral: {
      calls: 0,
      ok: 0,
      errors: 0,
      payOnly: false,
      workingFreeModel: null,
      disabledReason: null,
      disabledAt: null,
    },
    cerebras: { calls: 0, ok: 0, errors: 0 },
  };
}

export function normalizeProviderStats(existing) {
  const base = createInitialProviderStats();
  if (!existing || typeof existing !== 'object') return base;
  for (const p of ['openrouter', 'gemini', 'groq', 'mistral', 'cerebras']) {
    const prev = existing[p];
    if (!prev || typeof prev !== 'object') continue;
    base[p] = {
      ...base[p],
      calls: Number(prev.calls) || 0,
      ok: Number(prev.ok) || 0,
      errors: Number(prev.errors) || 0,
      ...(p === 'openrouter'
        ? {
            consecutiveTimeouts: Number(prev.consecutiveTimeouts) || 0,
            cooldownUntilMs: Number(prev.cooldownUntilMs) || 0,
            cooldownReason: typeof prev.cooldownReason === 'string' ? prev.cooldownReason : null,
          }
        : {}),
      ...(p === 'mistral'
        ? {
            payOnly: Boolean(prev.payOnly),
            workingFreeModel: typeof prev.workingFreeModel === 'string' ? prev.workingFreeModel : null,
            disabledReason: typeof prev.disabledReason === 'string' ? prev.disabledReason : null,
            disabledAt: typeof prev.disabledAt === 'string' ? prev.disabledAt : null,
          }
        : {}),
    };
  }
  return base;
}

const ALL_KNOWN_MODELS = [
  ...OPENROUTER_MODELS,
  ...GEMINI_MODELS,
  ...GROQ_MODELS,
  ...MISTRAL_MODELS,
  ...CEREBRAS_MODELS,
];

export function createInitialModelStats(date = '') {
  const stats = {};
  for (const model of ALL_KNOWN_MODELS) {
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
  for (const model of ALL_KNOWN_MODELS) {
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
  for (const model of ALL_KNOWN_MODELS) {
    if (normalized[model].statsDate !== date) {
      normalized[model].notFoundCount = 0;
      normalized[model].retiredDate = null;
      normalized[model].statsDate = date;
    }
  }
  return normalized;
}

function stripMarkdownFence(raw) {
  let t = String(raw || '').trim();
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return t;
}

function parseModelJsonObject(raw) {
  const cleaned = stripMarkdownFence(raw);
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw err;
  }
}

function buildChatJsonInstruction(kind, compact = false) {
  if (kind === 'dream') {
    return (
      '\n\nReturn ONLY a valid JSON object: ' +
      '{"dream": string<=280, "newGoal": string|null, "summary": string, "sheetLine": string|null}.'
    );
  }
  if (compact) {
    return (
      '\n\nReturn ONLY a valid JSON object with keys: ' +
      'reflection (string<=120), learned (string|null), curiosityQuestion (string|null), ' +
      'action (2-5 words), category (eat|sleep|float|draw|write|read|explore|exercise|play|music|rest|email_viresh), ' +
      'target (valid place id), travelMode ("boat"|"plane"|"train"|null), reason (string<=140), ' +
      'say (string<=500), content (string|null), newInterest (string|null), newLike (string|null), ' +
      'newDislike (string|null), askCreator (string|null), inviteReply ("yes"|"no"|"later"|null), ' +
      'toolCall (object|null), goalUpdate (object|null).'
    );
  }
  return (
    '\n\nReturn ONLY a valid JSON object (no markdown fences, no commentary) with keys: ' +
    'reflection (string <=160), learned (string|null), curiosityQuestion (string|null), ' +
    'action (string, 2-5 words, never repeat last_action_banned), ' +
    'category (one of: eat, sleep, float, draw, write, read, explore, exercise, play, music, rest, email_viresh), ' +
    'target (one of world_places ids), travelMode ("boat"|"plane"|"train"|null), reason (string <=180), say (string <=800 — full complete reply, never cut off mid-sentence), ' +
    'content (string|null), newInterest (string|null), newLike (string|null), ' +
    'newDislike (string|null), askCreator (string|null), ' +
    'inviteReply ("yes"|"no"|"later"|null), ' +
    'toolCall ({name:string, args:{name,kind,place,mode,connects_to,description,note,meaning,direction,size,terrain,mood,time_of_day,url,id,option,medium,surface,inspired_by,placement,tools,x,z,rotation,scale,objects,food}}|null), ' +
    'goalUpdate ({op:"add"|"progress"|"drop", id:string|null, text:string|null, importance:number|null}|null).'
  );
}

/**
 * Active Seek Rotation Plan (NEVER change order!):
 *   OpenRouter -> Gemini Low -> Gemini High -> Groq -> Mistral (only if free)
 * - NEVER retries the same provider twice in a row in the same tick.
 * - Max 2 full loops: Loop 1 tries 1 candidate per provider, Loop 2 tries a 2nd candidate per provider.
 * - NEVER uses OpenAI ($0) or Cerebras (disconnected).
 */
export function buildInterleavedAutoPlan({
  openRouterModels = OPENROUTER_AUTO_MODELS,
  geminiLowModels = GEMINI_LOW_MODELS,
  geminiHighModels = GEMINI_HIGH_MODELS,
  groqModels = GROQ_AUTO_MODELS,
  mistralModels = MISTRAL_FREE_CANDIDATES,
  hasOpenRouter = false,
  hasGemini = false,
  hasGroq = false,
  hasMistral = false,
  openRouterCoolingDown = false,
  mistralConnected = true,
  mistralPayOnly = false,
  autoRotationIndex = 0,
  maxLoops = 2,
}) {
  const orList = hasOpenRouter && !openRouterCoolingDown ? [...(openRouterModels || [])] : [];
  const glList = hasGemini ? [...(geminiLowModels || [])] : [];
  const ghList = hasGemini ? [...(geminiHighModels || [])] : [];
  const grList = hasGroq ? [...(groqModels || [])] : [];
  const miList = hasMistral && mistralConnected && !mistralPayOnly ? [...(mistralModels || [])] : [];

  const rot = Math.max(0, Number(autoRotationIndex) || 0);
  const pickCycled = (list, loopIdx) => {
    if (!list.length) return null;
    if (loopIdx >= list.length && list.length === 1) {
      // Only allow Groq or Gemini fallback repeat in Loop 2 if needed, NEVER repeat OpenRouter twice in same tick if only 1 model left
      return list[0];
    }
    return list[(rot + loopIdx) % list.length];
  };

  const steps = [];
  const seenKey = new Set();

  for (let loopIdx = 0; loopIdx < Math.max(1, Math.min(2, maxLoops)); loopIdx += 1) {
    const loopCandidates = [];

    // 1. OpenRouter (max 1 retry in loop 2; NEVER consecutive same-provider retry)
    if (orList.length > 0 && loopIdx < Math.min(2, orList.length)) {
      const m = orList[(rot + loopIdx) % orList.length];
      loopCandidates.push({ provider: 'openrouter', tier: 'openrouter', model: m });
    }
    // 2. Gemini Low
    if (glList.length > 0) {
      const m = glList[loopIdx % glList.length];
      loopCandidates.push({ provider: 'gemini', tier: 'gemini_low', model: m });
    }
    // 3. Gemini High
    if (ghList.length > 0) {
      const m = ghList[(rot + loopIdx) % ghList.length];
      loopCandidates.push({ provider: 'gemini', tier: 'gemini_high', model: m });
    }
    // 4. Groq
    if (grList.length > 0 && loopIdx === 0) {
      loopCandidates.push({ provider: 'groq', tier: 'groq', model: pickCycled(grList, loopIdx) });
    }
    // 5. Mistral (LAST RESORT ONLY if free & connected; loop 0 probes/runs candidates once)
    if (miList.length > 0 && loopIdx === 0) {
      loopCandidates.push({ provider: 'mistral', tier: 'mistral', model: miList[0], lastResort: true });
    }

    for (const c of loopCandidates) {
      const k = `${c.tier}:${c.model}`;
      if (seenKey.has(k)) continue;
      // Enforce NO two consecutive steps with same provider (except Gemini Low -> Gemini High explicit tier transition)
      const prev = steps[steps.length - 1];
      if (prev && prev.provider === c.provider && !(prev.tier === 'gemini_low' && c.tier === 'gemini_high')) {
        continue;
      }
      seenKey.add(k);
      steps.push(c);
    }
  }

  return steps;
}

export function formatRotationTrail(attempts) {
  if (!Array.isArray(attempts) || attempts.length === 0) return '';
  const tierTag = (a) => {
    if (a.provider === 'openrouter') return 'OpenRouter';
    if (a.provider === 'gemini') {
      return GEMINI_LOW_MODELS.includes(a.model) ? 'Gemini Low' : 'Gemini High';
    }
    if (a.provider === 'groq') return 'Groq';
    if (a.provider === 'mistral') return 'Mistral';
    if (a.provider === 'cerebras') return 'Cerebras';
    return a.provider;
  };
  const reasonTag = (a) => {
    if (isTimeoutError(a.status, a.error)) return 'timeout';
    if (a.status === 413) return '413 too large';
    if (a.status === 402 || isNoCreditsOrSubscriptionError(a.status, a.error)) return '402 pay-only';
    if (a.status === 429) return '429 rate-limit';
    if (a.status) return `HTTP ${a.status}`;
    return String(a.error || 'error').slice(0, 60);
  };

  const parts = [];
  for (const a of attempts) {
    if (a.ok) {
      parts.push(`Tried ${tierTag(a)} (${a.model}) success${a.ms != null ? ` (${a.ms}ms)` : ''}`);
    } else {
      parts.push(`Tried ${tierTag(a)} (${a.model}) ${reasonTag(a)}`);
    }
  }
  return parts.join(' -> ');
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

  const body = {
    system_instruction: { parts: [{ text: systemText }] },
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  };

  console.log(`[CAPPYLORD] llm try | provider=gemini | key=GEMINI_API_KEY | kind=${kind} | model=${model}`);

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
    return { ok: false, status: 0, keyName: 'GEMINI_API_KEY', error: `network/timeout: ${msg}` };
  }

  if (!res.ok) {
    let snippet = '';
    try {
      snippet = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 400);
    } catch {
      snippet = '';
    }
    const label = res.status === 429 ? 'rate_limited_429' : `http_${res.status}`;
    return {
      ok: false,
      status: res.status,
      keyName: 'GEMINI_API_KEY',
      error: `${label}${snippet ? `: ${snippet.slice(0, 220)}` : ''}`,
    };
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    return {
      ok: false,
      status: res.status,
      keyName: 'GEMINI_API_KEY',
      error: `invalid_api_json: ${err?.message || err}`,
    };
  }

  const candidate = data?.candidates?.[0];
  const text = candidate?.content?.parts?.[0]?.text;
  if (!text || typeof text !== 'string') {
    const finishReason = candidate?.finishReason || 'unknown';
    const blockReason = data?.promptFeedback?.blockReason || 'none';
    return {
      ok: false,
      status: res.status,
      keyName: 'GEMINI_API_KEY',
      error: `empty_candidate_text (finishReason=${finishReason}, blockReason=${blockReason})`,
    };
  }

  try {
    const parsed = parseModelJsonObject(text);
    return { ok: true, status: res.status, data: parsed, model, provider: 'gemini', keyName: 'GEMINI_API_KEY' };
  } catch {
    const preview = text.replace(/\s+/g, ' ').trim().slice(0, 180);
    return {
      ok: false,
      status: res.status,
      keyName: 'GEMINI_API_KEY',
      error: `bad_model_json: ${preview}`,
    };
  }
}

async function callOpenAiCompatibleChat({
  provider,
  keyName,
  endpointUrl,
  model,
  apiKey,
  systemText,
  userPayload,
  kind,
  extraHeaders = {},
  useJsonFormat = true,
  timeoutMs = CONFIG.geminiTimeoutMs,
  compactJsonInstruction = false,
}) {
  const buildBody = (withJsonFormat) => ({
    model,
    ...(withJsonFormat ? { response_format: { type: 'json_object' } } : {}),
    messages: [
      { role: 'system', content: systemText + buildChatJsonInstruction(kind, compactJsonInstruction) },
      { role: 'user', content: JSON.stringify(userPayload) },
    ],
  });

  console.log(`[CAPPYLORD] llm try | provider=${provider} | key=${keyName} | kind=${kind} | model=${model} | timeoutMs=${timeoutMs}`);

  const sendReq = async (withJsonFormat) => {
    let res;
    try {
      res = await fetch(endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          ...extraHeaders,
        },
        body: JSON.stringify(buildBody(withJsonFormat)),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const cause = err?.cause?.message ? ` (cause: ${err.cause.message})` : '';
      const msg = `${err?.name || 'FetchError'}: ${err?.message || 'fetch failed'}${cause}`;
      return { networkErr: `network/timeout: ${msg}` };
    }
    return { res };
  };

  let attempt = await sendReq(useJsonFormat);
  if (attempt.networkErr) {
    return { ok: false, status: 0, keyName, error: attempt.networkErr };
  }

  let { res } = attempt;
  if (!res.ok) {
    let snippet = '';
    try {
      snippet = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 400);
    } catch {
      snippet = '';
    }
    if (
      useJsonFormat &&
      res.status === 400 &&
      /response_format|json_object|structured output|unsupported/i.test(snippet)
    ) {
      const fallbackAttempt = await sendReq(false);
      if (fallbackAttempt.networkErr) {
        return { ok: false, status: 0, keyName, error: fallbackAttempt.networkErr };
      }
      res = fallbackAttempt.res;
      if (!res.ok) {
        let snippet2 = '';
        try {
          snippet2 = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 400);
        } catch {
          snippet2 = '';
        }
        const label2 = res.status === 429 ? 'rate_limited_429' : `http_${res.status}`;
        return {
          ok: false,
          status: res.status,
          keyName,
          error: `${label2}${snippet2 ? `: ${snippet2.slice(0, 220)}` : ''}`,
        };
      }
    } else {
      const label = res.status === 429 ? 'rate_limited_429' : `http_${res.status}`;
      return {
        ok: false,
        status: res.status,
        keyName,
        error: `${label}${snippet ? `: ${snippet.slice(0, 220)}` : ''}`,
      };
    }
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    return {
      ok: false,
      status: res.status,
      keyName,
      error: `invalid_api_json: ${err?.message || err}`,
    };
  }

  const text = data?.choices?.[0]?.message?.content;
  if (!text || typeof text !== 'string') {
    const finishReason = data?.choices?.[0]?.finish_reason || 'unknown';
    return {
      ok: false,
      status: res.status,
      keyName,
      error: `empty_choice_content (finish_reason=${finishReason})`,
    };
  }

  try {
    const parsed = parseModelJsonObject(text);
    return { ok: true, status: res.status, data: parsed, model, provider, keyName };
  } catch {
    const preview = text.replace(/\s+/g, ' ').trim().slice(0, 180);
    return {
      ok: false,
      status: res.status,
      keyName,
      error: `bad_model_json: ${preview}`,
    };
  }
}

async function callSingleOpenRouterModel({ model, apiKey, systemText, userPayload, kind }) {
  return callOpenAiCompatibleChat({
    provider: 'openrouter',
    keyName: 'OPENROUTER_API_KEY',
    endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
    model,
    apiKey,
    systemText,
    userPayload,
    kind,
    timeoutMs: OPENROUTER_TIMEOUT_MS,
    extraHeaders: {
      'HTTP-Referer': 'https://cappy-lord-world.netlify.app',
      'X-Title': 'CAPPYLORD',
    },
  });
}

async function callSingleGroqModel({
  model,
  apiKey,
  systemText,
  userPayload,
  ultraTrimmedSystemText = null,
  ultraTrimmedPayload = null,
  kind,
}) {
  const firstRes = await callOpenAiCompatibleChat({
    provider: 'groq',
    keyName: 'GROQ_API_KEY',
    endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
    model,
    apiKey,
    systemText,
    userPayload,
    kind,
    compactJsonInstruction: true,
  });

  // If 413 Request too large still happens, trim to last 3 diary entries and retry once:
  if (!firstRes.ok && firstRes.status === 413 && ultraTrimmedPayload) {
    console.warn(`[CAPPYLORD] groq 413 Request too large on ${model} — trimming to last 3 diary entries and retrying once`);
    const retryRes = await callOpenAiCompatibleChat({
      provider: 'groq',
      keyName: 'GROQ_API_KEY',
      endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
      model,
      apiKey,
      systemText: ultraTrimmedSystemText || systemText,
      userPayload: ultraTrimmedPayload,
      kind,
      compactJsonInstruction: true,
    });
    return { ...retryRes, retried413: true };
  }

  return firstRes;
}

async function callSingleMistralModel({ model, apiKey, systemText, userPayload, kind }) {
  return callOpenAiCompatibleChat({
    provider: 'mistral',
    keyName: 'MISTRAL_API_KEY',
    endpointUrl: 'https://api.mistral.ai/v1/chat/completions',
    model,
    apiKey,
    systemText,
    userPayload,
    kind,
    compactJsonInstruction: true,
  });
}

async function callSingleCerebrasModel({ model, apiKey, systemText, userPayload, kind }) {
  return callOpenAiCompatibleChat({
    provider: 'cerebras',
    keyName: 'CEREBRAS_API_KEY',
    endpointUrl: 'https://api.cerebras.ai/v1/chat/completions',
    model,
    apiKey,
    systemText,
    userPayload,
    kind,
    compactJsonInstruction: true,
  });
}

/**
 * Probes Mistral free candidates in exact order:
 *   mistral-small-3.1-24b-instruct-2503 -> mistral-tiny -> mistral-small
 * Returns { ok, isFree, workingModel, payOnly, results, message }
 */
export async function probeMistralFreeModels({ apiKey = getMistralApiKey() } = {}) {
  if (!apiKey) {
    return {
      ok: false,
      isFree: false,
      payOnly: false,
      workingModel: null,
      results: [],
      message: 'MISTRAL_API_KEY missing',
    };
  }
  const results = [];
  let sawPaymentRequired = false;

  for (const model of MISTRAL_FREE_CANDIDATES) {
    const t0 = Date.now();
    const res = await callOpenAiCompatibleChat({
      provider: 'mistral',
      keyName: 'MISTRAL_API_KEY',
      endpointUrl: 'https://api.mistral.ai/v1/chat/completions',
      model,
      apiKey,
      systemText: 'Reply strictly with JSON.',
      userPayload: { ping: 'healthcheck', action: 'rest', category: 'rest', target: 'pond', reflection: 'ok', reason: 'test', say: 'ok' },
      kind: 'decision',
      compactJsonInstruction: true,
      timeoutMs: 15_000,
    });
    const ms = Date.now() - t0;
    results.push({ model, ok: res.ok, status: res.status || 0, ms, error: res.error || null });
    if (res.ok) {
      return {
        ok: true,
        isFree: true,
        payOnly: false,
        workingModel: model,
        ms,
        results,
        message: `Mistral free model working: ${model} (${ms}ms)`,
      };
    }
    if (isNoCreditsOrSubscriptionError(res.status, res.error)) {
      sawPaymentRequired = true;
    }
  }

  return {
    ok: false,
    isFree: false,
    payOnly: sawPaymentRequired || results.every((r) => r.status === 402 || r.status === 404 || r.status === 429),
    workingModel: null,
    results,
    message: 'Mistral is pay-only, no free model',
  };
}

/**
 * Active Seek Multi-Provider Router:
 *   OpenRouter -> Gemini Low -> Gemini High -> Groq -> Mistral (only if free)
 * - NEVER retries same provider twice in a row in same tick.
 * - Max 2 full loops before returning failure.
 * - Tracks 2-min OpenRouter cooldown after 2 consecutive timeouts (never marks permanently dead).
 * - Checks Mistral free models once; if all 402/pay-only, disconnects Mistral permanently until re-enabled.
 */
export async function callGeminiWithRotation({
  systemText,
  userPayload,
  groqSystemText = null,
  groqUserPayload = null,
  groqUltraSystemText = null,
  groqUltraUserPayload = null,
  schema,
  kind = 'decision',
  providerMode = 'auto',
  autoRotationIndex = 0,
  modelStats = null,
  providerStats = null,
  providerConnections = null,
  trinidadDate = '',
  trinidadIso = '',
  inlineImages = [],
}) {
  const stats = resetDailyModelRetirements(modelStats, trinidadDate);
  const pStats = normalizeProviderStats(providerStats);
  const conns = normalizeProviderConnections(providerConnections);
  const mode = isValidProviderMode(providerMode) ? providerMode.trim() : 'auto';
  const openRouterKey = getOpenRouterApiKey();
  const geminiKey = getGeminiApiKey();
  const groqKey = getGroqApiKey();
  const mistralKey = getMistralApiKey();
  const cerebrasKey = getCerebrasApiKey();
  const rotIdx = Math.max(0, Number(autoRotationIndex) || 0);
  const nextAutoRotationIndex = mode === 'auto' ? (rotIdx + 1) % 1_000_000 : rotIdx;
  const nowMs = Date.now();

  const keyForProvider = (provider) => {
    if (provider === 'openrouter') return { apiKey: openRouterKey, keyName: 'OPENROUTER_API_KEY' };
    if (provider === 'groq') return { apiKey: groqKey, keyName: 'GROQ_API_KEY' };
    if (provider === 'mistral') return { apiKey: mistralKey, keyName: 'MISTRAL_API_KEY' };
    if (provider === 'cerebras') return { apiKey: cerebrasKey, keyName: 'CEREBRAS_API_KEY' };
    return { apiKey: geminiKey, keyName: 'GEMINI_API_KEY' };
  };

  const getProviderModelCandidates = (sourceList, label) => {
    let candidates = sourceList.filter((m) => stats[m]?.retiredDate !== trinidadDate);
    if (candidates.length === 0) {
      console.warn(`[CAPPYLORD] llm all active ${label} models retired for today — retrying full list`);
      for (const m of sourceList) {
        if (stats[m]) {
          stats[m].retiredDate = null;
          stats[m].notFoundCount = 0;
        }
      }
      candidates = [...sourceList];
    }
    return candidates;
  };

  const openRouterCooldownActive =
    mode === 'auto' &&
    Number(pStats.openrouter?.cooldownUntilMs || 0) > nowMs;
  if (openRouterCooldownActive) {
    const secsLeft = Math.ceil((pStats.openrouter.cooldownUntilMs - nowMs) / 1000);
    console.log(`[CAPPYLORD] OpenRouter cooling down (${secsLeft}s left) — using Gemini as primary`);
  }

  const mistralAllowed =
    Boolean(mistralKey) &&
    Boolean(conns.mistral) &&
    !Boolean(pStats.mistral?.payOnly);

  const mistralCandidateList = pStats.mistral?.workingFreeModel
    ? [pStats.mistral.workingFreeModel]
    : [...MISTRAL_FREE_CANDIDATES];

  const plan = [];

  if (mode === 'auto') {
    const ordered = buildInterleavedAutoPlan({
      openRouterModels: getProviderModelCandidates(OPENROUTER_AUTO_MODELS, 'OpenRouter'),
      geminiLowModels: getProviderModelCandidates(GEMINI_LOW_MODELS, 'Gemini Low'),
      geminiHighModels: getProviderModelCandidates(GEMINI_HIGH_MODELS, 'Gemini High'),
      groqModels: GROQ_AUTO_MODELS,
      mistralModels: mistralCandidateList,
      hasOpenRouter: Boolean(openRouterKey),
      hasGemini: Boolean(geminiKey),
      hasGroq: Boolean(groqKey),
      hasMistral: Boolean(mistralKey),
      openRouterCoolingDown: openRouterCooldownActive,
      mistralConnected: Boolean(conns.mistral),
      mistralPayOnly: Boolean(pStats.mistral?.payOnly),
      autoRotationIndex: rotIdx,
      maxLoops: 2,
    });
    for (const step of ordered) {
      const { apiKey, keyName } = keyForProvider(step.provider);
      plan.push({ provider: step.provider, model: step.model, apiKey, keyName });
    }
  } else if (mode === 'openrouter') {
    if (openRouterKey) {
      for (const model of getProviderModelCandidates(OPENROUTER_AUTO_MODELS, 'OpenRouter')) {
        plan.push({ provider: 'openrouter', model, apiKey: openRouterKey, keyName: 'OPENROUTER_API_KEY' });
      }
    }
  } else if (mode === 'gemini') {
    if (geminiKey) {
      const gemLow = getProviderModelCandidates(GEMINI_LOW_MODELS, 'Gemini Low');
      const gemHigh = getProviderModelCandidates(GEMINI_HIGH_MODELS, 'Gemini High');
      for (const model of [...gemLow, ...gemHigh]) {
        plan.push({ provider: 'gemini', model, apiKey: geminiKey, keyName: 'GEMINI_API_KEY' });
      }
    }
  } else if (mode === 'groq') {
    if (groqKey) {
      for (const model of GROQ_AUTO_MODELS) {
        plan.push({ provider: 'groq', model, apiKey: groqKey, keyName: 'GROQ_API_KEY' });
      }
    }
  } else if (mode === 'mistral') {
    if (mistralAllowed) {
      for (const model of mistralCandidateList) {
        plan.push({ provider: 'mistral', model, apiKey: mistralKey, keyName: 'MISTRAL_API_KEY' });
      }
    }
  } else if (mode === 'cerebras') {
    if (cerebrasKey && conns.cerebras) {
      for (const model of CEREBRAS_MODELS) {
        plan.push({ provider: 'cerebras', model, apiKey: cerebrasKey, keyName: 'CEREBRAS_API_KEY' });
      }
    }
  } else if (OPENROUTER_MODELS.includes(mode)) {
    if (openRouterKey) plan.push({ provider: 'openrouter', model: mode, apiKey: openRouterKey, keyName: 'OPENROUTER_API_KEY' });
  } else if (GEMINI_MODELS.includes(mode)) {
    if (geminiKey) plan.push({ provider: 'gemini', model: mode, apiKey: geminiKey, keyName: 'GEMINI_API_KEY' });
  } else if (GROQ_MODELS.includes(mode)) {
    if (groqKey) plan.push({ provider: 'groq', model: mode, apiKey: groqKey, keyName: 'GROQ_API_KEY' });
  } else if (MISTRAL_MODELS.includes(mode)) {
    if (mistralAllowed) plan.push({ provider: 'mistral', model: mode, apiKey: mistralKey, keyName: 'MISTRAL_API_KEY' });
  } else if (CEREBRAS_MODELS.includes(mode)) {
    if (cerebrasKey && conns.cerebras) plan.push({ provider: 'cerebras', model: mode, apiKey: cerebrasKey, keyName: 'CEREBRAS_API_KEY' });
  }

  if (plan.length === 0) {
    const inferredProvider = getProviderForMode(mode);
    const missingMap = {
      openrouter: { keyName: 'OPENROUTER_API_KEY', model: OPENROUTER_AUTO_MODELS[0], err: 'OPENROUTER_API_KEY missing' },
      gemini: { keyName: 'GEMINI_API_KEY', model: GEMINI_MODELS[0], err: 'GEMINI_API_KEY missing' },
      groq: { keyName: 'GROQ_API_KEY', model: GROQ_AUTO_MODELS[0], err: 'GROQ_API_KEY missing' },
      mistral: {
        keyName: 'MISTRAL_API_KEY',
        model: MISTRAL_FREE_CANDIDATES[0],
        err: pStats.mistral?.payOnly
          ? 'Mistral is pay-only, no free model'
          : !conns.mistral
          ? 'Mistral - Disconnected - Setup kept'
          : 'MISTRAL_API_KEY missing',
      },
      cerebras: {
        keyName: 'CEREBRAS_API_KEY',
        model: CEREBRAS_MODELS[0],
        err: !conns.cerebras ? 'Cerebras - Disconnected - Setup kept' : 'CEREBRAS_API_KEY missing',
      },
      auto: {
        keyName: 'LLM_API_KEYS',
        model: OPENROUTER_AUTO_MODELS[0],
        err: 'No connected LLM API keys present (need OPENROUTER_API_KEY, GEMINI_API_KEY, or GROQ_API_KEY)',
      },
    };
    const mInfo = missingMap[inferredProvider] || missingMap.auto;
    console.error(`[CAPPYLORD] llm SKIPPED (${kind}): ${mInfo.err}`);
    return {
      ok: false,
      status: 0,
      keyName: mInfo.keyName,
      error: mInfo.err,
      attempts: [{ provider: inferredProvider === 'auto' ? 'openrouter' : inferredProvider, model: mInfo.model, keyName: mInfo.keyName, ok: false, status: 0, error: mInfo.err }],
      rotationTrail: `${inferredProvider} skipped (${mInfo.err})`,
      nextAutoRotationIndex,
      modelStats: stats,
      providerStats: pStats,
      providerConnections: conns,
    };
  }

  const attempts = [];
  let lastError = 'all_models_failed';
  let lastStatus = 0;
  let lastKeyName = plan[0].keyName;

  for (const step of plan) {
    const { provider, model, apiKey, keyName } = step;

    // If Mistral already proved pay-only in this tick/earlier, skip immediately without calling API
    if (provider === 'mistral' && (pStats.mistral?.payOnly || !conns.mistral)) {
      continue;
    }

    const rec = stats[model] || { calls: 0, ok: 0, errors: 0, notFoundCount: 0, retiredDate: null, lastError: null, lastUsedAt: null, statsDate: trinidadDate };
    stats[model] = rec;
    rec.calls += 1;
    rec.lastUsedAt = trinidadIso || new Date().toISOString();
    pStats[provider] = pStats[provider] || { calls: 0, ok: 0, errors: 0 };
    pStats[provider].calls += 1;

    // For Mistral free discovery in Auto mode: check candidates in order once (never repeat paid models)
    if (provider === 'mistral' && mode === 'auto' && !pStats.mistral.workingFreeModel) {
      let mistralWon = false;
      let mistralPayError = false;
      for (const mCand of MISTRAL_FREE_CANDIDATES) {
        const mt0 = Date.now();
        const mRes = await callSingleMistralModel({
          model: mCand,
          apiKey,
          systemText: groqSystemText || systemText,
          userPayload: groqUserPayload || userPayload,
          kind,
        });
        const mMs = Date.now() - mt0;
        if (mRes.ok) {
          pStats.mistral.ok += 1;
          pStats.mistral.payOnly = false;
          pStats.mistral.workingFreeModel = mCand;
          pStats.mistral.disabledReason = null;
          attempts.push({ provider: 'mistral', model: mCand, keyName, ok: true, status: mRes.status, ms: mMs });
          const rotationTrail = formatRotationTrail(attempts);
          console.log(`[CAPPYLORD] llm ACTIVE SEEK OK (Mistral free=${mCand}) | ${rotationTrail}`);
          mistralWon = true;
          return {
            ok: true,
            status: mRes.status,
            ms: mMs,
            data: mRes.data,
            model: mCand,
            provider: 'mistral',
            keyName,
            attempts,
            rotationTrail,
            nextAutoRotationIndex,
            modelStats: stats,
            providerStats: pStats,
            providerConnections: conns,
          };
        }
        attempts.push({ provider: 'mistral', model: mCand, keyName, ok: false, status: mRes.status || 0, ms: mMs, error: mRes.error });
        lastError = `mistral/${mCand} [${keyName}] status=${mRes.status || 0}: ${mRes.error}`;
        lastStatus = mRes.status || 0;
        lastKeyName = keyName;
        if (isNoCreditsOrSubscriptionError(mRes.status, mRes.error)) {
          mistralPayError = true;
        }
      }
      if (!mistralWon && mistralPayError) {
        pStats.mistral.payOnly = true;
        pStats.mistral.disabledReason = 'Mistral is pay-only, no free model';
        pStats.mistral.disabledAt = trinidadIso || new Date().toISOString();
        conns.mistral = false;
        console.warn('[CAPPYLORD] Mistral is pay-only, no free model — keeping Mistral DISCONNECTED');
      }
      continue;
    }

    const t0 = Date.now();
    let res;
    if (provider === 'gemini') {
      res = await callSingleGeminiModel({
        model,
        apiKey,
        systemText,
        userPayload,
        schema,
        kind,
        inlineImages,
      });
    } else if (provider === 'openrouter') {
      res = await callSingleOpenRouterModel({
        model,
        apiKey,
        systemText,
        userPayload,
        kind,
      });
    } else if (provider === 'groq') {
      res = await callSingleGroqModel({
        model,
        apiKey,
        systemText: groqSystemText || systemText,
        userPayload: groqUserPayload || userPayload,
        ultraTrimmedSystemText: groqUltraSystemText,
        ultraTrimmedPayload: groqUltraUserPayload,
        kind,
      });
    } else if (provider === 'mistral') {
      res = await callSingleMistralModel({
        model,
        apiKey,
        systemText: groqSystemText || systemText,
        userPayload: groqUserPayload || userPayload,
        kind,
      });
      if (!res.ok && isNoCreditsOrSubscriptionError(res.status, res.error)) {
        pStats.mistral.payOnly = true;
        pStats.mistral.disabledReason = 'Mistral is pay-only, no free model';
        pStats.mistral.disabledAt = trinidadIso || new Date().toISOString();
        conns.mistral = false;
      }
    } else {
      res = await callSingleCerebrasModel({
        model,
        apiKey,
        systemText: groqSystemText || systemText,
        userPayload: groqUserPayload || userPayload,
        kind,
      });
    }
    const elapsedMs = Date.now() - t0;

    if (res.ok) {
      rec.ok += 1;
      rec.notFoundCount = 0;
      rec.lastError = null;
      pStats[provider].ok += 1;
      if (provider === 'openrouter') {
        pStats.openrouter.consecutiveTimeouts = 0;
        pStats.openrouter.cooldownUntilMs = 0;
        pStats.openrouter.cooldownReason = null;
      }
      if (provider === 'mistral') {
        pStats.mistral.payOnly = false;
        pStats.mistral.workingFreeModel = model;
        pStats.mistral.disabledReason = null;
      }
      attempts.push({ provider, model, keyName, ok: true, status: res.status, ms: elapsedMs });
      const rotationTrail = formatRotationTrail(attempts);
      console.log(`[CAPPYLORD] llm ACTIVE SEEK OK | ${rotationTrail}`);
      return {
        ok: true,
        status: res.status,
        ms: elapsedMs,
        data: res.data,
        model,
        provider,
        keyName,
        attempts,
        rotationTrail,
        nextAutoRotationIndex,
        modelStats: stats,
        providerStats: pStats,
        providerConnections: conns,
      };
    }

    rec.errors += 1;
    rec.lastError = res.error;
    pStats[provider].errors += 1;

    // OpenRouter timeout tracking: 2 consecutive timeouts -> 2-min cooldown (use Gemini as primary, retry after 2m)
    if (provider === 'openrouter') {
      if (isTimeoutError(res.status, res.error)) {
        pStats.openrouter.consecutiveTimeouts = (Number(pStats.openrouter.consecutiveTimeouts) || 0) + 1;
        if (pStats.openrouter.consecutiveTimeouts >= 2) {
          pStats.openrouter.cooldownUntilMs = Date.now() + OPENROUTER_COOLDOWN_MS;
          pStats.openrouter.cooldownReason = 'OpenRouter timed out twice in a row — cooling down 2 mins, using Gemini as primary';
          console.warn(`[CAPPYLORD] ${pStats.openrouter.cooldownReason}`);
        }
      } else {
        pStats.openrouter.consecutiveTimeouts = 0;
      }
    }

    lastError = `${provider}/${model} [${keyName}] status=${res.status || 0} (${elapsedMs}ms): ${res.error}`;
    lastStatus = res.status || 0;
    lastKeyName = keyName;
    attempts.push({ provider, model, keyName, ok: false, status: res.status || 0, ms: elapsedMs, error: res.error });

    if (res.status === 404 && (provider === 'gemini' || provider === 'openrouter')) {
      rec.notFoundCount += 1;
      const threshold = provider === 'openrouter' ? 1 : 2;
      if (rec.notFoundCount >= threshold) {
        rec.retiredDate = trinidadDate;
        console.warn(
          `[CAPPYLORD] llm RETIRED for today (${trinidadDate}) | provider=${provider} | model=${model} | reason=404 x${rec.notFoundCount}`
        );
      }
    }

    console.error(
      `[CAPPYLORD] llm ERROR | provider=${provider} | key=${keyName} | kind=${kind} | model=${model} | status=${res.status || 0} | ms=${elapsedMs} | error=${res.error}`
    );
  }

  const rotationTrail = formatRotationTrail(attempts);
  console.warn(`[CAPPYLORD] llm ALL PROVIDERS FAILED | ${rotationTrail}`);

  return {
    ok: false,
    status: lastStatus,
    keyName: lastKeyName,
    error: lastError,
    attempts,
    rotationTrail,
    nextAutoRotationIndex,
    modelStats: stats,
    providerStats: pStats,
    providerConnections: conns,
  };
}
