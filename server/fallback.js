// ============================================================================
// CAPPYLORD V1 — server/fallback.js
// Pure deterministic rule-based fallback. ZERO LLM calls.
// Uses the 12 real world places, enforces move-every-2-3-ticks and no repeat action.
// Never emails. Never invents text (always say = "...").
// ============================================================================

import { CONFIG, getAllowedMovePlaces, normalizeActionLabel } from './needs.js';

function pickLeastVisitedPlace(state, candidates) {
  const visits = state.placeVisits || {};
  let best = candidates[0] || 'pond';
  let bestScore = Number.POSITIVE_INFINITY;
  for (const id of candidates) {
    const score = (typeof visits[id] === 'number' ? visits[id] : 0) + (id === state.place ? 0.5 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

function pickNonRepeatingAction(options, lastAction) {
  const lastNorm = normalizeActionLabel(lastAction);
  for (const opt of options) {
    if (normalizeActionLabel(opt.action) !== lastNorm) {
      return opt;
    }
  }
  return options[0];
}

export function chooseFallbackAction(state, reasonPrefix = 'fallback', { mustMove = false } = {}) {
  const needs = state.needs || {};
  const allowedTargets = getAllowedMovePlaces(state, { mustMove });
  const lastAction = state.lastAction || '';

  const make = (opt, why) => ({
    action: opt.action,
    category: opt.category,
    target: opt.target,
    reason: `${reasonPrefix}: ${why}`.slice(0, 120),
    say: '...',
    content: null,
    reflection: null,
    learned: null,
    curiosityQuestion: null,
    newInterest: null,
    newLike: null,
    newDislike: null,
    askCreator: null,
    goalUpdate: null,
    by: 'fallback',
  });

  const pickTarget = (preferred) => {
    const filtered = preferred.filter((p) => allowedTargets.includes(p));
    if (filtered.length > 0) return pickLeastVisitedPlace(state, filtered);
    return pickLeastVisitedPlace(state, allowedTargets);
  };

  // 1. hunger < 0.35 -> eat at Market, Food Court, or Mango Tree
  if (needs.hunger < 0.35) {
    const target = pickTarget(['food_court', 'market', 'mango_tree']);
    const opt = pickNonRepeatingAction(
      [
        { action: 'grab food', category: 'eat', target },
        { action: 'snack on fruit', category: 'eat', target },
        { action: 'eat a quick bite', category: 'eat', target },
      ],
      lastAction
    );
    return make(opt, 'hunger low');
  }

  // 2. energy < 0.25 -> sleep/rest
  if (needs.energy < 0.25) {
    const target = pickTarget(['mango_tree', 'pond', 'lido_beach']);
    const opt = pickNonRepeatingAction(
      [
        { action: 'take a nap', category: 'sleep', target },
        { action: 'rest quietly', category: 'rest', target },
      ],
      lastAction
    );
    return make(opt, 'energy low');
  }

  // 3. chill < 0.35 -> float or quiet spot
  if (needs.chill < 0.35) {
    const target = pickTarget(['pond', 'lido_beach', 'boat_dock']);
    const opt = pickNonRepeatingAction(
      [
        { action: 'float quietly', category: 'float', target },
        { action: 'watch the water', category: 'float', target },
      ],
      lastAction
    );
    return make(opt, 'chill low');
  }

  // 4. Otherwise pick the least-visited allowed place and a simple exploratory action
  const target = pickLeastVisitedPlace(state, allowedTargets);
  const candidatesByPlace = {
    pond: [
      { action: 'check water ripples', category: 'explore', target },
      { action: 'sit on warm stones', category: 'rest', target },
    ],
    lido_beach: [
      { action: 'walk along shoreline', category: 'explore', target },
      { action: 'listen to the surf', category: 'float', target },
    ],
    market: [
      { action: 'look around the stalls', category: 'explore', target },
      { action: 'browse fresh fruit', category: 'eat', target },
    ],
    food_court: [
      { action: 'smell the cooking stalls', category: 'explore', target },
      { action: 'sit by the benches', category: 'rest', target },
    ],
    mango_tree: [
      { action: 'look up at the branches', category: 'explore', target },
      { action: 'cool off in the shade', category: 'rest', target },
    ],
    library: [
      { action: 'flip through a book', category: 'read', target },
      { action: 'browse the back shelf', category: 'explore', target },
    ],
    arcade: [
      { action: 'try a cabinet', category: 'play', target },
      { action: 'watch the screen lights', category: 'explore', target },
    ],
    gym: [
      { action: 'stretch on the mat', category: 'exercise', target },
      { action: 'walk a quick lap', category: 'exercise', target },
    ],
    music_corner: [
      { action: 'tap the hand drum', category: 'music', target },
      { action: 'listen to wind chimes', category: 'music', target },
    ],
    garden: [
      { action: 'smell the herbs', category: 'explore', target },
      { action: 'count hibiscus petals', category: 'explore', target },
    ],
    boat_dock: [
      { action: 'look down the pier', category: 'explore', target },
      { action: 'watch the buoys sway', category: 'float', target },
    ],
    lookout: [
      { action: 'scan the valley', category: 'explore', target },
      { action: 'watch the clouds move', category: 'rest', target },
    ],
  };

  const options = candidatesByPlace[target] || [
    { action: 'look around carefully', category: 'explore', target },
    { action: 'pause and observe', category: 'rest', target },
  ];
  return make(pickNonRepeatingAction(options, lastAction), mustMove ? 'time to move' : 'exploring');
}
