// ============================================================================
// CAPPYLORD V1 — server/fallback.js
// Pure deterministic rule-based fallback. ZERO LLM calls.
// Uses the 12 real world places, enforces move-every-2-3-ticks and no repeat action.
// Never emails. Never invents text (always say = "...").
// ============================================================================

import {
  getAllowedMovePlaces,
  getBannedPairs,
  getRecommendedTravelMode,
  getTravelPlaceRegion,
  normalizeActionLabel,
  pairKey,
} from './needs.js';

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
  const lastAction = state.lastAction || '';
  const coinsNow = Number.isFinite(Number(state.coins)) ? Math.max(0, Number(state.coins)) : 50;
  const curRegion = getTravelPlaceRegion(state.place || 'pond');

  const make = (opt, why) => ({
    action: opt.action,
    category: opt.category,
    target: opt.target,
    travelMode: opt.travelMode || (state.travel?.active ? state.travel.mode : getRecommendedTravelMode(state.place, opt.target)),
    reason: `${reasonPrefix}: ${why}`.slice(0, 120),
    say: opt.say || '...',
    content: null,
    reflection: null,
    learned: opt.learned || null,
    curiosityQuestion: null,
    newInterest: null,
    newLike: null,
    newDislike: null,
    askCreator: opt.askCreator || null,
    toolCall: opt.toolCall || null,
    goalUpdate: null,
    by: 'fallback',
  });

  // Strict non-teleport lock while onboard boat/plane/train!
  if (state.travel?.active) {
    const mode = state.travel.mode || 'boat';
    const phase = state.travel.phase || 'en_route';
    const target = state.place || state.travel.fromPlace || 'pond';
    const transitPool =
      mode === 'plane'
        ? [
            { action: phase === 'landing' ? 'watch runway below' : 'watch clouds pass wing', category: 'explore', target },
            { action: 'listen to plane hum', category: 'rest', target },
            { action: 'peek at cockpit sky', category: 'explore', target },
          ]
        : mode === 'train'
        ? [
            { action: 'watch ocean out window', category: 'explore', target },
            { action: 'listen to rail rhythm', category: 'rest', target },
            { action: 'wave to passengers', category: 'play', target },
          ]
        : [
            { action: 'watch turquoise wake', category: 'explore', target },
            { action: 'feel sea breeze on deck', category: 'rest', target },
            { action: 'scan harbour horizon', category: 'explore', target },
          ];
    return make(pickNonRepeatingAction(transitPool, lastAction, getBannedPairs(state)), `onboard ${mode}`);
  }

  // SAFE WAY HOME / FREE RETURN when away from Home Island and stuck broke/cold/hungry or mustMove in a 1-place country
  const awayFromHome = curRegion !== 'island';
  const stuckTicks = Number(state.ticksAtCurrentPlace) || 0;
  const coldOrHungry =
    curRegion === 'snow_country' ||
    (needs.hunger ?? 0.5) < 0.35 ||
    (needs.energy ?? 0.5) < 0.35 ||
    Boolean(state.jetLagged);
  const hungryCritical = (needs.hunger ?? 0.5) < 0.35;

  // If in Frosthaven and critically hungry first tick, grab free warm pine soup locally before sailing home!
  if (curRegion === 'snow_country' && hungryCritical && stuckTicks < 3 && lastAction !== 'eat warm pine soup') {
    return make(
      {
        action: 'eat warm pine soup',
        category: 'eat',
        target: 'frosthaven',
        toolCall: { name: 'eat', args: { food: 'warm pine soup' } },
        say: 'I found free warm pine soup at Frosthaven Hearth to fill my belly.',
      },
      'frosthaven free food'
    );
  }

  if (awayFromHome && coinsNow < 8 && (mustMove || stuckTicks >= 3 || coldOrHungry)) {
    return make(
      {
        action: 'ask for free ride home',
        category: 'explore',
        target: 'home',
        travelMode: 'boat',
        toolCall: {
          name: 'ask_free_ride_home',
          args: {
            place: 'home',
            note: `Stuck in ${state.place} with ${coinsNow} coins — asking for free ride home`,
          },
        },
        learned: "If I'm stuck cold/hungry/broke far from home, I can ask Viresh for rescue or take free ride home.",
        askCreator: `Viresh, I was stuck in ${state.place} with ${coinsNow} coins — taking a free ride home!`,
        say: `I need to go home — I am taking the free rescue ride back to Home safely.`,
      },
      'safe free ride home'
    );
  }

  // Keep local region places during normal walk fallbacks so fallback never abruptly changes countries
  const singleCountry = curRegion !== 'island' && curRegion !== 'city';
  const regionAllowed = singleCountry
    ? [state.place]
    : getAllowedMovePlaces(state, { mustMove, customPlaces }).filter((id) => {
        const isCity = String(id).startsWith('city_');
        return curRegion === 'city' ? isCity : !isCity && !['costa_azul', 'andes_ridge', 'frosthaven'].includes(id);
      });
  const allowedTargets = regionAllowed.length > 0 ? regionAllowed : getAllowedMovePlaces(state, { mustMove, customPlaces });
  const bannedPairs = getBannedPairs(state);

  const pickTarget = (preferred) => {
    const filtered = preferred.filter((p) => allowedTargets.includes(p));
    if (filtered.length > 0) return pickLeastVisitedPlace(state, filtered);
    return pickLeastVisitedPlace(state, allowedTargets);
  };

  // 1. hunger < 0.35 -> eat locally
  if (needs.hunger < 0.35) {
    const target =
      curRegion === 'city'
        ? pickTarget(['city_restaurant', 'city_cafe', 'city_shops'])
        : singleCountry
        ? state.place
        : pickTarget(['food_court', 'market', 'mango_tree', 'home']);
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
    const target =
      curRegion === 'city'
        ? pickTarget(['city_cafe', 'city_restaurant', 'city_streets'])
        : singleCountry
        ? state.place
        : pickTarget(['home', 'barrel_den', 'mango_tree', 'pond', 'lido_beach']);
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
    const target =
      curRegion === 'city'
        ? pickTarget(['city_cafe', 'city_streets'])
        : singleCountry
        ? state.place
        : pickTarget(['pond', 'lido_beach', 'boat_dock']);
    const opt = pickNonRepeatingAction(
      [
        { action: 'float quietly', category: 'float', target },
        { action: 'watch the water', category: 'explore', target },
      ],
      lastAction,
      bannedPairs
    );
    return make(opt, 'chill low');
  }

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
    city_streets: [
      { action: 'stroll city streetlamps', category: 'explore', target },
      { action: 'watch yellow taxis pass', category: 'play', target },
    ],
    city_shops: [
      { action: 'browse boutique windows', category: 'explore', target },
      { action: 'smell fresh street flowers', category: 'rest', target },
    ],
    city_cafe: [
      { action: 'rest on cafe terrace', category: 'rest', target },
      { action: 'snack on warm pastry', category: 'eat', target },
    ],
    city_restaurant: [
      { action: 'dine at Harbour Bistro', category: 'eat', target },
      { action: 'watch Chef Elena cook', category: 'nightlife', target },
    ],
    city_nightclub: [
      { action: 'dance at Club Tide', category: 'nightlife', target },
      { action: 'watch mirror ball lights', category: 'music', target },
    ],
    city_taxi: [
      { action: 'watch taxis at the stand', category: 'explore', target },
      { action: 'wave to Driver Sam', category: 'play', target },
    ],
    frosthaven: [
      { action: 'warm up by bonfire', category: 'rest', target },
      { action: 'eat warm pine soup', category: 'eat', target },
      { action: 'ask Finn about rescue boat', category: 'explore', target },
    ],
    costa_azul: [
      { action: 'float in turquoise surf', category: 'float', target },
      { action: 'drink coastal coconut', category: 'eat', target },
    ],
    andes_ridge: [
      { action: 'rest on timber porch', category: 'rest', target },
      { action: 'eat alpine berries', category: 'eat', target },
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
