// ============================================================================
// CAPPYLORD V1 — server/needs.js
// Hybrid emergent design:
//   - WORLD = hardcoded (12 real places with descriptions & thingsToDo)
//   - CAPPYLORD = blank slate (no hardcoded hobbies, likes, dislikes, or traits)
//   - NEEDS = 100% deterministic in code (Gemini NEVER sets a number)
// ============================================================================

export const WORLD_PLACES = Object.freeze([
  {
    id: 'pond',
    name: 'Pond',
    description: 'Still freshwater pond ringed with tall grass, warm flat stones, and dragonflies.',
    thingsToDo: ['wade or float', 'watch ripples and insects', 'rest on flat stones', 'sketch in damp mud'],
  },
  {
    id: 'lido_beach',
    name: 'Lido Beach',
    description: 'Quiet strip of Trinidad shoreline with salty wind, wet sand, driftwood, and rolling surf.',
    thingsToDo: ['listen to waves', 'dig or trace patterns in sand', 'float in shallows', 'gather shells and driftwood'],
  },
  {
    id: 'market',
    name: 'Market',
    description: 'Open-air produce stalls piled with mangoes, chadon beni, ground provisions, and bright cloth.',
    thingsToDo: ['grab fresh fruit to eat', 'study colors and smells', 'wander between stalls', 'notice patterns in stacked crates'],
  },
  {
    id: 'food_court',
    name: 'Food Court',
    description: 'Shaded benches and warm cooking scents drifting from small stalls serving local street food.',
    thingsToDo: ['eat a warm meal', 'sit and watch steam rise', 'sample a new spice or snack', 'people-watch from the edge'],
  },
  {
    id: 'mango_tree',
    name: 'Mango Tree',
    description: 'Huge wide-branching mango tree casting cool shade over fallen leaves and dappled light.',
    thingsToDo: ['nap in the shade', 'inspect fallen leaves and fruit', 'watch birds overhead', 'lean against the bark and think'],
  },
  {
    id: 'library',
    name: 'Library',
    description: 'Quiet wooden shelves, dusty sunlight, blank notebooks, maps, and odd encyclopedias.',
    thingsToDo: ['browse random books', 'write notes or lists', 'sketch ideas on scrap paper', 'follow an unanswered question'],
  },
  {
    id: 'arcade',
    name: 'Arcade',
    description: 'Humming room of blinking cabinets, clicking buttons, old pinball tables, and neon reflections.',
    thingsToDo: ['test button patterns', 'play a solo high-score run', 'watch light reflections', 'learn how a game rule works'],
  },
  {
    id: 'gym',
    name: 'Gym',
    description: 'Simple open-air fitness yard with mats, pull-up bars, rubber weights, and a breeze.',
    thingsToDo: ['stretch on a mat', 'test balance or strength', 'do a slow lap', 'cool down breathing deeply'],
  },
  {
    id: 'music_corner',
    name: 'Music Corner',
    description: 'Covered veranda with a small speaker, hand drum, wind chimes, and chalked floor tiles.',
    thingsToDo: ['tap rhythms on the drum', 'listen to wind chimes', 'hum a melody', 'experiment with silence and sound'],
  },
  {
    id: 'garden',
    name: 'Garden',
    description: 'Tended beds of herbs, hibiscus, stepping stones, terracotta pots, and buzzing bees.',
    thingsToDo: ['smell herbs and soil', 'count petals or leaves', 'water a dry patch', 'sit quietly among plants'],
  },
  {
    id: 'boat_dock',
    name: 'Boat Dock',
    description: 'Weathered timber pier stretching over lapping water with coiled rope and distant buoys.',
    thingsToDo: ['sit with feet near the water', 'watch knots and rope sway', 'stare across the horizon', 'skip a flat pebble'],
  },
  {
    id: 'lookout',
    name: 'Lookout',
    description: 'High breezy ridge above Tunapuna with sweeping hills, drifting clouds, and evening sky.',
    thingsToDo: ['watch clouds shift shape', 'map the world below by eye', 'breathe cool ridge wind', 'think about big questions'],
  },
]);

const PLACE_MAP = Object.freeze(
  Object.fromEntries(WORLD_PLACES.map((p) => [p.id, p]))
);

export const CONFIG = Object.freeze({
  identity: {
    name: 'CAPPYLORD',
    species: 'capybara',
    home: 'Tunapuna, Trinidad',
    solitary: true,
    timezone: 'America/Port_of_Spain',
  },

  tickMs: 15_000,                  // 1 tick = 15 seconds (fast emergent loop)
  saveEveryMs: 10 * 60_000,        // routine GitHub memory commit every 10 min (new discoveries save immediately)
  walkTicks: 1,                    // moving between places takes 1 tick
  maxTicksAtPlace: 3,              // must move to a different place every 2-3 ticks

  // Quiet sleep window in America/Port_of_Spain (24h clock)
  sleepStartHour: 2,               // 02:00 AST
  sleepEndHour: 5,                 // 05:00 AST

  // Gemini timeout only — NO daily cap, NO throttle, NO cooldown/backoff
  geminiTimeoutMs: 20_000,

  // Email limits (Resend HTTPS API only)
  emailDailyCap: 3,
  emailCooldownMs: 4 * 60 * 60_000, // 4 hours apart
  emailWantImportanceMin: 0.8,
  emailLonelinessMin: 0.8,

  // Memory & emergent list caps
  maxWants: 12,
  maxInterests: 40,
  maxLikes: 40,
  maxDislikes: 30,
  maxDiscoveries: 30,
  maxCreatorAsks: 25,
  wantStaleDays: 7,
  maxAddedSheetLines: 10,
  maxDiaryInRam: 400,
  maxRecentActions: 12,
  maxRecentSays: 8,

  // Starting needs (0.0 to 1.0)
  initialNeeds: {
    hunger: 0.8,
    energy: 0.95,
    joy: 0.65,
    curiosity: 0.8,
    chill: 0.75,
    loneliness: 0.2,
    boredom: 0.1,
  },

  // Faster per-15s deterministic drift so drives evolve visibly in real time
  // Higher is better: hunger (fullness), energy, joy, curiosity, chill
  // Higher is worse:  loneliness, boredom (boredom changes on action choice)
  decayPerTick: {
    hunger: -0.015,       // ~10 min from 0.95 to 0.35 -> nudges Market / Food Court
    energy: -0.008,       // ~21 min awake -> nudges rest / Mango Tree / Pond
    joy: -0.01,
    curiosity: -0.012,
    chill: -0.01,
    loneliness: 0.008,
  },

  // Interrupt thresholds
  interruptLow: 0.2,

  // Boredom rules
  boredomRepeatDelta: 0.22,
  boredomNovelDelta: -0.14,
  boredomBanThreshold: 0.7,
  boredomLookback: 5,
  firstEverPlaceJoyBonus: 0.2,

  // Only these 12 real places exist
  worldPlaces: WORLD_PLACES,
  places: WORLD_PLACES.map((p) => p.id),

  // Deterministic need-effect categories.
  // Gemini picks a FREEFORM action label ("tap palm rhythm") + one category below.
  // Code ALWAYS owns every number.
  categories: {
    eat: {
      places: ['market', 'food_court', 'mango_tree'],
      effect: (n) => ({ ...n, hunger: 0.95, joy: clamp01(n.joy + 0.08) }),
    },
    sleep: {
      places: 'any',
      effect: (n) => ({ ...n, energy: clamp01(n.energy + 0.45), chill: clamp01(n.chill + 0.15) }),
    },
    float: {
      places: ['pond', 'lido_beach', 'boat_dock'],
      effect: (n) => ({ ...n, chill: 1.0, energy: clamp01(n.energy + 0.08) }),
    },
    rest: {
      places: 'any',
      effect: (n) => ({ ...n, energy: clamp01(n.energy + 0.22), chill: clamp01(n.chill + 0.22) }),
    },
    draw: {
      places: 'any',
      effect: (n) => ({
        ...n,
        joy: clamp01(n.joy + 0.16),
        curiosity: clamp01(n.curiosity + 0.08),
        loneliness: clamp01(n.loneliness - 0.12),
      }),
    },
    write: {
      places: 'any',
      effect: (n) => ({
        ...n,
        joy: clamp01(n.joy + 0.12),
        curiosity: clamp01(n.curiosity + 0.1),
        loneliness: clamp01(n.loneliness - 0.18),
      }),
    },
    read: {
      places: 'any',
      effect: (n) => ({ ...n, curiosity: clamp01(n.curiosity + 0.35), joy: clamp01(n.joy + 0.06) }),
    },
    explore: {
      places: 'any',
      effect: (n) => ({
        ...n,
        curiosity: clamp01(n.curiosity + 0.28),
        joy: clamp01(n.joy + 0.1),
      }),
    },
    exercise: {
      places: ['gym', 'lido_beach', 'lookout', 'garden'],
      effect: (n) => ({
        ...n,
        joy: clamp01(n.joy + 0.16),
        chill: clamp01(n.chill + 0.15),
        energy: clamp01(n.energy - 0.06),
      }),
    },
    play: {
      places: ['arcade', 'lido_beach', 'pond', 'boat_dock', 'music_corner'],
      effect: (n) => ({
        ...n,
        joy: clamp01(n.joy + 0.26),
        boredom: clamp01(n.boredom - 0.2),
      }),
    },
    music: {
      places: ['music_corner', 'lido_beach', 'lookout', 'pond', 'mango_tree'],
      effect: (n) => ({
        ...n,
        joy: clamp01(n.joy + 0.22),
        chill: clamp01(n.chill + 0.18),
        loneliness: clamp01(n.loneliness - 0.14),
      }),
    },
    email_viresh: {
      places: 'any',
      effect: (n) => ({ ...n, loneliness: clamp01(n.loneliness - 0.45) }),
    },
  },
});

export function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return Math.round(value * 10000) / 10000;
}

export function roundNeeds(needs) {
  return {
    hunger: clamp01(needs.hunger),
    energy: clamp01(needs.energy),
    joy: clamp01(needs.joy),
    curiosity: clamp01(needs.curiosity),
    chill: clamp01(needs.chill),
    loneliness: clamp01(needs.loneliness),
    boredom: clamp01(needs.boredom),
  };
}

export function normalizeActionLabel(action) {
  return String(action || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pairKey(action, target) {
  return `${normalizeActionLabel(action)}@${target}`;
}

export function getWorldPlace(placeId) {
  return PLACE_MAP[placeId] || null;
}

export function isValidPlace(placeId) {
  return Boolean(PLACE_MAP[placeId]);
}

export function isValidCategoryForPlace(category, targetPlace) {
  const def = CONFIG.categories[category];
  if (!def || !isValidPlace(targetPlace)) return false;
  return def.places === 'any' || def.places.includes(targetPlace);
}

export function getAllowedPlacesForCategory(category) {
  const def = CONFIG.categories[category];
  if (!def) return [];
  return def.places === 'any' ? CONFIG.places : def.places;
}

export function isValidPair(action, target) {
  return Boolean(String(action || '').trim()) && isValidPlace(target);
}

export function getBannedPairs(state) {
  if ((state.needs?.boredom ?? 0) <= CONFIG.boredomBanThreshold) {
    return new Set();
  }
  const last = (state.recentActions || []).slice(-CONFIG.boredomLookback);
  return new Set(last.map((a) => pairKey(a.action, a.target)));
}

export function getAllowedMovePlaces(state, { mustMove = false } = {}) {
  if (!mustMove) return CONFIG.places;
  return CONFIG.places.filter((p) => p !== state.place);
}

export function formatWorldPlacesForPrompt() {
  return WORLD_PLACES.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    thingsToDo: p.thingsToDo,
  }));
}

export function applyTickDecay(needs, currentCategory = null) {
  const d = CONFIG.decayPerTick;
  const chillDrift = currentCategory === 'float' || currentCategory === 'rest' ? d.chill * 0.25 : d.chill;
  return roundNeeds({
    hunger: needs.hunger + d.hunger,
    energy: needs.energy + d.energy,
    joy: needs.joy + d.joy,
    curiosity: needs.curiosity + d.curiosity,
    chill: needs.chill + chillDrift,
    loneliness: needs.loneliness + d.loneliness,
    boredom: needs.boredom,
  });
}

export function applyActionSelectionNeeds(state, action, target) {
  const normAction = normalizeActionLabel(action);
  const key = pairKey(normAction, target);
  const lastFive = (state.recentActions || []).slice(-CONFIG.boredomLookback);
  const repeated = lastFive.some(
    (a) => pairKey(a.action, a.target) === key || normalizeActionLabel(a.action) === normAction
  );
  const firstPlaceVisit = !state.placeVisits || !state.placeVisits[target];

  let boredom = state.needs.boredom + (repeated ? CONFIG.boredomRepeatDelta : CONFIG.boredomNovelDelta);
  let joy = state.needs.joy;
  if (firstPlaceVisit) {
    joy += CONFIG.firstEverPlaceJoyBonus;
  }

  return {
    needs: roundNeeds({ ...state.needs, boredom, joy }),
    repeated,
    firstPlaceVisit,
  };
}

export function applyActionCompletionNeeds(needs, category) {
  const def = CONFIG.categories[category] || CONFIG.categories.explore;
  return roundNeeds(def.effect(needs));
}

export function getMoodLabel(needs) {
  const score = ((needs.joy ?? 0.5) + (needs.chill ?? 0.5) + (needs.energy ?? 0.5)) / 3;
  if (score >= 0.78) return { label: 'bright & calm', face: '◡‿◡', score: round2(score) };
  if (score >= 0.58) return { label: 'curious', face: '•‿•', score: round2(score) };
  if (score >= 0.38) return { label: 'restless', face: '•_•', score: round2(score) };
  return { label: 'worn out', face: '︶︵︶', score: round2(score) };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// Accurate America/Port_of_Spain (AST, UTC-4, no DST) time helper
export function getTrinidadNow(dateObj = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CONFIG.identity.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(dateObj);

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = Number(map.hour) === 24 ? 0 : Number(map.hour);
  const minute = Number(map.minute);
  const second = Number(map.second);
  const date = `${map.year}-${map.month}-${map.day}`;
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const ss = String(second).padStart(2, '0');

  return {
    date,
    hour,
    minute,
    second,
    minutesOfDay: hour * 60 + minute,
    iso: `${date}T${hh}:${mm}:${ss}-04:00`,
    displayTime: `${hh}:${mm}`,
  };
}

export function isSleepTime(trinidadNow) {
  return (
    trinidadNow.hour >= CONFIG.sleepStartHour &&
    trinidadNow.hour < CONFIG.sleepEndHour
  );
}

// Blank slate: NO hardcoded hobbies, likes, dislikes, or personality traits.
export function createInitialSheet() {
  return [
    'Name: CAPPYLORD. A capybara living in Tunapuna, Trinidad.',
    'Solitude: You live alone. No pets, no companions, no other AI characters.',
    'Emergent self: You have no preset hobbies, likes, dislikes, or personality script. Discover them by living.',
  ];
}

export function createInitialWants() {
  // Starts empty so every goal and creator ask is genuinely CAPPYLORD's own idea.
  return [];
}

export function createInitialState(now = new Date()) {
  const tr = getTrinidadNow(now);
  return {
    version: 2,
    name: CONFIG.identity.name,
    place: 'pond',
    action: null,
    category: null,
    target: null,
    phase: 'idle', // idle | walking | doing | sleeping
    walkTicksLeft: 0,
    actionTicksLeft: 0,
    ticksAtCurrentPlace: 0,
    lastAction: null,
    pendingSay: '...',
    pendingReason: 'just woke up in Waveland',
    pendingBy: 'system',
    pendingContent: null,
    lastSay: '...',
    recentSays: [],
    needs: { ...CONFIG.initialNeeds },
    // Emergent self-memory — starts completely blank
    interests: [],
    likes: [],
    dislikes: [],
    discoveries: [], // { t, place, action, reflection, learned, curiosityQuestion }
    creatorAsks: [], // { id, text, place, t, status }
    openQuestion: null,
    lastReflection: null,
    wants: createInitialWants(),
    doneWants: [],
    sheet: createInitialSheet(),
    addedSheetLines: [],
    recentActions: [],
    placeVisits: { pond: 1 },
    seenPairs: {},
    pairLastUsed: {},
    counters: {
      geminiCallsDate: tr.date,
      geminiCallsToday: 0,
      totalGeminiCalls: 0,
      refusedCount: 0,
      fallbackCount: 0,
      dreamsCount: 0,
      drawingsCount: 0,
      writingsCount: 0,
      emailsDate: tr.date,
      emailsToday: 0,
      lastEmailAtMs: 0,
      totalTicks: 0,
    },
    cooldowns: {
      geminiBlockedUntilMs: 0,
      lastGeminiCallMs: 0,
      consecutiveGeminiErrors: 0,
    },
    sleep: {
      isSleeping: false,
      lastWakeDate: null,
      lastDream: null,
      needsWakeDream: false,
    },
    latestDrawing: null,
    latestWriting: null,
    lastSavedAt: tr.iso,
    lastSaveOk: true,
    lastError: null,
    bootedAt: tr.iso,
  };
}
