// ============================================================================
// CAPPYLORD — src/lib/buildAnimalFriends.ts
// Stage 2: Shelly (green island turtle), Milo (playful river otter), and
// Coco (curious island bunny) — smooth, calm, non-glitchy movement & AI poses.
// ============================================================================

import * as THREE from 'three';
import {
  HOME_BOUNDS,
  WATER_LEVEL,
  getRegionSupportHeight,
  getSupportHeight,
  type FriendStateData,
  type WorldRegion,
} from './worldData';

export interface AnimalFriendsHandle {
  group: THREE.Group;
  update: (opts: {
    t: number;
    dt: number;
    friends: FriendStateData[];
    cappyX: number;
    cappyY: number;
    cappyZ: number;
    isSleeping: boolean;
    homeDoorOpen: boolean;
    region: WorldRegion;
  }) => Array<{ id: string; x: number; z: number; doing: string }>;
}

interface SingleFriendAgent {
  id: 'shelly' | 'milo' | 'coco';
  root: THREE.Group;
  x: number;
  z: number;
  y: number;
  yaw: number;
  offsetX: number;
  offsetZ: number;
  tickMotion: (p: {
    t: number;
    dt: number;
    speed: number;
    inWater: boolean;
    behavior: string;
    isSleeping: boolean;
  }) => void;
}

function clampDt(dt: number): number {
  return Math.min(0.05, Math.max(0.001, dt));
}

function dampAngle(cur: number, target: number, lambda: number, dt: number): number {
  let diff = target - cur;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return cur + diff * (1 - Math.exp(-lambda * dt));
}

function buildShellyTurtle(): SingleFriendAgent {
  const root = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x3f6e49, roughness: 0.78 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc9ab72, roughness: 0.82 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x628c5c, roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.2 });

  const body = new THREE.Group();
  root.add(body);

  const plastron = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.08, 12), rimMat);
  plastron.scale.set(0.95, 1, 1.24);
  plastron.position.y = 0.1;
  body.add(plastron);

  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    shellMat
  );
  shell.scale.set(0.94, 0.78, 1.22);
  shell.position.y = 0.11;
  shell.castShadow = true;
  body.add(shell);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.15, 0.4);
  body.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), skinMat);
  head.scale.set(0.9, 0.85, 1.15);
  headPivot.add(head);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), eyeMat);
  eyeL.position.set(-0.075, 0.03, 0.075);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.075;
  headPivot.add(eyeL, eyeR);

  const flippers: THREE.Mesh[] = [];
  const fGeo = new THREE.CapsuleGeometry(0.045, 0.13, 4, 6);
  const coords: Array<[number, number, number]> = [
    [-0.25, 0.09, 0.22],
    [0.25, 0.09, 0.22],
    [-0.23, 0.09, -0.22],
    [0.23, 0.09, -0.22],
  ];
  for (const [fx, fy, fz] of coords) {
    const f = new THREE.Mesh(fGeo, skinMat);
    f.position.set(fx, fy, fz);
    f.rotation.x = Math.PI / 2;
    f.rotation.z = fx < 0 ? 0.4 : -0.4;
    body.add(f);
    flippers.push(f);
  }

  return {
    id: 'shelly',
    root,
    x: -1.6,
    z: 2.1,
    y: 0.42,
    yaw: 0.4,
    offsetX: -1.55,
    offsetZ: -0.95,
    tickMotion({ t, dt, speed, inWater, behavior, isSleeping }) {
      const moving = speed > 0.14 && !isSleeping;
      if (isSleeping || behavior === 'rest') {
        headPivot.position.z = THREE.MathUtils.damp(headPivot.position.z, 0.28, 6, dt);
        body.position.y = THREE.MathUtils.damp(body.position.y, -0.02, 6, dt);
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 8, dt);
        return;
      }
      headPivot.position.z = THREE.MathUtils.damp(headPivot.position.z, 0.4, 6, dt);
      headPivot.rotation.y = behavior === 'party' ? Math.sin(t * 3.1) * 0.22 : Math.sin(t * 0.9) * 0.08;
      if (inWater) {
        body.position.y = THREE.MathUtils.damp(body.position.y, 0.06 + Math.sin(t * 1.9) * 0.025, 6, dt);
        flippers.forEach((f, i) => {
          f.rotation.y = Math.sin(t * 3.6 + (i % 2) * Math.PI) * 0.35;
        });
      } else if (moving || behavior === 'party') {
        const w = t * (behavior === 'party' ? 4.2 : 5.2);
        body.rotation.z = Math.sin(w) * 0.045;
        body.position.y = behavior === 'party' ? Math.max(0, Math.sin(t * 4.4)) * 0.05 : 0;
        flippers.forEach((f, i) => {
          f.rotation.y = Math.sin(w + (i % 2) * Math.PI) * 0.28;
        });
      } else {
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 8, dt);
        body.position.y = THREE.MathUtils.damp(body.position.y, 0, 8, dt);
        flippers.forEach((f) => {
          f.rotation.y = THREE.MathUtils.damp(f.rotation.y, 0, 8, dt);
        });
      }
    },
  };
}

function buildMiloOtter(): SingleFriendAgent {
  const root = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: 0x7b5338, roughness: 0.85 });
  const chestMat = new THREE.MeshStandardMaterial({ color: 0xd9c2a3, roughness: 0.88 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e1a18, roughness: 0.35 });

  const body = new THREE.Group();
  root.add(body);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.44, 6, 12), furMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.y = 0.22;
  torso.castShadow = true;
  body.add(torso);

  const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.34, 6, 10), chestMat);
  belly.rotation.x = Math.PI / 2;
  belly.position.set(0, 0.17, 0.04);
  body.add(belly);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.46, 8), furMat);
  tail.rotation.x = -Math.PI / 2 - 0.16;
  tail.position.set(0, 0.18, -0.44);
  body.add(tail);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.3, 0.32);
  body.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), furMat);
  headPivot.add(head);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), chestMat);
  muzzle.scale.set(1.1, 0.78, 0.9);
  muzzle.position.set(0, -0.025, 0.115);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), darkMat);
  nose.position.set(0, 0.0, 0.185);
  const earL = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 6), furMat);
  earL.position.set(-0.12, 0.1, 0);
  const earR = earL.clone();
  earR.position.x = 0.12;
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), darkMat);
  eyeL.position.set(-0.075, 0.04, 0.115);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.075;
  headPivot.add(muzzle, nose, earL, earR, eyeL, eyeR);

  const paws: THREE.Mesh[] = [];
  const pGeo = new THREE.CapsuleGeometry(0.042, 0.1, 4, 6);
  for (const [px, pz] of [
    [-0.12, 0.18],
    [0.12, 0.18],
    [-0.12, -0.18],
    [0.12, -0.18],
  ]) {
    const paw = new THREE.Mesh(pGeo, furMat);
    paw.position.set(px, 0.08, pz);
    body.add(paw);
    paws.push(paw);
  }

  return {
    id: 'milo',
    root,
    x: 2.2,
    z: 1.8,
    y: 0.42,
    yaw: -0.6,
    offsetX: 1.65,
    offsetZ: -0.85,
    tickMotion({ t, dt, speed, inWater, behavior, isSleeping }) {
      const moving = speed > 0.18 && !isSleeping;
      if (isSleeping || behavior === 'rest') {
        body.position.y = THREE.MathUtils.damp(body.position.y, -0.04, 6, dt);
        headPivot.rotation.z = THREE.MathUtils.damp(headPivot.rotation.z, 0.2, 6, dt);
        headPivot.rotation.x = THREE.MathUtils.damp(headPivot.rotation.x, 0.18, 6, dt);
        paws.forEach((p) => {
          p.rotation.x = THREE.MathUtils.damp(p.rotation.x, 0, 8, dt);
        });
        return;
      }
      headPivot.rotation.z = THREE.MathUtils.damp(headPivot.rotation.z, 0, 8, dt);
      headPivot.rotation.x = THREE.MathUtils.damp(headPivot.rotation.x, 0, 8, dt);

      if (behavior === 'party' || behavior === 'play') {
        body.position.y = Math.abs(Math.sin(t * 5.2)) * 0.14;
        body.rotation.y = Math.sin(t * 2.5) * 0.32;
        tail.rotation.y = Math.sin(t * 8) * 0.3;
      } else if (inWater) {
        body.position.y = THREE.MathUtils.damp(body.position.y, 0.05 + Math.sin(t * 2.2) * 0.03, 6, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 6, dt);
        tail.rotation.y = Math.sin(t * 5) * 0.25;
      } else if (moving) {
        const w = t * 7.5;
        body.position.y = Math.abs(Math.sin(w)) * 0.045;
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 8, dt);
        paws.forEach((p, i) => {
          p.rotation.x = Math.sin(w + (i % 2) * Math.PI) * 0.42;
        });
        tail.rotation.y = Math.sin(w) * 0.15;
      } else {
        body.position.y = THREE.MathUtils.damp(body.position.y, 0, 8, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 8, dt);
        tail.rotation.y = THREE.MathUtils.damp(tail.rotation.y, 0, 6, dt);
        paws.forEach((p) => {
          p.rotation.x = THREE.MathUtils.damp(p.rotation.x, 0, 8, dt);
        });
      }
    },
  };
}

function buildCocoBunny(): SingleFriendAgent {
  const root = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0xf0e3cf, roughness: 0.88 });
  const innerEarMat = new THREE.MeshStandardMaterial({ color: 0xdfb1b5, roughness: 0.85 });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0xd9868d, roughness: 0.5 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e1917, roughness: 0.2 });

  const body = new THREE.Group();
  root.add(body);

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), coatMat);
  torso.scale.set(0.92, 0.92, 1.2);
  torso.position.y = 0.2;
  torso.castShadow = true;
  body.add(torso);

  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), coatMat);
  tail.position.set(0, 0.22, -0.24);
  body.add(tail);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.34, 0.16);
  body.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), coatMat);
  headPivot.add(head);

  const earGeo = new THREE.CapsuleGeometry(0.036, 0.18, 4, 8);
  const earL = new THREE.Mesh(earGeo, coatMat);
  earL.position.set(-0.068, 0.2, -0.02);
  earL.rotation.z = 0.14;
  earL.rotation.x = -0.14;
  const earLInner = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.12, 4, 6), innerEarMat);
  earLInner.position.set(0, 0, 0.024);
  earL.add(earLInner);

  const earR = earL.clone();
  earR.position.x = 0.068;
  earR.rotation.z = -0.14;
  headPivot.add(earL, earR);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), eyeMat);
  eyeL.position.set(-0.075, 0.03, 0.11);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.075;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), noseMat);
  nose.position.set(0, -0.01, 0.142);
  headPivot.add(eyeL, eyeR, nose);

  return {
    id: 'coco',
    root,
    x: -1.8,
    z: -1.6,
    y: 0.42,
    yaw: 0,
    offsetX: 0.0,
    offsetZ: -1.75,
    tickMotion({ t, dt, speed, behavior, isSleeping }) {
      const moving = speed > 0.18 && !isSleeping;
      if (isSleeping || behavior === 'rest') {
        body.position.y = THREE.MathUtils.damp(body.position.y, -0.03, 8, dt);
        earL.rotation.x = THREE.MathUtils.damp(earL.rotation.x, -0.6, 5, dt);
        earR.rotation.x = THREE.MathUtils.damp(earR.rotation.x, -0.6, 5, dt);
        return;
      }
      if (behavior === 'party' || behavior === 'play') {
        body.position.y = Math.abs(Math.sin(t * 5.8)) * 0.22;
        earL.rotation.x = -0.14 + Math.sin(t * 6) * 0.16;
        earR.rotation.x = -0.14 + Math.sin(t * 6 + 0.4) * 0.16;
      } else if (moving) {
        body.position.y = Math.abs(Math.sin(t * 7.2)) * 0.16;
        earL.rotation.x = -0.2 + Math.sin(t * 7.2) * 0.12;
        earR.rotation.x = -0.2 + Math.sin(t * 7.2) * 0.12;
      } else {
        // Calm sit with zero jitter
        body.position.y = THREE.MathUtils.damp(body.position.y, 0, 10, dt);
        earL.rotation.x = THREE.MathUtils.damp(earL.rotation.x, -0.14, 6, dt);
        earR.rotation.x = THREE.MathUtils.damp(earR.rotation.x, -0.14, 6, dt);
      }
    },
  };
}

export function buildAnimalFriends(scene: THREE.Scene): AnimalFriendsHandle {
  const group = new THREE.Group();
  scene.add(group);

  const agents: SingleFriendAgent[] = [
    buildShellyTurtle(),
    buildMiloOtter(),
    buildCocoBunny(),
  ];

  for (const ag of agents) {
    ag.y = getSupportHeight(ag.x, ag.z);
    ag.root.position.set(ag.x, ag.y, ag.z);
    ag.root.rotation.y = ag.yaw;
    group.add(ag.root);
  }

  return {
    group,
    update({ t, dt, friends, cappyX, cappyZ, isSleeping, homeDoorOpen, region }) {
      const cdt = clampDt(dt);
      const supportAt = (x: number, z: number) => {
        if (region === 'island') {
          const sy = getSupportHeight(x, z);
          return { y: sy, inWater: sy <= WATER_LEVEL + 0.03 };
        }
        const sup = getRegionSupportHeight(x, z, region);
        return { y: sup.y, inWater: sup.inWater };
      };

      const outputs: Array<{ id: string; x: number; z: number; doing: string }> = [];

      agents.forEach((ag, idx) => {
        const meta = friends.find((f) => f && f.id === ag.id);
        const behavior = isSleeping ? 'rest' : meta?.behavior || 'follow';

        let destX = Number.isFinite(meta?.x) ? (meta!.x as number) : cappyX + ag.offsetX;
        let destZ = Number.isFinite(meta?.z) ? (meta!.z as number) : cappyZ + ag.offsetZ;

        if (behavior === 'follow' || behavior === 'rest') {
          destX = cappyX + ag.offsetX;
          destZ = cappyZ + ag.offsetZ;
        } else if (behavior === 'party' || behavior === 'play') {
          const baseAng = idx * ((Math.PI * 2) / 3) + t * (behavior === 'party' ? 0.85 : 0.35);
          const radius = behavior === 'party' ? 1.85 : 2.1;
          destX = cappyX + Math.cos(baseAng) * radius;
          destZ = cappyZ + Math.sin(baseAng) * radius;
        }

        // Keep friends outside closed Home door
        if (
          region === 'island' &&
          !homeDoorOpen &&
          destX >= HOME_BOUNDS.cx - HOME_BOUNDS.halfW &&
          destX <= HOME_BOUNDS.cx + HOME_BOUNDS.halfW &&
          destZ >= HOME_BOUNDS.cz - HOME_BOUNDS.halfD &&
          destZ <= HOME_BOUNDS.cz + HOME_BOUNDS.halfD
        ) {
          destX = HOME_BOUNDS.doorX + (idx - 1) * 1.15;
          destZ = HOME_BOUNDS.doorZ + 1.15;
        }

        // Keep minimum respectful separation from Cappy (never clip Cappy!)
        const dc = Math.hypot(destX - cappyX, destZ - cappyZ);
        if (dc < 1.15) {
          const ang = Math.atan2(destZ - cappyZ, destX - cappyX) || idx * 1.7;
          destX = cappyX + Math.cos(ang) * 1.25;
          destZ = cappyZ + Math.sin(ang) * 1.25;
        }

        const prevX = ag.x;
        const prevZ = ag.z;
        const maxSpeed = ag.id === 'shelly' ? 1.05 : 2.1;
        const stepDx = destX - prevX;
        const stepDz = destZ - prevZ;
        const dist = Math.hypot(stepDx, stepDz);

        if (dist > 0.14) {
          const move = Math.min(dist, maxSpeed * cdt);
          ag.x += (stepDx / dist) * move;
          ag.z += (stepDz / dist) * move;
          const targetYaw = Math.atan2(stepDx, stepDz);
          ag.yaw = dampAngle(ag.yaw, targetYaw, 5.5, cdt);
        } else {
          const faceYaw = Math.atan2(cappyX - ag.x, cappyZ - ag.z);
          ag.yaw = dampAngle(ag.yaw, faceYaw, 2.8, cdt);
        }

        const actualSpeed = Math.hypot(ag.x - prevX, ag.z - prevZ) / cdt;
        const surf = supportAt(ag.x, ag.z);
        ag.y = THREE.MathUtils.damp(ag.y, surf.y, 7.5, cdt);

        ag.tickMotion({
          t,
          dt: cdt,
          speed: actualSpeed,
          inWater: surf.inWater,
          behavior,
          isSleeping,
        });

        ag.root.position.set(ag.x, ag.y, ag.z);
        ag.root.rotation.y = ag.yaw;

        outputs.push({
          id: ag.id,
          x: Math.round(ag.x * 10) / 10,
          z: Math.round(ag.z * 10) / 10,
          doing: meta?.doing || behavior,
        });
      });

      return outputs;
    },
  };
}
