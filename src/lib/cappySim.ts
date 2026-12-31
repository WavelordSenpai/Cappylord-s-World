// Local browser preview mirroring server/needs.js + server/fallback.js
// Runs strictly in-browser for inspecting CAPPYLORD's deterministic behavior.

export type PlaceId =
  | 'pond'
  | 'doubles_stand'
  | 'beach'
  | 'codex_temple'
  | 'library'
  | 'train_station'
  | 'market';

export type ActionId =
  | 'eat'
  | 'sleep'
  | 'float'
  | 'draw'
  | 'write'
  | 'read'
  | 'explore'
  | 'email_viresh';

export interface Needs {
  hunger: number;
  energy: number;
  joy: number;
  curiosity: number;
  chill: number;
  loneliness: number;
  boredom: number;
}

export interface Want {
  id: string;
  text: string;
  kind: 'temple' | 'manual' | 'crystals' | 'custom';
  progress: number;
  goal: number;
  importance: number;
  manualOnly: boolean;
  completedAt?: string;
}

export interface DiaryEntry {
  t: string;
  place: PlaceId;
  action: string;
  reason: string;
  say: string;
  by: string;
  needs: Needs;
}

export interface SimState {
  trinidadHour: number;
  trinidadMinute: number;
  place: PlaceId;
  action: ActionId | null;
  target: PlaceId | null;
  phase: 'idle' | 'walking' | 'doing' | 'sleeping';
  walkTicksLeft: number;
  actionTicksLeft: number;
  lastSay: string;
  needs: Needs;
  wants: Want[];
  doneWants: Want[];
  recentActions: Array<{ action: ActionId; target: PlaceId }>;
  seenPairs: Record<string, number>;
  pairLastUsed: Record<string, number>;
  diary: DiaryEntry[];
  totalTicks: number;
  latestSvg: string | null;
  drawingsCount: number;
}

export const PLACES: PlaceId[] = [
  'pond',
  'doubles_stand',
  'beach',
  'codex_temple',
  'library',
  'train_station',
  'market',
];

export const PLACE_LABELS: Record<PlaceId, string> = {
  pond: 'Pond',
  doubles_stand: 'Doubles Stand',
  beach: 'Beach',
  codex_temple: 'Codex Temple',
  library: 'Library',
  train_station: 'Train Station',
  market: 'Market',
};

const DECAY = {
  hunger: -0.0038,
  energy: -0.0009,
  joy: -0.0018,
  curiosity: -0.0026,
  chill: -0.0028,
  loneliness: 0.0011,
};

const ACTION_DEF: Record<
  ActionId,
  { places: PlaceId[] | 'any'; minutes: number; effect: (n: Needs) => Needs }
> = {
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
    effect: (n) => ({ ...n, chill: 1 }),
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
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000;
}

function key(a: ActionId, t: PlaceId): string {
  return `${a}@${t}`;
}

export function formatClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function getMood(needs: Needs): { face: string; label: string; score: number } {
  const score = (needs.joy + needs.chill + needs.energy) / 3;
  if (score >= 0.78) return { face: '◡‿◡', label: 'Wavelord calm', score };
  if (score >= 0.58) return { face: '•‿•', label: 'Steady chill', score };
  if (score >= 0.38) return { face: '•_•', label: 'Quiet tide', score };
  return { face: '︶︵︶', label: 'Low battery', score };
}

function getTrinidadClock(): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Port_of_Spain',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '14');
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return { hour: h === 24 ? 0 : h, minute: m };
}

const SAMPLE_CRYSTAL_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">' +
  '<rect width="200" height="200" fill="#091524"/>' +
  '<circle cx="100" cy="100" r="76" fill="none" stroke="#315273" stroke-width="1"/>' +
  '<polygon points="100,26 146,82 100,174 54,82" fill="none" stroke="#c97f4c" stroke-width="2"/>' +
  '<polygon points="100,26 124,82 100,174 76,82" fill="rgba(201,127,76,0.16)" stroke="#e6b07e" stroke-width="1.4"/>' +
  '<line x1="54" y1="82" x2="146" y2="82" stroke="#5fa99c" stroke-width="1.2"/>' +
  '<polygon points="100,48 134,116 66,116" fill="none" stroke="#5fa99c" stroke-width="1"/>' +
  '</svg>';

export function createInitialSim(): SimState {
  const { hour, minute } = getTrinidadClock();
  const t = formatClock(hour, minute);
  return {
    trinidadHour: hour,
    trinidadMinute: minute,
    place: 'pond',
    action: 'float',
    target: 'pond',
    phase: 'doing',
    walkTicksLeft: 0,
    actionTicksLeft: 6,
    lastSay: 'wavelord energy',
    needs: {
      hunger: 0.8,
      energy: 1.0,
      joy: 0.7,
      curiosity: 0.7,
      chill: 0.8,
      loneliness: 0.2,
      boredom: 0.0,
    },
    wants: [
      { id: 'w1', text: 'Build Codex Temple', kind: 'temple', progress: 0, goal: 20, importance: 0.72, manualOnly: false },
      { id: 'w2', text: 'See a real train', kind: 'manual', progress: 0, goal: 1, importance: 0.75, manualOnly: true },
      { id: 'w3', text: 'Draw 100 crystals', kind: 'crystals', progress: 1, goal: 100, importance: 0.68, manualOnly: false },
    ],
    doneWants: [],
    recentActions: [{ action: 'float', target: 'pond' }],
    seenPairs: { 'float@pond': 1 },
    pairLastUsed: { 'float@pond': 1 },
    diary: [
      {
        t,
        place: 'pond',
        action: 'float',
        reason: 'first dip in Waveland',
        say: 'wavelord energy',
        by: 'preview',
        needs: { hunger: 0.8, energy: 1, joy: 0.7, curiosity: 0.7, chill: 0.8, loneliness: 0.2, boredom: 0 },
      },
    ],
    totalTicks: 1,
    latestSvg: SAMPLE_CRYSTAL_SVG,
    drawingsCount: 1,
  };
}

function listAllowedPairs(state: SimState): Array<{ action: ActionId; target: PlaceId; k: string }> {
  const banned = new Set<string>();
  if (state.needs.boredom > 0.7) {
    for (const r of state.recentActions.slice(-5)) {
      banned.add(key(r.action, r.target));
    }
    if (state.needs.hunger < 0.25) {
      banned.delete('eat@doubles_stand');
      banned.delete('eat@market');
    }
    if (state.needs.energy < 0.25) {
      banned.delete('sleep@pond');
    }
  }
  const out: Array<{ action: ActionId; target: PlaceId; k: string }> = [];
  (Object.keys(ACTION_DEF) as ActionId[]).forEach((action) => {
    if (action === 'email_viresh') return;
    const def = ACTION_DEF[action];
    const places = def.places === 'any' ? PLACES : def.places;
    places.forEach((target) => {
      const k = key(action, target);
      if (!banned.has(k)) out.push({ action, target, k });
    });
  });
  return out;
}

function chooseNext(state: SimState): { action: ActionId; target: PlaceId; reason: string } {
  const allowed = listAllowedPairs(state);
  const has = (a: ActionId, t: PlaceId) => allowed.some((p) => p.action === a && p.target === t);
  const pick = (cands: Array<[ActionId, PlaceId]>, reason: string) => {
    for (const [a, t] of cands) {
      if (has(a, t)) return { action: a, target: t, reason };
    }
    return null;
  };

  if (state.needs.hunger < 0.35) {
    const r = pick([['eat', 'doubles_stand'], ['eat', 'market']], 'hunger low');
    if (r) return r;
  }
  if (state.needs.energy < 0.25) {
    const r = pick([['sleep', 'pond']], 'energy low');
    if (r) return r;
  }
  if (state.needs.chill < 0.35) {
    const r = pick([['float', 'pond'], ['float', 'beach']], 'chill low');
    if (r) return r;
  }
  if (state.needs.curiosity < 0.35) {
    const r = pick([['read', 'library'], ['explore', 'train_station'], ['explore', 'codex_temple']], 'curiosity low');
    if (r) return r;
  }
  if (state.needs.loneliness > 0.7) {
    const r = pick([['write', 'library'], ['write', 'codex_temple']], 'loneliness high');
    if (r) return r;
  }

  let best = allowed[0] ?? { action: 'float' as ActionId, target: 'pond' as PlaceId, k: 'float@pond' };
  let bestStamp = Number.POSITIVE_INFINITY;
  for (const p of allowed) {
    const stamp = state.pairLastUsed[p.k] ?? 0;
    if (stamp < bestStamp) {
      bestStamp = stamp;
      best = p;
    }
  }
  return { action: best.action, target: best.target, reason: 'least recently used' };
}

export function stepSim(prev: SimState): SimState {
  const s: SimState = {
    ...prev,
    needs: { ...prev.needs },
    wants: prev.wants.map((w) => ({ ...w })),
    doneWants: [...prev.doneWants],
    recentActions: [...prev.recentActions],
    seenPairs: { ...prev.seenPairs },
    pairLastUsed: { ...prev.pairLastUsed },
    diary: [...prev.diary],
  };

  s.totalTicks += 1;
  s.trinidadMinute += 1;
  if (s.trinidadMinute >= 60) {
    s.trinidadMinute = 0;
    s.trinidadHour = (s.trinidadHour + 1) % 24;
  }

  // Night sleep 02:00-05:00 AST
  if (s.trinidadHour >= 2 && s.trinidadHour < 5) {
    s.phase = 'sleeping';
    s.place = 'pond';
    s.action = null;
    s.target = null;
    return s;
  }

  // Wake from night sleep
  if (s.phase === 'sleeping') {
    s.needs.energy = 1;
    s.needs.boredom = 0;
    s.phase = 'idle';
    s.lastSay = 'woke calm at 05:00 AST';
  }

  // Deterministic drift
  const chillDrift = s.phase === 'doing' && s.action === 'float' ? DECAY.chill * 0.25 : DECAY.chill;
  s.needs.hunger = clamp01(s.needs.hunger + DECAY.hunger);
  s.needs.energy = clamp01(s.needs.energy + DECAY.energy);
  s.needs.joy = clamp01(s.needs.joy + DECAY.joy);
  s.needs.curiosity = clamp01(s.needs.curiosity + DECAY.curiosity);
  s.needs.chill = clamp01(s.needs.chill + chillDrift);
  s.needs.loneliness = clamp01(s.needs.loneliness + DECAY.loneliness);

  const startNew = (choice: { action: ActionId; target: PlaceId; reason: string }) => {
    const k = key(choice.action, choice.target);
    const repeat = s.recentActions.slice(-5).some((r) => key(r.action, r.target) === k);
    s.needs.boredom = clamp01(s.needs.boredom + (repeat ? 0.15 : -0.1));
    if (!s.seenPairs[k]) {
      s.needs.joy = clamp01(s.needs.joy + 0.3);
    }
    s.seenPairs[k] = (s.seenPairs[k] ?? 0) + 1;
    s.pairLastUsed[k] = s.totalTicks;
    s.recentActions.push({ action: choice.action, target: choice.target });
    if (s.recentActions.length > 10) s.recentActions.shift();
    s.action = choice.action;
    s.target = choice.target;
    s.phase = s.place === choice.target ? 'doing' : 'walking';
    s.walkTicksLeft = s.place === choice.target ? 0 : 1;
    s.actionTicksLeft = ACTION_DEF[choice.action].minutes;
    return choice.reason;
  };

  if (s.phase === 'walking') {
    s.walkTicksLeft = Math.max(0, s.walkTicksLeft - 1);
    if (s.walkTicksLeft === 0 && s.target) {
      s.place = s.target;
      s.phase = 'doing';
    }
    return s;
  }

  if (s.phase === 'doing' && s.action) {
    s.actionTicksLeft = Math.max(0, s.actionTicksLeft - 1);
    if (s.actionTicksLeft === 0) {
      const doneAction = s.action;
      s.needs = ACTION_DEF[doneAction].effect(s.needs);
      if (doneAction === 'draw') {
        s.drawingsCount += 1;
        const w3 = s.wants.find((w) => w.kind === 'crystals');
        if (w3 && w3.progress < w3.goal) w3.progress += 1;
      }
      if ((doneAction === 'draw' || doneAction === 'write') && s.place === 'codex_temple') {
        const w1 = s.wants.find((w) => w.kind === 'temple');
        if (w1 && w1.progress < w1.goal) w1.progress += 1;
      }
      const next = chooseNext(s);
      s.lastSay = '...';
      s.diary.unshift({
        t: formatClock(s.trinidadHour, s.trinidadMinute),
        place: s.place,
        action: doneAction,
        reason: next.reason,
        say: '...',
        by: 'fallback',
        needs: { ...s.needs },
      });
      if (s.diary.length > 10) s.diary.length = 10;
      startNew(next);
    }
    return s;
  }

  startNew(chooseNext(s));
  return s;
}
