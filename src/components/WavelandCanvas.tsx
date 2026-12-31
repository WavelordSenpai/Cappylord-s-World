import { useEffect, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCappy } from '../lib/buildCappy';
import { createWorldTextures } from '../lib/proceduralTextures';
import {
  WATER_LEVEL,
  WORLD_PLACE_LIST,
  WORLD_PLACE_MAP,
  getCappySupportHeight,
  getSupportHeight,
  getTerrainHeight,
  hasObstacleAhead,
  isWaterAt,
  resolveCircleCollisions,
  toWorldPlaceId,
  type WorldCollider,
  type WorldPlaceId,
} from '../lib/worldData';

export interface ExploreJoystick {
  x: number; // -1..1 (right positive)
  y: number; // -1..1 (forward positive)
}

interface WavelandCanvasProps {
  place: string;
  action?: string | null;
  category?: string | null;
  isSleeping: boolean;
  moodScore: number;
  trinidadHour: number;
  focusOverride: WorldPlaceId | null;
  exploreMode: boolean;
  joystickRef: MutableRefObject<ExploreJoystick>;
}

// Module-level reusable math objects (zero GC in animation loop)
const _camDesired = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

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
  focusOverride,
  exploreMode,
  joystickRef,
}: WavelandCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({
    place: toWorldPlaceId(place),
    action: action || '',
    category: category || '',
    isSleeping,
    moodScore,
    trinidadHour,
    focusOverride,
    exploreMode,
  });

  useEffect(() => {
    stateRef.current = {
      place: toWorldPlaceId(place),
      action: action || '',
      category: category || '',
      isSleeping,
      moodScore,
      trinidadHour,
      focusOverride,
      exploreMode,
    };
  }, [place, action, category, isSleeping, moodScore, trinidadHour, focusOverride, exploreMode]);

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
      color: 0x3ab6cf,
      map: textures.water,
      roughness: 0.18,
      metalness: 0.18,
      transparent: true,
      opacity: 0.78,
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

    // ---- Reusable Materials ----
    const woodMat = new THREE.MeshStandardMaterial({ map: textures.wood, roughness: 0.88 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c3a23, roughness: 0.92 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x764c30, roughness: 0.95 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x868c8d, roughness: 0.9, flatShading: true });
    const leafBrightMat = new THREE.MeshStandardMaterial({ color: 0x5ca642, roughness: 0.86 });
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x3f7f35, roughness: 0.9 });
    const palmLeafMat = new THREE.MeshStandardMaterial({ color: 0x4e9b44, roughness: 0.8, side: THREE.DoubleSide });
    const roofMat = new THREE.MeshStandardMaterial({ map: textures.roofTile, roughness: 0.82 });
    const plasterMat = new THREE.MeshStandardMaterial({ color: 0xf4e8d2, roughness: 0.92 });
    const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xd96e4d, roughness: 0.35 });
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });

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

    // =========================================================================
    // 2. LIDO BEACH (East golden sand, palms, umbrella, driftwood)
    // =========================================================================
    const beachUmbrella = new THREE.Group();
    beachUmbrella.position.set(17.4, getTerrainHeight(17.4, 5.8), 5.8);
    const uPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 2.5, 8), woodMat);
    uPole.position.y = 1.25;
    uPole.castShadow = true;
    beachUmbrella.add(uPole);
    const uTop = new THREE.Mesh(
      new THREE.ConeGeometry(1.75, 0.58, 12),
      new THREE.MeshStandardMaterial({ color: 0xe36b55, roughness: 0.72 })
    );
    uTop.position.y = 2.48;
    uTop.castShadow = true;
    beachUmbrella.add(uTop);
    beachUmbrella.rotation.z = 0.08;
    scene.add(beachUmbrella);
    addCircle(17.4, 5.8, 0.25, 'umbrella');

    const driftwood = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.4, 8), woodMat);
    driftwood.rotation.z = Math.PI / 2;
    driftwood.rotation.y = 0.4;
    driftwood.position.set(18.6, getTerrainHeight(18.6, 1.0) + 0.14, 1.0);
    driftwood.castShadow = true;
    scene.add(driftwood);
    addCircle(18.6, 1.0, 0.75, 'driftwood');

    addPalmTree(16.2, 1.8, 0.6, 1.05);
    addPalmTree(18.4, 7.6, -0.8, 0.95);
    addPalmTree(16.8, -3.5, 0.2, 1.1);

    // =========================================================================
    // 3. MARKET (Two cozy open-air stalls with fruit baskets)
    // =========================================================================
    const buildMarketStall = (x: number, z: number, awningColor: number, yaw = 0) => {
      const g = new THREE.Group();
      g.position.set(x, getTerrainHeight(x, z), z);
      g.rotation.y = yaw;
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 1.25), woodMat);
      counter.position.y = 0.475;
      counter.castShadow = true;
      counter.receiveShadow = true;
      g.add(counter);
      [[-1.15, -0.5], [1.15, -0.5], [-1.15, 0.5], [1.15, 0.5]].forEach(([px, pz]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.1, 7), darkWoodMat);
        post.position.set(px, 1.05, pz);
        post.castShadow = true;
        g.add(post);
      });
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(3.0, 0.18, 1.85),
        new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.76 })
      );
      awning.position.set(0, 2.12, 0.05);
      awning.rotation.x = 0.18;
      awning.castShadow = true;
      g.add(awning);
      // Fruit piles
      const colors = [0xf2ad3a, 0xe8645c, 0x6ba844];
      for (let i = 0; i < 6; i++) {
        const fruit = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 10, 8),
          new THREE.MeshStandardMaterial({ color: colors[i % 3], roughness: 0.62 })
        );
        fruit.position.set(-0.85 + i * 0.34, 1.08, (i % 2 === 0 ? 0.15 : -0.15));
        g.add(fruit);
      }
      scene.add(g);
      addBox(x, z, 1.45, 0.85, 'market_stall');
    };
    buildMarketStall(0.4, 15.2, 0xc95e43, 0.08);
    buildMarketStall(3.9, 14.9, 0x5c9b78, -0.12);

    // =========================================================================
    // 4. FOOD COURT (Timber pergola, lanterns, picnic tables)
    // =========================================================================
    const fcX = -9.0;
    const fcZ = 12.8;
    const fc = new THREE.Group();
    fc.position.set(fcX, getTerrainHeight(fcX, fcZ), fcZ);
    const fcDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.16, 4.4), woodMat);
    fcDeck.position.y = 0.08;
    fcDeck.receiveShadow = true;
    fc.add(fcDeck);
    [[-2.5, -1.9], [2.5, -1.9], [-2.5, 1.9], [2.5, 1.9]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.8, 8), darkWoodMat);
      p.position.set(px, 1.45, pz);
      p.castShadow = true;
      fc.add(p);
      addCircle(fcX + px, fcZ + pz, 0.25, 'pergola_post');
    });
    for (let i = -2; i <= 2; i++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.14, 0.2), darkWoodMat);
      beam.position.set(0, 2.85, i * 0.92);
      beam.castShadow = true;
      fc.add(beam);
    }
    // Hanging warm paper lanterns
    [[-1.2, 0.5], [1.2, -0.5], [0, 0.1]].forEach(([lx, lz]) => {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), lanternMat);
      bulb.position.set(lx, 2.42, lz);
      fc.add(bulb);
    });
    // Picnic table
    const pTable = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 1.1), woodMat);
    pTable.position.set(0, 0.82, 0.4);
    pTable.castShadow = true;
    fc.add(pTable);
    addBox(fcX, fcZ + 0.4, 1.15, 0.72, 'picnic_table');
    scene.add(fc);

    // =========================================================================
    // 5. MANGO TREE (Grand wide-canopy Trinidad mango tree + fallen fruit + bench)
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
    // Hanging & fallen mangoes
    const mangoFruitMat = new THREE.MeshStandardMaterial({ color: 0xf4a82a, roughness: 0.48 });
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

    // Wooden rest bench under the shade
    const bX = -10.3;
    const bZ = 2.4;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.48, 0.6), darkWoodMat);
    bench.position.set(bX, getTerrainHeight(bX, bZ) + 0.24, bZ);
    bench.rotation.y = 0.5;
    bench.castShadow = true;
    scene.add(bench);
    addBox(bX, bZ, 0.85, 0.5, 'bench');

    // =========================================================================
    // 6. LIBRARY (Cozy cream cottage + terracotta roof + warm glowing windows)
    // =========================================================================
    const libX = -16.8;
    const libZ = -4.6;
    const lib = new THREE.Group();
    lib.position.set(libX, getTerrainHeight(libX, libZ), libZ);
    lib.rotation.y = 0.32;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.7, 3.4), plasterMat);
    walls.position.y = 1.35;
    walls.castShadow = true;
    walls.receiveShadow = true;
    lib.add(walls);
    const lRoof = new THREE.Mesh(new THREE.ConeGeometry(3.45, 1.75, 4), roofMat);
    lRoof.rotation.y = Math.PI / 4;
    lRoof.position.y = 3.55;
    lRoof.castShadow = true;
    lib.add(lRoof);
    const lDoor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.65, 0.14), darkWoodMat);
    lDoor.position.set(0, 0.82, 1.72);
    lib.add(lDoor);
    [-1.25, 1.25].forEach((wx) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.72, 0.12), lanternMat);
      win.position.set(wx, 1.48, 1.72);
      lib.add(win);
    });
    scene.add(lib);
    addBox(libX, libZ, 2.45, 2.15, 'library');

    // =========================================================================
    // 7. ARCADE (Playful retro tropical pavilion with glowing cabinets)
    // =========================================================================
    const arcX = 9.8;
    const arcZ = -13.0;
    const arc = new THREE.Group();
    arc.position.set(arcX, getTerrainHeight(arcX, arcZ), arcZ);
    arc.rotation.y = -0.35;
    const arcFloor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.18, 3.0), rockMat);
    arcFloor.position.y = 0.09;
    arcFloor.receiveShadow = true;
    arc.add(arcFloor);
    const arcRoof = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.28, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x3b6fa8, roughness: 0.55 })
    );
    arcRoof.position.y = 2.7;
    arcRoof.castShadow = true;
    arc.add(arcRoof);
    [[-1.9, -1.3], [1.9, -1.3], [-1.9, 1.3], [1.9, 1.3]].forEach(([px, pz]) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.6, 8), plasterMat);
      col.position.set(px, 1.35, pz);
      col.castShadow = true;
      arc.add(col);
    });
    // Two glowing retro cabinets
    [-0.95, 0.95].forEach((cx, idx) => {
      const cab = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 1.85, 0.72),
        new THREE.MeshStandardMaterial({ color: idx === 0 ? 0xe06055 : 0x52a898, roughness: 0.45 })
      );
      cab.position.set(cx, 1.0, -0.75);
      cab.castShadow = true;
      arc.add(cab);
      const scr = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.5, 0.06),
        new THREE.MeshBasicMaterial({ color: idx === 0 ? 0xffe49c : 0x8ef2ff })
      );
      scr.position.set(cx, 1.32, -0.37);
      arc.add(scr);
    });
    scene.add(arc);
    addBox(arcX, arcZ, 2.25, 1.65, 'arcade');

    // =========================================================================
    // 8. GYM (Open-air timber fitness deck, pull-up frame, mats)
    // =========================================================================
    const gymX = -9.6;
    const gymZ = -13.2;
    const gym = new THREE.Group();
    gym.position.set(gymX, getTerrainHeight(gymX, gymZ), gymZ);
    const gymDeck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 3.4), woodMat);
    gymDeck.position.y = 0.07;
    gymDeck.receiveShadow = true;
    gym.add(gymDeck);
    // Stretch mats
    const mat1 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 1.75), new THREE.MeshStandardMaterial({ color: 0x54a89d, roughness: 0.85 }));
    mat1.position.set(-1.15, 0.16, 0.35);
    const mat2 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 1.75), new THREE.MeshStandardMaterial({ color: 0xd98a5f, roughness: 0.85 }));
    mat2.position.set(0.05, 0.16, 0.35);
    gym.add(mat1, mat2);
    // Timber pull-up bar frame
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.2, 8), darkWoodMat);
    p1.position.set(1.25, 1.15, -0.9);
    const p2 = p1.clone();
    p2.position.x = 1.95;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.85, 8), rockMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(1.6, 2.08, -0.9);
    gym.add(p1, p2, bar);
    scene.add(gym);
    addCircle(gymX + 1.6, gymZ - 0.9, 0.55, 'pullup_bar');

    // =========================================================================
    // 9. MUSIC CORNER (Veranda deck, hand drum, steel pan, speaker)
    // =========================================================================
    const musX = 12.6;
    const musZ = 12.4;
    const mus = new THREE.Group();
    mus.position.set(musX, getTerrainHeight(musX, musZ), musZ);
    mus.rotation.y = -0.55;
    const musDeck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 3.0), woodMat);
    musDeck.position.y = 0.08;
    musDeck.receiveShadow = true;
    mus.add(musDeck);
    // Djembe hand drum
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.18, 0.72, 12),
      new THREE.MeshStandardMaterial({ color: 0xa65a34, roughness: 0.7 })
    );
    drum.position.set(-0.85, 0.52, 0.25);
    drum.castShadow = true;
    mus.add(drum);
    // Trinidad steel pan on stand
    const pan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.42, 0.22, 16),
      new THREE.MeshStandardMaterial({ color: 0xbcc7d4, metalness: 0.85, roughness: 0.25 })
    );
    pan.position.set(0.35, 0.92, -0.1);
    pan.castShadow = true;
    mus.add(pan);
    const panStand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.25, 0.82, 8), darkWoodMat);
    panStand.position.set(0.35, 0.44, -0.1);
    mus.add(panStand);
    // Vintage speaker box
    const spk = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.9, 0.5), darkWoodMat);
    spk.position.set(1.25, 0.58, -0.7);
    spk.castShadow = true;
    mus.add(spk);
    scene.add(mus);
    addBox(musX + 0.3, musZ - 0.1, 1.35, 0.95, 'music_corner');

    // =========================================================================
    // 10. GARDEN (Fenced herb & hibiscus flower beds + terracotta pots)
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
    // 11. BOAT DOCK (Timber pier stretching cleanly over Caribbean water)
    // =========================================================================
    const dockGroup = new THREE.Group();
    const dockLen = 10.0;
    const dockDeck = new THREE.Mesh(new THREE.BoxGeometry(dockLen, 0.2, 3.0), woodMat);
    dockDeck.position.set(19.5, 0.56, -7.8);
    dockDeck.castShadow = true;
    dockDeck.receiveShadow = true;
    dockGroup.add(dockDeck);
    for (let px = 15.2; px <= 24.0; px += 2.2) {
      for (const pz of [-9.15, -6.45]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.9, 8), darkWoodMat);
        piling.position.set(px, 0.15, pz);
        piling.castShadow = true;
        dockGroup.add(piling);
        addCircle(px, pz, 0.22, 'piling');
      }
    }
    const buoy = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xe35f4f, roughness: 0.5 })
    );
    buoy.position.set(25.8, WATER_LEVEL + 0.1, -6.2);
    dockGroup.add(buoy);
    scene.add(dockGroup);

    // =========================================================================
    // 12. LOOKOUT (Elevated ridge stone deck + railing fence + binoculars)
    // =========================================================================
    const lkX = 0.0;
    const lkZ = -18.8;
    const lkY = getTerrainHeight(lkX, lkZ);
    const lkDeck = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.36, 12), rockMat);
    lkDeck.position.set(lkX, lkY - 0.08, lkZ);
    lkDeck.receiveShadow = true;
    scene.add(lkDeck);
    addFence(-3.0, -21.2, 3.0, -21.2, 4);
    const binocPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.25, 8), darkWoodMat);
    binocPost.position.set(1.2, lkY + 0.65, -20.4);
    scene.add(binocPost);
    addCircle(1.2, -20.4, 0.25, 'binoculars');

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

    // ---- Build Sculpted Rounded CAPPYLORD Hero Model ----
    const cappy = buildCappy(textures.fur);
    const startH = getCappySupportHeight(0.2, 0.3);
    cappy.root.position.set(0.2, startH.y, 0.3);
    scene.add(cappy.root);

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

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const keys = new Set<string>();

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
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
    const onUp = () => {
      dragging = false;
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
    let curSkyMode = -1; // throttle color lerps subtly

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

      // 1. Dynamic time-of-day sky & warm coastal lighting
      const hour = cur.trinidadHour;
      const isNight = cur.isSleeping || hour < 5 || hour >= 19;
      const isGolden = !isNight && ((hour >= 5 && hour < 7) || (hour >= 17 && hour < 19));
      const modeIdx = isNight ? 2 : isGolden ? 1 : 0;
      if (modeIdx !== curSkyMode) {
        curSkyMode = modeIdx;
      }

      if (isNight) {
        skyUniforms.topColor.value.lerp(_color.setHex(0x0b1630), Math.min(1, dt * 1.5));
        skyUniforms.horizonColor.value.lerp(_color.setHex(0x213558), Math.min(1, dt * 1.5));
        fog.color.copy(skyUniforms.horizonColor.value);
        sunLight.color.setHex(0xa8c4f0);
        sunLight.intensity = 0.62;
        hemi.intensity = 0.45;
        starMat.opacity = 0.85;
        waterMat.color.setHex(0x1f5c80);
      } else if (isGolden) {
        skyUniforms.topColor.value.lerp(_color.setHex(0x4c689e), Math.min(1, dt * 1.5));
        skyUniforms.horizonColor.value.lerp(_color.setHex(0xf5b37c), Math.min(1, dt * 1.5));
        fog.color.copy(skyUniforms.horizonColor.value);
        sunLight.color.setHex(0xffc98c);
        sunLight.intensity = 1.45;
        hemi.intensity = 0.72;
        starMat.opacity = 0.25;
        waterMat.color.setHex(0x3a94a8);
      } else {
        skyUniforms.topColor.value.lerp(_color.setHex(0x4f9cd9), Math.min(1, dt * 1.5));
        skyUniforms.horizonColor.value.lerp(_color.setHex(0xcdebf6), Math.min(1, dt * 1.5));
        fog.color.copy(skyUniforms.horizonColor.value);
        sunLight.color.setHex(0xfff1d2);
        sunLight.intensity = 1.75;
        hemi.intensity = 0.92;
        starMat.opacity = 0.0;
        waterMat.color.setHex(0x3ab6cf);
      }

      // Gentle animated water ripples & drifting clouds
      const wArr = waterGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < wArr.length; i += 3) {
        const bx = wBase[i];
        const bz = wBase[i + 2];
        wArr[i + 1] =
          Math.sin(bx * 0.28 + t * 1.05) * 0.055 + Math.cos(bz * 0.24 + t * 0.85) * 0.045;
      }
      waterGeo.attributes.position.needsUpdate = true;
      textures.water.offset.x = (t * 0.02) % 1;
      textures.water.offset.y = (t * 0.015) % 1;

      for (let i = 0; i < clouds.length; i++) {
        clouds[i].position.x += dt * (0.28 + (i % 3) * 0.12);
        if (clouds[i].position.x > 46) clouds[i].position.x = -46;
      }

      // 2. Autonomous Cappy Movement with Capsule Collision & Obstacle Avoidance
      const actionLower = cur.action.toLowerCase();
      const isEating = cur.category === 'eat' || actionLower.includes('eat') || actionLower.includes('snack');
      const isFloating = cur.category === 'float' || actionLower.includes('float') || actionLower.includes('swim');
      const placeDef = WORLD_PLACE_MAP[cur.place] || WORLD_PLACE_MAP.pond;

      let destX = placeDef.spotX;
      let destZ = placeDef.spotZ;
      if (cur.isSleeping) {
        destX = bedX + 0.05;
        destZ = bedZ + 0.05;
      } else if (isEating && cur.place === 'pond') {
        destX = bowlX - 0.15;
        destZ = bowlZ + 0.92;
      } else if (isFloating && placeDef.waterX !== undefined && placeDef.waterZ !== undefined) {
        destX = placeDef.waterX;
        destZ = placeDef.waterZ;
      }

      const toX = destX - cappy.root.position.x;
      const toZ = destZ - cappy.root.position.z;
      const distToDest = Math.hypot(toX, toZ);
      let cappySpeed = 0;

      if (distToDest > 0.35 && !cur.isSleeping) {
        let dirX = toX / distToDest;
        let dirZ = toZ / distToDest;
        const baseAngle = Math.atan2(dirX, dirZ);

        // Obstacle feelers so Cappy gracefully walks AROUND trees, rocks, fences, buildings
        if (hasObstacleAhead(cappy.root.position.x, cappy.root.position.z, dirX, dirZ, CAPPY_RADIUS, 1.15, colliders)) {
          const feelers = [0.85, -0.85, 1.5, -1.5, 2.1, -2.1];
          for (const offset of feelers) {
            const ang = baseAngle + offset;
            const fx = Math.sin(ang);
            const fz = Math.cos(ang);
            if (!hasObstacleAhead(cappy.root.position.x, cappy.root.position.z, fx, fz, CAPPY_RADIUS, 1.1, colliders)) {
              dirX = fx;
              dirZ = fz;
              break;
            }
          }
        }

        const moveSpeed = Math.min(2.6, 1.35 + distToDest * 0.25);
        const stepX = cappy.root.position.x + dirX * moveSpeed * dt;
        const stepZ = cappy.root.position.z + dirZ * moveSpeed * dt;
        const resolved = resolveCircleCollisions(stepX, stepZ, CAPPY_RADIUS, colliders, true);
        const moved = Math.hypot(resolved.x - cappy.root.position.x, resolved.z - cappy.root.position.z);

        cappy.root.position.x = resolved.x;
        cappy.root.position.z = resolved.z;
        cappySpeed = moved / Math.max(0.001, dt);

        if (cappySpeed > 0.08) {
          const targetYaw = Math.atan2(dirX, dirZ);
          cappyYaw += angleDiff(targetYaw, cappyYaw) * Math.min(1, dt * 6.5);
        }
      } else if (isEating && cur.place === 'pond') {
        const bowlYaw = Math.atan2(bowlX - cappy.root.position.x, bowlZ - cappy.root.position.z);
        cappyYaw += angleDiff(bowlYaw, cappyYaw) * Math.min(1, dt * 5);
      }

      // Grounding clamp (never sinks through terrain, naturally floats in water!)
      const sup = getCappySupportHeight(cappy.root.position.x, cappy.root.position.z);
      const targetGroundY = cur.isSleeping ? getTerrainHeight(bedX, bedZ) + 0.14 : sup.y;
      cappy.root.position.y = THREE.MathUtils.damp(cappy.root.position.y, targetGroundY, 10, dt);
      cappy.root.rotation.y = cappyYaw;

      cappy.updatePose({
        t,
        dt,
        speed: cappySpeed,
        inWater: sup.inWater && !cur.isSleeping,
        isSleeping: cur.isSleeping,
        isEating,
        moodScore: cur.moodScore,
      });

      // 3. Camera Mode: First-Person Explore vs Follow/Orbit
      if (cur.exploreMode && !wasExplore) {
        // Place visitor safely on dry ground facing Cappy right ahead
        const spawnX = cappy.root.position.x - Math.sin(cappyYaw) * 5.2;
        const spawnZ = cappy.root.position.z + Math.cos(cappyYaw) * 5.2;
        const safe = resolveCircleCollisions(spawnX, spawnZ, PLAYER_RADIUS, colliders, true);
        fpPos.set(safe.x, getSupportHeight(safe.x, safe.z) + 1.52, safe.z);
        const dxSpawn = cappy.root.position.x - safe.x;
        const dzSpawn = cappy.root.position.z - safe.z;
        fpYaw = Math.atan2(-dxSpawn, -dzSpawn);
        fpPitch = -0.1;
      }
      wasExplore = cur.exploreMode;

      if (cur.exploreMode) {
        // WASD / Arrow Keys + Mobile Joystick movement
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
        const resolvedP = resolveCircleCollisions(nextX, nextZ, PLAYER_RADIUS, colliders, true);
        fpPos.x = resolvedP.x;
        fpPos.z = resolvedP.z;

        const bob = mag > 0.12 ? Math.sin(t * 9.5) * 0.045 : 0;
        const targetEyeY = getSupportHeight(fpPos.x, fpPos.z) + 1.52 + bob;
        fpPos.y = THREE.MathUtils.damp(fpPos.y, targetEyeY, 12, dt);

        camera.position.copy(fpPos);
        _euler.set(fpPitch, fpYaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(_euler);
      } else {
        const focusDef = cur.focusOverride ? WORLD_PLACE_MAP[cur.focusOverride] : null;
        const fx = focusDef ? focusDef.x : cappy.root.position.x;
        const fz = focusDef ? focusDef.z : cappy.root.position.z;
        const fy = focusDef ? getSupportHeight(focusDef.x, focusDef.z) + 0.9 : cappy.root.position.y + 0.72;
        const dist = focusDef ? focusDef.camDist : 7.2;

        _camDesired.set(
          fx + Math.sin(orbitYaw) * Math.cos(orbitPitch) * dist,
          Math.max(getSupportHeight(fx, fz) + 1.2, fy + Math.sin(orbitPitch) * dist),
          fz + Math.cos(orbitYaw) * Math.cos(orbitPitch) * dist
        );
        _lookTarget.set(fx, fy, fz);

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, 4.0, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, 4.0, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, 4.0, dt);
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
      textures.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [joystickRef]);

  return <div ref={mountRef} className="fixed inset-0 w-full h-full touch-none" />;
}
