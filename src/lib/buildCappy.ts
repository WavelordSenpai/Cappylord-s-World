// ============================================================================
// CAPPYLORD — src/lib/buildCappy.ts
// Photo-accurate, seamless sculpted low-poly-polished 3D capybara matching the
// 5 real capybara reference photos:
//   - Seamless barrel/potato body (no dark butt, no visible neck, no tail!)
//   - Unified head + blunt square-ish snout (grey-brown tip, dark nose high,
//     low subtle mouth crease)
//   - Small dark almond eyes set HIGH on top of the head
//   - Tiny round ears perched on TOP-back of head with dark tips
//   - Medium brown top (#8a6a4a) smoothly blended to golden tan cheeks/chest/
//     belly/inner legs (#c9a87a), rough spiky fur texture
//   - Authentic poses: standing/waddle walk, sphinx/loaf sleep, eating nod,
//     and unbothered swim (only top of back, head, eyes, nose & ears above water)
// ============================================================================

import * as THREE from 'three';

export interface CappyRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftEar: THREE.Group;
  rightEar: THREE.Group;
  leftEyelid: THREE.Mesh;
  rightEyelid: THREE.Mesh;
  legs: THREE.Group[]; // [frontL, frontR, backL, backR]
  headPerchAnchor: THREE.Object3D;
  backPerchAnchor: THREE.Object3D;
  waterRing: THREE.Mesh;
  waterRingMat: THREE.MeshBasicMaterial;
  shadowDisc: THREE.Mesh;
  updatePose: (opts: {
    t: number;
    dt: number;
    speed: number;
    inWater: boolean;
    isSleeping: boolean;
    isEating: boolean;
    moodScore: number;
    slopePitch?: number;
    isBlocked?: boolean;
  }) => void;
}

const COL_TOP = new THREE.Color(0x8a6a4a);     // medium brown back / crown
const COL_SIDE = new THREE.Color(0xa6835b);    // warm transitional flank
const COL_BELLY = new THREE.Color(0xc9a87a);   // golden tan cheeks / chest / belly / inner legs
const COL_SNOUT = new THREE.Color(0x766454);   // muted grey-brown snout tip
const COL_MUZZLE_TIP = new THREE.Color(0x5d4f43);

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Builds a single closed parametric lofted BufferGeometry along +Z with smooth
 * super-ellipse cross-sections and seamless per-vertex fur shading.
 */
function buildLoftedMesh(
  slices: number,
  radialSegs: number,
  profile: (u: number) => {
    z: number;
    cy: number;
    rx: number;
    ryTop: number;
    ryBot: number;
    squareness: number; // 2 = round ellipse, 3.2+ = blunt square-ish rounded box
  },
  colorFn: (u: number, nx: number, ny: number, z: number, out: THREE.Color) => void
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tmpColor = new THREE.Color();

  for (let i = 0; i <= slices; i++) {
    const u = i / slices;
    const p = profile(u);
    const exp = 2 / p.squareness;

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      // Super-ellipse shaping gives crisp rounded-square snout & fat potato flanks
      const sx = Math.sign(ct) * Math.pow(Math.abs(ct), exp);
      const sy = Math.sign(st) * Math.pow(Math.abs(st), exp);

      const x = sx * p.rx;
      const y = p.cy + (sy >= 0 ? sy * p.ryTop : sy * p.ryBot);
      const z = p.z;

      positions.push(x, y, z);
      uvs.push(v * 2.2, u * 1.6);

      colorFn(u, sx, sy, z, tmpColor);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  const row = radialSegs + 1;
  for (let i = 0; i < slices; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * row + j;
      const b = a + row;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildCappy(furTexture: THREE.Texture): CappyRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const furMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: furTexture,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
  });

  const earOuterMat = new THREE.MeshStandardMaterial({
    color: 0x5c4738,
    roughness: 0.92,
  });
  const earTipMat = new THREE.MeshStandardMaterial({
    color: 0x3b2f28,
    roughness: 0.9,
  });
  const pawMat = new THREE.MeshStandardMaterial({
    color: 0x625245,
    roughness: 0.9,
  });
  const clawMat = new THREE.MeshStandardMaterial({
    color: 0x3b312a,
    roughness: 0.72,
  });
  const nosePadMat = new THREE.MeshPhysicalMaterial({
    color: 0x261f1c,
    roughness: 0.34,
    metalness: 0.04,
    clearcoat: 0.38,
    clearcoatRoughness: 0.28,
  });
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x110d0b,
    roughness: 0.14,
    metalness: 0.02,
    clearcoat: 0.8,
    clearcoatRoughness: 0.1,
  });
  const eyelidMat = new THREE.MeshStandardMaterial({
    color: 0x8a6a4a,
    roughness: 0.94,
  });
  const legOuterMat = new THREE.MeshStandardMaterial({
    color: 0x9c7952,
    map: furTexture,
    roughness: 0.94,
  });
  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0x2c221d,
    roughness: 0.85,
  });
  const toothMat = new THREE.MeshStandardMaterial({
    color: 0xf4efe3,
    roughness: 0.32,
    metalness: 0.02,
  });

  // Soft contact grounding shadow disc beneath Cappy
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sctx = shadowCanvas.getContext('2d')!;
  const grad = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(20, 30, 16, 0.42)');
  grad.addColorStop(1, 'rgba(20, 30, 16, 0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 64, 64);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 2.35),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  // =========================================================================
  // 1. SEAMLESS POTATO / BARREL BODY (no dark butt, no visible neck, no tail!)
  //    Matches Photo 2 (arched fat back, plump rounded rear) & Photo 3 (loaf)
  // =========================================================================
  const bodyGeo = buildLoftedMesh(
    24,
    22,
    (u) => {
      const z = -0.94 + u * 1.62; // back (-0.94) -> chest/neck collar (+0.68)
      // Smooth rounded potato silhouette sealed cleanly at u=0 and u=1 (no end gaps!)
      const cap = u <= 0.001 || u >= 0.999 ? 0 : Math.sin(Math.pow(u, 0.88) * Math.PI);
      const rearFullness = 1 + 0.14 * Math.exp(-Math.pow((u - 0.32) / 0.24, 2));
      const rx = cap === 0 ? 0 : 0.50 * Math.pow(Math.max(0.0001, cap), 0.56) * rearFullness;
      // Higher arch at mid-rear (classic capybara hump in Photo 2!)
      const archLift = Math.sin(u * Math.PI) * 0.11 + (1 - u) * 0.05;
      const ryTop = cap === 0 ? 0 : 0.45 * Math.pow(Math.max(0.0001, cap), 0.52) + archLift * cap;
      const ryBot = cap === 0 ? 0 : 0.35 * Math.pow(Math.max(0.0001, cap), 0.52);
      const cy = 0.62 + (u > 0.55 ? (u - 0.55) * 0.18 : 0) - Math.pow(Math.max(0, 0.18 - u), 1.5) * 0.45;
      return { z, cy, rx, ryTop, ryBot, squareness: 2.35 };
    },
    (_u, _nx, sy, _z, out) => {
      // Smooth vertical gradient: golden tan belly/chest (#c9a87a) -> medium brown back (#8a6a4a)
      const topMix = smoothstep(-0.68, 0.52, sy);
      out.copy(COL_BELLY).lerp(COL_SIDE, smoothstep(-0.55, 0.05, sy));
      out.lerp(COL_TOP, smoothstep(0.02, 0.72, topMix));
    }
  );
  const bodyMesh = new THREE.Mesh(bodyGeo, furMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyPivot.add(bodyMesh);

  // =========================================================================
  // 2. HEAD PIVOT — SINGLE UNIFIED HEAD + BLUNT SQUARE-ISH SNOUT
  //    Blends seamlessly straight out of the thick body (NO thin neck!)
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.69, 0.46);
  bodyPivot.add(headPivot);

  const headGeo = buildLoftedMesh(
    26,
    24,
    (u) => {
      const z = -0.22 + u * 1.10; // overlaps smoothly into torso (-0.22) -> closed blunt snout tip (+0.88)
      // Closed watertight cap at BOTH ends (env -> 0 at u=0 and u=1) so there is NEVER a nose hole!
      const backCap = u <= 0.001 ? 0 : smoothstep(0.0, 0.18, u);
      const frontCap = u >= 0.999 ? 0 : 1 - Math.pow(smoothstep(0.86, 1.0, u), 2.4);
      const env = backCap * frontCap;

      // Broad wide head back tapering gently to a boxy-blunt solid muzzle
      const widthBase = THREE.MathUtils.lerp(0.41, 0.255, smoothstep(0.18, 0.86, u));
      const rx = env === 0 ? 0 : widthBase * Math.pow(env, 0.36);

      // Flat high top forehead running smoothly down the snout (classic capy profile!)
      const topH = THREE.MathUtils.lerp(0.35, 0.235, smoothstep(0.28, 0.88, u));
      const botH = THREE.MathUtils.lerp(0.31, 0.205, smoothstep(0.28, 0.88, u));
      const ryTop = env === 0 ? 0 : topH * Math.pow(env, 0.34);
      const ryBot = env === 0 ? 0 : botH * Math.pow(env, 0.34);

      const cy = THREE.MathUtils.lerp(0.06, 0.025, smoothstep(0.35, 0.9, u));
      // Squareness ramps higher at snout for iconic blunt square-ish muzzle!
      const squareness = THREE.MathUtils.lerp(2.25, 3.55, smoothstep(0.42, 0.86, u));
      return { z, cy, rx, ryTop, ryBot, squareness };
    },
    (u, _nx, sy, _z, out) => {
      // Base brown-top -> golden-tan cheeks/chin
      out.copy(COL_BELLY).lerp(COL_SIDE, smoothstep(-0.52, 0.05, sy));
      out.lerp(COL_TOP, smoothstep(0.12, 0.78, sy));
      // Smoothly transition front muzzle into muted warm grey-brown (matches reference photos!)
      const snoutBlend = smoothstep(0.56, 0.86, u);
      out.lerp(COL_SNOUT, snoutBlend * 0.78);
      const tipBlend = smoothstep(0.86, 0.98, u);
      out.lerp(COL_MUZZLE_TIP, tipBlend * 0.42);
    }
  );
  const headMesh = new THREE.Mesh(headGeo, furMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Solid rounded slightly-shiny dark brown-black nose pad sitting HIGH ON TOP of the snout (no gap/hole!)
  const nosePad = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), nosePadMat);
  nosePad.scale.set(1.48, 0.72, 0.68);
  nosePad.position.set(0, 0.148, 0.858);
  nosePad.castShadow = true;
  headPivot.add(nosePad);

  // Solid tilted dark nostrils set neatly on front corners of the nose pad
  const nostrilGeo = new THREE.SphereGeometry(0.024, 10, 8);
  const nostrilL = new THREE.Mesh(nostrilGeo, eyeMat);
  nostrilL.scale.set(0.82, 1.12, 0.52);
  nostrilL.rotation.z = -0.32;
  nostrilL.position.set(-0.072, 0.138, 0.905);
  const nostrilR = nostrilL.clone();
  nostrilR.rotation.z = 0.32;
  nostrilR.position.x = 0.072;
  headPivot.add(nostrilL, nostrilR);

  // Clean fur bridge sits visibly between nose bottom (y~0.08) and mouth line (y~-0.045)
  // Faint subtle warm-brown crease (NOT a black slot cutting into the nose)
  const philtrumMat = new THREE.MeshStandardMaterial({ color: 0x5c4b3f, roughness: 0.9 });
  const philtrum = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.095, 4, 6), philtrumMat);
  philtrum.position.set(0, 0.025, 0.875);
  headPivot.add(philtrum);

  // Mouth line + slight dark mouth recess plate BELOW the fur bridge
  const mouthLine = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.15, 4, 8), mouthMat);
  mouthLine.rotation.z = Math.PI / 2;
  mouthLine.position.set(0, -0.048, 0.865);
  headPivot.add(mouthLine);

  // Two cute small white front incisors tucked neatly BELOW the mouth line (never inside nose!)
  const toothGeo = new THREE.BoxGeometry(0.028, 0.036, 0.024);
  const toothL = new THREE.Mesh(toothGeo, toothMat);
  toothL.position.set(-0.018, -0.074, 0.862);
  const toothR = new THREE.Mesh(toothGeo, toothMat);
  toothR.position.set(0.018, -0.074, 0.862);
  headPivot.add(toothL, toothR);

  // =========================================================================
  // 3. SMALL DARK ALMOND EYES — HIGH ON TOP OF HEAD (like Photos 1, 2, 4, 5)
  // =========================================================================
  const eyeGeo = new THREE.SphereGeometry(0.046, 12, 10);
  const lidGeo = new THREE.SphereGeometry(0.052, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);

  const makeEye = (side: -1 | 1) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    // High near crown edge, tucked slightly back from snout
    eye.scale.set(0.65, 0.68, 1.38);
    eye.rotation.y = side * 0.18;
    eye.rotation.z = side * -0.14;
    eye.position.set(side * 0.235, 0.265, 0.34);
    headPivot.add(eye);

    // Subtle soft brow fold over each eye for that calm sleepy capy gaze
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.09, 4, 8), earOuterMat);
    brow.rotation.x = Math.PI / 2;
    brow.rotation.z = side * 0.16;
    brow.position.set(side * 0.235, 0.295, 0.34);
    headPivot.add(brow);

    const lid = new THREE.Mesh(lidGeo, eyelidMat);
    lid.scale.set(0.75, 0.05, 1.42);
    lid.position.copy(eye.position);
    lid.rotation.y = side * 0.18;
    headPivot.add(lid);
    return lid;
  };
  const leftEyelid = makeEye(-1);
  const rightEyelid = makeEye(1);

  // =========================================================================
  // 4. TINY ROUND EARS ON TOP-BACK OF HEAD WITH DARK TIPS (Photos 1, 2, 3, 5)
  // =========================================================================
  const makeEar = (side: -1 | 1) => {
    const g = new THREE.Group();
    g.position.set(side * 0.175, 0.355, 0.06);

    const earCup = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), earOuterMat);
    earCup.scale.set(0.58, 1.08, 0.92);
    earCup.position.set(0, 0.048, 0);
    earCup.castShadow = true;
    g.add(earCup);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), earTipMat);
    tip.scale.set(0.58, 0.85, 0.86);
    tip.position.set(side * 0.008, 0.088, -0.005);
    g.add(tip);

    g.rotation.z = side * -0.18;
    g.rotation.x = -0.22;
    headPivot.add(g);
    return g;
  };
  const leftEar = makeEar(-1);
  const rightEar = makeEar(1);

  // =========================================================================
  // 5. FOUR SHORT STUBBY LEGS + WEBBED TOES (Photo 2 stand & Photo 3 loaf!)
  // =========================================================================
  const legSpecs: Array<[number, number, number]> = [
    [-0.25, 0.38, 0.38],   // front left
    [0.25, 0.38, 0.38],    // front right
    [-0.27, 0.39, -0.44],  // back left
    [0.27, 0.39, -0.44],   // back right
  ];
  const legs: THREE.Group[] = legSpecs.map(([lx, ly, lz], idx) => {
    const hip = new THREE.Group();
    hip.position.set(lx, ly, lz);

    const upper = new THREE.Mesh(
      new THREE.CapsuleGeometry(idx >= 2 ? 0.135 : 0.115, 0.2, 6, 12),
      legOuterMat
    );
    upper.position.set(0, -0.14, 0);
    upper.castShadow = true;
    hip.add(upper);

    // Flat sturdy capybara paw resting flush at ground level
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.112, 10, 8), pawMat);
    paw.scale.set(0.95, 0.52, 1.38);
    paw.position.set(0, -0.32, 0.055);
    paw.castShadow = true;
    hip.add(paw);

    // Subtle dark toe ridges
    for (const tx of [-0.048, 0, 0.048]) {
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6), clawMat);
      toe.scale.set(0.8, 0.65, 1.35);
      toe.position.set(tx, -0.35, 0.18);
      hip.add(toe);
    }

    bodyPivot.add(hip);
    return hip;
  });

  // Animated water ripple ring when floating/swimming
  const waterRingMat = new THREE.MeshBasicMaterial({
    color: 0xe8fbff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const waterRing = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.05, 32), waterRingMat);
  waterRing.rotation.x = -Math.PI / 2;
  waterRing.position.y = 0.58;
  root.add(waterRing);

  // Animation states
  let walkCycle = 0;
  let blinkTimer = 2.9;
  let blinkAmount = 0;
  let curHeadPitch = 0;
  let curHeadYaw = 0;
  let curBodyY = 0;
  let curBodyRoll = 0;
  let curBodyPitch = 0;

  const updatePose: CappyRig['updatePose'] = ({
    t,
    dt,
    speed,
    inWater,
    isSleeping,
    isEating,
    moodScore,
    slopePitch = 0,
    isBlocked = false,
  }) => {
    const walking = speed > 0.22 && !isSleeping && !isBlocked;

    // Slow calm capybara breathing
    const breathe = Math.sin(t * (isSleeping ? 1.25 : 2.1));
    bodyMesh.scale.set(1 + breathe * 0.014, 1 + breathe * 0.018, 1);

    // Calm blinking eyelids
    blinkTimer -= dt;
    if (blinkTimer <= 0) blinkTimer = 2.6 + Math.random() * 3.8;
    const targetLid = isSleeping
      ? 1.0
      : blinkTimer > 2.42 && blinkTimer < 2.58
      ? 1.0
      : moodScore >= 0.78
      ? 0.42
      : 0.16;
    blinkAmount = THREE.MathUtils.damp(blinkAmount, targetLid, 16, dt);
    leftEyelid.scale.y = Math.max(0.05, blinkAmount * 0.85);
    rightEyelid.scale.y = Math.max(0.05, blinkAmount * 0.85);

    // Tiny ear twitch
    const twitchL = !isSleeping && Math.sin(t * 2.1 + 0.4) > 0.94 ? -0.36 : 0;
    const twitchR = !isSleeping && Math.sin(t * 1.7 + 2.2) > 0.95 ? -0.36 : 0;
    leftEar.rotation.x = THREE.MathUtils.damp(leftEar.rotation.x, -0.22 + twitchL, 14, dt);
    rightEar.rotation.x = THREE.MathUtils.damp(rightEar.rotation.x, -0.22 + twitchR, 14, dt);

    // Legs: waddle walk / sphinx loaf (Photo 3!) / water paddle
    if (walking) {
      walkCycle += dt * (inWater ? 4.8 : 5.6) * Math.min(1.5, 0.7 + speed * 0.22);
      const amp = inWater ? 0.24 : 0.36;
      legs[0].rotation.x = Math.sin(walkCycle) * amp;
      legs[3].rotation.x = Math.sin(walkCycle) * amp;
      legs[1].rotation.x = Math.sin(walkCycle + Math.PI) * amp;
      legs[2].rotation.x = Math.sin(walkCycle + Math.PI) * amp;
    } else if (inWater) {
      const p = t * 1.4;
      legs[0].rotation.x = 0.2 + Math.sin(p) * 0.12;
      legs[1].rotation.x = 0.2 + Math.sin(p + Math.PI) * 0.12;
      legs[2].rotation.x = 0.18 + Math.sin(p + Math.PI) * 0.1;
      legs[3].rotation.x = 0.18 + Math.sin(p) * 0.1;
    } else if (isSleeping) {
      // Classic loaf / sphinx pose from Photo 3: front paws stretched softly forward,
      // back legs tucked neatly flat underneath!
      legs[0].rotation.x = THREE.MathUtils.damp(legs[0].rotation.x, -1.28, 6, dt);
      legs[1].rotation.x = THREE.MathUtils.damp(legs[1].rotation.x, -1.28, 6, dt);
      legs[2].rotation.x = THREE.MathUtils.damp(legs[2].rotation.x, 1.32, 6, dt);
      legs[3].rotation.x = THREE.MathUtils.damp(legs[3].rotation.x, 1.32, 6, dt);
    } else {
      legs.forEach((leg) => {
        leg.rotation.x = THREE.MathUtils.damp(leg.rotation.x, 0, 8, dt);
      });
    }

    // Body posture & head motion
    let targetBodyY = 0;
    let targetRoll = 0;
    let targetHeadPitch = 0;
    let targetHeadYaw = 0;

    if (isSleeping) {
      targetBodyY = -0.27; // settled flat on grass / mat (Photo 3 loaf)
      targetHeadPitch = 0.12;
      targetHeadYaw = 0.16;
      targetRoll = 0.04;
    } else if (isEating && !walking) {
      targetBodyY = -0.05;
      targetHeadPitch = 0.44 + Math.sin(t * 7.2) * 0.055;
      targetHeadYaw = Math.sin(t * 1.6) * 0.1;
    } else if (inWater) {
      // Unbothered swim king (Photo 1 & 4): flat head + high eyes + ears cleanly above surface
      targetBodyY = -0.08 + Math.sin(t * 1.6) * 0.025;
      targetHeadPitch = -0.08 + Math.sin(t * 1.3) * 0.02;
      targetHeadYaw = Math.sin(t * 0.48) * 0.14;
    } else if (walking) {
      targetBodyY = Math.abs(Math.sin(walkCycle)) * 0.032;
      targetRoll = Math.sin(walkCycle) * 0.024;
      targetHeadPitch = 0.02;
      targetHeadYaw = 0;
    } else {
      targetHeadPitch = Math.sin(t * 0.85) * 0.035;
      targetHeadYaw = Math.sin(t * 0.45) * 0.22;
    }

    const targetPitch = isSleeping || inWater ? 0 : slopePitch;

    curBodyY = THREE.MathUtils.damp(curBodyY, targetBodyY, 6, dt);
    curBodyRoll = THREE.MathUtils.damp(curBodyRoll, targetRoll, 5, dt);
    curBodyPitch = THREE.MathUtils.damp(curBodyPitch, targetPitch, 7, dt);
    curHeadPitch = THREE.MathUtils.damp(curHeadPitch, targetHeadPitch, 6, dt);
    curHeadYaw = THREE.MathUtils.damp(curHeadYaw, targetHeadYaw, 4, dt);

    bodyPivot.position.y = curBodyY;
    bodyPivot.rotation.z = curBodyRoll;
    bodyPivot.rotation.x = curBodyPitch;
    headPivot.rotation.x = curHeadPitch;
    headPivot.rotation.y = curHeadYaw;

    // Gentle ring ripple when swimming
    if (inWater) {
      const rp = 1 + ((t * 0.35) % 0.62);
      waterRing.scale.set(rp, rp, 1);
      waterRingMat.opacity = Math.max(0.05, 0.52 - (rp - 1) * 0.78);
      shadowDisc.visible = false;
    } else {
      waterRingMat.opacity = 0;
      shadowDisc.visible = true;
    }
  };

  // Exact perch anchors for calm motionless resting (Pico on head or back)
  const headPerchAnchor = new THREE.Object3D();
  headPerchAnchor.position.set(0, 0.375, 0.16);
  headPivot.add(headPerchAnchor);

  const backPerchAnchor = new THREE.Object3D();
  backPerchAnchor.position.set(0, 1.14, -0.16);
  bodyPivot.add(backPerchAnchor);

  return {
    root,
    bodyPivot,
    headPivot,
    leftEar,
    rightEar,
    leftEyelid,
    rightEyelid,
    legs,
    headPerchAnchor,
    backPerchAnchor,
    waterRing,
    waterRingMat,
    shadowDisc,
    updatePose,
  };
}
