// ============================================================================
// CAPPYLORD V1 — server/llm.js
// Multi-provider LLM rotation engine:
//   LIVE AUTO ROTATION ORDER (Mistral = LAST RESORT ONLY; Cerebras DISCONNECTED):
//     1. Groq        (GROQ_API_KEY)       -> openai/gpt-oss-120b
//     2. OpenRouter  (OPENROUTER_API_KEY) -> live $0 free models
//     3. Gemini Low  (GEMINI_API_KEY)     -> gemini-3.5-flash-lite, gemini-3.1-flash-lite
//     4. Gemini High (GEMINI_API_KEY)     -> gemini-helium, gemini-3.8-flash, gemini-3.6-flash, gemini-4-hydrogen
//     5. Mistral     (MISTRAL_API_KEY)    -> mistral-small-latest (LAST RESORT ONLY — only if Groq/OpenRouter/Gemini all fail)
//
//   DISCONNECTED BY DEFAULT (setup + key kept, NEVER called until reconnected):
//     - Cerebras (CEREBRAS_API_KEY) -> llama-3.3-70b
//
//   - NEVER use Mistral if Groq / OpenRouter / Gemini worked.
//   - NEVER fall back to Cerebras while disconnected.
//   - NEVER use OpenAI gpt-4o-mini in Auto rotation ($0 credits, always 429s).
//   - Grok (xAI, GROK_API_KEY / XAI_API_KEY): separate provider; unavailable unless key set.
// ============================================================================

import { CONFIG } from './needs.js';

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
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

// Live-verified FAST working Gemini models for Low-tier priority:
export const GEMINI_AUTO_MODELS = GEMINI_LOW_MODELS;

// Auto rotation uses GPT-OSS 120B on Groq exclusively (never llama-3.3-70b-versatile).
export const GROQ_AUTO_MODELS = Object.freeze([
  'openai/gpt-oss-120b',
]);

// Full selectable list (llama models are manual options ONLY, excluded from auto rotation).
export const GROQ_MODELS = Object.freeze([
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
]);

// OpenRouter FREE ($0) models verified live on OpenRouter /api/v1/models (dead 404 slugs removed):
export const OPENROUTER_MODELS = Object.freeze([
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'z-ai/glm-5.3:free',
  'nvidia/nemotron-3.5-lightning:free',
]);
export const OPENROUTER_AUTO_MODELS = OPENROUTER_MODELS;

// OpenAI (manual ONLY — NEVER used in Auto rotation because $0 credits always 429):
export const OPENAI_MODELS = Object.freeze([
  'gpt-4o-mini',
]);
export const OPENAI_AUTO_MODELS = OPENAI_MODELS;

// Credit-based providers: Mistral CONNECTED (last resort only), Cerebras DISCONNECTED (setup kept)
export const CEREBRAS_MODELS = Object.freeze(['llama-3.3-70b']);
export const MISTRAL_MODELS = Object.freeze(['mistral-small-latest']);
export const LAST_RESORT_PROVIDERS = Object.freeze(['cerebras', 'mistral']);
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

// Active Auto order: Groq -> OpenRouter -> Gemini Low -> Gemini High -> Mistral (last resort)
export const AUTO_PROVIDER_ORDER = Object.freeze([
  'groq',
  'openrouter',
  'gemini',
  'mistral',
]);

export const VALID_PROVIDERS = Object.freeze([
  'auto',
  'groq',
  'openrouter',
  'gemini',
  'cerebras',
  'mistral',
  'openai',
]);
export const VALID_PROVIDER_MODES = Object.freeze([
  'auto',
  'groq',
  'openrouter',
  'gemini',
  'cerebras',
  'mistral',
  'openai',
  ...GROQ_MODELS,
  ...OPENROUTER_MODELS,
  ...GEMINI_MODELS,
  ...CEREBRAS_MODELS,
  ...MISTRAL_MODELS,
  ...OPENAI_MODELS,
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

export function hasOpenAiApiKey() {
  return String(process.env.OPENAI_API_KEY || '').trim().length > 0;
}

// Separate xAI Grok check — NEVER treat Groq as Grok.
export function hasGrokApiKey() {
  return String(process.env.GROK_API_KEY || process.env.XAI_API_KEY || '').trim().length > 0;
}

export function getPresentKeyNames() {
  const names = [];
  if (hasGroqApiKey()) names.push('GROQ_API_KEY');
  if (hasOpenRouterApiKey()) names.push('OPENROUTER_API_KEY');
  if (hasGeminiApiKey()) names.push('GEMINI_API_KEY');
  if (hasCerebrasApiKey()) names.push('CEREBRAS_API_KEY');
  if (hasMistralApiKey()) names.push('MISTRAL_API_KEY');
  if (hasOpenAiApiKey()) names.push('OPENAI_API_KEY');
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

function getOpenAiApiKey() {
  return String(process.env.OPENAI_API_KEY || '').trim();
}

export function getGeminiModelName() {
  return GEMINI_MODELS[0];
}

export function getGroqDefaultModelName() {
  return GROQ_AUTO_MODELS[0];
}

export function getProviderForMode(mode) {
  const m = String(mode || '').trim();
  if (m === 'groq' || GROQ_MODELS.includes(m)) return 'groq';
  if (m === 'openrouter' || OPENROUTER_MODELS.includes(m)) return 'openrouter';
  if (m === 'gemini' || GEMINI_MODELS.includes(m)) return 'gemini';
  if (m === 'cerebras' || CEREBRAS_MODELS.includes(m)) return 'cerebras';
  if (m === 'mistral' || MISTRAL_MODELS.includes(m)) return 'mistral';
  if (m === 'openai' || OPENAI_MODELS.includes(m)) return 'openai';
  return 'auto';
}

export function isNoCreditsError(status, errorText = '') {
  if (status === 402) return true;
  if (status !== 429) return false;
  return /insufficient_quota|exceeded.*quota|no credits|credits?\s*remaining|billing|payment required|out of credits/i.test(
    String(errorText || '')
  );
}

export function createInitialProviderStats() {
  return {
    groq: { calls: 0, ok: 0, errors: 0, creditsDisabled: false, disabledReason: null, disabledAt: null },
    openrouter: { calls: 0, ok: 0, errors: 0, creditsDisabled: false, disabledReason: null, disabledAt: null },
    gemini: { calls: 0, ok: 0, errors: 0, creditsDisabled: false, disabledReason: null, disabledAt: null },
    cerebras: { calls: 0, ok: 0, errors: 0, creditsDisabled: false, disabledReason: null, disabledAt: null },
    mistral: { calls: 0, ok: 0, errors: 0, creditsDisabled: false, disabledReason: null, disabledAt: null },
    openai: { calls: 0, ok: 0, errors: 0, creditsDisabled: true, disabledReason: 'Excluded from Auto ($0 credits)', disabledAt: null },
  };
}

export function normalizeProviderStats(existing) {
  const base = createInitialProviderStats();
  if (!existing || typeof existing !== 'object') return base;
  for (const p of ['groq', 'openrouter', 'gemini', 'cerebras', 'mistral', 'openai']) {
    const prev = existing[p];
    if (!prev || typeof prev !== 'object') continue;
    base[p] = {
      calls: Number(prev.calls) || 0,
      ok: Number(prev.ok) || 0,
      errors: Number(prev.errors) || 0,
      creditsDisabled: Boolean(prev.creditsDisabled),
      disabledReason: typeof prev.disabledReason === 'string' ? prev.disabledReason : null,
      disabledAt: typeof prev.disabledAt === 'string' ? prev.disabledAt : null,
    };
  }
  return base;
}

const ALL_KNOWN_MODELS = [
  ...GROQ_MODELS,
  ...OPENROUTER_MODELS,
  ...GEMINI_MODELS,
  ...CEREBRAS_MODELS,
  ...MISTRAL_MODELS,
  ...OPENAI_MODELS,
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
  // Strip optional <think>...</think> blocks emitted by reasoning models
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

function buildChatJsonInstruction(kind) {
  if (kind === 'dream') {
    return (
      '\n\nReturn ONLY a valid JSON object (no markdown fences, no commentary) with keys: ' +
      'dream (string, max 280 chars), newGoal (string or null), ' +
      'summary (string, up to 5 concise lines separated by \\n), sheetLine (string or null).'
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

function rotateArray(arr, offset) {
  if (!Array.isArray(arr) || arr.length <= 1) return [...(arr || [])];
  const shift = ((Number(offset) || 0) % arr.length + arr.length) % arr.length;
  return [...arr.slice(shift), ...arr.slice(0, shift)];
}

/**
 * Builds the STRICT Auto rotation plan (SAVE CREDITS!):
 *   Groq -> OpenRouter -> Gemini Low -> Gemini High -> Cerebras (last resort) -> Mistral (last resort)
 * - NEVER uses OpenAI (gpt-4o-mini has $0 credits).
 * - NEVER tries Cerebras or Mistral if Groq / OpenRouter / Gemini Low / Gemini High succeeds.
 */
export function buildInterleavedAutoPlan({
  groqModels = GROQ_AUTO_MODELS,
  openRouterModels = OPENROUTER_AUTO_MODELS,
  geminiLowModels = GEMINI_LOW_MODELS,
  geminiHighModels = GEMINI_HIGH_MODELS,
  geminiModels = null,
  cerebrasModels = CEREBRAS_MODELS,
  mistralModels = MISTRAL_MODELS,
  hasGroq = false,
  hasOpenRouter = false,
  hasGemini = false,
  hasCerebras = false,
  hasMistral = false,
  cerebrasConnected = false,
  mistralConnected = true,
}) {
  const rawSteps = [];
  if (hasGroq) {
    for (const model of groqModels || []) rawSteps.push({ provider: 'groq', model });
  }
  if (hasOpenRouter) {
    for (const model of openRouterModels || []) rawSteps.push({ provider: 'openrouter', model });
  }
  if (hasGemini) {
    if (Array.isArray(geminiModels) && geminiModels.length > 0 && !geminiLowModels && !geminiHighModels) {
      for (const model of geminiModels) rawSteps.push({ provider: 'gemini', model });
    } else {
      for (const model of geminiLowModels || []) rawSteps.push({ provider: 'gemini', model });
      for (const model of geminiHighModels || []) rawSteps.push({ provider: 'gemini', model });
    }
  }
  // CREDIT-BASED LAST RESORT ONLY — NEVER included when disconnected (default: disconnected):
  if (hasCerebras && cerebrasConnected) {
    for (const model of cerebrasModels || []) rawSteps.push({ provider: 'cerebras', model, lastResort: true });
  }
  if (hasMistral && mistralConnected) {
    for (const model of mistralModels || []) rawSteps.push({ provider: 'mistral', model, lastResort: true });
  }

  const seen = new Set();
  const deduped = [];
  for (const step of rawSteps) {
    const key = `${step.provider}:${step.model}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(step);
  }
  return deduped;
}

export function formatRotationTrail(attempts) {
  if (!Array.isArray(attempts) || attempts.length === 0) return '';
  const providerTag = (p) => {
    if (p === 'groq') return 'Groq';
    if (p === 'openrouter') return 'OpenRouter';
    if (p === 'gemini') return 'Gemini';
    if (p === 'cerebras') return 'Cerebras';
    if (p === 'mistral') return 'Mistral';
    if (p === 'openai') return 'OpenAI';
    return p;
  };
  if (attempts.length === 1) {
    const a = attempts[0];
    const isLR = a.provider === 'cerebras' || a.provider === 'mistral';
    return a.ok
      ? `${isLR ? 'using ' : ''}${a.provider}/${a.model}${isLR ? ' last resort' : ''} (OK${a.ms != null ? `, ${a.ms}ms` : ''})`
      : `${providerTag(a.provider)} (${a.model}) failed status=${a.status ?? 0} (${String(a.error || 'error').slice(0, 90)})`;
  }
  const parts = [];
  for (let i = 0; i < attempts.length; i += 1) {
    const a = attempts[i];
    const isLR = a.provider === 'cerebras' || a.provider === 'mistral';
    if (a.ok) {
      parts.push(
        isLR
          ? `using ${providerTag(a.provider)} (${a.model}) last resort (OK${a.ms != null ? `, ${a.ms}ms` : ''})`
          : `fallback ${providerTag(a.provider)} (${a.model}) (OK${a.ms != null ? `, ${a.ms}ms` : ''})`
      );
    } else {
      parts.push(
        `${providerTag(a.provider)} (${a.model})${isLR ? ' last resort' : ''} failed status=${a.status ?? 0} (${String(a.error || 'error').slice(0, 65)})`
      );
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
}) {
  const buildBody = (withJsonFormat) => ({
    model,
    ...(withJsonFormat ? { response_format: { type: 'json_object' } } : {}),
    messages: [
      { role: 'system', content: systemText + buildChatJsonInstruction(kind) },
      { role: 'user', content: JSON.stringify(userPayload) },
    ],
  });

  console.log(`[CAPPYLORD] llm try | provider=${provider} | key=${keyName} | kind=${kind} | model=${model}`);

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
        signal: AbortSignal.timeout(CONFIG.geminiTimeoutMs),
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
    // Some OpenRouter :free backends reject response_format=json_object with HTTP 400.
    // Retry once without response_format (system prompt still enforces strict JSON) before failing over.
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

async function callSingleGroqModel({ model, apiKey, systemText, userPayload, kind }) {
  return callOpenAiCompatibleChat({
    provider: 'groq',
    keyName: 'GROQ_API_KEY',
    endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
    model,
    apiKey,
    systemText,
    userPayload,
    kind,
  });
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
    extraHeaders: {
      'HTTP-Referer': 'https://cappy-lord-world.netlify.app',
      'X-Title': 'CAPPYLORD',
    },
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
  });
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
  });
}

async function callSingleOpenAiModel({ model, apiKey, systemText, userPayload, kind }) {
  return callOpenAiCompatibleChat({
    provider: 'openai',
    keyName: 'OPENAI_API_KEY',
    endpointUrl: 'https://api.openai.com/v1/chat/completions',
    model,
    apiKey,
    systemText,
    userPayload,
    kind,
  });
}

/**
 * Multi-provider LLM router with strict cost-saving order:
 *   Groq -> OpenRouter -> Gemini Low -> Gemini High -> Cerebras (last resort) -> Mistral (last resort)
 * - NEVER uses Cerebras or Mistral if Groq / OpenRouter / Gemini worked.
 * - NEVER uses OpenAI gpt-4o-mini in Auto rotation ($0 credits, always 429s).
 */
export async function callGeminiWithRotation({
  systemText,
  userPayload,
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
  const geminiKey = getGeminiApiKey();
  const groqKey = getGroqApiKey();
  const openRouterKey = getOpenRouterApiKey();
  const cerebrasKey = getCerebrasApiKey();
  const mistralKey = getMistralApiKey();
  const openAiKey = getOpenAiApiKey();
  const rotIdx = Math.max(0, Number(autoRotationIndex) || 0);
  const nextAutoRotationIndex = mode === 'auto' ? (rotIdx + 1) % 1_000_000 : rotIdx;

  const keyForProvider = (provider) => {
    if (provider === 'groq') return { apiKey: groqKey, keyName: 'GROQ_API_KEY' };
    if (provider === 'openrouter') return { apiKey: openRouterKey, keyName: 'OPENROUTER_API_KEY' };
    if (provider === 'cerebras') return { apiKey: cerebrasKey, keyName: 'CEREBRAS_API_KEY' };
    if (provider === 'mistral') return { apiKey: mistralKey, keyName: 'MISTRAL_API_KEY' };
    if (provider === 'openai') return { apiKey: openAiKey, keyName: 'OPENAI_API_KEY' };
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

  const plan = [];

  if (mode === 'auto') {
    const ordered = buildInterleavedAutoPlan({
      groqModels: GROQ_AUTO_MODELS,
      openRouterModels: getProviderModelCandidates(OPENROUTER_AUTO_MODELS, 'OpenRouter'),
      geminiLowModels: getProviderModelCandidates(GEMINI_LOW_MODELS, 'Gemini Low'),
      geminiHighModels: getProviderModelCandidates(GEMINI_HIGH_MODELS, 'Gemini High'),
      cerebrasModels: CEREBRAS_MODELS,
      mistralModels: MISTRAL_MODELS,
      hasGroq: Boolean(groqKey),
      hasOpenRouter: Boolean(openRouterKey),
      hasGemini: Boolean(geminiKey),
      hasCerebras: Boolean(cerebrasKey),
      hasMistral: Boolean(mistralKey),
      cerebrasConnected: conns.cerebras,
      mistralConnected: conns.mistral,
    });
    for (const step of ordered) {
      const { apiKey, keyName } = keyForProvider(step.provider);
      plan.push({ provider: step.provider, model: step.model, apiKey, keyName });
    }
  } else if (mode === 'groq') {
    if (groqKey) {
      for (const model of GROQ_AUTO_MODELS) {
        plan.push({ provider: 'groq', model, apiKey: groqKey, keyName: 'GROQ_API_KEY' });
      }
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
  } else if (mode === 'cerebras') {
    if (cerebrasKey && conns.cerebras) {
      for (const model of CEREBRAS_MODELS) {
        plan.push({ provider: 'cerebras', model, apiKey: cerebrasKey, keyName: 'CEREBRAS_API_KEY' });
      }
    }
  } else if (mode === 'mistral') {
    if (mistralKey && conns.mistral) {
      for (const model of MISTRAL_MODELS) {
        plan.push({ provider: 'mistral', model, apiKey: mistralKey, keyName: 'MISTRAL_API_KEY' });
      }
    }
  } else if (mode === 'openai') {
    if (openAiKey) {
      for (const model of OPENAI_AUTO_MODELS) {
        plan.push({ provider: 'openai', model, apiKey: openAiKey, keyName: 'OPENAI_API_KEY' });
      }
    }
  } else if (GROQ_MODELS.includes(mode)) {
    if (groqKey) plan.push({ provider: 'groq', model: mode, apiKey: groqKey, keyName: 'GROQ_API_KEY' });
  } else if (OPENROUTER_MODELS.includes(mode)) {
    if (openRouterKey) plan.push({ provider: 'openrouter', model: mode, apiKey: openRouterKey, keyName: 'OPENROUTER_API_KEY' });
  } else if (GEMINI_MODELS.includes(mode)) {
    if (geminiKey) plan.push({ provider: 'gemini', model: mode, apiKey: geminiKey, keyName: 'GEMINI_API_KEY' });
  } else if (CEREBRAS_MODELS.includes(mode)) {
    if (cerebrasKey && conns.cerebras) {
      plan.push({ provider: 'cerebras', model: mode, apiKey: cerebrasKey, keyName: 'CEREBRAS_API_KEY' });
    }
  } else if (MISTRAL_MODELS.includes(mode)) {
    if (mistralKey && conns.mistral) {
      plan.push({ provider: 'mistral', model: mode, apiKey: mistralKey, keyName: 'MISTRAL_API_KEY' });
    }
  } else if (OPENAI_MODELS.includes(mode)) {
    if (openAiKey) plan.push({ provider: 'openai', model: mode, apiKey: openAiKey, keyName: 'OPENAI_API_KEY' });
  }

  if (plan.length === 0) {
    const inferredProvider = getProviderForMode(mode);
    const missingMap = {
      groq: { keyName: 'GROQ_API_KEY', model: GROQ_AUTO_MODELS[0], err: 'GROQ_API_KEY missing (cannot call Groq GPT-OSS)' },
      openrouter: { keyName: 'OPENROUTER_API_KEY', model: OPENROUTER_AUTO_MODELS[0], err: 'OPENROUTER_API_KEY missing (cannot call OpenRouter)' },
      gemini: { keyName: 'GEMINI_API_KEY', model: GEMINI_MODELS[0], err: 'GEMINI_API_KEY missing (cannot call Gemini)' },
      cerebras: {
        keyName: 'CEREBRAS_API_KEY',
        model: CEREBRAS_MODELS[0],
        err: !conns.cerebras
          ? 'Cerebras - Disconnected - Setup kept (click Reconnect in Admin to use)'
          : 'CEREBRAS_API_KEY missing (cannot call Cerebras)',
      },
      mistral: {
        keyName: 'MISTRAL_API_KEY',
        model: MISTRAL_MODELS[0],
        err: !conns.mistral
          ? 'Mistral - Disconnected - Setup kept (click Reconnect in Admin to use)'
          : 'MISTRAL_API_KEY missing (cannot call Mistral)',
      },
      openai: { keyName: 'OPENAI_API_KEY', model: OPENAI_AUTO_MODELS[0], err: 'OPENAI_API_KEY missing (cannot call OpenAI)' },
      auto: {
        keyName: 'LLM_API_KEYS',
        model: GROQ_AUTO_MODELS[0],
        err: 'No connected LLM API keys present (need GROQ_API_KEY, OPENROUTER_API_KEY, or GEMINI_API_KEY)',
      },
    };
    const mInfo = missingMap[inferredProvider] || missingMap.auto;
    console.error(`[CAPPYLORD] llm SKIPPED (${kind}): ${mInfo.err}`);
    return {
      ok: false,
      status: 0,
      keyName: mInfo.keyName,
      error: mInfo.err,
      attempts: [{ provider: inferredProvider === 'auto' ? 'groq' : inferredProvider, model: mInfo.model, keyName: mInfo.keyName, ok: false, status: 0, error: mInfo.err }],
      rotationTrail: `${inferredProvider} failed (${mInfo.err})`,
      nextAutoRotationIndex,
      modelStats: stats,
      providerStats: pStats,
    };
  }

  const attempts = [];
  let lastError = 'all_models_failed';
  let lastStatus = 0;
  let lastKeyName = plan[0].keyName;

  for (const step of plan) {
    const { provider, model, apiKey, keyName } = step;
    const rec = stats[model] || { calls: 0, ok: 0, errors: 0, notFoundCount: 0, retiredDate: null, lastError: null, lastUsedAt: null, statsDate: trinidadDate };
    stats[model] = rec;
    rec.calls += 1;
    rec.lastUsedAt = trinidadIso || new Date().toISOString();
    pStats[provider] = pStats[provider] || { calls: 0, ok: 0, errors: 0 };
    pStats[provider].calls += 1;

    const isLastResort = provider === 'cerebras' || provider === 'mistral';
    if (isLastResort && mode === 'auto') {
      console.warn(`[CAPPYLORD] llm LAST RESORT | All free providers failed — using ${provider}/${model} (credit-based)`);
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
    } else if (provider === 'cerebras') {
      res = await callSingleCerebrasModel({
        model,
        apiKey,
        systemText,
        userPayload,
        kind,
      });
    } else if (provider === 'mistral') {
      res = await callSingleMistralModel({
        model,
        apiKey,
        systemText,
        userPayload,
        kind,
      });
    } else if (provider === 'openai') {
      res = await callSingleOpenAiModel({
        model,
        apiKey,
        systemText,
        userPayload,
        kind,
      });
    } else {
      res = await callSingleGroqModel({
        model,
        apiKey,
        systemText,
        userPayload,
        kind,
      });
    }
    const elapsedMs = Date.now() - t0;

    if (res.ok) {
      rec.ok += 1;
      rec.notFoundCount = 0;
      rec.lastError = null;
      pStats[provider].ok += 1;
      if (provider !== 'openai' && pStats[provider].creditsDisabled) {
        pStats[provider].creditsDisabled = false;
        pStats[provider].disabledReason = null;
        pStats[provider].disabledAt = null;
      }
      attempts.push({ provider, model, keyName, ok: true, status: res.status, ms: elapsedMs });
      const rotationTrail = formatRotationTrail(attempts);
      if (attempts.length > 1 || isLastResort) {
        console.log(`[CAPPYLORD] llm ROTATION TRAIL | ${rotationTrail}`);
      } else {
        console.log(`[CAPPYLORD] llm OK | ${rotationTrail}`);
      }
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
      };
    }

    rec.errors += 1;
    rec.lastError = res.error;
    pStats[provider].errors += 1;
    if (provider === 'openai' && isNoCreditsError(res.status, res.error)) {
      pStats.openai.creditsDisabled = true;
      pStats.openai.disabledReason = 'OpenAI 429: no credits remaining (excluded from Auto)';
      pStats.openai.disabledAt = trinidadIso || new Date().toISOString();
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
  console.warn(`[CAPPYLORD] llm ROTATION FAILED | ${rotationTrail}`);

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
  };
}

