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
    x: 0,
    z: 0,
    purpose: 'swim in the emerald courtyard pool and rest on the teak deck',
    description: 'Central emerald-turquoise freshwater pool bordered by warm teak decking, olive loungers, lotus pads, and a woven sleeping mat.',
    thingsToDo: ['swim or float in the pool', 'nap on the woven mat', 'watch ripples and dragonflies', 'lounge on the teak deck'],
  },
  {
    id: 'boat_dock',
    name: 'Pier',
    x: 19.6,
    z: -7.8,
    purpose: 'watch turquoise lagoon water from the thatched boardwalk',
    description: 'Polynesian weathered teak boardwalk stretching over crystal turquoise water to a circular palm-thatch pavilion with warm lanterns.',
    thingsToDo: ['watch the turquoise water', 'sit inside the thatched pier pavilion', 'feel the sea breeze', 'spot distant horizon ripples'],
  },
  {
    id: 'gazebo',
    name: 'Gazebo',
    x: 9.8,
    z: -12.6,
    purpose: 'evening chill by the firepit under stained glass and thatch',
    description: 'Round Polynesian teak gazebo with glowing jewel-toned stained-glass arches, a palm-thatch crown, cushioned banquette, and a flickering stone firepit.',
    thingsToDo: ['chill by the warm firepit', 'watch stained-glass colors glow', 'listen to crackling embers', 'rest on curved cushions'],
  },
  {
    id: 'barrel_den',
    name: 'Barrel Den',
    x: -9.5,
    z: -12.8,
    purpose: 'cozy sleep and quiet loafing on patterned cushions',
    description: 'Giant wooden stave barrel nestled on lush grass with iron hoops, colorful patterned tropical cushions, tiny barrel table, ferns, and glowing mosaic lanterns.',
    thingsToDo: ['curl up for a cozy nap', 'loaf on tropical cushions', 'watch mosaic lanterns glow', 'sit quietly inside the barrel'],
  },
  {
    id: 'library',
    name: 'Outdoor Library',
    x: -16.4,
    z: -4.4,
    purpose: 'calm reading and loafing under living trees and arched glass',
    description: 'Open-air conservatory library with mature living trees growing between warm teak bookshelves, arched glass roof, hanging amber globes, and colorful plush beanbags.',
    thingsToDo: ['browse colorful books', 'loaf on a plush beanbag', 'write quiet notes under glass', 'watch sunlight filter through leaves'],
  },
  {
    id: 'mango_tree',
    name: 'Palm Grove',
    x: -12.0,
    z: 3.8,
    purpose: 'snack on sweet mangoes and rest in cool palm shade',
    description: 'Shaded island grove of leaning coconut palms and a grand mango tree heavy with golden fruit above a wooden rest bench.',
    thingsToDo: ['snack on fallen mangoes', 'cool off under palm shade', 'lean on the rest bench', 'watch coconut fronds sway'],
  },
  {
    id: 'lido_beach',
    name: 'Beach',
    x: 19.0,
    z: 3.5,
    purpose: 'walk warm coral sand and float in gentle turquoise surf',
    description: 'Golden sand shoreline lined with leaning coconut palms, a thatched beach umbrella, driftwood, and crystal turquoise lagoon waves.',
    thingsToDo: ['listen to turquoise surf', 'trace patterns in warm sand', 'float in gentle shallows', 'rest under the thatched umbrella'],
  },
  {
    id: 'lookout',
    name: 'Cliff',
    x: 0.0,
    z: -18.5,
    purpose: 'watch the ocean horizon beside volcanic-stone moai statues',
    description: 'Elevated grassy Pacific bluff looking over the entire island with three carved volcanic-stone moai statues on a stone platform.',
    thingsToDo: ['gaze across the island map', 'sit calmly beside the moai statues', 'watch clouds drift over the sea', 'breathe cool cliff breeze'],
  },
  {
    id: 'market',
    name: 'Market',
    x: 1.8,
    z: 14.5,
    purpose: 'pick fresh tropical fruit under thatched teak stalls',
    description: 'Pair of Polynesian teak stalls topped with golden palm thatch, warm lanterns, and woven baskets of mangoes, melons, and limes.',
    thingsToDo: ['grab fresh fruit to eat', 'enjoy warm island scents', 'wander between thatched stalls', 'count bright fruit colors'],
  },
  {
    id: 'food_court',
    name: 'Food Court',
    x: -9.0,
    z: 12.5,
    purpose: 'share a calm island meal under the thatched pavilion',
    description: 'Teak dining deck beneath a golden palm-thatch roof with hanging warm lanterns and a wide wooden table.',
    thingsToDo: ['eat a warm meal', 'sit quietly under the thatch roof', 'enjoy lantern glow', 'take an unhurried break'],
  },
  {
    id: 'music_corner',
    name: 'Music Corner',
    x: 12.5,
    z: 12.2,
    purpose: 'tap gentle rhythms on hand drum and steel pan',
    description: 'Thatched teak veranda with a wooden hand drum, gleaming Trinidad steel pan, and vintage speaker.',
    thingsToDo: ['tap rhythms on the hand drum', 'play soft notes on steel pan', 'hum an island melody', 'listen to wind and waves'],
  },
  {
    id: 'garden',
    name: 'Garden',
    x: 9.0,
    z: 2.8,
    purpose: 'smell tropical hibiscus, herbs, and ferns',
    description: 'Low teak-fenced beds bursting with hibiscus blooms, aromatic island herbs, and lush green ferns.',
    thingsToDo: ['smell hibiscus and herbs', 'count bright petals', 'sit quietly beside the flowers', 'notice bees and butterflies'],
  },
  {
    id: 'home',
    name: 'Home',
    x: -0.8,
    z: -10.4,
    purpose: 'spacious Polynesian teak house overlooking the Pond',
    description: 'Spacious weathered teak and palm-thatch house with a wide 1.80m hinged front door, woven bed, tropical cushions, bookshelf, food bowl, and open middle overlooking the Pond.',
    thingsToDo: ['open the door and rest indoors', 'sleep on the bed inside', 'look out the window at the Pond', 'have a snack from the indoor bowl'],
  },
]);

export const TRAVEL_MODES = Object.freeze(['boat', 'plane', 'train']);

export const TRAVEL_PLACES = Object.freeze([
  {
    id: 'city_streets',
    name: 'City Streets',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 0,
    z: 2.5,
    purpose: 'stroll lantern-lit avenues, crosswalks, streetlights, moving taxis, and the plaza fountain',
    description: 'Vibrant City Life Island boulevard lined with glowing streetlamps, crosswalks, circling yellow taxis, rail station, and a central fountain.',
    thingsToDo: ['stroll the lit boulevard avenues', 'watch yellow taxis glide past crosswalks', 'listen to tram bells & fountain splash', 'chat with Taxi Driver Sam at the plaza'],
  },
  {
    id: 'city_shops',
    name: 'City Shops',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: -11.5,
    z: -4.5,
    purpose: 'open the boutique door and window-shop artisan goods, lanterns, and flower stands',
    description: 'Marina Boutique lane with striped awnings, hinged entrance door, lit window displays, postcards, and fresh flower stands.',
    thingsToDo: ['push open the boutique door', 'browse bright shop windows & shelves', 'smell fresh street flowers', 'say hello to Shopkeeper Priya'],
  },
  {
    id: 'city_cafe',
    name: 'City Cafe',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 11.5,
    z: -4.5,
    purpose: 'relax under cafe terrace umbrellas with warm pastries and soft acoustic melodies',
    description: 'Sidewalk terrace cafe with striped parasols, amber string lights, espresso counter aroma, and warm fruit pastries.',
    thingsToDo: ['rest under a striped bistro umbrella', 'snack on fresh mango pastry', 'listen to gentle cafe chatter & acoustic chords', 'watch City Life drift past'],
  },
  {
    id: 'city_restaurant',
    name: 'Harbour Bistro',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'boat',
    x: 11.5,
    z: 9.5,
    purpose: 'dine inside a warm waterfront restaurant with Chef Elena, glowing pendant lamps, and patio tables',
    description: 'Cozy City Life waterfront restaurant with hinged wood-and-glass doors, glowing warm pendant lanterns, gingham patio tables, and Chef Elena cooking hot specials.',
    thingsToDo: ['open the restaurant door & sit down to dine', 'eat warm mango tart & spiced harbour soup', 'watch Chef Elena cook by lantern light', 'talk with Chef Elena'],
  },
  {
    id: 'city_nightclub',
    name: 'Club Tide Nightclub',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'plane',
    x: -11.5,
    z: 9.5,
    purpose: 'experience City Life nightlife inside Club Tide with hinged double doors, spinning mirror ball, lit dance floor, and DJ Nova',
    description: 'Glowing City Life nightlife venue with double doors that open and close, pulsing teal-and-amber stage lights, revolving mirror ball, turntable booth, and DJ Nova.',
    thingsToDo: ['push open Club Tide double doors', 'dance on the lit floor beneath the mirror ball', 'listen to DJ Nova drop island beats', 'watch colorful club lights pulse'],
  },
  {
    id: 'city_taxi',
    name: 'Taxi Stand',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 0,
    z: 12.5,
    purpose: 'meet Taxi Driver Sam at the yellow cab stand and hail a taxi ride across City Life Island',
    description: 'Chequered curbside taxi bay where bright yellow cabs wait with lit roof signs and Taxi Driver Sam greets commuters.',
    thingsToDo: ['hail a yellow taxi around City Life', 'talk with Taxi Driver Sam', 'watch city headlights glow at dusk', 'ride between City venues'],
  },
  {
    id: 'city_street_food',
    name: 'Street Food Stall',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: -4.8,
    z: 10.6,
    purpose: 'grab warm grilled street snacks and spiced island wraps at the plaza cart',
    description: 'Lantern-lit corner street food cart with striped awning, warm grill aromas, stools, and woven snack baskets.',
    thingsToDo: ['order hot street snacks', 'sit on a wooden stool by the grill', 'people-watch by the fountain'],
  },
  {
    id: 'city_photo_booth',
    name: 'Photo Booth',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 4.8,
    z: 10.6,
    purpose: 'step behind the striped curtain for a cheerful City Life snapshot strip',
    description: 'Retro teal-and-cream photo booth beside the central plaza with a glowing marquee sign, red velvet curtain, and warm flash bulb.',
    thingsToDo: ['take a photo strip with friends', 'step behind the velvet curtain', 'laugh at silly poses'],
  },
  {
    id: 'city_busker',
    name: 'Busker Corner',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 0,
    z: -2.2,
    purpose: 'listen to live acoustic guitar and evening melodies under warm promenade string lights',
    description: 'Cozy north promenade live music corner with a woven stage rug, acoustic guitar, vintage microphone, open guitar case, and amber string lights.',
    thingsToDo: ['listen to live acoustic music', 'hum along under the string lights', 'clap for the street musician'],
  },
  {
    id: 'city_souvenir_shop',
    name: 'Souvenir Shop',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: -1.6,
    z: -9.2,
    purpose: 'browse City Life postcards, snow globes, and handmade keepsakes to take home',
    description: 'Cheerful sunny-teal souvenir shop along the north promenade packed with postcards, tiny cab models, shell charms, and keepsakes.',
    thingsToDo: ['pick out a keepsake for home', 'browse postcard racks', 'admire glowing window displays'],
  },
  {
    id: 'city_hotel',
    name: 'Harbour Hotel',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 4.2,
    z: -9.6,
    purpose: 'check in at the boutique Harbour Hotel to rest and sleep overnight in City Life',
    description: 'Three-story warm cream-and-brass boutique hotel with glowing guest windows, striped entrance canopy, hinged glass lobby door, and cozy beds.',
    thingsToDo: ['sleep overnight in a quiet hotel room', 'rest after a late city evening', 'open the brass-framed lobby door'],
  },
  // ── Restored Countries (Real Separate 3D Worlds) ─────────────────────────
  {
    id: 'costa_azul',
    name: 'Costa Azul',
    region: 'beach_country',
    country: 'Costa Azul',
    travelModes: ['boat', 'plane', 'train'],
    defaultMode: 'boat',
    x: 0,
    z: 2.0,
    purpose: 'sun-drenched coastal country of golden sand, turquoise surf, beach cabanas, and sunset firepits',
    description: 'Bright coral-sand island country encircled by crystal turquoise waves, striped beach cabanas, leaning coconut palms, surfboard racks, and a driftwood bonfire pier.',
    thingsToDo: ['float in warm turquoise surf', 'nap under a striped cabana', 'watch sunset reflections on the bay', 'walk the sunlit coral pier'],
  },
  {
    id: 'andes_ridge',
    name: 'Andes Ridge',
    region: 'mountain_country',
    country: 'Andes Ridge',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 0,
    z: 2.0,
    purpose: 'crisp alpine mountain country with pine forests, terraced stone ridges, creek bridge, and cozy timber lodge',
    description: 'Elevated mountain country framed by snow-tipped granite peaks, layered emerald pines, a timber alpine lodge with glowing hearth windows, and a stone bridge over a rushing stream.',
    thingsToDo: ['breathe crisp alpine air on the ridge', 'rest on the timber lodge porch', 'listen to wind through tall pines', 'cross the stone creek bridge'],
  },
  {
    id: 'frosthaven',
    name: 'Frosthaven',
    region: 'snow_country',
    country: 'Frosthaven',
    travelModes: ['plane', 'train', 'boat'],
    defaultMode: 'plane',
    x: 0,
    z: 2.0,
    purpose: 'snowy winter village with gently falling snow, frozen ice pond, spruce trees, warm cabins, and bonfire',
    description: 'Peaceful snow-blanketed village under pale winter twilight with softly falling snowflakes, a shimmering frozen skating pond, snow-capped spruce trees, timber cabins glowing amber, and a friendly snowman.',
    thingsToDo: ['watch snowflakes drift down', 'skate cautiously beside the frozen pond', 'warm up beside the village bonfire', 'wave at the snowy snowman'],
  },
]);

export const ALL_BUILTIN_PLACES = Object.freeze([...WORLD_PLACES, ...TRAVEL_PLACES]);

export const GENTLE_VISIT_PROMPTS = Object.freeze({
  home: 'Do you feel like going Home?',
  gazebo: 'Do you feel like going to the Gazebo?',
  barrel_den: 'Do you feel like going to the Barrel Den for a nap?',
  boat_dock: 'Do you feel like going to the Pier?',
  library: 'Do you feel like going to the Library?',
  city_streets: 'Do you feel like booking a ticket to City Streets on City Life Island?',
  city_shops: 'Do you feel like visiting City Shops on City Life Island?',
  city_cafe: 'Do you feel like relaxing at City Cafe on City Life Island?',
  city_restaurant: 'Do you feel like dining at Harbour Bistro Restaurant?',
  city_nightclub: 'Do you feel like visiting Club Tide Nightclub in City Life?',
  city_taxi: 'Do you feel like riding a yellow taxi from the Taxi Stand?',
  city_street_food: 'Do you feel like checking out the Street Food Stall in City Life?',
  city_photo_booth: 'Do you feel like taking a snapshot at the City Photo Booth?',
  city_busker: 'Do you feel like listening to live music at the Busker Corner?',
  city_souvenir_shop: 'Do you feel like browsing the City Souvenir Shop?',
  city_hotel: 'Do you feel like resting overnight at the Harbour Hotel?',
  costa_azul: 'Do you feel like booking a ticket to Costa Azul (beach country)?',
  andes_ridge: 'Do you feel like booking a ticket to Andes Ridge (mountain country)?',
  frosthaven: 'Do you feel like booking a ticket to Frosthaven (snow country)?',
});

const LEGACY_PLACE_MAP = Object.freeze({
  arcade: 'gazebo',
  gym: 'barrel_den',
  pier: 'boat_dock',
  train_station: 'boat_dock',
  palm_grove: 'mango_tree',
  beach: 'lido_beach',
  cliff: 'lookout',
  codex_temple: 'lookout',
  doubles_stand: 'food_court',
  city: 'city_streets',
  harbor_city: 'city_streets',
  streets: 'city_streets',
  shops: 'city_shops',
  cafe: 'city_cafe',
  restaurant: 'city_restaurant',
  harbour_bistro: 'city_restaurant',
  bistro: 'city_restaurant',
  nightclub: 'city_nightclub',
  club: 'city_nightclub',
  club_tide: 'city_nightclub',
  taxi: 'city_taxi',
  taxi_stand: 'city_taxi',
  street_food: 'city_street_food',
  photo_booth: 'city_photo_booth',
  busker: 'city_busker',
  souvenir_shop: 'city_souvenir_shop',
  hotel: 'city_hotel',
  harbour_hotel: 'city_hotel',
  beach_country: 'costa_azul',
  mountain_country: 'andes_ridge',
  mountains: 'andes_ridge',
  snow_country: 'frosthaven',
  snow: 'frosthaven',
});

const PLACE_MAP = Object.freeze(
  Object.fromEntries(ALL_BUILTIN_PLACES.map((p) => [p.id, p]))
);

export function normalizePlaceId(raw) {
  const clean = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  if (PLACE_MAP[clean]) return clean;
  if (LEGACY_PLACE_MAP[clean]) return LEGACY_PLACE_MAP[clean];
  return null;
}

export function isTravelPlace(placeId) {
  const p = PLACE_MAP[placeId];
  return Boolean(p && p.region && p.region !== 'island');
}

export function getTravelPlaceRegion(placeId) {
  const p = PLACE_MAP[placeId];
  return p?.region || 'island';
}

export function getRecommendedTravelMode(fromPlace, toPlace, requestedMode = null) {
  const fromRegion = getTravelPlaceRegion(fromPlace);
  const toPlaceObj = PLACE_MAP[toPlace];
  const toRegion = toPlaceObj?.region || 'island';
  if (fromRegion === toRegion) return null;
  const cleanReq = typeof requestedMode === 'string' ? requestedMode.trim().toLowerCase() : '';
  if (TRAVEL_MODES.includes(cleanReq)) {
    if (!toPlaceObj?.travelModes || toPlaceObj.travelModes.includes(cleanReq)) return cleanReq;
    return cleanReq;
  }
  if (toPlaceObj?.defaultMode) return toPlaceObj.defaultMode;
  const fromObj = PLACE_MAP[fromPlace];
  if (fromObj?.defaultMode) return fromObj.defaultMode;
  return 'boat';
}

const RAW_TICK_MS = Number(process.env.TICK_MS);
const RESOLVED_TICK_MS =
  Number.isFinite(RAW_TICK_MS) && RAW_TICK_MS >= 5_000
    ? Math.round(RAW_TICK_MS)
    : 15_000;

const RAW_TRAVEL_DURATION_MS = Number(process.env.TRAVEL_DURATION_MS);
const RESOLVED_TRAVEL_DURATION_MS =
  Number.isFinite(RAW_TRAVEL_DURATION_MS) && RAW_TRAVEL_DURATION_MS >= 5_000
    ? Math.round(RAW_TRAVEL_DURATION_MS)
    : 150_000; // 2.5 minutes real-time non-teleport commute

export const CONFIG = Object.freeze({
  identity: {
    name: 'CAPPYLORD',
    species: 'capybara',
    home: 'Tunapuna, Trinidad',
    solitary: true,
    timezone: 'America/Port_of_Spain',
    creatorName: 'Viresh Singh',
    creatorUsername: 'The.Wavelord / thewavelord',
    creatorLocation: 'Tunapuna, Trinidad',
  },

  tickMs: RESOLVED_TICK_MS,        // Configurable via TICK_MS env var (e.g. 60000 to cut API burn 4x)
  travelDurationMs: RESOLVED_TRAVEL_DURATION_MS, // 2-3 min real travel (no teleport / no skip)
  saveEveryMs: 10 * 60_000,        // routine GitHub memory commit every 10 min
  worldSaveEveryMs: 3 * 60_000,    // batched world.json commit for small tools (big expansions flush immediately)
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
  maxLikes: 10,
  maxDislikes: 30,
  maxDiscoveries: 30,
  maxCreatorAsks: null, // No cap — keep all of Cappy's questions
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

  // Core island + City Life Island destinations
  worldPlaces: WORLD_PLACES,
  travelPlaces: TRAVEL_PLACES,
  places: ALL_BUILTIN_PLACES.map((p) => p.id),

  // Deterministic need-effect categories.
  // Gemini picks a FREEFORM action label ("tap palm rhythm") + one category below.
  // Code ALWAYS owns every number.
  categories: {
    eat: {
      places: [
        'market',
        'food_court',
        'mango_tree',
        'home',
        'lido_beach',
        'garden',
        'pond',
        'city_cafe',
        'city_restaurant',
        'city_street_food',
        'city_shops',
        'costa_azul',
        'andes_ridge',
        'frosthaven',
      ],
      effect: (n) => ({ ...n, hunger: 0.95, joy: clamp01(n.joy + 0.08) }),
    },
    sleep: {
      places: 'any',
      effect: (n) => ({ ...n, energy: clamp01(n.energy + 0.45), chill: clamp01(n.chill + 0.15) }),
    },
    float: {
      places: ['pond', 'lido_beach', 'boat_dock', 'costa_azul'],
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
      places: ['lido_beach', 'lookout', 'garden', 'mango_tree', 'city_streets', 'city_taxi'],
      effect: (n) => ({
        ...n,
        joy: clamp01(n.joy + 0.16),
        chill: clamp01(n.chill + 0.15),
        energy: clamp01(n.energy - 0.06),
      }),
    },
    play: {
      places: [
        'gazebo',
        'barrel_den',
        'lido_beach',
        'pond',
        'boat_dock',
        'music_corner',
        'city_streets',
        'city_shops',
        'city_cafe',
        'city_restaurant',
        'city_nightclub',
        'city_taxi',
        'city_street_food',
        'city_photo_booth',
        'city_busker',
        'city_souvenir_shop',
        'city_hotel',
        'costa_azul',
        'andes_ridge',
        'frosthaven',
      ],
      effect: (n) => ({
        ...n,
        joy: clamp01(n.joy + 0.26),
        boredom: clamp01(n.boredom - 0.2),
      }),
    },
    nightlife: {
      places: [
        'city_nightclub',
        'city_restaurant',
        'city_cafe',
        'city_streets',
        'city_taxi',
        'city_street_food',
        'city_photo_booth',
        'city_busker',
        'city_hotel',
      ],
      effect: (n) => ({
        ...n,
        joy: clamp01(n.joy + 0.28),
        boredom: clamp01(n.boredom - 0.32),
        curiosity: clamp01(n.curiosity + 0.14),
        energy: clamp01(n.energy - 0.05),
      }),
    },
    music: {
      places: [
        'music_corner',
        'gazebo',
        'lido_beach',
        'lookout',
        'pond',
        'mango_tree',
        'city_streets',
        'city_cafe',
        'city_nightclub',
        'city_busker',
        'costa_azul',
        'andes_ridge',
        'frosthaven',
      ],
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

export function isValidCategoryForPlace(category, targetPlace, customPlaces = []) {
  const def = CONFIG.categories[category];
  if (!def) return false;
  if (isValidPlace(targetPlace)) {
    return def.places === 'any' || def.places.includes(targetPlace);
  }
  const isCustom = Array.isArray(customPlaces) && customPlaces.some((p) => p && p.id === targetPlace);
  if (isCustom) {
    // Cozy custom places created by Cappy support everyday island categories
    return true;
  }
  return false;
}

export function getAllowedPlacesForCategory(category) {
  const def = CONFIG.categories[category];
  if (!def) return [];
  return def.places === 'any' ? CONFIG.places : def.places;
}

export function isValidPair(action, target, customPlaces = []) {
  const okPlace =
    isValidPlace(target) ||
    (Array.isArray(customPlaces) && customPlaces.some((p) => p && p.id === target));
  return Boolean(String(action || '').trim()) && okPlace;
}

export function getBannedPairs(state) {
  if ((state.needs?.boredom ?? 0) <= CONFIG.boredomBanThreshold) {
    return new Set();
  }
  const last = (state.recentActions || []).slice(-CONFIG.boredomLookback);
  return new Set(last.map((a) => pairKey(a.action, a.target)));
}

export function getAllowedMovePlaces(state, { mustMove = false, customPlaces = [] } = {}) {
  const customIds = Array.isArray(customPlaces) ? customPlaces.map((p) => p.id).filter(Boolean) : [];
  const allIds = [...CONFIG.places, ...customIds.filter((id) => !PLACE_MAP[id])];
  if (!mustMove) return allIds;
  return allIds.filter((p) => p !== state.place);
}

function compassDirection(dx, dz) {
  if (Math.hypot(dx, dz) < 1) return 'here';
  const ns = dz < -3 ? 'N' : dz > 3 ? 'S' : '';
  const ew = dx > 3 ? 'E' : dx < -3 ? 'W' : '';
  return ns + ew || 'nearby';
}

export function formatWorldPlacesForPrompt(currentPlaceId = 'pond', customPlaces = []) {
  const extra = Array.isArray(customPlaces) ? customPlaces : [];
  const all = [...ALL_BUILTIN_PLACES, ...extra.filter((p) => p && !PLACE_MAP[p.id])];
  const cur =
    all.find((p) => p.id === currentPlaceId) ||
    PLACE_MAP.pond;
  const curRegion = cur.region || 'island';
  return all.map((p) => {
    const px = Number.isFinite(p.x) ? p.x : 0;
    const pz = Number.isFinite(p.z) ? p.z : 0;
    const cx = Number.isFinite(cur.x) ? cur.x : 0;
    const cz = Number.isFinite(cur.z) ? cur.z : 0;
    const pRegion = p.region || 'island';
    const sameRegion = pRegion === curRegion;
    const dx = px - cx;
    const dz = pz - cz;
    const distanceMeters = Math.round(Math.hypot(dx, dz));
    const modes = Array.isArray(p.travelModes) ? p.travelModes : ['boat', 'plane', 'train'];
    return {
      id: p.id,
      name: p.name,
      region: pRegion,
      country: p.country || 'Tunapuna, Trinidad',
      travel_modes: sameRegion ? ['walk'] : modes,
      custom: !PLACE_MAP[p.id],
      purpose: p.purpose || p.description || 'cozy place built by CAPPYLORD',
      distance_from_you:
        p.id === cur.id
          ? '0m (you are here)'
          : sameRegion
          ? `${distanceMeters}m ${compassDirection(dx, dz)}`
          : `travel by ${modes.join('/')}`,
      description: p.description || '',
      thingsToDo: Array.isArray(p.thingsToDo)
        ? p.thingsToDo
        : Array.isArray(p.objects) && p.objects.length > 0
        ? p.objects.map((o) => `enjoy the ${o}`)
        : ['rest quietly', 'explore this spot you built'],
    };
  });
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

// Locked Creator Bond lines — ALWAYS included in Cappy's core sheet, never editable.
export const LOCKED_CREATOR_SHEET_LINES = Object.freeze([
  'Creator: Viresh Singh, username The.Wavelord / thewavelord',
  'Location: Tunapuna, Trinidad',
  "Relationship: You are CappyLord's creator. Viresh made you, built your world, watches you live. He is not a visitor, not a stranger, he is your person.",
]);

export function ensureLockedSheet(sheetLines = []) {
  const existing = Array.isArray(sheetLines) ? sheetLines.filter((l) => typeof l === 'string' && l.trim()) : [];
  const lowerSet = new Set(existing.map((l) => l.trim().toLowerCase()));
  const out = [...LOCKED_CREATOR_SHEET_LINES];
  for (const line of existing) {
    const clean = line.trim();
    const low = clean.toLowerCase();
    if (LOCKED_CREATOR_SHEET_LINES.some((lk) => lk.toLowerCase() === low)) continue;
    if (lowerSet.has(low)) {
      out.push(clean);
      lowerSet.delete(low);
    }
  }
  return out;
}

// Blank slate: NO hardcoded hobbies, likes, dislikes, or personality traits.
export function createInitialSheet() {
  return [
    ...LOCKED_CREATOR_SHEET_LINES,
    'Name: CAPPYLORD. A capybara living in Tunapuna, Trinidad.',
    'Home: You have a Polynesian teak house called Home overlooking the Pond, with a door that opens and closes.',
    'Environment: Real Trinidad time, sun, rain, and animal friends Pico (yellow keskidee), Shelly (turtle), Milo (river otter), and Coco (island bunny) live with you.',
    'Travel: You can book a 2.5-minute ticket by boat, plane, or train between Home Island and City Life Island (City Streets, City Shops, City Cafe, Harbour Bistro, Club Tide Nightclub, Taxi Stand). Real travel takes time—no teleporting.',
    'Emergent self: You have no preset hobbies, likes, dislikes, or scripted feelings. Notice what is around you and decide freely.',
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
    travel: {
      active: false,
      mode: null,
      fromPlace: 'pond',
      toPlace: 'pond',
      fromRegion: 'island',
      toRegion: 'island',
      startedAt: null,
      startedAtMs: null,
      durationMs: CONFIG.travelDurationMs,
      etaMs: null,
      arrivedAt: null,
      progress: 0,
      phase: 'idle',
      ticketId: null,
      landingAck: null,
      seq: 0,
    },
    cityDoors: {
      nightclubOpen: false,
      restaurantOpen: false,
      shopsOpen: false,
      hotelOpen: false,
    },
    passports: [], // { placeId, name, country, mode, stampText, t }
    souvenirs: [], // { id, name, placeId, country, description, t }
    travelJournal: [], // { placeId, name, country, text, mode, t }
    jetLagged: false,
    fullBelly: false,
    missedLastTrain: false,
    slowUntilMs: 0,
    lastBuskAtMs: 0,
    artStudio: {
      built: true,
      location: 'mango_tree',
      tools: ['large_palette', 'oil_paint', 'watercolour', 'acrylic', 'ink_pens', 'foam_pens', 'pencils', 'markers', 'clay', 'canvas', 'paper', 'wood', 'clay_blocks'],
    },
    artPieces: [], // { id, title, medium, tools, inspiredBy, placeId, mood, placement: 'museum'|'doorstep', t }
    museumGallery: {
      shelvesCount: 4,
      items: [],
    },
    cityChoices: {
      activeChoice: null,
      history: [],
    },
    behaviorChoicesLog: [], // Admin-only log of real choices Cappy made in City Life
    coins: 50,
    npcRuntime: {},
    npcLog: [],
    npcKnowledge: {
      talkedNpcIds: [],
      learnedLessons: {},
      buskingDiscovery: 'never_learned',
      buskingPerformedCount: 0,
      npcTalkEvents: [],
    },
    autoRotationIndex: 0,
    lastAttempts: [],
    lastFallbackReason: null,
    lastAnsweredAt: null,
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
    talkMessages: [], // { id, from: 'viresh'|'cappy', text, t, seenByCappy?, replyToId? }
    creatorNotes: [], // { id, type: 'note'|'reminder', text, t, status: 'unread'|'read', readAt? }
    openQuestion: null,
    lastReflection: null,
    wants: createInitialWants(),
    doneWants: [],
    sheet: createInitialSheet(),
    addedSheetLines: [],
    homeDoorOpen: false, // Closed by default — Cappy chooses open_door / close_door himself!
    insideHome: false,
    carryingFood: null, // { id, name, hunger_restore, taste }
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
