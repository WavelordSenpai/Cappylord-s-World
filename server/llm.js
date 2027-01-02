// ============================================================================
// CAPPYLORD V1 — server/llm.js
// Multi-provider LLM rotation engine:
//   - Groq       (GROQ_API_KEY):       default auto model is openai/gpt-oss-120b ONLY;
//                                      llama-3.3-70b-versatile & llama-3.1-8b-instant
//                                      are manual-selection options only.
//   - OpenRouter (OPENROUTER_API_KEY): 3 FREE ($0) models in order:
//                                      1. deepseek/deepseek-chat-v3-0324:free
//                                      2. meta-llama/llama-3.3-70b-instruct:free
//                                      3. qwen/qwen3-235b-a22b:free
//   - OpenAI     (OPENAI_API_KEY):     gpt-4o-mini
//   - Gemini     (GEMINI_API_KEY):     rotates across GEMINI_AUTO_MODELS / GEMINI_MODELS
//   - Grok       (xAI, GROK_API_KEY / XAI_API_KEY): separate provider; unavailable unless key set.
//
// Auto rotation order: Groq -> OpenRouter -> OpenAI -> Gemini -> Groq -> OpenRouter -> OpenAI -> Gemini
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

// Live-verified FAST working Gemini models for Auto rotation:
export const GEMINI_AUTO_MODELS = Object.freeze([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
]);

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

// OpenRouter FREE ($0) models in exact failover priority order:
export const OPENROUTER_MODELS = Object.freeze([
  'deepseek/deepseek-chat-v3-0324:free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'qwen/qwen3-235b-a22b:free',
]);
export const OPENROUTER_AUTO_MODELS = OPENROUTER_MODELS;

// OpenAI:
export const OPENAI_MODELS = Object.freeze([
  'gpt-4o-mini',
]);
export const OPENAI_AUTO_MODELS = OPENAI_MODELS;

export const AUTO_PROVIDER_ORDER = Object.freeze(['groq', 'openrouter', 'openai', 'gemini']);

export const VALID_PROVIDERS = Object.freeze(['auto', 'groq', 'openrouter', 'openai', 'gemini']);
export const VALID_PROVIDER_MODES = Object.freeze([
  'auto',
  'groq',
  'openrouter',
  'openai',
  'gemini',
  ...GROQ_MODELS,
  ...OPENROUTER_MODELS,
  ...OPENAI_MODELS,
  ...GEMINI_MODELS,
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
  if (hasOpenAiApiKey()) names.push('OPENAI_API_KEY');
  if (hasGeminiApiKey()) names.push('GEMINI_API_KEY');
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
  if (m === 'openai' || OPENAI_MODELS.includes(m)) return 'openai';
  if (m === 'gemini' || GEMINI_MODELS.includes(m)) return 'gemini';
  return 'auto';
}

export function createInitialProviderStats() {
  return {
    groq: { calls: 0, ok: 0, errors: 0 },
    openrouter: { calls: 0, ok: 0, errors: 0 },
    openai: { calls: 0, ok: 0, errors: 0 },
    gemini: { calls: 0, ok: 0, errors: 0 },
  };
}

export function normalizeProviderStats(existing) {
  const base = createInitialProviderStats();
  if (!existing || typeof existing !== 'object') return base;
  for (const p of ['groq', 'openrouter', 'openai', 'gemini']) {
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

const ALL_KNOWN_MODELS = [...GROQ_MODELS, ...OPENROUTER_MODELS, ...OPENAI_MODELS, ...GEMINI_MODELS];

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
 * Builds the interleaved 4-provider Auto rotation plan:
 *   Groq -> OpenRouter -> OpenAI -> Gemini -> Groq -> OpenRouter -> OpenAI -> Gemini
 * Starts at the provider corresponding to rotIdx (so consecutive ticks rotate across ALL available providers),
 * and every tick contains ALL configured providers/models as failover hops (never Gemini-only, never fallback-only).
 */
export function buildInterleavedAutoPlan({
  groqModels = GROQ_AUTO_MODELS,
  openRouterModels = OPENROUTER_AUTO_MODELS,
  openAiModels = OPENAI_AUTO_MODELS,
  geminiModels = GEMINI_AUTO_MODELS,
  hasGroq = false,
  hasOpenRouter = false,
  hasOpenAi = false,
  hasGemini = false,
  rotIdx = 0,
}) {
  const byProvider = {
    groq: hasGroq ? [...(groqModels || [])] : [],
    openrouter: hasOpenRouter ? [...(openRouterModels || [])] : [],
    openai: hasOpenAi ? [...(openAiModels || [])] : [],
    gemini: hasGemini ? [...(geminiModels || [])] : [],
  };

  const activeProviders = AUTO_PROVIDER_ORDER.filter((p) => byProvider[p].length > 0);
  if (activeProviders.length === 0) return [];

  // Interleave across providers:
  // Round 0: Groq[0] -> OpenRouter[0] -> OpenAI[0] -> Gemini[0]
  // Round 1: Groq[0] -> OpenRouter[1] -> OpenAI[0] -> Gemini[1]
  // Round 2: OpenRouter[2]
  const maxDepth = Math.max(...activeProviders.map((p) => byProvider[p].length));
  const rawCycle = [];
  for (let depth = 0; depth < maxDepth; depth += 1) {
    for (const p of activeProviders) {
      const list = byProvider[p];
      const model = list[depth % list.length];
      rawCycle.push({ provider: p, model });
    }
  }

  // Rotate starting hop across ticks so Auto rotates evenly across providers:
  // tick 0 starts on Groq (idx 0), tick 1 on OpenRouter (idx 1), tick 2 on OpenAI (idx 2), tick 3 on Gemini (idx 3), etc.
  const shift = ((Number(rotIdx) || 0) % activeProviders.length + activeProviders.length) % activeProviders.length;
  const rotated = rotateArray(rawCycle, shift);

  // Deduplicate within a single tick's failover plan so a failed provider/model isn't retried in a loop.
  const seen = new Set();
  const deduped = [];
  for (const step of rotated) {
    const key = `${step.provider}:${step.model}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(step);
  }
  return deduped;
}

export function formatRotationTrail(attempts) {
  if (!Array.isArray(attempts) || attempts.length === 0) return '';
  if (attempts.length === 1) {
    const a = attempts[0];
    return a.ok
      ? `${a.provider}/${a.model} (OK${a.ms != null ? `, ${a.ms}ms` : ''})`
      : `Tried ${a.provider}/${a.model} -> failed status=${a.status ?? 0} (${String(a.error || 'error').slice(0, 90)})`;
  }
  const parts = [];
  for (let i = 0; i < attempts.length; i += 1) {
    const a = attempts[i];
    if (a.ok) {
      parts.push(`fallback ${a.provider}/${a.model} (OK${a.ms != null ? `, ${a.ms}ms` : ''})`);
    } else {
      const prefix = i === 0 ? 'Tried ' : 'fallback ';
      parts.push(
        `${prefix}${a.provider}/${a.model} -> failed status=${a.status ?? 0} (${String(a.error || 'error').slice(0, 70)})`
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
 * Multi-provider LLM router with REAL Auto rotation:
 * - auto:       Rotates across Groq -> OpenRouter -> OpenAI -> Gemini (all configured keys).
 * - groq:       Groq GPT-OSS (openai/gpt-oss-120b) only.
 * - openrouter: OpenRouter FREE ($0) models in order (deepseek -> llama -> qwen).
 * - openai:     OpenAI gpt-4o-mini only.
 * - gemini:     Gemini auto models only.
 * - exact model string: that exact model only.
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
  trinidadDate = '',
  trinidadIso = '',
  inlineImages = [],
}) {
  const stats = resetDailyModelRetirements(modelStats, trinidadDate);
  const pStats = normalizeProviderStats(providerStats);
  const mode = isValidProviderMode(providerMode) ? providerMode.trim() : 'auto';
  const geminiKey = getGeminiApiKey();
  const groqKey = getGroqApiKey();
  const openRouterKey = getOpenRouterApiKey();
  const openAiKey = getOpenAiApiKey();
  const rotIdx = Math.max(0, Number(autoRotationIndex) || 0);
  const nextAutoRotationIndex = mode === 'auto' ? (rotIdx + 1) % 1_000_000 : rotIdx;

  const keyForProvider = (provider) => {
    if (provider === 'groq') return { apiKey: groqKey, keyName: 'GROQ_API_KEY' };
    if (provider === 'openrouter') return { apiKey: openRouterKey, keyName: 'OPENROUTER_API_KEY' };
    if (provider === 'openai') return { apiKey: openAiKey, keyName: 'OPENAI_API_KEY' };
    return { apiKey: geminiKey, keyName: 'GEMINI_API_KEY' };
  };

  const getGeminiCandidates = (sourceList = GEMINI_AUTO_MODELS) => {
    let gCandidates = sourceList.filter((m) => stats[m]?.retiredDate !== trinidadDate);
    if (gCandidates.length === 0) {
      console.warn('[CAPPYLORD] llm all active Gemini auto models retired for today — retrying full list');
      for (const m of sourceList) {
        if (stats[m]) {
          stats[m].retiredDate = null;
          stats[m].notFoundCount = 0;
        }
      }
      gCandidates = [...sourceList];
    }
    return gCandidates;
  };

  const plan = [];

  if (mode === 'auto') {
    const interleaved = buildInterleavedAutoPlan({
      groqModels: GROQ_AUTO_MODELS,
      openRouterModels: OPENROUTER_AUTO_MODELS,
      openAiModels: OPENAI_AUTO_MODELS,
      geminiModels: getGeminiCandidates(GEMINI_AUTO_MODELS),
      hasGroq: Boolean(groqKey),
      hasOpenRouter: Boolean(openRouterKey),
      hasOpenAi: Boolean(openAiKey),
      hasGemini: Boolean(geminiKey),
      rotIdx,
    });
    for (const step of interleaved) {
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
      for (const model of OPENROUTER_AUTO_MODELS) {
        plan.push({ provider: 'openrouter', model, apiKey: openRouterKey, keyName: 'OPENROUTER_API_KEY' });
      }
    }
  } else if (mode === 'openai') {
    if (openAiKey) {
      for (const model of OPENAI_AUTO_MODELS) {
        plan.push({ provider: 'openai', model, apiKey: openAiKey, keyName: 'OPENAI_API_KEY' });
      }
    }
  } else if (mode === 'gemini') {
    if (geminiKey) {
      const rotatedGemini = rotateArray(getGeminiCandidates(GEMINI_AUTO_MODELS), rotIdx);
      for (const model of rotatedGemini) {
        plan.push({ provider: 'gemini', model, apiKey: geminiKey, keyName: 'GEMINI_API_KEY' });
      }
    }
  } else if (GROQ_MODELS.includes(mode)) {
    if (groqKey) plan.push({ provider: 'groq', model: mode, apiKey: groqKey, keyName: 'GROQ_API_KEY' });
  } else if (OPENROUTER_MODELS.includes(mode)) {
    if (openRouterKey) plan.push({ provider: 'openrouter', model: mode, apiKey: openRouterKey, keyName: 'OPENROUTER_API_KEY' });
  } else if (OPENAI_MODELS.includes(mode)) {
    if (openAiKey) plan.push({ provider: 'openai', model: mode, apiKey: openAiKey, keyName: 'OPENAI_API_KEY' });
  } else if (GEMINI_MODELS.includes(mode)) {
    if (geminiKey) plan.push({ provider: 'gemini', model: mode, apiKey: geminiKey, keyName: 'GEMINI_API_KEY' });
  }

  if (plan.length === 0) {
    const inferredProvider = getProviderForMode(mode);
    const missingMap = {
      groq: { keyName: 'GROQ_API_KEY', model: GROQ_AUTO_MODELS[0], err: 'GROQ_API_KEY missing (cannot call Groq GPT-OSS)' },
      openrouter: { keyName: 'OPENROUTER_API_KEY', model: OPENROUTER_AUTO_MODELS[0], err: 'OPENROUTER_API_KEY missing (cannot call OpenRouter)' },
      openai: { keyName: 'OPENAI_API_KEY', model: OPENAI_AUTO_MODELS[0], err: 'OPENAI_API_KEY missing (cannot call OpenAI)' },
      gemini: { keyName: 'GEMINI_API_KEY', model: GEMINI_MODELS[0], err: 'GEMINI_API_KEY missing (cannot call Gemini)' },
      auto: { keyName: 'LLM_API_KEYS', model: GROQ_AUTO_MODELS[0], err: 'No LLM API keys present (need GROQ_API_KEY, OPENROUTER_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY)' },
    };
    const mInfo = missingMap[inferredProvider] || missingMap.auto;
    console.error(`[CAPPYLORD] llm SKIPPED (${kind}): ${mInfo.err}`);
    return {
      ok: false,
      status: 0,
      keyName: mInfo.keyName,
      error: mInfo.err,
      attempts: [{ provider: inferredProvider === 'auto' ? 'groq' : inferredProvider, model: mInfo.model, keyName: mInfo.keyName, ok: false, status: 0, error: mInfo.err }],
      rotationTrail: `Tried ${inferredProvider} -> failed (${mInfo.err})`,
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
      attempts.push({ provider, model, keyName, ok: true, status: res.status, ms: elapsedMs });
      const rotationTrail = formatRotationTrail(attempts);
      if (attempts.length > 1) {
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
    lastError = `${provider}/${model} [${keyName}] status=${res.status || 0} (${elapsedMs}ms): ${res.error}`;
    lastStatus = res.status || 0;
    lastKeyName = keyName;
    attempts.push({ provider, model, keyName, ok: false, status: res.status || 0, ms: elapsedMs, error: res.error });

    if (provider === 'gemini' && res.status === 404) {
      rec.notFoundCount += 1;
      if (rec.notFoundCount >= 2) {
        rec.retiredDate = trinidadDate;
        console.warn(
          `[CAPPYLORD] llm RETIRED for today (${trinidadDate}) | provider=gemini | model=${model} | reason=404 x${rec.notFoundCount}`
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

