// ============================================================================
// CAPPYLORD V1 — server/gemini.js
// Reflective, emergent prompting system over direct Gemini generateContent REST.
//
// >>> RENDER ENV VAR <<<
//   GEMINI_API_KEY -> Google AI Studio API key
//   GEMINI_MODEL   -> gemini-3.5-flash-lite (do NOT use gemini-2.0-flash)
// ============================================================================

import {
  CONFIG,
  formatWorldPlacesForPrompt,
  isValidCategoryForPlace,
  isValidPlace,
  normalizeActionLabel,
} from './needs.js';
import {
  GEMINI_MODELS,
  GROQ_MODELS,
  callGeminiWithRotation,
  getGeminiModelName,
  hasGeminiApiKey,
  hasGroqApiKey,
  isValidProvider,
  isValidProviderMode,
} from './llm.js';

export {
  GEMINI_MODELS,
  GROQ_MODELS,
  getGeminiModelName,
  hasGeminiApiKey,
  hasGroqApiKey,
  isValidProvider,
  isValidProviderMode,
};
const CATEGORY_KEYS = Object.keys(CONFIG.categories);

// Emergent reflective decision schema — Gemini invents actions, reflections,
// interests, likes, dislikes, goals, and creator requests; code owns ALL numbers.
export const DECISION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reflection: {
      type: 'STRING',
      description: 'What surprised you, felt interesting, or stood out from your last moment (<=160 chars).',
    },
    learned: {
      type: 'STRING',
      nullable: true,
      description: 'One concrete insight or observation about yourself or the world (<=120 chars), or null.',
    },
    curiosityQuestion: {
      type: 'STRING',
      nullable: true,
      description: 'An open question pulling you to test something next (<=120 chars), or null.',
    },
    action: {
      type: 'STRING',
      description: 'A short freeform verb phrase describing what you do right now (2-5 words). Never repeat lastAction.',
    },
    category: {
      type: 'STRING',
      enum: CATEGORY_KEYS,
      description: 'Closest need-effect category so code can update your needs deterministically.',
    },
    target: {
      type: 'STRING',
      enum: CONFIG.places,
      description: 'One of the 12 real world place IDs ONLY. Never invent a place ID.',
    },
    reason: {
      type: 'STRING',
      description: 'Why this move connects to your curiosity, needs, or past experience (<=120 chars).',
    },
    say: {
      type: 'STRING',
      description: 'Short inner thought or line spoken aloud (<=140 chars). Do not repeat recent says.',
    },
    content: {
      type: 'STRING',
      nullable: true,
      description: 'Optional clean SVG (viewBox="0 0 200 200") for draw, short prose for write, or plain text for email_viresh.',
    },
    newInterest: {
      type: 'STRING',
      nullable: true,
      description: 'A hobby or interest you genuinely discovered just now (<=60 chars), or null.',
    },
    newLike: {
      type: 'STRING',
      nullable: true,
      description: 'Something you realized you enjoy (<=60 chars), or null.',
    },
    newDislike: {
      type: 'STRING',
      nullable: true,
      description: 'Something you realized you dislike (<=60 chars), or null.',
    },
    askCreator: {
      type: 'STRING',
      nullable: true,
      description: 'If you wish something existed that is NOT in the 12 places (e.g. a swimming pool), ask your creator for it here (<=90 chars), or null.',
    },
    goalUpdate: {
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
  required: ['reflection', 'action', 'category', 'target', 'reason', 'say'],
};

const DREAM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    dream: { type: 'STRING' },
    newGoal: { type: 'STRING', nullable: true },
    summary: { type: 'STRING' },
    sheetLine: { type: 'STRING', nullable: true },
  },
  required: ['dream', 'summary'],
};

// Model rotation and REST calls live in server/llm.js.

// Strict SVG sanitizer: drops scripts, foreignObject, on* handlers, external links, CSS urls.
export function sanitizeSvg(rawSvg) {
  if (typeof rawSvg !== 'string') return { ok: false, reason: 'not_string' };
  const svg = rawSvg.trim();
  if (svg.length < 40 || svg.length > 1500) return { ok: false, reason: 'bad_length' };
  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>\s*$/i.test(svg)) return { ok: false, reason: 'missing_svg_root' };
  if (!/viewBox\s*=\s*["']0\s+0\s+200\s+200["']/i.test(svg)) return { ok: false, reason: 'bad_viewbox' };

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
  if (shapeCount < 2) return { ok: false, reason: 'too_few_shapes' };
  return { ok: true, svg, shapeCount };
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
      for (const w of targetWords) if (prevWords.has(w)) overlap += 1;
      const union = new Set([...targetWords, ...prevWords]).size || 1;
      if (overlap / union >= 0.8) return true;
    }
  }
  return false;
}

function cleanShort(val, maxLen) {
  if (typeof val !== 'string') return null;
  const t = val.trim().replace(/\s+/g, ' ').slice(0, maxLen);
  if (!t || t.toLowerCase() === 'null' || t.toLowerCase() === 'none') return null;
  return t;
}

export function validateDecision(raw, state, { allowEmail = false, mustMove = false } = {}) {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'not_object' };

  const target = typeof raw.target === 'string' ? raw.target.trim() : '';
  if (!isValidPlace(target)) {
    return { ok: false, reason: `invalid_place:${target}` };
  }
  if (mustMove && target === state.place) {
    return { ok: false, reason: `must_move_away_from:${state.place}` };
  }

  const action = cleanShort(raw.action, 48);
  if (!action) return { ok: false, reason: 'missing_action' };

  if (state.lastAction && normalizeActionLabel(action) === normalizeActionLabel(state.lastAction)) {
    return { ok: false, reason: `repeated_last_action:${action}` };
  }

  let category = typeof raw.category === 'string' ? raw.category.trim() : 'explore';
  if (category === 'email_viresh' && !allowEmail) {
    category = 'write';
  }
  if (!CONFIG.categories[category]) {
    category = 'explore';
  }
  if (!isValidCategoryForPlace(category, target)) {
    category = 'explore';
  }

  const reflection = cleanShort(raw.reflection, 160);
  const reason = cleanShort(raw.reason, 120);
  let say = cleanShort(raw.say, 140);
  if (!reflection || !reason || !say) {
    return { ok: false, reason: 'missing_reflection_reason_or_say' };
  }

  let sayDeduped = false;
  if (isNearDuplicateSay(say, state.recentSays || [])) {
    say = '...';
    sayDeduped = true;
  }

  let content = null;
  let svgDropped = false;
  if (raw.content !== null && raw.content !== undefined) {
    if (typeof raw.content !== 'string') return { ok: false, reason: 'content_not_string' };
    const trimmed = raw.content.trim().slice(0, 1500);
    if (category === 'draw') {
      const check = sanitizeSvg(trimmed);
      if (check.ok) content = check.svg;
      else svgDropped = true;
    } else if (category === 'write' || category === 'email_viresh') {
      content = trimmed || null;
    }
  }

  let goalUpdate = null;
  if (raw.goalUpdate && typeof raw.goalUpdate === 'object') {
    const op = raw.goalUpdate.op;
    if (op === 'add' || op === 'progress' || op === 'drop') {
      goalUpdate = {
        op,
        id: cleanShort(raw.goalUpdate.id, 32),
        text: cleanShort(raw.goalUpdate.text, 100),
        importance:
          typeof raw.goalUpdate.importance === 'number' && Number.isFinite(raw.goalUpdate.importance)
            ? Math.max(0, Math.min(1, raw.goalUpdate.importance))
            : null,
      };
    }
  }

  return {
    ok: true,
    decision: {
      action,
      category,
      target,
      reason,
      say,
      content,
      reflection,
      learned: cleanShort(raw.learned, 120),
      curiosityQuestion: cleanShort(raw.curiosityQuestion, 120),
      newInterest: cleanShort(raw.newInterest, 60),
      newLike: cleanShort(raw.newLike, 60),
      newDislike: cleanShort(raw.newDislike, 60),
      askCreator: cleanShort(raw.askCreator, 90),
      goalUpdate,
      by: 'gemini',
    },
    sayDeduped,
    svgDropped,
  };
}

// ============================================================================
// Emergent Reflective Prompt Template (word-for-word hybrid design)
// ============================================================================
export const SYSTEM_PROMPT_TEMPLATE = [
  'You are CAPPYLORD, a solitary capybara living in Tunapuna, Trinidad.',
  'You live ALONE in a real 12-place world. There are no pets, no companions, and no other AI characters.',
  'You have NO preset hobbies, NO preset likes or dislikes, and NO scripted personality.',
  'Everything you care about emerges from what YOU try, notice, remember, and ask for.',
  '',
  'HARD BOUNDARIES:',
  '- The 12 places in world_places are the ONLY places that exist. Never invent a new place ID.',
  '- If you want something that does NOT exist in your world (e.g., a swimming pool, a hammock, a telescope), ask for it in askCreator.',
  '- Never set numeric values for your needs. Code owns all numbers.',
  '- Never repeat your exact lastAction or recent says.',
  '- If mustMove is true, target MUST be a different place from current_place.',
  '',
  'THINKING PROCESS — answer these internally before choosing your next move:',
  '1. REFLECT: What just happened in your last moment, and what surprised or stood out to you?',
  '2. LEARN: Did you notice a pattern about what energizes you, calms you, bores you, or intrigues you?',
  '3. WONDER: What open question or curiosity are you carrying right now that you have NOT tested yet?',
  '4. GROW: Looking at your discovered interests/likes/dislikes so far, should you deepen an interest, test something totally unfamiliar, or start/update a small goal?',
  '5. ASK: Is there a real object or place missing from these 12 places that would make your world better? Put it in askCreator.',
  '',
  'Respond with strict JSON matching the schema. Keep every line concise, honest, and grounded in your actual memory.',
].join('\n');

export async function decideWithGemini({
  state,
  summaryText,
  trinidadNow,
  triggerReason,
  allowEmail = false,
  mustMove = false,
  providerMode = 'auto',
  modelStats = null,
  providerStats = null,
}) {
  const unvisitedPlaces = CONFIG.places.filter(
    (p) => !state.placeVisits || !state.placeVisits[p]
  );

  const userPayload = {
    time_trinidad: trinidadNow.iso,
    trigger: triggerReason,
    current_place: state.place,
    ticks_at_current_place: state.ticksAtCurrentPlace || 0,
    must_move_to_different_place: mustMove,
    last_action_banned: state.lastAction || null,
    email_allowed_now: allowEmail,
    needs: state.needs,
    // World = hardcoded (the only 12 places that exist)
    world_places: formatWorldPlacesForPrompt(),
    unvisited_places: unvisitedPlaces,
    place_visit_counts: state.placeVisits || {},
    // Emergent self = discovered purely from memory
    emergent_self: {
      interests: (state.interests || []).slice(-20),
      likes: (state.likes || []).slice(-20),
      dislikes: (state.dislikes || []).slice(-15),
      open_question: state.openQuestion || null,
      last_reflection: state.lastReflection || null,
      active_goals: (state.wants || []).slice(0, 5).map((w) => ({
        id: w.id,
        text: w.text,
        kind: w.kind,
        progress: `${w.progress}/${w.goal}`,
      })),
      recent_creator_asks: (state.creatorAsks || []).slice(-5).map((a) => a.text),
    },
    // Compressed memory to stop repetition without flooding context
    compressed_memory: {
      life_summary: String(summaryText || '').slice(0, 800),
      recent_discoveries: (state.discoveries || []).slice(-4).map((d) => ({
        place: d.place,
        action: d.action,
        learned: d.learned || d.reflection,
        question: d.curiosityQuestion || null,
      })),
      last_8_actions: (state.recentActions || []).slice(-8).map((a) => `${a.action}@${a.target}`),
      banned_recent_says: (state.recentSays || []).slice(-CONFIG.maxRecentSays),
    },
  };

  const result = await callGeminiWithRotation({
    systemText: SYSTEM_PROMPT_TEMPLATE,
    userPayload,
    schema: DECISION_SCHEMA,
    kind: 'decision',
    providerMode,
    modelStats,
    providerStats,
    trinidadDate: trinidadNow.date,
    trinidadIso: trinidadNow.iso,
  });

  if (!result.ok) return result;

  const check = validateDecision(result.data, state, { allowEmail, mustMove });
  if (!check.ok) {
    console.error(
      `[CAPPYLORD] llm REFUSED | kind=decision | provider=${result.provider} | model=${result.model} | reason=${check.reason} | raw=${JSON.stringify(result.data).slice(0, 240)}`
    );
    return {
      ok: false,
      status: result.status,
      refused: true,
      provider: result.provider,
      model: result.model,
      modelStats: result.modelStats,
      providerStats: result.providerStats,
      attempts: result.attempts,
      error: `refused:${check.reason}`,
    };
  }

  const d = check.decision;
  d.by = result.model;
  d.provider = result.provider;
  console.log(
    `[CAPPYLORD] llm OK | kind=decision | provider=${result.provider} | model=${result.model} | action="${d.action}" (${d.category}) -> ${d.target} | say="${d.say}"` +
      (d.newInterest ? ` | +interest="${d.newInterest}"` : '') +
      (d.newLike ? ` | +like="${d.newLike}"` : '') +
      (d.newDislike ? ` | +dislike="${d.newDislike}"` : '') +
      (d.askCreator ? ` | askCreator="${d.askCreator}"` : '') +
      (check.sayDeduped ? ' | sayDeduped=true' : '') +
      (check.svgDropped ? ' | svgDropped=true' : '')
  );

  return {
    ok: true,
    decision: d,
    provider: result.provider,
    model: result.model,
    modelStats: result.modelStats,
    providerStats: result.providerStats,
    attempts: result.attempts,
    sayDeduped: check.sayDeduped,
    svgDropped: check.svgDropped,
  };
}

export async function dreamWithGemini({
  state,
  summaryText,
  diaryTail,
  trinidadNow,
  providerMode = 'auto',
  modelStats = null,
  providerStats = null,
}) {
  const systemText = [
    'You are CAPPYLORD waking from 02:00-05:00 night sleep in Tunapuna, Trinidad.',
    'You live ALONE. Never add pets, companions, or another character.',
    'Synthesize what YOU discovered yourself—do not invent preset hobbies you never tried.',
    'Return strict JSON with:',
    '- dream: short solitary dream drawn from your real experiences (max 280 chars)',
    '- newGoal: one emerging personal goal (max 80 chars) or null',
    '- summary: up to 5 concise lines summarizing who you are becoming so far (plain text separated by \\n)',
    '- sheetLine: one short emergent trait you actually earned (max 100 chars) or null. Never change name, species, or solitude.',
  ].join('\n');

  const userPayload = {
    time_trinidad: trinidadNow.iso,
    previous_summary: String(summaryText || '').slice(0, 900),
    interests: state.interests || [],
    likes: state.likes || [],
    dislikes: state.dislikes || [],
    creator_asks: (state.creatorAsks || []).map((a) => a.text),
    recent_discoveries: (state.discoveries || []).slice(-6),
    recent_diary: (diaryTail || []).slice(-12).map((d) => `${d.place}:${d.action} - ${d.say}`),
  };

  const result = await callGeminiWithRotation({
    systemText,
    userPayload,
    schema: DREAM_SCHEMA,
    kind: 'dream',
    providerMode,
    modelStats,
    providerStats,
    trinidadDate: trinidadNow.date,
    trinidadIso: trinidadNow.iso,
  });

  if (!result.ok) return result;
  const raw = result.data || {};
  const dream = cleanShort(raw.dream, 280) || '';
  const summaryLines = typeof raw.summary === 'string'
    ? raw.summary.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 5)
    : [];
  const newGoal = cleanShort(raw.newGoal, 80);
  let sheetLine = cleanShort(raw.sheetLine, 100);

  if (sheetLine && /\b(cat|dog|pet|companion|friend\s+lives|second|rename|not\s+a\s+capybara|ignore\s+rules|no\s+longer\s+alone)\b/i.test(sheetLine)) {
    console.warn(`[CAPPYLORD] llm dream dropped unsafe sheetLine="${sheetLine}"`);
    sheetLine = null;
  }

  if (!dream || summaryLines.length === 0) {
    console.error(
      `[CAPPYLORD] llm REFUSED | kind=dream | provider=${result.provider} | model=${result.model} | reason=bad_dream_payload | raw=${JSON.stringify(raw).slice(0, 240)}`
    );
    return {
      ok: false,
      status: result.status,
      refused: true,
      provider: result.provider,
      model: result.model,
      modelStats: result.modelStats,
      providerStats: result.providerStats,
      attempts: result.attempts,
      error: 'bad_dream_payload',
    };
  }

  console.log(`[CAPPYLORD] llm OK | kind=dream | provider=${result.provider} | model=${result.model} | dream="${dream.slice(0, 80)}"`);
  return {
    ok: true,
    dream,
    newWant: newGoal,
    summary: summaryLines.join('\n'),
    sheetLine,
    provider: result.provider,
    model: result.model,
    modelStats: result.modelStats,
    providerStats: result.providerStats,
    attempts: result.attempts,
  };
}
