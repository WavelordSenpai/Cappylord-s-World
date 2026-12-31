// ============================================================================
// CAPPYLORD — src/lib/proceduralTextures.ts
// Zero-404 procedural PBR canvas textures (grass, sand, stone path, timber,
// capybara fur) with SRGBColorSpace and crisp anisotropy.
// ============================================================================

import * as THREE from 'three';

function makeSeededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAniso: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

export interface WorldTextureSet {
  grass: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  path: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  fur: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  thatch: THREE.CanvasTexture;
  stainedGlass: THREE.CanvasTexture;
  dispose: () => void;
}

export function createWorldTextures(maxAniso: number): WorldTextureSet {
  // 1. Lush painted tropical grass texture
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 256;
  grassCanvas.height = 256;
  const gctx = grassCanvas.getContext('2d')!;
  const randG = makeSeededRand(42);
  gctx.fillStyle = '#5c9445';
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = randG() * 256;
    const y = randG() * 256;
    const r = 8 + randG() * 26;
    gctx.fillStyle = randG() > 0.45 ? 'rgba(116,168,78,0.22)' : 'rgba(62,112,48,0.22)';
    gctx.beginPath();
    gctx.arc(x, y, r, 0, Math.PI * 2);
    gctx.fill();
  }
  for (let i = 0; i < 900; i++) {
    const x = randG() * 256;
    const y = randG() * 256;
    const h = 4 + randG() * 7;
    gctx.strokeStyle = randG() > 0.5 ? 'rgba(148,196,98,0.38)' : 'rgba(54,102,42,0.35)';
    gctx.lineWidth = 1.2;
    gctx.beginPath();
    gctx.moveTo(x, y);
    gctx.lineTo(x + (randG() - 0.5) * 3, y - h);
    gctx.stroke();
  }

  // 2. Warm Caribbean beach sand
  const sandCanvas = document.createElement('canvas');
  sandCanvas.width = 256;
  sandCanvas.height = 256;
  const sctx = sandCanvas.getContext('2d')!;
  const randS = makeSeededRand(101);
  sctx.fillStyle = '#e5cfa0';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i++) {
    const x = randS() * 256;
    const y = randS() * 256;
    const r = 0.8 + randS() * 2.2;
    sctx.fillStyle = randS() > 0.5 ? 'rgba(255,244,218,0.45)' : 'rgba(186,154,108,0.32)';
    sctx.fillRect(x, y, r, r);
  }

  // 3. Soft stepping stone / earth garden path
  const pathCanvas = document.createElement('canvas');
  pathCanvas.width = 256;
  pathCanvas.height = 256;
  const pctx = pathCanvas.getContext('2d')!;
  const randP = makeSeededRand(77);
  pctx.fillStyle = '#bfa27d';
  pctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 28; i++) {
    const cx = randP() * 256;
    const cy = randP() * 256;
    const rx = 14 + randP() * 18;
    const ry = 10 + randP() * 14;
    pctx.fillStyle = randP() > 0.5 ? '#c9b89c' : '#a8967d';
    pctx.beginPath();
    pctx.ellipse(cx, cy, rx, ry, randP() * Math.PI, 0, Math.PI * 2);
    pctx.fill();
  }

  // 4. Weathered cedar wood planks
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wctx = woodCanvas.getContext('2d')!;
  const randW = makeSeededRand(19);
  wctx.fillStyle = '#9a6b47';
  wctx.fillRect(0, 0, 256, 256);
  for (let py = 0; py < 256; py += 32) {
    wctx.fillStyle = randW() > 0.5 ? '#a4744e' : '#8a5d3b';
    wctx.fillRect(0, py + 2, 256, 28);
    wctx.fillStyle = '#5c3c24';
    wctx.fillRect(0, py, 256, 2);
    for (let g = 0; g < 16; g++) {
      wctx.strokeStyle = 'rgba(72,44,24,0.22)';
      wctx.beginPath();
      const gy = py + 4 + randW() * 24;
      wctx.moveTo(0, gy);
      wctx.lineTo(256, gy + (randW() - 0.5) * 3);
      wctx.stroke();
    }
  }

  // 5. Coarse spiky capybara fur texture (neutral grey-tan tint so vertex colors stay accurate)
  const furCanvas = document.createElement('canvas');
  furCanvas.width = 256;
  furCanvas.height = 256;
  const fctx = furCanvas.getContext('2d')!;
  const randF = makeSeededRand(303);
  fctx.fillStyle = '#ddd6cc';
  fctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = randF() * 256;
    const y = randF() * 256;
    const len = 7 + randF() * 14;
    const pick = randF();
    fctx.strokeStyle =
      pick > 0.62
        ? 'rgba(255,248,232,0.48)'
        : pick > 0.28
        ? 'rgba(148,132,114,0.42)'
        : 'rgba(92,78,64,0.38)';
    fctx.lineWidth = 1.0 + randF() * 0.9;
    fctx.beginPath();
    fctx.moveTo(x, y);
    fctx.lineTo(x + (randF() - 0.5) * 3.2, y + len);
    fctx.stroke();
  }

  // 6. Crystal turquoise Polynesian lagoon shimmer texture
  const waterCanvas = document.createElement('canvas');
  waterCanvas.width = 256;
  waterCanvas.height = 256;
  const wtctx = waterCanvas.getContext('2d')!;
  const randWt = makeSeededRand(515);
  wtctx.fillStyle = '#20b6c7';
  wtctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 84; i++) {
    const x = randWt() * 256;
    const y = randWt() * 256;
    const r = 10 + randWt() * 24;
    wtctx.strokeStyle = randWt() > 0.45 ? 'rgba(215,252,255,0.28)' : 'rgba(18,136,158,0.22)';
    wtctx.lineWidth = 2.1;
    wtctx.beginPath();
    wtctx.ellipse(x, y, r, r * 0.5, 0.2, 0, Math.PI * 2);
    wtctx.stroke();
  }

  // 7. Terracotta roof tile texture
  const roofCanvas = document.createElement('canvas');
  roofCanvas.width = 128;
  roofCanvas.height = 128;
  const rctx = roofCanvas.getContext('2d')!;
  rctx.fillStyle = '#b65a3c';
  rctx.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    const y = row * 16;
    for (let col = 0; col < 8; col++) {
      const x = col * 16 + (row % 2 === 0 ? 0 : 8);
      rctx.fillStyle = (row + col) % 2 === 0 ? '#c46644' : '#a84f34';
      rctx.beginPath();
      rctx.arc(x, y + 8, 8, 0, Math.PI);
      rctx.fill();
    }
  }

  // 8. Woven golden-brown Polynesian palm thatch texture
  const thatchCanvas = document.createElement('canvas');
  thatchCanvas.width = 256;
  thatchCanvas.height = 256;
  const tctx = thatchCanvas.getContext('2d')!;
  const randT = makeSeededRand(612);
  tctx.fillStyle = '#9c7848';
  tctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const ry = row * 32;
    tctx.fillStyle = 'rgba(72,50,24,0.34)';
    tctx.fillRect(0, ry + 26, 256, 6);
    for (let i = 0; i < 160; i++) {
      const x = randT() * 256;
      const len = 18 + randT() * 20;
      const pick = randT();
      tctx.strokeStyle =
        pick > 0.62 ? '#c7a468' : pick > 0.28 ? '#a8834d' : '#6e4f28';
      tctx.lineWidth = 1.6 + randT() * 1.4;
      tctx.beginPath();
      tctx.moveTo(x, ry + randT() * 6);
      tctx.lineTo(x + (randT() - 0.5) * 8, ry + len);
      tctx.stroke();
    }
  }

  // 9. Jewel-toned botanical stained glass texture for the Polynesian Gazebo
  const glassCanvas = document.createElement('canvas');
  glassCanvas.width = 256;
  glassCanvas.height = 256;
  const glctx = glassCanvas.getContext('2d')!;
  const randGl = makeSeededRand(888);
  glctx.fillStyle = '#1f2328';
  glctx.fillRect(0, 0, 256, 256);
  const jewelColors = ['#f4b542', '#e86f4c', '#29a9b5', '#6b52a8', '#52b878', '#f28b50', '#3d7cc9'];
  // Arch & petal mosaic bands inspired by stained-glass gazebo photo
  for (let ring = 0; ring < 4; ring++) {
    const y0 = ring * 64;
    const cols = 8;
    const cw = 256 / cols;
    for (let c = 0; c < cols; c++) {
      const x0 = c * cw;
      glctx.fillStyle = jewelColors[(ring * 3 + c + Math.floor(randGl() * 2)) % jewelColors.length];
      glctx.beginPath();
      glctx.moveTo(x0 + 3, y0 + 60);
      glctx.lineTo(x0 + 3, y0 + 22);
      glctx.quadraticCurveTo(x0 + cw * 0.5, y0 + 2, x0 + cw - 3, y0 + 22);
      glctx.lineTo(x0 + cw - 3, y0 + 60);
      glctx.closePath();
      glctx.fill();
      glctx.strokeStyle = '#1e1916';
      glctx.lineWidth = 3;
      glctx.stroke();
      // Tiny glowing diamond accent inside each stained arch
      glctx.fillStyle = '#ffeab0';
      glctx.beginPath();
      glctx.arc(x0 + cw * 0.5, y0 + 30, 5, 0, Math.PI * 2);
      glctx.fill();
    }
  }

  const grass = finalizeTexture(grassCanvas, 12, 12, maxAniso);
  const sand = finalizeTexture(sandCanvas, 6, 6, maxAniso);
  const path = finalizeTexture(pathCanvas, 4, 4, maxAniso);
  const wood = finalizeTexture(woodCanvas, 2, 2, maxAniso);
  const fur = finalizeTexture(furCanvas, 2, 1, maxAniso);
  const water = finalizeTexture(waterCanvas, 5, 5, maxAniso);
  const roofTile = finalizeTexture(roofCanvas, 3, 2, maxAniso);
  const thatch = finalizeTexture(thatchCanvas, 3, 2, maxAniso);
  const stainedGlass = finalizeTexture(glassCanvas, 2, 1, maxAniso);

  return {
    grass,
    sand,
    path,
    wood,
    fur,
    water,
    roofTile,
    thatch,
    stainedGlass,
    dispose: () => {
      grass.dispose();
      sand.dispose();
      path.dispose();
      wood.dispose();
      fur.dispose();
      water.dispose();
      roofTile.dispose();
      thatch.dispose();
      stainedGlass.dispose();
    },
  };
}
