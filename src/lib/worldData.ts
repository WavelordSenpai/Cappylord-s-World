// ============================================================================
// CAPPYLORD — src/lib/worldData.ts
// Single source of truth for all 12 real world places, continuous terrain
// heightfield, water mask, and capsule/circle + AABB collision physics.
// ============================================================================

export type CoreWorldPlaceId =
  | 'pond'
  | 'lido_beach'
  | 'market'
  | 'food_court'
  | 'mango_tree'
  | 'library'
  | 'gazebo'
  | 'barrel_den'
  | 'music_corner'
  | 'garden'
  | 'boat_dock'
  | 'lookout'
  | 'home';

export type TravelPlaceId =
  | 'city_streets'
  | 'city_shops'
  | 'city_cafe'
  | 'city_restaurant'
  | 'city_nightclub'
  | 'city_taxi'
  | 'city_street_food'
  | 'city_photo_booth'
  | 'city_busker'
  | 'city_souvenir_shop'
  | 'city_hotel'
  | 'costa_azul'
  | 'andes_ridge'
  | 'frosthaven';

export type TravelMode = 'boat' | 'plane' | 'train';
export type WorldRegion = 'island' | 'city' | 'beach_country' | 'mountain_country' | 'snow_country';

export type WorldPlaceId = CoreWorldPlaceId | TravelPlaceId | (string & {});

export interface DynamicPlaceData {
  id: string;
  name: string;
  description?: string;
  connectsTo?: string;
  connectsToName?: string;
  x: number;
  z: number;
  spotX?: number;
  spotZ?: number;
  objects?: string[];
  terrain?: string;
  createdAt?: string;
  createdDate?: string;
}

export interface DynamicThingData {
  id: string;
  type: 'thing' | 'tree' | 'decor' | 'food';
  kind: string;
  name?: string;
  placeId?: string;
  x: number;
  z: number;
  y?: number;
  groundY?: number;
  height?: number;
  propped?: boolean;
  rotation?: number;
  scale?: number;
  description?: string;
  createdAt?: string;
}

export interface DynamicPathData {
  id: string;
  from: string;
  to: string;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  createdAt?: string;
}

export interface WorldExpansions {
  north: number;
  east: number;
  south: number;
  west: number;
}

export interface WorldProposalData {
  id: string;
  tool: 'create_place' | 'expand_map';
  name?: string;
  description?: string;
  connects_to?: string;
  direction?: string;
  size?: string;
  terrain?: string;
  question: string;
  status: 'pending' | 'approved';
  createdAt?: string;
}

export interface WorldSnapshotData {
  totalPlaces?: number;
  corePlaces?: number;
  customPlacesCount?: number;
  totalThings?: number;
  pathsCount?: number;
  mapSize?: { width: number; height: number };
  mapLabel?: string;
  places?: DynamicPlaceData[];
  customPlaces?: DynamicPlaceData[];
  things?: DynamicThingData[];
  paths?: DynamicPathData[];
  expansions?: WorldExpansions;
  expansionHistory?: Array<{
    id: string;
    direction: string;
    size: string;
    terrain: string;
    delta: number;
    createdDate?: string;
  }>;
  memoriesCount?: number;
  memories?: Array<{ t?: string; place?: string; note: string }>;
  vocabulary?: Array<{ word: string; meaning?: string; t?: string }>;
  foods?: Record<
    string,
    {
      id: string;
      name: string;
      place: string;
      x: number;
      z: number;
      amount: number;
      maxAmount: number;
      hunger_restore?: number;
      taste?: string;
    }
  >;
  pendingProposal?: WorldProposalData | null;
}

export interface FoodSummaryCounts {
  mangoes: number;
  coconuts: number;
  gardenReady: number;
  melonPatch: number;
  homeBowl: number;
  grass?: number;
}

export interface WorldPlaceDef {
  id: CoreWorldPlaceId | TravelPlaceId;
  label: string;
  purpose: string;
  x: number;
  z: number;
  /** Offset spot where Cappy stands/rests/eats when visiting */
  spotX: number;
  spotZ: number;
  /** Optional alternate spot inside water for floating/swimming */
  waterX?: number;
  waterZ?: number;
  /** Camera inspect distance */
  camDist: number;
  region?: WorldRegion;
  country?: string;
  travelModes?: TravelMode[];
  defaultMode?: TravelMode;
}

export const WATER_LEVEL = 0.08;
export const POND_BED_Y = -0.42; // Max 0.50m water depth (WATER_LEVEL - POND_BED_Y)
export const WORLD_BOUND_RADIUS = 27.5;
export const MAX_STEP_UP = 0.35;
export const MAX_SAFE_DROP = 1.0;

export interface PondExitRamp {
  id: 'north' | 'south' | 'east' | 'west';
  label: string;
  innerX: number;
  innerZ: number;
  bankX: number;
  bankZ: number;
}

export const POND_EXIT_RAMPS: PondExitRamp[] = [
  { id: 'north', label: 'North exit', innerX: 0, innerZ: -2.4, bankX: 0, bankZ: -5.4 },
  { id: 'south', label: 'South exit', innerX: 0, innerZ: 2.4, bankX: 0, bankZ: 5.4 },
  { id: 'east', label: 'East exit', innerX: 3.1, innerZ: 0, bankX: 6.1, bankZ: 0 },
  { id: 'west', label: 'West exit', innerX: -3.1, innerZ: 0, bankX: -6.1, bankZ: 0 },
];

export const WORLD_PLACE_LIST: WorldPlaceDef[] = [
  {
    id: 'pond',
    label: 'Pond',
    purpose: 'Swim in the courtyard emerald pool & nap by the teak deck',
    x: 0,
    z: 0,
    spotX: -4.2,
    spotZ: 3.4,
    waterX: 0.2,
    waterZ: 0.3,
    camDist: 10.5,
  },
  {
    id: 'boat_dock',
    label: 'Pier',
    purpose: 'Walk the teak boardwalk & watch turquoise lagoon water',
    x: 19.6,
    z: -7.8,
    spotX: 21.8,
    spotZ: -7.8,
    waterX: 22.8,
    waterZ: -4.8,
    camDist: 12.0,
  },
  {
    id: 'gazebo',
    label: 'Gazebo',
    purpose: 'Evening chill by the firepit under stained glass & thatch',
    x: 9.8,
    z: -12.6,
    spotX: 8.1,
    spotZ: -10.2,
    camDist: 10.8,
  },
  {
    id: 'barrel_den',
    label: 'Barrel Den',
    purpose: 'Cozy nap on tropical cushions inside the lantern-lit barrel',
    x: -9.5,
    z: -12.8,
    spotX: -8.6,
    spotZ: -10.2,
    camDist: 9.8,
  },
  {
    id: 'library',
    label: 'Outdoor Library',
    purpose: 'Calm read & loaf on beanbags beneath trees and glass roof',
    x: -16.4,
    z: -4.4,
    spotX: -14.2,
    spotZ: -2.4,
    camDist: 11.2,
  },
  {
    id: 'mango_tree',
    label: 'Palm Grove',
    purpose: 'Snack on mangoes & cool off in leaning coconut palm shade',
    x: -12.0,
    z: 3.8,
    spotX: -9.8,
    spotZ: 4.5,
    camDist: 10.8,
  },
  {
    id: 'lido_beach',
    label: 'Beach',
    purpose: 'Walk warm coral sand & float in gentle turquoise surf',
    x: 19.0,
    z: 3.5,
    spotX: 17.2,
    spotZ: 3.5,
    waterX: 21.8,
    waterZ: 3.6,
    camDist: 11.0,
  },
  {
    id: 'lookout',
    label: 'Cliff',
    purpose: 'Watch the Pacific horizon beside volcanic-stone moai statues',
    x: 0.0,
    z: -18.5,
    spotX: 0.0,
    spotZ: -16.6,
    camDist: 12.2,
  },
  {
    id: 'market',
    label: 'Market',
    purpose: 'Pick fresh tropical fruit under thatched teak stalls',
    x: 1.8,
    z: 14.5,
    spotX: 1.8,
    spotZ: 12.1,
    camDist: 10.2,
  },
  {
    id: 'food_court',
    label: 'Food Court',
    purpose: 'Enjoy warm island meals under the thatched dining pavilion',
    x: -9.0,
    z: 12.5,
    spotX: -7.5,
    spotZ: 10.6,
    camDist: 10.5,
  },
  {
    id: 'music_corner',
    label: 'Music Studio',
    purpose: 'Play Piano (88 keys), Steel Pan, Violin, Hang Drum, Guitar & Mic under warm studio lights',
    x: 12.5,
    z: 12.2,
    spotX: 10.2,
    spotZ: 10.6,
    camDist: 11.4,
  },
  {
    id: 'garden',
    label: 'Garden',
    purpose: 'Smell hibiscus, ferns & herbs framed in warm island teak',
    x: 9.0,
    z: 2.8,
    spotX: 7.2,
    spotZ: 1.5,
    camDist: 9.8,
  },
  {
    id: 'home',
    label: 'Home',
    purpose: 'Spacious Polynesian teak house overlooking the Pond with wide hinged door & bed',
    x: -0.8,
    z: -10.4,
    spotX: -0.8,
    spotZ: -10.2,
    camDist: 10.6,
  },
];

export const TRAVEL_PLACE_LIST: WorldPlaceDef[] = [
  {
    id: 'city_streets',
    label: 'City Streets',
    purpose: 'Stroll lit boulevards, crosswalks, circling yellow taxis & the central plaza fountain',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 0,
    z: 2.5,
    spotX: 0,
    spotZ: 2.6,
    camDist: 12.2,
  },
  {
    id: 'city_shops',
    label: 'City Shops',
    purpose: 'Push open Marina Boutique doors, browse bright windows & meet Shopkeeper Priya',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: -11.5,
    z: -4.5,
    spotX: -10.8,
    spotZ: -3.2,
    camDist: 11.4,
  },
  {
    id: 'city_cafe',
    label: 'City Cafe',
    purpose: 'Relax under striped terrace parasols with warm pastries & soft acoustic melodies',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 11.5,
    z: -4.5,
    spotX: 10.6,
    spotZ: -2.0,
    camDist: 11.0,
  },
  {
    id: 'city_restaurant',
    label: 'Harbour Bistro',
    purpose: 'Open the bistro door, dine under warm pendant lamps & meet Chef Elena',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['boat', 'plane', 'train'],
    defaultMode: 'boat',
    x: 11.5,
    z: 9.5,
    spotX: 11.2,
    spotZ: 7.4,
    camDist: 11.6,
  },
  {
    id: 'city_nightclub',
    label: 'Club Tide Nightclub',
    purpose: 'Push open Club Tide double doors, dance under the mirror ball & hear DJ Nova',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['plane', 'boat', 'train'],
    defaultMode: 'plane',
    x: -11.5,
    z: 9.5,
    spotX: -11.5,
    spotZ: 7.4,
    camDist: 12.0,
  },
  {
    id: 'city_taxi',
    label: 'Taxi Stand',
    purpose: 'Hail a yellow cab around City Life Island & chat with Taxi Driver Sam',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 0,
    z: 12.5,
    spotX: 0,
    spotZ: 11.8,
    camDist: 11.6,
  },
  {
    id: 'city_street_food',
    label: 'Street Food Stall',
    purpose: 'Warm grilled snacks & lantern-lit stools by the central plaza',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: -4.8,
    z: 10.6,
    spotX: -4.8,
    spotZ: 9.0,
    camDist: 9.6,
  },
  {
    id: 'city_photo_booth',
    label: 'Photo Booth',
    purpose: 'Retro striped booth beside the plaza for fun snapshot strips',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 4.8,
    z: 10.6,
    spotX: 4.8,
    spotZ: 9.0,
    camDist: 9.6,
  },
  {
    id: 'city_busker',
    label: 'Busker Corner',
    purpose: 'Live acoustic guitar & warm string lights on the promenade',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 0,
    z: -2.2,
    spotX: 0,
    spotZ: -0.4,
    camDist: 10.0,
  },
  {
    id: 'city_souvenir_shop',
    label: 'Souvenir Shop',
    purpose: 'Browse postcards, keepsakes & snow globes on the north row',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: -1.6,
    z: -9.2,
    spotX: -1.6,
    spotZ: -5.4,
    camDist: 10.2,
  },
  {
    id: 'city_hotel',
    label: 'Harbour Hotel',
    purpose: 'Boutique overnight hotel with lit windows & hinged lobby door',
    region: 'city',
    country: 'City Life Island',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 4.2,
    z: -9.6,
    spotX: 4.2,
    spotZ: -5.4,
    camDist: 11.4,
  },
  {
    id: 'costa_azul',
    label: 'Costa Azul',
    purpose: 'Sunny beach country with turquoise surf, cabanas & sunset firepit',
    region: 'beach_country',
    country: 'Costa Azul',
    travelModes: ['boat', 'plane', 'train'],
    defaultMode: 'boat',
    x: 0,
    z: 2.0,
    spotX: 0,
    spotZ: 3.5,
    camDist: 13.8,
  },
  {
    id: 'andes_ridge',
    label: 'Andes Ridge',
    purpose: 'Crisp mountain country with pine peaks, creek bridge & timber lodge',
    region: 'mountain_country',
    country: 'Andes Ridge',
    travelModes: ['train', 'plane', 'boat'],
    defaultMode: 'train',
    x: 0,
    z: 2.0,
    spotX: 0,
    spotZ: 4.0,
    camDist: 14.5,
  },
  {
    id: 'frosthaven',
    label: 'Frosthaven',
    purpose: 'Snowy village with falling snow, frozen pond, cabins & snowman',
    region: 'snow_country',
    country: 'Frosthaven',
    travelModes: ['plane', 'train', 'boat'],
    defaultMode: 'plane',
    x: 0,
    z: 2.0,
    spotX: 0,
    spotZ: 4.2,
    camDist: 14.0,
  },
];

export const ALL_WORLD_PLACE_LIST: WorldPlaceDef[] = [...WORLD_PLACE_LIST, ...TRAVEL_PLACE_LIST];

export const HOME_BOUNDS = {
  cx: -0.8,
  cz: -10.4,
  halfW: 3.5, // 7.0m interior width
  halfD: 2.8, // 5.6m interior depth (over 2x floor size!)
  doorX: -0.8,
  doorZ: -7.6,
  doorHalfW: 0.9, // 1.80m clear doorway width (> 1.5m)
} as const;

export function isInsideHomeBounds(x: number, z: number): boolean {
  return (
    x >= HOME_BOUNDS.cx - HOME_BOUNDS.halfW + 0.12 &&
    x <= HOME_BOUNDS.cx + HOME_BOUNDS.halfW - 0.12 &&
    z >= HOME_BOUNDS.cz - HOME_BOUNDS.halfD + 0.12 &&
    z <= HOME_BOUNDS.cz + HOME_BOUNDS.halfD - 0.12
  );
}

export type GroundType =
  | 'inside_home'
  | 'inside_barrel'
  | 'inside_library'
  | 'water'
  | 'pier'
  | 'wood_deck'
  | 'stone'
  | 'sand'
  | 'grass'
  | 'pavement'
  | 'cafe_terrace'
  | 'dance_floor'
  | 'bistro_floor'
  | 'plane_cabin'
  | 'train_car'
  | 'boat_deck';

export interface FriendStateData {
  id?: 'pico' | 'shelly' | 'milo' | 'coco' | string;
  name: string;
  species?: string;
  place: string;
  x?: number;
  z?: number;
  behavior?: 'follow' | 'wander' | 'play' | 'party' | 'rest' | 'perched_head' | 'perched_back' | string;
  perchTarget?: 'head' | 'back' | null;
  distance?: number | null;
  direction?: string | null;
  doing?: string;
  mood?: string;
}

export interface CityDoorsState {
  nightclubOpen?: boolean;
  restaurantOpen?: boolean;
  shopsOpen?: boolean;
  hotelOpen?: boolean;
}

export interface NpcAgentData {
  id: string;
  name: string;
  kind: 'human' | 'animal' | string;
  role: string;
  brainType?: string;
  location: string;
  presentNow: boolean;
  x?: number;
  z?: number;
  shirtColor?: string;
  accentColor?: string;
  lastLine?: string | null;
  loopCount?: number;
  talkedByCappy?: boolean;
  doing?: string;
}

export interface NpcDialogueLine {
  id: string;
  npcId: string;
  npcName: string;
  kind: string;
  role: string;
  location: string;
  speakerPrompt?: string;
  text: string;
  heardQuestion?: boolean;
  loopCount?: number;
  isLoopRepeat?: boolean;
  t: string;
}

export interface TravelStateData {
  active?: boolean;
  mode?: TravelMode | null;
  fromPlace?: string;
  toPlace?: string;
  fromRegion?: WorldRegion;
  toRegion?: WorldRegion;
  startedAt?: string | null;
  startedAtMs?: number | null;
  durationMs?: number;
  etaMs?: number | null;
  arrivedAt?: string | null;
  progress?: number;
  phase?: 'idle' | 'boarding' | 'en_route' | 'landing' | 'arrived' | string;
  ticketId?: string | null;
  landingAck?: string | null;
  seq?: number;
}

export interface WorldEnvData {
  trinidadTime?: string;
  displayTime?: string;
  hour?: number;
  dayPhase?: string;
  sunState?: string;
  lightLevel?: number;
  isNight?: boolean;
  isSunset?: boolean;
  isSunrise?: boolean;
  lightsOn?: boolean;
  weather?: 'sunny' | 'cloudy' | 'rain';
  tempC?: number;
  windKph?: number;
  season?: string;
  mangoSeason?: boolean;
  weatherSource?: string;
}

export interface LiveTelemetrySnapshot {
  x: number;
  z: number;
  yaw: number;
  heading: string;
  speed: number;
  groundType: GroundType;
  homeDoor: 'open' | 'closed';
  targetPlace: string;
  targetX: number;
  targetZ: number;
  distanceToTarget: number;
  passingLabel: string;
  picoX: number;
  picoZ: number;
  picoPlace: string;
  picoDoing: string;
  viewer: { active: boolean; x: number; z: number; distance: number };
  stuckEvent?: boolean;
  stuckInPond?: boolean;
  arrivedNote?: string;
}

export function yawToHeading(yawRad: number): string {
  const deg = ((((yawRad * 180) / Math.PI) % 360) + 360) % 360;
  if (deg >= 337.5 || deg < 22.5) return 'S';
  if (deg < 67.5) return 'SE';
  if (deg < 112.5) return 'E';
  if (deg < 157.5) return 'NE';
  if (deg < 202.5) return 'N';
  if (deg < 247.5) return 'NW';
  if (deg < 292.5) return 'W';
  return 'SW';
}

export function getGroundTypeAt(x: number, z: number): GroundType {
  if (
    x >= HOME_BOUNDS.cx - HOME_BOUNDS.halfW + 0.1 &&
    x <= HOME_BOUNDS.cx + HOME_BOUNDS.halfW - 0.1 &&
    z >= HOME_BOUNDS.cz - HOME_BOUNDS.halfD + 0.1 &&
    z <= HOME_BOUNDS.cz + HOME_BOUNDS.halfD - 0.1
  ) {
    return 'inside_home';
  }
  if (Math.hypot(x + 9.5, z + 12.8) <= 2.1) return 'inside_barrel';
  if (Math.hypot(x + 16.4, z + 4.4) <= 3.1) return 'inside_library';
  if ((x >= 14.4 && x <= 25.4 && z >= -9.2 && z <= -6.4) || Math.hypot(x - 24.4, z + 7.8) <= 2.4) {
    return 'pier';
  }
  if (isWaterAt(x, z)) return 'water';
  if (x >= 0.9 && x <= 4.1 && z >= 3.85 && z <= 5.75) return 'wood_deck';
  if (Math.hypot(x - 9.8, z + 12.6) <= 2.8) return 'wood_deck';
  if (Math.hypot(x + 9.0, z - 12.8) <= 2.6) return 'wood_deck';
  if (Math.hypot(x - 12.6, z - 12.4) <= 3.5) return 'wood_deck';
  if (Math.abs(x) <= 3.6 && z >= -21.2 && z <= -18.2) return 'stone';
  if (x > 13.8) return 'sand';
  return 'grass';
}

export function getGroundSpeedFactor(ground: GroundType): number {
  switch (ground) {
    case 'sand':
      return 0.72;
    case 'water':
      return 0.62;
    case 'inside_barrel':
      return 0.85;
    case 'inside_home':
      return 0.92;
    case 'stone':
      return 1.02;
    default:
      return 1.0;
  }
}

export const WORLD_PLACE_MAP: Record<CoreWorldPlaceId | TravelPlaceId, WorldPlaceDef> = Object.fromEntries(
  ALL_WORLD_PLACE_LIST.map((p) => [p.id, p])
) as Record<CoreWorldPlaceId | TravelPlaceId, WorldPlaceDef>;

export function getWorldRegionForPlace(placeId?: string | null): WorldRegion {
  if (!placeId) return 'island';
  const def = WORLD_PLACE_MAP[placeId as CoreWorldPlaceId | TravelPlaceId];
  return def?.region || 'island';
}

export function isTravelPlaceId(placeId?: string | null): boolean {
  return getWorldRegionForPlace(placeId) !== 'island';
}

export function getRegionGroundTypeAt(x: number, z: number, region: WorldRegion): GroundType {
  if (region === 'island') return getGroundTypeAt(x, z);
  if (region === 'city') {
    if (x > 6.5 && z < 0.5) return 'cafe_terrace';
    if (x < -6.5 && z > 6.2) return 'dance_floor';
    if (x > 6.5 && z > 6.2) return 'bistro_floor';
    return 'pavement';
  }
  if (region === 'beach_country') {
    return Math.hypot(x, z) > 15.8 ? 'water' : 'sand';
  }
  if (region === 'mountain_country') {
    return Math.hypot(x, z - 2) < 3.6 ? 'stone' : 'grass';
  }
  if (region === 'snow_country') {
    return Math.hypot(x + 4.5, z - 1.5) < 4.4 ? 'water' : 'stone';
  }
  return 'grass';
}

export function getRegionSupportHeight(x: number, z: number, region: WorldRegion): { y: number; inWater: boolean; surfaceY: number } {
  if (region === 'city') {
    const inFountain = Math.hypot(x, z - 7.5) <= 1.85;
    if (inFountain) return { y: 0.25, inWater: false, surfaceY: 0.45 };
    const onCafeDeck = x >= 7.5 && x <= 16.0 && z >= -6.2 && z <= -0.9;
    const onClubFloor = x >= -15.4 && x <= -7.6 && z >= 6.4 && z <= 13.6;
    const onBistroDeck = x >= 7.6 && x <= 15.4 && z >= 6.4 && z <= 13.6;
    const onEastPier = x >= 18.2 && x <= 25.4 && z >= -6.4 && z <= -3.6;
    if (onEastPier) return { y: 0.62, inWater: false, surfaceY: 0.62 };
    if (onCafeDeck || onClubFloor || onBistroDeck) return { y: 0.5, inWater: false, surfaceY: 0.5 };
    return { y: 0.44, inWater: false, surfaceY: 0.44 };
  }
  if (region === 'beach_country') {
    return { y: 0.42, inWater: false, surfaceY: 0.42 };
  }
  if (region === 'mountain_country') {
    return { y: 0.52, inWater: false, surfaceY: 0.52 };
  }
  if (region === 'snow_country') {
    return { y: 0.44, inWater: false, surfaceY: 0.44 };
  }
  return getCappySupportHeight(x, z);
}

export function toWorldPlaceId(raw?: string | null, customPlaces?: DynamicPlaceData[]): WorldPlaceId {
  if (!raw) return 'pond';
  const clean = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (clean in WORLD_PLACE_MAP) return clean as CoreWorldPlaceId | TravelPlaceId;
  if (customPlaces?.some((p) => p.id === raw)) return raw;
  const legacy: Record<string, CoreWorldPlaceId | TravelPlaceId> = {
    beach: 'lido_beach',
    doubles_stand: 'food_court',
    codex_temple: 'lookout',
    cliff: 'lookout',
    train_station: 'boat_dock',
    pier: 'boat_dock',
    palm_grove: 'mango_tree',
    arcade: 'gazebo',
    gym: 'barrel_den',
    city: 'city_streets',
    harbor_city: 'city_streets',
    city_life: 'city_streets',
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
  };
  return legacy[clean] || 'pond';
}

export function resolveWorldPlace(
  id: string,
  customPlaces?: DynamicPlaceData[]
): WorldPlaceDef {
  if (id in WORLD_PLACE_MAP) return WORLD_PLACE_MAP[id as CoreWorldPlaceId | TravelPlaceId];
  const custom = customPlaces?.find((p) => p.id === id);
  if (custom) {
    return {
      id: custom.id as CoreWorldPlaceId,
      label: custom.name,
      purpose: custom.description || 'Created by CAPPYLORD',
      x: custom.x,
      z: custom.z,
      spotX: custom.spotX ?? custom.x + 1.4,
      spotZ: custom.spotZ ?? custom.z + 1.5,
      camDist: 10.2,
    };
  }
  return WORLD_PLACE_MAP.pond;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Exact continuous heightfield used by terrain vertices, prop placement,
 * Cappy's capsule grounding, and the first-person player camera.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Gentle rolling tropical meadow base
  let h =
    0.42 +
    Math.sin(x * 0.095 + 0.5) * 0.14 +
    Math.cos(z * 0.085 - 0.3) * 0.12 +
    Math.sin((x + z) * 0.06) * 0.07;

  // Flatten around central hub & island pavilions so props sit flush with zero wobble
  const flattenSpots: Array<[number, number, number, number]> = [
    [1.8, 14.5, 4.8, 0.42],   // market
    [-9.0, 12.5, 4.6, 0.42],  // food_court
    [-12.0, 3.8, 4.4, 0.42],  // palm_grove (mango_tree)
    [-16.4, -4.4, 5.2, 0.45], // outdoor library
    [9.8, -12.6, 4.8, 0.45],  // stained-glass gazebo
    [-9.5, -12.8, 4.4, 0.45], // barrel_den
    [12.5, 12.2, 5.2, 0.42],  // music_studio
    [9.0, 2.8, 4.0, 0.42],    // garden
    [-0.8, -10.4, 6.2, 0.44], // Expanded spacious Home overlooking Pond
  ];
  for (const [fx, fz, rad, targetY] of flattenSpots) {
    const d = Math.hypot(x - fx, z - fz);
    if (d < rad + 2.5) {
      const w = 1 - smoothstep(rad * 0.55, rad + 2.5, d);
      h = h * (1 - w) + targetY * w;
    }
  }

  // Elevated grassy Cliff bluff on the north side (begins north of Home backyard at z < -13.0)
  const lookoutDist = Math.hypot(x * 0.85, z + 19.2);
  if (lookoutDist < 6.4) {
    const w = 1 - smoothstep(2.0, 6.4, lookoutDist);
    h += w * 1.95;
  }

  // Distant lush island foothills beyond playable perimeter so world never floats in void
  const edgeR = Math.hypot(x, z);
  if (edgeR > 25 && x < 16) {
    const westBias = smoothstep(16, -2, x);
    const hillWave = 0.65 + 0.35 * Math.sin(Math.atan2(z, x) * 5.0 + 1.2);
    h += smoothstep(25, 46, edgeR) * 8.5 * westBias * hillWave;
  }

  // East turquoise lagoon shoreline (slopes cleanly below sea level for x > 18.6)
  const coastCurve = 18.8 + Math.sin(z * 0.14) * 1.45;
  if (x > coastCurve - 5.2) {
    const shoreT = smoothstep(coastCurve - 5.2, coastCurve + 4.8, x);
    h = h * (1 - shoreT) + -0.85 * shoreT;
  }

  // Central carved shallow Pond bowl (max water depth 0.50m) with gentle N/S/E/W exit ramps
  const pd = Math.hypot(x / 5.2, z / 4.3);
  if (pd < 1.56) {
    const basin = 1 - smoothstep(0.32, 1.56, pd);
    h = h * (1 - basin) + POND_BED_Y * basin;
  }

  // 4 gentle Pond exit ramps (North, South, East, West — ~9° smooth slope from shallow water onto grass)
  for (const ramp of POND_EXIT_RAMPS) {
    const rdx = ramp.bankX - ramp.innerX;
    const rdz = ramp.bankZ - ramp.innerZ;
    const lenSq = rdx * rdx + rdz * rdz;
    const tProj = Math.max(0, Math.min(1, ((x - ramp.innerX) * rdx + (z - ramp.innerZ) * rdz) / lenSq));
    const closestX = ramp.innerX + rdx * tProj;
    const closestZ = ramp.innerZ + rdz * tProj;
    const perpDist = Math.hypot(x - closestX, z - closestZ);
    const halfWidth = 1.35;
    if (perpDist < halfWidth) {
      const rampH = POND_BED_Y + smoothstep(0.0, 1.0, tProj) * (0.42 - POND_BED_Y);
      const latBlend = (1 - smoothstep(0.45, halfWidth, perpDist)) * Math.sin(Math.min(1, Math.max(0.08, tProj)) * Math.PI * 0.85);
      h = Math.max(h, h * (1 - latBlend) + rampH * latBlend);
    }
  }

  // Wooden Polynesian Pier boardwalk & pavilion deck override
  const onPierWalk = x >= 14.4 && x <= 25.4 && z >= -9.2 && z <= -6.4;
  const onPierPavilion = Math.hypot(x - 24.4, z + 7.8) <= 2.4;
  if (onPierWalk || onPierPavilion) {
    h = Math.max(h, 0.56);
  }

  return h;
}

/** True when coordinate is inside the pond basin or turquoise lagoon water */
export function isWaterAt(x: number, z: number): boolean {
  const onPierWalk = x >= 14.4 && x <= 25.4 && z >= -9.2 && z <= -6.4;
  const onPierPavilion = Math.hypot(x - 24.4, z + 7.8) <= 2.4;
  if (onPierWalk || onPierPavilion) return false;
  return getTerrainHeight(x, z) < WATER_LEVEL - 0.04;
}

function normalizeExpansions(exp?: WorldExpansions | number): WorldExpansions {
  if (!exp) return { north: 0, east: 0, south: 0, west: 0 };
  if (typeof exp === 'number') {
    const v = Math.max(0, Math.min(60, exp));
    return { north: v, east: v, south: v, west: v };
  }
  return {
    north: Math.max(0, Math.min(60, Number(exp.north) || 0)),
    east: Math.max(0, Math.min(60, Number(exp.east) || 0)),
    south: Math.max(0, Math.min(60, Number(exp.south) || 0)),
    west: Math.max(0, Math.min(60, Number(exp.west) || 0)),
  };
}

/**
 * Computes sculpted, continuous ground height on expanded N/E/S/W strips
 * matching getTerrainHeight exactly along the inner seam.
 */
export function resolveExpansionTerrainHeight(
  x: number,
  z: number,
  expansions?: WorldExpansions | null
): number {
  const baseH = getTerrainHeight(x, z);
  if (!expansions) return baseH;
  const exp = normalizeExpansions(expansions);
  let h = baseH;

  // North expansion (-Z)
  if (exp.north > 0 && z < -22) {
    const depth = exp.north * 0.75 + 6;
    const seamT = smoothstep(-22, -26.5, z);
    const farEdge = -(27.5 + depth);
    const rimT = 1 - smoothstep(farEdge + 5.5, farEdge, z);
    const latSpread = 20 + exp.north * 0.45;
    const latT = 1 - smoothstep(latSpread * 0.65, latSpread + 6, Math.abs(x));
    const relief =
      1.15 +
      Math.sin(x * 0.14 + z * 0.08) * 0.55 +
      Math.cos(z * 0.17 - x * 0.09) * 0.38;
    const blend = seamT * latT;
    const sculpted = (baseH * (1 - rimT * 0.35) + relief * 0.55) * rimT + -0.55 * (1 - rimT);
    h = Math.max(h, h * (1 - blend) + Math.max(baseH, sculpted) * blend);
  }

  // South expansion (+Z)
  if (exp.south > 0 && z > 22) {
    const depth = exp.south * 0.75 + 6;
    const seamT = smoothstep(22, 26.5, z);
    const farEdge = 27.5 + depth;
    const rimT = 1 - smoothstep(farEdge - 5.5, farEdge, z);
    const latSpread = 20 + exp.south * 0.45;
    const latT = 1 - smoothstep(latSpread * 0.65, latSpread + 6, Math.abs(x));
    const relief =
      0.85 +
      Math.sin(x * 0.13 - z * 0.11) * 0.42 +
      Math.cos(z * 0.15 + x * 0.07) * 0.32;
    const blend = seamT * latT;
    const sculpted = (baseH * (1 - rimT * 0.25) + relief * 0.45) * rimT + -0.55 * (1 - rimT);
    h = Math.max(h, h * (1 - blend) + Math.max(baseH, sculpted) * blend);
  }

  // West expansion (-X)
  if (exp.west > 0 && x < -22) {
    const depth = exp.west * 0.75 + 6;
    const seamT = smoothstep(-22, -26.5, x);
    const farEdge = -(27.5 + depth);
    const rimT = 1 - smoothstep(farEdge + 5.5, farEdge, x);
    const latSpread = 20 + exp.west * 0.45;
    const latT = 1 - smoothstep(latSpread * 0.65, latSpread + 6, Math.abs(z));
    const relief =
      1.25 +
      Math.sin(z * 0.14 + x * 0.09) * 0.52 +
      Math.cos(x * 0.12 - z * 0.08) * 0.36;
    const blend = seamT * latT;
    const sculpted = (baseH * (1 - rimT * 0.35) + relief * 0.5) * rimT + -0.55 * (1 - rimT);
    h = Math.max(h, h * (1 - blend) + Math.max(baseH, sculpted) * blend);
  }

  // East expansion (+X): sculpted sandy cay rising cleanly from the lagoon
  if (exp.east > 0 && x > 18) {
    const depth = exp.east * 0.75 + 5;
    const seamT = smoothstep(18, 22.5, x);
    const farEdge = 25.5 + depth;
    const rimT = 1 - smoothstep(farEdge - 4.8, farEdge, x);
    const latSpread = 16 + exp.east * 0.4;
    const latT = 1 - smoothstep(latSpread * 0.58, latSpread + 5, Math.abs(z));
    const dune = 0.52 + Math.sin(x * 0.18 + z * 0.16) * 0.18 + Math.cos(z * 0.22) * 0.1;
    const blend = seamT * latT;
    const sculpted = dune * rimT + -0.78 * (1 - rimT);
    h = Math.max(h, h * (1 - blend) + sculpted * blend);
  }

  return h;
}

/** Walkable raised decks, floors, porch steps & mats (all <= 0.35m step-up per tier) */
export function getWalkablePlatformHeight(x: number, z: number): number | null {
  let top: number | null = null;
  const raise = (val: number) => {
    top = top === null ? val : Math.max(top, val);
  };

  // Spacious Home teak foundation & front porch + wide front porch step (smooth <= 0.10m rise)
  const homeBaseY = getTerrainHeight(HOME_BOUNDS.cx, HOME_BOUNDS.cz);
  if (x >= HOME_BOUNDS.cx - 3.7 && x <= HOME_BOUNDS.cx + 3.7 && z >= HOME_BOUNDS.cz - 2.95 && z <= HOME_BOUNDS.cz + 3.7) {
    raise(homeBaseY + 0.2);
  }
  if (x >= HOME_BOUNDS.cx - 1.5 && x <= HOME_BOUNDS.cx + 1.5 && z >= HOME_BOUNDS.cz + 3.65 && z <= HOME_BOUNDS.cz + 4.35) {
    raise(homeBaseY + 0.1);
  }

  // Pond sleeping mat
  if (Math.hypot(x + 5.6, z - 2.6) <= 0.92) {
    raise(getTerrainHeight(-5.6, 2.6) + 0.11);
  }

  // Pond teak sun deck (positioned cleanly east of South exit ramp so (0, 4.7) stays wide open)
  if (x >= 0.9 && x <= 4.1 && z >= 3.85 && z <= 5.75) {
    raise(getTerrainHeight(2.5, 4.8) + 0.16);
  }

  // Gazebo cylindrical teak floor
  if (Math.hypot(x - 9.8, z + 12.6) <= 2.9) {
    raise(getTerrainHeight(9.8, -12.6) + 0.22);
  }

  // Barrel Den inner teak floor (rotated 0.4 rad)
  {
    const dx = x + 9.5;
    const dz = z + 12.8;
    const c = Math.cos(-0.4);
    const s = Math.sin(-0.4);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) <= 1.44 && Math.abs(lz) <= 1.16) {
      raise(getTerrainHeight(-9.5, -12.8) + 0.21);
    }
  }

  // Outdoor Library stone floor (rotated 0.45 rad)
  {
    const dx = x + 16.4;
    const dz = z + 4.4;
    const c = Math.cos(-0.45);
    const s = Math.sin(-0.45);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) <= 3.22 && Math.abs(lz) <= 2.62) {
      raise(getTerrainHeight(-16.4, -4.4) + 0.14);
    }
  }

  // Food Court thatched dining deck
  if (x >= -11.8 && x <= -6.2 && z >= 10.6 && z <= 15.0) {
    raise(getTerrainHeight(-9.0, 12.8) + 0.18);
  }

  // Music Studio veranda deck (rotated -0.55 rad, 6.2m x 5.0m)
  {
    const dx = x - 12.6;
    const dz = z - 12.4;
    const c = Math.cos(0.55);
    const s = Math.sin(0.55);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) <= 3.12 && Math.abs(lz) <= 2.52) {
      raise(getTerrainHeight(12.6, 12.4) + 0.16);
    }
  }

  // Cliff Moai stone platform step
  if (Math.abs(x) <= 3.45 && z >= -21.2 && z <= -18.55) {
    raise(getTerrainHeight(0, -18.8) + 0.32);
  }

  // Pier boardwalk & circular pavilion
  const onPierWalk = x >= 14.4 && x <= 25.4 && z >= -9.2 && z <= -6.4;
  const onPierPavilion = Math.hypot(x - 24.4, z + 7.8) <= 2.4;
  if (onPierWalk || onPierPavilion) {
    raise(0.68);
  }

  return top;
}

/** Combined dry ground or raised platform height under (x, z) */
export function getWalkableSurfaceHeight(x: number, z: number, expansions?: WorldExpansions | null): number {
  const ground = expansions ? resolveExpansionTerrainHeight(x, z, expansions) : getTerrainHeight(x, z);
  const plat = getWalkablePlatformHeight(x, z);
  return plat !== null ? Math.max(ground, plat) : ground;
}

/** Safe walking surface height (floats smoothly at water level inside pond/shallows) */
export function getSupportHeight(x: number, z: number, expansions?: WorldExpansions | null): number {
  const surf = getWalkableSurfaceHeight(x, z, expansions);
  return Math.max(surf, WATER_LEVEL);
}

/** Ground height strictly for Cappy: follows sloped pond bowl & exit ramps smoothly with ZERO rim wall */
export function getCappySupportHeight(
  x: number,
  z: number,
  expansions?: WorldExpansions | null
): { y: number; inWater: boolean; surfaceY: number } {
  const surf = getWalkableSurfaceHeight(x, z, expansions);
  const onPierWalk = x >= 14.4 && x <= 25.4 && z >= -9.2 && z <= -6.4;
  const onPierPavilion = Math.hypot(x - 24.4, z + 7.8) <= 2.4;
  const inWater = !onPierWalk && !onPierPavilion && surf < WATER_LEVEL - 0.1;
  if (inWater) {
    // Buoyant capybara swim depth max ~0.44m under waterline; gently touches ramp/slope as water shallows
    // Keep surfaceY = surf so exiting up ANY gentle Pond slope or exit ramp never hits an invisible step wall!
    const swimY = Math.max(surf, WATER_LEVEL - 0.44);
    return { y: swimY, inWater: true, surfaceY: surf };
  }
  return { y: surf, inWater: false, surfaceY: surf };
}

/**
 * Step-up / cliff guard check along step:
 *  - Allows smooth stepping up <= MAX_STEP_UP (0.35m)
 *  - Treats vertical jump > MAX_STEP_UP as impassable obstacle
 *  - Guards steep drop > MAX_SAFE_DROP (1.0m) unless sliding into shallow water
 */
export function canStepSurface(
  curSurfaceY: number,
  nextX: number,
  nextZ: number,
  expansions?: WorldExpansions | null
): { ok: boolean; reason?: 'too_high' | 'cliff_drop'; nextY: number } {
  const nextY = getWalkableSurfaceHeight(nextX, nextZ, expansions);
  const dy = nextY - curSurfaceY;
  if (dy > MAX_STEP_UP) {
    return { ok: false, reason: 'too_high', nextY };
  }
  if (curSurfaceY - nextY > MAX_SAFE_DROP && nextY < WATER_LEVEL - 0.4) {
    return { ok: false, reason: 'cliff_drop', nextY };
  }
  return { ok: true, nextY };
}

/** Samples smooth forward terrain slope angle in radians for body pitch tilting */
export function sampleSlopePitch(
  x: number,
  z: number,
  yawRad: number,
  expansions?: WorldExpansions | null
): number {
  const fx = Math.sin(yawRad) * 0.45;
  const fz = Math.cos(yawRad) * 0.45;
  const hFront = getWalkableSurfaceHeight(x + fx, z + fz, expansions);
  const hBack = getWalkableSurfaceHeight(x - fx, z - fz, expansions);
  const rawPitch = -Math.atan2(hFront - hBack, 0.9);
  return Math.max(-0.24, Math.min(0.24, rawPitch));
}

export function isPondBankSafeForPlayer(x: number, z: number): boolean {
  const coastCurve = 18.8 + Math.sin(z * 0.14) * 1.45;
  const onPierWalk = x >= 14.4 && x <= 25.4 && z >= -9.2 && z <= -6.4;
  const onPierPavilion = Math.hypot(x - 24.4, z + 7.8) <= 2.4;
  if (!onPierWalk && !onPierPavilion && x > coastCurve + 3.2) return false;
  return Math.hypot(x, z) <= WORLD_BOUND_RADIUS;
}

// ============================================================================
// Collision Registry (circles/capsules for trees/rocks/props, AABBs for walls/buildings)
// ============================================================================

export type WorldCollider =
  | { kind: 'circle'; x: number; z: number; r: number; tag?: string }
  | { kind: 'aabb'; minX: number; maxX: number; minZ: number; maxZ: number; tag?: string };

export function resolveCircleCollisions(
  x: number,
  z: number,
  radius: number,
  colliders: WorldCollider[],
  enforceShoreline = true,
  expansions: WorldExpansions | number = 0
): { x: number; z: number; hit: boolean } {
  const exp = normalizeExpansions(expansions);
  const extraNorth = Math.min(45, exp.north * 0.75);
  const extraSouth = Math.min(45, exp.south * 0.75);
  const extraWest = Math.min(45, exp.west * 0.75);
  const extraEast = Math.min(45, exp.east * 0.75);
  let nx = x;
  let nz = z;
  let hit = false;

  // Iterative projection guarantees smooth sliding without tunneling/clipping
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.kind === 'circle') {
        const dx = nx - c.x;
        const dz = nz - c.z;
        const minDist = radius + c.r;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist) {
          hit = true;
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = (minDist - dist) / dist;
            nx += dx * push;
            nz += dz * push;
          } else {
            nx += minDist;
          }
        }
      } else {
        const closestX = Math.max(c.minX, Math.min(nx, c.maxX));
        const closestZ = Math.max(c.minZ, Math.min(nz, c.maxZ));
        const dx = nx - closestX;
        const dz = nz - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius) {
          hit = true;
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = (radius - dist) / dist;
            nx += dx * push;
            nz += dz * push;
          } else {
            // Inside box: push out toward nearest edge
            const leftPen = nx - c.minX;
            const rightPen = c.maxX - nx;
            const topPen = nz - c.minZ;
            const botPen = c.maxZ - nz;
            const m = Math.min(leftPen, rightPen, topPen, botPen);
            if (m === leftPen) nx = c.minX - radius;
            else if (m === rightPen) nx = c.maxX + radius;
            else if (m === topPen) nz = c.minZ - radius;
            else nz = c.maxZ + radius;
          }
        }
      }
    }

    // Directional N/E/S/W perimeter boundary — expanding north ONLY opens north!
    const rxMax = (nx < 0 ? WORLD_BOUND_RADIUS + extraWest : WORLD_BOUND_RADIUS + extraEast) - radius;
    const rzMax = (nz < 0 ? WORLD_BOUND_RADIUS + extraNorth : WORLD_BOUND_RADIUS + extraSouth) - radius;
    const er = Math.hypot(nx / Math.max(1, rxMax), nz / Math.max(1, rzMax));
    if (er > 1) {
      hit = true;
      nx /= er;
      nz /= er;
    }

    if (enforceShoreline) {
      const coastCurve = 18.8 + Math.sin(nz * 0.14) * 1.45;
      const onPierWalk = nx >= 14.2 && nx <= 25.2 && nz >= -9.0 && nz <= -6.6;
      const onPierPavilion = Math.hypot(nx - 24.4, nz + 7.8) <= 2.2;
      const shoreLimit = coastCurve + 2.8 + extraEast;
      if (!onPierWalk && !onPierPavilion && nx > shoreLimit) {
        hit = true;
        nx = shoreLimit;
      }
    }
  }

  return { x: nx, z: nz, hit };
}

/** Check if moving slightly ahead along (dirX, dirZ) would collide with an obstacle */
export function hasObstacleAhead(
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  radius: number,
  lookDist: number,
  colliders: WorldCollider[]
): boolean {
  const tx = x + dirX * lookDist;
  const tz = z + dirZ * lookDist;
  const res = resolveCircleCollisions(tx, tz, radius, colliders, false);
  return res.hit;
}
