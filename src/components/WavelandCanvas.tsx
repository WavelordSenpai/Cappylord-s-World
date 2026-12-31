import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { PlaceId } from '../lib/cappySim';

interface WavelandCanvasProps {
  place: PlaceId;
  isSleeping: boolean;
  moodScore: number;
  trinidadHour: number;
  focusOverride: PlaceId | null;
}

const PLACE_COORDS: Record<PlaceId, THREE.Vector3> = {
  pond: new THREE.Vector3(0, 0, 0),
  doubles_stand: new THREE.Vector3(-8.5, 0, -4.5),
  beach: new THREE.Vector3(9.2, 0, -2.5),
  codex_temple: new THREE.Vector3(0, 0, -10.5),
  library: new THREE.Vector3(-9.5, 0, 5.2),
  train_station: new THREE.Vector3(9.4, 0, 6.2),
  market: new THREE.Vector3(2.5, 0, 9.0),
};

// Reusable math objects outside animation loop (zero per-frame GC)
const _camDesired = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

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

export function WavelandCanvas({
  place,
  isSleeping,
  moodScore,
  trinidadHour,
  focusOverride,
}: WavelandCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ place, isSleeping, moodScore, trinidadHour, focusOverride });

  useEffect(() => {
    stateRef.current = { place, isSleeping, moodScore, trinidadHour, focusOverride };
  }, [place, isSleeping, moodScore, trinidadHour, focusOverride]);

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
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x071322);
    scene.fog = new THREE.FogExp2(0x071322, 0.022);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      140
    );
    camera.position.set(0, 6.2, 11.2);

    // Three-point warm/cool coastal lighting
    const hemi = new THREE.HemisphereLight(0x76aad8, 0x0f2030, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffcf9e, 1.3);
    keyLight.position.set(12, 16, 10);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -18;
      keyLight.shadow.camera.right = 18;
      keyLight.shadow.camera.top = 18;
      keyLight.shadow.camera.bottom = -18;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x4b8ec4, 0.65);
    rimLight.position.set(-12, 7, -10);
    scene.add(rimLight);

    // Animated dark blue Caribbean ocean surface
    const waveGeo = new THREE.PlaneGeometry(80, 80, 38, 38);
    waveGeo.rotateX(-Math.PI / 2);
    const basePos = new Float32Array(waveGeo.attributes.position.array);
    const waveMat = new THREE.MeshStandardMaterial({
      color: 0x0d2f52,
      roughness: 0.28,
      metalness: 0.35,
      flatShading: true,
    });
    const water = new THREE.Mesh(waveGeo, waveMat);
    water.receiveShadow = true;
    scene.add(water);

    // Distant Northern Range silhouettes
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x0b1f2f, roughness: 0.95, flatShading: true });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 1.45 - Math.PI * 1.22;
      const rad = 28 + (i % 3) * 3.5;
      const h = 5.5 + (i % 3) * 2.4;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(5.8 + (i % 2) * 1.8, h, 6), hillMat);
      hill.position.set(Math.cos(ang) * rad, h * 0.28, Math.sin(ang) * rad);
      scene.add(hill);
    }

    // Starfield
    const starCoords: number[] = [];
    for (let i = 0; i < 160; i++) {
      const sr = 44 + (i % 15);
      const sa = (i * 2.39996) % (Math.PI * 2);
      const sy = 5 + ((i * 7) % 24);
      starCoords.push(Math.cos(sa) * sr, sy, Math.sin(sa) * sr);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starCoords, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdbeafe, size: 0.22, transparent: true, opacity: 0.72 })));

    const makeIsland = (x: number, z: number, r: number, h: number, color: number) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const mound = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r * 1.2, h, 8),
        new THREE.MeshStandardMaterial({ color, roughness: 0.92, flatShading: true })
      );
      mound.position.y = h * 0.2;
      mound.receiveShadow = true;
      g.add(mound);
      scene.add(g);
      return g;
    };

    // 1. Pond (lilypads + river stones + reeds)
    const lilyMat = new THREE.MeshStandardMaterial({ color: 0x2f6d52, roughness: 0.72, flatShading: true });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3b4d61, roughness: 0.92, flatShading: true });
    [
      [-1.9, 0.9, 0.5],
      [2.0, -0.8, 0.62],
      [-1.0, -1.9, 0.44],
      [1.4, 1.7, 0.48],
    ].forEach(([lx, lz, lr]) => {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(lr, lr, 0.06, 8), lilyMat);
      pad.position.set(lx, 0.08, lz);
      scene.add(pad);
    });
    [
      [-2.9, -1.5],
      [2.9, 1.5],
      [-2.5, 2.2],
    ].forEach(([rx, rz]) => {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), stoneMat);
      rock.position.set(rx, 0.14, rz);
      rock.scale.set(1.25, 0.62, 1);
      scene.add(rock);
    });

    // 2. Doubles stand
    const doubles = makeIsland(-8.5, -4.5, 2.7, 0.95, 0x3c4b57);
    const stall = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 1.15, 1.35),
      new THREE.MeshStandardMaterial({ color: 0x6e4730, roughness: 0.85, flatShading: true })
    );
    stall.position.y = 0.95;
    stall.castShadow = true;
    doubles.add(stall);
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.16, 1.85),
      new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.55, flatShading: true })
    );
    awning.position.set(0, 1.82, 0.08);
    awning.rotation.x = 0.14;
    doubles.add(awning);
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.24), new THREE.MeshBasicMaterial({ color: 0xf7d08a }));
    lantern.position.set(0, 1.48, 0.72);
    doubles.add(lantern);

    // 3. Beach
    const beach = makeIsland(9.2, -2.5, 3.1, 0.68, 0x9b8668);
    const driftLog = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 1.9, 6),
      new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.95, flatShading: true })
    );
    driftLog.rotation.z = Math.PI / 2;
    driftLog.rotation.y = 0.42;
    driftLog.position.set(0.3, 0.55, 0.45);
    beach.add(driftLog);
    const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), stoneMat);
    pebble.position.set(-0.9, 0.5, -0.5);
    beach.add(pebble);

    // 4. Codex Temple
    const temple = makeIsland(0, -10.5, 3.3, 1.05, 0x253341);
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 2.05, 0.52, 6),
      new THREE.MeshStandardMaterial({ color: 0x394d62, roughness: 0.76, flatShading: true })
    );
    plinth.position.y = 0.72;
    temple.add(plinth);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x455a70, roughness: 0.8, flatShading: true });
    [-1.25, 1.25].forEach((px) => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.1, 0.32), pillarMat);
      pillar.position.set(px, 1.9, -0.7);
      temple.add(pillar);
    });
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.66, 0),
      new THREE.MeshPhysicalMaterial({
        color: 0xe9ae5c,
        emissive: 0x7c4a18,
        emissiveIntensity: 0.7,
        roughness: 0.16,
        metalness: 0.55,
        clearcoat: 0.9,
        flatShading: true,
      })
    );
    crystal.position.y = 2.35;
    temple.add(crystal);

    // 5. Library
    const lib = makeIsland(-9.5, 5.2, 2.8, 0.9, 0x2d443d);
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 1.38, 1.65),
      new THREE.MeshStandardMaterial({ color: 0x593a28, roughness: 0.86, flatShading: true })
    );
    cabin.position.y = 1.05;
    lib.add(cabin);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.88, 0.94, 4),
      new THREE.MeshStandardMaterial({ color: 0x263748, roughness: 0.68, flatShading: true })
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 2.2;
    lib.add(roof);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.08), new THREE.MeshBasicMaterial({ color: 0xf4c475 }));
    win.position.set(0.32, 1.15, 0.83);
    lib.add(win);

    // 6. Train Station (1968 Trinidad railway relic)
    const station = makeIsland(9.4, 6.2, 3.0, 0.82, 0x423d3b);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x87533d, metalness: 0.72, roughness: 0.42 });
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.09, 0.11), railMat);
    r1.position.set(0, 0.62, -0.36);
    const r2 = r1.clone();
    r2.position.z = 0.36;
    station.add(r1, r2);
    for (let i = -2; i <= 2; i++) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 1.15), new THREE.MeshStandardMaterial({ color: 0x3f2d23, roughness: 0.95 }));
      tie.position.set(i * 0.68, 0.56, 0);
      station.add(tie);
    }
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.3, 6), stoneMat);
    post.position.set(-1.15, 1.65, -0.95);
    station.add(post);
    const sigLamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), new THREE.MeshBasicMaterial({ color: 0xc97f4c }));
    sigLamp.position.set(-1.15, 2.8, -0.95);
    station.add(sigLamp);

    // 7. Market
    const market = makeIsland(2.5, 9.0, 2.8, 0.84, 0x394756);
    const tent = new THREE.Mesh(
      new THREE.ConeGeometry(1.8, 1.28, 4),
      new THREE.MeshStandardMaterial({ color: 0xa64b3b, roughness: 0.74, flatShading: true })
    );
    tent.rotation.y = Math.PI / 4;
    tent.position.y = 1.68;
    market.add(tent);
    const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.56, 0.75), new THREE.MeshStandardMaterial({ color: 0x825e3b, roughness: 0.92 }));
    crate1.position.set(-0.35, 0.76, 0.15);
    const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.55), new THREE.MeshStandardMaterial({ color: 0x627a44, roughness: 0.88 }));
    crate2.position.set(0.42, 0.68, -0.2);
    market.add(crate1, crate2);

    // Composite multi-part CAPPYLORD (solitary red-brown capybara half in water)
    const cappy = new THREE.Group();
    const furMat = new THREE.MeshStandardMaterial({ color: 0x9b5732, roughness: 0.86, flatShading: true });
    const backFurMat = new THREE.MeshStandardMaterial({ color: 0x844726, roughness: 0.92, flatShading: true });
    const snoutMat = new THREE.MeshStandardMaterial({ color: 0x61331c, roughness: 0.78, flatShading: true });
    const earMat = new THREE.MeshStandardMaterial({ color: 0x542c17, roughness: 0.9, flatShading: true });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x150d0b });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.96, 2.28), furMat);
    body.position.set(0, 0.08, 0);
    body.castShadow = true;
    cappy.add(body);

    const ridge = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 1.8), backFurMat);
    ridge.position.set(0, 0.62, -0.08);
    cappy.add(ridge);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.78, 1.1), furMat);
    head.position.set(0, 0.58, 1.04);
    head.castShadow = true;
    cappy.add(head);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.54, 0.58), snoutMat);
    snout.position.set(0, 0.45, 1.65);
    cappy.add(snout);

    const leftEar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.2), earMat);
    leftEar.position.set(-0.36, 1.05, 0.8);
    const rightEar = leftEar.clone();
    rightEar.position.x = 0.36;
    cappy.add(leftEar, rightEar);

    const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.08), eyeMat);
    leftEye.position.set(-0.49, 0.74, 1.24);
    const rightEye = leftEye.clone();
    rightEye.position.x = 0.49;
    cappy.add(leftEye, rightEye);

    const nostrilL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.06), eyeMat);
    nostrilL.position.set(-0.18, 0.56, 1.94);
    const nostrilR = nostrilL.clone();
    nostrilR.position.x = 0.18;
    cappy.add(nostrilL, nostrilR);

    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0x6298c4,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ripple = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.48, 28), rippleMat);
    ripple.rotation.x = -Math.PI / 2;
    ripple.position.y = 0.06;
    cappy.add(ripple);

    scene.add(cappy);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Touch / mouse orbit drag
    let userYaw = 0;
    let dragging = false;
    let lastX = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      userYaw -= (e.clientX - lastX) * 0.006;
      lastX = e.clientX;
    };
    const onUp = () => {
      dragging = false;
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Properly paced render loop (afterDraw on software WebGL)
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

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
      const dt = Math.min(clock.getDelta(), 0.1);
      const t = clock.getElapsedTime();
      const cur = stateRef.current;

      // Animate dark blue ocean waves
      const arr = waveGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = basePos[i];
        const bz = basePos[i + 2];
        arr[i + 1] = Math.sin(bx * 0.25 + t * 0.9) * 0.13 + Math.cos(bz * 0.22 + t * 0.7) * 0.11;
      }
      waveGeo.attributes.position.needsUpdate = true;

      const isDay = cur.trinidadHour >= 6 && cur.trinidadHour < 18;
      keyLight.intensity = cur.isSleeping ? 0.38 : isDay ? 1.35 : 0.85;
      waveMat.color.setHex(cur.isSleeping ? 0x071a30 : isDay ? 0x103c66 : 0x0c2948);

      // Glide CappyLord toward his actual place
      const cappyDest = PLACE_COORDS[cur.place] || PLACE_COORDS.pond;
      const glide = 1 - Math.exp(-1.6 * dt);
      cappy.position.x += (cappyDest.x - cappy.position.x) * glide;
      cappy.position.z += (cappyDest.z - cappy.position.z) * glide;
      cappy.position.y = Math.sin(t * 1.4) * 0.08 + (cur.isSleeping ? -0.14 : 0);

      // Face direction of travel subtly
      const dx = cappyDest.x - cappy.position.x;
      const dz = cappyDest.z - cappy.position.z;
      if (dx * dx + dz * dz > 0.08) {
        const desiredRot = Math.atan2(dx, dz);
        cappy.rotation.y += (desiredRot - cappy.rotation.y) * Math.min(1, dt * 3);
      }

      leftEar.rotation.x = Math.sin(t * 0.9) > 0.94 ? -0.26 : 0;
      rightEar.rotation.x = Math.sin(t * 1.3 + 2.1) > 0.95 ? -0.26 : 0;
      const eyeScaleY = cur.isSleeping ? 0.2 : cur.moodScore >= 0.75 ? 0.65 : 1.0;
      leftEye.scale.y = eyeScaleY;
      rightEye.scale.y = eyeScaleY;

      crystal.rotation.y = t * 0.75;
      crystal.position.y = 2.35 + Math.sin(t * 1.5) * 0.16;

      const rp = 1 + ((t * 0.28) % 0.36);
      ripple.scale.set(rp, rp, 1);
      rippleMat.opacity = Math.max(0.05, 0.36 - (rp - 1) * 0.92);

      // Smoothly ease camera to focusOverride (if inspecting landmark) or CappyLord
      const focusVec = cur.focusOverride ? PLACE_COORDS[cur.focusOverride] : cappy.position;
      const dist = cur.focusOverride ? 8.8 : 9.8;
      _camDesired.set(
        focusVec.x + Math.sin(userYaw) * dist,
        5.5,
        focusVec.z + Math.cos(userYaw) * dist
      );
      _lookTarget.set(focusVec.x, 0.65, focusVec.z);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, 2.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, 2.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, 2.5, dt);
      camera.lookAt(_lookTarget);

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
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className="fixed inset-0 w-full h-full" />;
}
