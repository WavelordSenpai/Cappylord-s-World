// ============================================================================
// CAPPYLORD V1 — server/fallback.js
// Pure deterministic rule-based fallback. ZERO LLM calls.
// Uses the 12 real world places, enforces move-every-2-3-ticks and no repeat action.
// Never emails. Never invents text (always say = "...").
// ============================================================================

import { getAllowedMovePlaces, getBannedPairs, normalizeActionLabel, pairKey } from './needs.js';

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

function pickNonRepeatingAction(options, lastAction, bannedPairs = new Set()) {
  const lastNorm = normalizeActionLabel(lastAction);
  for (const opt of options) {
    if (normalizeActionLabel(opt.action) !== lastNorm && !bannedPairs.has(pairKey(opt.action, opt.target))) {
      return opt;
    }
  }
  for (const opt of options) {
    if (normalizeActionLabel(opt.action) !== lastNorm) {
      return opt;
    }
  }
  return options[0];
}

export function chooseFallbackAction(state, reasonPrefix = 'fallback', { mustMove = false, customPlaces = [] } = {}) {
  const needs = state.needs || {};
  const allowedTargets = getAllowedMovePlaces(state, { mustMove, customPlaces });
  const bannedPairs = getBannedPairs(state);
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
    const target = pickTarget(['food_court', 'market', 'mango_tree', 'home']);
    const opt = pickNonRepeatingAction(
      [
        { action: 'grab food', category: 'eat', target },
        { action: 'snack on fruit', category: 'eat', target },
        { action: 'eat a quick bite', category: 'eat', target },
      ],
      lastAction,
      bannedPairs
    );
    return make(opt, 'hunger low');
  }

  // 2. energy < 0.25 -> sleep/rest
  if (needs.energy < 0.25) {
    const target = pickTarget(['home', 'barrel_den', 'mango_tree', 'pond', 'lido_beach']);
    const opt = pickNonRepeatingAction(
      [
        { action: 'take a nap', category: 'sleep', target },
        { action: 'rest quietly', category: 'rest', target },
      ],
      lastAction,
      bannedPairs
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
      lastAction,
      bannedPairs
    );
    return make(opt, 'chill low');
  }

  // 4. Otherwise pick the least-visited allowed place (core 12 + any custom places Cappy built)
  const target = pickLeastVisitedPlace(state, allowedTargets);
  const customMatch = Array.isArray(customPlaces) ? customPlaces.find((p) => p && p.id === target) : null;
  const candidatesByPlace = {
    pond: [
      { action: 'swim in courtyard pool', category: 'float', target },
      { action: 'rest on teak deck', category: 'rest', target },
    ],
    lido_beach: [
      { action: 'walk warm coral sand', category: 'explore', target },
      { action: 'float in turquoise surf', category: 'float', target },
    ],
    market: [
      { action: 'browse thatched fruit stalls', category: 'explore', target },
      { action: 'pick fresh mango', category: 'eat', target },
    ],
    food_court: [
      { action: 'smell island cooking', category: 'explore', target },
      { action: 'sit under thatch roof', category: 'rest', target },
    ],
    mango_tree: [
      { action: 'rest under leaning palms', category: 'rest', target },
      { action: 'snack on fallen mango', category: 'eat', target },
    ],
    library: [
      { action: 'loaf on a beanbag', category: 'rest', target },
      { action: 'read between the trees', category: 'read', target },
    ],
    gazebo: [
      { action: 'chill by the firepit', category: 'rest', target },
      { action: 'watch stained glass glow', category: 'explore', target },
    ],
    barrel_den: [
      { action: 'curl up on cushions', category: 'sleep', target },
      { action: 'watch mosaic lanterns', category: 'rest', target },
    ],
    music_corner: [
      { action: 'tap the hand drum', category: 'music', target },
      { action: 'play soft steel pan', category: 'music', target },
    ],
    garden: [
      { action: 'smell hibiscus blooms', category: 'explore', target },
      { action: 'sit among island ferns', category: 'rest', target },
    ],
    boat_dock: [
      { action: 'stroll the teak pier', category: 'explore', target },
      { action: 'watch turquoise lagoon', category: 'float', target },
    ],
    lookout: [
      { action: 'stand beside moai statues', category: 'explore', target },
      { action: 'watch Pacific clouds', category: 'rest', target },
    ],
    home: [
      { action: 'rest inside Home', category: 'rest', target },
      { action: 'look out window at Pond', category: 'explore', target },
    ],
  };

  const options =
    candidatesByPlace[target] ||
    (customMatch
      ? [
          { action: `relax at ${customMatch.name}`.slice(0, 44), category: 'rest', target },
          { action: `explore ${customMatch.name}`.slice(0, 44), category: 'explore', target },
        ]
      : [
          { action: 'look around carefully', category: 'explore', target },
          { action: 'pause and observe', category: 'rest', target },
        ]);
  return make(pickNonRepeatingAction(options, lastAction, bannedPairs), mustMove ? 'time to move' : 'exploring');
}
