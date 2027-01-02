import { useEffect, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCappy } from '../lib/buildCappy';
import { buildAnimalFriends } from '../lib/buildAnimalFriends';
import { rebuildDynamicWorld, type DynamicWorldMaterials } from '../lib/buildDynamicWorld';
import { buildPicoFriend, buildPolynesianHome } from '../lib/buildHomeAndFriend';
import { buildArtStudio, type ArtPieceVisual } from '../lib/buildArtStudio';
import { buildTravelWorld, getRegionAtmosphere } from '../lib/buildTravelWorld';
import { createWorldTextures } from '../lib/proceduralTextures';
import type { StudioInstrument } from '../lib/studioStorage';
import {
  HOME_BOUNDS,
  POND_EXIT_RAMPS,
  WATER_LEVEL,
  WORLD_PLACE_LIST,
  canStepSurface,
  getCappySupportHeight,
  getGroundSpeedFactor,
  getGroundTypeAt,
  getRegionGroundTypeAt,
  getRegionSupportHeight,
  getSupportHeight,
  getTerrainHeight,
  getWalkableSurfaceHeight,
  getWorldRegionForPlace,
  hasObstacleAhead,
  isInsideHomeBounds,
  isWaterAt,
  resolveCircleCollisions,
  resolveWorldPlace,
  sampleSlopePitch,
  toWorldPlaceId,
  yawToHeading,
  type CityDoorsState,
  type FriendStateData,
  type LiveTelemetrySnapshot,
  type TravelMode,
  type TravelStateData,
  type WorldCollider,
  type WorldEnvData,
  type WorldExpansions,
  type WorldPlaceId,
  type WorldRegion,
  type WorldSnapshotData,
} from '../lib/worldData';

export interface ExploreJoystick {
  x: number; // -1..1 (right positive)
  y: number; // -1..1 (forward positive)
}

export interface ExploreJumpTarget {
  x: number;
  z: number;
  name?: string;
  seq: number;
}

interface WavelandCanvasProps {
  place: string;
  action?: string | null;
  category?: string | null;
  isSleeping: boolean;
  moodScore: number;
  trinidadHour: number;
  timeOverride?: string | null;
  homeDoorOpen?: boolean;
  cityDoors?: CityDoorsState | null;
  env?: WorldEnvData | null;
  friend?: FriendStateData | null;
  friends?: FriendStateData[] | null;
  travel?: TravelStateData | null;
  artPieces?: ArtPieceVisual[] | null;
  worldData?: WorldSnapshotData | null;
  focusOverride: WorldPlaceId | null;
  exploreMode: boolean;
  exploreJump?: ExploreJumpTarget | null;
  joystickRef: MutableRefObject<ExploreJoystick>;
  onTelemetry?: (snap: LiveTelemetrySnapshot) => void;
  onSelectThing?: (thingId: string) => void;
  onOpenStudio?: (instrument: StudioInstrument) => void;
  onSelectNpc?: (npcId: string) => void;
  onToggleCityDoor?: (doorKey: keyof CityDoorsState) => void;
}

// Module-level reusable math objects (zero GC in animation loop)
const _camDesired = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _headAnchor = new THREE.Vector3();
const _backAnchor = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function angleDiff(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function makeSeededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function WavelandCanvas({
  place,
  action,
  category,
  isSleeping,
  moodScore,
  trinidadHour,
  timeOverride = 'auto',
  homeDoorOpen = false,
  cityDoors = null,
  env = null,
  friend = null,
  friends = null,
  travel = null,
  artPieces = null,
  worldData = null,
  focusOverride,
  exploreMode,
  exploreJump = null,
  joystickRef,
  onTelemetry,
  onSelectThing,
  onOpenStudio,
  onSelectNpc,
  onToggleCityDoor,
}: WavelandCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const dynamicSyncRef = useRef<((data: WorldSnapshotData | null) => void) | null>(null);
  const onTelemetryRef = useRef(onTelemetry);
  onTelemetryRef.current = onTelemetry;
  const stateRef = useRef({
    place: toWorldPlaceId(place, worldData?.places || worldData?.customPlaces),
    action: action || '',
    category: category || '',
    isSleeping,
    moodScore,
    trinidadHour,
    timeOverride: timeOverride || 'auto',
    homeDoorOpen,
    cityDoors,
    env,
    friend,
    friends,
    travel,
    artPieces,
    worldData,
    focusOverride,
    exploreMode,
    exploreJump,
    onSelectThing,
    onOpenStudio,
    onSelectNpc,
    onToggleCityDoor,
  });

  useEffect(() => {
    stateRef.current = {
      place: toWorldPlaceId(place, worldData?.places || worldData?.customPlaces),
      action: action || '',
      category: category || '',
      isSleeping,
      moodScore,
      trinidadHour,
      timeOverride: timeOverride || 'auto',
      homeDoorOpen,
      cityDoors,
      env,
      friend,
      friends,
      travel,
      artPieces,
      worldData,
      focusOverride,
      exploreMode,
      exploreJump,
      onSelectThing,
      onOpenStudio,
      onSelectNpc,
      onToggleCityDoor,
    };
  }, [place, action, category, isSleeping, moodScore, trinidadHour, timeOverride, homeDoorOpen, cityDoors, env, friend, friends, travel, artPieces, worldData, focusOverride, exploreMode, exploreJump, onSelectThing, onOpenStudio, onSelectNpc, onToggleCityDoor]);

  useEffect(() => {
    dynamicSyncRef.current?.(worldData || null);
  }, [worldData]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9bd3ec);
    const fog = new THREE.FogExp2(0x9bd3ec, 0.0155);
    scene.fog = fog;

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const textures = createWorldTextures(renderer.capabilities.getMaxAnisotropy());

    const camera = new THREE.PerspectiveCamera(
      52,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      180
    );
    camera.position.set(0, 6.0, 11.5);

    // ---- Sky Dome Gradient (day / golden hour / starry night) ----
    const skyUniforms = {
      topColor: { value: new THREE.Color(0x4f9cd9) },
      horizonColor: { value: new THREE.Color(0xd2eef7) },
      bottomColor: { value: new THREE.Color(0x88c4b0) },
    };
    const skyGeo = new THREE.SphereGeometry(110, 28, 16);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = h >= 0.0
            ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.58))
            : mix(horizonColor, bottomColor, pow(clamp(-h, 0.0, 1.0), 0.45));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // Fluffy stylized low-poly clouds
    const clouds: THREE.Group[] = [];
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xfffaf2,
      roughness: 0.96,
      metalness: 0.0,
    });
    const randC = makeSeededRand(707);
    for (let i = 0; i < 10; i++) {
      const cg = new THREE.Group();
      const puffs = 3 + Math.floor(randC() * 2);
      for (let p = 0; p < puffs; p++) {
        const s = 1.4 + randC() * 1.3;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), cloudMat);
        puff.scale.set(1.35, 0.62, 1.0);
        puff.position.set((p - puffs * 0.5) * 1.8, (randC() - 0.3) * 0.6, (randC() - 0.5) * 0.9);
        cg.add(puff);
      }
      cg.position.set((randC() - 0.5) * 68, 17 + randC() * 7, -38 + randC() * 58);
      scene.add(cg);
      clouds.push(cg);
    }

    // Subtle Starfield (visible at dusk/night)
    const starCoords: number[] = [];
    for (let i = 0; i < 180; i++) {
      const sr = 62 + (i % 16);
      const sa = (i * 2.39996) % (Math.PI * 2);
      const sy = 10 + ((i * 7) % 34);
      starCoords.push(Math.cos(sa) * sr, sy, Math.sin(sa) * sr);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starCoords, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xe6f0ff,
      size: 0.36,
      transparent: true,
      opacity: 0.0,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // ---- Balanced Warm/Cool Outdoor 3-Point Lighting ----
    const hemi = new THREE.HemisphereLight(0xbce4ff, 0x4c6e3c, 0.92);
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xfff0cc, 1.75);
    sunLight.position.set(18, 26, 16);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(2048, 2048);
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 75;
      sunLight.shadow.camera.left = -26;
      sunLight.shadow.camera.right = 26;
      sunLight.shadow.camera.top = 26;
      sunLight.shadow.camera.bottom = -26;
      sunLight.shadow.bias = -0.0004;
      sunLight.shadow.normalBias = 0.03;
      sunLight.shadow.radius = 3;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x88c8f5, 0.55);
    rimLight.position.set(-20, 11, -18);
    scene.add(rimLight);

    // ---- Collision Registry (single source of truth!) ----
    const colliders: WorldCollider[] = [];
    const addCircle = (x: number, z: number, r: number, tag?: string) => {
      colliders.push({ kind: 'circle', x, z, r, tag });
    };
    const addBox = (cx: number, cz: number, halfW: number, halfD: number, tag?: string) => {
      colliders.push({
        kind: 'aabb',
        minX: cx - halfW,
        maxX: cx + halfW,
        minZ: cz - halfD,
        maxZ: cz + halfD,
        tag,
      });
    };

    // ---- Continuous Sculpted Terrain Mesh (vertex colored + grass texture) ----
    const terrainGeo = new THREE.PlaneGeometry(88, 88, 72, 72);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
    const tColors = new Float32Array(tPos.count * 3);
    const cGrass = new THREE.Color(0x9bd272);
    const cLush = new THREE.Color(0x74b556);
    const cSand = new THREE.Color(0xf2dcab);
    const cMud = new THREE.Color(0x8d8265);
    const cHill = new THREE.Color(0x5d9352);

    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vz = tPos.getZ(i);
      const vh = getTerrainHeight(vx, vz);
      tPos.setY(i, vh);

      const distCenter = Math.hypot(vx, vz);
      if (vh < WATER_LEVEL - 0.1) {
        _color.copy(cMud);
      } else if (vx > 13.8 || vh < WATER_LEVEL + 0.18) {
        _color.copy(cSand);
      } else if (distCenter > 26) {
        _color.copy(cHill);
      } else {
        const blend = 0.5 + 0.5 * Math.sin(vx * 0.21) * Math.cos(vz * 0.19);
        _color.copy(cLush).lerp(cGrass, blend);
      }
      tColors[i * 3] = _color.r;
      tColors[i * 3 + 1] = _color.g;
      tColors[i * 3 + 2] = _color.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: textures.grass,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    scene.add(terrain);

    // ---- Translucent Animated Water Plane (Pond + Caribbean Sea) ----
    const waterGeo = new THREE.PlaneGeometry(110, 110, 42, 42);
    waterGeo.rotateX(-Math.PI / 2);
    const wBase = new Float32Array(waterGeo.attributes.position.array);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x20b8c9,
      map: textures.water,
      roughness: 0.16,
      metalness: 0.14,
      transparent: true,
      opacity: 0.8,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.y = WATER_LEVEL;
    water.receiveShadow = true;
    scene.add(water);

    // ---- Winding Stepping-Stone Paths connecting Pond to all 12 Places ----
    const stonePathMat = new THREE.MeshStandardMaterial({
      map: textures.path,
      color: 0xe6d4b7,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const stepGeo = new THREE.CylinderGeometry(0.46, 0.52, 0.07, 9);
    for (const p of WORLD_PLACE_LIST) {
      if (p.id === 'pond') continue;
      const sx = Math.cos(Math.atan2(p.spotZ, p.spotX)) * 5.2;
      const sz = Math.sin(Math.atan2(p.spotZ, p.spotX)) * 4.5;
      const dist = Math.hypot(p.spotX - sx, p.spotZ - sz);
      const count = Math.max(3, Math.floor(dist / 1.45));
      for (let i = 0; i <= count; i++) {
        const u = i / count;
        const px = THREE.MathUtils.lerp(sx, p.spotX, u) + Math.sin(u * Math.PI) * (p.id === 'market' ? 0.6 : -0.35);
        const pz = THREE.MathUtils.lerp(sz, p.spotZ, u);
        if (isWaterAt(px, pz)) continue;
        const stone = new THREE.Mesh(stepGeo, stonePathMat);
        stone.position.set(px, getTerrainHeight(px, pz) + 0.025, pz);
        stone.scale.set(0.85 + (i % 3) * 0.14, 1, 0.72 + ((i + 1) % 2) * 0.22);
        stone.rotation.y = (i * 1.1) % Math.PI;
        stone.receiveShadow = true;
        scene.add(stone);
      }
    }

    // ---- Reusable Cohesive Polynesian Palette Materials ----
    const woodMat = new THREE.MeshStandardMaterial({ map: textures.wood, roughness: 0.86 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x583620, roughness: 0.9 });
    const thatchMat = new THREE.MeshStandardMaterial({ map: textures.thatch, roughness: 0.95, side: THREE.DoubleSide });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x734a2f, roughness: 0.94 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7d8280, roughness: 0.9, flatShading: true });
    const leafBrightMat = new THREE.MeshStandardMaterial({ color: 0x5aa443, roughness: 0.84 });
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x3b7a34, roughness: 0.88 });
    const palmLeafMat = new THREE.MeshStandardMaterial({ color: 0x4c9b42, roughness: 0.78, side: THREE.DoubleSide });
    const plasterMat = new THREE.MeshStandardMaterial({ color: 0xefe2c9, roughness: 0.92 });
    const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xc96c4a, roughness: 0.4 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3034, metalness: 0.72, roughness: 0.36 });
    const stainedGlassMat = new THREE.MeshStandardMaterial({
      map: textures.stainedGlass,
      emissive: new THREE.Color(0xffb454),
      emissiveMap: textures.stainedGlass,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.1,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    const conservatoryGlassMat = new THREE.MeshStandardMaterial({
      color: 0xdff6fa,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    });
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffde8e });
    let fireFlame: THREE.Mesh | null = null;
    let gazeboLight: THREE.PointLight | null = null;

    // Helper: Stylized lush rounded tree (trunk + layered leaf spheres)
    const addStylizedTree = (x: number, z: number, scale = 1, registerCollider = true) => {
      const g = new THREE.Group();
      const gy = getTerrainHeight(x, z);
      g.position.set(x, gy - 0.05, z);

      const trunkH = 2.1 * scale;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, trunkH, 9),
        trunkMat
      );
      trunk.position.y = trunkH * 0.5;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      g.add(trunk);

      const puffs: Array<[number, number, number, number, THREE.Material]> = [
        [0, trunkH + 0.55 * scale, 0, 1.15 * scale, leafDarkMat],
        [-0.55 * scale, trunkH + 0.35 * scale, 0.35 * scale, 0.82 * scale, leafBrightMat],
        [0.58 * scale, trunkH + 0.42 * scale, -0.22 * scale, 0.88 * scale, leafBrightMat],
        [0.12 * scale, trunkH + 1.05 * scale, 0.1 * scale, 0.8 * scale, leafBrightMat],
      ];
      for (const [px, py, pz, pr, mat] of puffs) {
        const crown = new THREE.Mesh(new THREE.SphereGeometry(pr, 12, 10), mat);
        crown.scale.set(1.06, 0.88, 1.06);
        crown.position.set(px, py, pz);
        crown.castShadow = true;
        g.add(crown);
      }
      scene.add(g);
      if (registerCollider) addCircle(x, z, 0.46 * scale, 'tree');
    };

    // Helper: Curved Caribbean Coconut Palm
    const addPalmTree = (x: number, z: number, leanYaw = 0, scale = 1) => {
      const g = new THREE.Group();
      g.position.set(x, getTerrainHeight(x, z) - 0.06, z);
      g.rotation.y = leanYaw;

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.25 * scale, 1.6 * scale, 0),
        new THREE.Vector3(0.65 * scale, 3.2 * scale, 0),
        new THREE.Vector3(0.85 * scale, 4.4 * scale, 0),
      ]);
      const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.17 * scale, 7, false), trunkMat);
      trunk.castShadow = true;
      g.add(trunk);

      const topX = 0.85 * scale;
      const topY = 4.4 * scale;
      for (let f = 0; f < 6; f++) {
        const ang = (f / 6) * Math.PI * 2;
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.45 * scale, 2.2 * scale, 4), palmLeafMat);
        frond.scale.set(0.42, 1, 1.35);
        frond.position.set(
          topX + Math.cos(ang) * 0.9 * scale,
          topY - 0.12 * scale,
          Math.sin(ang) * 0.9 * scale
        );
        frond.rotation.z = -Math.PI * 0.62;
        frond.rotation.y = -ang;
        frond.castShadow = true;
        g.add(frond);
      }
      // Coconuts cluster
      const cocoMat = new THREE.MeshStandardMaterial({ color: 0x5c381c, roughness: 0.9 });
      for (let c = 0; c < 3; c++) {
        const ca = (c / 3) * Math.PI * 2;
        const nut = new THREE.Mesh(new THREE.SphereGeometry(0.14 * scale, 8, 8), cocoMat);
        nut.position.set(topX + Math.cos(ca) * 0.2 * scale, topY - 0.18 * scale, Math.sin(ca) * 0.2 * scale);
        g.add(nut);
      }
      scene.add(g);
      addCircle(x, z, 0.36 * scale, 'palm');
    };

    // Helper: Wooden post-and-rail fence segment (with collider!)
    const addFence = (x1: number, z1: number, x2: number, z2: number, posts = 3) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const yaw = Math.atan2(x2 - x1, z2 - z1);
      const mx = (x1 + x2) * 0.5;
      const mz = (z1 + z2) * 0.5;
      const my = getTerrainHeight(mx, mz);

      const g = new THREE.Group();
      for (let i = 0; i <= posts; i++) {
        const u = i / posts;
        const px = THREE.MathUtils.lerp(x1, x2, u);
        const pz = THREE.MathUtils.lerp(z1, z2, u);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.95, 7), darkWoodMat);
        post.position.set(px, getTerrainHeight(px, pz) + 0.42, pz);
        post.castShadow = true;
        g.add(post);
      }
      for (const ry of [0.36, 0.72]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, len), woodMat);
        rail.position.set(mx, my + ry, mz);
        rail.rotation.y = yaw;
        rail.castShadow = true;
        g.add(rail);
      }
      scene.add(g);
      // Add capsule circles along fence
      const steps = Math.max(2, Math.ceil(len / 0.9));
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        addCircle(THREE.MathUtils.lerp(x1, x2, u), THREE.MathUtils.lerp(z1, z2, u), 0.16, 'fence');
      }
    };

    // Helper: Smooth river rock with collider
    const addRock = (x: number, z: number, scale = 0.65) => {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(scale, 1), rockMat);
      rock.scale.set(1.25, 0.62, 0.95);
      rock.position.set(x, getTerrainHeight(x, z) + scale * 0.16, z);
      rock.rotation.y = (x + z) * 0.7;
      rock.castShadow = true;
      rock.receiveShadow = true;
      scene.add(rock);
      addCircle(x, z, scale * 0.9, 'rock');
    };

    // =========================================================================
    // 1. POND (Central freshwater hub + lilypads + lotus + bed + food bowl!)
    // =========================================================================
    const lilyMat = new THREE.MeshStandardMaterial({ color: 0x3b8f4e, roughness: 0.78 });
    const lotusMat = new THREE.MeshStandardMaterial({ color: 0xf4a4bc, roughness: 0.52 });
    [
      [-2.1, 0.8, 0.58, true],
      [2.3, -1.2, 0.68, true],
      [-1.4, -2.1, 0.5, false],
      [1.9, 1.9, 0.55, false],
      [0.4, -2.4, 0.45, true],
    ].forEach(([lx, lz, lr, hasFlower]) => {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(lr as number, lr as number, 0.05, 14, 1, false, 0.25, Math.PI * 1.85), lilyMat);
      pad.position.set(lx as number, WATER_LEVEL + 0.02, lz as number);
      scene.add(pad);
      if (hasFlower) {
        const flower = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.16, 6), lotusMat);
        flower.rotation.x = Math.PI;
        flower.position.set(lx as number, WATER_LEVEL + 0.1, lz as number);
        scene.add(flower);
      }
    });

    // Pond shoreline rocks & reeds
    addRock(-4.7, -1.8, 0.68);
    addRock(4.6, -2.2, 0.75);
    addRock(4.8, 1.4, 0.58);
    addRock(-2.0, -4.1, 0.55);

    const reedMat = new THREE.MeshStandardMaterial({ color: 0x4c7e3b, roughness: 0.88 });
    const cattailMat = new THREE.MeshStandardMaterial({ color: 0x5c3621, roughness: 0.9 });
    [
      [-4.9, -0.6],
      [-4.6, -1.1],
      [4.5, -1.5],
      [4.8, -0.9],
      [-2.6, -4.0],
      [2.5, -3.7],
    ].forEach(([rx, rz]) => {
      for (let k = 0; k < 3; k++) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 1.05 + k * 0.18, 5), reedMat);
        stalk.position.set(rx + k * 0.16, getTerrainHeight(rx, rz) + 0.48, rz + (k % 2) * 0.12);
        stalk.rotation.z = (k - 1) * 0.08;
        scene.add(stalk);
        if (k === 1) {
          const tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.2, 4, 6), cattailMat);
          tip.position.set(stalk.position.x, stalk.position.y + 0.42, stalk.position.z);
          scene.add(tip);
        }
      }
    });

    // Cozy Low-Profile Woven Grass/Linen Sleeping Mat by the pond bank
    const bedX = -5.6;
    const bedZ = 2.6;
    const bedGroup = new THREE.Group();
    bedGroup.position.set(bedX, getTerrainHeight(bedX, bedZ), bedZ);
    const bedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 0.98, 0.1, 20),
      new THREE.MeshStandardMaterial({ color: 0x9b7e55, roughness: 0.96 })
    );
    bedBase.position.y = 0.05;
    bedBase.receiveShadow = true;
    bedBase.castShadow = true;
    bedGroup.add(bedBase);
    const bedRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.075, 8, 22),
      new THREE.MeshStandardMaterial({ color: 0x866b47, roughness: 0.95 })
    );
    bedRim.rotation.x = Math.PI / 2;
    bedRim.position.y = 0.1;
    bedGroup.add(bedRim);
    const bedPad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 0.82, 0.09, 20),
      new THREE.MeshStandardMaterial({ color: 0xdccbb0, roughness: 0.97 })
    );
    bedPad.position.y = 0.07;
    bedPad.receiveShadow = true;
    bedGroup.add(bedPad);
    scene.add(bedGroup);
    addCircle(bedX, bedZ, 0.58, 'bed');

    // Ceramic Food Bowl piled with fresh fruit slices by the pond bank
    const bowlX = -3.1;
    const bowlZ = 4.6;
    const bowlGroup = new THREE.Group();
    bowlGroup.position.set(bowlX, getTerrainHeight(bowlX, bowlZ), bowlZ);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.22, 16), ceramicMat);
    bowl.position.y = 0.11;
    bowl.castShadow = true;
    bowlGroup.add(bowl);
    const melonMat = new THREE.MeshStandardMaterial({ color: 0xe8645c, roughness: 0.65 });
    const mangoMat = new THREE.MeshStandardMaterial({ color: 0xf2ad3a, roughness: 0.62 });
    const f1 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mangoMat);
    f1.position.set(-0.1, 0.25, 0.04);
    const f2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), melonMat);
    f2.position.set(0.12, 0.24, -0.05);
    const f3 = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mangoMat);
    f3.position.set(0.02, 0.31, 0.06);
    bowlGroup.add(f1, f2, f3);
    scene.add(bowlGroup);
    addCircle(bowlX, bowlZ, 0.44, 'food_bowl');

    // 4 subtle sloped natural riverstone Pond exit ramps (North, South, East, West)
    for (const ramp of POND_EXIT_RAMPS) {
      const steps = 4;
      for (let i = 0; i < steps; i++) {
        const u = (i + 0.35) / steps;
        const rx = THREE.MathUtils.lerp(ramp.innerX, ramp.bankX, u);
        const rz = THREE.MathUtils.lerp(ramp.innerZ, ramp.bankZ, u);
        const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.08, 10), stonePathMat);
        stone.position.set(rx, getTerrainHeight(rx, rz) + 0.015, rz);
        stone.scale.set(1.15, 1, 0.92);
        stone.rotation.y = (i * 0.65) % Math.PI;
        stone.receiveShadow = true;
        scene.add(stone);
      }
    }

    // Cozy teak courtyard sun deck + olive loungers positioned east of South Pond exit
    const pondDeckY = getTerrainHeight(2.5, 4.8);
    const pondDeck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 1.85), woodMat);
    pondDeck.position.set(2.5, pondDeckY + 0.08, 4.8);
    pondDeck.receiveShadow = true;
    pondDeck.castShadow = true;
    scene.add(pondDeck);
    const loungerMat = new THREE.MeshStandardMaterial({ color: 0x7e8d47, roughness: 0.86 });
    [1.75, 3.25].forEach((lx) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 1.45), darkWoodMat);
      base.position.set(lx, pondDeckY + 0.26, 4.8);
      base.castShadow = true;
      const cush = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 1.36), loungerMat);
      cush.position.set(lx, pondDeckY + 0.4, 4.8);
      scene.add(base, cush);
    });
    addBox(2.5, 4.8, 1.6, 0.9, 'pond_loungers');

    // =========================================================================
    // 2. BEACH (Golden coral sand, leaning coconut palms, thatched umbrella)
    // =========================================================================
    const beachUmbrella = new THREE.Group();
    beachUmbrella.position.set(17.4, getTerrainHeight(17.4, 5.8), 5.8);
    const uPole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.55, 8), darkWoodMat);
    uPole.position.y = 1.28;
    uPole.castShadow = true;
    beachUmbrella.add(uPole);
    const uTop = new THREE.Mesh(new THREE.ConeGeometry(1.85, 0.72, 12), thatchMat);
    uTop.position.y = 2.55;
    uTop.castShadow = true;
    beachUmbrella.add(uTop);
    beachUmbrella.rotation.z = 0.08;
    scene.add(beachUmbrella);
    addCircle(17.4, 5.8, 0.28, 'umbrella');

    const driftwood = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.4, 8), woodMat);
    driftwood.rotation.z = Math.PI / 2;
    driftwood.rotation.y = 0.4;
    driftwood.position.set(18.6, getTerrainHeight(18.6, 1.0) + 0.14, 1.0);
    driftwood.castShadow = true;
    scene.add(driftwood);
    addCircle(18.6, 1.0, 0.75, 'driftwood');

    addPalmTree(16.2, 1.8, 0.6, 1.08);
    addPalmTree(18.4, 7.6, -0.8, 0.98);
    addPalmTree(16.8, -3.5, 0.2, 1.12);

    // =========================================================================
    // 3. MARKET (Polynesian teak & palm-thatch open-air fruit stalls)
    // =========================================================================
    const buildMarketStall = (x: number, z: number, yaw = 0) => {
      const g = new THREE.Group();
      g.position.set(x, getTerrainHeight(x, z), z);
      g.rotation.y = yaw;
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 1.25), woodMat);
      counter.position.y = 0.475;
      counter.castShadow = true;
      counter.receiveShadow = true;
      g.add(counter);
      [[-1.15, -0.5], [1.15, -0.5], [-1.15, 0.5], [1.15, 0.5]].forEach(([px, pz]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 2.15, 7), darkWoodMat);
        post.position.set(px, 1.07, pz);
        post.castShadow = true;
        g.add(post);
      });
      const thatchRoof = new THREE.Mesh(new THREE.ConeGeometry(2.15, 0.95, 4), thatchMat);
      thatchRoof.rotation.y = Math.PI / 4;
      thatchRoof.scale.set(1.22, 0.88, 0.82);
      thatchRoof.position.set(0, 2.52, 0);
      thatchRoof.castShadow = true;
      g.add(thatchRoof);
      // Warm hanging lantern
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), lanternMat);
      lamp.position.set(0, 1.95, 0.15);
      g.add(lamp);
      // Tropical fruit baskets (mango, melon, lime)
      const colors = [0xf2ad3a, 0xe8645c, 0x6ba844];
      for (let i = 0; i < 6; i++) {
        const fruit = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 10, 8),
          new THREE.MeshStandardMaterial({ color: colors[i % 3], roughness: 0.62 })
        );
        fruit.position.set(-0.85 + i * 0.34, 1.08, i % 2 === 0 ? 0.15 : -0.15);
        g.add(fruit);
      }
      scene.add(g);
      addBox(x, z, 1.45, 0.85, 'market_stall');
    };
    buildMarketStall(0.4, 15.2, 0.08);
    buildMarketStall(3.9, 14.9, -0.12);

    // =========================================================================
    // 4. FOOD COURT (Thatched island dining pavilion, teak table & lanterns)
    // =========================================================================
    const fcX = -9.0;
    const fcZ = 12.8;
    const fc = new THREE.Group();
    fc.position.set(fcX, getTerrainHeight(fcX, fcZ), fcZ);
    const fcDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 4.4), woodMat);
    fcDeck.position.y = 0.09;
    fcDeck.receiveShadow = true;
    fc.add(fcDeck);
    [[-2.4, -1.8], [2.4, -1.8], [-2.4, 1.8], [2.4, 1.8]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.7, 8), darkWoodMat);
      p.position.set(px, 1.42, pz);
      p.castShadow = true;
      fc.add(p);
      addCircle(fcX + px, fcZ + pz, 0.25, 'pergola_post');
    });
    const fcRoof = new THREE.Mesh(new THREE.ConeGeometry(4.1, 1.35, 4), thatchMat);
    fcRoof.rotation.y = Math.PI / 4;
    fcRoof.scale.set(1.18, 0.92, 0.96);
    fcRoof.position.y = 3.38;
    fcRoof.castShadow = true;
    fc.add(fcRoof);
    [[-1.2, 0.5], [1.2, -0.5], [0, 0.1]].forEach(([lx, lz]) => {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), lanternMat);
      bulb.position.set(lx, 2.38, lz);
      fc.add(bulb);
    });
    const pTable = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 1.15), woodMat);
    pTable.position.set(0, 0.82, 0.4);
    pTable.castShadow = true;
    fc.add(pTable);
    addBox(fcX, fcZ + 0.4, 1.15, 0.72, 'picnic_table');
    scene.add(fc);

    // =========================================================================
    // 5. PALM GROVE (Grand Mango tree + leaning coconut palms + shade bench)
    // =========================================================================
    const mtX = -12.6;
    const mtZ = 3.6;
    const mt = new THREE.Group();
    mt.position.set(mtX, getTerrainHeight(mtX, mtZ) - 0.1, mtZ);
    const mtTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 3.3, 12), trunkMat);
    mtTrunk.position.y = 1.65;
    mtTrunk.castShadow = true;
    mt.add(mtTrunk);
    [
      [0, 4.1, 0, 2.45, leafDarkMat],
      [-1.7, 3.6, 0.8, 1.65, leafBrightMat],
      [1.8, 3.7, -0.7, 1.7, leafBrightMat],
      [0.3, 4.9, 0.5, 1.6, leafBrightMat],
      [-0.8, 4.2, -1.5, 1.55, leafDarkMat],
    ].forEach(([cx, cy, cz, cr, mat]) => {
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(cr as number, 16, 12), mat as THREE.Material);
      canopy.scale.set(1.12, 0.78, 1.12);
      canopy.position.set(cx as number, cy as number, cz as number);
      canopy.castShadow = true;
      mt.add(canopy);
    });
    const mangoFruitMat = new THREE.MeshStandardMaterial({ color: 0xf4983a, roughness: 0.46 });
    [
      [-1.2, 2.9, 1.2],
      [1.1, 3.0, 0.9],
      [0.4, 2.8, -1.3],
      [-1.8, 0.16, 1.6],
      [1.3, 0.16, 1.4],
    ].forEach(([mx, my, mz]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mangoFruitMat);
      m.scale.set(1.0, 1.22, 0.95);
      m.position.set(mx, my, mz);
      mt.add(m);
    });
    scene.add(mt);
    addCircle(mtX, mtZ, 0.85, 'mango_tree_trunk');
    addPalmTree(-14.2, 5.8, -0.5, 1.18);
    addPalmTree(-10.8, 6.4, 0.4, 1.05);
    addPalmTree(-15.0, 1.5, -0.9, 1.12);

    const bX = -10.3;
    const bZ = 2.4;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.48, 0.6), darkWoodMat);
    bench.position.set(bX, getTerrainHeight(bX, bZ) + 0.24, bZ);
    bench.rotation.y = 0.5;
    bench.castShadow = true;
    scene.add(bench);
    addBox(bX, bZ, 0.85, 0.5, 'bench');

    // =========================================================================
    // 6. OUTDOOR LIBRARY (Open-air trees + arched glass roof + shelves + beanbags)
    // =========================================================================
    const libX = -16.4;
    const libZ = -4.4;
    const lib = new THREE.Group();
    lib.position.set(libX, getTerrainHeight(libX, libZ), libZ);
    lib.rotation.y = 0.45;
    // Sandy stone courtyard floor
    const libFloor = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.14, 5.2), stonePathMat);
    libFloor.position.y = 0.07;
    libFloor.receiveShadow = true;
    lib.add(libFloor);

    // Tall curved iron arches supporting transparent open-air conservatory glass roof
    [-2.4, 0, 2.4].forEach((az) => {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.08, 8, 24, Math.PI), ironMat);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(az, 1.85, 0);
      lib.add(arch);
    });
    const glassCanopy = new THREE.Mesh(
      new THREE.CylinderGeometry(2.68, 2.68, 5.2, 18, 1, true, 0, Math.PI),
      conservatoryGlassMat
    );
    glassCanopy.rotation.z = Math.PI / 2;
    glassCanopy.position.set(0, 1.85, 0);
    lib.add(glassCanopy);

    // Warm teak bookshelves nestled between living trees along the back side
    const bookColors = [0xd9644c, 0x3b9aa6, 0xe8b546, 0x5c8c4a, 0x8f5b8f, 0xe68452];
    [-1.7, 0, 1.7].forEach((bx) => {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.38, 2.15, 0.46), woodMat);
      shelf.position.set(bx, 1.15, -2.05);
      shelf.castShadow = true;
      shelf.receiveShadow = true;
      lib.add(shelf);
      for (let row = 0; row < 4; row++) {
        for (let b = 0; b < 5; b++) {
          const book = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, 0.3, 0.28),
            new THREE.MeshStandardMaterial({ color: bookColors[(row * 3 + b) % bookColors.length], roughness: 0.78 })
          );
          book.position.set(bx - 0.44 + b * 0.22, 0.48 + row * 0.48, -1.9);
          lib.add(book);
        }
      }
    });

    // Living indoor-outdoor library trees growing straight between shelves + hanging amber globes!
    [[-2.55, -1.2], [2.55, -1.2], [-2.55, 1.5], [2.55, 1.5]].forEach(([tx, tz], idx) => {
      const tTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.6, 8), trunkMat);
      tTrunk.position.set(tx, 1.3, tz);
      tTrunk.castShadow = true;
      lib.add(tTrunk);
      const tCrown = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 10), idx % 2 === 0 ? leafBrightMat : leafDarkMat);
      tCrown.scale.set(1.15, 0.75, 1.15);
      tCrown.position.set(tx, 2.85, tz);
      tCrown.castShadow = true;
      lib.add(tCrown);
      const pendant = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), lanternMat);
      pendant.position.set(tx * 0.65, 2.25, tz * 0.55);
      lib.add(pendant);
    });

    // Colorful plush beanbags (mustard, teal, coral, sage) inspired by Outdoor Library photo!
    const beanColors: Array<[number, number, number]> = [
      [-1.35, 0.45, 0xf0be3c],
      [1.25, 0.65, 0x2da8b8],
      [-0.25, 1.25, 0xde5c4c],
      [0.85, -0.55, 0x86a868],
    ];
    beanColors.forEach(([px, pz, col]) => {
      const bag = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 12, 10),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.92 })
      );
      bag.scale.set(1.15, 0.58, 1.15);
      bag.position.set(px, 0.36, pz);
      bag.castShadow = true;
      bag.receiveShadow = true;
      lib.add(bag);
    });
    scene.add(lib);
    addBox(libX, libZ - 1.5, 2.8, 0.8, 'library_shelves');

    // =========================================================================
    // 7. GAZEBO (Polynesian wood + thatch crown + stained glass + central firepit!)
    // =========================================================================
    const gazX = 9.8;
    const gazZ = -12.6;
    const gaz = new THREE.Group();
    gaz.position.set(gazX, getTerrainHeight(gazX, gazZ), gazZ);
    const gazFloor = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.0, 0.22, 16), woodMat);
    gazFloor.position.y = 0.11;
    gazFloor.receiveShadow = true;
    gaz.add(gazFloor);

    // 8 dark teak & iron posts framing stained-glass arched side panels (leave front entry open!)
    const postCount = 8;
    for (let i = 0; i < postCount; i++) {
      const ang = (i / postCount) * Math.PI * 2;
      const px = Math.cos(ang) * 2.55;
      const pz = Math.sin(ang) * 2.55;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.5, 8), darkWoodMat);
      post.position.set(px, 1.35, pz);
      post.castShadow = true;
      gaz.add(post);

      // Add glowing stained-glass wall panels around sides & back (skip front entry facing pond!)
      if (i !== 2 && i !== 3) {
        const panelAng = ang + Math.PI / postCount;
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.85), stainedGlassMat);
        panel.position.set(Math.cos(panelAng) * 2.48, 1.48, Math.sin(panelAng) * 2.48);
        panel.rotation.y = -panelAng + Math.PI / 2;
        gaz.add(panel);
      }
    }

    // Stained-glass dome band crowned by Polynesian woven palm-thatch roof!
    const glassDomeBand = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.72, 0.72, 16, 1, true),
      stainedGlassMat
    );
    glassDomeBand.position.y = 2.86;
    gaz.add(glassDomeBand);

    const gazThatch = new THREE.Mesh(new THREE.ConeGeometry(2.45, 1.35, 16), thatchMat);
    gazThatch.position.y = 3.85;
    gazThatch.castShadow = true;
    gaz.add(gazThatch);

    // Curved cushioned banquette seating inside
    const gazBench = new THREE.Mesh(
      new THREE.TorusGeometry(1.85, 0.34, 8, 18, Math.PI * 1.4),
      new THREE.MeshStandardMaterial({ color: 0xb84c3e, roughness: 0.88 })
    );
    gazBench.rotation.x = Math.PI / 2;
    gazBench.rotation.z = Math.PI * 0.9;
    gazBench.position.y = 0.56;
    gaz.add(gazBench);

    // Central stone firepit with glowing warm flame!
    const fireRing = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.74, 0.44, 12), rockMat);
    fireRing.position.y = 0.42;
    fireRing.castShadow = true;
    gaz.add(fireRing);
    const embers = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 0.1, 10),
      new THREE.MeshBasicMaterial({ color: 0xff6e24 })
    );
    embers.position.y = 0.64;
    gaz.add(embers);
    fireFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.72, 7),
      new THREE.MeshBasicMaterial({ color: 0xffcb52 })
    );
    fireFlame.position.y = 0.98;
    gaz.add(fireFlame);
    gazeboLight = new THREE.PointLight(0xffa94a, 2.2, 11);
    gazeboLight.position.set(0, 1.65, 0);
    gaz.add(gazeboLight);

    scene.add(gaz);
    addCircle(gazX, gazZ, 0.85, 'gazebo_firepit');

    // =========================================================================
    // 8. BARREL DEN (Giant stave barrel + iron hoops + cushions + mosaic lanterns)
    // =========================================================================
    const bdX = -9.5;
    const bdZ = -12.8;
    const bd = new THREE.Group();
    bd.position.set(bdX, getTerrainHeight(bdX, bdZ), bdZ);
    bd.rotation.y = 0.4; // Open front faces nicely toward Pond!

    // Wooden barrel shell lying horizontally on lush grass
    const barrelOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(1.92, 1.92, 2.35, 22, 1, true),
      woodMat
    );
    barrelOuter.rotation.x = Math.PI / 2;
    barrelOuter.position.y = 1.62;
    barrelOuter.castShadow = true;
    barrelOuter.receiveShadow = true;
    bd.add(barrelOuter);
    // Solid wooden back wall
    const barrelBack = new THREE.Mesh(new THREE.CircleGeometry(1.9, 22), darkWoodMat);
    barrelBack.position.set(0, 1.62, -1.16);
    bd.add(barrelBack);
    // Iron binding hoops
    [-0.95, 0, 0.95].forEach((hz) => {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(1.93, 0.055, 8, 28), ironMat);
      hoop.position.set(0, 1.62, hz);
      bd.add(hoop);
    });
    // Flat teak floor deck inside barrel
    const bdFloor = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.14, 2.25), woodMat);
    bdFloor.position.set(0, 0.14, 0);
    bdFloor.receiveShadow = true;
    bd.add(bdFloor);
    // Curved colorful patterned tropical cushions around the inside!
    const cushColors = [0xc94238, 0xe8a436, 0x2f9aa6, 0xc94238, 0xe8a436];
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * 1.15 + (i / 4) * Math.PI * 0.7;
      const cush = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.42, 0.45),
        new THREE.MeshStandardMaterial({ color: cushColors[i], roughness: 0.92 })
      );
      cush.position.set(Math.cos(a) * 1.05, 0.52, Math.sin(a) * 0.65 - 0.15);
      cush.rotation.y = -a + Math.PI / 2;
      bd.add(cush);
    }
    // Tiny round barrel coffee table
    const tinyBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.52, 12), woodMat);
    tinyBarrel.position.set(0, 0.46, 0.25);
    bd.add(tinyBarrel);
    // Hanging glowing mosaic lanterns inside barrel ceiling
    const mosaicColors = [0x38c9c0, 0xf2b53c, 0xe8647c];
    [-0.55, 0, 0.55].forEach((lx, i) => {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 8),
        new THREE.MeshBasicMaterial({ color: mosaicColors[i] })
      );
      lamp.position.set(lx, 2.75 - Math.abs(lx) * 0.18, 0.15);
      bd.add(lamp);
    });
    // Potted tropical ferns beside barrel entrance
    [-1.95, 1.95].forEach((px) => {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.38, 10), ceramicMat);
      pot.position.set(px, 0.19, 1.15);
      const fern = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), leafBrightMat);
      fern.scale.set(1.2, 0.68, 1.2);
      fern.position.set(px, 0.48, 1.15);
      bd.add(pot, fern);
    });
    scene.add(bd);
    addBox(bdX, bdZ - 0.9, 1.9, 0.75, 'barrel_den_back');

    // =========================================================================
    // 9. MUSIC STUDIO (Illuminated pavilion with mic, seating & 5 playable instruments)
    // =========================================================================
    const musX = 12.6;
    const musZ = 12.4;
    const mus = new THREE.Group();
    mus.position.set(musX, getTerrainHeight(musX, musZ), musZ);
    mus.rotation.y = -0.55;
    const studioInteractables: THREE.Object3D[] = [];
    const registerStudioInst = (obj: THREE.Object3D, inst: StudioInstrument) => {
      obj.userData.studioInstrument = inst;
      obj.traverse((child) => {
        child.userData.studioInstrument = inst;
      });
      studioInteractables.push(obj);
      mus.add(obj);
    };

    // Elevated teak studio deck (6.2m x 5.0m) + acoustic rug
    const musDeck = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.16, 5.0), woodMat);
    musDeck.position.y = 0.08;
    musDeck.receiveShadow = true;
    mus.add(musDeck);
    const musRug = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 0.03, 3.6),
      new THREE.MeshStandardMaterial({ color: 0x3f2b22, roughness: 0.95 })
    );
    musRug.position.set(0, 0.175, 0.1);
    musRug.receiveShadow = true;
    mus.add(musRug);

    // Tall pavilion corner posts & warm acoustic wood back slat wall
    [[-2.85, -2.25], [2.85, -2.25], [-2.85, 2.25], [2.85, 2.25]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 2.95, 8), darkWoodMat);
      p.position.set(px, 1.54, pz);
      p.castShadow = true;
      mus.add(p);
    });
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 1.45, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x4b3324, roughness: 0.85 })
    );
    backWall.position.set(0, 0.9, -2.22);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    mus.add(backWall);

    // Glowing studio sign bar
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.3, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x182534, roughness: 0.5 })
    );
    signBoard.position.set(0, 2.18, -2.14);
    mus.add(signBoard);
    const signGlow = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 0.08, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xffd088, emissive: 0xff9b38, emissiveIntensity: 0.95, roughness: 0.3 })
    );
    signGlow.position.set(0, 2.18, -2.13);
    mus.add(signGlow);

    // High thatched roof + overhanging eaves
    const musRoof = new THREE.Mesh(new THREE.ConeGeometry(4.55, 1.35, 4), thatchMat);
    musRoof.rotation.y = Math.PI / 4;
    musRoof.scale.set(1.18, 0.9, 0.96);
    musRoof.position.y = 3.55;
    musRoof.castShadow = true;
    mus.add(musRoof);

    // Warm overhead studio string lights + real PointLight
    const studioBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4a1 });
    for (let i = -2; i <= 2; i += 1) {
      const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), studioBulbMat);
      b1.position.set(i * 1.15, 2.84, -1.9);
      const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), studioBulbMat);
      b2.position.set(i * 1.15, 2.84, 1.9);
      mus.add(b1, b2);
    }
    const studioLight = new THREE.PointLight(0xffcb80, 2.4, 12.5);
    studioLight.position.set(0, 2.55, 0.25);
    mus.add(studioLight);

    // Cozy seating bench & floor cushions for Cappy & visitors
    const seatBench = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.36, 0.52), woodMat);
    seatBench.position.set(0.0, 0.35, 1.72);
    seatBench.castShadow = true;
    seatBench.receiveShadow = true;
    mus.add(seatBench);
    const benchCushion = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 0.1, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x3b8f84, roughness: 0.9 })
    );
    benchCushion.position.set(0.0, 0.56, 1.72);
    mus.add(benchCushion);
    const sideCushion1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.34, 0.14, 12),
      new THREE.MeshStandardMaterial({ color: 0xc97f4c, roughness: 0.92 })
    );
    sideCushion1.position.set(-1.35, 0.26, 1.55);
    mus.add(sideCushion1);
    const sideCushion2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.32, 0.14, 12),
      new THREE.MeshStandardMaterial({ color: 0x4b749f, roughness: 0.92 })
    );
    sideCushion2.position.set(1.45, 0.26, 1.55);
    mus.add(sideCushion2);

    // Studio monitors (speakers) flanking the back wall
    [-2.25, 2.25].forEach((sx) => {
      const spk = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.92, 0.46), darkWoodMat);
      spk.position.set(sx, 0.62, -1.68);
      spk.castShadow = true;
      const woofer = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14),
        new THREE.MeshStandardMaterial({ color: 0x1a1f28, roughness: 0.6 })
      );
      woofer.rotation.x = Math.PI / 2;
      woofer.position.set(sx, 0.5, -1.44);
      const tweeter = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.05, 12),
        new THREE.MeshStandardMaterial({ color: 0xc9a04c, metalness: 0.6, roughness: 0.3 })
      );
      tweeter.rotation.x = Math.PI / 2;
      tweeter.position.set(sx, 0.85, -1.44);
      mus.add(spk, woofer, tweeter);
    });

    // 1) Clickable Upright/Grand-inspired PIANO (with visible white & black keys + bench)
    const pianoGrp = new THREE.Group();
    pianoGrp.position.set(-1.35, 0.16, -0.82);
    const pianoBodyMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.28, metalness: 0.2 });
    const pianoCase = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.05, 0.62), pianoBodyMat);
    pianoCase.position.set(0, 0.56, -0.14);
    pianoCase.castShadow = true;
    const pianoBed = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 0.42), pianoBodyMat);
    pianoBed.position.set(0, 0.62, 0.24);
    const pianoKeysWhite = new THREE.Mesh(
      new THREE.BoxGeometry(1.62, 0.05, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.35 })
    );
    pianoKeysWhite.position.set(0, 0.71, 0.28);
    const pianoKeysBlack = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.055, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x111419, roughness: 0.4 })
    );
    pianoKeysBlack.position.set(0, 0.735, 0.21);
    const pianoBench = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.4, 0.34), darkWoodMat);
    pianoBench.position.set(0, 0.2, 0.78);
    pianoBench.castShadow = true;
    const musicStand = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.34, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xf7efe0, roughness: 0.8 })
    );
    musicStand.position.set(0, 1.18, 0.05);
    musicStand.rotation.x = -0.22;
    pianoGrp.add(pianoCase, pianoBed, pianoKeysWhite, pianoKeysBlack, pianoBench, musicStand);
    registerStudioInst(pianoGrp, 'piano');

    // 2) Clickable STEEL PAN on chrome stand
    const panGrp = new THREE.Group();
    panGrp.position.set(1.38, 0.16, -0.78);
    const panStand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.3, 0.86, 10),
      new THREE.MeshStandardMaterial({ color: 0x9aa6b5, metalness: 0.8, roughness: 0.3 })
    );
    panStand.position.set(0, 0.43, 0);
    const pan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.47, 0.24, 18),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e2, metalness: 0.9, roughness: 0.2 })
    );
    pan.position.set(0, 0.94, 0);
    pan.rotation.x = 0.18;
    pan.castShadow = true;
    const panRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.49, 0.025, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0x708090, metalness: 0.9, roughness: 0.25 })
    );
    panRim.position.set(0, 1.05, 0.02);
    panRim.rotation.x = Math.PI / 2 + 0.18;
    panGrp.add(panStand, pan, panRim);
    registerStudioInst(panGrp, 'steel_pan');

    // 3) Clickable VIOLIN on warm wooden stand
    const violinGrp = new THREE.Group();
    violinGrp.position.set(-2.05, 0.16, 0.45);
    const vStand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.2, 0.65, 8), darkWoodMat);
    vStand.position.set(0, 0.32, 0);
    const vBodyLower = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xa85124, roughness: 0.38 })
    );
    vBodyLower.scale.set(1.0, 1.15, 0.36);
    vBodyLower.position.set(0, 0.72, 0);
    const vBodyUpper = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xb45c2a, roughness: 0.38 })
    );
    vBodyUpper.scale.set(1.0, 1.05, 0.36);
    vBodyUpper.position.set(0, 0.92, 0);
    const vNeck = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.48, 0.045),
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.5 })
    );
    vNeck.position.set(0, 1.24, 0.02);
    violinGrp.add(vStand, vBodyLower, vBodyUpper, vNeck);
    registerStudioInst(violinGrp, 'violin');

    // 4) Clickable HANG DRUM on circular cushion
    const hangGrp = new THREE.Group();
    hangGrp.position.set(-0.25, 0.16, 0.52);
    const hangRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.075, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0x4b382f, roughness: 0.92 })
    );
    hangRing.rotation.x = Math.PI / 2;
    hangRing.position.set(0, 0.11, 0);
    const hangMat = new THREE.MeshStandardMaterial({ color: 0x5c4f43, metalness: 0.72, roughness: 0.28 });
    const hangDome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), hangMat);
    hangDome.scale.set(1, 0.48, 1);
    hangDome.position.set(0, 0.22, 0);
    hangDome.castShadow = true;
    const hangBottom = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), hangMat);
    hangBottom.scale.set(1, 0.3, 1);
    hangBottom.position.set(0, 0.22, 0);
    const hangDing = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0xc9a04c, metalness: 0.85, roughness: 0.22 })
    );
    hangDing.scale.set(1, 0.45, 1);
    hangDing.position.set(0, 0.42, 0);
    hangGrp.add(hangRing, hangDome, hangBottom, hangDing);
    registerStudioInst(hangGrp, 'hang_drum');

    // 5) Clickable GUITAR on floor stand
    const guitarGrp = new THREE.Group();
    guitarGrp.position.set(1.95, 0.16, 0.45);
    guitarGrp.rotation.y = -0.35;
    const gStand = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.34), darkWoodMat);
    gStand.position.set(0, 0.03, 0);
    const gLower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.12, 14),
      new THREE.MeshStandardMaterial({ color: 0xc28a49, roughness: 0.55 })
    );
    gLower.rotation.x = Math.PI / 2;
    gLower.position.set(0, 0.34, 0);
    gLower.castShadow = true;
    const gUpper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.12, 14),
      new THREE.MeshStandardMaterial({ color: 0xc28a49, roughness: 0.55 })
    );
    gUpper.rotation.x = Math.PI / 2;
    gUpper.position.set(0, 0.62, 0);
    const gHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.13, 12),
      new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 0.9 })
    );
    gHole.rotation.x = Math.PI / 2;
    gHole.position.set(0, 0.48, 0.01);
    const gNeck = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.7, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x452b1a, roughness: 0.7 })
    );
    gNeck.position.set(0, 1.02, 0.02);
    const gHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.18, 0.045),
      new THREE.MeshStandardMaterial({ color: 0x3a2417, roughness: 0.65 })
    );
    gHead.position.set(0, 1.44, 0.02);
    guitarGrp.add(gStand, gLower, gUpper, gHole, gNeck, gHead);
    registerStudioInst(guitarGrp, 'guitar');

    // 6) Studio Condenser MIC on boom stand (center front)
    const micGrp = new THREE.Group();
    micGrp.position.set(0.75, 0.16, 0.72);
    const micBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.05, 12),
      new THREE.MeshStandardMaterial({ color: 0x202731, metalness: 0.6, roughness: 0.4 })
    );
    micBase.position.set(0, 0.025, 0);
    const micPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.026, 1.42, 8),
      new THREE.MeshStandardMaterial({ color: 0x2b3440, metalness: 0.8, roughness: 0.3 })
    );
    micPole.position.set(0, 0.72, 0);
    const micHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: 0xc2ccd6, metalness: 0.85, roughness: 0.25 })
    );
    micHead.position.set(0, 1.46, 0);
    const micLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.024, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff5a5a })
    );
    micLed.position.set(0, 1.44, 0.062);
    const popFilter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.015, 14),
      new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.9 })
    );
    popFilter.rotation.x = Math.PI / 2;
    popFilter.position.set(0, 1.45, 0.16);
    micGrp.add(micBase, micPole, micHead, micLed, popFilter);
    registerStudioInst(micGrp, 'piano');

    scene.add(mus);
    addBox(musX, musZ - 1.75, 2.8, 0.55, 'music_studio_backwall');

    // =========================================================================
    // 10. GARDEN (Tropical hibiscus & herb beds framed in teak & volcanic stone)
    // =========================================================================
    const garX = 9.0;
    const garZ = 3.0;
    const planterMat = new THREE.MeshStandardMaterial({ color: 0xb56648, roughness: 0.85 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x5c3e2a, roughness: 0.96 });
    const bed1 = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.38, 1.15), planterMat);
    bed1.position.set(garX, getTerrainHeight(garX, garZ) + 0.19, garZ + 1.2);
    bed1.castShadow = true;
    bed1.receiveShadow = true;
    scene.add(bed1);
    const soil1 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.95), soilMat);
    soil1.position.set(garX, getTerrainHeight(garX, garZ) + 0.37, garZ + 1.2);
    scene.add(soil1);
    addBox(garX, garZ + 1.2, 1.25, 0.68, 'flower_bed');

    const hibiscusColors = [0xf26c7a, 0xf7b84b, 0xfff0f2];
    for (let f = 0; f < 7; f++) {
      const fx = garX - 0.8 + f * 0.27;
      const fz = garZ + 1.2 + (f % 2 === 0 ? 0.18 : -0.18);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), leafBrightMat);
      bush.position.set(fx, getTerrainHeight(garX, garZ) + 0.48, fz);
      scene.add(bush);
      const bloom = new THREE.Mesh(
        new THREE.SphereGeometry(0.085, 8, 8),
        new THREE.MeshStandardMaterial({ color: hibiscusColors[f % 3], roughness: 0.6 })
      );
      bloom.position.set(fx, getTerrainHeight(garX, garZ) + 0.64, fz);
      scene.add(bloom);
    }
    addFence(garX - 1.6, garZ + 2.35, garX + 1.6, garZ + 2.35, 3);
    addFence(garX + 1.6, garZ + 0.2, garX + 1.6, garZ + 2.35, 2);

    // =========================================================================
    // 11. PIER (Polynesian teak boardwalk + thatched over-water pavilion!)
    // =========================================================================
    const dockGroup = new THREE.Group();
    const dockDeck = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.22, 2.8), woodMat);
    dockDeck.position.set(19.4, 0.56, -7.8);
    dockDeck.castShadow = true;
    dockDeck.receiveShadow = true;
    dockGroup.add(dockDeck);
    // Low teak boardwalk curb edges (matching Polynesian pier photo!)
    [-9.12, -6.48].forEach((cz) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.16, 0.16), darkWoodMat);
      curb.position.set(19.2, 0.72, cz);
      dockGroup.add(curb);
    });
    // Support pilings plunging into turquoise lagoon
    for (let px = 15.2; px <= 24.4; px += 2.2) {
      for (const pz of [-9.05, -6.55]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.1, 8), darkWoodMat);
        piling.position.set(px, 0.05, pz);
        piling.castShadow = true;
        dockGroup.add(piling);
        addCircle(px, pz, 0.22, 'piling');
      }
    }
    // Over-water circular thatched Polynesian pavilion at the end of the Pier!
    const pierPavX = 24.4;
    const pierPavZ = -7.8;
    const pavDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.45, 0.24, 12), woodMat);
    pavDeck.position.set(pierPavX, 0.56, pierPavZ);
    pavDeck.castShadow = true;
    pavDeck.receiveShadow = true;
    dockGroup.add(pavDeck);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = pierPavX + Math.cos(a) * 1.98;
      const pz = pierPavZ + Math.sin(a) * 1.98;
      const pPost = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 2.3, 8), darkWoodMat);
      pPost.position.set(px, 1.75, pz);
      pPost.castShadow = true;
      dockGroup.add(pPost);
      if (i % 2 === 0) {
        const pLantern = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), lanternMat);
        pLantern.position.set(px, 2.35, pz);
        dockGroup.add(pLantern);
      }
    }
    const pavThatch = new THREE.Mesh(new THREE.ConeGeometry(2.95, 1.48, 12), thatchMat);
    pavThatch.position.set(pierPavX, 3.48, pierPavZ);
    pavThatch.castShadow = true;
    dockGroup.add(pavThatch);
    const buoy = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xe35f4f, roughness: 0.5 })
    );
    buoy.position.set(27.2, WATER_LEVEL + 0.1, -6.2);
    dockGroup.add(buoy);
    scene.add(dockGroup);

    // =========================================================================
    // 12. CLIFF (Grassy Pacific bluff + volcanic stone Moai statues!)
    // =========================================================================
    const lkX = 0.0;
    const lkZ = -18.8;
    const lkY = getTerrainHeight(lkX, lkZ);
    const moaiPlatform = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.42, 2.6), rockMat);
    moaiPlatform.position.set(lkX, lkY + 0.12, lkZ - 1.1);
    moaiPlatform.receiveShadow = true;
    scene.add(moaiPlatform);
    // 3 iconic Rapa Nui volcanic-stone Moai statues standing watch over the island!
    [-2.0, 0.0, 2.0].forEach((mx, idx) => {
      const mScale = idx === 1 ? 1.18 : 0.96;
      const mg = new THREE.Group();
      mg.position.set(lkX + mx, lkY + 0.3, lkZ - 1.35);
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95 * mScale, 1.45 * mScale, 0.72 * mScale), rockMat);
      torso.position.y = 0.72 * mScale;
      torso.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.76 * mScale, 1.25 * mScale, 0.68 * mScale), rockMat);
      head.position.set(0, 1.95 * mScale, 0.04 * mScale);
      head.castShadow = true;
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.8 * mScale, 0.22 * mScale, 0.24 * mScale), rockMat);
      brow.position.set(0, 2.18 * mScale, 0.36 * mScale);
      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.22 * mScale, 0.48 * mScale, 0.24 * mScale), rockMat);
      nose.position.set(0, 1.88 * mScale, 0.4 * mScale);
      mg.add(torso, head, brow, nose);
      scene.add(mg);
      addCircle(lkX + mx, lkZ - 1.35, 0.65 * mScale, 'moai');
    });
    addFence(-3.4, -21.2, 3.4, -21.2, 4);

    // ---- Perimeter Stylized Tree Grove (natural horizon framing) ----
    const treeRing: Array<[number, number, number]> = [
      [-21, 9, 1.25],
      [-20, 15, 1.1],
      [-15, 19, 1.3],
      [-7, 21, 1.05],
      [8, 20, 1.2],
      [-23, -12, 1.3],
      [-19, -18, 1.2],
      [-11, -22, 1.15],
      [11, -22, 1.22],
      [18, -18, 1.08],
      [-7.5, -4.2, 0.95],
      [6.5, -6.5, 0.92],
      [-15.5, 9.0, 1.05],
      [6.2, 8.8, 0.88],
    ];
    for (const [tx, tz, ts] of treeRing) {
      addStylizedTree(tx, tz, ts, Math.hypot(tx, tz) < 25);
    }

    // ---- Instanced Wildflowers & Natural Meadow Grass Tufts (fast on mobile!) ----
    const grassBladeGeo = new THREE.PlaneGeometry(0.24, 0.26);
    grassBladeGeo.translate(0, 0.13, 0);
    const grassTuftMat = new THREE.MeshStandardMaterial({
      color: 0x5f9d45,
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    const TUFT_COUNT = 240;
    const grassInst = new THREE.InstancedMesh(grassBladeGeo, grassTuftMat, TUFT_COUNT);
    const flowerGeo = new THREE.CylinderGeometry(0.09, 0.04, 0.045, 6);
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const FLOWER_COUNT = 75;
    const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, FLOWER_COUNT);
    const randF = makeSeededRand(999);
    const palette = [0xfff2c2, 0xf2a0b4, 0xf7c552, 0xf2937c];

    let ti = 0;
    let fi = 0;
    for (let attempt = 0; attempt < 1100 && (ti < TUFT_COUNT || fi < FLOWER_COUNT); attempt++) {
      const x = (randF() - 0.5) * 44;
      const z = (randF() - 0.5) * 44;
      if (Math.hypot(x, z) > 23.5) continue;
      if (isWaterAt(x, z)) continue;
      // Keep the pond bed & food bowl area tidy and unobstructed
      if (Math.hypot(x - bedX, z - bedZ) < 1.85) continue;
      if (Math.hypot(x - bowlX, z - bowlZ) < 1.55) continue;
      const y = getTerrainHeight(x, z);
      if (y < WATER_LEVEL + 0.22) continue;
      if (resolveCircleCollisions(x, z, 0.35, colliders, false).hit) continue;

      if (ti < TUFT_COUNT) {
        const s = 0.72 + randF() * 0.65;
        _dummy.position.set(x, y - 0.01, z);
        _dummy.scale.set(s, s * (0.65 + randF() * 0.45), s);
        _dummy.rotation.set(0, randF() * Math.PI, (randF() - 0.5) * 0.28);
        _dummy.updateMatrix();
        grassInst.setMatrixAt(ti, _dummy.matrix);
        _color.setHSL(0.26 + (randF() - 0.5) * 0.05, 0.42, 0.4 + randF() * 0.14);
        grassInst.setColorAt(ti, _color);
        ti += 1;
      } else if (fi < FLOWER_COUNT) {
        _dummy.position.set(x, y + 0.03, z);
        _dummy.scale.setScalar(0.65 + randF() * 0.45);
        _dummy.rotation.set((randF() - 0.5) * 0.15, randF() * Math.PI * 2, (randF() - 0.5) * 0.15);
        _dummy.updateMatrix();
        flowerInst.setMatrixAt(fi, _dummy.matrix);
        _color.setHex(palette[fi % palette.length]);
        flowerInst.setColorAt(fi, _color);
        fi += 1;
      }
    }
    grassInst.count = ti;
    flowerInst.count = fi;
    grassInst.computeBoundingSphere();
    flowerInst.computeBoundingSphere();
    scene.add(grassInst, flowerInst);

    // ---- Build Polynesian Home with Animated Hinged Door + Pico Bird Friend ----
    const home = buildPolynesianHome(
      scene,
      {
        woodMat,
        darkWoodMat,
        thatchMat,
        ceramicMat,
        lanternMat,
        glassMat: conservatoryGlassMat,
      },
      addBox
    );
    colliders.push(home.doorCollider);

    // ---- Natural Island Food Patches (Watermelon/Pumpkin patch + Carrots/Lettuce garden outside expanded Home) ----
    const patchX = -6.4;
    const patchZ = -10.2;
    const patchBaseY = getTerrainHeight(patchX, patchZ);
    const patchBed = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 2.7), soilMat);
    patchBed.position.set(patchX, patchBaseY + 0.06, patchZ);
    patchBed.receiveShadow = true;
    scene.add(patchBed);
    const watermelonMat = new THREE.MeshStandardMaterial({ color: 0x3b7d3e, roughness: 0.72 });
    const pumpkinMat = new THREE.MeshStandardMaterial({ color: 0xe67a28, roughness: 0.7 });
    const patchMelons: THREE.Mesh[] = [
      [-6.0, -9.4],
      [-6.7, -9.8],
      [-6.1, -10.5],
      [-6.6, -11.0],
    ].map(([mx, mz]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), watermelonMat);
      m.scale.set(1.22, 0.9, 0.95);
      m.position.set(mx, patchBaseY + 0.28, mz);
      m.castShadow = true;
      scene.add(m);
      return m;
    });
    const patchPumpkins: THREE.Mesh[] = [
      [-6.9, -10.4],
      [-6.1, -11.2],
      [-6.8, -11.1],
    ].map(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), pumpkinMat);
      p.scale.set(1.15, 0.78, 1.15);
      p.position.set(px, patchBaseY + 0.25, pz);
      p.castShadow = true;
      scene.add(p);
      return p;
    });
    addBox(patchX, patchZ, 1.05, 1.35, 'melon_pumpkin_patch');

    // Carrots & Lettuce garden bed right side of expanded Home
    const vegX = 4.6;
    const vegZ = -10.2;
    const vegBaseY = getTerrainHeight(vegX, vegZ);
    const vegBox = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 2.5), woodMat);
    vegBox.position.set(vegX, vegBaseY + 0.11, vegZ);
    vegBox.castShadow = true;
    vegBox.receiveShadow = true;
    const vegSoil = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 2.3), soilMat);
    vegSoil.position.set(vegX, vegBaseY + 0.2, vegZ);
    scene.add(vegBox, vegSoil);
    const carrotMat = new THREE.MeshStandardMaterial({ color: 0xf27a24, roughness: 0.68 });
    const lettuceMat = new THREE.MeshStandardMaterial({ color: 0x72c256, roughness: 0.8 });
    const vegItems: THREE.Group[] = [
      [4.25, -9.4],
      [4.9, -9.7],
      [4.3, -10.2],
      [4.95, -10.5],
      [4.4, -10.9],
    ].map(([vx, vz], idx) => {
      const vg = new THREE.Group();
      vg.position.set(vx, vegBaseY + 0.24, vz);
      if (idx % 2 === 0) {
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 9, 8), lettuceMat);
        head.scale.set(1.15, 0.72, 1.15);
        vg.add(head);
      } else {
        const root = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 7), carrotMat);
        root.rotation.x = Math.PI;
        root.position.y = 0.04;
        const tops = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 6), leafBrightMat);
        tops.position.y = 0.18;
        vg.add(root, tops);
      }
      scene.add(vg);
      return vg;
    });
    addBox(vegX, vegZ, 0.98, 1.28, 'garden_veg_bed');

    // Fallen coconuts near Beach palms
    const fallenCocoMat = new THREE.MeshStandardMaterial({ color: 0x623d20, roughness: 0.88 });
    const fallenCoconuts: THREE.Mesh[] = [
      [16.1, 2.2],
      [16.8, 2.7],
      [17.3, 1.9],
      [16.3, 3.0],
      [17.0, 2.2],
    ].map(([cx, cz]) => {
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), fallenCocoMat);
      nut.position.set(cx, getTerrainHeight(cx, cz) + 0.14, cz);
      nut.castShadow = true;
      scene.add(nut);
      return nut;
    });

    const pico = buildPicoFriend(scene);

    // ---- Real Tropical Rain Particles & Wet Puddles (visible only when weather === 'rain') ----
    const RAIN_COUNT = 520;
    const rainPositions = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      rainPositions[i * 3] = (Math.random() - 0.5) * 48;
      rainPositions[i * 3 + 1] = Math.random() * 18;
      rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xcbe8f8,
      size: 0.16,
      transparent: true,
      opacity: 0.0,
    });
    const rainPoints = new THREE.Points(rainGeo, rainMat);
    rainPoints.visible = false;
    scene.add(rainPoints);

    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x62a8ba,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: 0.0,
    });
    const puddles: THREE.Mesh[] = [];
    [[-3.8, 6.2, 1.1], [4.5, 8.1, 0.9], [-6.5, -3.2, 1.0], [5.8, -4.5, 0.85]].forEach(([px, pz, pr]) => {
      const p = new THREE.Mesh(new THREE.CircleGeometry(pr, 16), puddleMat);
      p.rotation.x = -Math.PI / 2;
      p.position.set(px, getTerrainHeight(px, pz) + 0.02, pz);
      p.visible = false;
      scene.add(p);
      puddles.push(p);
    });

    // ---- Build Sculpted Rounded CAPPYLORD Hero Model ----
    const cappy = buildCappy(textures.fur);
    const startH = getCappySupportHeight(0.2, 0.3);
    cappy.root.position.set(0.2, startH.y, 0.3);
    scene.add(cappy.root);

    // ---- Dynamic World Group (Cappy's approved places, props, trees, paths, expansions) ----
    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);
    const baseColliderCount = colliders.length;
    let worldExpansions: WorldExpansions = { north: 0, east: 0, south: 0, west: 0 };
    const dynamicMats: DynamicWorldMaterials = {
      woodMat,
      darkWoodMat,
      thatchMat,
      trunkMat,
      rockMat,
      leafBrightMat,
      leafDarkMat,
      palmLeafMat,
      ceramicMat,
      stonePathMat,
      lanternMat,
      grassMap: textures.grass,
    };
    const syncDynamicWorld = (data: WorldSnapshotData | null) => {
      colliders.length = baseColliderCount;
      const res = rebuildDynamicWorld(dynamicGroup, data, dynamicMats);
      for (const c of res.colliders) colliders.push(c);
      worldExpansions = res.expansions;
    };
    dynamicSyncRef.current = syncDynamicWorld;
    syncDynamicWorld(stateRef.current.worldData || null);

    // Organize island meshes cleanly under islandGroup so regional travel can toggle scenes seamlessly
    const keepOnScene = new Set<THREE.Object3D>([
      skyDome,
      ...clouds,
      stars,
      hemi,
      sunLight,
      rimLight,
      rainPoints,
      cappy.root,
      pico.root,
    ]);
    const islandGroup = new THREE.Group();
    for (const child of [...scene.children]) {
      if (!keepOnScene.has(child)) {
        islandGroup.add(child);
      }
    }
    scene.add(islandGroup);

    const animalFriends = buildAnimalFriends(scene);
    const travelWorld = buildTravelWorld(scene, islandGroup);
    const artStudio3D = buildArtStudio(islandGroup);

    // Gentle snow particles (strictly for snow_country — never on Trinidad island!)
    const SNOW_COUNT = 420;
    const snowPositions = new Float32Array(SNOW_COUNT * 3);
    for (let i = 0; i < SNOW_COUNT; i++) {
      snowPositions[i * 3] = (Math.random() - 0.5) * 48;
      snowPositions[i * 3 + 1] = Math.random() * 18;
      snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.22,
      transparent: true,
      opacity: 0.85,
    });
    const snowPoints = new THREE.Points(snowGeo, snowMat);
    snowPoints.visible = false;
    scene.add(snowPoints);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ---- Camera & Controls State (Orbit Follow + First-Person Explore) ----
    let orbitYaw = 0.25;
    let orbitPitch = 0.42;
    let fpYaw = 0;
    let fpPitch = -0.06;
    const fpPos = new THREE.Vector3(-4.2, getSupportHeight(-4.2, 7.6) + 1.52, 7.6);
    let wasExplore = false;
    let lastHandledJumpSeq = 0;

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const keys = new Set<string>();

    let downX = 0;
    let downY = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      downX = e.clientX;
      downY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (stateRef.current.exploreMode) {
        fpYaw -= dx * 0.0055;
        fpPitch = Math.max(-1.05, Math.min(1.05, fpPitch - dy * 0.0045));
      } else {
        orbitYaw -= dx * 0.006;
        orbitPitch = Math.max(0.2, Math.min(1.05, orbitPitch + dy * 0.004));
      }
    };
    const onUp = (e: PointerEvent) => {
      dragging = false;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist < 6) {
        const rect = renderer.domElement.getBoundingClientRect();
        const pointer = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(pointer, camera);

        // Check City NPCs & Crew onboard first
        if (stateRef.current.onSelectNpc && travelWorld.npcInteractables.length > 0) {
          const npcHits = raycaster.intersectObjects(travelWorld.npcInteractables, true);
          for (const hit of npcHits) {
            let cur: THREE.Object3D | null = hit.object;
            while (cur) {
              if (cur.userData?.npcId) {
                stateRef.current.onSelectNpc(String(cur.userData.npcId));
                return;
              }
              cur = cur.parent;
            }
          }
        }

        // Check hinged City Life Island doors (nightclub, bistro, boutique)
        if (stateRef.current.onToggleCityDoor && travelWorld.doorInteractables.length > 0) {
          const doorHits = raycaster.intersectObjects(travelWorld.doorInteractables, true);
          for (const hit of doorHits) {
            let cur: THREE.Object3D | null = hit.object;
            while (cur) {
              const dk = cur.userData?.cityDoor as keyof CityDoorsState | undefined;
              if (dk) {
                stateRef.current.onToggleCityDoor(dk);
                return;
              }
              cur = cur.parent;
            }
          }
        }

        // Check clickable Music Studio instruments
        if (stateRef.current.onOpenStudio && studioInteractables.length > 0) {
          const studioHits = raycaster.intersectObjects(studioInteractables, true);
          if (studioHits.length > 0) {
            const inst = studioHits[0].object.userData?.studioInstrument as StudioInstrument | undefined;
            if (inst) {
              stateRef.current.onOpenStudio(inst);
              return;
            }
          }
        }

        if (dynamicGroup && stateRef.current.onSelectThing) {
          const hits = raycaster.intersectObjects(dynamicGroup.children, true);
          if (hits.length > 0) {
            let cur: THREE.Object3D | null = hits[0].object;
            while (cur && cur !== dynamicGroup) {
              if (cur.userData?.thingId) {
                stateRef.current.onSelectThing(cur.userData.thingId);
                break;
              }
              cur = cur.parent;
            }
          }
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        if (stateRef.current.exploreMode) e.preventDefault();
      }
      keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // ---- Render Loop (with software WebGL pacing) ----
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    const CAPPY_RADIUS = 0.62;
    const PLAYER_RADIUS = 0.52;
    let cappyYaw = 0;
    let curSkyMode = -1;
    let steerBiasAngle = 0;
    let turnBiasSign = 1;
    let smoothSpeed = 0;
    let velY = 0;
    let smoothCamLookY = startH.y + 0.72;
    let progressTimer = 0;
    let progressAnchorX = cappy.root.position.x;
    let progressAnchorZ = cappy.root.position.z;
    let pondStuckTimer = 0;
    let pondStuckTicks = 0;
    let pondAnchorX = cappy.root.position.x;
    let pondAnchorZ = cappy.root.position.z;
    let lastArrivedPlace = 'pond';
    let lastTelemetrySentMs = 0;
    let lastDoorState: 'open' | 'closed' = 'closed';
    let picoPosX = -10.8;
    let picoPosZ = 4.4;
    let picoDoing = 'perching in palm shade';
    let curRegion: WorldRegion = getWorldRegionForPlace(stateRef.current.place);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.08);
      const t = clock.getElapsedTime();
      const cur = stateRef.current;

      // 1. Real Trinidad Time, Day Phase, Light Level & Weather Sync (never snow!)
      const hour = cur.env?.hour ?? cur.trinidadHour;
      const override = cur.timeOverride || 'auto';
      const weather = cur.env?.weather || 'sunny';
      const isRaining = weather === 'rain';
      const isCloudy = weather === 'cloudy' || isRaining;
      const isNight =
        override === 'evening'
          ? true
          : override === 'day' || override === 'golden'
          ? false
          : cur.env?.isNight !== undefined
          ? cur.env.isNight
          : cur.isSleeping || hour < 5 || hour >= 19;
      const isGolden =
        override === 'golden'
          ? true
          : override === 'day' || override === 'evening'
          ? false
          : cur.env?.isSunset || cur.env?.isSunrise
          ? true
          : !isNight && ((hour >= 5 && hour < 7) || (hour >= 17 && hour < 19));
      const lightsOn = isNight || isGolden || Boolean(cur.env?.lightsOn);
      const modeIdx = isNight ? 2 : isGolden ? 1 : 0;
      if (modeIdx !== curSkyMode) curSkyMode = modeIdx;

      const customPlacesList = cur.worldData?.places || cur.worldData?.customPlaces || [];
      const placeDef = resolveWorldPlace(cur.place, customPlacesList);
      const targetRegion = getWorldRegionForPlace(placeDef.id);
      const focusDefPreview = cur.focusOverride ? resolveWorldPlace(cur.focusOverride, customPlacesList) : null;
      const transitActive = Boolean(cur.travel?.active);

      if (!transitActive && targetRegion !== curRegion) {
        curRegion = targetRegion;
        const arrSup =
          curRegion === 'island'
            ? getCappySupportHeight(placeDef.spotX, placeDef.spotZ, worldExpansions)
            : getRegionSupportHeight(placeDef.spotX, placeDef.spotZ, curRegion);
        cappy.root.position.set(placeDef.spotX, arrSup.y, placeDef.spotZ);
        velY = 0;
        smoothSpeed = 0;
        steerBiasAngle = 0;
        lastArrivedPlace = '';
      }

      const liveTransitProgress =
        transitActive && cur.travel?.startedAtMs && cur.travel?.durationMs
          ? Math.max(0, Math.min(1, (Date.now() - cur.travel.startedAtMs) / cur.travel.durationMs))
          : Math.max(0, Math.min(1, Number(cur.travel?.progress ?? 0.5)));

      const renderRegion: WorldRegion = transitActive
        ? (cur.travel?.toRegion as WorldRegion) || 'island'
        : focusDefPreview
        ? getWorldRegionForPlace(focusDefPreview.id)
        : curRegion;

      const travelRes = travelWorld.update({
        t,
        dt,
        region: renderRegion,
        isNight,
        lightsOn,
        cityDoors: cur.cityDoors || {},
        activeTransit: transitActive
          ? {
              active: true,
              mode: (cur.travel?.mode || 'boat') as TravelMode,
              progress: liveTransitProgress,
            }
          : null,
      });
      artStudio3D.update(cur.artPieces, t, lightsOn);

      const showCharacters = transitActive || renderRegion === curRegion;
      cappy.root.visible = showCharacters;
      pico.root.visible = showCharacters;
      animalFriends.group.visible = showCharacters;

      if (transitActive) {
        const atmo = getRegionAtmosphere(renderRegion, isNight);
        skyUniforms.topColor.value.lerp(_color.setHex(atmo.skyTop), Math.min(1, dt * 1.8));
        skyUniforms.horizonColor.value.lerp(_color.setHex(atmo.skyHorizon), Math.min(1, dt * 1.8));
        fog.color.lerp(_color.setHex(atmo.fogColor), Math.min(1, dt * 1.8));
        fog.density = THREE.MathUtils.damp(fog.density, 0.0055, 2.5, dt);
        sunLight.color.setHex(isNight ? 0xa8c4f0 : 0xfff1d2);
        sunLight.intensity = isNight ? 0.65 : 1.65;
        hemi.intensity = isNight ? 0.48 : 0.92;
        starMat.opacity = isNight ? 0.72 : 0.0;
      } else if (renderRegion !== 'island') {
        const atmo = getRegionAtmosphere(renderRegion, isNight);
        skyUniforms.topColor.value.lerp(_color.setHex(atmo.skyTop), Math.min(1, dt * 2.2));
        skyUniforms.horizonColor.value.lerp(_color.setHex(atmo.skyHorizon), Math.min(1, dt * 2.2));
        fog.color.lerp(_color.setHex(atmo.fogColor), Math.min(1, dt * 2.2));
        fog.density = THREE.MathUtils.damp(fog.density, atmo.fogDensity, 3.0, dt);
        sunLight.color.setHex(isNight ? 0xa8c4f0 : 0xfff1d2);
        sunLight.intensity = isNight ? 0.62 : 1.55;
        hemi.intensity = isNight ? 0.45 : 0.88;
        starMat.opacity = isNight ? 0.72 : 0.0;
      } else {
        fog.density = THREE.MathUtils.damp(fog.density, 0.0155, 3.0, dt);
        if (isNight) {
          skyUniforms.topColor.value.lerp(_color.setHex(0x0b1630), Math.min(1, dt * 1.5));
          skyUniforms.horizonColor.value.lerp(_color.setHex(0x213558), Math.min(1, dt * 1.5));
          fog.color.copy(skyUniforms.horizonColor.value);
          sunLight.color.setHex(0xa8c4f0);
          sunLight.intensity = 0.58;
          hemi.intensity = 0.42;
          starMat.opacity = isRaining ? 0.1 : 0.85;
          waterMat.color.setHex(0x168ea6);
        } else if (isGolden) {
          skyUniforms.topColor.value.lerp(_color.setHex(0x4c689e), Math.min(1, dt * 1.5));
          skyUniforms.horizonColor.value.lerp(_color.setHex(0xf5b37c), Math.min(1, dt * 1.5));
          fog.color.copy(skyUniforms.horizonColor.value);
          sunLight.color.setHex(0xffc98c);
          sunLight.intensity = isCloudy ? 1.05 : 1.45;
          hemi.intensity = 0.72;
          starMat.opacity = 0.2;
          waterMat.color.setHex(0x28a4b5);
        } else if (isRaining) {
          skyUniforms.topColor.value.lerp(_color.setHex(0x48627a), Math.min(1, dt * 1.5));
          skyUniforms.horizonColor.value.lerp(_color.setHex(0x88a2b2), Math.min(1, dt * 1.5));
          fog.color.copy(skyUniforms.horizonColor.value);
          sunLight.color.setHex(0xd6e6f2);
          sunLight.intensity = 0.88;
          hemi.intensity = 0.68;
          starMat.opacity = 0.0;
          waterMat.color.setHex(0x1c9cb0);
        } else if (isCloudy) {
          skyUniforms.topColor.value.lerp(_color.setHex(0x6398bd), Math.min(1, dt * 1.5));
          skyUniforms.horizonColor.value.lerp(_color.setHex(0xc2dce6), Math.min(1, dt * 1.5));
          fog.color.copy(skyUniforms.horizonColor.value);
          sunLight.color.setHex(0xecf2f5);
          sunLight.intensity = 1.25;
          hemi.intensity = 0.82;
          starMat.opacity = 0.0;
          waterMat.color.setHex(0x22afc2);
        } else {
          skyUniforms.topColor.value.lerp(_color.setHex(0x3a9bd6), Math.min(1, dt * 1.5));
          skyUniforms.horizonColor.value.lerp(_color.setHex(0xc8f0f6), Math.min(1, dt * 1.5));
          fog.color.copy(skyUniforms.horizonColor.value);
          sunLight.color.setHex(0xfff1d2);
          sunLight.intensity = 1.75;
          hemi.intensity = 0.92;
          starMat.opacity = 0.0;
          waterMat.color.setHex(0x20b8c9);
        }
      }

      // Automatic day/night island lanterns & Gazebo firepit glow
      lanternMat.color.setHex(lightsOn ? 0xffde8e : 0xa69b86);
      if (fireFlame && gazeboLight) {
        const flick = 0.88 + Math.sin(t * 11.5) * 0.14 + Math.cos(t * 7.2) * 0.08;
        fireFlame.visible = lightsOn || !isRaining;
        fireFlame.scale.set(0.95 + Math.sin(t * 9.0) * 0.08, flick, 0.95 + Math.cos(t * 8.4) * 0.08);
        gazeboLight.intensity = lightsOn ? (isNight ? 3.8 : 2.6) * flick : 0.0;
      }
      // Music Studio warm overhead glow (always softly lit in day, bright & cozy at night)
      studioLight.intensity = isNight ? 3.4 : isGolden ? 2.8 : 1.5;
      studioBulbMat.color.setHex(lightsOn ? 0xffe4a1 : 0xfff3d4);
      signGlow.material.emissiveIntensity = lightsOn ? 1.15 : 0.45;

      // Rain particles & puddles on Island / City (no snow in City Life phase)
      const showRain = isRaining && !transitActive;
      rainPoints.visible = showRain;
      rainMat.opacity = THREE.MathUtils.damp(rainMat.opacity, showRain ? 0.65 : 0.0, 4.0, dt);
      if (showRain) {
        const rArr = rainGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < rArr.length; i += 3) {
          rArr[i + 1] -= 16.5 * dt;
          rArr[i] += 1.4 * dt;
          if (rArr[i + 1] < 0) {
            rArr[i] = cappy.root.position.x + (Math.random() - 0.5) * 44;
            rArr[i + 1] = 14 + Math.random() * 6;
            rArr[i + 2] = cappy.root.position.z + (Math.random() - 0.5) * 44;
          }
        }
        rainGeo.attributes.position.needsUpdate = true;
      }
      puddleMat.opacity = THREE.MathUtils.damp(
        puddleMat.opacity,
        isRaining && !transitActive && renderRegion === 'island' ? 0.52 : 0.0,
        1.8,
        dt
      );
      for (const p of puddles) p.visible = puddleMat.opacity > 0.03;
      const isSnowing = !transitActive && renderRegion === 'snow_country';
      snowPoints.visible = isSnowing;
      if (isSnowing) {
        const sArr = snowGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < sArr.length; i += 3) {
          sArr[i] += Math.sin(t * 0.8 + i) * dt * 0.45;
          sArr[i + 1] -= dt * 1.45;
          if (sArr[i + 1] < 0) {
            sArr[i] = cappy.root.position.x + (Math.random() - 0.5) * 44;
            sArr[i + 1] = 14 + Math.random() * 5;
            sArr[i + 2] = cappy.root.position.z + (Math.random() - 0.5) * 44;
          }
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      // Gentle animated water ripples & drifting clouds
      const wArr = waterGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < wArr.length; i += 3) {
        const bx = wBase[i];
        const bz = wBase[i + 2];
        wArr[i + 1] =
          Math.sin(bx * 0.28 + t * 1.05) * (isRaining ? 0.08 : 0.055) +
          Math.cos(bz * 0.24 + t * 0.85) * 0.045;
      }
      waterGeo.attributes.position.needsUpdate = true;
      textures.water.offset.x = (t * 0.02) % 1;
      textures.water.offset.y = (t * 0.015) % 1;

      for (let i = 0; i < clouds.length; i++) {
        clouds[i].position.x += dt * (0.28 + (i % 3) * 0.12);
        if (clouds[i].position.x > 46) clouds[i].position.x = -46;
      }

      // Sync visible outdoor natural foods from world state
      const foodsMap = cur.worldData?.foods;
      const melonCount = foodsMap?.watermelon?.amount ?? 3;
      const pumpCount = foodsMap?.pumpkin?.amount ?? 2;
      const vegCount = foodsMap?.carrot_lettuce?.amount ?? 4;
      const cocoCount = foodsMap?.coconut?.amount ?? 3;
      const bowlCount = foodsMap?.home_bowl?.amount ?? 3;
      patchMelons.forEach((m, idx) => { m.visible = idx < melonCount; });
      patchPumpkins.forEach((p, idx) => { p.visible = idx < pumpCount; });
      vegItems.forEach((v, idx) => { v.visible = idx < vegCount; });
      fallenCoconuts.forEach((c, idx) => { c.visible = idx < cocoCount; });

      // Animate floating "NEW: <name>" 3D labels & golden base glow rings (auto-expire after 1 hour)
      const nowEpoch = Date.now();
      for (const child of dynamicGroup.children) {
        const labelExp = child.userData?.newLabelExpiresAt;
        if (typeof labelExp === 'number') {
          child.visible = nowEpoch <= labelExp;
          if (child.visible && typeof child.userData.baseY === 'number') {
            child.position.y = child.userData.baseY + Math.sin(t * 2.6) * 0.06;
          }
        }
        const glowExp = child.userData?.newGlowExpiresAt;
        if (typeof glowExp === 'number') {
          child.visible = nowEpoch <= glowExp;
          if (child.visible) {
            const pulse = 1 + Math.sin(t * 3.2) * 0.08;
            child.scale.set(pulse, pulse, 1);
          }
        }
      }

      // 2. Locomotion: Region-aware support, Home Door + Pond exit + Obstacle Steering + Anti-Jitter
      const actionLower = cur.action.toLowerCase();
      const isEating = cur.category === 'eat' || actionLower.includes('eat') || actionLower.includes('snack');
      const isFloating = cur.category === 'float' || actionLower.includes('float') || actionLower.includes('swim');
      const isIslandRegion = curRegion === 'island';
      const activeColliders = isIslandRegion ? colliders : travelRes.colliders;
      const activeExpansions = isIslandRegion ? worldExpansions : 0;

      const regionSupportAt = (x: number, z: number) =>
        isIslandRegion ? getCappySupportHeight(x, z, worldExpansions) : getRegionSupportHeight(x, z, curRegion);
      const regionGroundAt = (x: number, z: number) =>
        isIslandRegion ? getGroundTypeAt(x, z) : getRegionGroundTypeAt(x, z, curRegion);
      const regionEyeSupportAt = (x: number, z: number, reg: WorldRegion) =>
        reg === 'island' ? getSupportHeight(x, z, worldExpansions) : Math.max(WATER_LEVEL, getRegionSupportHeight(x, z, reg).surfaceY);

      // Update Home hinged door strictly from backend `homeDoorOpen` (ZERO auto-open!)
      lastDoorState = home.updateDoor({
        dt,
        homeDoorOpen: Boolean(cur.homeDoorOpen),
        homeBowlCount: bowlCount,
        lightsOn,
      });
      const doorActuallyOpen = lastDoorState === 'open';

      const friendsList = Array.isArray(cur.friends) ? cur.friends : [];
      const picoData = friendsList.find((f) => f.id === 'pico') || cur.friend;
      let instSpeed = 0;
      let isBlocked = false;
      let stuckEvent = false;
      let stuckInPond = false;
      let arrivedNote = '';
      let distToDest = 0;
      let destX = placeDef.spotX;
      let destZ = placeDef.spotZ;
      let curGround = regionGroundAt(cappy.root.position.x, cappy.root.position.z);

      if (transitActive && travelRes.onboardAnchors) {
        const anchors = travelRes.onboardAnchors;
        cappy.root.position.copy(anchors.cappyPos);
        cappyYaw = anchors.cappyYaw;
        cappy.root.rotation.y = cappyYaw;
        smoothSpeed = 0;
        velY = 0;
        const transitMode = cur.travel?.mode || 'boat';
        curGround =
          transitMode === 'plane'
            ? 'plane_cabin'
            : transitMode === 'train'
            ? 'train_car'
            : 'boat_deck';

        cappy.updatePose({
          t,
          dt,
          speed: 0,
          inWater: false,
          isSleeping: cur.isSleeping,
          isEating: false,
          moodScore: cur.moodScore,
          slopePitch: 0,
          isBlocked: false,
        });

        cappy.root.updateMatrixWorld(true);
        cappy.headPerchAnchor.getWorldPosition(_headAnchor);
        cappy.backPerchAnchor.getWorldPosition(_backAnchor);

        const wantsPicoPerch =
          picoData?.behavior === 'perched_head' ||
          picoData?.behavior === 'perched_back' ||
          Boolean(picoData?.perchTarget);
        if (wantsPicoPerch) {
          const picoRes = pico.update({
            t,
            dt,
            cappyX: cappy.root.position.x,
            cappyY: cappy.root.position.y,
            cappyZ: cappy.root.position.z,
            cappyYaw,
            targetX: anchors.cappyPos.x,
            targetZ: anchors.cappyPos.z,
            isNight,
            isSleeping: cur.isSleeping,
            homeDoorOpen: true,
            behavior: picoData?.behavior || 'perched_head',
            perchTarget: (picoData?.perchTarget as 'head' | 'back' | null | undefined) ?? 'head',
            headAnchorPos: _headAnchor,
            backAnchorPos: _backAnchor,
            region: renderRegion,
          });
          picoPosX = picoRes.x;
          picoPosZ = picoRes.z;
          picoDoing = picoData?.doing || picoRes.doing;
        } else {
          pico.root.position.set(
            anchors.cappyPos.x + 0.52,
            anchors.cappyPos.y + 0.58 + Math.sin(t * 2.2) * 0.035,
            anchors.cappyPos.z + 0.32
          );
          pico.root.rotation.y = anchors.cappyYaw;
          picoPosX = pico.root.position.x;
          picoPosZ = pico.root.position.z;
          picoDoing = `travelling onboard by ${transitMode}`;
        }

        // Tick idle animations then lock Shelly/Milo/Coco onto onboard cabin/deck seats
        animalFriends.update({
          t,
          dt,
          friends: friendsList.map((f) => ({ ...f, behavior: 'rest' })),
          cappyX: anchors.cappyPos.x,
          cappyY: anchors.cappyPos.y,
          cappyZ: anchors.cappyPos.z,
          isSleeping: cur.isSleeping,
          homeDoorOpen: true,
          region: renderRegion,
        });
        if (animalFriends.group.children[0]) {
          animalFriends.group.children[0].position.copy(anchors.shellyPos);
          animalFriends.group.children[0].rotation.y = anchors.cappyYaw;
        }
        if (animalFriends.group.children[1]) {
          animalFriends.group.children[1].position.copy(anchors.miloPos);
          animalFriends.group.children[1].rotation.y = anchors.cappyYaw;
        }
        if (animalFriends.group.children[2]) {
          animalFriends.group.children[2].position.copy(anchors.cocoPos);
          animalFriends.group.children[2].rotation.y = anchors.cappyYaw;
        }
      } else {
        destX = placeDef.spotX;
        destZ = placeDef.spotZ;
        if (isIslandRegion) {
          if (cur.isSleeping && cur.place === 'home') {
            destX = home.bedWorld.x;
            destZ = home.bedWorld.z;
          } else if (cur.isSleeping) {
            destX = bedX + 0.05;
            destZ = bedZ + 0.05;
          } else if (isEating && cur.place === 'pond') {
            destX = bowlX - 0.15;
            destZ = bowlZ + 0.92;
          } else if (isFloating && placeDef.waterX !== undefined && placeDef.waterZ !== undefined) {
            destX = placeDef.waterX;
            destZ = placeDef.waterZ;
          }
        } else if (isFloating && placeDef.waterX !== undefined && placeDef.waterZ !== undefined) {
          destX = placeDef.waterX;
          destZ = placeDef.waterZ;
        }

        const insideHomeNow = isIslandRegion && isInsideHomeBounds(cappy.root.position.x, cappy.root.position.z);
        const wantsInsideHome = isIslandRegion && isInsideHomeBounds(destX, destZ);
        if (isIslandRegion && !doorActuallyOpen) {
          if (!insideHomeNow && wantsInsideHome) {
            destX = HOME_BOUNDS.doorX;
            destZ = HOME_BOUNDS.doorZ + 1.15;
          } else if (insideHomeNow && !wantsInsideHome) {
            destX = HOME_BOUNDS.doorX;
            destZ = HOME_BOUNDS.doorZ - 0.9;
          }
        }

        curGround = regionGroundAt(cappy.root.position.x, cappy.root.position.z);
        const groundFactor = getGroundSpeedFactor(curGround);
        const curSupport = regionSupportAt(cappy.root.position.x, cappy.root.position.z);

        let steerX = destX;
        let steerZ = destZ;
        const inCentralPond =
          isIslandRegion &&
          curSupport.inWater &&
          Math.hypot(cappy.root.position.x / 6.0, cappy.root.position.z / 5.2) < 1.25;
        const destOutsidePond =
          isIslandRegion && (Math.hypot(destX / 5.8, destZ / 5.0) > 1.22 || !isWaterAt(destX, destZ));
        if (isIslandRegion && doorActuallyOpen && insideHomeNow && !wantsInsideHome) {
          if (
            Math.abs(cappy.root.position.x - HOME_BOUNDS.doorX) > 0.52 ||
            cappy.root.position.z < HOME_BOUNDS.doorZ - 0.95
          ) {
            steerX = HOME_BOUNDS.doorX;
            steerZ = HOME_BOUNDS.doorZ - 0.7;
          } else {
            steerX = HOME_BOUNDS.doorX;
            steerZ = HOME_BOUNDS.doorZ + 1.15;
          }
        } else if (isIslandRegion && doorActuallyOpen && !insideHomeNow && wantsInsideHome) {
          if (
            Math.abs(cappy.root.position.x - HOME_BOUNDS.doorX) > 0.55 ||
            cappy.root.position.z > HOME_BOUNDS.doorZ + 1.25
          ) {
            steerX = HOME_BOUNDS.doorX;
            steerZ = HOME_BOUNDS.doorZ + 1.1;
          } else if (cappy.root.position.z > HOME_BOUNDS.doorZ - 0.65) {
            steerX = HOME_BOUNDS.doorX;
            steerZ = HOME_BOUNDS.doorZ - 0.8;
          }
        } else if (inCentralPond && destOutsidePond) {
          let bestRamp = POND_EXIT_RAMPS[0];
          let bestScore = Infinity;
          for (const r of POND_EXIT_RAMPS) {
            const score =
              Math.hypot(r.bankX - cappy.root.position.x, r.bankZ - cappy.root.position.z) +
              Math.hypot(destX - r.bankX, destZ - r.bankZ);
            if (score < bestScore) {
              bestScore = score;
              bestRamp = r;
            }
          }
          steerX = bestRamp.bankX;
          steerZ = bestRamp.bankZ;
        }

        const toX = steerX - cappy.root.position.x;
        const toZ = steerZ - cappy.root.position.z;
        const distToSteer = Math.hypot(toX, toZ);
        distToDest = Math.hypot(destX - cappy.root.position.x, destZ - cappy.root.position.z);

        if (distToDest > 0.36 && !cur.isSleeping) {
          const directYaw = Math.atan2(toX, toZ);
          let dirX = Math.sin(directYaw + steerBiasAngle);
          let dirZ = Math.cos(directYaw + steerBiasAngle);

          const lookCheck = (lx: number, lz: number) => {
            const tx = cappy.root.position.x + lx * 1.1;
            const tz = cappy.root.position.z + lz * 1.1;
            if (hasObstacleAhead(cappy.root.position.x, cappy.root.position.z, lx, lz, CAPPY_RADIUS, 1.1, activeColliders)) {
              return false;
            }
            return isIslandRegion
              ? canStepSurface(curSupport.surfaceY, tx, tz, worldExpansions).ok
              : Math.hypot(tx, tz) <= 25.5;
          };

          if (!lookCheck(dirX, dirZ)) {
            const angles = [
              turnBiasSign * (Math.PI / 4),
              -turnBiasSign * (Math.PI / 4),
              turnBiasSign * (Math.PI / 2),
              -turnBiasSign * (Math.PI / 2),
              turnBiasSign * 2.35,
              -turnBiasSign * 2.35,
            ];
            let found = false;
            for (const offset of angles) {
              const ang = directYaw + offset;
              const fx = Math.sin(ang);
              const fz = Math.cos(ang);
              if (lookCheck(fx, fz)) {
                dirX = fx;
                dirZ = fz;
                steerBiasAngle = offset * 0.65;
                found = true;
                break;
              }
            }
            if (!found) {
              isBlocked = true;
              steerBiasAngle = turnBiasSign * (Math.PI / 2);
            }
          } else {
            steerBiasAngle = THREE.MathUtils.damp(steerBiasAngle, 0, 2.8, dt);
          }

          if (!isBlocked) {
            const moveSpeed = Math.min(2.55, 1.3 + Math.max(distToDest, distToSteer) * 0.22) * groundFactor;
            const stepX = cappy.root.position.x + dirX * moveSpeed * dt;
            const stepZ = cappy.root.position.z + dirZ * moveSpeed * dt;
            const resolved = resolveCircleCollisions(stepX, stepZ, CAPPY_RADIUS, activeColliders, isIslandRegion, activeExpansions);
            const surfaceOk = isIslandRegion
              ? canStepSurface(curSupport.surfaceY, resolved.x, resolved.z, worldExpansions).ok
              : Math.hypot(resolved.x, resolved.z) <= 25.5;

            if (surfaceOk) {
              const moved = Math.hypot(resolved.x - cappy.root.position.x, resolved.z - cappy.root.position.z);
              cappy.root.position.x = resolved.x;
              cappy.root.position.z = resolved.z;
              instSpeed = moved / Math.max(0.001, dt);
              if (instSpeed < 0.25 && resolved.hit) {
                isBlocked = true;
              }
            } else {
              isBlocked = true;
              steerBiasAngle += turnBiasSign * (Math.PI / 4);
            }
          }

          if (inCentralPond && destOutsidePond && distToDest > 0.85) {
            pondStuckTimer += dt;
            if (pondStuckTimer >= 0.5) {
              const pondMoved = Math.hypot(cappy.root.position.x - pondAnchorX, cappy.root.position.z - pondAnchorZ);
              pondAnchorX = cappy.root.position.x;
              pondAnchorZ = cappy.root.position.z;
              pondStuckTimer = 0;
              if (pondMoved < 0.14) {
                pondStuckTicks += 1;
              } else {
                pondStuckTicks = 0;
              }
              if (pondStuckTicks > 5) {
                stuckInPond = true;
                pondStuckTicks = 0;
                let nearRamp = POND_EXIT_RAMPS[0];
                let nearDist = Infinity;
                for (const r of POND_EXIT_RAMPS) {
                  const d = Math.hypot(r.bankX - cappy.root.position.x, r.bankZ - cappy.root.position.z);
                  if (d < nearDist) {
                    nearDist = d;
                    nearRamp = r;
                  }
                }
                const rx = nearRamp.bankX - cappy.root.position.x;
                const rz = nearRamp.bankZ - cappy.root.position.z;
                const rLen = Math.max(0.01, Math.hypot(rx, rz));
                const jumpX = cappy.root.position.x + (rx / rLen) * 1.0;
                const jumpZ = cappy.root.position.z + (rz / rLen) * 1.0;
                const safeExit = resolveCircleCollisions(jumpX, jumpZ, CAPPY_RADIUS, activeColliders, true, worldExpansions);
                cappy.root.position.x = safeExit.x;
                cappy.root.position.z = safeExit.z;
                steerBiasAngle = 0;
                turnBiasSign = -turnBiasSign;
              }
            }
          } else {
            pondStuckTimer = 0;
            pondStuckTicks = 0;
            pondAnchorX = cappy.root.position.x;
            pondAnchorZ = cappy.root.position.z;
          }

          progressTimer += dt;
          if (progressTimer >= 3.0) {
            const netMoved = Math.hypot(cappy.root.position.x - progressAnchorX, cappy.root.position.z - progressAnchorZ);
            progressAnchorX = cappy.root.position.x;
            progressAnchorZ = cappy.root.position.z;
            progressTimer = 0;
            if (netMoved < 0.45 && distToDest > 0.85 && !stuckInPond) {
              stuckEvent = true;
              isBlocked = true;
              const backX = cappy.root.position.x - Math.sin(cappyYaw) * 0.95;
              const backZ = cappy.root.position.z - Math.cos(cappyYaw) * 0.95;
              const safeBack = resolveCircleCollisions(backX, backZ, CAPPY_RADIUS, activeColliders, isIslandRegion, activeExpansions);
              const safeOk = isIslandRegion
                ? canStepSurface(curSupport.surfaceY, safeBack.x, safeBack.z, worldExpansions).ok
                : Math.hypot(safeBack.x, safeBack.z) <= 25.5;
              if (safeOk) {
                cappy.root.position.x = safeBack.x;
                cappy.root.position.z = safeBack.z;
              }
              turnBiasSign = -turnBiasSign;
              steerBiasAngle = turnBiasSign * (Math.PI / 3);
            }
          }

          smoothSpeed = THREE.MathUtils.damp(smoothSpeed, isBlocked ? 0 : instSpeed, 8, dt);

          if (smoothSpeed > 0.2 && !isBlocked) {
            const targetYaw = Math.atan2(dirX, dirZ);
            cappyYaw += angleDiff(targetYaw, cappyYaw) * Math.min(1, dt * 6.5);
          }
        } else {
          smoothSpeed = THREE.MathUtils.damp(smoothSpeed, 0, 10, dt);
          progressTimer = 0;
          progressAnchorX = cappy.root.position.x;
          progressAnchorZ = cappy.root.position.z;
          pondStuckTimer = 0;
          pondStuckTicks = 0;
          pondAnchorX = cappy.root.position.x;
          pondAnchorZ = cappy.root.position.z;
          steerBiasAngle = 0;
          if (lastArrivedPlace !== cur.place) {
            lastArrivedPlace = cur.place;
            const label = placeDef.label || cur.place;
            arrivedNote =
              cur.place === 'gazebo' && lightsOn
                ? 'Arrived Gazebo, firepit is glowing warm.'
                : cur.place === 'home'
                ? doorActuallyOpen
                  ? 'Arrived inside Home overlooking the Pond.'
                  : 'Arrived outside Home front door.'
                : `Arrived ${label} on ${curGround.replace('_', ' ')}.`;
          }
          if (isIslandRegion && isEating && cur.place === 'pond') {
            const bowlYaw = Math.atan2(bowlX - cappy.root.position.x, bowlZ - cappy.root.position.z);
            cappyYaw += angleDiff(bowlYaw, cappyYaw) * Math.min(1, dt * 5);
          }
        }

        const sup = regionSupportAt(cappy.root.position.x, cappy.root.position.z);
        const targetGroundY =
          isIslandRegion && cur.isSleeping && cur.place === 'home' && insideHomeNow
            ? getWalkableSurfaceHeight(home.bedWorld.x, home.bedWorld.z, worldExpansions) + 0.36
            : isIslandRegion && cur.isSleeping
            ? getTerrainHeight(bedX, bedZ) + 0.14
            : sup.y;

        const curY = cappy.root.position.y;
        const diffY = targetGroundY - curY;
        if (diffY > 0.005) {
          velY = 0;
          cappy.root.position.y = THREE.MathUtils.damp(curY, targetGroundY, 10, dt);
        } else if (diffY < -0.025 && !sup.inWater) {
          velY = Math.max(-4.5, velY - 14.0 * dt);
          const dropY = curY + velY * dt;
          if (dropY <= targetGroundY) {
            cappy.root.position.y = targetGroundY;
            velY = 0;
          } else {
            cappy.root.position.y = dropY;
          }
        } else {
          velY = 0;
          cappy.root.position.y = THREE.MathUtils.damp(curY, targetGroundY, 12, dt);
        }
        cappy.root.rotation.y = cappyYaw;

        const slopePitch =
          isIslandRegion && !cur.isSleeping && !sup.inWater && smoothSpeed > 0.22 && !isBlocked
            ? sampleSlopePitch(cappy.root.position.x, cappy.root.position.z, cappyYaw, worldExpansions)
            : 0;

        cappy.updatePose({
          t,
          dt,
          speed: smoothSpeed,
          inWater: sup.inWater && !cur.isSleeping,
          isSleeping: cur.isSleeping,
          isEating,
          moodScore: cur.moodScore,
          slopePitch,
          isBlocked,
        });

        // Read exact live head & back perch anchor world positions right after pose update (0 lag!)
        cappy.root.updateMatrixWorld(true);
        cappy.headPerchAnchor.getWorldPosition(_headAnchor);
        cappy.backPerchAnchor.getWorldPosition(_backAnchor);

        const picoTargetPlace = picoData?.place ? resolveWorldPlace(picoData.place, customPlacesList) : null;
        const picoTx = picoData?.x ?? picoTargetPlace?.spotX ?? (isIslandRegion ? -10.8 : cappy.root.position.x + 1.2);
        const picoTz = picoData?.z ?? picoTargetPlace?.spotZ ?? (isIslandRegion ? 4.4 : cappy.root.position.z - 0.8);
        const picoRes = pico.update({
          t,
          dt,
          cappyX: cappy.root.position.x,
          cappyY: cappy.root.position.y,
          cappyZ: cappy.root.position.z,
          cappyYaw,
          targetX: picoTx,
          targetZ: picoTz,
          isNight,
          isSleeping: cur.isSleeping,
          homeDoorOpen: doorActuallyOpen,
          behavior: picoData?.behavior || (cur.isSleeping ? 'rest' : 'follow'),
          perchTarget: (picoData?.perchTarget as 'head' | 'back' | null | undefined) ?? null,
          headAnchorPos: _headAnchor,
          backAnchorPos: _backAnchor,
          region: curRegion,
        });
        picoPosX = picoRes.x;
        picoPosZ = picoRes.z;
        picoDoing = picoData?.doing || picoRes.doing;

        // Update Shelly (turtle), Milo (otter), and Coco (bunny)
        animalFriends.update({
          t,
          dt,
          friends: friendsList,
          cappyX: cappy.root.position.x,
          cappyY: cappy.root.position.y,
          cappyZ: cappy.root.position.z,
          isSleeping: cur.isSleeping,
          homeDoorOpen: doorActuallyOpen,
          region: curRegion,
        });
      }

      // Emit throttled minimap + spatial telemetry (~4 Hz or immediate on stuck/arrived)
      const nowPerf = performance.now();
      if (onTelemetryRef.current && (stuckEvent || stuckInPond || arrivedNote || nowPerf - lastTelemetrySentMs >= 260)) {
        lastTelemetrySentMs = nowPerf;
        let passingLabel = '';
        let bestMidDist = 7.5;
        if (isIslandRegion && distToDest > 5) {
          const midX = (cappy.root.position.x + destX) * 0.5;
          const midZ = (cappy.root.position.z + destZ) * 0.5;
          for (const pl of WORLD_PLACE_LIST) {
            if (pl.id === cur.place || pl.id === placeDef.id) continue;
            const dMid = Math.hypot(pl.x - midX, pl.z - midZ);
            if (dMid < bestMidDist) {
              bestMidDist = dMid;
              passingLabel = pl.label;
            }
          }
        }
        onTelemetryRef.current({
          x: Math.round(cappy.root.position.x * 10) / 10,
          z: Math.round(cappy.root.position.z * 10) / 10,
          yaw: cappyYaw,
          heading: yawToHeading(cappyYaw),
          speed: Math.round(smoothSpeed * 100) / 100,
          groundType: curGround,
          homeDoor: lastDoorState,
          targetPlace: placeDef.id,
          targetX: destX,
          targetZ: destZ,
          distanceToTarget: Math.round(distToDest * 10) / 10,
          passingLabel,
          picoX: Math.round(picoPosX * 10) / 10,
          picoZ: Math.round(picoPosZ * 10) / 10,
          picoPlace: picoData?.place || 'mango_tree',
          picoDoing,
          viewer: {
            active: cur.exploreMode,
            x: Math.round(fpPos.x * 10) / 10,
            z: Math.round(fpPos.z * 10) / 10,
            distance: cur.exploreMode
              ? Math.round(Math.hypot(fpPos.x - cappy.root.position.x, fpPos.z - cappy.root.position.z) * 10) / 10
              : 0,
          },
          ...(stuckEvent ? { stuckEvent: true } : {}),
          ...(stuckInPond ? { stuckInPond: true } : {}),
          ...(arrivedNote ? { arrivedNote } : {}),
        });
      }

      // 3. Camera Mode: First-Person Explore vs Follow/Orbit
      const exploreColliders = renderRegion === 'island' ? colliders : travelRes.colliders;
      const exploreShore = renderRegion === 'island';
      const exploreExp = renderRegion === 'island' ? worldExpansions : 0;

      const hasFreshJump =
        cur.exploreMode &&
        cur.exploreJump &&
        cur.exploreJump.seq !== lastHandledJumpSeq;

      if (hasFreshJump && cur.exploreJump) {
        lastHandledJumpSeq = cur.exploreJump.seq;
        const tx = cur.exploreJump.x;
        const tz = cur.exploreJump.z;
        const baseAng = Math.atan2(-tx, -tz);
        const candidates = [0, 0.55, -0.55, 1.15, -1.15, 1.85, -1.85, Math.PI];
        let bestCamX = tx;
        let bestCamZ = tz + 2.5;
        let bestScore = -1;
        for (const offset of candidates) {
          const ang = baseAng + offset;
          const cx = tx + Math.cos(ang) * 2.6;
          const cz = tz + Math.sin(ang) * 2.6;
          const safe = resolveCircleCollisions(cx, cz, PLAYER_RADIUS, exploreColliders, exploreShore, exploreExp);
          const dBuild = Math.hypot(safe.x - tx, safe.z - tz);
          if (dBuild > bestScore) {
            bestScore = dBuild;
            bestCamX = safe.x;
            bestCamZ = safe.z;
            if (!safe.hit && dBuild >= 2.2) break;
          }
        }
        fpPos.set(bestCamX, regionEyeSupportAt(bestCamX, bestCamZ, renderRegion) + 1.52, bestCamZ);
        fpYaw = Math.atan2(-(tx - bestCamX), -(tz - bestCamZ));
        fpPitch = -0.24;
      } else if (cur.exploreMode && !wasExplore) {
        const spawnX = cappy.root.position.x - Math.sin(cappyYaw) * 5.2;
        const spawnZ = cappy.root.position.z + Math.cos(cappyYaw) * 5.2;
        const safe = resolveCircleCollisions(spawnX, spawnZ, PLAYER_RADIUS, exploreColliders, exploreShore, exploreExp);
        fpPos.set(safe.x, regionEyeSupportAt(safe.x, safe.z, renderRegion) + 1.52, safe.z);
        const dxSpawn = cappy.root.position.x - safe.x;
        const dzSpawn = cappy.root.position.z - safe.z;
        fpYaw = Math.atan2(-dxSpawn, -dzSpawn);
        fpPitch = -0.1;
      }
      wasExplore = cur.exploreMode;

      if (transitActive && travelRes.onboardAnchors) {
        const anchors = travelRes.onboardAnchors;
        const fx = anchors.vehiclePos.x;
        const fy = anchors.vehiclePos.y + 0.85;
        const fz = anchors.vehiclePos.z;
        smoothCamLookY = THREE.MathUtils.damp(smoothCamLookY, fy, 6.5, dt);
        const dist = cur.travel?.mode === 'plane' ? 9.6 : 8.6;
        _camDesired.set(
          fx + Math.sin(orbitYaw) * Math.cos(orbitPitch) * dist,
          Math.max(anchors.vehiclePos.y + 1.5, smoothCamLookY + Math.sin(orbitPitch) * dist),
          fz + Math.cos(orbitYaw) * Math.cos(orbitPitch) * dist
        );
        _lookTarget.set(fx, smoothCamLookY, fz);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, 4.8, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, 4.8, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, 4.8, dt);
        camera.lookAt(_lookTarget);
      } else if (cur.exploreMode) {
        let moveX = joystickRef.current.x;
        let moveY = joystickRef.current.y;
        if (keys.has('KeyW') || keys.has('ArrowUp')) moveY += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) moveY -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;

        const mag = Math.hypot(moveX, moveY);
        if (mag > 1) {
          moveX /= mag;
          moveY /= mag;
        }

        _forward.set(-Math.sin(fpYaw), 0, -Math.cos(fpYaw));
        _right.set(Math.cos(fpYaw), 0, -Math.sin(fpYaw));
        const walkSpeed = 5.4;
        const nextX = fpPos.x + (_forward.x * moveY + _right.x * moveX) * walkSpeed * dt;
        const nextZ = fpPos.z + (_forward.z * moveY + _right.z * moveX) * walkSpeed * dt;
        const resolvedP = resolveCircleCollisions(nextX, nextZ, PLAYER_RADIUS, exploreColliders, exploreShore, exploreExp);
        fpPos.x = resolvedP.x;
        fpPos.z = resolvedP.z;

        const bob = mag > 0.12 ? Math.sin(t * 9.5) * 0.045 : 0;
        const targetEyeY = regionEyeSupportAt(fpPos.x, fpPos.z, renderRegion) + 1.52 + bob;
        fpPos.y = THREE.MathUtils.damp(fpPos.y, targetEyeY, 12, dt);

        camera.position.copy(fpPos);
        _euler.set(fpPitch, fpYaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(_euler);
      } else {
        const focusDef = focusDefPreview;
        const fx = focusDef ? focusDef.x : cappy.root.position.x;
        const fz = focusDef ? focusDef.z : cappy.root.position.z;
        const targetLookY = focusDef
          ? regionEyeSupportAt(focusDef.x, focusDef.z, renderRegion) + 0.9
          : cappy.root.position.y + 0.72;
        smoothCamLookY = THREE.MathUtils.damp(smoothCamLookY, targetLookY, 5.5, dt);
        const dist = focusDef ? focusDef.camDist : 7.2;

        _camDesired.set(
          fx + Math.sin(orbitYaw) * Math.cos(orbitPitch) * dist,
          Math.max(regionEyeSupportAt(fx, fz, renderRegion) + 1.2, smoothCamLookY + Math.sin(orbitPitch) * dist),
          fz + Math.cos(orbitYaw) * Math.cos(orbitPitch) * dist
        );
        _lookTarget.set(fx, smoothCamLookY, fz);

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, 4.2, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, 4.2, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, 4.2, dt);
        camera.lookAt(_lookTarget);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      rainGeo.dispose();
      rainMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      textures.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [joystickRef]);

  return <div ref={mountRef} className="fixed inset-0 w-full h-full touch-none" />;
}
