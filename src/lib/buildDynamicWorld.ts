// ============================================================================
// CAPPYLORD — src/lib/buildDynamicWorld.ts
// Dynamically renders Cappy's approved places, small props, planted trees,
// decor, stone paths, and map expansions in the cohesive Polynesian style,
// returning circle/AABB colliders so physics stays rock-solid.
//
// Guarantees:
//  - Every build spawns cleanly ON TOP of walkable ground/deck height
//    (Box3 bottom snapped to gy => y = ground_height + object_height / 2).
//  - Swords / blades render propped up in a stone+teak stand so shape stands out.
//  - Minimum size >= 0.40m enforced on every build.
//  - Builds <= 1 hour old get a glowing halo ring + floating "NEW: <name>" sign.
// ============================================================================

import * as THREE from 'three';
import {
  HOME_BOUNDS,
  WATER_LEVEL,
  getWalkableSurfaceHeight,
  isInsideHomeBounds,
  isWaterAt,
  resolveExpansionTerrainHeight,
  type DynamicThingData,
  type WorldCollider,
  type WorldExpansions,
  type WorldSnapshotData,
} from './worldData';

export interface DynamicWorldMaterials {
  woodMat: THREE.MeshStandardMaterial;
  darkWoodMat: THREE.MeshStandardMaterial;
  thatchMat: THREE.MeshStandardMaterial;
  trunkMat: THREE.MeshStandardMaterial;
  rockMat: THREE.MeshStandardMaterial;
  leafBrightMat: THREE.MeshStandardMaterial;
  leafDarkMat: THREE.MeshStandardMaterial;
  palmLeafMat: THREE.MeshStandardMaterial;
  ceramicMat: THREE.MeshStandardMaterial;
  stonePathMat: THREE.MeshStandardMaterial;
  lanternMat: THREE.MeshBasicMaterial;
  grassMap?: THREE.Texture;
}

const ONE_HOUR_MS = 60 * 60 * 1000;

function disposeGroup(group: THREE.Group) {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
      child.geometry?.dispose();
      const mat = child.material;
      if (mat && !Array.isArray(mat) && (mat as THREE.Material & { userData?: { dynamic?: boolean } }).userData?.dynamic) {
        mat.dispose();
      }
    } else if (child instanceof THREE.Sprite) {
      const mat = child.material;
      mat.map?.dispose();
      mat.dispose();
    }
  });
  while (group.children.length > 0) {
    group.remove(group.children[0]);
  }
}

function makeDynMat(color: number, roughness = 0.85, emissive?: number, emissiveIntensity = 0.55) {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness,
    ...(emissive !== undefined ? { emissive, emissiveIntensity } : {}),
  });
  mat.userData = { dynamic: true };
  return mat;
}

function getNewBuildExpiry(createdAt?: string): number | null {
  if (!createdAt || typeof createdAt !== 'string') return null;
  const createdMs = Date.parse(createdAt);
  if (!Number.isFinite(createdMs)) return null;
  const expiresAtMs = createdMs + ONE_HOUR_MS;
  if (Date.now() > expiresAtMs) return null;
  return expiresAtMs;
}

function createNewBuildSprite(labelText: string, expiresAtMs: number, topY: number, x: number, z: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Crisp dark rounded placard with warm gold outline
    ctx.fillStyle = 'rgba(7, 17, 29, 0.92)';
    ctx.strokeStyle = '#ffcf70';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(12, 12, canvas.width - 24, canvas.height - 24, 18);
    ctx.fill();
    ctx.stroke();

    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffcf70';
    const clean = labelText.length > 26 ? `${labelText.slice(0, 24)}..` : labelText;
    ctx.fillText(clean, canvas.width / 2, canvas.height / 2 + 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.set(x, topY, z);
  sprite.scale.set(1.55, 0.34, 1);
  sprite.renderOrder = 999;
  sprite.userData = {
    newLabelExpiresAt: expiresAtMs,
    baseY: topY,
  };
  return sprite;
}

function addNewBuildHalo(
  group: THREE.Group,
  x: number,
  gy: number,
  z: number,
  radius: number,
  topY: number,
  label: string,
  expiresAtMs: number
) {
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffcf70,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  ringMat.userData = { dynamic: true };
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(Math.max(0.28, radius * 0.82), Math.max(0.38, radius * 1.02), 28),
    ringMat
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, gy + 0.025, z);
  ring.userData = { newGlowExpiresAt: expiresAtMs };
  group.add(ring);

  const sprite = createNewBuildSprite(label, expiresAtMs, topY + 0.44, x, z);
  group.add(sprite);
}

function addSmallPalm(
  group: THREE.Group,
  x: number,
  z: number,
  scale: number,
  mats: DynamicWorldMaterials,
  exp?: WorldExpansions
) {
  const g = new THREE.Group();
  const gy = getWalkableSurfaceHeight(x, z, exp);
  g.position.set(x, gy, z);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11 * scale, 0.17 * scale, 2.5 * scale, 7),
    mats.trunkMat
  );
  trunk.position.y = 1.25 * scale;
  trunk.rotation.z = 0.12;
  trunk.castShadow = true;
  g.add(trunk);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const frond = new THREE.Mesh(
      new THREE.ConeGeometry(0.28 * scale, 1.35 * scale, 4),
      mats.palmLeafMat
    );
    frond.scale.set(0.45, 1, 1.25);
    frond.position.set(
      0.15 * scale + Math.cos(a) * 0.52 * scale,
      2.42 * scale,
      Math.sin(a) * 0.52 * scale
    );
    frond.rotation.z = -Math.PI * 0.6;
    frond.rotation.y = -a;
    frond.castShadow = true;
    g.add(frond);
  }
  group.add(g);
  return g;
}

function addSmallMangoTree(
  group: THREE.Group,
  x: number,
  z: number,
  scale: number,
  mats: DynamicWorldMaterials,
  exp?: WorldExpansions
) {
  const g = new THREE.Group();
  g.position.set(x, getWalkableSurfaceHeight(x, z, exp), z);
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16 * scale, 0.24 * scale, 1.85 * scale, 8),
    mats.trunkMat
  );
  trunk.position.y = 0.925 * scale;
  trunk.castShadow = true;
  g.add(trunk);

  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.95 * scale, 10, 8),
    mats.leafBrightMat
  );
  canopy.scale.set(1.15, 0.82, 1.15);
  canopy.position.y = 2.15 * scale;
  canopy.castShadow = true;
  g.add(canopy);

  const mangoMat = makeDynMat(0xf49b3a, 0.5);
  [[-0.4, 1.75, 0.3], [0.35, 1.82, -0.25]].forEach(([mx, my, mz]) => {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 8, 6), mangoMat);
    f.position.set(mx * scale, my * scale, mz * scale);
    g.add(f);
  });
  group.add(g);
  return g;
}

function buildShellBladeProp(mats: DynamicWorldMaterials, isNew: boolean): THREE.Group {
  const g = new THREE.Group();

  // Carved stone & dark teak display stand resting flush on ground
  const stonePedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.28, 0.14, 10),
    mats.rockMat
  );
  stonePedestal.position.y = 0.07;
  stonePedestal.castShadow = true;
  stonePedestal.receiveShadow = true;
  g.add(stonePedestal);

  const cradle = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.16, 0.18),
    mats.darkWoodMat
  );
  cradle.position.y = 0.19;
  cradle.castShadow = true;
  g.add(cradle);

  // Sword pivot angled upright (~24 deg lean) so hilt, guard & shell-blade silhouette stand out!
  const sword = new THREE.Group();
  sword.position.set(0, 0.22, 0);
  sword.rotation.z = -0.38;
  sword.rotation.y = 0.35;

  // Wrapped handle + shell pommel pointing up-left, blade pointing up-right or blade planted tip-down?
  // Planted diagonally UPWARD on its stand (pommel in cradle, gleaming blade pointing up to sky!)
  const pommel = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    makeDynMat(0xf4b6a8, 0.35, isNew ? 0xffcf70 : 0x452218, isNew ? 0.35 : 0.12)
  );
  pommel.position.y = 0.02;
  sword.add(pommel);

  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.036, 0.22, 8),
    mats.darkWoodMat
  );
  grip.position.y = 0.14;
  grip.castShadow = true;
  sword.add(grip);

  const guard = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.065, 0.095),
    makeDynMat(0xc97f4c, 0.45, isNew ? 0xffb347 : undefined, 0.28)
  );
  guard.position.y = 0.27;
  guard.castShadow = true;
  sword.add(guard);

  // Pearlescent conch-shell blade + glowing turquoise sea-edge ridge
  const bladeMat = makeDynMat(
    0xf9dfd6,
    0.28,
    isNew ? 0x5fa99c : 0x2c6e68,
    isNew ? 0.42 : 0.18
  );
  const bladeBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.64, 0.038),
    bladeMat
  );
  bladeBody.position.y = 0.61;
  bladeBody.castShadow = true;
  sword.add(bladeBody);

  const ridgeMat = makeDynMat(0x4ecdc4, 0.3, 0x3ba89e, isNew ? 0.55 : 0.25);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.62, 0.048), ridgeMat);
  ridge.position.y = 0.61;
  sword.add(ridge);

  const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.22, 4), bladeMat);
  bladeTip.rotation.y = Math.PI / 4;
  bladeTip.scale.set(1.0, 1.0, 0.42);
  bladeTip.position.y = 1.03;
  bladeTip.castShadow = true;
  sword.add(bladeTip);

  g.add(sword);
  return g;
}

function buildConchShellProp(mats: DynamicWorldMaterials, isNew: boolean): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.12, 10), mats.rockMat);
  base.position.y = 0.06;
  base.castShadow = true;
  g.add(base);

  const shellMat = makeDynMat(0xf5c8b8, 0.42, isNew ? 0xffcf70 : undefined, 0.24);
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.42, 10), shellMat);
  body.position.set(0, 0.31, 0);
  body.rotation.z = -0.35;
  body.castShadow = true;
  g.add(body);

  const lip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), makeDynMat(0xf28b82, 0.4));
  lip.scale.set(1.2, 0.85, 0.9);
  lip.position.set(0.08, 0.23, 0.06);
  g.add(lip);
  return g;
}

function resolveRenderCoords(item: DynamicThingData): { x: number; z: number } {
  let x = Number(item.x) || 0;
  let z = Number(item.z) || 0;
  // Never leave an existing Gazebo build inside the central firepit (9.8, -12.6, r=0.85)
  if (item.placeId === 'gazebo') {
    const d = Math.hypot(x - 9.8, z + 12.6);
    if (d < 1.08) {
      x = 8.85;
      z = -11.9;
    }
  }
  return { x, z };
}

export function rebuildDynamicWorld(
  group: THREE.Group,
  worldData: WorldSnapshotData | null | undefined,
  mats: DynamicWorldMaterials
): { colliders: WorldCollider[]; expansions: WorldExpansions } {
  disposeGroup(group);
  const colliders: WorldCollider[] = [];
  const zeroExp: WorldExpansions = { north: 0, east: 0, south: 0, west: 0 };
  if (!worldData) return { colliders, expansions: zeroExp };

  const exp: WorldExpansions = {
    north: Math.max(0, Math.min(60, Number(worldData.expansions?.north) || 0)),
    east: Math.max(0, Math.min(60, Number(worldData.expansions?.east) || 0)),
    south: Math.max(0, Math.min(60, Number(worldData.expansions?.south) || 0)),
    west: Math.max(0, Math.min(60, Number(worldData.expansions?.west) || 0)),
  };

  // 1. Real sculpted continuous directional terrain strips
  const history = worldData.expansionHistory || [];
  const dirTerrain: Record<keyof WorldExpansions, string> = {
    north: 'meadow',
    east: 'beach',
    south: 'meadow',
    west: 'jungle',
  };
  for (const h of history) {
    if (h.direction === 'north' || h.direction === 'east' || h.direction === 'south' || h.direction === 'west') {
      if (h.terrain) dirTerrain[h.direction] = h.terrain;
    }
  }

  const cMeadow = new THREE.Color(0x88c462);
  const cLush = new THREE.Color(0x5b9648);
  const cJungle = new THREE.Color(0x497d42);
  const cSand = new THREE.Color(0xf0d8a4);
  const cWetSand = new THREE.Color(0xcab688);
  const tmpColor = new THREE.Color();

  const buildExpansionStrip = (dir: keyof WorldExpansions, amount: number) => {
    if (amount <= 0) return;
    const depth = amount * 0.75 + 14;
    const latWidth = dir === 'east' ? 38 + amount * 0.75 : 46 + amount * 0.85;
    const isNS = dir === 'north' || dir === 'south';
    const widthX = isNS ? latWidth : depth;
    const lengthZ = isNS ? depth : latWidth;
    const segX = isNS ? 30 : 22;
    const segZ = isNS ? 22 : 30;

    const geo = new THREE.PlaneGeometry(widthX, lengthZ, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const cx =
      dir === 'east'
        ? 18 + depth * 0.5
        : dir === 'west'
        ? -(21 + depth * 0.5)
        : 0;
    const cz =
      dir === 'south'
        ? 21 + depth * 0.5
        : dir === 'north'
        ? -(21 + depth * 0.5)
        : 0;

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const biome = dirTerrain[dir];

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + cx;
      const wz = pos.getZ(i) + cz;
      const wy = resolveExpansionTerrainHeight(wx, wz, exp);
      const edgeFade =
        dir === 'north'
          ? Math.max(0, Math.min(1, (-22 - wz) / 4))
          : dir === 'south'
          ? Math.max(0, Math.min(1, (wz - 22) / 4))
          : dir === 'west'
          ? Math.max(0, Math.min(1, (-22 - wx) / 4))
          : Math.max(0, Math.min(1, (wx - 18) / 4));
      pos.setY(i, wy + edgeFade * 0.015);

      if (wy < WATER_LEVEL + 0.05) {
        tmpColor.copy(cWetSand);
      } else if (biome === 'beach' || dir === 'east' || wy < WATER_LEVEL + 0.24) {
        tmpColor.copy(cSand);
      } else if (biome === 'jungle') {
        const wave = 0.5 + 0.5 * Math.sin(wx * 0.22 + wz * 0.19);
        tmpColor.copy(cJungle).lerp(cLush, wave);
      } else {
        const wave = 0.5 + 0.5 * Math.sin(wx * 0.2) * Math.cos(wz * 0.22);
        tmpColor.copy(cLush).lerp(cMeadow, wave);
      }
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const stripMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      ...(mats.grassMap ? { map: mats.grassMap } : {}),
    });
    stripMat.userData = { dynamic: true };
    const strip = new THREE.Mesh(geo, stripMat);
    strip.position.set(cx, 0, cz);
    strip.receiveShadow = true;
    group.add(strip);

    const count = Math.min(5, Math.max(2, Math.round(amount / 5)));
    for (let k = 0; k < count; k++) {
      const u = (k + 0.5) / count - 0.5;
      const pushDist = 25.5 + amount * 0.36 + (k % 2) * 2.2;
      const px =
        dir === 'east'
          ? pushDist
          : dir === 'west'
          ? -pushDist
          : u * (16 + amount * 0.4);
      const pz =
        dir === 'south'
          ? pushDist
          : dir === 'north'
          ? -pushDist
          : u * (14 + amount * 0.35);
      const gy = resolveExpansionTerrainHeight(px, pz, exp);
      if (gy > WATER_LEVEL + 0.14) {
        addSmallPalm(group, px, pz, 0.88 + (k % 2) * 0.14, mats, exp);
        colliders.push({ kind: 'circle', x: px, z: pz, r: 0.35, tag: `exp_palm_${dir}_${k}` });
      }
    }
  };

  buildExpansionStrip('north', exp.north);
  buildExpansionStrip('east', exp.east);
  buildExpansionStrip('south', exp.south);
  buildExpansionStrip('west', exp.west);

  // 2. Custom stepping-stone walkways connecting new places
  const stepGeo = new THREE.CylinderGeometry(0.42, 0.48, 0.06, 8);
  for (const p of worldData.paths || []) {
    const dist = Math.hypot(p.toX - p.fromX, p.toZ - p.fromZ);
    const steps = Math.max(3, Math.min(20, Math.floor(dist / 1.5)));
    for (let i = 1; i < steps; i++) {
      const u = i / steps;
      const sx = THREE.MathUtils.lerp(p.fromX, p.toX, u);
      const sz = THREE.MathUtils.lerp(p.fromZ, p.toZ, u);
      if (isWaterAt(sx, sz)) continue;
      const stone = new THREE.Mesh(stepGeo, mats.stonePathMat);
      stone.position.set(sx, getWalkableSurfaceHeight(sx, sz, exp) + 0.03, sz);
      stone.receiveShadow = true;
      group.add(stone);
    }
  }

  // 3. Cappy's approved places (cohesive Polynesian thatched pavilion + bench + tree + lantern!)
  const customPlaces = worldData.places || worldData.customPlaces || [];
  for (const cp of customPlaces) {
    const gy = Math.max(0.32, getWalkableSurfaceHeight(cp.x, cp.z, exp));
    const pg = new THREE.Group();
    pg.position.set(cp.x, gy, cp.z);

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.3, 0.16, 12), mats.woodMat);
    deck.position.y = 0.08;
    deck.receiveShadow = true;
    deck.castShadow = true;
    pg.add(deck);

    [[-1.3, -1.1], [1.3, -1.1], [-1.3, 1.1], [1.3, 1.1]].forEach(([ox, oz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 2.1, 7), mats.darkWoodMat);
      post.position.set(ox, 1.12, oz);
      post.castShadow = true;
      pg.add(post);
      colliders.push({ kind: 'circle', x: cp.x + ox, z: cp.z + oz, r: 0.2, tag: `cp_post_${cp.id}` });
    });

    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.55, 1.05, 8), mats.thatchMat);
    roof.position.y = 2.65;
    roof.castShadow = true;
    pg.add(roof);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), mats.lanternMat);
    bulb.position.set(0, 2.02, 0);
    pg.add(bulb);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.36, 0.5), mats.darkWoodMat);
    bench.position.set(0, 0.34, -0.95);
    bench.castShadow = true;
    pg.add(bench);
    colliders.push({
      kind: 'aabb',
      minX: cp.x - 0.78,
      maxX: cp.x + 0.78,
      minZ: cp.z - 1.25,
      maxZ: cp.z - 0.65,
      tag: `cp_bench_${cp.id}`,
    });

    group.add(pg);

    const placeExpiry = getNewBuildExpiry(cp.createdAt);
    if (placeExpiry !== null) {
      addNewBuildHalo(group, cp.x, gy, cp.z, 2.4, gy + 3.25, `NEW: ${cp.name}`, placeExpiry);
    }

    const objStr = `${cp.name || ''} ${(cp.objects || []).join(' ')}`.toLowerCase();
    if (objStr.includes('mango')) {
      addSmallMangoTree(group, cp.x + 2.4, cp.z - 1.2, 0.96, mats, exp);
    } else {
      addSmallPalm(group, cp.x + 2.4, cp.z - 1.2, 0.96, mats, exp);
    }
    colliders.push({ kind: 'circle', x: cp.x + 2.4, z: cp.z - 1.2, r: 0.38, tag: `cp_tree_${cp.id}` });
  }

  // 4. Small props, plants, decor, swords & island dishes placed by Cappy
  const things = worldData.things || [];
  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();

  for (const item of things) {
    const { x: rx, z: rz } = resolveRenderCoords(item);
    const insideHomeItem = item.placeId === 'home' || isInsideHomeBounds(rx, rz);
    // True walkable surface height (includes Gazebo deck 0.67m, Home floor 0.64m, Pier, Library, etc.)
    const gy = Math.max(0.28, getWalkableSurfaceHeight(rx, rz, exp));
    const newExpiry = getNewBuildExpiry(item.createdAt);
    const isNew = newExpiry !== null;
    const displayName = item.name || item.kind || 'build';

    if (item.type === 'tree') {
      let treeObj: THREE.Group;
      if (item.kind === 'mango') {
        treeObj = addSmallMangoTree(group, rx, rz, 0.85, mats, exp);
      } else if (item.kind === 'hibiscus' || item.kind === 'fern') {
        treeObj = new THREE.Group();
        treeObj.position.set(rx, gy, rz);
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), mats.leafBrightMat);
        bush.scale.set(1.25, 0.82, 1.25);
        bush.position.y = 0.34;
        bush.castShadow = true;
        treeObj.add(bush);
        if (item.kind === 'hibiscus') {
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 6), makeDynMat(0xf26c7a, 0.55));
          bloom.position.set(0.14, 0.62, 0.08);
          treeObj.add(bloom);
        }
        group.add(treeObj);
      } else {
        treeObj = addSmallPalm(group, rx, rz, 0.82, mats, exp);
      }
      treeObj.userData = { thingId: item.id, item };
      colliders.push({ kind: 'circle', x: rx, z: rz, r: 0.32, tag: `dyn_tree_${item.id}` });
      if (newExpiry !== null) {
        treeObj.updateMatrixWorld(true);
        tmpBox.setFromObject(treeObj);
        addNewBuildHalo(group, rx, gy, rz, 0.6, tmpBox.max.y, `NEW: ${displayName}`, newExpiry);
      }
      continue;
    }

    const itemGroup = new THREE.Group();
    const kind = String(item.kind || 'lantern').toLowerCase();
    const itemLabel = `${kind} ${item.name || ''} ${item.description || ''}`.toLowerCase();
    const isBlade =
      kind === 'blade' ||
      kind === 'sword' ||
      /\b(sword|blade|dagger|spear|staff|paddle|oar|trident)\b/i.test(itemLabel);

    if (item.type === 'decor') {
      if (kind === 'woven_mat') {
        const matMesh = new THREE.Mesh(
          new THREE.BoxGeometry(1.15, 0.14, 0.85),
          makeDynMat(0xd6a66a, 0.92, isNew ? 0xffcf70 : undefined, 0.18)
        );
        matMesh.position.y = 0.07;
        matMesh.receiveShadow = true;
        matMesh.castShadow = true;
        itemGroup.add(matMesh);
      } else if (kind === 'pebble_ring') {
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mats.rockMat);
          pebble.scale.set(1.1, 0.95, 1.0);
          pebble.position.set(Math.cos(a) * 0.45, 0.21, Math.sin(a) * 0.45);
          pebble.castShadow = true;
          itemGroup.add(pebble);
        }
      } else {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.15, 6), mats.darkWoodMat);
        post.position.y = 0.575;
        post.castShadow = true;
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mats.lanternMat);
        orb.position.y = 1.22;
        itemGroup.add(post, orb);
      }
    } else if (isBlade) {
      // Propped-up Polynesian shell-blade / sword on carved stone & teak stand
      const bladeGroup = buildShellBladeProp(mats, isNew);
      itemGroup.add(bladeGroup);
      colliders.push({ kind: 'circle', x: rx, z: rz, r: 0.34, tag: `dyn_${item.id}` });
    } else if (kind === 'shell') {
      const shellGroup = buildConchShellProp(mats, isNew);
      itemGroup.add(shellGroup);
      colliders.push({ kind: 'circle', x: rx, z: rz, r: 0.3, tag: `dyn_${item.id}` });
    } else if (kind === 'lantern' || kind === 'torch') {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 0.72, 6), mats.darkWoodMat);
      stand.position.y = 0.36;
      stand.castShadow = true;
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mats.lanternMat);
      glow.position.y = 0.8;
      itemGroup.add(stand, glow);
      colliders.push({ kind: 'circle', x: rx, z: rz, r: 0.22, tag: `dyn_${item.id}` });
    } else if (kind === 'cushion' || kind === 'mat') {
      const cush = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.46, 0.4, 10),
        makeDynMat(0xc95f44, 0.9, isNew ? 0xffcf70 : undefined, 0.16)
      );
      cush.position.y = 0.2;
      cush.castShadow = true;
      itemGroup.add(cush);
    } else if (kind === 'bowl' || kind === 'basket' || item.type === 'food') {
      const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.24, 10), mats.woodMat);
      tray.position.y = 0.12;
      tray.castShadow = true;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.19, 0.18, 10), mats.ceramicMat);
      bowl.position.y = 0.31;
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), makeDynMat(0xf4a83a, 0.55));
      fruit.position.y = 0.42;
      itemGroup.add(tray, bowl, fruit);
    } else if (kind === 'bench' || kind === 'table') {
      const nearSideWall = insideHomeItem && Math.abs(rx - HOME_BOUNDS.cx) > 1.8;
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(kind === 'bench' ? 1.18 : 0.82, 0.44, 0.5),
        mats.woodMat
      );
      top.position.y = 0.22;
      if (nearSideWall) top.rotation.y = Math.PI / 2;
      top.castShadow = true;
      top.receiveShadow = true;
      itemGroup.add(top);
      colliders.push(
        nearSideWall
          ? {
              kind: 'aabb',
              minX: rx - 0.26,
              maxX: rx + 0.26,
              minZ: rz - 0.6,
              maxZ: rz + 0.6,
              tag: `dyn_${item.id}`,
            }
          : { kind: 'circle', x: rx, z: rz, r: 0.38, tag: `dyn_${item.id}` }
      );
    } else if (kind === 'pot' || kind === 'flower') {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.34, 8), mats.ceramicMat);
      pot.position.y = 0.17;
      pot.castShadow = true;
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), makeDynMat(0xf47a8e, 0.62));
      bloom.position.y = 0.46;
      itemGroup.add(pot, bloom);
    } else {
      const stone = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.26, 0),
        isNew ? makeDynMat(0x8896a4, 0.75, 0xffcf70, 0.2) : mats.rockMat
      );
      stone.scale.set(1.15, 0.92, 1.0);
      stone.position.y = 0.24;
      stone.castShadow = true;
      itemGroup.add(stone);
    }

    if (typeof item.rotation === 'number' && Number.isFinite(item.rotation)) {
      itemGroup.rotation.y = item.rotation;
    }
    if (typeof item.scale === 'number' && Number.isFinite(item.scale) && item.scale > 0) {
      itemGroup.scale.multiplyScalar(item.scale);
    }

    // Place at (rx, 0, rz), enforce minimum >= 0.40m size, and snap bottom flush to gy
    // so every build sits cleanly ON TOP of ground/deck (y = ground_height + height / 2)!
    itemGroup.userData = { thingId: item.id, item };
    itemGroup.position.set(rx, 0, rz);
    group.add(itemGroup);
    itemGroup.updateMatrixWorld(true);
    tmpBox.setFromObject(itemGroup);
    tmpBox.getSize(tmpSize);

    const maxExtent = Math.max(tmpSize.x, tmpSize.y, tmpSize.z, 0.01);
    const scaleXyz = Math.max(
      1,
      0.42 / maxExtent,
      tmpSize.y > 0.01 ? 0.4 / tmpSize.y : 1
    );
    if (scaleXyz > 1.001) {
      itemGroup.scale.multiplyScalar(scaleXyz);
      itemGroup.updateMatrixWorld(true);
      tmpBox.setFromObject(itemGroup);
      tmpBox.getSize(tmpSize);
    }

    // Snap bounding-box bottom directly onto walkable surface height gy (zero sinkage!)
    itemGroup.position.y += gy - tmpBox.min.y;
    itemGroup.updateMatrixWorld(true);
    tmpBox.setFromObject(itemGroup);

    if (newExpiry !== null) {
      const radius = Math.max(0.38, Math.max(tmpSize.x, tmpSize.z) * 0.7);
      addNewBuildHalo(
        group,
        rx,
        gy,
        rz,
        radius,
        tmpBox.max.y,
        `NEW: ${displayName}`,
        newExpiry
      );
    }
  }

  return { colliders, expansions: exp };
}
