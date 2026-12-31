// ============================================================================
// CAPPYLORD — src/lib/buildHomeAndFriend.ts
// 1. Cozy Polynesian Home overlooking the Pond:
//    - Teak & golden palm thatch matching the cohesive island world
//    - Animated hinged wooden front door (opens on approach, closes behind,
//      live collision barrier when closed so neither Cappy nor Pico clips!)
//    - Interior: woven bed, tropical cushions, bookshelf, food bowl, open
//      window facing the Pond, and warm night-automatic pendant lantern.
// 2. Pico — Trinidad's yellow Keskidee bird friend NPC:
//    - Rule-based animal behavior (wanders, flutters, follows sometimes, perches
//      near Home/Pond at night or rain, avoids obstacles & closed door).
// ============================================================================

import * as THREE from 'three';
import { HOME_BOUNDS, getSupportHeight, getTerrainHeight, type WorldCollider } from './worldData';

export interface HomeMaterials {
  woodMat: THREE.MeshStandardMaterial;
  darkWoodMat: THREE.MeshStandardMaterial;
  thatchMat: THREE.MeshStandardMaterial;
  ceramicMat: THREE.MeshStandardMaterial;
  lanternMat: THREE.MeshBasicMaterial;
  glassMat: THREE.MeshStandardMaterial;
}

export interface HomeHandle {
  group: THREE.Group;
  doorCollider: WorldCollider;
  updateDoor: (opts: {
    dt: number;
    homeDoorOpen: boolean;
    homeBowlCount?: number;
    lightsOn: boolean;
  }) => 'open' | 'closed';
  bedWorld: { x: number; z: number };
}

export function buildPolynesianHome(
  scene: THREE.Scene,
  mats: HomeMaterials,
  addBox: (cx: number, cz: number, halfW: number, halfD: number, tag?: string) => void
): HomeHandle {
  const cx = HOME_BOUNDS.cx;
  const cz = HOME_BOUNDS.cz;
  const gy = getTerrainHeight(cx, cz);

  const group = new THREE.Group();
  group.position.set(cx, gy, cz);

  // Teak deck foundation extending slightly as a welcoming front porch facing Pond (+Z)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.2, 4.9), mats.woodMat);
  floor.position.set(0, 0.1, 0.35);
  floor.receiveShadow = true;
  floor.castShadow = true;
  group.add(floor);

  // Low front porch step (+0.10m rise) so Cappy walks smoothly onto the Home porch without jumping!
  const porchStep = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.72), mats.woodMat);
  porchStep.position.set(0, 0.05, 3.08);
  porchStep.receiveShadow = true;
  porchStep.castShadow = true;
  group.add(porchStep);

  const wallH = 2.45;
  const wallT = 0.16;

  // Back wall (North, z = -1.92)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(4.8, wallH, wallT), mats.woodMat);
  backWall.position.set(0, wallH * 0.5 + 0.16, -1.92);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  group.add(backWall);

  // Left wall (West, x = -2.32)
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, 3.96), mats.woodMat);
  leftWall.position.set(-2.32, wallH * 0.5 + 0.16, 0);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  group.add(leftWall);

  // Right wall (East, x = +2.32) with breezy side window
  const rightLow = new THREE.Mesh(new THREE.BoxGeometry(wallT, 1.0, 3.96), mats.woodMat);
  rightLow.position.set(2.32, 0.66, 0);
  const rightTop = new THREE.Mesh(new THREE.BoxGeometry(wallT, 0.65, 3.96), mats.woodMat);
  rightTop.position.set(2.32, 2.28, 0);
  const rightGlass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.85, 2.0), mats.glassMat);
  rightGlass.position.set(2.32, 1.56, 0);
  group.add(rightLow, rightTop, rightGlass);

  // Front wall (South, z = +1.92) — split for hinged DOOR (center x=0) + wide Pond-view WINDOW (left side)
  const frontLeftLow = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.86, wallT), mats.woodMat);
  frontLeftLow.position.set(-1.54, 0.59, 1.92);
  const frontLeftTop = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.55, wallT), mats.woodMat);
  frontLeftTop.position.set(-1.54, 2.34, 1.92);
  const pondWindowGlass = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.06, 0.05), mats.glassMat);
  pondWindowGlass.position.set(-1.54, 1.54, 1.92);
  const windowSill = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 0.28), mats.darkWoodMat);
  windowSill.position.set(-1.54, 1.02, 1.95);

  const frontRight = new THREE.Mesh(new THREE.BoxGeometry(1.56, wallH, wallT), mats.woodMat);
  frontRight.position.set(1.54, wallH * 0.5 + 0.16, 1.92);

  // Door header lintel
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.44, 0.2), mats.darkWoodMat);
  lintel.position.set(0, 2.38, 1.92);
  group.add(frontLeftLow, frontLeftTop, pondWindowGlass, windowSill, frontRight, lintel);

  // Hinged Animated Wooden Front Door (pivot on left jamb x = -0.76, z = +1.92)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.76, 0.2, 1.92);
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.52, 1.96, 0.11), mats.darkWoodMat);
  doorLeaf.position.set(0.76, 0.98, 0);
  doorLeaf.castShadow = true;
  doorLeaf.receiveShadow = true;
  const doorKnob = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xe8b45c, metalness: 0.72, roughness: 0.3 })
  );
  doorKnob.position.set(1.28, 0.95, 0.09);
  const doorWindow = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.13), mats.glassMat);
  doorWindow.position.set(0.76, 1.42, 0);
  doorPivot.add(doorLeaf, doorKnob, doorWindow);
  group.add(doorPivot);

  // Front porch posts overlooking the Pond
  [[-2.25, 2.55], [2.25, 2.55]].forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.35, 7), mats.darkWoodMat);
    post.position.set(px, 1.32, pz);
    post.castShadow = true;
    group.add(post);
  });

  // Golden Polynesian palm-thatch gable/hip roof overhanging the porch
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.15, 1.55, 4), mats.thatchMat);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.26, 0.96, 1.18);
  roof.position.set(0, 3.35, 0.22);
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // Cozy Interior Furniture:
  // 1) Woven Bed (back-left corner, warm blanket)
  const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.24, 1.15), mats.darkWoodMat);
  bedFrame.position.set(-1.35, 0.32, -1.05);
  const bedMattress = new THREE.Mesh(
    new THREE.BoxGeometry(1.42, 0.16, 1.02),
    new THREE.MeshStandardMaterial({ color: 0xe6d6bc, roughness: 0.95 })
  );
  bedMattress.position.set(-1.35, 0.48, -1.05);
  const pillow = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.14, 0.72),
    new THREE.MeshStandardMaterial({ color: 0xd46a52, roughness: 0.9 })
  );
  pillow.position.set(-1.78, 0.61, -1.05);
  group.add(bedFrame, bedMattress, pillow);

  // 2) Tropical Cushions (near front window looking at Pond!)
  const cushMat1 = new THREE.MeshStandardMaterial({ color: 0x2f9aa6, roughness: 0.9 });
  const cushMat2 = new THREE.MeshStandardMaterial({ color: 0xe8a436, roughness: 0.9 });
  const c1 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.16, 10), cushMat1);
  c1.position.set(-1.25, 0.28, 0.75);
  const c2 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.16, 10), cushMat2);
  c2.position.set(-0.55, 0.28, 1.05);
  group.add(c1, c2);

  // 3) Small Bookshelf (back-right wall)
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.48, 0.36), mats.woodMat);
  shelf.position.set(1.38, 0.94, -1.62);
  const bookCols = [0xd9644c, 0x3b9aa6, 0xe8b546, 0x6ba844];
  for (let row = 0; row < 2; row++) {
    for (let b = 0; b < 4; b++) {
      const bk = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.26, 0.22),
        new THREE.MeshStandardMaterial({ color: bookCols[(row + b) % bookCols.length], roughness: 0.8 })
      );
      bk.position.set(1.0 + b * 0.24, 0.65 + row * 0.55, -1.56);
      group.add(bk);
    }
  }
  group.add(shelf);

  // 4) Ceramic Food Bowl inside right side (dynamic fruit count!)
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.18, 12), mats.ceramicMat);
  bowl.position.set(1.42, 0.29, 0.45);
  group.add(bowl);
  const fruitMatA = new THREE.MeshStandardMaterial({ color: 0xf4a83a, roughness: 0.5 });
  const fruitMatB = new THREE.MeshStandardMaterial({ color: 0xe8645c, roughness: 0.55 });
  const bowlFruits: THREE.Mesh[] = [
    [1.36, 0.4, 0.42, fruitMatA],
    [1.48, 0.4, 0.48, fruitMatB],
    [1.42, 0.45, 0.45, fruitMatA],
    [1.42, 0.39, 0.37, fruitMatB],
  ].map(([fx, fy, fz, mat]) => {
    const piece = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), mat as THREE.Material);
    piece.position.set(fx as number, fy as number, fz as number);
    group.add(piece);
    return piece;
  });

  // 5) Hanging Warm Lantern inside Home + Porch Lantern (auto ON at night, OFF in day!)
  const insideOrb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), mats.lanternMat);
  insideOrb.position.set(0, 2.1, -0.1);
  const porchOrb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), mats.lanternMat);
  porchOrb.position.set(0.95, 2.1, 2.55);
  const homeLight = new THREE.PointLight(0xffb860, 0, 9.5);
  homeLight.position.set(0, 1.85, 0.15);
  group.add(insideOrb, porchOrb, homeLight);

  scene.add(group);

  // Static Wall Colliders (leaving front doorway x: -1.56..-0.04 open!)
  addBox(cx, cz - 1.92, 2.45, 0.22, 'home_back_wall');
  addBox(cx - 2.32, cz, 0.22, 2.02, 'home_left_wall');
  addBox(cx + 2.32, cz, 0.22, 2.02, 'home_right_wall');
  addBox(cx - 1.54, cz + 1.92, 0.8, 0.22, 'home_front_left_wall');
  addBox(cx + 1.54, cz + 1.92, 0.8, 0.22, 'home_front_right_wall');

  // Dynamic Door Collider — blocks walking through when closed, swings out of way ONLY when Cappy opens it!
  const doorCollider: WorldCollider = {
    kind: 'aabb',
    minX: cx - 0.78,
    maxX: cx + 0.78,
    minZ: cz + 1.76,
    maxZ: cz + 2.08,
    tag: 'home_front_door',
  };

  let doorOpenAmt = 0; // 0 = closed, 1 = open

  return {
    group,
    doorCollider,
    bedWorld: { x: cx - 1.35, z: cz - 1.05 },
    updateDoor({ dt, homeDoorOpen, homeBowlCount = 3, lightsOn }) {
      const target = homeDoorOpen ? 1 : 0;
      doorOpenAmt = THREE.MathUtils.damp(doorOpenAmt, target, 6.5, dt);
      doorPivot.rotation.y = doorOpenAmt * (Math.PI * 0.56);

      // Update live collision AABB: closed blocks doorway; open moves collider out of path
      if (doorOpenAmt < 0.45) {
        doorCollider.kind = 'aabb';
        (doorCollider as Extract<WorldCollider, { kind: 'aabb' }>).minX = cx - 0.78;
        (doorCollider as Extract<WorldCollider, { kind: 'aabb' }>).maxX = cx + 0.78;
        (doorCollider as Extract<WorldCollider, { kind: 'aabb' }>).minZ = cz + 1.76;
        (doorCollider as Extract<WorldCollider, { kind: 'aabb' }>).maxZ = cz + 2.08;
      } else {
        (doorCollider as Extract<WorldCollider, { kind: 'aabb' }>).minX = 999;
        (doorCollider as Extract<WorldCollider, { kind: 'aabb' }>).maxX = 999.1;
        (doorCollider as Extract<WorldCollider, { kind: 'aabb' }>).minZ = 999;
        (doorCollider as Extract<WorldCollider, { kind: 'aabb' }>).maxZ = 999.1;
      }

      bowlFruits.forEach((mesh, idx) => {
        mesh.visible = idx < homeBowlCount;
      });

      homeLight.intensity = THREE.MathUtils.damp(homeLight.intensity, lightsOn ? 2.6 : 0.0, 3.0, dt);
      insideOrb.visible = lightsOn;
      porchOrb.visible = lightsOn;

      return doorOpenAmt >= 0.45 ? 'open' : 'closed';
    },
  };
}

// ============================================================================
// Pico — Trinidad's bright yellow Keskidee bird friend NPC
// ============================================================================

export interface PicoHandle {
  root: THREE.Group;
  update: (opts: {
    t: number;
    dt: number;
    cappyX: number;
    cappyY: number;
    cappyZ: number;
    targetX: number;
    targetZ: number;
    isNight: boolean;
    isSleeping: boolean;
    homeDoorOpen: boolean;
  }) => { x: number; z: number; doing: string };
}

export function buildPicoFriend(scene: THREE.Scene): PicoHandle {
  const root = new THREE.Group();

  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.72 });
  const brownMat = new THREE.MeshStandardMaterial({ color: 0x6e4b2e, roughness: 0.85 });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.65 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f2eb, roughness: 0.8 });

  // Plump bright yellow breast/body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), yellowMat);
  body.scale.set(0.95, 0.92, 1.25);
  body.position.y = 0.2;
  body.castShadow = true;
  root.add(body);

  // Warm brown back saddle
  const back = new THREE.Mesh(new THREE.SphereGeometry(0.165, 10, 8), brownMat);
  back.scale.set(0.92, 0.62, 1.22);
  back.position.set(0, 0.28, -0.02);
  root.add(back);

  // Iconic Keskidee black-and-white masked head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), blackMat);
  head.position.set(0, 0.36, 0.16);
  const crownStripe = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), yellowMat);
  crownStripe.scale.set(0.8, 0.45, 1.3);
  crownStripe.position.set(0, 0.45, 0.15);
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.045, 0.16), whiteMat);
  brow.position.set(0, 0.375, 0.18);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.14, 6), blackMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.34, 0.32);
  root.add(head, crownStripe, brow, beak);

  // Animated Left & Right Wings
  const wingGeo = new THREE.BoxGeometry(0.24, 0.03, 0.18);
  const leftWing = new THREE.Mesh(wingGeo, brownMat);
  leftWing.position.set(-0.18, 0.26, -0.02);
  const rightWing = new THREE.Mesh(wingGeo, brownMat);
  rightWing.position.set(0.18, 0.26, -0.02);
  root.add(leftWing, rightWing);

  // Little Tail
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.22), brownMat);
  tail.position.set(0, 0.22, -0.26);
  tail.rotation.x = 0.22;
  root.add(tail);

  root.position.set(-10.8, getSupportHeight(-10.8, 4.4) + 0.02, 4.4);
  scene.add(root);

  let px = root.position.x;
  let py = root.position.y;
  let pz = root.position.z;
  let yaw = 0;

  return {
    root,
    update({ t, dt, cappyX, cappyY, cappyZ, targetX, targetZ, isNight, isSleeping, homeDoorOpen }) {
      let destX = targetX;
      let destZ = targetZ;
      let destY = getSupportHeight(destX, destZ);
      let doing = 'hopping near the bank';

      const insideHomeTarget =
        destX >= HOME_BOUNDS.cx - HOME_BOUNDS.halfW &&
        destX <= HOME_BOUNDS.cx + HOME_BOUNDS.halfW &&
        destZ >= HOME_BOUNDS.cz - HOME_BOUNDS.halfD &&
        destZ <= HOME_BOUNDS.cz + HOME_BOUNDS.halfD;

      if (isNight || isSleeping) {
        destX = cappyX + 1.25;
        destZ = cappyZ + 0.35;
        destY = cappyY + 0.04;
        doing = 'resting quietly nearby';
      } else if (insideHomeTarget && !homeDoorOpen) {
        // Respect closed Home door — wait politely on the porch rail!
        destX = HOME_BOUNDS.doorX + 1.05;
        destZ = HOME_BOUNDS.doorZ + 0.72;
        destY = getSupportHeight(destX, destZ) + 0.05;
        doing = 'perched on the front porch';
      }

      const dx = destX - px;
      const dz = destZ - pz;
      const dist = Math.hypot(dx, dz);
      const isFlying = dist > 0.85;

      if (dist > 0.28) {
        const speed = isFlying ? 3.8 : 1.15;
        px += (dx / dist) * Math.min(dist, speed * dt);
        pz += (dz / dist) * Math.min(dist, speed * dt);
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        yaw += diff * Math.min(1, dt * 8);
      }

      const hoverHeight = isFlying ? 1.55 + Math.sin(t * 7.5) * 0.14 : Math.max(0, Math.sin(t * 5.2) * 0.04);
      const targetGroundY = Math.max(destY, getSupportHeight(px, pz));
      py = THREE.MathUtils.damp(py, targetGroundY + hoverHeight, isFlying ? 5.0 : 9.0, dt);

      // Gentle wing flap when flying, tucked when perched
      const flap = isFlying ? Math.sin(t * 22) * 0.78 : 0.18;
      leftWing.rotation.z = flap;
      rightWing.rotation.z = -flap;

      root.position.set(px, py, pz);
      root.rotation.y = yaw;

      return { x: px, z: pz, doing: isFlying ? 'fluttering across the island' : doing };
    },
  };
}
