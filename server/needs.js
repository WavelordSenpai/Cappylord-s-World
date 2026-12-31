// ============================================================================
// CAPPYLORD V1 — server/needs.js
// Single source of truth for all numbers, places, actions, wants, and rules.
// Deterministic only: Gemini NEVER sets a number.
// ============================================================================

export const CONFIG = Object.freeze({
  identity: {
    name: 'CAPPYLORD',
    species: 'capybara',
    home: 'Waveland, Tunapuna, Trinidad',
    solitary: true,
    timezone: 'America/Port_of_Spain',
  },

  tickMs: 60_000,                  // 1 tick = 60 seconds
  saveEveryMs: 10 * 60_000,        // routine GitHub memory commit every 10 min
  walkTicks: 1,                    // moving to a new place takes 1 tick

  // Sleep window in America/Port_of_Spain (24h clock)
  sleepStartHour: 2,               // 02:00 AST
  sleepEndHour: 5,                 // 05:00 AST

  // API & safety budgets
  geminiDailyCap: 300,
  geminiTimeoutMs: 20_000,
  geminiMinGapMs: 120_000,         // minimum 2 min between normal LLM calls
  gemini429WaitMs: 15 * 60_000,    // wait 15 min after HTTP 429
  geminiErrorBackoffMs: 10 * 60_000,
  geminiConsecutiveErrorLimit: 3,

  // Email limits (Resend HTTPS API only)
  emailDailyCap: 3,
  emailCooldownMs: 4 * 60 * 60_000, // 4 hours apart
  emailWantImportanceMin: 0.8,
  emailLonelinessMin: 0.8,

  // Wants limits
  maxWants: 7,
  wantStaleDays: 7,
  templeGoalCount: 20,
  crystalGoalCount: 100,

  // Character sheet limits
  maxAddedSheetLines: 10,
  maxDiaryInRam: 400,              // keeps RAM tiny on Render Starter/Free
  maxRecentActions: 10,
  maxRecentSays: 5,

  // Starting needs (0.0 to 1.0)
  initialNeeds: {
    hunger: 0.8,
    energy: 1.0,
    joy: 0.7,
    curiosity: 0.7,
    chill: 0.8,
    loneliness: 0.2,
    boredom: 0.0,
  },

  // Per-minute deterministic drift (improved solitude-tuned values)
  // Higher is better: hunger (fullness), energy, joy, curiosity, chill
  // Higher is worse:  loneliness, boredom (boredom changes on action choice only)
  decayPerTick: {
    hunger: -0.0038,      // ~2.8h from 0.95 to 0.30 (doubles time)
    energy: -0.0009,      // ~13.9h awake to 0.25 (1 afternoon nap + night sleep)
    joy: -0.0018,         // gentle drift toward creative expression
    curiosity: -0.0026,   // encourages library & exploring
    chill: -0.0028,       // pulls him back into the pond & ocean
    loneliness: 0.0011,   // tuned for an Enneagram 5 who enjoys solitude
  },

  // Interrupt thresholds
  interruptLow: 0.25,

  // Boredom rules
  boredomRepeatDelta: 0.15,
  boredomNovelDelta: -0.10,
  boredomBanThreshold: 0.7,
  boredomLookback: 5,
  firstEverPairJoyBonus: 0.3,

  // All 7 places in Waveland, Tunapuna
  places: [
    'pond',
    'doubles_stand',
    'beach',
    'codex_temple',
    'library',
    'train_station',
    'market',
  ],

  // Allowed actions, places, duration in minutes, and completion effects
  actions: {
    eat: {
      places: ['doubles_stand', 'market'],
      minutes: 5,
      effect: (n) => ({ ...n, hunger: 0.95 }),
    },
    sleep: {
      places: ['pond'],
      minutes: 20,
      effect: (n) => ({ ...n, energy: clamp01(n.energy + 0.4) }),
    },
    float: {
      places: ['pond', 'beach'],
      minutes: 10,
      effect: (n) => ({ ...n, chill: 1.0 }),
    },
    draw: {
      places: ['codex_temple', 'pond', 'beach'],
      minutes: 12,
      effect: (n) => ({
        ...n,
        joy: clamp01(n.joy + 0.15),
        loneliness: clamp01(n.loneliness - 0.2),
      }),
    },
    write: {
      places: ['library', 'codex_temple'],
      minutes: 10,
      effect: (n) => ({
        ...n,
        joy: clamp01(n.joy + 0.1),
        loneliness: clamp01(n.loneliness - 0.3),
      }),
    },
    read: {
      places: ['library'],
      minutes: 10,
      effect: (n) => ({ ...n, curiosity: clamp01(n.curiosity + 0.4) }),
    },
    explore: {
      places: 'any',
      minutes: 8,
      effect: (n) => ({
        ...n,
        curiosity: clamp01(n.curiosity + 0.25),
        joy: clamp01(n.joy + 0.05),
      }),
    },
    email_viresh: {
      places: 'any',
      minutes: 3,
      effect: (n) => ({ ...n, loneliness: clamp01(n.loneliness - 0.4) }),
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

export function pairKey(action, target) {
  return `${action}@${target}`;
}

export function getAllowedPlacesForAction(action) {
  const def = CONFIG.actions[action];
  if (!def) return [];
  return def.places === 'any' ? CONFIG.places : def.places;
}

export function isValidPair(action, target) {
  const places = getAllowedPlacesForAction(action);
  return places.includes(target);
}

export function listAllValidPairs() {
  const pairs = [];
  for (const action of Object.keys(CONFIG.actions)) {
    for (const target of getAllowedPlacesForAction(action)) {
      pairs.push({ action, target, key: pairKey(action, target) });
    }
  }
  return pairs;
}

export function getBannedPairs(state) {
  if ((state.needs?.boredom ?? 0) <= CONFIG.boredomBanThreshold) {
    return new Set();
  }
  const last = (state.recentActions || []).slice(-CONFIG.boredomLookback);
  const banned = new Set(last.map((a) => pairKey(a.action, a.target)));

  // Safety exceptions: never starve or collapse from boredom bans
  if ((state.needs?.hunger ?? 1) < CONFIG.interruptLow) {
    for (const p of getAllowedPlacesForAction('eat')) {
      banned.delete(pairKey('eat', p));
    }
  }
  if ((state.needs?.energy ?? 1) < CONFIG.interruptLow) {
    for (const p of getAllowedPlacesForAction('sleep')) {
      banned.delete(pairKey('sleep', p));
    }
  }
  return banned;
}

export function getAllowedPairsForState(state, { allowEmail = false } = {}) {
  const banned = getBannedPairs(state);
  return listAllValidPairs().filter((pair) => {
    if (pair.action === 'email_viresh' && !allowEmail) return false;
    if (banned.has(pair.key)) return false;
    return true;
  });
}

export function applyTickDecay(needs, currentAction = null) {
  const d = CONFIG.decayPerTick;
  // Floating slowly softens chill drift slightly while still only finalizing on finish
  const chillDrift = currentAction === 'float' ? d.chill * 0.25 : d.chill;
  return roundNeeds({
    hunger: needs.hunger + d.hunger,
    energy: needs.energy + d.energy,
    joy: needs.joy + d.joy,
    curiosity: needs.curiosity + d.curiosity,
    chill: needs.chill + chillDrift,
    loneliness: needs.loneliness + d.loneliness,
    boredom: needs.boredom, // boredom only changes when an action is chosen
  });
}

export function applyActionSelectionNeeds(state, action, target) {
  const key = pairKey(action, target);
  const lastFive = (state.recentActions || []).slice(-CONFIG.boredomLookback);
  const repeated = lastFive.some((a) => pairKey(a.action, a.target) === key);
  const seenBefore = Boolean(state.seenPairs && state.seenPairs[key]);

  let boredom = state.needs.boredom + (repeated ? CONFIG.boredomRepeatDelta : CONFIG.boredomNovelDelta);
  let joy = state.needs.joy;
  let firstEver = false;

  if (!seenBefore) {
    joy += CONFIG.firstEverPairJoyBonus;
    firstEver = true;
  }

  return {
    needs: roundNeeds({ ...state.needs, boredom, joy }),
    repeated,
    firstEver,
  };
}

export function applyActionCompletionNeeds(needs, action) {
  const def = CONFIG.actions[action];
  if (!def) return roundNeeds(needs);
  return roundNeeds(def.effect(needs));
}

export function getMoodLabel(needs) {
  const score = ((needs.joy ?? 0.5) + (needs.chill ?? 0.5) + (needs.energy ?? 0.5)) / 3;
  if (score >= 0.78) return { label: 'wavelord calm', face: '◡‿◡', score: round2(score) };
  if (score >= 0.58) return { label: 'steady chill', face: '•‿•', score: round2(score) };
  if (score >= 0.38) return { label: 'quiet tide', face: '•_•', score: round2(score) };
  return { label: 'low battery', face: '︶︵︶', score: round2(score) };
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

export function createInitialWants(isoNow) {
  return [
    {
      id: 'w1',
      text: 'Build Codex Temple',
      kind: 'temple',
      progress: 0,
      goal: CONFIG.templeGoalCount,
      importance: 0.72,
      manualOnly: false,
      core: true,
      createdAt: isoNow,
      lastProgressAt: isoNow,
    },
    {
      id: 'w2',
      text: 'See a real train',
      kind: 'manual',
      progress: 0,
      goal: 1,
      importance: 0.75,
      manualOnly: true, // Trinidad public railway closed in 1968 — only Viresh can tap Done
      core: true,
      createdAt: isoNow,
      lastProgressAt: isoNow,
    },
    {
      id: 'w3',
      text: 'Draw 100 crystals',
      kind: 'crystals',
      progress: 0,
      goal: CONFIG.crystalGoalCount,
      importance: 0.68,
      manualOnly: false,
      core: true,
      createdAt: isoNow,
      lastProgressAt: isoNow,
    },
  ];
}

export function createInitialSheet() {
  return [
    'Name: CAPPYLORD. Red-brown capybara, big, chill, always half in water.',
    'Home: Lives ALONE in Waveland, Tunapuna, Trinidad. No pets, no second agent, no companion.',
    'Core: Enneagram 5, Life Path 1, Nine Star 6 Heaven. Calm on top, in control underneath.',
    'Voice: Funny, deep, dramatic. Never rushes. Rare phrases: "copy that", "load it", "chill bruv", "wavelord energy".',
    'Loves: astrology, codex, crystals, waves, doubles, trains, drawing, music, sacred geometry.',
    'Dislikes: being controlled, being bored, repeating himself.',
  ];
}

export function createInitialState(now = new Date()) {
  const tr = getTrinidadNow(now);
  return {
    version: 1,
    name: CONFIG.identity.name,
    place: 'pond',
    action: null,
    target: null,
    phase: 'idle', // idle | walking | doing | sleeping
    walkTicksLeft: 0,
    actionTicksLeft: 0,
    pendingSay: 'wavelord energy',
    pendingReason: 'waking up at the pond',
    pendingBy: 'system',
    pendingContent: null,
    lastSay: 'wavelord energy',
    recentSays: ['wavelord energy'],
    needs: { ...CONFIG.initialNeeds },
    wants: createInitialWants(tr.iso),
    doneWants: [],
    sheet: createInitialSheet(),
    addedSheetLines: [],
    recentActions: [],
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
