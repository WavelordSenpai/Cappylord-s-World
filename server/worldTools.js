// ============================================================================
// CAPPYLORD — server/worldTools.js
// Unlimited (no hard count cap) Polynesian World Expansion & 15 cozy safe tools.
// Writes ONLY to `world.json` on the GitHub `memory` branch — never code files,
// never deletes existing places, never overwrites Cappy's model.
// ============================================================================

import {
  ALL_BUILTIN_PLACES,
  TRAVEL_MODES,
  TRAVEL_PLACES,
  WORLD_PLACES,
  getRecommendedTravelMode,
  getTrinidadNow,
  normalizePlaceId,
} from './needs.js';
import { createInitialFoods, normalizeFoods } from './worldFood.js';
import { fetchLinkContent, normalizeHttpUrl } from './linkViewer.js';

export const WORLD_TOOL_NAMES = Object.freeze([
  'create_thing',
  'create_place',
  'expand_map',
  'ask_question',
  'go_to',
  'travel_to',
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
  'move_thing',
  'rotate_thing',
  'resize_thing',
  'delete_thing',
  'view_link',
  'fetch_url',
  'talk_to_npc',
  'hail_taxi',
  'city_choice',
  'busk_music',
  'create_art',
  'place_art',
  'ask_free_ride_home',
  'ask_viresh_rescue',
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
  'blade',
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
  const seen = new Set();
  const out = [];
  for (const p of [...ALL_BUILTIN_PLACES, ...custom]) {
    if (!p || !p.id || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

export function findAnyPlace(placeInput, world) {
  const coreId = normalizePlaceId(placeInput);
  if (coreId) {
    return ALL_BUILTIN_PLACES.find((p) => p.id === coreId) || null;
  }
  const needle = slugifyId(placeInput);
  if (!needle) return null;
  const lower = String(placeInput || '').trim().toLowerCase();
  return (
    ALL_BUILTIN_PLACES.find(
      (p) => p.id === needle || String(p.name || '').toLowerCase() === lower || String(p.country || '').toLowerCase() === lower
    ) ||
    (world?.places || []).find(
      (p) => p.id === needle || String(p.name || '').toLowerCase() === lower
    ) ||
    null
  );
}

/**
 * Normalizes placeVisits to ONLY unique valid place IDs present in allPlaces (world.json + core places).
 * Merges legacy aliases and drops stale/deleted place keys so placesKnown never exceeds totalPlaces.
 */
export function normalizePlaceVisits(rawVisits, world) {
  const allPlaces = getAllPlaces(world);
  const validIds = new Set(allPlaces.map((p) => p.id));
  const out = {};
  if (rawVisits && typeof rawVisits === 'object') {
    for (const [rawKey, rawCount] of Object.entries(rawVisits)) {
      const count = Number(rawCount) || 0;
      if (count <= 0) continue;
      let canonical = validIds.has(rawKey) ? rawKey : null;
      if (!canonical) {
        const found = findAnyPlace(rawKey, world) || null;
        if (found && validIds.has(found.id)) {
          canonical = found.id;
        } else {
          const norm = normalizePlaceId(rawKey);
          if (norm && validIds.has(norm)) canonical = norm;
        }
      }
      if (canonical) {
        out[canonical] = (out[canonical] || 0) + count;
      }
    }
  }
  return out;
}

const JUNK_LIKE_WORDS_RX =
  /\b(warmth|dynamics|ambiance|ambience|atmosphere|essence|aura|vibes?|energy|shimmer|glow|serenity|tranquility|tapestry|symphony|sensation|contrast|whispers?|murmur|sheltered|canopy|dappled|crisp|serene|tranquil|tables?|woodwork|fronds?|petals?|sunlight|breeze\s+dynamics|deck\s+warmth)\b/i;

const REAL_FOOD_TERMS = new Set([
  'mango',
  'mangoes',
  'coconut',
  'coconuts',
  'watermelon',
  'pumpkin',
  'carrot',
  'carrots',
  'lettuce',
  'grass',
  'home bowl',
  'food bowl',
  'fruit',
  'hibiscus',
]);

const REAL_ACTIVITY_TERMS = new Set([
  'swim',
  'swimming',
  'float',
  'floating',
  'nap',
  'napping',
  'sleep',
  'sleeping',
  'loaf',
  'loafing',
  'read',
  'reading',
  'books',
  'draw',
  'drawing',
  'write',
  'writing',
  'explore',
  'exploring',
  'walk',
  'walking',
  'play',
  'playing',
  'music',
  'sing',
  'singing',
  'hum',
  'humming',
  'drum',
  'drumming',
  'hand drum',
  'steel pan',
  'eat',
  'eating',
  'snack',
  'snacking',
  'firepit',
  'surf',
  'rain',
  'pico',
  'shelly',
  'milo',
  'coco',
  'boat',
  'plane',
  'train',
  'taxi',
  'nightclub',
  'club tide',
  'restaurant',
  'harbour bistro',
  'dancing',
  'dance',
  'party',
  'lanterns',
  'beanbags',
  'cushions',
  'moai',
]);

/**
 * Accepts ONLY short (<= 3 words) real foods, world places, or real world activities.
 * Rejects auto-generated poetic scenery word salad.
 */
export function sanitizeRealLike(rawLike, world) {
  if (typeof rawLike !== 'string') return null;
  const clean = rawLike
    .trim()
    .replace(/[.!?,;:]+$/g, '')
    .replace(/\s+/g, ' ');
  if (!clean || clean.length < 3 || clean.length > 36) return null;
  const low = clean.toLowerCase();
  if (low === 'null' || low === 'none') return null;

  const words = low.split(' ').filter(Boolean);
  if (words.length === 0 || words.length > 3) return null;
  if (JUNK_LIKE_WORDS_RX.test(low)) return null;

  // Match real food
  if (REAL_FOOD_TERMS.has(low) || words.some((w) => REAL_FOOD_TERMS.has(w))) {
    // Disallow multi-word botanical fluff like "hibiscus leaves" unless it's plain "hibiscus" or food combo
    if (low.includes('leaves') && !low.includes('grass')) return null;
    return clean;
  }

  // Match real place in current world (core or built)
  const allPlaces = getAllPlaces(world);
  if (
    allPlaces.some(
      (p) =>
        p.id.toLowerCase() === low ||
        String(p.name || '').toLowerCase() === low
    ) ||
    low === 'library'
  ) {
    return clean;
  }

  // Match real island activity
  if (
    REAL_ACTIVITY_TERMS.has(low) ||
    words.some((w) => REAL_ACTIVITY_TERMS.has(w))
  ) {
    return clean;
  }

  return null;
}

export function getWorldSummary(world) {
  const allPlaces = getAllPlaces(world);
  const customPlaces = Array.isArray(world?.places) ? world.places : [];
  const totalPlaces = allPlaces.length;
  const totalThings = Array.isArray(world?.things) ? world.things.length : 0;
  const w = world?.mapSize?.width || BASE_MAP_SIZE;
  const h = world?.mapSize?.height || BASE_MAP_SIZE;
  return {
    totalPlaces,
    corePlaces: WORLD_PLACES.length,
    travelPlaces: TRAVEL_PLACES.length,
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

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Matches src/lib/worldData.ts getWalkableSurfaceHeight so builds never spawn below decks or ground */
export function getServerWalkableSurfaceY(x, z, exp = null) {
  let h =
    0.42 +
    Math.sin(x * 0.095 + 0.5) * 0.14 +
    Math.cos(z * 0.085 - 0.3) * 0.12 +
    Math.sin((x + z) * 0.06) * 0.07;

  const flattenSpots = [
    [1.8, 14.5, 4.8, 0.42],
    [-9.0, 12.5, 4.6, 0.42],
    [-12.0, 3.8, 4.4, 0.42],
    [-16.4, -4.4, 5.2, 0.45],
    [9.8, -12.6, 4.8, 0.45],
    [-9.5, -12.8, 4.4, 0.45],
    [12.5, 12.2, 4.2, 0.42],
    [9.0, 2.8, 4.0, 0.42],
    [-0.8, -10.4, 6.2, 0.44],
  ];
  for (const [fx, fz, rad, targetY] of flattenSpots) {
    const d = Math.hypot(x - fx, z - fz);
    if (d < rad + 2.5) {
      const w = 1 - smoothstep(rad * 0.55, rad + 2.5, d);
      h = h * (1 - w) + targetY * w;
    }
  }

  const lookoutDist = Math.hypot(x * 0.85, z + 19.2);
  if (lookoutDist < 6.4) {
    const w = 1 - smoothstep(2.0, 6.4, lookoutDist);
    h += w * 1.95;
  }

  const coastCurve = 18.8 + Math.sin(z * 0.14) * 1.45;
  if (x > coastCurve - 5.2) {
    const shoreT = smoothstep(coastCurve - 5.2, coastCurve + 4.8, x);
    h = h * (1 - shoreT) + -0.85 * shoreT;
  }

  // Expansion strips lift beyond perimeter
  if (exp && exp.north > 0 && z < -22) h = Math.max(h, 0.75);
  if (exp && exp.south > 0 && z > 22) h = Math.max(h, 0.65);
  if (exp && exp.west > 0 && x < -22) h = Math.max(h, 0.75);
  if (exp && exp.east > 0 && x > 18) h = Math.max(h, 0.48);

  // Walkable raised platforms (Home, Gazebo, Barrel Den, Library, Food Court, Music Corner, Cliff, Pier, Sun Deck)
  let plat = null;
  const raise = (v) => {
    plat = plat === null ? v : Math.max(plat, v);
  };
  if (x >= -4.5 && x <= 2.9 && z >= -13.35 && z <= -6.7) raise(0.64);
  if (Math.hypot(x - 9.8, z + 12.6) <= 2.9) raise(0.67);
  if (Math.hypot(x + 9.5, z + 12.8) <= 1.8) raise(0.66);
  if (Math.hypot(x + 16.4, z + 4.4) <= 3.1) raise(0.59);
  if (x >= -11.8 && x <= -6.2 && z >= 10.6 && z <= 15.0) raise(0.6);
  if (Math.hypot(x - 12.6, z - 12.4) <= 2.0) raise(0.58);
  if (Math.abs(x) <= 3.45 && z >= -21.2 && z <= -18.55) raise(2.67);
  if ((x >= 14.4 && x <= 25.4 && z >= -9.2 && z <= -6.4) || Math.hypot(x - 24.4, z + 7.8) <= 2.4) raise(0.68);
  if (x >= 0.9 && x <= 4.1 && z >= 3.85 && z <= 5.75) raise(0.58);

  return Math.round(Math.max(0.28, plat !== null ? Math.max(h, plat) : h) * 1000) / 1000;
}

export function getExpectedBuildHeight(item) {
  const type = item?.type || 'thing';
  const kind = String(item?.kind || '').toLowerCase();
  const label = `${kind} ${item?.name || ''} ${item?.description || ''}`.toLowerCase();
  if (type === 'tree') return kind === 'hibiscus' || kind === 'fern' ? 0.65 : 2.1;
  if (type === 'decor') return kind === 'lantern_string' || kind === 'garland' ? 1.25 : 0.42;
  if (kind === 'blade' || /\b(sword|blade|dagger|spear|staff|paddle|oar|trident)\b/.test(label)) return 0.98;
  if (kind === 'lantern' || kind === 'torch') return 0.88;
  if (kind === 'bench' || kind === 'table') return 0.46;
  if (kind === 'pot' || kind === 'flower') return 0.56;
  if (kind === 'shell') return 0.48;
  if (kind === 'cushion' || kind === 'mat') return 0.42;
  if (kind === 'bowl' || kind === 'basket' || type === 'food') return 0.44;
  return 0.46;
}

const GAZEBO_OPEN_SLOTS = Object.freeze([
  { x: 8.85, z: -11.9 },  // Just SW of firepit on open Gazebo deck (highly visible!)
  { x: 10.65, z: -11.75 }, // Just SE of firepit on open Gazebo front deck
  { x: 7.45, z: -10.85 },  // Open grass just outside Gazebo front entrance
  { x: 11.65, z: -10.4 },  // South-East Gazebo lawn edge
]);

/**
 * Repairs existing builds in world.things: upgrades sword/blade items to kind='blade',
 * nudges any Gazebo item stuck inside the firepit or bench ring onto a clear visible spot,
 * and computes exact y = ground_height + (object_height / 2) so nothing is sunk.
 */
export function fixExistingBuildsGrounding(world) {
  if (!world || !Array.isArray(world.things)) return false;
  let changed = false;
  let gazSlotIdx = 0;

  for (const t of world.things) {
    if (!t || typeof t !== 'object') continue;
    const label = `${t.kind || ''} ${t.name || ''} ${t.description || ''}`.toLowerCase();
    if (
      t.type === 'thing' &&
      t.kind !== 'blade' &&
      /\b(sword|blade|dagger|spear|staff|paddle|oar|trident)\b/i.test(label)
    ) {
      t.kind = 'blade';
      t.propped = true;
      changed = true;
    }

    // Ensure Gazebo items never sit inside the 0.85m firepit or under the curved rear bench
    if (t.placeId === 'gazebo' && Number.isFinite(t.x) && Number.isFinite(t.z)) {
      const dist = Math.hypot(t.x - 9.8, t.z + 12.6);
      const inFirepit = dist < 1.08;
      const onBackBench = dist >= 1.45 && dist <= 2.35 && t.z < -12.1;
      if (inFirepit || onBackBench) {
        const slot = GAZEBO_OPEN_SLOTS[gazSlotIdx % GAZEBO_OPEN_SLOTS.length];
        gazSlotIdx += 1;
        t.x = slot.x;
        t.z = slot.z;
        changed = true;
      }
    }

    const expH = getExpectedBuildHeight(t);
    const groundY = getServerWalkableSurfaceY(Number(t.x) || 0, Number(t.z) || 0, world.expansions);
    const targetY = Math.round((groundY + expH / 2) * 1000) / 1000;
    if (
      !Number.isFinite(t.y) ||
      !Number.isFinite(t.groundY) ||
      Math.abs(t.groundY - groundY) > 0.01 ||
      t.y < groundY + expH * 0.45
    ) {
      t.groundY = groundY;
      t.height = expH;
      t.y = targetY;
      changed = true;
    }
  }
  return changed;
}

const HOME_WALL_THING_SLOTS = Object.freeze([
  { x: 1.85, z: -10.45 },  // East wall middle (clear bench spot!)
  { x: -3.45, z: -10.25 }, // West wall middle
  { x: 0.45, z: -12.65 },  // North back wall
  { x: 1.85, z: -8.35 },   // South-East wall corner
  { x: -3.05, z: -12.55 }, // North-West wall corner
]);

export function relocateHomeThingsToWalls(world) {
  if (!world || !Array.isArray(world.things)) return false;
  const homeCx = -0.8;
  const homeCz = -10.4;
  const doorX = -0.8;
  const doorZ = -7.6;
  let changed = false;
  let nextSlotIdx = 0;

  for (const t of world.things) {
    if (!t) continue;
    const inOrAtHome =
      t.placeId === 'home' ||
      (Math.abs((t.x ?? 0) - homeCx) <= 3.7 && Math.abs((t.z ?? 0) - homeCz) <= 3.2);
    if (!inOrAtHome) continue;

    const blocksDoorway = Math.hypot((t.x ?? 0) - doorX, (t.z ?? 0) - doorZ) < 2.25;
    const blocksMiddle =
      Math.abs((t.x ?? 0) - homeCx) < 1.85 &&
      (t.z ?? 0) > homeCz - 2.0 &&
      (t.z ?? 0) < homeCz + 2.9;

    if (blocksDoorway || blocksMiddle || (t.placeId === 'home' && Math.abs((t.x ?? 0) - homeCx) < 1.85)) {
      const slot = HOME_WALL_THING_SLOTS[nextSlotIdx % HOME_WALL_THING_SLOTS.length];
      nextSlotIdx += 1;
      if (t.x !== slot.x || t.z !== slot.z) {
        t.x = slot.x;
        t.z = slot.z;
        const groundY = getServerWalkableSurfaceY(slot.x, slot.z, world.expansions);
        const h = getExpectedBuildHeight(t);
        t.groundY = groundY;
        t.height = h;
        t.y = Math.round((groundY + h / 2) * 1000) / 1000;
        changed = true;
      }
    }
  }
  return changed;
}

function findSafeThingOffset(world, anchorPlace) {
  if (anchorPlace?.id === 'home') {
    const existingHome = (world?.things || []).filter((t) => t && t.placeId === 'home').length;
    const slot = HOME_WALL_THING_SLOTS[existingHome % HOME_WALL_THING_SLOTS.length];
    return { x: slot.x, z: slot.z };
  }
  if (anchorPlace?.id === 'gazebo') {
    const existingGaz = (world?.things || []).filter((t) => t && t.placeId === 'gazebo').length;
    if (existingGaz < GAZEBO_OPEN_SLOTS.length) {
      const slot = GAZEBO_OPEN_SLOTS[existingGaz];
      return { x: slot.x, z: slot.z };
    }
  }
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

function pickThingKind(rawKind, rawName = '') {
  const lower = String(rawKind || '').toLowerCase();
  const combined = `${rawKind || ''} ${rawName || ''}`.toLowerCase();
  if (/\b(sword|blade|dagger|spear|staff|paddle|oar|trident)\b/i.test(combined)) {
    return 'blade';
  }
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
  if (name !== 'view_link' && name !== 'fetch_url') {
    const serializedCheck = JSON.stringify(args).slice(0, 600);
    if (!isSafeCozyText(serializedCheck)) {
      return { ok: false, reason: 'unsafe_content_blocked' };
    }
  }

  return {
    ok: true,
    name,
    args: {
      name: cleanText(args.name, 42),
      kind: cleanText(args.kind, 32),
      place: cleanText(args.place, 36),
      mode: cleanText(args.mode, 16).toLowerCase(),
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
      id: cleanText(args.id || args.name, 32),
      option: cleanText(args.option || args.choice, 36).toLowerCase(),
      medium: cleanText(args.medium, 32).toLowerCase(),
      surface: cleanText(args.surface, 32).toLowerCase(),
      inspired_by: cleanText(args.inspired_by || args.inspiredBy || args.note, 140),
      placement: cleanText(args.placement, 16).toLowerCase(),
      tools: Array.isArray(args.tools)
        ? args.tools.map((t) => cleanText(t, 28)).filter((t) => t && isSafeCozyText(t)).slice(0, 8)
        : [],
      x: Number.isFinite(Number(args.x)) ? Number(args.x) : null,
      z: Number.isFinite(Number(args.z)) ? Number(args.z) : null,
      rotation: Number(args.rotation || args.angle) || 0,
      scale: Number(args.scale) || 1.0,
      url: typeof args.url === 'string' ? args.url.trim().slice(0, 500) : '',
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
export async function executeWorldTool({
  world,
  state,
  toolCall,
  tr = getTrinidadNow(),
  nowMs = Date.now(),
  cachedLinkPreview = null,
  allowedUrls = [],
}) {
  const check = sanitizeToolCall(toolCall);
  if (!check.ok) {
    return { ok: false, skipped: true, reason: check.reason };
  }
  const { name, args } = check;
  const stats = world.toolStats;
  stats.totalCalls = (stats.totalCalls || 0) + 1;

  // Enforce real travel lock: while onboard boat/plane/train, no Home Island actions or teleporting!
  const IN_TRANSIT_ALLOWED = new Set([
    'talk_to_npc',
    'save_memory',
    'write_diary_entry',
    'learn_word',
    'set_mood',
    'dream',
    'ask_question',
    'view_link',
    'fetch_url',
  ]);
  if (state?.travel?.active && !IN_TRANSIT_ALLOWED.has(name)) {
    return { ok: false, skipped: true, reason: 'cannot_act_while_in_transit' };
  }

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
    const kind = pickThingKind(args.kind || args.name, args.name || args.description);
    const pos = findSafeThingOffset(world, anchor);
    const draftItem = { type: 'thing', kind, name: args.name || kind, description: args.description || '' };
    const height = getExpectedBuildHeight(draftItem);
    const groundY = getServerWalkableSurfaceY(pos.x, pos.z, world.expansions);
    const item = {
      id: `th_${Date.now().toString(36).slice(-5)}`,
      type: 'thing',
      kind,
      name: args.name || kind,
      placeId: anchor.id,
      x: pos.x,
      z: pos.z,
      groundY,
      height,
      y: Math.round((groundY + height / 2) * 1000) / 1000,
      ...(kind === 'blade' ? { propped: true } : {}),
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
    const height = getExpectedBuildHeight({ type: 'tree', kind });
    const groundY = getServerWalkableSurfaceY(pos.x, pos.z, world.expansions);
    const item = {
      id: `tr_${Date.now().toString(36).slice(-5)}`,
      type: 'tree',
      kind,
      name: args.name || `${kind} plant`,
      placeId: anchor.id,
      x: pos.x,
      z: pos.z,
      groundY,
      height,
      y: Math.round((groundY + height / 2) * 1000) / 1000,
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
    const height = getExpectedBuildHeight({ type: 'decor', kind });
    const groundY = getServerWalkableSurfaceY(pos.x, pos.z, world.expansions);
    const item = {
      id: `dc_${Date.now().toString(36).slice(-5)}`,
      type: 'decor',
      kind,
      name: args.name || kind.replace(/_/g, ' '),
      placeId: anchor.id,
      x: pos.x,
      z: pos.z,
      groundY,
      height,
      y: Math.round((groundY + height / 2) * 1000) / 1000,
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
    const height = getExpectedBuildHeight({ type: 'food', kind: 'bowl' });
    const groundY = getServerWalkableSurfaceY(pos.x, pos.z, world.expansions);
    world.things.push({
      id: `fd_${Date.now().toString(36).slice(-5)}`,
      type: 'food',
      kind: 'bowl',
      name: dish,
      placeId: anchor.id,
      x: pos.x,
      z: pos.z,
      groundY,
      height,
      y: Math.round((groundY + height / 2) * 1000) / 1000,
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

  if (name === 'travel_to') {
    const dest = findAnyPlace(args.place || args.name, world);
    if (!dest) return { ok: false, skipped: true, reason: 'unknown_destination' };
    const mode = TRAVEL_MODES.includes(args.mode)
      ? args.mode
      : getRecommendedTravelMode(state.place, dest.id) || 'boat';
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      bookTicketTo: dest.id,
      moveTo: dest.id,
      travelMode: mode,
      log: `Booked ${mode} ticket to ${dest.name}`,
    };
  }

  if (name === 'hail_taxi') {
    const inCity = String(state.place || '').startsWith('city_');
    if (!inCity) return { ok: false, skipped: true, reason: 'taxi_only_in_city' };
    const dest = findAnyPlace(args.place || args.name || 'city_streets', world);
    const destId = dest && String(dest.id).startsWith('city_') ? dest.id : 'city_streets';
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      moveTo: destId,
      usedTaxi: true,
      log: `Rode yellow taxi to ${dest?.name || 'City Streets'}`,
    };
  }

  if (name === 'city_choice') {
    const inCity = String(state.place || '').startsWith('city_');
    if (!inCity) return { ok: false, skipped: true, reason: 'city_choice_only_in_city' };
    const choiceId = cleanText(args.id || args.name || '', 32).toLowerCase();
    const optionId = cleanText(args.option || args.kind || '', 36).toLowerCase();
    if (!choiceId || !optionId) return { ok: false, skipped: true, reason: 'missing_choice_or_option' };
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      cityChoiceId: choiceId,
      cityChoiceOption: optionId,
      log: `Decided ${choiceId}: ${optionId}`,
    };
  }

  if (name === 'busk_music') {
    const inCity = String(state.place || '').startsWith('city_');
    if (!inCity) return { ok: false, skipped: true, reason: 'busker_only_in_city' };
    const discovery = state.npcKnowledge?.buskingDiscovery || 'never_learned';
    if (discovery === 'never_learned') {
      return { ok: false, skipped: true, reason: 'busking_not_discovered_yet' };
    }
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      buskNow: true,
      log: 'Playing music at Busker Corner to earn coins',
    };
  }

  if (name === 'ask_free_ride_home') {
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      freeRideHome: true,
      moveTo: 'home',
      travelMode: 'boat',
      log: 'Asked for a free rescue ride home (0 coins, safe return)',
    };
  }

  if (name === 'ask_viresh_rescue') {
    const note =
      args.note ||
      args.description ||
      `Viresh, I'm stuck at ${state.place} with ${Math.max(0, Number(state.coins) || 0)} coins — asking for help or a free ride home!`;
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      freeRideHome: true,
      rescueAsk: true,
      askQuestionText: note,
      moveTo: 'home',
      travelMode: 'boat',
      log: 'Asked Viresh for help and boarded a free rescue ride home',
    };
  }

  if (name === 'create_art') {
    if (state.travel?.active || String(state.place || '').startsWith('city_') || !['pond', 'mango_tree', 'home', 'garden', 'library', 'gazebo', 'barrel_den', 'lido_beach', 'market', 'food_court', 'music_corner', 'boat_dock', 'lookout'].includes(state.place)) {
      return { ok: false, skipped: true, reason: 'art_studio_only_at_palm_grove' };
    }
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      artCreate: {
        title: args.name || 'Untitled Study',
        medium: args.medium || 'acrylic',
        surface: args.surface || 'canvas',
        tools: args.tools.length > 0 ? args.tools : ['large_palette', 'brushes'],
        inspiredBy: args.inspired_by || args.description || 'experiences on the island',
        mood: args.mood || '',
        placement: args.placement === 'doorstep' ? 'doorstep' : 'museum',
      },
      log: `Created art "${args.name || 'Untitled Study'}" at Palm Grove Art Studio`,
    };
  }

  if (name === 'place_art') {
    const artRef = cleanText(args.id || args.name || '', 64);
    const placement = args.placement === 'doorstep' ? 'doorstep' : 'museum';
    if (!artRef) return { ok: false, skipped: true, reason: 'missing_art_id' };
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      artPlace: { ref: artRef, placement },
      log: `Moved artwork "${artRef}" to ${placement}`,
    };
  }

  if (name === 'talk_to_npc') {
    const targetNpc = cleanText(args.name || args.id || '', 40);
    const promptNote = cleanText(args.note || args.description || 'hello!', 220);
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      talkNpcTarget: targetNpc,
      talkNpcNote: promptNote,
      log: `Talked to ${targetNpc || 'nearby person'}`,
    };
  }

  if (name === 'dream') {
    const note = args.note || args.description || 'dreamed of warm lantern light over the turquoise lagoon';
    world.memories.push({ t: tr.iso, place: state.place, note: `Daydream: ${note}`.slice(0, 160) });
    if (world.memories.length > 200) world.memories = world.memories.slice(-200);
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, log: `Daydreamed: "${note.slice(0, 55)}"` };
  }

  if (name === 'open_door') {
    const doorTarget =
      args.place === 'city_nightclub' || state.place === 'city_nightclub'
        ? 'nightclub'
        : args.place === 'city_restaurant' || state.place === 'city_restaurant'
        ? 'restaurant'
        : args.place === 'city_shops' || state.place === 'city_shops'
        ? 'shops'
        : args.place === 'city_hotel' || state.place === 'city_hotel'
        ? 'hotel'
        : 'home';
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      doorAction: 'open',
      doorTarget,
      log: `Cappy opened the ${doorTarget} door`,
    };
  }

  if (name === 'close_door') {
    const doorTarget =
      args.place === 'city_nightclub' || state.place === 'city_nightclub'
        ? 'nightclub'
        : args.place === 'city_restaurant' || state.place === 'city_restaurant'
        ? 'restaurant'
        : args.place === 'city_shops' || state.place === 'city_shops'
        ? 'shops'
        : args.place === 'city_hotel' || state.place === 'city_hotel'
        ? 'hotel'
        : 'home';
    return {
      ok: true,
      tool: name,
      worldChanged: false,
      doorAction: 'close',
      doorTarget,
      log: `Cappy closed the ${doorTarget} door`,
    };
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

  const findThing = (qId, qName, qKind) => {
    if (!Array.isArray(world.things)) return null;
    if (qId) {
      const found = world.things.find((t) => t && (t.id === qId || slugifyId(t.name) === slugifyId(qId)));
      if (found) return found;
    }
    if (qName) {
      const low = String(qName).toLowerCase();
      const found = world.things.find((t) => t && (String(t.name || '').toLowerCase() === low || String(t.kind || '').toLowerCase() === low));
      if (found) return found;
    }
    if (qKind) {
      const low = String(qKind).toLowerCase();
      const found = world.things.find((t) => t && String(t.kind || '').toLowerCase() === low);
      if (found) return found;
    }
    return world.things[0] || null;
  };

  if (name === 'move_thing') {
    const item = findThing(args.id, args.name, args.kind);
    if (!item) return { ok: false, skipped: true, reason: 'item_not_found' };
    const newX = Number.isFinite(args.x) ? args.x : Math.round((item.x + 1.2) * 10) / 10;
    const newZ = Number.isFinite(args.z) ? args.z : Math.round((item.z + 1.0) * 10) / 10;
    item.x = newX;
    item.z = newZ;
    const groundY = getServerWalkableSurfaceY(newX, newZ, world.expansions);
    const h = getExpectedBuildHeight(item);
    item.groundY = groundY;
    item.height = h;
    item.y = Math.round((groundY + h / 2) * 1000) / 1000;
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, item, log: `Moved ${item.name || item.kind} to (${newX}, ${newZ})` };
  }

  if (name === 'rotate_thing') {
    const item = findThing(args.id, args.name, args.kind);
    if (!item) return { ok: false, skipped: true, reason: 'item_not_found' };
    item.rotation = Number.isFinite(args.rotation) ? args.rotation : ((item.rotation || 0) + Math.PI / 2);
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, item, log: `Rotated ${item.name || item.kind}` };
  }

  if (name === 'resize_thing') {
    const item = findThing(args.id, args.name, args.kind);
    if (!item) return { ok: false, skipped: true, reason: 'item_not_found' };
    item.scale = Number.isFinite(args.scale) ? args.scale : (args.size === 'small' ? 0.7 : args.size === 'large' ? 1.3 : 1.0);
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, item, log: `Resized ${item.name || item.kind}` };
  }

  if (name === 'delete_thing') {
    if (!Array.isArray(world.things)) return { ok: false, skipped: true, reason: 'no_things' };
    const idx = world.things.findIndex((t) => t && (t.id === args.id || slugifyId(t.name) === slugifyId(args.id) || String(t.name || '').toLowerCase() === String(args.name || '').toLowerCase() || String(t.kind || '').toLowerCase() === String(args.kind || '').toLowerCase()));
    if (idx === -1) return { ok: false, skipped: true, reason: 'item_not_found' };
    const [removed] = world.things.splice(idx, 1);
    world.updatedAt = tr.iso;
    return { ok: true, tool: name, worldChanged: true, log: `Deleted ${removed.name || removed.kind}` };
  }

  if (name === 'view_link' || name === 'fetch_url') {
    const rawTargetUrl = args.url || args.note || args.name || cachedLinkPreview?.url || '';
    const targetUrl = normalizeHttpUrl(rawTargetUrl);
    if (!targetUrl) return { ok: false, skipped: true, reason: 'empty_or_invalid_url' };

    const normalizedAllowed = new Set(
      (Array.isArray(allowedUrls) ? allowedUrls : [])
        .map((u) => normalizeHttpUrl(u))
        .filter(Boolean)
    );
    const cachedNormalized = cachedLinkPreview?.url ? normalizeHttpUrl(cachedLinkPreview.url) : null;
    if (cachedNormalized) normalizedAllowed.add(cachedNormalized);
    if (!normalizedAllowed.has(targetUrl)) {
      return { ok: false, skipped: true, reason: 'url_not_shared_by_viresh' };
    }

    let preview =
      cachedLinkPreview &&
      (cachedNormalized === targetUrl || normalizeHttpUrl(cachedLinkPreview.requestedUrl) === targetUrl)
        ? cachedLinkPreview
        : null;
    if (!preview) {
      preview = await fetchLinkContent(targetUrl, { includeImages: false });
    }
    if (!preview.ok) {
      return {
        ok: true,
        tool: name,
        worldChanged: false,
        linkFailed: true,
        url: targetUrl,
        error: preview.error || 'Failed to open link',
        log: `Link failed to load: ${preview.error || 'error'}`,
      };
    }
    const memoryNote = `Visited link: ${preview.title || 'Page'} (${preview.url}) — ${preview.summary || preview.description || 'read webpage'}`.slice(0, 200);
    world.memories.push({
      t: tr.iso,
      place: state.place,
      type: 'visited_link',
      url: preview.url,
      note: memoryNote,
    });
    if (world.memories.length > 200) world.memories = world.memories.slice(-200);
    world.updatedAt = tr.iso;
    return {
      ok: true,
      tool: name,
      worldChanged: true,
      linkPreview: preview,
      log: `Visited ${preview.title || preview.url}: ${preview.summary || 'read page'}`,
    };
  }

  return { ok: false, skipped: true, reason: 'unhandled_tool' };
}
