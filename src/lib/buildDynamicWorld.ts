// ============================================================================
// CAPPYLORD — src/lib/buildDynamicWorld.ts
// Dynamically renders Cappy's approved places, small props, planted trees,
// decor, stone paths, and map expansions in the cohesive Polynesian style,
// returning circle/AABB colliders so physics stays rock-solid.
// ============================================================================

import * as THREE from 'three';
import {
  getTerrainHeight,
  isWaterAt,
  type WorldCollider,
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
}

function disposeGroup(group: THREE.Group) {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      // Shared mats belong to parent scene; only dispose per-object materials tagged dynamic
      const mat = child.material;
      if (mat && !Array.isArray(mat) && (mat as THREE.Material & { userData?: { dynamic?: boolean } }).userData?.dynamic) {
        mat.dispose();
      }
    }
  });
  while (group.children.length > 0) {
    group.remove(group.children[0]);
  }
}

function makeDynMat(color: number, roughness = 0.85, emissive?: number) {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness,
    ...(emissive !== undefined ? { emissive, emissiveIntensity: 0.55 } : {}),
  });
  mat.userData = { dynamic: true };
  return mat;
}

function addSmallPalm(
  group: THREE.Group,
  x: number,
  z: number,
  scale: number,
  mats: DynamicWorldMaterials
) {
  const g = new THREE.Group();
  const gy = getTerrainHeight(x, z);
  g.position.set(x, gy - 0.04, z);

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
}

function addSmallMangoTree(
  group: THREE.Group,
  x: number,
  z: number,
  scale: number,
  mats: DynamicWorldMaterials
) {
  const g = new THREE.Group();
  g.position.set(x, getTerrainHeight(x, z) - 0.04, z);
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16 * scale, 0.24 * scale, 1.85 * scale, 8),
    mats.trunkMat
  );
  trunk.position.y = 0.92 * scale;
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
}

export function rebuildDynamicWorld(
  group: THREE.Group,
  worldData: WorldSnapshotData | null | undefined,
  mats: DynamicWorldMaterials
): { colliders: WorldCollider[]; extraBoundRadius: number } {
  disposeGroup(group);
  const colliders: WorldCollider[] = [];
  if (!worldData) return { colliders, extraBoundRadius: 0 };

  const exp = worldData.expansions || { north: 0, east: 0, south: 0, west: 0 };
  const extraBoundRadius = Math.min(
    42,
    Math.max(exp.north || 0, exp.east || 0, exp.south || 0, exp.west || 0) * 0.65
  );

  // 1. Expanded ground pads when Cappy expands the island
  const history = worldData.expansionHistory || [];
  for (let i = 0; i < history.length; i++) {
    const h = history[i];
    const dir = h.direction;
    const dist = 24 + (i % 3) * 4 + (h.delta || 6) * 0.45;
    const px = dir === 'east' ? dist : dir === 'west' ? -dist : (i % 2 === 0 ? -3 : 3);
    const pz = dir === 'south' ? dist : dir === 'north' ? -dist : (i % 2 === 0 ? 2 : -2);
    const color = h.terrain === 'beach' ? 0xf0d8a4 : h.terrain === 'jungle' ? 0x4f8a48 : 0x7cb85d;
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5 + (h.delta || 6) * 0.4, 10 + (h.delta || 6) * 0.4, 0.45, 16),
      makeDynMat(color, 0.94)
    );
    pad.position.set(px, 0.16, pz);
    pad.receiveShadow = true;
    group.add(pad);
    addSmallPalm(group, px - 2.5, pz + 1.5, 0.92, mats);
    colliders.push({ kind: 'circle', x: px - 2.5, z: pz + 1.5, r: 0.35, tag: 'exp_palm' });
  }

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
      stone.position.set(sx, getTerrainHeight(sx, sz) + 0.025, sz);
      stone.receiveShadow = true;
      group.add(stone);
    }
  }

  // 3. Cappy's approved places (cohesive Polynesian thatched pavilion + bench + tree + lantern!)
  const customPlaces = worldData.places || worldData.customPlaces || [];
  for (const cp of customPlaces) {
    const gy = Math.max(0.32, getTerrainHeight(cp.x, cp.z));
    const pg = new THREE.Group();
    pg.position.set(cp.x, gy, cp.z);

    // Teak deck platform
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.3, 0.16, 12), mats.woodMat);
    deck.position.y = 0.08;
    deck.receiveShadow = true;
    deck.castShadow = true;
    pg.add(deck);

    // Four teak posts + golden palm-thatch canopy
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

    // Hanging warm amber lantern
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), mats.lanternMat);
    bulb.position.set(0, 2.02, 0);
    pg.add(bulb);

    // Cozy low teak bench along the back edge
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

    // Add a mango or palm tree beside the new place matching its name/objects
    const objStr = `${cp.name || ''} ${(cp.objects || []).join(' ')}`.toLowerCase();
    if (objStr.includes('mango')) {
      addSmallMangoTree(group, cp.x + 2.4, cp.z - 1.2, 0.96, mats);
    } else {
      addSmallPalm(group, cp.x + 2.4, cp.z - 1.2, 0.96, mats);
    }
    colliders.push({ kind: 'circle', x: cp.x + 2.4, z: cp.z - 1.2, r: 0.38, tag: `cp_tree_${cp.id}` });
  }

  // 4. Small props, plants, decor, and island dishes placed by Cappy
  const things = worldData.things || [];
  for (const item of things) {
    const gy = Math.max(0.28, getTerrainHeight(item.x, item.z));
    if (item.type === 'tree') {
      if (item.kind === 'mango') {
        addSmallMangoTree(group, item.x, item.z, 0.85, mats);
      } else if (item.kind === 'hibiscus' || item.kind === 'fern') {
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), mats.leafBrightMat);
        bush.scale.set(1.25, 0.72, 1.25);
        bush.position.set(item.x, gy + 0.24, item.z);
        bush.castShadow = true;
        group.add(bush);
        if (item.kind === 'hibiscus') {
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), makeDynMat(0xf26c7a, 0.55));
          bloom.position.set(item.x + 0.12, gy + 0.5, item.z + 0.08);
          group.add(bloom);
        }
      } else {
        addSmallPalm(group, item.x, item.z, 0.82, mats);
      }
      colliders.push({ kind: 'circle', x: item.x, z: item.z, r: 0.32, tag: `dyn_tree_${item.id}` });
      continue;
    }

    if (item.type === 'decor') {
      if (item.kind === 'woven_mat') {
        const matMesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.82), makeDynMat(0xd6a66a, 0.96));
        matMesh.position.set(item.x, gy + 0.03, item.z);
        matMesh.receiveShadow = true;
        group.add(matMesh);
      } else if (item.kind === 'pebble_ring') {
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const pebble = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), mats.rockMat);
          pebble.scale.set(1.2, 0.55, 1.0);
          pebble.position.set(item.x + Math.cos(a) * 0.42, gy + 0.05, item.z + Math.sin(a) * 0.42);
          group.add(pebble);
        }
      } else {
        // Lantern string / garland glowing bamboo post
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 6), mats.darkWoodMat);
        post.position.set(item.x, gy + 0.55, item.z);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mats.lanternMat);
        orb.position.set(item.x, gy + 1.14, item.z);
        group.add(post, orb);
      }
      continue;
    }

    // Standard thing or food
    const kind = item.kind || 'lantern';
    if (kind === 'lantern' || kind === 'torch') {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.68, 6), mats.darkWoodMat);
      stand.position.set(item.x, gy + 0.34, item.z);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mats.lanternMat);
      glow.position.set(item.x, gy + 0.74, item.z);
      group.add(stand, glow);
      colliders.push({ kind: 'circle', x: item.x, z: item.z, r: 0.2, tag: `dyn_${item.id}` });
    } else if (kind === 'cushion' || kind === 'mat') {
      const cush = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.16, 10), makeDynMat(0xc95f44, 0.92));
      cush.position.set(item.x, gy + 0.08, item.z);
      cush.castShadow = true;
      group.add(cush);
    } else if (kind === 'bowl' || kind === 'basket' || item.type === 'food') {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.15, 10), mats.ceramicMat);
      bowl.position.set(item.x, gy + 0.075, item.z);
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), makeDynMat(0xf4a83a, 0.55));
      fruit.position.set(item.x, gy + 0.18, item.z);
      group.add(bowl, fruit);
    } else if (kind === 'bench' || kind === 'table') {
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(kind === 'bench' ? 1.15 : 0.78, 0.34, 0.48),
        mats.woodMat
      );
      top.position.set(item.x, gy + 0.17, item.z);
      top.castShadow = true;
      group.add(top);
      colliders.push({ kind: 'circle', x: item.x, z: item.z, r: 0.45, tag: `dyn_${item.id}` });
    } else if (kind === 'pot' || kind === 'flower') {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.24, 8), mats.ceramicMat);
      pot.position.set(item.x, gy + 0.12, item.z);
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), makeDynMat(0xf47a8e, 0.65));
      bloom.position.set(item.x, gy + 0.32, item.z);
      group.add(pot, bloom);
    } else {
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mats.rockMat);
      stone.scale.set(1.2, 0.7, 1.0);
      stone.position.set(item.x, gy + 0.12, item.z);
      group.add(stone);
    }
  }

  return { colliders, extraBoundRadius };
}
