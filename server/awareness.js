// ============================================================================
// CAPPYLORD — server/awareness.js
// Pure factual environmental awareness (NO hardcoded emotions or proximity
// bonuses!). Provides:
//   - Spatial awareness (x, z, heading, speed, nearest objects, sight cone)
//   - Ground type + speed factor
//   - Nearby sounds + factual body state
//   - Pico the Keskidee bird friend NPC (rule-based, zero LLM, never alters
//     Cappy's needs — Cappy chooses freely how to react)
// ============================================================================

import { WORLD_PLACES, getWorldPlace } from './needs.js';
import { getNearbyFoodForPrompt } from './worldFood.js';

export const FRIEND_INFO = Object.freeze({
  name: 'Pico',
  species: 'yellow keskidee bird',
  homePlace: 'mango_tree',
});

// Known static landmark objects for spatial awareness & sight-cone queries
const LANDMARK_OBJECTS = Object.freeze([
  { label: 'pond water', kind: 'water', x: 0, z: 0 },
  { label: 'north pond exit ramp', kind: 'ramp', x: 0, z: -4.2 },
  { label: 'south pond exit ramp', kind: 'ramp', x: 0, z: 4.2 },
  { label: 'east pond exit ramp', kind: 'ramp', x: 4.8, z: 0 },
  { label: 'west pond exit ramp', kind: 'ramp', x: -4.8, z: 0 },
  { label: 'teak sun deck', kind: 'deck', x: 2.5, z: 4.8 },
  { label: 'sleeping mat', kind: 'bed', x: -5.6, z: 2.6 },
  { label: 'fruit bowl', kind: 'food', x: -3.1, z: 4.6 },
  { label: 'home front door', kind: 'door', x: -0.8, z: -7.6 },
  { label: 'home window', kind: 'window', x: -0.8, z: -7.6 },
  { label: 'gazebo firepit', kind: 'fire', x: 9.8, z: -12.6 },
  { label: 'stained glass gazebo', kind: 'place', x: 9.8, z: -12.6 },
  { label: 'barrel den', kind: 'place', x: -9.5, z: -12.8 },
  { label: 'library bookshelves', kind: 'place', x: -16.4, z: -4.4 },
  { label: 'grand mango tree', kind: 'tree', x: -12.6, z: 3.6 },
  { label: 'market fruit stalls', kind: 'place', x: 1.8, z: 14.5 },
  { label: 'moai statues', kind: 'rock', x: 0, z: -20.1 },
  { label: 'pier boardwalk', kind: 'pier', x: 19.4, z: -7.8 },
  { label: 'beach umbrella', kind: 'place', x: 17.4, z: 5.8 },
  { label: 'hibiscus beds', kind: 'garden', x: 9.0, z: 4.2 },
  { label: 'hand drum and steel pan', kind: 'music', x: 12.6, z: 12.4 },
  { label: 'dining pavilion', kind: 'place', x: -9.0, z: 12.8 },
  { label: 'pond shoreline rock', kind: 'rock', x: -4.7, z: -1.8 },
  { label: 'pond shoreline rock', kind: 'rock', x: 4.6, z: -2.2 },
]);

export function yawToHeading(yawRad) {
  const deg = (((yawRad * 180) / Math.PI) % 360 + 360) % 360;
  // In Three.js world here: +Z is South (forward at yaw=0), +X is East, -Z is North, -X is West
  if (deg >= 337.5 || deg < 22.5) return 'S';
  if (deg < 67.5) return 'SE';
  if (deg < 112.5) return 'E';
  if (deg < 157.5) return 'NE';
  if (deg < 202.5) return 'N';
  if (deg < 247.5) return 'NW';
  if (deg < 292.5) return 'W';
  return 'SW';
}

function relativeDirection(fromX, fromZ, yawRad, toX, toZ) {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.4) return 'right here';
  const targetAng = Math.atan2(dx, dz);
  let diff = targetAng - yawRad;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const abs = Math.abs(diff);
  if (abs < Math.PI / 4) return 'ahead';
  if (abs > (Math.PI * 3) / 4) return 'behind';
  return diff > 0 ? 'left' : 'right';
}

export function getGroundTypeAt(x, z, placeId = 'pond') {
  // Inside Spacious Home (x: -4.2..2.6, z: -13.1..-7.7)
  if (x >= -4.2 && x <= 2.6 && z >= -13.1 && z <= -7.7) return 'inside_home';
  // Inside Barrel Den
  if (Math.hypot(x + 9.5, z + 12.8) <= 2.1) return 'inside_barrel';
  // Inside Outdoor Library
  if (Math.hypot(x + 16.4, z + 4.4) <= 3.1) return 'inside_library';
  // Wooden Pier boardwalk & pavilion
  if ((x >= 14.4 && x <= 25.4 && z >= -9.2 && z <= -6.4) || Math.hypot(x - 24.4, z + 7.8) <= 2.4) {
    return 'pier';
  }
  // Pond water basin or east turquoise lagoon
  const pondD = Math.hypot(x / 5.1, z / 4.2);
  const coastCurve = 18.8 + Math.sin(z * 0.14) * 1.45;
  if (pondD < 0.92 || x > coastCurve + 0.4) return 'water';
  // Wood decks (Pond deck, Gazebo, Food court, Music corner)
  if (x >= 0.9 && x <= 4.1 && z >= 3.85 && z <= 5.75) return 'wood_deck';
  if (Math.hypot(x - 9.8, z + 12.6) <= 2.8) return 'wood_deck';
  if (Math.hypot(x + 9.0, z - 12.8) <= 2.6) return 'wood_deck';
  if (Math.hypot(x - 12.6, z - 12.4) <= 2.2) return 'wood_deck';
  // Stone lookout / cliff platform
  if (placeId === 'lookout' || (Math.abs(x) <= 3.6 && z >= -21.2 && z <= -18.2)) return 'stone';
  // Coral sand beach
  if (x > 13.8 || placeId === 'lido_beach') return 'sand';
  return 'grass';
}

export function getNearbySounds(place, weather = 'sunny', isNight = false) {
  const sounds = [];
  if (place === 'lido_beach' || place === 'boat_dock') sounds.push('gentle turquoise waves lapping');
  if (place === 'gazebo') sounds.push('warm firepit crackling softly');
  if (place === 'mango_tree') sounds.push('birds chirping and palm fronds rustling');
  if (place === 'library') sounds.push('quiet pages and soft wind over glass roof');
  if (place === 'pond') sounds.push('soft water ripples by the deck');
  if (place === 'music_corner') sounds.push('faint wooden resonance from drum and steel pan');
  if (place === 'garden') sounds.push('soft buzzing around hibiscus flowers');
  if (place === 'home') sounds.push('sheltered quiet wood creaks inside Home');
  if (place === 'barrel_den') sounds.push('hushed cozy stillness inside the barrel');
  if (place === 'lookout') sounds.push('steady ocean breeze across the cliff');
  if (weather === 'rain') sounds.push('tropical rain tapping on thatch and leaves');
  if (isNight) sounds.push('soft night crickets outside');
  if (sounds.length === 0) sounds.push('warm island breeze');
  return sounds;
}

export function createInitialFriend(place = 'mango_tree') {
  const p = getWorldPlace(place) || getWorldPlace('pond');
  return {
    name: FRIEND_INFO.name,
    species: FRIEND_INFO.species,
    place: p.id,
    x: p.x + 1.2,
    z: p.z + 0.8,
    doing: 'perching in palm shade',
    mood: 'bright',
    ticksInState: 0,
  };
}

/**
 * Natural rule-based NPC step for Pico the Keskidee bird.
 * NEVER modifies Cappy's needs — purely moves Pico in the environment so
 * Cappy can freely decide whether to approach, speak, or ignore Pico.
 */
export function stepFriendNpc(friend, cappyPlace, allPlaces = WORLD_PLACES, env = null) {
  const cur = friend && typeof friend === 'object' ? { ...friend } : createInitialFriend();
  cur.ticksInState = (cur.ticksInState || 0) + 1;

  const isNight = Boolean(env?.isNight);
  const isRain = env?.weather === 'rain';
  const rand = Math.random();

  let targetPlace = cur.place;
  let doing = cur.doing;
  let mood = cur.mood || 'bright';

  if (isNight) {
    if (cappyPlace === 'home' && rand < 0.6) {
      targetPlace = 'home';
      doing = 'perched quietly near the window beam';
      mood = 'sleepy';
    } else {
      targetPlace = rand < 0.5 ? 'mango_tree' : 'home';
      doing = 'fluffed up resting for the night';
      mood = 'sleepy';
    }
  } else if (isRain) {
    const shelters = ['home', 'gazebo', 'library', 'barrel_den'];
    targetPlace = shelters.includes(cur.place) && rand < 0.7
      ? cur.place
      : shelters[Math.floor(rand * shelters.length)];
    doing = 'tucking feathers dry under the eaves';
    mood = 'calm';
  } else if (cur.ticksInState >= 3) {
    cur.ticksInState = 0;
    if (rand < 0.42) {
      // Sometimes naturally drifts toward where Cappy is
      targetPlace = cappyPlace;
      doing =
        cappyPlace === 'pond'
          ? 'hopping along the pond bank watching ripples'
          : cappyPlace === 'boat_dock'
          ? 'perching on the pier railing watching waves'
          : cappyPlace === 'home'
          ? 'fluttering outside Home porch'
          : 'perching nearby tilting head quietly';
      mood = 'curious';
    } else if (rand < 0.72) {
      // Does its own independent bird wandering
      const spots = allPlaces.map((p) => p.id);
      targetPlace = spots[Math.floor(Math.random() * spots.length)] || 'mango_tree';
      doing =
        targetPlace === 'garden'
          ? 'hopping beside hibiscus blooms'
          : targetPlace === 'mango_tree'
          ? 'picking tiny insects in the mango canopy'
          : targetPlace === 'lido_beach'
          ? 'skimming low above the coral sand'
          : 'fluttering and singing soft notes';
      mood = 'bright';
    } else {
      doing = 'preening yellow feathers quietly';
      mood = 'calm';
    }
  }

  const dest =
    allPlaces.find((p) => p.id === targetPlace) ||
    getWorldPlace(targetPlace) ||
    getWorldPlace('pond');
  cur.place = dest.id;
  cur.x = Math.round((dest.x + (Math.random() - 0.5) * 2.2) * 10) / 10;
  cur.z = Math.round((dest.z + (Math.random() - 0.5) * 2.2) * 10) / 10;
  cur.doing = doing;
  cur.mood = mood;
  return cur;
}

export function buildSpatialAwareness({
  state,
  world,
  env,
  friend,
  telemetry = null,
  allPlaces = WORLD_PLACES,
}) {
  const curPlaceObj =
    allPlaces.find((p) => p.id === state.place) ||
    getWorldPlace(state.place) ||
    getWorldPlace('pond');

  const x = Number.isFinite(telemetry?.x) ? Math.round(telemetry.x * 10) / 10 : curPlaceObj.x;
  const z = Number.isFinite(telemetry?.z) ? Math.round(telemetry.z * 10) / 10 : curPlaceObj.z;
  const yaw = Number.isFinite(telemetry?.yaw) ? telemetry.yaw : 0;
  const speed = Number.isFinite(telemetry?.speed) ? Math.round(telemetry.speed * 100) / 100 : 0;
  const groundType =
    typeof telemetry?.groundType === 'string' && telemetry.groundType
      ? telemetry.groundType
      : getGroundTypeAt(x, z, state.place);
  const heading = yawToHeading(yaw);

  // Nearest objects within 5m + sight cone (ahead / left / right)
  const nearItems = [];
  const sightAhead = [];

  for (const obj of LANDMARK_OBJECTS) {
    const d = Math.hypot(obj.x - x, obj.z - z);
    const dir = relativeDirection(x, z, yaw, obj.x, obj.z);
    if (d <= 5.5) {
      nearItems.push({ label: obj.label, dist: Math.round(d * 10) / 10, dir });
    }
    if (d > 1.0 && d <= 18 && dir === 'ahead') {
      sightAhead.push(`${obj.label} ${Math.round(d)}m ahead`);
    }
  }
  for (const p of allPlaces) {
    if (p.id === state.place) continue;
    const d = Math.hypot((p.x ?? 0) - x, (p.z ?? 0) - z);
    const dir = relativeDirection(x, z, yaw, p.x ?? 0, p.z ?? 0);
    if (d <= 16 && (dir === 'ahead' || dir === 'left' || dir === 'right')) {
      sightAhead.push(`${p.name} ${Math.round(d)}m ${dir}`);
    }
  }

  nearItems.sort((a, b) => a.dist - b.dist);
  const nearestObjects = nearItems
    .slice(0, 5)
    .map((o) => `${o.label} ${o.dist.toFixed(1)}m ${o.dir}`);

  const friendDist = friend
    ? Math.round(Math.hypot((friend.x ?? 0) - x, (friend.z ?? 0) - z) * 10) / 10
    : null;
  const friendDir = friend ? relativeDirection(x, z, yaw, friend.x ?? 0, friend.z ?? 0) : null;

  const homeDist = Math.hypot(-0.8 - x, -7.6 - z);
  const homeDoorOpen = Boolean(state?.homeDoorOpen);
  const homeDoor = homeDoorOpen ? 'open' : 'closed';

  const bodyState = [];
  if (groundType === 'water') bodyState.push('in water up to belly', 'feet are wet');
  else if (env?.weather === 'rain') bodyState.push('fur feels damp from rain');
  else if (groundType === 'sand') bodyState.push('sand feels soft underfoot');
  else if (groundType === 'wood_deck' || groundType === 'pier') bodyState.push('warm wood planks underfoot');
  else if (groundType === 'inside_home') bodyState.push('sheltered indoors inside Home');
  const n = state.needs || {};
  bodyState.push(
    `hunger=${(n.hunger ?? 0).toFixed(2)}`,
    `energy=${(n.energy ?? 0).toFixed(2)}`,
    `joy=${(n.joy ?? 0).toFixed(2)}`,
    `chill=${(n.chill ?? 0).toFixed(2)}`,
    `loneliness=${(n.loneliness ?? 0).toFixed(2)}`
  );

  const viewerNearby = telemetry?.viewer?.active
    ? {
        active: true,
        distance: Math.round((Number(telemetry.viewer.distance) || 0) * 10) / 10,
        direction: relativeDirection(
          x,
          z,
          yaw,
          Number(telemetry.viewer.x) || 0,
          Number(telemetry.viewer.z) || 0
        ),
      }
    : { active: false };

  const nearbyFood = getNearbyFoodForPrompt(world?.foods, x, z, state.place);

  return {
    x,
    z,
    place: state.place,
    heading,
    speed,
    ground_type: groundType,
    nearest_objects: nearestObjects,
    sight_ahead: sightAhead.slice(0, 6),
    nearby_sounds: getNearbySounds(state.place, env?.weather, env?.isNight),
    body_state: bodyState,
    home_door: homeDoor,
    door: {
      home_door: homeDoor,
      at_home_door: homeDist <= 2.8,
      inside_home: groundType === 'inside_home',
      note: homeDoorOpen
        ? 'Home front door is open'
        : 'Home front door is closed — you can choose open_door when you want',
    },
    nearby_food: nearbyFood,
    carrying_food: state.carryingFood || null,
    trinidad_time: env?.displayTime || '',
    day_phase: env?.dayPhase || 'day',
    light_level: env?.lightLevel ?? 0.85,
    weather: env?.weather || 'sunny',
    temp_c: env?.tempC ?? 27,
    season: env?.season || 'dry_season',
    mango_season: Boolean(env?.mangoSeason),
    viewer_nearby: viewerNearby,
    friend: friend
      ? {
          name: friend.name,
          species: friend.species,
          place: friend.place,
          distance: friendDist,
          direction: friendDir,
          doing: friend.doing,
        }
      : null,
  };
}
