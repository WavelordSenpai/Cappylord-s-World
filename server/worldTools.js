// ============================================================================
// CAPPYLORD — server/worldTools.js
// Unlimited (no hard count cap) Polynesian World Expansion & 15 cozy safe tools.
// Writes ONLY to `world.json` on the GitHub `memory` branch — never code files,
// never deletes existing places, never overwrites Cappy's model.
// ============================================================================

import { WORLD_PLACES, getTrinidadNow, normalizePlaceId } from './needs.js';
import { createInitialFoods, normalizeFoods } from './worldFood.js';

export const WORLD_TOOL_NAMES = Object.freeze([
  'create_thing',
  'create_place',
  'expand_map',
  'ask_question',
  'go_to',
  'save_memory',
  'plant_tree',
  'decorate',
  'build_path',
  'make_food',
  'write_diary_entry',
  'learn_word',
  'set_mood',
  'change_time_of_day',
  'dream',
  'open_door',
  'close_door',
  'eat',
  'pick_up',
  'drop',
]);

export const BIG_WORLD_TOOLS = Object.freeze(['create_place', 'expand_map']);

export const ALLOWED_THING_KINDS = Object.freeze([
  'lantern',
  'cushion',
  'bowl',
  'flower',
  'bench',
  'pot',
  'mat',
  'table',
  'shell',
  'torch',
  'basket',
  'stone',
]);

export const ALLOWED_TREE_KINDS = Object.freeze(['palm', 'mango', 'hibiscus', 'fern']);
export const ALLOWED_DECOR_KINDS = Object.freeze(['lantern_string', 'woven_mat', 'garland', 'pebble_ring']);
export const ALLOWED_DIRECTIONS = Object.freeze(['north', 'east', 'south', 'west']);
export const ALLOWED_TERRAINS = Object.freeze(['beach', 'grass', 'jungle']);
export const ALLOWED_TIME_MODES = Object.freeze(['auto', 'day', 'golden', 'evening']);

const BASE_MAP_SIZE = 60; // 60x60 playable Polynesian island grid

const UNSAFE_WORDS_RX =
  /\b(destroy|delete|break|smash|burn\s+down|fight|kill|weapon|gun|bomb|explode|war|blood|hurt|escape|leave\s+world|hack|overwrite|format|rm\s+-rf|sudo|eval|script|code\s+file)\b/i;

function cleanText(val, maxLen = 90) {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

export function slugifyId(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

export function isSafeCozyText(text) {
  if (!text) return false;
  return !UNSAFE_WORDS_RX.test(String(text));
}

export function createInitialWorld(tr = getTrinidadNow()) {
  return {
    version: 1,
    theme: 'Polynesian tropical island',
    mapSize: { width: BASE_MAP_SIZE, height: BASE_MAP_SIZE },
    expansions: { north: 0, east: 0, south: 0, west: 0 },
    expansionHistory: [],
    places: [], // User-approved places created by Cappy (core 12 live in WORLD_PLACES)
    things: [], // Small props, plants, decor, food crafted by Cappy
    paths: [], // Custom stone walkways between places
    memories: [], // Keepsakes saved via save_memory
    vocabulary: [], // Words learned via learn_word
    foods: createInitialFoods(), // Natural regrowing foods + Home bowl
    pendingProposal: null, // Waiting for Viresh Yes/No before big creation
    toolStats: {
      totalCalls: 0,
      lastPlaceCreatedDate: null,
      lastExpandDate: null,
      lastQuestionAtMs: 0,
      lastTimeChangeAtMs: 0,
    },
    createdAt: tr.iso,
    updatedAt: tr.iso,
  };
}

export function normalizeWorldState(raw, tr = getTrinidadNow()) {
  const base = createInitialWorld(tr);
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    mapSize: {
      width: Math.max(BASE_MAP_SIZE, Number(raw.mapSize?.width) || BASE_MAP_SIZE),
      height: Math.max(BASE_MAP_SIZE, Number(raw.mapSize?.height) || BASE_MAP_SIZE),
    },
    expansions: {
      north: Math.max(0, Number(raw.expansions?.north) || 0),
      east: Math.max(0, Number(raw.expansions?.east) || 0),
      south: Math.max(0, Number(raw.expansions?.south) || 0),
      west: Math.max(0, Number(raw.expansions?.west) || 0),
    },
    expansionHistory: Array.isArray(raw.expansionHistory) ? raw.expansionHistory : [],
    places: Array.isArray(raw.places) ? raw.places : [],
    things: Array.isArray(raw.things) ? raw.things : [],
    paths: Array.isArray(raw.paths) ? raw.paths : [],
    memories: Array.isArray(raw.memories) ? raw.memories : [],
    vocabulary: Array.isArray(raw.vocabulary) ? raw.vocabulary : [],
    foods: normalizeFoods(raw.foods),
    pendingProposal:
      raw.pendingProposal && typeof raw.pendingProposal === 'object' ? raw.pendingProposal : null,
    toolStats: {
      ...base.toolStats,
      ...(raw.toolStats || {}),
    },
    updatedAt: raw.updatedAt || tr.iso,
  };
}

export function getAllPlaces(world) {
  const custom = Array.isArray(world?.places) ? world.places : [];
  return [...WORLD_PLACES, ...custom];
}

export function findAnyPlace(placeInput, world) {
  const coreId = normalizePlaceId(placeInput);
  if (coreId) {
    return WORLD_PLACES.find((p) => p.id === coreId) || null;
  }
  const needle = slugifyId(placeInput);
  if (!needle) return null;
  const lower = String(placeInput || '').trim().toLowerCase();
  return (
    (world?.places || []).find(
      (p) => p.id === needle || String(p.name || '').toLowerCase() === lower
    ) || null
  );
}

export function getWorldSummary(world) {
  const customPlaces = Array.isArray(world?.places) ? world.places : [];
  const totalPlaces = WORLD_PLACES.length + customPlaces.length;
  const totalThings = Array.isArray(world?.things) ? world.things.length : 0;
  const w = world?.mapSize?.width || BASE_MAP_SIZE;
  const h = world?.mapSize?.height || BASE_MAP_SIZE;
  return {
    totalPlaces,
    corePlaces: WORLD_PLACES.length,
    customPlacesCount: customPlaces.length,
    totalThings,
    pathsCount: Array.isArray(world?.paths) ? world.paths.length : 0,
    mapSize: { width: w, height: h },
    mapLabel: `${w}x${h}`,
    customPlaces: customPlaces.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      connectsTo: p.connectsTo,
      objects: p.objects || [],
      createdAt: p.createdAt,
      createdDate: p.createdDate,
    })),
    expansions: world?.expansions || { north: 0, east: 0, south: 0, west: 0 },
    expansionHistory: (world?.expansionHistory || []).slice(-12),
    memoriesCount: Array.isArray(world?.memories) ? world.memories.length : 0,
    vocabulary: (world?.vocabulary || []).slice(-40),
    pendingProposal: world?.pendingProposal || null,
  };
}

/**
 * Sleep consolidation: if the exact same memory note (case/punctuation-insensitive)
 * appears 3 or more times, keep 1 copy and drop the duplicate copies.
 */
export function consolidateMemories(world) {
  if (!world || !Array.isArray(world.memories) || world.memories.length < 3) {
    return { removed: 0, remaining: world?.memories?.length || 0 };
  }
  const normalize = (txt) =>
    String(txt || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const counts = new Map();
  for (const m of world.memories) {
    const key = normalize(m?.note);
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const keptOnce = new Set();
  const next = [];
  let removed = 0;
  for (const m of world.memories) {
    const key = normalize(m?.note);
    const freq = key ? counts.get(key) || 0 : 0;
    if (freq >= 3) {
      if (!keptOnce.has(key)) {
        keptOnce.add(key);
        next.push(m);
      } else {
        removed += 1;
      }
    } else {
      next.push(m);
    }
  }
  if (removed > 0) {
    world.memories = next;
  }
  return { removed, remaining: next.length };
}

// Finds a non-overlapping dry coordinate near the connected parent place
// so new places NEVER clip inside existing buildings, pond, or ocean!
function findSafePlaceCoords(world, connectsToPlace, existingPlaces) {
  const parent = connectsToPlace || WORLD_PLACES[0];
  const expansions = world?.expansions || { north: 0, east: 0, south: 0, west: 0 };
  const maxNorth = -22 - expansions.north * 0.6;
  const maxSouth = 22 + expansions.south * 0.6;
  const maxWest = -22 - expansions.west * 0.6;
  const maxEast = 16 + expansions.east * 0.55; // keep new land mostly dry west of lagoon shore unless east expanded

  const isFree = (x, z) => {
    if (Math.hypot(x, z) < 8.5) return false; // protect central pond
    for (const p of existingPlaces) {
      if (Math.hypot(x - (p.x || 0), z - (p.z || 0)) < 6.4) return false;
    }
    return true;
  };

  for (let radius = 7.5; radius <= 36; radius += 2.2) {
    for (let step = 0; step < 16; step++) {
      const ang = (step / 16) * Math.PI * 2 + 0.35;
      const cx = Math.max(maxWest, Math.min(maxEast, Math.round((parent.x + Math.cos(ang) * radius) * 10) / 10));
      const cz = Math.max(maxNorth, Math.min(maxSouth, Math.round((parent.z + Math.sin(ang) * radius) * 10) / 10));
      if (isFree(cx, cz)) return { x: cx, z: cz };
    }
  }
  // Guaranteed clear ring fallback beyond current outer edge
  const idx = (world?.places || []).length;
  const fallbackAng = idx * 0.85 + 0.4;
  return {
    x: Math.round(Math.cos(fallbackAng) * (22 + Math.floor(idx / 6) * 7) * 10) / 10,
    z: Math.round(Math.sin(fallbackAng) * (22 + Math.floor(idx / 6) * 7) * 10) / 10,
  };
}

function findSafeThingOffset(world, anchorPlace) {
  const existing = (world?.things || []).filter(
    (t) => Math.hypot((t.x || 0) - anchorPlace.x, (t.z || 0) - anchorPlace.z) < 6
  );
  const idx = existing.length;
  const ang = idx * 1.45 + 0.5;
  const r = 1.65 + (idx % 4) * 0.65;
  return {
    x: Math.round((anchorPlace.x + Math.cos(ang) * r) * 100) / 100,
    z: Math.round((anchorPlace.z + Math.sin(ang) * r) * 100) / 100,
  };
}

function pickThingKind(rawKind) {
  const lower = String(rawKind || '').toLowerCase();
  for (const k of ALLOWED_THING_KINDS) {
    if (lower.includes(k)) return k;
  }
  if (lower.includes('light') || lower.includes('lamp')) return 'lantern';
  if (lower.includes('pillow') || lower.includes('seat')) return 'cushion';
  if (lower.includes('plant') || lower.includes('hibiscus')) return 'flower';
  if (lower.includes('rug')) return 'mat';
  if (lower.includes('fruit') || lower.includes('mango')) return 'bowl';
  return 'lantern';
}

function pickTreeKind(rawKind) {
  const lower = String(rawKind || '').toLowerCase();
  for (const k of ALLOWED_TREE_KINDS) {
    if (lower.includes(k)) return k;
  }
  return 'palm';
}

function pickDecorKind(rawKind) {
  const lower = String(rawKind || '').toLowerCase();
  for (const k of ALLOWED_DECOR_KINDS) {
    if (lower.includes(k)) return k;
  }
  if (lower.includes('lantern') || lower.includes('light')) return 'lantern_string';
  if (lower.includes('mat') || lower.includes('rug')) return 'woven_mat';
  if (lower.includes('pebble') || lower.includes('stone')) return 'pebble_ring';
  return 'garland';
}

/**
 * Validates and normalizes an LLM tool call safely.
 * Returns { ok: false, reason } if invalid or unsafe.
 */
export function sanitizeToolCall(rawTool) {
  if (!rawTool || typeof rawTool !== 'object') return { ok: false, reason: 'no_tool' };
  const name = cleanText(rawTool.name, 32).toLowerCase();
  if (!WORLD_TOOL_NAMES.includes(name)) return { ok: false, reason: `unknown_tool:${name}` };

  const args = rawTool.args && typeof rawTool.args === 'object' ? rawTool.args : rawTool;
  const serializedCheck = JSON.stringify(args).slice(0, 600);
  if (!isSafeCozyText(serializedCheck)) {
    return { ok: false, reason: 'unsafe_content_blocked' };
  }

  return {
    ok: true,
    name,
    args: {
      name: cleanText(args.name, 42),
      kind: cleanText(args.kind, 32),
      place: cleanText(args.place, 36),
      connects_to: cleanText(args.connects_to || args.connectsTo, 36),
      description: cleanText(args.description, 140),
      note: cleanText(args.note || args.text || args.question || args.word, 160),
      meaning: cleanText(args.meaning, 120),
      food: cleanText(args.food || args.name || args.kind || args.note, 40),
      direction: cleanText(args.direction, 16).toLowerCase(),
      size: cleanText(args.size, 16).toLowerCase(),
      terrain: cleanText(args.terrain, 16).toLowerCase(),
      mood: cleanText(args.mood, 28),
      time_of_day: cleanText(args.time_of_day || args.timeOfDay, 16).toLowerCase(),
      objects: Array.isArray(args.objects)
        ? args.objects
            .map((o) => cleanText(o, 28))
            .filter((o) => o && isSafeCozyText(o))
            .slice(0, 6)
        : [],
    },
  };
}

/**
 * Actually builds an approved `create_place` proposal into `world`.
 * Enforces 1 new place/day, Polynesian cozy theme, non-overlapping spot, path link.
 */
export function applyCreatePlace(world, proposal, tr = getTrinidadNow()) {
  const cleanName = cleanText(proposal.name, 36);
  if (!cleanName || !isSafeCozyText(cleanName)) {
    return { ok: false, error: 'invalid_place_name' };
  }
  const all = getAllPlaces(world);
  const id = slugifyId(cleanName);
  if (!id || all.some((p) => p.id === id)) {
    return { ok: false, error: 'place_already_exists' };
  }
  const connectsPlace = findAnyPlace(proposal.connects_to || proposal.connectsTo, world) || WORLD_PLACES[4];
  const coords = findSafePlaceCoords(world, connectsPlace, all);
  const objs = (Array.isArray(proposal.objects) ? proposal.objects : ['palm tree', 'lantern', 'bench'])
    .map((o) => cleanText(o, 28))
    .filter((o) => o && isSafeCozyText(o))
    .slice(0, 6);

  const newPlace = {
    id,
    name: cleanName,
    theme: 'Polynesian',
    description:
      cleanText(proposal.description, 140) ||
      `Cozy Polynesian island spot built by CAPPYLORD connected to ${connectsPlace.name}.`,
    purpose: cleanText(proposal.description, 90) || 'rest, explore, and enjoy the island breeze',
    connectsTo: connectsPlace.id,
    connectsToName: connectsPlace.name,
    x: coords.x,
    z: coords.z,
    spotX: Math.round((coords.x + 1.4) * 100) / 100,
    spotZ: Math.round((coords.z + 1.6) * 100) / 100,
    objects: objs.length > 0 ? objs : ['palm tree', 'bench', 'lantern'],
    terrain: ALLOWED_TERRAINS.includes(proposal.terrain) ? proposal.terrain : 'grass',
    createdBy: 'cappylord',
    createdAt: tr.iso,
    createdDate: tr.date,
  };

  world.places.push(newPlace);
  world.paths.push({
    id: `path_${Date.now().toString(36).slice(-5)}`,
    from: connectsPlace.id,
    to: newPlace.id,
    fromX: connectsPlace.x,
    fromZ: connectsPlace.z,
    toX: newPlace.x,
    toZ: newPlace.z,
    createdAt: tr.iso,
  });
  world.toolStats.lastPlaceCreatedDate = tr.date;
  world.updatedAt = tr.iso;

  return {
    ok: true,
    place: newPlace,
    log: `Created new place: ${newPlace.name}`,
  };
}

/**
 * Actually expands the island map after Viresh approves `expand_map`.
 */
export function applyExpandMap(world, proposal, tr = getTrinidadNow()) {
  const dir = ALLOWED_DIRECTIONS.includes(proposal.direction) ? proposal.direction : 'north';
  const size = proposal.size === 'medium' ? 'medium' : 'small';
  const terrain = ALLOWED_TERRAINS.includes(proposal.terrain) ? proposal.terrain : 'grass';
  const delta = size === 'medium' ? 12 : 6;

  world.expansions[dir] = (world.expansions[dir] || 0) + delta;
  if (dir === 'north' || dir === 'south') world.mapSize.height += delta;
  else world.mapSize.width += delta;

  const entry = {
    id: `exp_${Date.now().toString(36).slice(-5)}`,
    direction: dir,
    size,
    terrain,
    delta,
    createdAt: tr.iso,
    createdDate: tr.date,
  };
  world.expansionHistory.push(entry);

  // Lay a visible stone trail toward the new frontier
  const vec = {
    north: [0, -1],
    south: [0, 1],
    east: [1, 0],
    west: [-1, 0],
  }[dir];
  const dist = 20 + world.expansions[dir] * 0.4;
  world.paths.push({
    id: `epath_${Date.now().toString(36).slice(-5)}`,
    from: 'pond',
    to: `${dir}_frontier`,
    fromX: vec[0] * 14,
    fromZ: vec[1] * 14,
    toX: Math.round(vec[0] * dist * 10) / 10,
    toZ: Math.round(vec[1] * dist * 10) / 10,
    createdAt: tr.iso,
  });

  world.toolStats.lastExpandDate = tr.date;
  world.updatedAt = tr.iso;

  return {
    ok: true,
    expansion: entry,
    log: `Expanded map ${dir} (${size}, ${terrain}) -> ${world.mapSize.width}x${world.mapSize.height}`,
  };
}

/**
 * Executes a single safe tool per tick (with soft cooldowns & approval gates).
 * Never mutates code files, never deletes existing places, never leaves the island.
 */
export function executeWorldTool({ world, state, toolCall, tr = getTrinidadNow(), nowMs = Date.now() }) {
  const check = sanitizeToolCall(toolCall);
  if (!check.ok) {
    return { ok: false, skipped: true, reason: check.reason };
  }
  const { name, args } = check;
  const stats = world.toolStats;
  stats.totalCalls = (stats.totalCalls || 0) + 1;

  // Big creations ALWAYS ask Viresh first (and enforce 1/day soft limit)
  if (name === 'create_place') {
    if (stats.lastPlaceCreatedDate === tr.date) {
      return { ok: false, skipped: true, reason: 'daily_place_limit_reached' };
    }
    if (world.pendingProposal) {
      return { ok: false, skipped: true, reason: 'proposal_already_pending' };
    }
    const desiredName = args.name || 'Coconut Cove';
    if (findAnyPlace(desiredName, world)) {
      return { ok: false, skipped: true, reason: 'place_name_exists' };
    }
    const connects = findAnyPlace(args.connects_to || state.place, world)?.name || 'Pond';
    const proposal = {
      id: `prop_${Date.now().toString(36).slice(-5)}`,
      tool: 'create_place',
      name: desiredName,
      theme: 'Polynesian',
      description: args.description || `A cozy Polynesian spot near ${connects}.`,
      connects_to: connects,
      objects: args.objects.length > 0 ? args.objects : ['palm tree', 'bench', 'lantern'],
      question: `Do you feel like I build ${desiredName}?`,
      status: 'pending',
      createdAt: tr.iso,
    };
    world.pendingProposal = proposal;
    stats.lastQuestionAtMs = nowMs;
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, proposed: true, worldChanged: true, log: `Asked to build ${desiredName}`, proposal };
  }

  if (name === 'expand_map') {
    if (stats.lastExpandDate === tr.date) {
      return { ok: false, skipped: true, reason: 'daily_expand_limit_reached' };
    }
    if (world.pendingProposal) {
      return { ok: false, skipped: true, reason: 'proposal_already_pending' };
    }
    const dir = ALLOWED_DIRECTIONS.includes(args.direction) ? args.direction : 'north';
    const size = args.size === 'medium' ? 'medium' : 'small';
    const terrain = ALLOWED_TERRAINS.includes(args.terrain) ? args.terrain : 'grass';
    const proposal = {
      id: `prop_${Date.now().toString(36).slice(-5)}`,
      tool: 'expand_map',
      direction: dir,
      size,
      terrain,
      question: `Do you feel like I expand the island ${dir} (${size} ${terrain})?`,
      status: 'pending',
      createdAt: tr.iso,
    };
    world.pendingProposal = proposal;
    stats.lastQuestionAtMs = nowMs;
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, proposed: true, worldChanged: true, log: `Asked to expand map ${dir}`, proposal };
  }

  if (name === 'ask_question') {
    const oneHourMs = 60 * 60_000;
    if (nowMs - (stats.lastQuestionAtMs || 0) < oneHourMs) {
      return { ok: false, skipped: true, reason: 'question_hourly_cooldown' };
    }
    const q = args.note || args.description;
    if (!q) return { ok: false, skipped: true, reason: 'empty_question' };
    stats.lastQuestionAtMs = nowMs;
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, askQuestionText: q, log: `Asked: "${q}"` };
  }

  if (name === 'create_thing') {
    const anchor = findAnyPlace(args.place || state.place, world) || WORLD_PLACES[0];
    const kind = pickThingKind(args.kind || args.name);
    const pos = findSafeThingOffset(world, anchor);
    const item = {
      id: `th_${Date.now().toString(36).slice(-5)}`,
      type: 'thing',
      kind,
      name: args.name || kind,
      placeId: anchor.id,
      x: pos.x,
      z: pos.z,
      description: args.description || `Cozy ${kind} placed by CAPPYLORD.`,
      createdAt: tr.iso,
    };
    world.things.push(item);
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, item, log: `Created ${item.name} at ${anchor.name}` };
  }

  if (name === 'plant_tree') {
    const anchor = findAnyPlace(args.place || state.place, world) || WORLD_PLACES[0];
    const kind = pickTreeKind(args.kind || args.name);
    const pos = findSafeThingOffset(world, anchor);
    const item = {
      id: `tr_${Date.now().toString(36).slice(-5)}`,
      type: 'tree',
      kind,
      name: args.name || `${kind} plant`,
      placeId: anchor.id,
      x: pos.x,
      z: pos.z,
      createdAt: tr.iso,
    };
    world.things.push(item);
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, item, log: `Planted ${item.name} near ${anchor.name}` };
  }

  if (name === 'decorate') {
    const anchor = findAnyPlace(args.place || state.place, world) || WORLD_PLACES[0];
    const kind = pickDecorKind(args.kind || args.name);
    const pos = findSafeThingOffset(world, anchor);
    const item = {
      id: `dc_${Date.now().toString(36).slice(-5)}`,
      type: 'decor',
      kind,
      name: args.name || kind.replace(/_/g, ' '),
      placeId: anchor.id,
      x: pos.x,
      z: pos.z,
      createdAt: tr.iso,
    };
    world.things.push(item);
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, item, log: `Decorated ${anchor.name} with ${item.name}` };
  }

  if (name === 'build_path') {
    const from = findAnyPlace(args.place || state.place, world) || WORLD_PLACES[0];
    const to = findAnyPlace(args.connects_to, world);
    if (!to || to.id === from.id) {
      return { ok: false, skipped: true, reason: 'invalid_path_endpoints' };
    }
    const exists = world.paths.some(
      (p) => (p.from === from.id && p.to === to.id) || (p.from === to.id && p.to === from.id)
    );
    if (exists) return { ok: false, skipped: true, reason: 'path_exists' };
    world.paths.push({
      id: `pt_${Date.now().toString(36).slice(-5)}`,
      from: from.id,
      to: to.id,
      fromX: from.x,
      fromZ: from.z,
      toX: to.x,
      toZ: to.z,
      createdAt: tr.iso,
    });
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, log: `Built stone path ${from.name} -> ${to.name}` };
  }

  if (name === 'make_food') {
    const anchor = findAnyPlace(args.place || state.place, world) || WORLD_PLACES[0];
    const dish = args.name || 'mango bowl';
    const pos = findSafeThingOffset(world, anchor);
    world.things.push({
      id: `fd_${Date.now().toString(36).slice(-5)}`,
      type: 'food',
      kind: 'bowl',
      name: dish,
      placeId: anchor.id,
      x: pos.x,
      z: pos.z,
      createdAt: tr.iso,
    });
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, log: `Made ${dish} at ${anchor.name}` };
  }

  if (name === 'save_memory') {
    const text = args.note || args.description;
    if (!text) return { ok: false, skipped: true, reason: 'empty_memory' };
    world.memories.push({ t: tr.iso, place: state.place, note: text });
    if (world.memories.length > 200) world.memories = world.memories.slice(-200);
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, log: `Saved memory: "${text.slice(0, 60)}"` };
  }

  if (name === 'learn_word') {
    const word = cleanText(args.name || args.note, 36);
    if (!word) return { ok: false, skipped: true, reason: 'empty_word' };
    if (!world.vocabulary.some((v) => String(v.word).toLowerCase() === word.toLowerCase())) {
      world.vocabulary.push({
        word,
        meaning: args.meaning || args.description || 'a cozy island word',
        t: tr.iso,
      });
      if (world.vocabulary.length > 120) world.vocabulary = world.vocabulary.slice(-120);
    }
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, log: `Learned word: ${word}` };
  }

  if (name === 'write_diary_entry') {
    const note = args.note || args.description;
    if (!note) return { ok: false, skipped: true, reason: 'empty_diary_note' };
    return { ok: true, tool: name, worldChanged: false, diaryNote: note, log: `Wrote diary note` };
  }

  if (name === 'set_mood') {
    const moodTag = args.mood || args.name || 'peaceful';
    return { ok: true, tool: name, worldChanged: false, moodTag, log: `Mood set to ${moodTag}` };
  }

  if (name === 'change_time_of_day') {
    const tenMinMs = 10 * 60_000;
    if (nowMs - (stats.lastTimeChangeAtMs || 0) < tenMinMs) {
      return { ok: false, skipped: true, reason: 'time_change_cooldown' };
    }
    const mode = ALLOWED_TIME_MODES.includes(args.time_of_day) ? args.time_of_day : 'auto';
    stats.lastTimeChangeAtMs = nowMs;
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, timeOverride: mode, log: `Sky vibe set to ${mode}` };
  }

  if (name === 'go_to') {
    const dest = findAnyPlace(args.place || args.name, world);
    if (!dest) return { ok: false, skipped: true, reason: 'unknown_destination' };
    return { ok: true, tool: name, worldChanged: false, moveTo: dest.id, log: `Heading to ${dest.name}` };
  }

  if (name === 'dream') {
    const note = args.note || args.description || 'dreamed of warm lantern light over the turquoise lagoon';
    world.memories.push({ t: tr.iso, place: state.place, note: `Daydream: ${note}`.slice(0, 160) });
    if (world.memories.length > 200) world.memories = world.memories.slice(-200);
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, log: `Daydreamed: "${note.slice(0, 55)}"` };
  }

  if (name === 'open_door') {
    return { ok: true, tool: name, worldChanged: false, doorAction: 'open', log: 'Cappy opened the door' };
  }

  if (name === 'close_door') {
    return { ok: true, tool: name, worldChanged: false, doorAction: 'close', log: 'Cappy closed the door' };
  }

  if (name === 'eat') {
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      foodQuery: args.food || args.name || '',
      log: `Eat ${args.food || args.name || 'food'}`,
    };
  }

  if (name === 'pick_up') {
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      foodQuery: args.food || args.name || '',
      log: `Pick up ${args.food || args.name || 'food'}`,
    };
  }

  if (name === 'drop') {
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      log: 'Drop carried food',
    };
  }

  return { ok: false, skipped: true, reason: 'unhandled_tool' };
}
