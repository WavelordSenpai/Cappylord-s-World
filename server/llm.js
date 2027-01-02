// ============================================================================
// CAPPYLORD V1 — server/llm.js
// Dual-provider LLM rotation engine:
//   - Gemini (GEMINI_API_KEY): rotates across GEMINI_MODELS
//   - Groq   (GROQ_API_KEY):   default auto model is openai/gpt-oss-120b ONLY;
//                              llama-3.3-70b-versatile & llama-3.1-8b-instant
//                              are manual-selection options only.
//   - Grok   (xAI, GROK_API_KEY / XAI_API_KEY): completely separate provider.
//                              Never confused with Groq; unavailable unless key set.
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

// Live-verified FAST working Gemini models for Auto rotation (2027-01-02):
//   gemini-3.5-flash-lite (200 OK ~1.1s, occasional 503), gemini-3.1-flash-lite (200 OK ~1.0-4.9s, rock solid)
// Excluded from Auto for now (still selectable manually in GEMINI_MODELS):
//   gemini-helium (timed out at 20,002ms twice during live rotation),
//   gemini-3.8-flash (503 high demand), gemini-3.6-flash (503 / 20s timeout), gemini-4-hydrogen (503 / 20s timeout)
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

// Separate xAI Grok check — NEVER treat Groq as Grok.
export function hasGrokApiKey() {
  return String(process.env.GROK_API_KEY || process.env.XAI_API_KEY || '').trim().length > 0;
}

export function getPresentKeyNames() {
  const names = [];
  if (hasGeminiApiKey()) names.push('GEMINI_API_KEY');
  if (hasGroqApiKey()) names.push('GROQ_API_KEY');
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

export function getGeminiModelName() {
  return GEMINI_MODELS[0];
}

export function getGroqDefaultModelName() {
  return GROQ_AUTO_MODELS[0];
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
    'toolCall ({name:string, args:{name,kind,place,mode,connects_to,description,note,meaning,direction,size,terrain,mood,time_of_day,url,id,option,medium,surface,inspired_by,placement,tools,x,z,rotation,scale,objects}}|null), ' +
    'goalUpdate ({op:"add"|"progress"|"drop", id:string|null, text:string|null, importance:number|null}|null).'
  );
}

function rotateArray(arr, offset) {
  if (!Array.isArray(arr) || arr.length <= 1) return [...(arr || [])];
  const shift = ((Number(offset) || 0) % arr.length + arr.length) % arr.length;
  return [...arr.slice(shift), ...arr.slice(0, shift)];
}

export function buildInterleavedAutoPlan({ geminiModels, groqModels, hasGemini, hasGroq, rotIdx = 0 }) {
  const gList = hasGemini ? [...(geminiModels || [])] : [];
  const qList = hasGroq ? [...(groqModels || [])] : [];
  if (gList.length === 0 && qList.length === 0) return [];
  if (gList.length > 0 && qList.length === 0) return rotateArray(gList.map((m) => ({ provider: 'gemini', model: m })), rotIdx);
  if (qList.length > 0 && gList.length === 0) return rotateArray(qList.map((m) => ({ provider: 'groq', model: m })), rotIdx);

  // True alternating cycle:
  //   gemini[0] -> groq[0] -> gemini[1] -> groq[0] -> gemini[2] -> groq[0] ...
  const cycle = [];
  for (let i = 0; i < gList.length; i += 1) {
    cycle.push({ provider: 'gemini', model: gList[i] });
    cycle.push({ provider: 'groq', model: qList[i % qList.length] });
  }
  const rotated = rotateArray(cycle, rotIdx);
  // Deduplicate within a single tick's failover plan so a failing model/provider isn't retried twice in the same tick.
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
      const prefix = i === 0 ? 'Tried ' : 'tried ';
      parts.push(`${prefix}${a.provider}/${a.model} -> failed status=${a.status ?? 0} (${String(a.error || 'error').slice(0, 70)})`);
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

  // NOTE: Do NOT send temperature, top_p, or top_k per spec.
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
    const parsed = JSON.parse(stripMarkdownFence(text));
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

  console.log(`[CAPPYLORD] llm try | provider=groq | key=GROQ_API_KEY | kind=${kind} | model=${model}`);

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
    return { ok: false, status: 0, keyName: 'GROQ_API_KEY', error: `network/timeout: ${msg}` };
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
      keyName: 'GROQ_API_KEY',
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
      keyName: 'GROQ_API_KEY',
      error: `invalid_api_json: ${err?.message || err}`,
    };
  }

  const text = data?.choices?.[0]?.message?.content;
  if (!text || typeof text !== 'string') {
    const finishReason = data?.choices?.[0]?.finish_reason || 'unknown';
    return {
      ok: false,
      status: res.status,
      keyName: 'GROQ_API_KEY',
      error: `empty_choice_content (finish_reason=${finishReason})`,
    };
  }

  try {
    const parsed = JSON.parse(stripMarkdownFence(text));
    return { ok: true, status: res.status, data: parsed, model, provider: 'groq', keyName: 'GROQ_API_KEY' };
  } catch {
    const preview = text.replace(/\s+/g, ' ').trim().slice(0, 180);
    return {
      ok: false,
      status: res.status,
      keyName: 'GROQ_API_KEY',
      error: `bad_model_json: ${preview}`,
    };
  }
}

/**
 * Dual-provider LLM router with REAL Auto rotation:
 * - auto:   Rotates across ticks between Gemini (rotated model list) and Groq
 *           GPT-OSS (openai/gpt-oss-120b ONLY — llama models excluded from auto).
 *           Within each tick, tries primary provider then fails over to the next.
 * - gemini: Gemini models only (rotated start index).
 * - groq:   Groq GPT-OSS (openai/gpt-oss-120b) only — never falls back to auto.
 * - exact model string: that exact model only (supports manual llama-3.3-70b-versatile).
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
  const rotIdx = Math.max(0, Number(autoRotationIndex) || 0);
  const nextAutoRotationIndex = mode === 'auto' ? (rotIdx + 1) % 1_000_000 : rotIdx;

  // Build ordered queue of { provider, model, apiKey, keyName }
  const plan = [];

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

  if (mode === 'auto') {
    const interleaved = buildInterleavedAutoPlan({
      geminiModels: getGeminiCandidates(GEMINI_AUTO_MODELS),
      groqModels: GROQ_AUTO_MODELS,
      hasGemini: Boolean(geminiKey),
      hasGroq: Boolean(groqKey),
      rotIdx,
    });
    for (const step of interleaved) {
      if (step.provider === 'gemini') {
        plan.push({ provider: 'gemini', model: step.model, apiKey: geminiKey, keyName: 'GEMINI_API_KEY' });
      } else {
        plan.push({ provider: 'groq', model: step.model, apiKey: groqKey, keyName: 'GROQ_API_KEY' });
      }
    }
  } else if (mode === 'gemini') {
    if (geminiKey) {
      const rotatedGemini = rotateArray(getGeminiCandidates(GEMINI_AUTO_MODELS), rotIdx);
      for (const model of rotatedGemini) {
        plan.push({ provider: 'gemini', model, apiKey: geminiKey, keyName: 'GEMINI_API_KEY' });
      }
    }
  } else if (mode === 'groq') {
    if (groqKey) {
      for (const model of GROQ_AUTO_MODELS) {
        plan.push({ provider: 'groq', model, apiKey: groqKey, keyName: 'GROQ_API_KEY' });
      }
    }
  } else if (GEMINI_MODELS.includes(mode)) {
    if (geminiKey) {
      plan.push({ provider: 'gemini', model: mode, apiKey: geminiKey, keyName: 'GEMINI_API_KEY' });
    }
  } else if (GROQ_MODELS.includes(mode)) {
    if (groqKey) {
      plan.push({ provider: 'groq', model: mode, apiKey: groqKey, keyName: 'GROQ_API_KEY' });
    }
  }

  if (plan.length === 0) {
    const wantsGroq = mode === 'groq' || GROQ_MODELS.includes(mode);
    const missingKey = wantsGroq ? 'GROQ_API_KEY' : 'GEMINI_API_KEY';
    const missingErr = wantsGroq
      ? 'GROQ_API_KEY missing (cannot call Groq GPT-OSS)'
      : 'GEMINI_API_KEY missing (cannot call Gemini)';
    console.error(`[CAPPYLORD] llm SKIPPED (${kind}): ${missingErr}`);
    return {
      ok: false,
      status: 0,
      keyName: missingKey,
      error: missingErr,
      attempts: [{ provider: wantsGroq ? 'groq' : 'gemini', model: wantsGroq ? GROQ_AUTO_MODELS[0] : GEMINI_MODELS[0], keyName: missingKey, ok: false, status: 0, error: missingErr }],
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
    pStats[provider].calls += 1;

    const t0 = Date.now();
    const res =
      provider === 'gemini'
        ? await callSingleGeminiModel({
            model,
            apiKey,
            systemText,
            userPayload,
            schema,
            kind,
            inlineImages,
          })
        : await callSingleGroqModel({
            model,
            apiKey,
            systemText,
            userPayload,
            kind,
          });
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
