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
  | 'lookout';

export type WorldPlaceId = CoreWorldPlaceId | (string & {});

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
  pendingProposal?: WorldProposalData | null;
}

export interface WorldPlaceDef {
  id: CoreWorldPlaceId;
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
}

export const WATER_LEVEL = 0.08;
export const WORLD_BOUND_RADIUS = 27.5;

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
    label: 'Music Corner',
    purpose: 'Tap rhythms on hand drum & steel pan beneath palm thatch',
    x: 12.5,
    z: 12.2,
    spotX: 10.2,
    spotZ: 10.6,
    camDist: 10.5,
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
];

export const WORLD_PLACE_MAP: Record<CoreWorldPlaceId, WorldPlaceDef> = Object.fromEntries(
  WORLD_PLACE_LIST.map((p) => [p.id, p])
) as Record<CoreWorldPlaceId, WorldPlaceDef>;

export function toWorldPlaceId(raw?: string | null, customPlaces?: DynamicPlaceData[]): WorldPlaceId {
  if (!raw) return 'pond';
  if (raw in WORLD_PLACE_MAP) return raw as CoreWorldPlaceId;
  if (customPlaces?.some((p) => p.id === raw)) return raw;
  const legacy: Record<string, CoreWorldPlaceId> = {
    beach: 'lido_beach',
    doubles_stand: 'food_court',
    codex_temple: 'lookout',
    cliff: 'lookout',
    train_station: 'boat_dock',
    pier: 'boat_dock',
    palm_grove: 'mango_tree',
    arcade: 'gazebo',
    gym: 'barrel_den',
  };
  return legacy[raw] || 'pond';
}

export function resolveWorldPlace(
  id: string,
  customPlaces?: DynamicPlaceData[]
): WorldPlaceDef {
  if (id in WORLD_PLACE_MAP) return WORLD_PLACE_MAP[id as CoreWorldPlaceId];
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
    [12.5, 12.2, 4.2, 0.42],  // music_corner
    [9.0, 2.8, 4.0, 0.42],    // garden
  ];
  for (const [fx, fz, rad, targetY] of flattenSpots) {
    const d = Math.hypot(x - fx, z - fz);
    if (d < rad + 2.5) {
      const w = 1 - smoothstep(rad * 0.55, rad + 2.5, d);
      h = h * (1 - w) + targetY * w;
    }
  }

  // Elevated grassy Cliff bluff on the north side (moai coastal lookout)
  const lookoutDist = Math.hypot(x * 0.85, z + 18.8);
  if (lookoutDist < 10.5) {
    const w = 1 - smoothstep(2.8, 10.5, lookoutDist);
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

  // Central carved freshwater Pond / courtyard lagoon pool basin
  const pd = Math.hypot(x / 5.1, z / 4.2);
  if (pd < 1.38) {
    const basin = 1 - smoothstep(0.55, 1.38, pd);
    const pondBed = -0.58;
    h = h * (1 - basin) + pondBed * basin;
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

/** Safe walking surface height (floats smoothly at water level inside pond/shallows) */
export function getSupportHeight(x: number, z: number): number {
  const ground = getTerrainHeight(x, z);
  return Math.max(ground, WATER_LEVEL);
}

/** Ground height strictly for Cappy: slightly submerged when swimming in pond/beach! */
export function getCappySupportHeight(x: number, z: number): { y: number; inWater: boolean } {
  const ground = getTerrainHeight(x, z);
  const onPierWalk = x >= 14.4 && x <= 25.4 && z >= -9.2 && z <= -6.4;
  const onPierPavilion = Math.hypot(x - 24.4, z + 7.8) <= 2.4;
  if (!onPierWalk && !onPierPavilion && ground < WATER_LEVEL - 0.14) {
    // Buoyant capybara swim waterline: only top of back, head, eyes, nose & tiny ears above water
    return { y: WATER_LEVEL - 0.56, inWater: true };
  }
  return { y: ground, inWater: false };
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
  extraBoundRadius = 0
): { x: number; z: number; hit: boolean } {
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

    // Natural perimeter fence / ocean boundary (grows cleanly when Cappy expands the map!)
    const r = Math.hypot(nx, nz);
    const maxR = WORLD_BOUND_RADIUS + extraBoundRadius - radius;
    if (r > maxR) {
      hit = true;
      const scale = maxR / r;
      nx *= scale;
      nz *= scale;
    }

    if (enforceShoreline) {
      const coastCurve = 18.8 + Math.sin(nz * 0.14) * 1.45;
      const onPierWalk = nx >= 14.2 && nx <= 25.2 && nz >= -9.0 && nz <= -6.6;
      const onPierPavilion = Math.hypot(nx - 24.4, nz + 7.8) <= 2.2;
      if (!onPierWalk && !onPierPavilion && nx > coastCurve + 2.8 + extraBoundRadius * 0.45) {
        hit = true;
        nx = coastCurve + 2.8 + extraBoundRadius * 0.45;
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
