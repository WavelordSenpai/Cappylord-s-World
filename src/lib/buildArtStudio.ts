// ============================================================================
// CAPPYLORD — src/lib/buildArtStudio.ts
// 3D Palm Grove Art Studio + Growing Gallery / Museum (HOME ISLAND ONLY).
// Builds:
//   - Art Studio Pavilion beside Palm Grove (-15.6, 5.8): easel, huge colour
//     palette, brush/ink/foam/pencil/marker jars, oil/watercolour/acrylic tubes,
//     pottery wheel & clay blocks, canvas/paper/wood racks, warm lantern.
//   - Gallery / Museum Wing (-18.6, 3.0): colonnaded teak & cream hall whose
//     pedestals and wall displays dynamically grow as Cappy creates more art.
//   - Doorstep Display spot (-2.5, -6.5): renders any piece Cappy chooses to
//     leave outside Home's front door so visitors see it too.
// ============================================================================

import * as THREE from 'three';
import { getTerrainHeight } from './worldData';

export interface ArtPieceVisual {
  id: string;
  title: string;
  medium: string;
  surface?: string;
  tools?: string[];
  inspiredBy?: string;
  mood?: string;
  placement: 'museum' | 'doorstep';
  t?: string;
}

export interface ArtStudioHandle {
  update: (pieces: ArtPieceVisual[] | null | undefined, t: number, lightsOn: boolean) => void;
}

function hashColor(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  const palette = [0xe66f4b, 0x38bdf8, 0xf2b73a, 0x5fa99c, 0xf472b6, 0x8b5cf6, 0x65a30d, 0xf97316];
  return palette[Math.abs(h) % palette.length];
}

function makePieceMesh(piece: ArtPieceVisual): THREE.Group {
  const g = new THREE.Group();
  const isSculpture =
    /clay|pottery|sculpt/i.test(piece.medium || '') || /clay/i.test(piece.surface || '');
  const accent = hashColor(`${piece.title}_${piece.medium}_${piece.id}`);

  if (isSculpture) {
    // Sculpted ceramic / clay vessel on top of pedestal
    const clayMat = new THREE.MeshStandardMaterial({ color: 0xc27b52, roughness: 0.72 });
    const glazeMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.28, metalness: 0.08 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.26, 12), clayMat);
    base.position.y = 0.13;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 8, 12), glazeMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.28;
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), glazeMat);
    top.position.y = 0.4;
    g.add(base, rim, top);
  } else {
    // Framed canvas / wood / paper artwork on a slim gallery stand
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x543924, roughness: 0.75 });
    const artMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.42 });
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.08), frameMat);
    stand.position.y = 0.22;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.05), frameMat);
    frame.position.y = 0.56;
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.06), artMat);
    face.position.set(0, 0.56, 0.008);
    // Tiny painted swatch detail inside frame for visual richness
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.085, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff3c4 })
    );
    dot.position.set(0.09, 0.61, 0.042);
    g.add(stand, frame, face, dot);
  }
  return g;
}

export function buildArtStudio(islandGroup: THREE.Group): ArtStudioHandle {
  const teakMat = new THREE.MeshStandardMaterial({ color: 0x8a5e39, roughness: 0.82 });
  const darkTeakMat = new THREE.MeshStandardMaterial({ color: 0x4b311e, roughness: 0.86 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4ead8, roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xc29a58, roughness: 0.9 });
  const pedestalMat = new THREE.MeshStandardMaterial({ color: 0xe8e1d3, roughness: 0.68 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a44d, metalness: 0.72, roughness: 0.32 });

  // =========================================================================
  // 1. ART STUDIO PAVILION beside Palm Grove (-15.6, 5.8)
  // =========================================================================
  const sx = -15.6;
  const sz = 5.8;
  const sy = getTerrainHeight(sx, sz);
  const studio = new THREE.Group();
  studio.position.set(sx, sy, sz);
  islandGroup.add(studio);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.22, 3.6), teakMat);
  deck.position.y = 0.08;
  deck.receiveShadow = true;
  studio.add(deck);

  // Corner posts & breezy slanted studio roof
  for (const px of [-1.85, 1.85]) {
    for (const pz of [-1.55, 1.55]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 2.55, 8), darkTeakMat);
      post.position.set(px, 1.38, pz);
      post.castShadow = true;
      studio.add(post);
    }
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.16, 4.15), roofMat);
  roof.position.y = 2.68;
  roof.rotation.x = 0.08;
  roof.castShadow = true;
  studio.add(roof);

  // Artist easel with rainbow canvas
  const easel = new THREE.Group();
  easel.position.set(-0.95, 0.19, -0.35);
  easel.rotation.y = 0.42;
  for (const lx of [-0.32, 0.32]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.65, 0.06), darkTeakMat);
    leg.position.set(lx, 0.8, 0);
    leg.rotation.z = lx > 0 ? 0.12 : -0.12;
    easel.add(leg);
  }
  const canvas = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.72, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xfbf8f1, roughness: 0.7 })
  );
  canvas.position.set(0, 1.05, 0.06);
  const paintSwatches = [0xe66f4b, 0xf2b73a, 0x38bdf8, 0x5fa99c, 0xf472b6];
  paintSwatches.forEach((hex, idx) => {
    const dab = new THREE.Mesh(
      new THREE.CircleGeometry(0.09, 10),
      new THREE.MeshBasicMaterial({ color: hex })
    );
    dab.position.set(-0.28 + idx * 0.14, 1.05 + (idx % 2 === 0 ? 0.1 : -0.08), 0.09);
    easel.add(dab);
  });
  easel.add(canvas);
  studio.add(easel);

  // Long tool workbench: huge colour palette, paint jars, brush/pen/marker jar, paper/wood stacks
  const table = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.85), teakMat);
  table.position.set(0.75, 0.82, -0.85);
  studio.add(table);
  for (const tx of [-0.12, 1.62]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.65, 0.72), darkTeakMat);
    leg.position.set(tx, 0.48, -0.85);
    studio.add(leg);
  }
  // Full colour palette slab
  const paletteSlab = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.04, 16),
    new THREE.MeshStandardMaterial({ color: 0xf2dfc4, roughness: 0.55 })
  );
  paletteSlab.position.set(0.18, 0.9, -0.82);
  studio.add(paletteSlab);
  [0xff4d4d, 0xffa62b, 0xffe14d, 0x38b06d, 0x38bdf8, 0x9b5de5].forEach((hex, i) => {
    const ang = (i / 6) * Math.PI * 2;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), new THREE.MeshBasicMaterial({ color: hex }));
    dot.position.set(0.18 + Math.cos(ang) * 0.19, 0.93, -0.82 + Math.sin(ang) * 0.19);
    studio.add(dot);
  });
  // Oil / watercolour / acrylic paint pots + brush cup
  [0x2685b8, 0xd94848, 0xf2b73a].forEach((hex, idx) => {
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35 })
    );
    jar.position.set(0.72 + idx * 0.22, 0.96, -0.96);
    studio.add(jar);
  });
  const penCup = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.22, 10), creamMat);
  penCup.position.set(1.48, 0.99, -0.86);
  studio.add(penCup);
  for (let b = 0; b < 4; b++) {
    const brush = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 6), darkTeakMat);
    brush.position.set(1.46 + (b % 2) * 0.04, 1.16, -0.86 + (b > 1 ? 0.04 : -0.04));
    brush.rotation.z = (b - 1.5) * 0.12;
    studio.add(brush);
  }

  // Pottery wheel + raw clay block
  const wheelPed = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.56, 12), creamMat);
  wheelPed.position.set(1.18, 0.45, 0.72);
  const wheelDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.06, 14),
    new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.4 })
  );
  wheelDisc.position.set(1.18, 0.76, 0.72);
  const clayBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.26, 0.34),
    new THREE.MeshStandardMaterial({ color: 0xb86f48, roughness: 0.88 })
  );
  clayBlock.position.set(1.18, 0.92, 0.72);
  studio.add(wheelPed, wheelDisc, clayBlock);

  // Studio warm amber lantern
  const studioLampMat = new THREE.MeshBasicMaterial({ color: 0xffe096 });
  const studioLamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), studioLampMat);
  studioLamp.position.set(0, 2.38, 0);
  const studioLight = new THREE.PointLight(0xffcb78, 1.35, 9);
  studioLight.position.set(0, 2.2, 0);
  studio.add(studioLamp, studioLight);

  // =========================================================================
  // 2. GROWING GALLERY / MUSEUM WING beside Studio (-18.6, 3.0)
  // =========================================================================
  const mx = -18.6;
  const mz = 3.0;
  const my = getTerrainHeight(mx, mz);
  const museum = new THREE.Group();
  museum.position.set(mx, my, mz);
  islandGroup.add(museum);

  // Base gallery floor (dynamically scales longer as shelves grow!)
  const museumFloor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 4.6), creamMat);
  museumFloor.position.y = 0.1;
  museumFloor.receiveShadow = true;
  museum.add(museumFloor);

  // Back showcase wall + teak pillars + glowing cornice sign strip
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.65, 4.4), creamMat);
  backWall.position.set(-1.92, 1.42, 0);
  backWall.castShadow = true;
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.2, 4.85), teakMat);
  roofCap.position.y = 2.82;
  const skylight = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.08, 3.2),
    new THREE.MeshBasicMaterial({ color: 0xdff6ff })
  );
  skylight.position.y = 2.94;
  const signStrip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 2.4), brassMat);
  signStrip.position.set(2.18, 2.55, 0);
  museum.add(backWall, roofCap, skylight, signStrip);

  for (const pz of [-2.12, 2.12]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 2.68, 10), creamMat);
    pillar.position.set(1.88, 1.44, pz);
    museum.add(pillar);
  }

  const museumLight = new THREE.PointLight(0xffe8ba, 1.6, 11);
  museumLight.position.set(0.4, 2.45, 0);
  museum.add(museumLight);

  // Dynamic pedestal container (rebuilt strictly when piece count/ids change)
  const exhibitsGroup = new THREE.Group();
  museum.add(exhibitsGroup);

  // Doorstep display group outside Home front door (-2.5, -6.5)
  const doorX = -2.5;
  const doorZ = -6.5;
  const doorstepGroup = new THREE.Group();
  doorstepGroup.position.set(doorX, getTerrainHeight(doorX, doorZ), doorZ);
  islandGroup.add(doorstepGroup);

  let lastSignature = '';

  const rebuildExhibits = (pieces: ArtPieceVisual[]) => {
    while (exhibitsGroup.children.length > 0) {
      exhibitsGroup.remove(exhibitsGroup.children[0]);
    }
    while (doorstepGroup.children.length > 0) {
      doorstepGroup.remove(doorstepGroup.children[0]);
    }

    const museumItems = pieces.filter((p) => p.placement !== 'doorstep');
    const doorstepItems = pieces.filter((p) => p.placement === 'doorstep');

    // Museum grows dynamically with production (at least 4 pedestals, expands as more pieces are added!)
    const slotCount = Math.max(4, Math.ceil(museumItems.length / 2) * 2);
    const cols = 2;
    const rows = Math.ceil(slotCount / cols);
    const depthScale = Math.max(1, 0.8 + rows * 0.28);
    museumFloor.scale.z = depthScale;
    backWall.scale.z = depthScale;
    roofCap.scale.z = depthScale;

    for (let i = 0; i < slotCount; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const pz = (r - (rows - 1) / 2) * 1.45;
      const px = c === 0 ? -0.75 : 0.72;
      const ped = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.74, 0.68), pedestalMat);
      ped.position.set(px, 0.52, pz);
      ped.castShadow = true;
      exhibitsGroup.add(ped);

      const piece = museumItems[i];
      if (piece) {
        const mesh = makePieceMesh(piece);
        mesh.position.set(px, 0.89, pz);
        mesh.rotation.y = c === 0 ? Math.PI / 2 : -Math.PI * 0.35;
        exhibitsGroup.add(mesh);
      }
    }

    // Any piece Cappy leaves outside Home's front door sits visibly on the doorstep!
    doorstepItems.slice(-3).forEach((piece, idx) => {
      const mesh = makePieceMesh(piece);
      mesh.position.set(idx * 0.75, 0.04, 0);
      doorstepGroup.add(mesh);
    });
  };

  // Initial empty 4-pedestal museum hall ready for Cappy's creations
  rebuildExhibits([]);

  return {
    update(pieces, _t, lightsOn) {
      const list = Array.isArray(pieces) ? pieces : [];
      const sig = list.map((p) => `${p.id}:${p.placement}:${p.title}`).join('|');
      if (sig !== lastSignature) {
        lastSignature = sig;
        rebuildExhibits(list);
      }
      studioLight.intensity = lightsOn ? 1.8 : 0.9;
      museumLight.intensity = lightsOn ? 2.1 : 1.1;
      studioLampMat.color.setHex(lightsOn ? 0xffe096 : 0xdccaa4);
    },
  };
}
