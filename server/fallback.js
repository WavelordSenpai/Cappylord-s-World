// ============================================================================
// CAPPYLORD V1 — server/fallback.js
// Pure deterministic rule-based fallback. ZERO LLM calls.
// Never emails. Never invents text (always say = "...").
// ============================================================================

import { getAllowedPairsForState, pairKey } from './needs.js';

function pickFirstUnbanned(candidates, allowedSet) {
  for (const c of candidates) {
    if (allowedSet.has(pairKey(c.action, c.target))) {
      return c;
    }
  }
  return null;
}

export function chooseFallbackAction(state, reasonPrefix = 'fallback') {
  const needs = state.needs;
  // Fallback never emails
  const allowed = getAllowedPairsForState(state, { allowEmail: false });
  const allowedSet = new Set(allowed.map((p) => p.key));

  const tryRule = (condition, candidates, reason) => {
    if (!condition) return null;
    const hit = pickFirstUnbanned(candidates, allowedSet);
    if (!hit) return null;
    return {
      action: hit.action,
      target: hit.target,
      reason: `${reasonPrefix}: ${reason}`.slice(0, 120),
      say: '...',
      content: null,
      want_update: null,
      by: 'fallback',
    };
  };

  // 1. hunger < .35 -> eat at doubles_stand, else market
  const r1 = tryRule(
    needs.hunger < 0.35,
    [
      { action: 'eat', target: 'doubles_stand' },
      { action: 'eat', target: 'market' },
    ],
    'hunger low'
  );
  if (r1) return r1;

  // 2. energy < .25 -> sleep at pond
  const r2 = tryRule(
    needs.energy < 0.25,
    [{ action: 'sleep', target: 'pond' }],
    'energy low'
  );
  if (r2) return r2;

  // 3. chill < .35 -> float at pond, else beach
  const r3 = tryRule(
    needs.chill < 0.35,
    [
      { action: 'float', target: 'pond' },
      { action: 'float', target: 'beach' },
    ],
    'chill low'
  );
  if (r3) return r3;

  // 4. curiosity < .35 -> read at library, else explore
  const r4 = tryRule(
    needs.curiosity < 0.35,
    [
      { action: 'read', target: 'library' },
      { action: 'explore', target: 'train_station' },
      { action: 'explore', target: 'codex_temple' },
      { action: 'explore', target: 'beach' },
      { action: 'explore', target: 'market' },
      { action: 'explore', target: 'doubles_stand' },
      { action: 'explore', target: 'library' },
      { action: 'explore', target: 'pond' },
    ],
    'curiosity low'
  );
  if (r4) return r4;

  // 5. loneliness > .7 -> write at library, else codex_temple
  const r5 = tryRule(
    needs.loneliness > 0.7,
    [
      { action: 'write', target: 'library' },
      { action: 'write', target: 'codex_temple' },
    ],
    'loneliness high'
  );
  if (r5) return r5;

  // 6. else least recently used allowed pair
  const pool = allowed.length > 0 ? allowed : [{ action: 'float', target: 'pond', key: 'float@pond' }];
  const lastUsed = state.pairLastUsed || {};
  let best = pool[0];
  let bestStamp = Number.POSITIVE_INFINITY;

  for (const pair of pool) {
    const stamp = typeof lastUsed[pair.key] === 'number' ? lastUsed[pair.key] : 0;
    if (stamp < bestStamp) {
      bestStamp = stamp;
      best = pair;
    }
  }

  return {
    action: best.action,
    target: best.target,
    reason: `${reasonPrefix}: least recently used`.slice(0, 120),
    say: '...',
    content: null,
    want_update: null,
    by: 'fallback',
  };
}
