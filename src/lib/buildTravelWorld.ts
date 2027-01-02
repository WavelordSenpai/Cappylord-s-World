// ============================================================================
// CAPPYLORD — src/lib/buildTravelWorld.ts
// 3D Builder for:
//   1. Home Island parked vehicles (moored Boat, Seaplane, Train Halt)
//   2. City Life Island ONLY (City Streets, Marina Boutique + hinged door,
//      City Cafe, Harbour Bistro Restaurant + hinged door, Club Tide Nightclub
//      + double hinged doors + mirror ball + pulsing floor, Taxi Stand + moving cabs,
//      plus Coast Pier / Airstrip Runway / Rail Causeway & City NPCs)
//   3. Real-Time Onboard Transit Rig (Plane fly + land on runway, Boat deck + wake,
//      Train car + coastal rail bridge) with Pilot Maya, Capt. Cruz, Conductor Mateo.
// ============================================================================

import * as THREE from 'three';
import {
  buildCityTaxis,
  buildHumanNpc,
  type BuiltHumanNpc,
  type CityTaxisHandle,
} from './buildCityNpcs';
import {
  getTerrainHeight,
  type CityDoorsState,
  type TravelMode,
  type WorldCollider,
  type WorldRegion,
} from './worldData';

export interface RegionAtmosphere {
  skyTop: number;
  skyHorizon: number;
  fogColor: number;
  fogDensity: number;
}

export function getRegionAtmosphere(region: WorldRegion, isNight: boolean): RegionAtmosphere {
  if (region === 'city') {
    return isNight
      ? { skyTop: 0x161b33, skyHorizon: 0x352e4f, fogColor: 0x24223b, fogDensity: 0.0085 }
      : { skyTop: 0x5aa0db, skyHorizon: 0xf4dec6, fogColor: 0xe6d9cc, fogDensity: 0.0065 };
  }
  if (region === 'beach_country') {
    return isNight
      ? { skyTop: 0x0c1b3a, skyHorizon: 0x224168, fogColor: 0x193152, fogDensity: 0.0072 }
      : { skyTop: 0x3fa7e8, skyHorizon: 0xdff6ff, fogColor: 0xc9effb, fogDensity: 0.0058 };
  }
  if (region === 'mountain_country') {
    return isNight
      ? { skyTop: 0x121f36, skyHorizon: 0x2d4361, fogColor: 0x22334d, fogDensity: 0.0078 }
      : { skyTop: 0x4f8ec9, skyHorizon: 0xdae8f2, fogColor: 0xcadceb, fogDensity: 0.0072 };
  }
  if (region === 'snow_country') {
    return isNight
      ? { skyTop: 0x0d172b, skyHorizon: 0x283a5c, fogColor: 0x1d2c47, fogDensity: 0.009 }
      : { skyTop: 0x89aecb, skyHorizon: 0xeaf3fa, fogColor: 0xdce8f2, fogDensity: 0.0095 };
  }
  return { skyTop: 0x5baee9, skyHorizon: 0xd7f1fb, fogColor: 0xc7eaf7, fogDensity: 0.0085 };
}

function buildBoatModel(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x8b5a34, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf2e4c9, roughness: 0.72 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xfff6e3, roughness: 0.85, side: THREE.DoubleSide });
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x26929c, roughness: 0.65 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 3.3), hullMat);
  hull.position.y = 0.28;
  hull.castShadow = true;
  g.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.15, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.position.set(0, 0.28, 2.2);
  g.add(bow);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.14, 3.2), tealMat);
  stripe.position.y = 0.48;
  g.add(stripe);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.6, 1.25), trimMat);
  cabin.position.set(0, 0.76, -0.4);
  cabin.castShadow = true;
  g.add(cabin);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.1, 8), hullMat);
  mast.position.set(0, 1.9, 0.35);
  g.add(mast);

  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(0, 2.2);
  sailShape.lineTo(-1.4, 0.3);
  sailShape.closePath();
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), sailMat);
  sail.position.set(0, 1.0, 0.32);
  sail.rotation.y = Math.PI / 2;
  g.add(sail);

  return g;
}

function buildPlaneModel(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.55 });
  const coralMat = new THREE.MeshStandardMaterial({ color: 0xe66f4b, roughness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x7acae0, roughness: 0.25, metalness: 0.2 });
  const propMat = new THREE.MeshStandardMaterial({ color: 0x3b332d, roughness: 0.4 });

  const fuse = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 2.1, 6, 12), bodyMat);
  fuse.rotation.x = Math.PI / 2;
  fuse.position.y = 0.9;
  fuse.castShadow = true;
  g.add(fuse);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.16, 1.9), coralMat);
  stripe.position.set(0, 0.88, -0.1);
  g.add(stripe);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), glassMat);
  canopy.scale.set(0.95, 0.72, 1.35);
  canopy.position.set(0, 1.25, 0.45);
  g.add(canopy);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.1, 0.85), bodyMat);
  wing.position.set(0, 1.38, 0.18);
  wing.castShadow = true;
  g.add(wing);

  const wingTipL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.87), coralMat);
  wingTipL.position.set(-2.0, 1.38, 0.18);
  const wingTipR = wingTipL.clone();
  wingTipR.position.x = 2.0;
  g.add(wingTipL, wingTipR);

  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.65), coralMat);
  tailFin.position.set(0, 1.45, -1.35);
  const tailWing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.45), bodyMat);
  tailWing.position.set(0, 1.25, -1.35);
  g.add(tailFin, tailWing);

  for (const fx of [-0.62, 0.62]) {
    const fl = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 1.7, 4, 8), bodyMat);
    fl.rotation.x = Math.PI / 2;
    fl.position.set(fx, 0.18, 0.15);
    g.add(fl);
  }

  const propGroup = new THREE.Group();
  propGroup.name = 'propeller';
  propGroup.position.set(0, 0.9, 1.56);
  const bladeA = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.04), propMat);
  const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.95, 0.04), propMat);
  propGroup.add(bladeA, bladeB);
  g.add(propGroup);

  return g;
}

function buildTrainModel(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2c6e73, roughness: 0.65 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xd9a85b, roughness: 0.75 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4829, roughness: 0.82 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xaee8f5, roughness: 0.2, metalness: 0.15 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x292b30, roughness: 0.45 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 3.6), woodMat);
  chassis.position.y = 0.34;
  chassis.castShadow = true;
  g.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.25, 3.2), bodyMat);
  cabin.position.y = 1.05;
  cabin.castShadow = true;
  g.add(cabin);

  const windows = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.5, 2.5), glassMat);
  windows.position.y = 1.2;
  g.add(windows);

  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 3.35, 10, 1, false, 0, Math.PI), roofMat);
  roof.rotation.x = Math.PI / 2;
  roof.rotation.z = Math.PI / 2;
  roof.position.y = 1.66;
  g.add(roof);

  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe49e })
  );
  lamp.position.set(0, 0.82, 1.66);
  g.add(lamp);

  for (const wz of [-1.2, 0, 1.2]) {
    for (const wx of [-0.62, 0.62]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.22, wz);
      g.add(w);
    }
  }
  return g;
}

export interface OnboardTransitAnchors {
  cappyPos: THREE.Vector3;
  cappyYaw: number;
  shellyPos: THREE.Vector3;
  miloPos: THREE.Vector3;
  cocoPos: THREE.Vector3;
  vehiclePos: THREE.Vector3;
}

export interface TravelWorldHandle {
  npcInteractables: THREE.Object3D[];
  doorInteractables: THREE.Object3D[];
  update: (opts: {
    t: number;
    dt: number;
    region: WorldRegion;
    isNight: boolean;
    lightsOn: boolean;
    cityDoors: CityDoorsState;
    activeTransit: { active: boolean; mode: TravelMode; progress: number } | null;
  }) => {
    colliders: WorldCollider[];
    onboardAnchors: OnboardTransitAnchors | null;
  };
}

function smoothstep(e0: number, e1: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - e0) / Math.max(0.0001, e1 - e0)));
  return u * u * (3 - 2 * u);
}

function tagCityDoor(obj: THREE.Object3D, doorKey: keyof CityDoorsState): void {
  obj.userData.cityDoor = doorKey;
  obj.traverse((child) => {
    child.userData.cityDoor = doorKey;
  });
}

export function buildTravelWorld(
  scene: THREE.Scene,
  islandGroup: THREE.Group
): TravelWorldHandle {
  const npcInteractables: THREE.Object3D[] = [];
  const doorInteractables: THREE.Object3D[] = [];

  // =========================================================================
  // 1. HOME ISLAND DOCKED VEHICLES (moored Boat, Seaplane, Train Halt)
  // =========================================================================
  const islandVehicles = new THREE.Group();
  islandGroup.add(islandVehicles);

  const mooredBoat = buildBoatModel();
  mooredBoat.position.set(27.2, 0.08, -10.8);
  mooredBoat.rotation.y = -0.35;
  islandVehicles.add(mooredBoat);

  const mooredPlane = buildPlaneModel();
  mooredPlane.position.set(24.5, 0.08, 12.0);
  mooredPlane.rotation.y = -2.1;
  islandVehicles.add(mooredPlane);

  const trainHaltY = getTerrainHeight(-17.8, 13.8);
  const railGroup = new THREE.Group();
  railGroup.position.set(-17.8, trainHaltY, 13.8);
  railGroup.rotation.y = 0.62;
  const trackMat = new THREE.MeshStandardMaterial({ color: 0x45494e, roughness: 0.5 });
  const tieMat = new THREE.MeshStandardMaterial({ color: 0x6b4b2f, roughness: 0.88 });
  for (let i = -5; i <= 5; i++) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.07, 0.22), tieMat);
    tie.position.set(0, 0.04, i * 0.72);
    railGroup.add(tie);
  }
  for (const rx of [-0.62, 0.62]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 8.2), trackMat);
    rail.position.set(rx, 0.1, 0);
    railGroup.add(rail);
  }
  const platformDeck = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 4.4), tieMat);
  platformDeck.position.set(1.9, 0.15, 0);
  railGroup.add(platformDeck);
  const stationCar = buildTrainModel();
  stationCar.position.set(0, 0.12, -0.4);
  railGroup.add(stationCar);
  islandVehicles.add(railGroup);

  // =========================================================================
  // 2. CITY LIFE ISLAND (ONE New World First — Nightlife, Dining, Shops, Taxis)
  // =========================================================================
  const cityGroup = new THREE.Group();
  cityGroup.visible = false;
  scene.add(cityGroup);
  const cityColliders: WorldCollider[] = [];

  const streetlampMats: THREE.MeshBasicMaterial[] = [];
  const clubFloorTiles: Array<{ mat: THREE.MeshStandardMaterial; phase: number }> = [];
  const cityNpcs: BuiltHumanNpc[] = [];

  // Hinged door pivots (smoothly animated in update())
  let shopsDoorPivot: THREE.Group;
  let bistroDoorPivot: THREE.Group;
  let hotelDoorPivot: THREE.Group;
  let clubDoorLeftPivot: THREE.Group;
  let clubDoorRightPivot: THREE.Group;
  let mirrorBallGroup: THREE.Group;
  let clubSpotLight: THREE.PointLight;
  let bistroLight: THREE.PointLight;
  let hotelLight: THREE.PointLight;
  let photoFlashMat: THREE.MeshBasicMaterial;
  let cityTaxis: CityTaxisHandle;

  {
    const pavementMat = new THREE.MeshStandardMaterial({ color: 0x5c636e, roughness: 0.9 });
    const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x303640, roughness: 0.92 });
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xc8bfae, roughness: 0.84 });
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x22b5ca, roughness: 0.2, transparent: true, opacity: 0.88 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8d633e, roughness: 0.8 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x452d1d, roughness: 0.85 });
    const glassDoorMat = new THREE.MeshStandardMaterial({
      color: 0xbfe9f5,
      roughness: 0.15,
      metalness: 0.2,
      transparent: true,
      opacity: 0.65,
    });

    // Surrounding ocean harbour
    const citySea = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), waterMat);
    citySea.rotation.x = -Math.PI / 2;
    citySea.position.y = 0.08;
    cityGroup.add(citySea);

    // Harbor City island platform (X: -20..+19, Z: -18..+20)
    const cityPlatform = new THREE.Mesh(new THREE.BoxGeometry(39.5, 0.44, 38.0), pavementMat);
    cityPlatform.position.set(-0.5, 0.22, 1.0);
    cityPlatform.receiveShadow = true;
    cityGroup.add(cityPlatform);

    // Seawall coping around city edges
    const seawallMat = new THREE.MeshStandardMaterial({ color: 0xa89f91, roughness: 0.85 });
    const wallEast = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.56, 38.2), seawallMat);
    wallEast.position.set(19.25, 0.28, 1.0);
    const wallWest = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.56, 38.2), seawallMat);
    wallWest.position.set(-20.25, 0.28, 1.0);
    cityGroup.add(wallEast, wallWest);

    // Boulevard Road Loop for Yellow Taxis (clear of sidewalks & central plaza)
    const laneN = new THREE.Mesh(new THREE.BoxGeometry(35.8, 0.025, 2.4), asphaltMat);
    laneN.position.set(0, 0.45, 4.0);
    const laneS = new THREE.Mesh(new THREE.BoxGeometry(35.8, 0.025, 2.4), asphaltMat);
    laneS.position.set(0, 0.45, 16.0);
    const laneE = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.025, 14.4), asphaltMat);
    laneE.position.set(17.2, 0.45, 10.0);
    const laneW = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.025, 14.4), asphaltMat);
    laneW.position.set(-17.2, 0.45, 10.0);
    cityGroup.add(laneN, laneS, laneE, laneW);

    // Yellow dashed lane center lines
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.7 });
    for (let dx = -15; dx <= 15; dx += 3) {
      const dn = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.03, 0.14), dashMat);
      dn.position.set(dx, 0.455, 4.0);
      const ds = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.03, 0.14), dashMat);
      ds.position.set(dx, 0.455, 16.0);
      cityGroup.add(dn, ds);
    }

    // North Promenade Walk + Crosswalk stripes at X = -3..3
    const promenade = new THREE.Mesh(new THREE.BoxGeometry(34, 0.05, 8.6), sidewalkMat);
    promenade.position.set(0, 0.45, -2.2);
    promenade.receiveShadow = true;
    cityGroup.add(promenade);

    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.8 });
    for (let sx = -3.6; sx <= 3.6; sx += 1.8) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.035, 2.5), stripeMat);
      st.position.set(sx, 0.458, 4.0);
      cityGroup.add(st);
    }

    // Plaza Fountain at (0, 7.5)
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.78 });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 0.55, 20), stoneMat);
    basin.position.set(0, 0.65, 7.5);
    const fWater = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.1, 20), waterMat);
    fWater.position.set(0, 0.9, 7.5);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.5, 12), stoneMat);
    spire.position.set(0, 1.35, 7.5);
    cityGroup.add(basin, fWater, spire);
    cityColliders.push({ kind: 'circle', x: 0, z: 7.5, r: 2.35, tag: 'city_fountain' });

    // East Boat Dock / Pier (21.5, -5.0) + Moored City Ferry Boat
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.24, 2.8), woodMat);
    pierDeck.position.set(21.8, 0.5, -5.0);
    pierDeck.receiveShadow = true;
    cityGroup.add(pierDeck);
    const cityBoat = buildBoatModel();
    cityBoat.position.set(26.5, 0.08, -5.0);
    cityBoat.rotation.y = Math.PI * 0.12;
    cityGroup.add(cityBoat);

    // East Coastal Seaplane / Airport Runway (x: 19.2..27.5, z: 4.5..8.5)
    const runway = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.2, 4.4), asphaltMat);
    runway.position.set(23.2, 0.35, 6.5);
    cityGroup.add(runway);
    for (let rx = 20.0; rx <= 26.5; rx += 1.6) {
      const rStripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.02, 0.18), stripeMat);
      rStripe.position.set(rx, 0.46, 6.5);
      cityGroup.add(rStripe);
    }
    const cityPlane = buildPlaneModel();
    cityPlane.position.set(23.5, 0.46, 11.4);
    cityPlane.rotation.y = -Math.PI * 0.65;
    cityGroup.add(cityPlane);

    // West Coastal Rail Causeway & Station (-21.0, 2.0)
    const railBridge = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.26, 2.8), stoneMat);
    railBridge.position.set(-24.2, 0.34, 2.0);
    cityGroup.add(railBridge);
    for (const rz of [-0.62, 0.62]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.08, 0.08), asphaltMat);
      rail.position.set(-23.2, 0.5, 2.0 + rz);
      cityGroup.add(rail);
    }
    const cityTram = buildTrainModel();
    cityTram.position.set(-21.2, 0.46, 2.0);
    cityTram.rotation.y = Math.PI / 2;
    cityGroup.add(cityTram);

    // Automatic Dusk/Night Boulevard Streetlamps
    for (const lx of [-14, -5, 5, 14]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.1, 3.3, 8),
        new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.45 })
      );
      post.position.set(lx, 2.1, 2.1);
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe49b });
      streetlampMats.push(bulbMat);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bulbMat);
      bulb.position.set(lx, 3.85, 2.1);
      cityGroup.add(post, bulb);
      cityColliders.push({ kind: 'circle', x: lx, z: 2.1, r: 0.35, tag: 'streetlamp' });
    }

    // ── A. CITY SHOPS / MARINA BOUTIQUE (-11.5, -9.2) with Hinged Door ─────
    const shopColors = [0xd97354, 0x4b8f8c, 0xd8a74a];
    shopColors.forEach((col, i) => {
      const bx = -16.3 + i * 4.8;
      const bz = -9.2;
      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 4.6 + (i % 2) * 1.1, 4.4),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.8 })
      );
      bldg.position.set(bx, 2.7, bz);
      bldg.castShadow = true;
      cityGroup.add(bldg);

      // Warm lit window display
      const winGlow = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 1.4, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xffe3a6 })
      );
      winGlow.position.set(bx, 1.65, bz + 2.22);
      cityGroup.add(winGlow);

      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(4.0, 0.2, 1.4),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xf6ebd6 : 0xe36252, roughness: 0.7 })
      );
      awning.position.set(bx, 2.65, bz + 2.75);
      awning.rotation.x = 0.28;
      cityGroup.add(awning);
      cityColliders.push({ kind: 'aabb', minX: bx - 2.3, maxX: bx + 2.3, minZ: bz - 2.3, maxZ: bz + 2.4, tag: `city_shop_${i}` });
    });

    // Boutique Hinged Door attached to center Marina Boutique (-11.5, -6.95)
    shopsDoorPivot = new THREE.Group();
    shopsDoorPivot.position.set(-12.15, 0.45, -6.92);
    const shopsDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.0, 0.1), glassDoorMat);
    shopsDoorLeaf.position.set(0.65, 1.0, 0);
    const shopsDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.34, 2.04, 0.12), darkWoodMat);
    shopsDoorFrame.position.set(0.65, 1.0, 0);
    // Keep glass pane visible over frame edge
    shopsDoorFrame.scale.set(1.0, 1.0, 0.3);
    const shopsHandle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), dashMat);
    shopsHandle.position.set(1.12, 1.0, 0.08);
    shopsDoorPivot.add(shopsDoorFrame, shopsDoorLeaf, shopsHandle);
    tagCityDoor(shopsDoorPivot, 'shopsOpen');
    doorInteractables.push(shopsDoorPivot);
    cityGroup.add(shopsDoorPivot);

    const npcPriya = buildHumanNpc('shopkeeper_priya');
    npcPriya.root.position.set(-11.5, 0.45, -4.8);
    npcPriya.root.rotation.y = 0;
    cityGroup.add(npcPriya.root);
    cityNpcs.push(npcPriya);
    npcInteractables.push(npcPriya.root);

    // ── B. CITY CAFE (+11.8, -9.2) + Terrace Umbrellas ─────────────────────
    const cafeBldg = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 4.4, 4.4),
      new THREE.MeshStandardMaterial({ color: 0xb85d44, roughness: 0.82 })
    );
    cafeBldg.position.set(12.0, 2.6, -9.2);
    cafeBldg.castShadow = true;
    const cafeWin = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 1.6, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xffe4a8 })
    );
    cafeWin.position.set(12.0, 1.8, -6.96);
    cityGroup.add(cafeBldg, cafeWin);
    cityColliders.push({ kind: 'aabb', minX: 8.2, maxX: 15.8, minZ: -11.6, maxZ: -6.8, tag: 'city_cafe_building' });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.14, 5.2), woodMat);
    deck.position.set(11.8, 0.48, -3.5);
    cityGroup.add(deck);

    for (const [ux, uz] of [
      [9.4, -3.4],
      [13.8, -3.4],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), darkWoodMat);
      pole.position.set(ux, 1.65, uz);
      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(1.45, 0.55, 8),
        new THREE.MeshStandardMaterial({ color: 0xec6d53, roughness: 0.72 })
      );
      canopy.position.set(ux, 2.8, uz);
      const tbl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.62, 0.68, 12),
        new THREE.MeshStandardMaterial({ color: 0xf4ecdd, roughness: 0.6 })
      );
      tbl.position.set(ux, 0.84, uz);
      cityGroup.add(pole, canopy, tbl);
      cityColliders.push({ kind: 'circle', x: ux, z: uz, r: 0.85, tag: 'cafe_table' });
    }

    // ── C. CLUB TIDE NIGHTCLUB (-11.5, 11.4) + Hinged Double Doors + Mirror Ball + Dance Floor ──
    const clubBldgMat = new THREE.MeshStandardMaterial({ color: 0x192038, roughness: 0.7 });
    const neonTealMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const neonPinkMat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

    const clubBack = new THREE.Mesh(new THREE.BoxGeometry(7.6, 4.4, 3.2), clubBldgMat);
    clubBack.position.set(-11.5, 2.6, 12.2);
    clubBack.castShadow = true;
    cityGroup.add(clubBack);
    cityColliders.push({ kind: 'aabb', minX: -15.4, maxX: -7.6, minZ: 10.6, maxZ: 14.0, tag: 'club_tide_building' });

    // Glowing marquee canopy facing North (-Z)
    const clubCanopy = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.24, 2.8), clubBldgMat);
    clubCanopy.position.set(-11.5, 3.65, 9.2);
    const clubNeonBar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.22, 0.16), neonTealMat);
    clubNeonBar.position.set(-11.5, 3.9, 7.82);
    const clubNeonSub = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 0.16), neonPinkMat);
    clubNeonSub.position.set(-11.5, 4.25, 10.55);
    cityGroup.add(clubCanopy, clubNeonBar, clubNeonSub);

    // Side pillars leaving open dance floor patio + door frame
    for (const px of [-15.1, -7.9]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.2, 10), clubBldgMat);
      col.position.set(px, 2.05, 7.9);
      cityGroup.add(col);
      cityColliders.push({ kind: 'circle', x: px, z: 7.9, r: 0.35, tag: 'club_pillar' });
    }

    // Illuminated Dance Floor (4x3 grid of emissive tiles at x: -13.9..-9.1, z: 6.6..9.6)
    const danceColors = [0x38bdf8, 0xa855f7, 0xf472b6, 0xfacc15];
    for (let gx = 0; gx < 4; gx++) {
      for (let gz = 0; gz < 3; gz++) {
        const col = danceColors[(gx + gz) % danceColors.length];
        const tMat = new THREE.MeshStandardMaterial({
          color: 0x161b29,
          emissive: new THREE.Color(col),
          emissiveIntensity: 0.55,
          roughness: 0.3,
        });
        const tile = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 0.94), tMat);
        tile.position.set(-13.3 + gx * 1.2, 0.49, 7.0 + gz * 1.0);
        cityGroup.add(tile);
        clubFloorTiles.push({ mat: tMat, phase: gx * 0.8 + gz * 1.1 });
      }
    }

    // Hinged Double Doors at Club Tide Threshold (x: -11.5, z: 10.45)
    clubDoorLeftPivot = new THREE.Group();
    clubDoorLeftPivot.position.set(-12.75, 0.45, 10.45);
    const cDoorL = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 2.15, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x263252, roughness: 0.45 })
    );
    cDoorL.position.set(0.61, 1.08, 0);
    const cTrimL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.14), neonTealMat);
    cTrimL.position.set(1.05, 1.1, 0);
    clubDoorLeftPivot.add(cDoorL, cTrimL);
    tagCityDoor(clubDoorLeftPivot, 'nightclubOpen');
    doorInteractables.push(clubDoorLeftPivot);
    cityGroup.add(clubDoorLeftPivot);

    clubDoorRightPivot = new THREE.Group();
    clubDoorRightPivot.position.set(-10.25, 0.45, 10.45);
    const cDoorR = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 2.15, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x263252, roughness: 0.45 })
    );
    cDoorR.position.set(-0.61, 1.08, 0);
    const cTrimR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.14), neonPinkMat);
    cTrimR.position.set(-1.05, 1.1, 0);
    clubDoorRightPivot.add(cDoorR, cTrimR);
    tagCityDoor(clubDoorRightPivot, 'nightclubOpen');
    doorInteractables.push(clubDoorRightPivot);
    cityGroup.add(clubDoorRightPivot);

    // Spinning Mirror Ball + Club Light
    mirrorBallGroup = new THREE.Group();
    mirrorBallGroup.position.set(-11.5, 3.05, 8.2);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6), asphaltMat);
    stem.position.y = 0.3;
    const sphere = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.42, 1),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.14, flatShading: true })
    );
    mirrorBallGroup.add(stem, sphere);
    cityGroup.add(mirrorBallGroup);

    clubSpotLight = new THREE.PointLight(0x38bdf8, 1.6, 12);
    clubSpotLight.position.set(-11.5, 2.8, 8.4);
    cityGroup.add(clubSpotLight);

    // DJ Booth & DJ Nova
    const djBooth = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.92, 0.85),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    djBooth.position.set(-11.5, 0.95, 7.2);
    const deckDiscL = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 12), dashMat);
    deckDiscL.position.set(-12.0, 1.44, 7.2);
    const deckDiscR = deckDiscL.clone();
    deckDiscR.position.x = -11.0;
    cityGroup.add(djBooth, deckDiscL, deckDiscR);
    cityColliders.push({ kind: 'aabb', minX: -12.6, maxX: -10.4, minZ: 6.7, maxZ: 7.7, tag: 'dj_booth' });

    const npcNova = buildHumanNpc('dj_nova');
    npcNova.root.position.set(-11.5, 0.48, 8.1);
    npcNova.root.rotation.y = Math.PI;
    cityGroup.add(npcNova.root);
    cityNpcs.push(npcNova);
    npcInteractables.push(npcNova.root);

    // ── D. HARBOUR BISTRO RESTAURANT (11.5, 11.4) + Hinged Door + Chef Elena ──
    const bistroWallMat = new THREE.MeshStandardMaterial({ color: 0x9b4b38, roughness: 0.82 });
    const bistroBldg = new THREE.Mesh(new THREE.BoxGeometry(7.4, 4.2, 3.4), bistroWallMat);
    bistroBldg.position.set(11.5, 2.55, 12.1);
    bistroBldg.castShadow = true;
    const bistroWin = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 1.5, 0.1),
      new THREE.MeshBasicMaterial({ color: 0xffd98e })
    );
    bistroWin.position.set(13.3, 1.85, 10.38);
    const bistroDeck = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.14, 4.6), woodMat);
    bistroDeck.position.set(11.5, 0.48, 8.2);
    cityGroup.add(bistroBldg, bistroWin, bistroDeck);
    cityColliders.push({ kind: 'aabb', minX: 7.6, maxX: 15.4, minZ: 10.4, maxZ: 14.0, tag: 'harbour_bistro_building' });

    // Hinged Bistro Door at (9.6, 0.48, 10.38)
    bistroDoorPivot = new THREE.Group();
    bistroDoorPivot.position.set(8.95, 0.48, 10.38);
    const bDoor = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.05, 0.12), darkWoodMat);
    bDoor.position.set(0.65, 1.03, 0);
    const bWindow = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.9, 0.14), glassDoorMat);
    bWindow.position.set(0.65, 1.32, 0);
    const bHandle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), dashMat);
    bHandle.position.set(1.12, 1.0, -0.09);
    bistroDoorPivot.add(bDoor, bWindow, bHandle);
    tagCityDoor(bistroDoorPivot, 'restaurantOpen');
    doorInteractables.push(bistroDoorPivot);
    cityGroup.add(bistroDoorPivot);

    // Patio dining tables & glowing pendant lamps
    const bistroAwning = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.2, 2.6),
      new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.72 })
    );
    bistroAwning.position.set(11.5, 3.05, 9.1);
    bistroAwning.rotation.x = -0.18;
    cityGroup.add(bistroAwning);

    for (const [bx, bz] of [
      [9.2, 7.6],
      [13.6, 7.6],
    ]) {
      const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.7, 12), darkWoodMat);
      tbl.position.set(bx, 0.85, bz);
      const cloth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.66, 0.68, 0.08, 12),
        new THREE.MeshStandardMaterial({ color: 0xfff3e2, roughness: 0.85 })
      );
      cloth.position.set(bx, 1.22, bz);
      const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe49b });
      streetlampMats.push(lampBulbMat);
      const pLamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), lampBulbMat);
      pLamp.position.set(bx, 2.55, bz);
      cityGroup.add(tbl, cloth, pLamp);
      cityColliders.push({ kind: 'circle', x: bx, z: bz, r: 0.8, tag: 'bistro_table' });
    }
    bistroLight = new THREE.PointLight(0xffb866, 1.8, 11);
    bistroLight.position.set(11.5, 2.6, 8.2);
    cityGroup.add(bistroLight);

    const npcElena = buildHumanNpc('chef_elena');
    npcElena.root.position.set(11.5, 0.5, 8.3);
    npcElena.root.rotation.y = Math.PI;
    cityGroup.add(npcElena.root);
    cityNpcs.push(npcElena);
    npcInteractables.push(npcElena.root);

    // ── E. TAXI STAND (0, 12.8) + Driver Sam + Moving Yellow Cabs ──────────
    const taxiSignPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.6, 8), asphaltMat);
    taxiSignPost.position.set(0, 1.7, 13.5);
    const taxiBeacon = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.44, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    taxiBeacon.position.set(0, 3.05, 13.5);
    const taxiShelterRoof = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.18, 1.6),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 })
    );
    taxiShelterRoof.position.set(-1.3, 2.5, 13.4);
    const taxiBench = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 0.55), woodMat);
    taxiBench.position.set(-1.4, 0.68, 13.3);
    cityGroup.add(taxiSignPost, taxiBeacon, taxiShelterRoof, taxiBench);
    cityColliders.push({ kind: 'circle', x: 0, z: 13.5, r: 0.45, tag: 'taxi_sign' });
    cityColliders.push({ kind: 'aabb', minX: -2.4, maxX: -0.4, minZ: 12.9, maxZ: 13.7, tag: 'taxi_bench' });

    const npcSam = buildHumanNpc('driver_sam');
    npcSam.root.position.set(1.9, 0.45, 12.2);
    npcSam.root.rotation.y = Math.PI;
    cityGroup.add(npcSam.root);
    cityNpcs.push(npcSam);
    npcInteractables.push(npcSam.root);

    // ── F. STREET FOOD STALL (-4.8, 10.6) ─────────────────────────────────
    {
      const sf = new THREE.Group();
      sf.position.set(-4.8, 0.45, 10.6);
      const cartBody = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 0.92, 1.3),
        new THREE.MeshStandardMaterial({ color: 0xb84c35, roughness: 0.72 })
      );
      cartBody.position.y = 0.48;
      cartBody.castShadow = true;
      const counterTop = new THREE.Mesh(
        new THREE.BoxGeometry(2.7, 0.1, 1.48),
        woodMat
      );
      counterTop.position.y = 0.96;
      const grill = new THREE.Mesh(
        new THREE.BoxGeometry(1.0, 0.12, 0.7),
        new THREE.MeshStandardMaterial({ color: 0x2a2e35, metalness: 0.65, roughness: 0.35 })
      );
      grill.position.set(-0.55, 1.05, -0.05);
      const ember = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.04, 0.52),
        new THREE.MeshBasicMaterial({ color: 0xff8a3d })
      );
      ember.position.set(-0.55, 1.12, -0.05);
      const basketMat = new THREE.MeshStandardMaterial({ color: 0xd9a760, roughness: 0.88 });
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.2, 10), basketMat);
      basket.position.set(0.65, 1.11, 0.05);
      for (const px of [-1.15, 1.15]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.25, 8), darkWoodMat);
        post.position.set(px, 1.14, -0.45);
        sf.add(post);
      }
      const awningA = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 0.14, 1.75),
        new THREE.MeshStandardMaterial({ color: 0xf4e6c9, roughness: 0.75 })
      );
      awningA.position.set(0, 2.28, 0.1);
      awningA.rotation.x = 0.18;
      const awningStripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.92, 0.06, 0.62),
        new THREE.MeshStandardMaterial({ color: 0xd9533b, roughness: 0.75 })
      );
      awningStripe.position.set(0, 2.34, 0.42);
      awningStripe.rotation.x = 0.18;
      const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
      streetlampMats.push(lanternMat);
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), lanternMat);
      lantern.position.set(0, 1.98, 0.72);
      for (const sx of [-0.7, 0.7]) {
        const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.52, 10), woodMat);
        stool.position.set(sx, 0.26, 1.18);
        sf.add(stool);
      }
      sf.add(cartBody, counterTop, grill, ember, basket, awningA, awningStripe, lantern);
      cityGroup.add(sf);
      cityColliders.push({ kind: 'aabb', minX: -6.2, maxX: -3.4, minZ: 9.8, maxZ: 11.4, tag: 'city_street_food' });
    }

    // ── G. PHOTO BOOTH (4.8, 10.6) ────────────────────────────────────────
    {
      const pb = new THREE.Group();
      pb.position.set(4.8, 0.45, 10.6);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.65, 2.45, 1.45),
        new THREE.MeshStandardMaterial({ color: 0x2f8f8f, roughness: 0.48, metalness: 0.12 })
      );
      body.position.y = 1.225;
      body.castShadow = true;
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(1.76, 0.18, 1.56),
        new THREE.MeshStandardMaterial({ color: 0xf4ecdc, roughness: 0.55 })
      );
      trim.position.y = 2.45;
      const curtain = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 1.72, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x8b2c3f, roughness: 0.92 })
      );
      curtain.position.set(0, 0.96, -0.74);
      const marquee = new THREE.Mesh(
        new THREE.BoxGeometry(1.42, 0.34, 0.14),
        new THREE.MeshBasicMaterial({ color: 0xffe49e })
      );
      marquee.position.set(0, 2.15, -0.74);
      photoFlashMat = new THREE.MeshBasicMaterial({ color: 0xfffdf2 });
      const flashPanel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.06), photoFlashMat);
      flashPanel.position.set(0.54, 1.55, -0.74);
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.55, 10), darkWoodMat);
      stool.position.set(0, 0.28, -1.08);
      pb.add(body, trim, curtain, marquee, flashPanel, stool);
      cityGroup.add(pb);
      cityColliders.push({ kind: 'aabb', minX: 3.9, maxX: 5.7, minZ: 9.8, maxZ: 11.4, tag: 'city_photo_booth' });
    }

    // ── H. BUSKER / LIVE MUSIC CORNER (0, -2.2) ───────────────────────────
    {
      const bk = new THREE.Group();
      bk.position.set(0, 0.48, -2.2);
      const rug = new THREE.Mesh(
        new THREE.CylinderGeometry(1.85, 1.88, 0.04, 24),
        new THREE.MeshStandardMaterial({ color: 0x8f4338, roughness: 0.94 })
      );
      rug.position.y = 0.02;
      const rugRing = new THREE.Mesh(
        new THREE.RingGeometry(1.15, 1.45, 24),
        new THREE.MeshStandardMaterial({ color: 0xe6b865, roughness: 0.9, side: THREE.DoubleSide })
      );
      rugRing.rotation.x = -Math.PI / 2;
      rugRing.position.y = 0.045;
      // Acoustic guitar on stand
      const guitar = new THREE.Group();
      guitar.position.set(-0.75, 0.42, -0.2);
      guitar.rotation.z = -0.18;
      const gBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.3, 0.14, 12),
        new THREE.MeshStandardMaterial({ color: 0xc27b3a, roughness: 0.58 })
      );
      gBody.rotation.x = Math.PI / 2;
      const gNeck = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 0.06), darkWoodMat);
      gNeck.position.set(0, 0.48, 0);
      guitar.add(gBody, gNeck);
      // Mic stand
      const micBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.05, 10), asphaltMat);
      micBase.position.set(0.35, 0.05, -0.15);
      const micPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.45, 8), asphaltMat);
      micPole.position.set(0.35, 0.78, -0.15);
      const micHead = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xb8c2cc, metalness: 0.85, roughness: 0.28 })
      );
      micHead.position.set(0.35, 1.54, -0.15);
      // Open guitar case for coins
      const gCase = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.14, 0.42),
        new THREE.MeshStandardMaterial({ color: 0x3b2a22, roughness: 0.82 })
      );
      gCase.position.set(0, 0.08, 0.72);
      const caseLining = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.04, 0.32),
        new THREE.MeshStandardMaterial({ color: 0x7a2638, roughness: 0.92 })
      );
      caseLining.position.set(0, 0.16, 0.72);
      // Shiny coins dropped inside open guitar case
      const coinMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, metalness: 0.8, roughness: 0.25 });
      for (const [cx, cz] of [[-0.22, 0.68], [-0.05, 0.75], [0.14, 0.7], [0.26, 0.76]]) {
        const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.015, 10), coinMat);
        coin.position.set(cx, 0.19, cz);
        bk.add(coin);
      }
      // Small upside-down tip hat beside case
      const tipHat = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.14, 0.12, 12),
        new THREE.MeshStandardMaterial({ color: 0x3b2c26, roughness: 0.85 })
      );
      tipHat.position.set(0.75, 0.08, 0.56);
      const hatCoin = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.015, 10), coinMat);
      hatCoin.position.set(0.75, 0.15, 0.56);
      // Twin poles & string lights
      for (const px of [-1.75, 1.75]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 2.55, 8), darkWoodMat);
        pole.position.set(px, 1.28, -0.65);
        bk.add(pole);
      }
      for (let i = -3; i <= 3; i++) {
        const bm = new THREE.MeshBasicMaterial({ color: 0xffe296 });
        streetlampMats.push(bm);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 6), bm);
        bulb.position.set(i * 0.5, 2.38 - Math.cos(i * 0.35) * 0.18, -0.65);
        bk.add(bulb);
      }
      bk.add(rug, rugRing, guitar, micBase, micPole, micHead, gCase, caseLining, tipHat, hatCoin);
      // Busker Leo musician NPC already playing at Busker Corner
      const npcLeo = buildHumanNpc('busker_leo');
      npcLeo.root.position.set(0.0, 0.04, -0.15);
      npcLeo.root.rotation.y = 0;
      bk.add(npcLeo.root);
      cityNpcs.push(npcLeo);
      npcInteractables.push(npcLeo.root);
      cityGroup.add(bk);
    }

    // ── I. SOUVENIR SHOP (-1.6, -9.2) ─────────────────────────────────────
    {
      const sv = new THREE.Group();
      sv.position.set(-1.6, 0.45, -9.2);
      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 3.85, 4.1),
        new THREE.MeshStandardMaterial({ color: 0x2e8682, roughness: 0.76 })
      );
      bldg.position.y = 1.925;
      bldg.castShadow = true;
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(4.65, 0.28, 4.35),
        new THREE.MeshStandardMaterial({ color: 0xf6eedb, roughness: 0.68 })
      );
      trim.position.y = 3.92;
      const winGlow = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 1.45, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xffe5a8 })
      );
      winGlow.position.set(0, 1.55, 2.08);
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(4.5, 0.18, 1.35),
        new THREE.MeshStandardMaterial({ color: 0xe6a145, roughness: 0.72 })
      );
      awning.position.set(0, 2.68, 2.62);
      awning.rotation.x = 0.24;
      // Outdoor postcard & keepsake display rack
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.25, 0.35), woodMat);
      rack.position.set(1.5, 0.62, 2.55);
      for (let r = 0; r < 3; r++) {
        const card = new THREE.Mesh(
          new THREE.BoxGeometry(0.26, 0.32, 0.04),
          new THREE.MeshStandardMaterial({ color: [0xf472b6, 0x38bdf8, 0xfacc15][r], roughness: 0.65 })
        );
        card.position.set(1.22 + r * 0.28, 0.92, 2.75);
        sv.add(card);
      }
      sv.add(bldg, trim, winGlow, awning, rack);
      cityGroup.add(sv);
      cityColliders.push({ kind: 'aabb', minX: -3.9, maxX: 0.7, minZ: -11.3, maxZ: -6.9, tag: 'city_souvenir_shop' });
    }

    // ── J. HARBOUR HOTEL (4.2, -9.6) with Hinged Lobby Door ───────────────
    {
      const ht = new THREE.Group();
      ht.position.set(4.2, 0.45, -9.6);
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xf0e4cf, roughness: 0.78 });
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a44d, metalness: 0.72, roughness: 0.32 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(5.0, 7.2, 4.4), wallMat);
      body.position.y = 3.6;
      body.castShadow = true;
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(5.35, 0.32, 4.75), brassMat);
      cornice.position.y = 7.28;
      const signStrip = new THREE.Mesh(
        new THREE.BoxGeometry(3.6, 0.48, 0.14),
        new THREE.MeshBasicMaterial({ color: 0xffe094 })
      );
      signStrip.position.set(0, 6.72, 2.26);
      // Warm guest windows across upper 2 stories
      for (const floorY of [3.5, 5.25]) {
        for (const wx of [-1.45, 0, 1.45]) {
          const w = new THREE.Mesh(
            new THREE.BoxGeometry(0.86, 1.12, 0.08),
            new THREE.MeshBasicMaterial({ color: 0xffe6b0 })
          );
          w.position.set(wx, floorY, 2.22);
          ht.add(w);
        }
      }
      // Entrance canopy & brass pillars
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 0.2, 1.55),
        new THREE.MeshStandardMaterial({ color: 0x24464f, roughness: 0.6 })
      );
      canopy.position.set(0, 2.55, 2.95);
      for (const cx of [-1.18, 1.18]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.5, 10), brassMat);
        col.position.set(cx, 1.25, 3.55);
        ht.add(col);
      }
      ht.add(body, cornice, signStrip, canopy);
      cityGroup.add(ht);

      hotelLight = new THREE.PointLight(0xffcf7d, 1.8, 10);
      hotelLight.position.set(4.2, 2.7, -6.2);
      cityGroup.add(hotelLight);

      // Hinged Lobby Door tagged 'hotelOpen'
      hotelDoorPivot = new THREE.Group();
      hotelDoorPivot.position.set(3.55, 0.45, -7.36);
      const hLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.15, 0.1), glassDoorMat);
      hLeaf.position.set(0.65, 1.075, 0);
      const hFrame = new THREE.Mesh(new THREE.BoxGeometry(1.34, 2.18, 0.12), brassMat);
      hFrame.position.set(0.65, 1.075, 0);
      hFrame.scale.set(1, 1, 0.32);
      const hHandle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), brassMat);
      hHandle.position.set(1.12, 1.05, 0.09);
      hotelDoorPivot.add(hFrame, hLeaf, hHandle);
      tagCityDoor(hotelDoorPivot, 'hotelOpen');
      doorInteractables.push(hotelDoorPivot);
      cityGroup.add(hotelDoorPivot);

      cityColliders.push({ kind: 'aabb', minX: 1.6, maxX: 6.8, minZ: -11.9, maxZ: -7.25, tag: 'city_hotel' });
    }

    // Animated yellow cabs smoothly driving around boulevard loop
    cityTaxis = buildCityTaxis(cityGroup);
  }

  // =========================================================================
  // 2B. COSTA AZUL (beach_country) — Golden sand, palms, cabanas, surfboards
  // =========================================================================
  const beachGroup = new THREE.Group();
  beachGroup.visible = false;
  scene.add(beachGroup);
  const beachColliders: WorldCollider[] = [];
  let beachBoat: THREE.Group;
  let beachFireLight: THREE.PointLight;
  {
    const seaMat = new THREE.MeshStandardMaterial({ color: 0x16b5cc, roughness: 0.18, transparent: true, opacity: 0.9 });
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xf2d699, roughness: 0.92 });
    const duneMat = new THREE.MeshStandardMaterial({ color: 0xe6c47e, roughness: 0.95 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x805633, roughness: 0.88 });
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x2f8f53, roughness: 0.78 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x9b6b43, roughness: 0.82 });

    const sea = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = 0.06;
    beachGroup.add(sea);

    const sandBase = new THREE.Mesh(new THREE.CylinderGeometry(21, 24, 0.7, 32), sandMat);
    sandBase.scale.set(1.0, 1.0, 0.92);
    sandBase.position.set(-2.0, 0.1, 0);
    sandBase.receiveShadow = true;
    beachGroup.add(sandBase);

    // Soft coastal sand dune mound behind shore
    const dune = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 10), duneMat);
    dune.scale.set(1.8, 0.22, 0.9);
    dune.position.set(-8.5, 0.35, -10.5);
    beachGroup.add(dune);

    // Wooden pier jutting into east turquoise lagoon + moored boat
    const pier = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.24, 2.8), woodMat);
    pier.position.set(17.5, 0.45, -2.5);
    beachGroup.add(pier);
    for (const px of [14.5, 18.0, 21.2]) {
      for (const pz of [-3.6, -1.4]) {
        const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.3, 8), trunkMat);
        pile.position.set(px, 0.0, pz);
        beachGroup.add(pile);
      }
    }
    beachBoat = buildBoatModel();
    beachBoat.position.set(22.6, 0.08, -2.5);
    beachBoat.rotation.y = 0.35;
    beachGroup.add(beachBoat);

    // Striped beach cabanas / umbrellas + loungers
    const cabanaSpots: Array<[number, number, number]> = [
      [-6.5, -3.5, 0xe85f48],
      [4.5, -7.2, 0x2a9db8],
      [5.2, 6.2, 0xf2b73a],
    ];
    for (const [ux, uz, col] of cabanaSpots) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.5, 8), woodMat);
      pole.position.set(ux, 1.65, uz);
      const top = new THREE.Mesh(
        new THREE.ConeGeometry(1.9, 0.72, 10),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 })
      );
      top.position.set(ux, 2.95, uz);
      const lounger = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 0.28, 1.9),
        new THREE.MeshStandardMaterial({ color: 0xfff8eb, roughness: 0.85 })
      );
      lounger.position.set(ux + 0.9, 0.56, uz + 0.2);
      beachGroup.add(pole, top, lounger);
      beachColliders.push({ kind: 'circle', x: ux, z: uz, r: 0.9, tag: 'beach_umbrella' });
    }

    // Surfboard rack near shoreline
    const rack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 0.5), woodMat);
    rack.position.set(10.5, 0.52, 4.8);
    beachGroup.add(rack);
    const boardColors = [0xff7052, 0x28c7d9, 0xf7cf4a];
    boardColors.forEach((bc, idx) => {
      const board = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.24, 1.6, 4, 8),
        new THREE.MeshStandardMaterial({ color: bc, roughness: 0.35 })
      );
      board.scale.set(1.0, 1.0, 0.25);
      board.position.set(9.7 + idx * 0.8, 1.48, 4.8);
      board.rotation.z = (idx - 1) * 0.1;
      beachGroup.add(board);
    });
    beachColliders.push({ kind: 'aabb', minX: 9.1, maxX: 11.9, minZ: 4.3, maxZ: 5.3, tag: 'surfboard_rack' });

    // Leaning tropical palms
    const palmSpots: Array<[number, number, number]> = [
      [-12.5, -5.0, 0.18],
      [-11.2, 6.8, -0.15],
      [-3.5, -12.5, 0.12],
      [1.2, 11.8, -0.18],
      [-14.2, 1.5, 0.22],
      [8.5, -11.2, -0.14],
    ];
    for (const [px, pz, tilt] of palmSpots) {
      const pg = new THREE.Group();
      pg.position.set(px, 0.42, pz);
      pg.rotation.z = tilt;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 4.8, 8), trunkMat);
      trunk.position.y = 2.4;
      trunk.castShadow = true;
      pg.add(trunk);
      for (let f = 0; f < 6; f++) {
        const frond = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 2.45), frondMat);
        const ang = (f / 6) * Math.PI * 2;
        frond.position.set(Math.sin(ang) * 1.1, 4.75, Math.cos(ang) * 1.1);
        frond.rotation.y = ang;
        frond.rotation.x = 0.28;
        pg.add(frond);
      }
      beachGroup.add(pg);
      beachColliders.push({ kind: 'circle', x: px, z: pz, r: 0.6, tag: 'beach_palm' });
    }

    // Sunset stone bonfire pit
    const fireRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.18, 8, 12),
      new THREE.MeshStandardMaterial({ color: 0x7a7368, roughness: 0.92 })
    );
    fireRing.rotation.x = Math.PI / 2;
    fireRing.position.set(0, 0.5, 2.0);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 0.9, 8),
      new THREE.MeshBasicMaterial({ color: 0xff8c2b })
    );
    flame.position.set(0, 0.88, 2.0);
    beachFireLight = new THREE.PointLight(0xff9f45, 1.8, 12);
    beachFireLight.position.set(0, 1.4, 2.0);
    beachGroup.add(fireRing, flame, beachFireLight);
    beachColliders.push({ kind: 'circle', x: 0, z: 2.0, r: 1.0, tag: 'beach_bonfire' });
  }

  // =========================================================================
  // 2C. ANDES RIDGE (mountain_country) — Alpine peaks, pines, creek, lodge
  // =========================================================================
  const mountainGroup = new THREE.Group();
  mountainGroup.visible = false;
  scene.add(mountainGroup);
  const mountainColliders: WorldCollider[] = [];
  let lodgeFireLight: THREE.PointLight;
  {
    const mistSea = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: 0x456b82, roughness: 0.85 })
    );
    mistSea.rotation.x = -Math.PI / 2;
    mistSea.position.y = -0.25;
    mountainGroup.add(mistSea);

    const plateau = new THREE.Mesh(
      new THREE.CylinderGeometry(22.5, 26, 1.0, 28),
      new THREE.MeshStandardMaterial({ color: 0x4f7d52, roughness: 0.92 })
    );
    plateau.position.y = -0.05;
    plateau.receiveShadow = true;
    mountainGroup.add(plateau);

    // Sparkling mountain creek + stone footbridge
    const creek = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.08, 36),
      new THREE.MeshStandardMaterial({ color: 0x3ba8c4, roughness: 0.16, metalness: 0.12 })
    );
    creek.position.set(4.5, 0.44, 0);
    creek.rotation.y = 0.25;
    mountainGroup.add(creek);

    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.28, 3.0),
      new THREE.MeshStandardMaterial({ color: 0x8f8a82, roughness: 0.86 })
    );
    bridge.position.set(4.5, 0.56, 2.0);
    mountainGroup.add(bridge);

    // Ring of dramatic snow-capped alpine peaks around perimeter
    const peakMat = new THREE.MeshStandardMaterial({ color: 0x67727d, roughness: 0.92, flatShading: true });
    const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.72, flatShading: true });
    const peakConfigs: Array<[number, number, number, number]> = [
      [-18, -16, 14, 8.5],
      [-5, -21, 18, 10.0],
      [11, -18, 15, 8.8],
      [21, -7, 12, 7.5],
      [-21, 2, 13, 8.0],
      [-14, 18, 11, 7.2],
      [16, 15, 12, 7.6],
    ];
    for (const [mx, mz, mh, mr] of peakConfigs) {
      const mtn = new THREE.Mesh(new THREE.ConeGeometry(mr, mh, 7), peakMat);
      mtn.position.set(mx, mh * 0.42, mz);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(mr * 0.42, mh * 0.36, 7), snowCapMat);
      cap.position.set(mx, mh * 0.74, mz);
      mountainGroup.add(mtn, cap);
    }

    // Cozy timber alpine lodge with glowing hearth windows
    const lodge = new THREE.Group();
    lodge.position.set(-6.5, 0.45, -6.5);
    const lBody = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 3.6, 5.4),
      new THREE.MeshStandardMaterial({ color: 0x73492c, roughness: 0.88 })
    );
    lBody.position.y = 1.8;
    lBody.castShadow = true;
    const lRoof = new THREE.Mesh(
      new THREE.ConeGeometry(5.8, 2.8, 4),
      new THREE.MeshStandardMaterial({ color: 0x3b4852, roughness: 0.82 })
    );
    lRoof.rotation.y = Math.PI / 4;
    lRoof.position.y = 4.95;
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 2.4, 0.9),
      peakMat
    );
    chimney.position.set(2.2, 5.0, -1.2);
    for (const wx of [-1.8, 1.8]) {
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 1.1, 0.1),
        new THREE.MeshBasicMaterial({ color: 0xffd27d })
      );
      win.position.set(wx, 1.9, 2.72);
      lodge.add(win);
    }
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 2.0, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x472c1b, roughness: 0.86 })
    );
    door.position.set(0, 1.0, 2.73);
    lodge.add(lBody, lRoof, chimney, door);
    mountainGroup.add(lodge);
    mountainColliders.push({ kind: 'aabb', minX: -10.3, maxX: -2.7, minZ: -9.4, maxZ: -3.6, tag: 'alpine_lodge' });

    lodgeFireLight = new THREE.PointLight(0xffb85c, 2.1, 14);
    lodgeFireLight.position.set(-6.5, 2.4, -2.5);
    mountainGroup.add(lodgeFireLight);

    // Emerald alpine pine trees
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x225c3e, roughness: 0.86 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.9 });
    const pineCoords: Array<[number, number, number]> = [
      [-12.5, -1.2, 1.1],
      [-11.8, 7.2, 0.95],
      [11.5, -4.5, 1.2],
      [12.4, 5.2, 1.0],
      [-2.0, 10.5, 0.9],
      [2.5, -10.2, 1.05],
      [-13.0, -9.8, 1.15],
    ];
    for (const [px, pz, sc] of pineCoords) {
      const pg = new THREE.Group();
      pg.position.set(px, 0.45, pz);
      pg.scale.setScalar(sc);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.6, 7), trunkMat);
      t.position.y = 0.8;
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.4, 7), pineMat);
      c1.position.y = 2.2;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.0, 7), pineMat);
      c2.position.y = 3.5;
      pg.add(t, c1, c2);
      mountainGroup.add(pg);
      mountainColliders.push({ kind: 'circle', x: px, z: pz, r: 0.65, tag: 'alpine_pine' });
    }
  }

  // =========================================================================
  // 2D. FROSTHAVEN (snow_country) — Snow village, ice pond, cabins, snowman
  // =========================================================================
  const snowGroup = new THREE.Group();
  snowGroup.visible = false;
  scene.add(snowGroup);
  const snowColliders: WorldCollider[] = [];
  let snowFireLight: THREE.PointLight;
  {
    const coldSea = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: 0x3f6482, roughness: 0.35 })
    );
    coldSea.rotation.x = -Math.PI / 2;
    coldSea.position.y = -0.15;
    snowGroup.add(coldSea);

    const snowBase = new THREE.Mesh(
      new THREE.CylinderGeometry(22.0, 24.5, 0.9, 32),
      new THREE.MeshStandardMaterial({ color: 0xf1f6fb, roughness: 0.82 })
    );
    snowBase.position.y = 0.0;
    snowBase.receiveShadow = true;
    snowGroup.add(snowBase);

    // Frozen skating pond at (6.5, 4.5)
    const icePond = new THREE.Mesh(
      new THREE.CylinderGeometry(4.6, 4.6, 0.12, 24),
      new THREE.MeshStandardMaterial({ color: 0xaedff2, roughness: 0.12, metalness: 0.15 })
    );
    icePond.position.set(6.5, 0.44, 4.5);
    snowGroup.add(icePond);

    // Two cozy timber snow cabins with warm amber windows
    const cabinSpecs: Array<[number, number, number]> = [
      [-7.2, -7.2, 0.18],
      [7.4, -8.5, -0.22],
    ];
    for (const [cx, cz, ry] of cabinSpecs) {
      const cb = new THREE.Group();
      cb.position.set(cx, 0.45, cz);
      cb.rotation.y = ry;
      const walls = new THREE.Mesh(
        new THREE.BoxGeometry(5.2, 3.0, 4.2),
        new THREE.MeshStandardMaterial({ color: 0x69462d, roughness: 0.88 })
      );
      walls.position.y = 1.5;
      walls.castShadow = true;
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(4.2, 2.2, 4),
        new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.78 })
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 4.0;
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 1.0, 0.1),
        new THREE.MeshBasicMaterial({ color: 0xffd27a })
      );
      win.position.set(-1.1, 1.65, 2.12);
      const winR = win.clone();
      winR.position.x = 1.1;
      cb.add(walls, roof, win, winR);
      snowGroup.add(cb);
      snowColliders.push({ kind: 'circle', x: cx, z: cz, r: 3.1, tag: 'snow_cabin' });
    }

    // Snowman at (-3.5, 5.2)
    const sm = new THREE.Group();
    sm.position.set(-3.5, 0.45, 5.2);
    const sMat = new THREE.MeshStandardMaterial({ color: 0xfbfdff, roughness: 0.78 });
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), sMat);
    b1.position.y = 0.58;
    const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10), sMat);
    b2.position.y = 1.48;
    const b3 = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), sMat);
    b3.position.y = 2.12;
    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(0.33, 0.08, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xd94848, roughness: 0.9 })
    );
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.84;
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.34, 6),
      new THREE.MeshStandardMaterial({ color: 0xf0852b, roughness: 0.7 })
    );
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 2.12, 0.38);
    sm.add(b1, b2, b3, scarf, nose);
    snowGroup.add(sm);
    snowColliders.push({ kind: 'circle', x: -3.5, z: 5.2, r: 0.85, tag: 'snowman' });

    // Wooden sled beside snowman
    const sled = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.16, 1.85),
      new THREE.MeshStandardMaterial({ color: 0xa64b37, roughness: 0.75 })
    );
    sled.position.set(-1.3, 0.56, 6.2);
    sled.rotation.y = 0.45;
    snowGroup.add(sled);

    // Snow-laden spruce trees
    const spruceMat = new THREE.MeshStandardMaterial({ color: 0x264e44, roughness: 0.88 });
    const frostMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.75 });
    const spruceSpots: Array<[number, number]> = [
      [-13.0, -3.5],
      [-12.2, 7.8],
      [13.2, -3.0],
      [12.8, 9.2],
      [-1.0, -13.2],
      [1.2, 12.2],
    ];
    for (const [sx, sz] of spruceSpots) {
      const sg = new THREE.Group();
      sg.position.set(sx, 0.45, sz);
      const t = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.28, 1.5, 7),
        new THREE.MeshStandardMaterial({ color: 0x4f3624, roughness: 0.9 })
      );
      t.position.y = 0.75;
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.3, 7), spruceMat);
      c1.position.y = 2.1;
      const cap1 = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.1, 7), frostMat);
      cap1.position.y = 3.2;
      sg.add(t, c1, cap1);
      snowGroup.add(sg);
      snowColliders.push({ kind: 'circle', x: sx, z: sz, r: 0.7, tag: 'snow_spruce' });
    }

    // Warm village bonfire + glowing lamp posts
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.18, 8, 12),
      new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.92 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.48, 0.5);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.4, 0.85, 8),
      new THREE.MeshBasicMaterial({ color: 0xff8c2b })
    );
    flame.position.set(0, 0.88, 0.5);
    snowFireLight = new THREE.PointLight(0xffa94d, 2.2, 14);
    snowFireLight.position.set(0, 1.5, 0.5);
    snowGroup.add(ring, flame, snowFireLight);
    snowColliders.push({ kind: 'circle', x: 0, z: 0.5, r: 0.95, tag: 'snow_bonfire' });

    for (const [lx, lz] of [
      [-4.2, -2.5],
      [4.2, -2.5],
    ]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.09, 2.8, 8),
        new THREE.MeshStandardMaterial({ color: 0x263140, roughness: 0.45 })
      );
      post.position.set(lx, 1.85, lz);
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe49e })
      );
      glow.position.set(lx, 3.3, lz);
      snowGroup.add(post, glow);
    }
  }

  // =========================================================================
  // 3. LIVE REAL-TIME ONBOARD TRANSIT STAGE (Boat / Plane / Train mid-journey)
  // =========================================================================
  const onboardTransitGroup = new THREE.Group();
  onboardTransitGroup.visible = false;
  scene.add(onboardTransitGroup);

  const onboardSea = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160),
    new THREE.MeshStandardMaterial({ color: 0x169fb8, roughness: 0.24, metalness: 0.12 })
  );
  onboardSea.rotation.x = -Math.PI / 2;
  onboardSea.position.y = -0.1;
  onboardTransitGroup.add(onboardSea);

  // Moving ocean/sky environment landmarks (runway/pier/clouds glide past underneath)
  const transitHorizonGroup = new THREE.Group();
  onboardTransitGroup.add(transitHorizonGroup);

  // Coastal Runway + Harbour Pier strip visible during departure & landing!
  const landingCoastGroup = new THREE.Group();
  onboardTransitGroup.add(landingCoastGroup);
  const coastLand = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.4, 34),
    new THREE.MeshStandardMaterial({ color: 0x5c6875, roughness: 0.88 })
  );
  coastLand.position.set(0, -0.02, 0);
  const coastRunway = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.08, 30),
    new THREE.MeshStandardMaterial({ color: 0x2b303a, roughness: 0.85 })
  );
  coastRunway.position.set(0, 0.2, 0);
  const rDashMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  for (let rz = -12; rz <= 12; rz += 3.5) {
    const rd = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 1.8), rDashMat);
    rd.position.set(0, 0.25, rz);
    landingCoastGroup.add(rd);
  }
  const greenEdgeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  for (let rz = -12; rz <= 12; rz += 6) {
    for (const ex of [-3.3, 3.3]) {
      const rl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), greenEdgeMat);
      rl.position.set(ex, 0.28, rz);
      landingCoastGroup.add(rl);
    }
  }
  landingCoastGroup.add(coastLand, coastRunway);

  // Scrolling cloud wisps for aerial plane flight
  const transitClouds: THREE.Group[] = [];
  const tCloudMat = new THREE.MeshStandardMaterial({ color: 0xfffaf2, roughness: 0.94 });
  for (let i = 0; i < 8; i++) {
    const cg = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1.1 + (k % 2) * 0.5, 8, 6), tCloudMat);
      m.scale.set(1.5, 0.55, 1.2);
      m.position.set((k - 1) * 1.4, (k % 2) * 0.35, 0);
      cg.add(m);
    }
    cg.position.set((i % 2 === 0 ? -1 : 1) * (5.5 + (i % 3) * 3.2), 1.5 + (i % 3) * 1.8, -28 + i * 8);
    transitHorizonGroup.add(cg);
    transitClouds.push(cg);
  }

  // Scrolling rail ties + causeway pilings for train transit
  const railTrackStrip = new THREE.Group();
  onboardTransitGroup.add(railTrackStrip);
  const bridgeDeckMat = new THREE.MeshStandardMaterial({ color: 0x5c5349, roughness: 0.85 });
  const railSteelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55, roughness: 0.4 });
  for (const rx of [-0.72, 0.72]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 80), railSteelMat);
    rail.position.set(rx, 0.18, 0);
    railTrackStrip.add(rail);
  }
  const sleeperList: THREE.Mesh[] = [];
  for (let i = 0; i < 32; i++) {
    const sl = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.28), bridgeDeckMat);
    sl.position.set(0, 0.08, -32 + i * 2.1);
    railTrackStrip.add(sl);
    sleeperList.push(sl);
  }

  // Main Moving Vehicle Rig inside Onboard stage
  const onboardVehicleRig = new THREE.Group();
  onboardTransitGroup.add(onboardVehicleRig);

  // ── A. Roomy Open-Deck Seaplane Interior (Cappy + Friends + Pilot Maya) ──
  const onboardPlane = new THREE.Group();
  onboardVehicleRig.add(onboardPlane);
  {
    const fuseMat = new THREE.MeshStandardMaterial({ color: 0xf6efe2, roughness: 0.52 });
    const coralMat = new THREE.MeshStandardMaterial({ color: 0xe66f4b, roughness: 0.52 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.82 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x9ce2f2, roughness: 0.18, transparent: true, opacity: 0.45 });

    // Wide open-sky cabin floor (2.8m x 5.2m) so everyone has room & camera stays crystal clear
    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.24, 5.4), floorMat);
    floor.position.set(0, 0.42, 0);
    onboardPlane.add(floor);

    const hullUnder = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.45, 5.8), fuseMat);
    hullUnder.position.set(0, 0.18, 0);
    onboardPlane.add(hullUnder);

    const noseCone = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.8, 12), coralMat);
    noseCone.rotation.x = Math.PI / 2;
    noseCone.position.set(0, 0.55, 3.6);
    onboardPlane.add(noseCone);

    // Side rails & low windows
    for (const sx of [-1.32, 1.32]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.65, 5.2), fuseMat);
      sideWall.position.set(sx, 0.82, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 5.1), coralMat);
      stripe.position.set(sx, 0.62, 0);
      onboardPlane.add(sideWall, stripe);
    }
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.65, 0.12), glassMat);
    windshield.position.set(0, 1.18, 2.55);
    windshield.rotation.x = -0.35;
    onboardPlane.add(windshield);

    // Swept broad wings & tail fins
    const wing = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.16, 1.5), fuseMat);
    wing.position.set(0, 0.65, 0.5);
    const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 1.52), coralMat);
    tipL.position.set(-4.4, 0.65, 0.5);
    const tipR = tipL.clone();
    tipR.position.x = 4.4;
    const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 1.1), coralMat);
    tailV.position.set(0, 1.35, -2.5);
    const tailH = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 0.8), fuseMat);
    tailH.position.set(0, 0.95, -2.5);
    onboardPlane.add(wing, tipL, tipR, tailV, tailH);

    // Pontoons beneath
    for (const fx of [-1.05, 1.05]) {
      const fl = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 3.6, 4, 8), fuseMat);
      fl.rotation.x = Math.PI / 2;
      fl.position.set(fx, -0.18, 0.2);
      onboardPlane.add(fl);
    }

    // Spinning nose propeller
    const prop = new THREE.Group();
    prop.name = 'onboard_propeller';
    prop.position.set(0, 0.58, 4.55);
    const pMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.4 });
    prop.add(
      new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.06), pMat),
      new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.1, 0.06), pMat)
    );
    onboardPlane.add(prop);

    // Pilot Maya at the cockpit controls
    const pilotMaya = buildHumanNpc('pilot_maya');
    pilotMaya.root.position.set(0, 0.54, 1.95);
    pilotMaya.root.rotation.y = Math.PI;
    onboardPlane.add(pilotMaya.root);
    cityNpcs.push(pilotMaya);
    npcInteractables.push(pilotMaya.root);
  }

  // ── B. Roomy Harbour Boat Deck (Cappy + Friends + Capt. Cruz) ─────────────
  const onboardBoat = new THREE.Group();
  onboardVehicleRig.add(onboardBoat);
  {
    const teakMat = new THREE.MeshStandardMaterial({ color: 0x8d5e37, roughness: 0.8 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xf4ead4, roughness: 0.7 });
    const tealMat = new THREE.MeshStandardMaterial({ color: 0x1e8f9c, roughness: 0.65 });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 5.8), teakMat);
    deck.position.set(0, 0.26, 0);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.6, 2.0, 4), teakMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.position.set(0, 0.3, 3.8);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.28, 0.18, 5.7), tealMat);
    stripe.position.set(0, 0.45, 0);
    onboardBoat.add(deck, bow, stripe);

    for (const rx of [-1.5, 1.5]) {
      const gunwale = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 5.6), railMat);
      gunwale.position.set(rx, 0.72, 0);
      onboardBoat.add(gunwale);
    }

    // Helm wheel console
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.55), railMat);
    helm.position.set(0, 0.9, 1.5);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 6, 12), teakMat);
    wheel.position.set(0, 1.28, 1.25);
    onboardBoat.add(helm, wheel);

    // Foam wake trailing behind stern
    const wakeMat = new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.68 });
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 7.5), wakeMat);
    wake.rotation.x = -Math.PI / 2;
    wake.position.set(0, 0.02, -6.5);
    onboardBoat.add(wake);

    const captCruz = buildHumanNpc('capt_cruz');
    captCruz.root.position.set(0, 0.52, 2.05);
    captCruz.root.rotation.y = Math.PI;
    onboardBoat.add(captCruz.root);
    cityNpcs.push(captCruz);
    npcInteractables.push(captCruz.root);
  }

  // ── C. Panoramic Coastal Train Car (Cappy + Friends + Conductor Mateo) ────
  const onboardTrain = new THREE.Group();
  onboardVehicleRig.add(onboardTrain);
  {
    const carMat = new THREE.MeshStandardMaterial({ color: 0x26656b, roughness: 0.62 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd9a85b, roughness: 0.72 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x6b4829, roughness: 0.85 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.34, 6.0), floorMat);
    chassis.position.set(0, 0.36, 0);
    onboardTrain.add(chassis);

    for (const sx of [-1.38, 1.38]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 5.8), carMat);
      side.position.set(sx, 0.85, 0);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 5.85), trimMat);
      sill.position.set(sx, 1.3, 0);
      onboardTrain.add(side, sill);
    }
    const endFront = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.4, 0.2), carMat);
    endFront.position.set(0, 1.15, 2.9);
    const endBack = endFront.clone();
    endBack.position.z = -2.9;
    onboardTrain.add(endFront, endBack);

    const conductorMateo = buildHumanNpc('conductor_mateo');
    conductorMateo.root.position.set(0, 0.54, 2.05);
    conductorMateo.root.rotation.y = Math.PI;
    onboardTrain.add(conductorMateo.root);
    cityNpcs.push(conductorMateo);
    npcInteractables.push(conductorMateo.root);
  }

  // Reusable zero-GC transit anchors
  const _cappyLocal = new THREE.Vector3(0, 0.56, -0.35);
  const _shellyLocal = new THREE.Vector3(-0.82, 0.56, -1.15);
  const _miloLocal = new THREE.Vector3(0.84, 0.56, -0.95);
  const _cocoLocal = new THREE.Vector3(-0.78, 0.56, 0.45);
  const _cappyWorld = new THREE.Vector3();
  const _shellyWorld = new THREE.Vector3();
  const _miloWorld = new THREE.Vector3();
  const _cocoWorld = new THREE.Vector3();
  const _vehicleWorld = new THREE.Vector3();

  const onboardAnchors: OnboardTransitAnchors = {
    cappyPos: _cappyWorld,
    cappyYaw: 0,
    shellyPos: _shellyWorld,
    miloPos: _miloWorld,
    cocoPos: _cocoWorld,
    vehiclePos: _vehicleWorld,
  };

  let mooredPropeller = mooredPlane.getObjectByName('propeller') || null;
  let onboardPropeller = onboardPlane.getObjectByName('onboard_propeller') || null;
  let shopsDoorAngle = 0;
  let bistroDoorAngle = 0;
  let hotelDoorAngle = 0;
  let clubDoorAngle = 0;

  return {
    npcInteractables,
    doorInteractables,
    update({ t, dt, region, isNight, lightsOn, cityDoors, activeTransit }) {
      const inTransitNow = Boolean(activeTransit && activeTransit.active);
      const isIsland = !inTransitNow && region === 'island';
      const isCity = !inTransitNow && region === 'city';
      const isBeach = !inTransitNow && region === 'beach_country';
      const isMountain = !inTransitNow && region === 'mountain_country';
      const isSnow = !inTransitNow && region === 'snow_country';

      islandGroup.visible = isIsland;
      cityGroup.visible = isCity;
      beachGroup.visible = isBeach;
      mountainGroup.visible = isMountain;
      snowGroup.visible = isSnow;
      onboardTransitGroup.visible = inTransitNow;

      if (isIsland) {
        mooredBoat.position.y = 0.08 + Math.sin(t * 1.4) * 0.06;
        mooredBoat.rotation.z = Math.sin(t * 1.1) * 0.03;
        mooredPlane.position.y = 0.08 + Math.sin(t * 1.2 + 1.0) * 0.05;
        if (mooredPropeller) mooredPropeller.rotation.z += dt * 1.5;
      }

      if (isBeach) {
        beachBoat.position.y = 0.08 + Math.sin(t * 1.35) * 0.07;
        beachBoat.rotation.z = Math.sin(t * 1.15) * 0.035;
        beachFireLight.intensity = (isNight ? 2.6 : 1.5) + Math.sin(t * 6.5) * 0.35;
      }

      if (isMountain) {
        lodgeFireLight.intensity = (isNight ? 2.8 : 1.6) + Math.sin(t * 5.2) * 0.28;
      }

      if (isSnow) {
        snowFireLight.intensity = (isNight ? 3.0 : 1.8) + Math.sin(t * 6.2) * 0.35;
      }

      if (isCity) {
        // Animate automatic streetlights
        const bulbHex = lightsOn ? 0xffe49b : 0xb8ad97;
        for (const bm of streetlampMats) {
          bm.color.setHex(bulbHex);
        }

        // Smoothly hinge open/close City venue doors
        const targetShops = cityDoors.shopsOpen ? -Math.PI * 0.46 : 0;
        const targetBistro = cityDoors.restaurantOpen ? -Math.PI * 0.46 : 0;
        const targetHotel = cityDoors.hotelOpen ? -Math.PI * 0.46 : 0;
        const targetClub = cityDoors.nightclubOpen ? Math.PI * 0.48 : 0;
        shopsDoorAngle = THREE.MathUtils.damp(shopsDoorAngle, targetShops, 6.5, dt);
        bistroDoorAngle = THREE.MathUtils.damp(bistroDoorAngle, targetBistro, 6.5, dt);
        hotelDoorAngle = THREE.MathUtils.damp(hotelDoorAngle, targetHotel, 6.5, dt);
        clubDoorAngle = THREE.MathUtils.damp(clubDoorAngle, targetClub, 6.5, dt);
        shopsDoorPivot.rotation.y = shopsDoorAngle;
        bistroDoorPivot.rotation.y = bistroDoorAngle;
        hotelDoorPivot.rotation.y = hotelDoorAngle;
        clubDoorLeftPivot.rotation.y = clubDoorAngle;
        clubDoorRightPivot.rotation.y = -clubDoorAngle;

        // Spin Club Tide mirror ball + gently pulse dance floor tiles + photo booth flash
        mirrorBallGroup.rotation.y += dt * 0.9;
        for (const tile of clubFloorTiles) {
          const base = isNight || lightsOn ? 0.52 : 0.28;
          tile.mat.emissiveIntensity = base + Math.max(0, Math.sin(t * 3.8 + tile.phase)) * 0.42;
        }
        clubSpotLight.intensity = lightsOn ? 2.4 + Math.sin(t * 5.0) * 0.4 : 0.7;
        bistroLight.intensity = lightsOn ? 2.2 : 0.6;
        hotelLight.intensity = lightsOn ? 2.4 : 0.75;
        photoFlashMat.color.setHex(Math.sin(t * 2.1) > 0.96 ? 0xffffff : 0xffeeb5);

        // Update circling yellow taxis & City residents
        cityTaxis.update(t, lightsOn);
        for (const npc of cityNpcs) {
          npc.update(t, true);
        }
      }

      if (inTransitNow && activeTransit) {
        const mode = activeTransit.mode;
        const p = Math.max(0, Math.min(1, activeTransit.progress));

        onboardPlane.visible = mode === 'plane';
        onboardBoat.visible = mode === 'boat';
        onboardTrain.visible = mode === 'train';
        railTrackStrip.visible = mode === 'train';

        if (mode === 'plane') {
          if (onboardPropeller) onboardPropeller.rotation.z += dt * 28;
          // Climb 0..0.18 -> cruise 0.18..0.78 -> flare & touch down on coastal runway 0.78..1.00
          const climb = smoothstep(0.02, 0.18, p);
          const descent = 1 - smoothstep(0.76, 0.96, p);
          const altitude = climb * descent * 6.5;
          const climbPitch = climb * (1 - smoothstep(0.14, 0.24, p)) * -0.18;
          const landPitch = smoothstep(0.76, 0.92, p) * (1 - smoothstep(0.93, 1.0, p)) * 0.12;
          const bank = climb * descent * Math.sin(t * 0.55) * 0.05;

          onboardVehicleRig.position.set(0, 0.36 + altitude + Math.sin(t * 1.4) * 0.05 * climb * descent, 0);
          onboardVehicleRig.rotation.set(climbPitch + landPitch, 0, bank);

          // Runway ground glides smoothly into position on departure & arrival!
          landingCoastGroup.visible = p < 0.22 || p > 0.72;
          if (p < 0.22) {
            landingCoastGroup.position.set(0, 0, -p * 120);
          } else if (p > 0.72) {
            landingCoastGroup.position.set(0, 0, (1 - smoothstep(0.72, 0.97, p)) * 36);
          }

          // Drift fluffy clouds past aircraft
          for (let i = 0; i < transitClouds.length; i++) {
            transitClouds[i].visible = true;
            transitClouds[i].position.z -= dt * 11.5;
            if (transitClouds[i].position.z < -36) transitClouds[i].position.z = 36;
          }
        } else if (mode === 'boat') {
          onboardVehicleRig.position.set(0, Math.sin(t * 1.6) * 0.1, 0);
          onboardVehicleRig.rotation.set(Math.sin(t * 1.2) * 0.025, 0, Math.cos(t * 1.4) * 0.03);
          landingCoastGroup.visible = p < 0.15 || p > 0.80;
          landingCoastGroup.position.set(
            8.5,
            0,
            p < 0.15 ? -p * 95 : (1 - smoothstep(0.80, 0.98, p)) * 28
          );
          for (const c of transitClouds) c.visible = false;
        } else {
          // Train across coastal causeway
          onboardVehicleRig.position.set(0, Math.sin(t * 9.0) * 0.012, 0);
          onboardVehicleRig.rotation.set(0, 0, Math.sin(t * 1.8) * 0.008);
          landingCoastGroup.visible = p < 0.14 || p > 0.82;
          landingCoastGroup.position.set(
            0,
            0,
            p < 0.14 ? -p * 90 : (1 - smoothstep(0.82, 0.98, p)) * 24
          );
          for (const sl of sleeperList) {
            sl.position.z -= dt * 14.0;
            if (sl.position.z < -34) sl.position.z += 67.2;
          }
          for (const c of transitClouds) c.visible = false;
        }

        // Update crew NPC animations onboard
        for (const npc of cityNpcs) {
          if (npc.id === 'pilot_maya' || npc.id === 'capt_cruz' || npc.id === 'conductor_mateo') {
            npc.update(t, true);
          }
        }

        onboardTransitGroup.updateMatrixWorld(true);
        onboardVehicleRig.localToWorld(_cappyWorld.copy(_cappyLocal));
        onboardVehicleRig.localToWorld(_shellyWorld.copy(_shellyLocal));
        onboardVehicleRig.localToWorld(_miloWorld.copy(_miloLocal));
        onboardVehicleRig.localToWorld(_cocoWorld.copy(_cocoLocal));
        onboardVehicleRig.getWorldPosition(_vehicleWorld);

        return { colliders: [], onboardAnchors };
      }

      return {
        colliders: isIsland
          ? []
          : isCity
          ? cityColliders
          : isBeach
          ? beachColliders
          : isMountain
          ? mountainColliders
          : isSnow
          ? snowColliders
          : [],
        onboardAnchors: null,
      };
    },
  };
}
