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

import { WORLD_PLACES, ALL_BUILTIN_PLACES, getWorldPlace, getTravelPlaceRegion, isTravelPlace } from './needs.js';
import { getNearbyFoodForPrompt } from './worldFood.js';
import { getNpcSummaryForPrompt } from './npcEngine.js';
import { ECONOMY, getNaturalCitySituations } from './cityChoices.js';

export const FRIEND_INFO = Object.freeze({
  name: 'Pico',
  species: 'yellow keskidee bird',
  homePlace: 'mango_tree',
});

export const FRIEND_PROFILES = Object.freeze([
  {
    id: 'pico',
    name: 'Pico',
    species: 'yellow keskidee bird',
    homePlace: 'mango_tree',
    offsetAngle: 0.9,
    offsetDist: 1.35,
  },
  {
    id: 'shelly',
    name: 'Shelly',
    species: 'green island turtle',
    homePlace: 'pond',
    offsetAngle: -1.15,
    offsetDist: 1.65,
  },
  {
    id: 'milo',
    name: 'Milo',
    species: 'playful river otter',
    homePlace: 'lido_beach',
    offsetAngle: 2.35,
    offsetDist: 1.75,
  },
  {
    id: 'coco',
    name: 'Coco',
    species: 'curious island bunny',
    homePlace: 'garden',
    offsetAngle: -2.35,
    offsetDist: 1.55,
  },
]);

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

export function getGroundTypeAt(x, z, placeId = 'pond', travel = null) {
  if (travel?.active) {
    if (travel.mode === 'plane') return 'plane_cabin';
    if (travel.mode === 'train') return 'train_car';
    return 'boat_deck';
  }
  const region = getTravelPlaceRegion(placeId);
  if (region === 'city') {
    if (placeId === 'city_nightclub' || (x < -7 && z > 5.5)) return 'dance_floor';
    if (placeId === 'city_restaurant' || (x > 7 && z > 5.5)) return 'bistro_floor';
    if (placeId === 'city_cafe' || (x > 7.5 && z < 0)) return 'cafe_terrace';
    if (placeId === 'city_hotel' || (x > 1.8 && x < 7.0 && z < -6.8)) return 'hotel_lobby';
    if (placeId === 'city_souvenir_shop' || (x > -4.2 && x < 1.2 && z < -6.8)) return 'shop_floor';
    return 'pavement';
  }
  if (region === 'beach_country') {
    return x > 14 ? 'water' : 'sand';
  }
  if (region === 'mountain_country') {
    return 'stone';
  }
  if (region === 'snow_country') {
    return Math.hypot(x - 6.5, z - 4.5) < 4.4 ? 'ice' : 'snow';
  }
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

export function getNearbySounds(place, weather = 'sunny', isNight = false, travel = null) {
  if (travel?.active) {
    const ph = travel.phase || 'en_route';
    if (travel.mode === 'plane') {
      return [
        ph === 'landing'
          ? 'landing gear descending softly and steady wind rush outside the cabin window'
          : ph === 'boarding'
          ? 'engines spooling smoothly along the coastal runway for takeoff'
          : 'calm steady prop-jet hum high above puffy clouds',
        'Pilot Maya calling smooth updates from the cockpit',
      ];
    }
    if (travel.mode === 'train') {
      return [
        ph === 'landing'
          ? 'soft rail brakes whistling into the harbour platform'
          : 'rhythmic clackety-clack along the ocean causeway tracks',
        'Conductor Mateo calling stops down the carriage',
      ];
    }
    return [
      ph === 'landing'
        ? 'gentle harbour bell as the boat glides toward the pier'
        : 'steady wooden hull slicing turquoise waves with salt sea breeze',
      'Capt. Cruz calling out at the helm',
    ];
  }
  const sounds = [];
  if (place === 'city_streets') sounds.push('soft tram bell chimes, yellow taxis humming past crosswalks, fountain water splash');
  if (place === 'city_shops') sounds.push('gentle market awnings flapping, cheerful distant voices, warm boutique door chimes');
  if (place === 'city_cafe') sounds.push('espresso cups clinking softly, acoustic guitar chords, cozy cafe murmur');
  if (place === 'city_restaurant') sounds.push('sizzling harbour pans, warm cutlery clinking, Chef Elena welcoming diners');
  if (place === 'city_nightclub') sounds.push('warm bassline pulsing from Club Tide, sparkling dance floor energy, DJ Nova spinning vinyl');
  if (place === 'city_taxi') sounds.push('yellow cab engines idling softly, friendly horn chirps, Taxi Driver Sam chatting at curbside');
  if (place === 'city_street_food') sounds.push('sizzling street food griddle, warm spices in the air, cheerful stall chatter');
  if (place === 'city_photo_booth') sounds.push('soft camera shutter clicks, retro booth chimes, warm plaza bustle');
  if (place === 'city_busker') sounds.push('live acoustic guitar strumming, mellow singing, gentle claps from passersby');
  if (place === 'city_souvenir_shop') sounds.push('tiny brass door bell, fluttering postcards, soft keepsake shelves');
  if (place === 'city_hotel') sounds.push('calm Harbour Hotel lobby murmur, gentle fountain echo, brass bell chime');
  if (place === 'costa_azul') sounds.push('bright ocean surf rolling over golden sand, warm coastal breeze, distant gulls');
  if (place === 'andes_ridge') sounds.push('crisp alpine wind through pine needles, sparkling mountain creek, crackling lodge hearth');
  if (place === 'frosthaven') sounds.push('hushed winter breeze drifting over fresh snow, faint ice creak, cozy cabin fire');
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
  if (weather === 'rain') sounds.push('tropical rain tapping on thatch and rooftops');
  if (isNight) sounds.push(isTravelPlace(place) ? 'warm streetlamps & nightlife glow' : 'soft night crickets outside');
  if (sounds.length === 0) sounds.push('warm island breeze');
  return sounds;
}

export function createInitialFriend(place = 'mango_tree') {
  const p = getWorldPlace(place) || getWorldPlace('pond');
  return {
    id: 'pico',
    name: FRIEND_INFO.name,
    species: FRIEND_INFO.species,
    place: p.id,
    x: p.x + 1.2,
    z: p.z + 0.8,
    behavior: 'follow',
    perchTarget: null,
    doing: 'perching calmly nearby',
    mood: 'bright',
    ticksInState: 0,
  };
}

export function createInitialFriends(cappyPlace = 'pond') {
  const fallbackPlace = getWorldPlace(cappyPlace) || getWorldPlace('pond');
  return FRIEND_PROFILES.map((prof) => {
    const p = isTravelPlace(cappyPlace)
      ? fallbackPlace
      : getWorldPlace(prof.homePlace) || fallbackPlace;
    const x = Math.round((p.x + Math.cos(prof.offsetAngle) * prof.offsetDist) * 10) / 10;
    const z = Math.round((p.z + Math.sin(prof.offsetAngle) * prof.offsetDist) * 10) / 10;
    const initialDoing =
      prof.id === 'pico'
        ? 'perching gently in palm shade'
        : prof.id === 'shelly'
        ? 'basking calmly near warm stones'
        : prof.id === 'milo'
        ? 'floating playfully along the edge'
        : 'nibbling clover quietly nearby';
    return {
      id: prof.id,
      name: prof.name,
      species: prof.species,
      place: p.id,
      x,
      z,
      behavior: 'follow',
      perchTarget: null,
      doing: initialDoing,
      mood: 'calm',
      ticksInState: 0,
    };
  });
}

function getPlaceCoords(placeId, allPlaces) {
  return (
    (Array.isArray(allPlaces) && allPlaces.find((p) => p && p.id === placeId)) ||
    ALL_BUILTIN_PLACES.find((p) => p.id === placeId) ||
    getWorldPlace(placeId) ||
    getWorldPlace('pond')
  );
}

/**
 * Natural rule-based NPC step for Pico + Shelly + Milo + Coco.
 * Calm, non-glitchy state transitions with hysteresis; NEVER mutates Cappy's needs.
 */
export function stepFriendsNpc(
  friendsInput,
  cappyPlace,
  allPlaces = WORLD_PLACES,
  env = null,
  cappyState = null
) {
  const baseList = Array.isArray(friendsInput) && friendsInput.length > 0
    ? friendsInput
    : createInitialFriends(cappyPlace);

  const cappyRegion = getTravelPlaceRegion(cappyPlace);
  const inTransit = Boolean(cappyState?.travel?.active);
  const cappyAction = String(cappyState?.action || '').toLowerCase();
  const cappyCategory = String(cappyState?.category || '').toLowerCase();
  const isSleeping = Boolean(!inTransit && (cappyState?.sleep?.isSleeping || env?.isNight));
  const isRain = env?.weather === 'rain';
  const partyTime =
    !inTransit &&
    (cappyCategory === 'music' ||
      cappyCategory === 'play' ||
      cappyCategory === 'nightlife' ||
      /\b(party|dance|play|music|drum|steel pan|celebrate|nightclub|club)\b/i.test(cappyAction));

  const cappySpot = getPlaceCoords(cappyPlace, allPlaces);
  const regionPlaces = (Array.isArray(allPlaces) ? allPlaces : ALL_BUILTIN_PLACES).filter(
    (p) => (p.region || 'island') === cappyRegion
  );

  return FRIEND_PROFILES.map((prof, idx) => {
    const prev = baseList.find((f) => f && f.id === prof.id) || baseList[idx] || createInitialFriends(cappyPlace)[idx];
    const cur = {
      ...prev,
      id: prof.id,
      name: prof.name,
      species: prof.species,
      ticksInState: (Number(prev.ticksInState) || 0) + 1,
    };

    const prevRegion = getTravelPlaceRegion(cur.place);
    const regionChanged = prevRegion !== cappyRegion;

    // While actively riding boat/plane/train, friends stay calmly seated/perched onboard!
    if (inTransit) {
      cur.place = cappyPlace;
      cur.ticksInState = 0;
      if (prof.id === 'pico') {
        cur.behavior = 'perched_head';
        cur.perchTarget = 'head';
        cur.doing = `perched still on Cappy's head onboard the ${cappyState.travel.mode || 'boat'}`;
      } else {
        cur.behavior = 'rest';
        cur.perchTarget = null;
        cur.doing = `riding calmly onboard the ${cappyState.travel.mode || 'boat'} beside Cappy`;
      }
      cur.x = Math.round(Math.cos(prof.offsetAngle) * 1.1 * 10) / 10;
      cur.z = Math.round(Math.sin(prof.offsetAngle) * 1.1 * 10) / 10;
      cur.mood = 'curious';
      return cur;
    }

    // Follow Cappy cleanly across regions (boats/planes/trains) when arriving
    if (regionChanged) {
      cur.place = cappyPlace;
      cur.ticksInState = 0;
      if (prof.id === 'pico') {
        cur.behavior = 'perched_head';
        cur.perchTarget = 'head';
        cur.doing = 'resting still on Cappy\'s head after arrival';
      } else {
        cur.behavior = 'follow';
        cur.perchTarget = null;
        cur.doing = `exploring ${cappySpot.name} alongside Cappy`;
      }
      cur.x = Math.round((cappySpot.x + Math.cos(prof.offsetAngle) * prof.offsetDist) * 10) / 10;
      cur.z = Math.round((cappySpot.z + Math.sin(prof.offsetAngle) * prof.offsetDist) * 10) / 10;
      cur.mood = 'curious';
      return cur;
    }

    if (isSleeping) {
      cur.place = cappyPlace;
      cur.perchTarget = prof.id === 'pico' ? 'back' : null;
      cur.behavior = prof.id === 'pico' ? 'perched_back' : 'rest';
      cur.doing =
        prof.id === 'pico'
          ? 'resting completely still on Cappy\'s back'
          : prof.id === 'shelly'
          ? 'tucked gently inside shell nearby'
          : prof.id === 'milo'
          ? 'curled up calmly beside Cappy'
          : 'resting softly near Cappy';
      cur.mood = 'sleepy';
      cur.x = Math.round((cappySpot.x + Math.cos(prof.offsetAngle) * prof.offsetDist) * 10) / 10;
      cur.z = Math.round((cappySpot.z + Math.sin(prof.offsetAngle) * prof.offsetDist) * 10) / 10;
      return cur;
    }

    // Hold current behavior calmly for >= 3 ticks (45s+) so animals never flicker/glitch
    if (cur.ticksInState < 3 && !partyTime) {
      return cur;
    }

    cur.ticksInState = 0;
    const rand = Math.random();

    if (partyTime) {
      cur.place = cappyPlace;
      cur.behavior = prof.id === 'pico' && rand < 0.35 ? 'perched_head' : 'party';
      cur.perchTarget = cur.behavior === 'perched_head' ? 'head' : null;
      cur.mood = 'joyful';
      cur.doing =
        cur.behavior === 'perched_head'
          ? 'perched still on Cappy\'s head enjoying the music'
          : prof.id === 'pico'
          ? 'chirping along happily beside Cappy'
          : prof.id === 'shelly'
          ? 'bobbing gently to the island rhythm'
          : prof.id === 'milo'
          ? 'doing playful spins with Cappy'
          : 'bouncing softly in a friendly mini-party';
    } else if (prof.id === 'pico' && rand < 0.46) {
      // Pico chooses between resting calmly on head or back (zero jitter in 3D!)
      cur.place = cappyPlace;
      const onHead = rand < 0.25;
      cur.behavior = onHead ? 'perched_head' : 'perched_back';
      cur.perchTarget = onHead ? 'head' : 'back';
      cur.doing = onHead
        ? 'resting peacefully on Cappy\'s head with wings folded'
        : 'perched calmly on Cappy\'s back watching the view';
      cur.mood = 'calm';
    } else if (isRain && cappyRegion === 'island') {
      const shelters = ['home', 'gazebo', 'library', 'barrel_den'];
      cur.place = shelters.includes(cappyPlace) ? cappyPlace : shelters[idx % shelters.length];
      cur.behavior = 'rest';
      cur.perchTarget = null;
      cur.doing = `staying dry with feathers/fur tucked cleanly at ${getPlaceCoords(cur.place, allPlaces).name}`;
      cur.mood = 'calm';
    } else if (rand < 0.72) {
      // Follow & keep Cappy company calmly or play gently nearby
      cur.place = cappyPlace;
      cur.perchTarget = null;
      cur.behavior = rand < 0.44 ? 'follow' : 'play';
      cur.mood = cur.behavior === 'play' ? 'playful' : 'calm';
      cur.doing =
        prof.id === 'pico'
          ? 'perching gently on branches near Cappy'
          : prof.id === 'shelly'
          ? cur.behavior === 'play'
            ? 'gliding slowly beside Cappy'
            : 'keeping Cappy quiet company'
          : prof.id === 'milo'
          ? cur.behavior === 'play'
            ? 'splashing & playing cheerfully near Cappy'
            : 'trotting smoothly beside Cappy'
          : cur.behavior === 'play'
          ? 'hopping playfully in small arcs near Cappy'
          : 'sitting curiously beside Cappy';
    } else {
      // Calm independent wander within the same country/island
      const pool = regionPlaces.length > 0 ? regionPlaces : [cappySpot];
      const pick = pool[Math.floor(Math.random() * pool.length)] || cappySpot;
      cur.place = pick.id;
      cur.perchTarget = null;
      cur.behavior = 'wander';
      cur.mood = 'curious';
      cur.doing =
        prof.id === 'pico'
          ? `fluttering peacefully around ${pick.name}`
          : prof.id === 'shelly'
          ? `exploring calm water edges at ${pick.name}`
          : prof.id === 'milo'
          ? `investigating stones & ripples at ${pick.name}`
          : `foraging softly near ${pick.name}`;
    }

    const dest = getPlaceCoords(cur.place, allPlaces);
    // Use fixed social formation angle + minor organic drift so friends NEVER overlap!
    const drift = 0.25;
    cur.x = Math.round((dest.x + Math.cos(prof.offsetAngle) * prof.offsetDist + (Math.random() - 0.5) * drift) * 10) / 10;
    cur.z = Math.round((dest.z + Math.sin(prof.offsetAngle) * prof.offsetDist + (Math.random() - 0.5) * drift) * 10) / 10;
    return cur;
  });
}

export function stepFriendNpc(friend, cappyPlace, allPlaces = WORLD_PLACES, env = null, cappyState = null) {
  const list = stepFriendsNpc(friend ? [friend] : null, cappyPlace, allPlaces, env, cappyState);
  return list[0];
}

export function buildSpatialAwareness({
  state,
  world,
  env,
  friend,
  friends = null,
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
      : getGroundTypeAt(x, z, state.place, state.travel);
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
  const coins = Number.isFinite(Number(state?.coins)) ? Math.max(0, Number(state.coins)) : ECONOMY.STARTING_COINS;
  const slowedDown = Number(state?.slowUntilMs || 0) > Date.now();
  const regionNow = state?.travel?.active ? 'transit' : getTravelPlaceRegion(state.place);
  const awayFromHome = regionNow !== 'island' && regionNow !== 'transit';
  const isColdPlace = regionNow === 'snow_country' || (regionNow === 'mountain_country' && Boolean(env?.isNight));
  const hungryNow = (state?.needs?.hunger ?? 0.5) < 0.35;
  const tiredNow = Boolean(state?.jetLagged) || (state?.needs?.energy ?? 0.5) < 0.3;
  if (isColdPlace) bodyState.push('feeling chilly in the mountain/snow air (stay near the bonfire or warm up inside)');
  if (state?.jetLagged) bodyState.push('feeling tired and drained (needs sleep or rest)');
  if (state?.fullBelly) bodyState.push('belly feels overly full and heavy — moving slower and sleepy');
  if (state?.missedLastTrain) bodyState.push('missed the last train earlier and had to pay extra taxi coins');
  if (slowedDown && !state?.fullBelly && !state?.jetLagged) bodyState.push('feeling sluggish and slower right now');
  if (coins < ECONOMY.TICKET_COST.boat) {
    if (regionNow === 'city') {
      bodyState.push(`very low on coins (${coins}) — not enough for a ticket home (boat costs ${ECONOMY.TICKET_COST.boat}; can earn coins playing music at Busker Corner or take Free Return home)`);
    } else if (awayFromHome) {
      bodyState.push(`very low on coins (${coins}) — short for an ${ECONOMY.TICKET_COST.boat}-coin ticket home, but Free Return ('ask_free_ride_home' -> target 'home') or asking Viresh is ALWAYS allowed with 0 coins`);
    } else {
      bodyState.push(`coins=${coins}`);
    }
  } else {
    bodyState.push(`coins=${coins}`);
  }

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

  const activeFriendsList = Array.isArray(friends) && friends.length > 0
    ? friends
    : friend
    ? [friend]
    : [];
  const primaryPico = activeFriendsList.find((f) => f?.id === 'pico' || f?.name === 'Pico') || friend || activeFriendsList[0] || null;
  const formattedFriends = activeFriendsList.map((f) => ({
    id: f.id || String(f.name || '').toLowerCase(),
    name: f.name,
    species: f.species,
    place: f.place,
    x: f.x,
    z: f.z,
    behavior: f.behavior || 'follow',
    perchTarget: f.perchTarget || null,
    distance: Math.round(Math.hypot((f.x ?? 0) - x, (f.z ?? 0) - z) * 10) / 10,
    direction: relativeDirection(x, z, yaw, f.x ?? 0, f.z ?? 0),
    doing: f.doing,
    mood: f.mood || 'calm',
  }));

  const npcSummary = getNpcSummaryForPrompt(state);

  return {
    x,
    z,
    place: state.place,
    region: state.travel?.active ? 'transit' : getTravelPlaceRegion(state.place),
    travel: state.travel || null,
    heading,
    speed,
    ground_type: groundType,
    nearest_objects: nearestObjects,
    sight_ahead: sightAhead.slice(0, 6),
    nearby_sounds: getNearbySounds(state.place, env?.weather, env?.isNight, state.travel),
    body_state: bodyState,
    home_door: homeDoor,
    city_doors: state.cityDoors || { nightclubOpen: false, restaurantOpen: false, shopsOpen: false, hotelOpen: false },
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
    coins,
    ticket_prices: ECONOMY.TICKET_COST,
    taxi_cost: state?.missedLastTrain ? ECONOMY.MISSED_TRAIN_TAXI_SURCHARGE : ECONOMY.TAXI_COST,
    can_afford_home_ticket: coins >= ECONOMY.TICKET_COST.boat,
    jet_lagged: Boolean(state?.jetLagged),
    full_belly: Boolean(state?.fullBelly),
    missed_last_train: Boolean(state?.missedLastTrain),
    slowed_down: slowedDown,
    city_moments: getNaturalCitySituations(state, env),
    art_studio: (() => {
      const pieces = Array.isArray(state?.artPieces) ? state.artPieces : [];
      const doorstep = pieces.filter((p) => p && p.placement === 'doorstep');
      const regionNow = state?.travel?.active ? 'transit' : getTravelPlaceRegion(state.place);
      return {
        location: 'mango_tree',
        location_label: 'Palm Grove (Home Island ONLY)',
        at_home_island: regionNow === 'island',
        at_studio_now: state.place === 'mango_tree' && !state?.travel?.active,
        note:
          regionNow === 'island'
            ? 'Your Art Studio & growing Museum are right beside Palm Grove.'
            : 'There is NO art studio here. If you feel inspired to make art, travel home to Palm Grove first.',
        tools: ['large_palette', 'full_colour_spectrum', 'brushes', 'ink_pens', 'foam_pens', 'pencils', 'markers', 'clay'],
        mediums: ['oil_paint', 'watercolour', 'acrylic', 'ink', 'pencil', 'marker', 'clay_pottery_sculpture'],
        surfaces: ['canvas', 'paper', 'wood', 'clay_blocks'],
        pieces_count: pieces.length,
        museum_count: pieces.length - doorstep.length,
        shelves_count: state?.museumGallery?.shelvesCount || 4,
        doorstep_pieces: doorstep.map((p) => ({ id: p.id, title: p.title })),
        gentle_note:
          doorstep.length > 0
            ? `You left "${doorstep[doorstep.length - 1].title}" outside your front door. Shouldn't you put that in your museum?`
            : null,
      };
    })(),
    nearby_people_and_crew: npcSummary.nearby_people_and_crew,
    npc_lessons_learned: npcSummary.learned_from_people,
    knows_busking: npcSummary.knows_busking,
    low_coins_note: (() => {
      const stuckTicks = Number(state?.ticksAtCurrentPlace) || 0;
      const usedEmergencyHere = Boolean(state?.emergencyMealsUsed?.[state.place]);
      if (!awayFromHome || coins >= ECONOMY.TICKET_COST.boat) return null;
      if (regionNow === 'city') {
        if (npcSummary.knows_busking) {
          return `Low on coins (${coins}; boat ticket is 8). Play music at Busker Corner (+6 coins), or if tired/cold/hungry you can always choose ask_free_ride_home (0 coins, safe return) or ask_viresh_rescue.`;
        }
        return `Low on coins (${coins}; boat ticket is 8). Talk to people nearby, ask Viresh for help, or choose ask_free_ride_home (0 coins, safe return) if stuck cold/hungry.`;
      }
      if (stuckTicks >= 3 || isColdPlace || hungryNow || tiredNow) {
        return (
          `I need to go home, I can ask Viresh, or busk, or find free food, or take free return. ` +
          `FREE RETURN ALLOWED: Choose tool ask_free_ride_home (Ask for free ride home -> target 'home') or ask_viresh_rescue — 0 coins, no shame, safe return. ` +
          `${hungryNow && coins === 0 && !usedEmergencyHere ? 'You can also eat free local food here or get 1 free emergency meal! ' : ''}` +
          `Lesson: "If I'm stuck cold/hungry/broke far from home, I can ask Viresh for rescue or take free ride home. I don't have to stay stuck."`
        );
      }
      return `Low on coins (${coins}). Free food is nearby here, and Free Return (ask_free_ride_home -> home) is always allowed if you want to go home safely.`;
    })(),
    cold: isColdPlace,
    hungry_critical: hungryNow,
    free_return_available: awayFromHome && (coins < ECONOMY.TICKET_COST.boat || isColdPlace || hungryNow || tiredNow),
    emergency_free_meal_available: hungryNow && coins <= 0 && !state?.emergencyMealsUsed?.[state.place],
    stuck_far_from_home_ticks: awayFromHome ? Number(state?.ticksAtCurrentPlace) || 0 : 0,
    escape_thought:
      awayFromHome && (isColdPlace || hungryNow || coins <= 0) && (Number(state?.ticksAtCurrentPlace) || 0) >= 3
        ? 'I need to go home, I can ask Viresh, or busk, or find free food, or take free return'
        : null,
    recent_npc_dialogue: npcSummary.recent_dialogue_heard,
    friend: primaryPico
      ? {
          id: primaryPico.id || 'pico',
          name: primaryPico.name,
          species: primaryPico.species,
          place: primaryPico.place,
          behavior: primaryPico.behavior || 'follow',
          perchTarget: primaryPico.perchTarget || null,
          distance: friendDist,
          direction: friendDir,
          doing: primaryPico.doing,
        }
      : null,
    friends: formattedFriends,
  };
}
