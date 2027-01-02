// ============================================================================
// CAPPYLORD — src/lib/buildCityNpcs.ts
// Composite 3D procedural builders for City Life Residents, Transit Crew NPCs,
// and circling Yellow Taxis on City Life Island.
// Every NPC mesh is tagged with userData.npcId so tapping/clicking opens chat.
// ============================================================================

import * as THREE from 'three';

export interface BuiltHumanNpc {
  id: string;
  root: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  update: (t: number, active?: boolean) => void;
}

interface NpcVisualSpec {
  id: string;
  shirtColor: number;
  pantsColor: number;
  skinColor: number;
  hairColor: number;
  accentColor: number;
  hatKind: 'pilot_cap' | 'captain_cap' | 'conductor_cap' | 'headphones' | 'chef_hat' | 'taxi_cap' | 'headband' | 'beanie';
}

const NPC_VISUALS: Record<string, NpcVisualSpec> = {
  pilot_maya: {
    id: 'pilot_maya',
    shirtColor: 0x254a74,
    pantsColor: 0x1b2738,
    skinColor: 0xd9a173,
    hairColor: 0x2d1e17,
    accentColor: 0xe8c468,
    hatKind: 'pilot_cap',
  },
  capt_cruz: {
    id: 'capt_cruz',
    shirtColor: 0xf0ece1,
    pantsColor: 0x1e3552,
    skinColor: 0xc58558,
    hairColor: 0x3b3532,
    accentColor: 0x1f4f78,
    hatKind: 'captain_cap',
  },
  conductor_mateo: {
    id: 'conductor_mateo',
    shirtColor: 0x5c3324,
    pantsColor: 0x262930,
    skinColor: 0xd79b6c,
    hairColor: 0x1f1814,
    accentColor: 0xd99a4e,
    hatKind: 'conductor_cap',
  },
  dj_nova: {
    id: 'dj_nova',
    shirtColor: 0x4c1d95,
    pantsColor: 0x171b26,
    skinColor: 0x8f593c,
    hairColor: 0x18151d,
    accentColor: 0x38bdf8,
    hatKind: 'headphones',
  },
  chef_elena: {
    id: 'chef_elena',
    shirtColor: 0xf8fafc,
    pantsColor: 0x2f3542,
    skinColor: 0xe4b289,
    hairColor: 0x4b2a19,
    accentColor: 0xc97f4c,
    hatKind: 'chef_hat',
  },
  driver_sam: {
    id: 'driver_sam',
    shirtColor: 0xd97706,
    pantsColor: 0x1e293b,
    skinColor: 0xb97b50,
    hairColor: 0x221b17,
    accentColor: 0xfacc15,
    hatKind: 'taxi_cap',
  },
  shopkeeper_priya: {
    id: 'shopkeeper_priya',
    shirtColor: 0x0f766e,
    pantsColor: 0x2a2433,
    skinColor: 0xc28357,
    hairColor: 0x1a1312,
    accentColor: 0xf59e0b,
    hatKind: 'headband',
  },
  busker_leo: {
    id: 'busker_leo',
    shirtColor: 0x7c2d12,
    pantsColor: 0x273142,
    skinColor: 0xc68652,
    hairColor: 0x241712,
    accentColor: 0xeab308,
    hatKind: 'beanie',
  },
};

export function tagHierarchyNpc(root: THREE.Object3D, npcId: string): void {
  root.userData.npcId = npcId;
  root.traverse((child) => {
    child.userData.npcId = npcId;
  });
}

export function buildHumanNpc(id: string): BuiltHumanNpc {
  const spec = NPC_VISUALS[id] || NPC_VISUALS.driver_sam;
  const root = new THREE.Group();
  root.name = `npc_${id}`;

  const shirtMat = new THREE.MeshStandardMaterial({ color: spec.shirtColor, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: spec.pantsColor, roughness: 0.8 });
  const skinMat = new THREE.MeshStandardMaterial({ color: spec.skinColor, roughness: 0.68 });
  const hairMat = new THREE.MeshStandardMaterial({ color: spec.hairColor, roughness: 0.82 });
  const accentMat = new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.45 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.75 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x121318 });

  // Legs + shoes
  for (const lx of [-0.11, 0.11]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.072, 0.56, 8), pantsMat);
    leg.position.set(lx, 0.3, 0);
    leg.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.22), shoeMat);
    shoe.position.set(lx, 0.04, 0.04);
    root.add(leg, shoe);
  }

  // Torso + collar/accent stripe
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.56, 10), shirtMat);
  torso.position.set(0, 0.84, 0);
  torso.castShadow = true;
  root.add(torso);

  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.06), accentMat);
  badge.position.set(0.08, 0.92, 0.16);
  root.add(badge);

  // Arms
  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.46, 8), shirtMat);
  leftArm.position.set(-0.24, 0.86, 0.04);
  leftArm.castShadow = true;
  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.46, 8), shirtMat);
  rightArm.position.set(0.24, 0.86, 0.04);
  rightArm.castShadow = true;
  root.add(leftArm, rightArm);

  // Hands
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), skinMat);
  lHand.position.set(0, -0.25, 0);
  leftArm.add(lHand);
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), skinMat);
  rHand.position.set(0, -0.25, 0);
  rightArm.add(rHand);

  // Head group
  const head = new THREE.Group();
  head.position.set(0, 1.29, 0);
  root.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), skinMat);
  skull.castShadow = true;
  head.add(skull);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.198, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairCap.rotation.x = -0.18;
  head.add(hairCap);

  // Friendly eyes
  for (const ex of [-0.065, 0.065]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), eyeMat);
    eye.position.set(ex, 0.02, 0.175);
    head.add(eye);
  }

  // Distinct role headgear / props
  if (spec.hatKind === 'pilot_cap' || spec.hatKind === 'captain_cap' || spec.hatKind === 'conductor_cap' || spec.hatKind === 'taxi_cap') {
    const capColor =
      spec.hatKind === 'captain_cap'
        ? 0xf4f1e6
        : spec.hatKind === 'taxi_cap'
        ? 0xeab308
        : spec.hatKind === 'conductor_cap'
        ? 0x45261b
        : 0x1e3a5f;
    const capMat = new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.6 });
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.18, 0.11, 12), capMat);
    crown.position.set(0, 0.18, 0);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.16), new THREE.MeshStandardMaterial({ color: 0x15181e }));
    brim.position.set(0, 0.12, 0.15);
    const crest = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), accentMat);
    crest.position.set(0, 0.18, 0.18);
    head.add(crown, brim, crest);
  } else if (spec.hatKind === 'headphones') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.024, 8, 16, Math.PI), accentMat);
    band.position.y = 0.06;
    const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 10), accentMat);
    cupL.rotation.z = Math.PI / 2;
    cupL.position.set(-0.2, 0.01, 0);
    const cupR = cupL.clone();
    cupR.position.x = 0.2;
    head.add(band, cupL, cupR);
  } else if (spec.hatKind === 'chef_hat') {
    const chefMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 12), chefMat);
    band.position.set(0, 0.18, 0);
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), chefMat);
    puff.scale.set(1.0, 0.82, 1.0);
    puff.position.set(0, 0.3, 0);
    head.add(band, puff);
    // Apron for Chef Elena
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.05), accentMat);
    apron.position.set(0, 0.68, 0.17);
    root.add(apron);
  } else if (spec.hatKind === 'beanie') {
    const beanieMat = new THREE.MeshStandardMaterial({ color: accentMat.color.getHex(), roughness: 0.9 });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.205, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      beanieMat
    );
    dome.position.set(0, 0.08, -0.01);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.032, 8, 16), beanieMat);
    cuff.rotation.x = Math.PI / 2 - 0.12;
    cuff.position.set(0, 0.08, 0);
    head.add(dome, cuff);
    // Acoustic guitar held across Busker Leo's torso
    const heldGuitar = new THREE.Group();
    heldGuitar.position.set(0.02, 0.72, 0.23);
    heldGuitar.rotation.z = 0.52;
    const gBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.2, 0.09, 12),
      new THREE.MeshStandardMaterial({ color: 0xc27b3a, roughness: 0.55 })
    );
    gBody.rotation.x = Math.PI / 2;
    const gHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.095, 10),
      new THREE.MeshBasicMaterial({ color: 0x261810 })
    );
    gHole.rotation.x = Math.PI / 2;
    const gNeck = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.44, 0.045),
      new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.8 })
    );
    gNeck.position.set(0, 0.34, 0);
    heldGuitar.add(gBody, gHole, gNeck);
    root.add(heldGuitar);
  } else {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.02, 6, 16), accentMat);
    band.rotation.x = Math.PI / 2 - 0.15;
    band.position.set(0, 0.1, 0);
    head.add(band);
  }

  tagHierarchyNpc(root, id);

  const seed = id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const update = (t: number, active = true) => {
    if (!active) return;
    const ph = t * 2.1 + seed * 0.3;
    head.rotation.y = Math.sin(ph * 0.6) * 0.18;
    head.rotation.z = Math.sin(ph * 0.45) * 0.05;
    if (id === 'dj_nova') {
      // Rhythmic DJ booth groove
      head.position.y = 1.29 + Math.abs(Math.sin(t * 4.2)) * 0.04;
      leftArm.rotation.x = -0.75 + Math.sin(t * 5.2) * 0.18;
      rightArm.rotation.x = -0.75 + Math.cos(t * 5.2) * 0.22;
    } else if (id === 'chef_elena') {
      leftArm.rotation.x = -0.55;
      rightArm.rotation.x = -0.65 + Math.sin(t * 3.4) * 0.16;
    } else if (id === 'busker_leo') {
      // Rhythmic guitar strumming & gentle sway
      head.position.y = 1.29 + Math.sin(t * 3.2) * 0.02;
      leftArm.rotation.x = -0.78;
      leftArm.rotation.z = -0.25;
      rightArm.rotation.x = -0.85 + Math.sin(t * 7.8) * 0.22;
    } else {
      leftArm.rotation.x = Math.sin(ph) * 0.14;
      rightArm.rotation.x = -0.35 + Math.sin(ph * 0.9) * 0.22;
    }
  };

  return { id, root, head, leftArm, rightArm, update };
}

export interface CityTaxisHandle {
  group: THREE.Group;
  update: (t: number, lightsOn: boolean) => void;
}

function buildSingleYellowCab(): {
  car: THREE.Group;
  wheels: THREE.Mesh[];
  headlightMat: THREE.MeshBasicMaterial;
  signMat: THREE.MeshBasicMaterial;
} {
  const car = new THREE.Group();
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf4b41a, roughness: 0.42, metalness: 0.12 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xfdf7e7, roughness: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x3b6078, roughness: 0.18, metalness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: 0.72 });
  const checkerMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.65 });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff0b5 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xe63946 });
  const signMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });

  // Lower body
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.52, 2.75), yellowMat);
  body.position.y = 0.48;
  body.castShadow = true;
  car.add(body);

  // Side black trim band
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.41, 0.1, 2.55), checkerMat);
  band.position.y = 0.48;
  car.add(band);

  // Cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.44, 1.48), roofMat);
  cabin.position.set(0, 0.92, -0.08);
  cabin.castShadow = true;
  car.add(cabin);

  const windows = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.3, 1.32), glassMat);
  windows.position.set(0, 0.91, -0.08);
  car.add(windows);

  // Glowing TAXI roof beacon
  const taxiSign = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.22), signMat);
  taxiSign.position.set(0, 1.21, -0.02);
  car.add(taxiSign);

  // Headlights (+Z front) & Taillights (-Z back)
  for (const lx of [-0.46, 0.46]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.06), headlightMat);
    hl.position.set(lx, 0.48, 1.38);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.06), tailMat);
    tl.position.set(lx, 0.5, -1.38);
    car.add(hl, tl);
  }

  // 4 spinning wheels
  const wheels: THREE.Mesh[] = [];
  for (const wx of [-0.66, 0.66]) {
    for (const wz of [-0.82, 0.82]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12), darkMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.24, wz);
      wheel.castShadow = true;
      car.add(wheel);
      wheels.push(wheel);
    }
  }

  return { car, wheels, headlightMat, signMat };
}

/**
 * Places two animated yellow taxis cruising smoothly around the City Life boulevard loop:
 *  North lane z = 4.0 (-17.2 -> +17.2)
 *  East lane  x = 17.2 (4.0 -> 16.0)
 *  South lane z = 16.0 (+17.2 -> -17.2)
 *  West lane  x = -17.2 (16.0 -> 4.0)
 * Completely clear of fountain (0, 7.5), lamps (z=2.2), Nightclub, Bistro & Taxi kiosk!
 */
export function buildCityTaxis(cityGroup: THREE.Group): CityTaxisHandle {
  const group = new THREE.Group();
  cityGroup.add(group);

  const cab1 = buildSingleYellowCab();
  const cab2 = buildSingleYellowCab();
  group.add(cab1.car, cab2.car);

  const W = 34.4; // -17.2 .. +17.2
  const H = 12.0; //  4.0  .. +16.0
  const PERIM = 2 * (W + H);

  const sampleLoop = (dist: number): { x: number; z: number; yaw: number } => {
    const d = ((dist % PERIM) + PERIM) % PERIM;
    if (d < W) {
      // North avenue driving East (+X)
      return { x: -17.2 + d, z: 4.0, yaw: Math.PI / 2 };
    }
    if (d < W + H) {
      // East street driving South (+Z)
      const s = d - W;
      return { x: 17.2, z: 4.0 + s, yaw: 0 };
    }
    if (d < 2 * W + H) {
      // South boulevard driving West (-X)
      const s = d - (W + H);
      return { x: 17.2 - s, z: 16.0, yaw: -Math.PI / 2 };
    }
    // West avenue driving North (-Z)
    const s = d - (2 * W + H);
    return { x: -17.2, z: 16.0 - s, yaw: Math.PI };
  };

  return {
    group,
    update(t: number, lightsOn: boolean) {
      const speed = 3.2;
      const p1 = sampleLoop(t * speed);
      const p2 = sampleLoop(t * speed + PERIM * 0.5);

      cab1.car.position.set(p1.x, 0.44, p1.z);
      cab1.car.rotation.y = p1.yaw;
      cab2.car.position.set(p2.x, 0.44, p2.z);
      cab2.car.rotation.y = p2.yaw;

      const wheelRot = t * speed * 3.6;
      for (const w of cab1.wheels) w.rotation.x = wheelRot;
      for (const w of cab2.wheels) w.rotation.x = wheelRot;

      const headCol = lightsOn ? 0xfff5be : 0xe9e1be;
      const signCol = lightsOn ? 0xffdf4f : 0xf4c430;
      cab1.headlightMat.color.setHex(headCol);
      cab2.headlightMat.color.setHex(headCol);
      cab1.signMat.color.setHex(signCol);
      cab2.signMat.color.setHex(signCol);
    },
  };
}
