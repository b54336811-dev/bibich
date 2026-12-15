import * as THREE from 'three';

export interface ProceduralHorrorTextures {
  floorTile: THREE.CanvasTexture;
  floorNormal: THREE.DataTexture;
  floorRoughness: THREE.CanvasTexture;
  hospitalWall: THREE.CanvasTexture;
  wallNormal: THREE.DataTexture;
  rustedMetal: THREE.CanvasTexture;
  metalNormal: THREE.DataTexture;
  woodDesk: THREE.CanvasTexture;
  organicSkin: THREE.CanvasTexture;
  skinNormal: THREE.DataTexture;
  ceilingTile: THREE.CanvasTexture;
  bloodTrail: THREE.CanvasTexture;
  wallBloodSplatter: THREE.CanvasTexture;
  dispose: () => void;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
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

/**
 * Generates paired color + tangent-space normal map + optional roughness map from a height callback.
 */
function buildPBRTextureSet(
  size: number,
  maxAniso: number,
  repeatX: number,
  repeatY: number,
  paintAlbedo: (ctx: CanvasRenderingContext2D, s: number) => void,
  paintHeight: (heights: Float32Array, s: number) => void,
  paintRoughness?: (rough: Uint8Array, s: number) => void,
  normalStrength = 2.6
): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap?: THREE.CanvasTexture;
} {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  if (cCtx) paintAlbedo(cCtx, size);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = Math.min(8, Math.max(1, maxAniso));
  map.needsUpdate = true;

  const heights = new Float32Array(size * size);
  paintHeight(heights, size);

  const normData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;

      const hL = heights[y * size + xPrev];
      const hR = heights[y * size + xNext];
      const hU = heights[yPrev * size + x];
      const hD = heights[yNext * size + x];

      const dx = (hL - hR) * normalStrength;
      const dy = (hU - hD) * normalStrength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz) || 1;

      const idx = (y * size + x) * 4;
      normData[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      normData[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      normData[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      normData[idx + 3] = 255;
    }
  }
  const normalMap = new THREE.DataTexture(normData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeatX, repeatY);
  normalMap.anisotropy = Math.min(8, Math.max(1, maxAniso));
  normalMap.needsUpdate = true;

  let roughnessMap: THREE.CanvasTexture | undefined;
  if (paintRoughness) {
    const roughData = new Uint8Array(size * size);
    paintRoughness(roughData, size);
    const rCanvas = document.createElement('canvas');
    rCanvas.width = size;
    rCanvas.height = size;
    const rCtx = rCanvas.getContext('2d');
    if (rCtx) {
      const img = rCtx.createImageData(size, size);
      for (let i = 0; i < size * size; i++) {
        const v = roughData[i];
        img.data[i * 4] = v;
        img.data[i * 4 + 1] = v;
        img.data[i * 4 + 2] = v;
        img.data[i * 4 + 3] = 255;
      }
      rCtx.putImageData(img, 0, 0);
    }
    roughnessMap = new THREE.CanvasTexture(rCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(repeatX, repeatY);
    roughnessMap.anisotropy = Math.min(8, Math.max(1, maxAniso));
    roughnessMap.needsUpdate = true;
  }

  return { map, normalMap, roughnessMap };
}

function makeSimpleCanvasTex(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralHorrorTextures(maxAniso: number): ProceduralHorrorTextures {
  // 1. Hospital Wet Cracked Floor Tile PBR Set (512x512)
  const floorSet = buildPBRTextureSet(
    512,
    maxAniso,
    13,
    11,
    (ctx, s) => {
      ctx.fillStyle = '#181b1c';
      ctx.fillRect(0, 0, s, s);
      const tile = 128;
      for (let ty = 0; ty < s; ty += tile) {
        for (let tx = 0; tx < s; tx += tile) {
          const base = 31 + ((tx * 13 + ty * 7) % 15);
          ctx.fillStyle = `rgb(${base}, ${base + 3}, ${base + 4})`;
          ctx.fillRect(tx + 3, ty + 3, tile - 6, tile - 6);

          const grad = ctx.createRadialGradient(
            tx + tile / 2,
            ty + tile / 2,
            8,
            tx + tile / 2,
            ty + tile / 2,
            tile * 0.72
          );
          grad.addColorStop(0, 'rgba(255,255,255,0.04)');
          grad.addColorStop(1, 'rgba(6,8,9,0.48)');
          ctx.fillStyle = grad;
          ctx.fillRect(tx + 3, ty + 3, tile - 6, tile - 6);
        }
      }
      ctx.strokeStyle = 'rgba(5, 6, 7, 0.8)';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 22; i++) {
        ctx.beginPath();
        const x = (i * 73) % s;
        const y = (i * 109) % s;
        ctx.moveTo(x, y);
        ctx.lineTo(x + ((i % 3) - 1) * 44, y + 26);
        ctx.lineTo(x + ((i % 2 === 0 ? 1 : -1) * 58), y + 48);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(8, 12, 14, 0.5)';
      ctx.beginPath();
      ctx.ellipse(270, 220, 102, 62, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(78, 9, 12, 0.28)';
      ctx.beginPath();
      ctx.ellipse(150, 340, 46, 24, -0.4, 0, Math.PI * 2);
      ctx.fill();
    },
    (heights, s) => {
      const tile = 128;
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const lx = x % tile;
          const ly = y % tile;
          const grout = lx < 4 || ly < 4 || lx > tile - 4 || ly > tile - 4;
          const n = ((Math.sin(x * 0.31) * Math.cos(y * 0.27) + 1) * 0.5) * 0.16;
          heights[y * s + x] = grout ? 0.1 : 0.8 + n;
        }
      }
    },
    (rough, s) => {
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const dx = (x - 270) / 102;
          const dy = (y - 220) / 62;
          const puddleDist = dx * dx + dy * dy;
          if (puddleDist < 1.0) {
            rough[y * s + x] = Math.round(22 + puddleDist * 40);
          } else {
            const grain = ((x * 19 + y * 37) % 30) - 15;
            rough[y * s + x] = Math.min(255, Math.max(105, 184 + grain));
          }
        }
      }
    },
    3.4
  );

  // 2. Peeling Moldy Hospital Plaster, Concrete Blisters & Ceramic Dado PBR Set
  const wallSet = buildPBRTextureSet(
    512,
    maxAniso,
    5,
    1,
    (ctx, s) => {
      ctx.fillStyle = '#3a3e38';
      ctx.fillRect(0, 0, s, s * 0.62);
      for (let i = 0; i < 26; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(22, 24, 21, 0.6)' : 'rgba(68, 70, 62, 0.3)';
        ctx.beginPath();
        ctx.arc((i * 89) % s, (i * 47) % (s * 0.6), 14 + (i % 26), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1b2b28';
      ctx.fillRect(0, s * 0.62, s, s * 0.38);
      ctx.strokeStyle = 'rgba(8, 12, 12, 0.65)';
      ctx.lineWidth = 2;
      for (let x = 0; x < s; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, s * 0.62);
        ctx.lineTo(x, s);
        ctx.stroke();
      }
      for (let y = s * 0.62; y < s; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(s, y);
        ctx.stroke();
      }
      // Chair rail molding + dark damp baseboard grime
      ctx.fillStyle = '#111615';
      ctx.fillRect(0, s * 0.605, s, 11);
      ctx.fillRect(0, s - 22, s, 22);
      for (let i = 0; i < 42; i++) {
        const wx = (i * 31) % s;
        ctx.fillStyle = 'rgba(8, 11, 9, 0.42)';
        ctx.fillRect(wx, 14 + (i % 5) * 28, 3 + (i % 6), 65 + (i % 8) * 24);
      }
    },
    (heights, s) => {
      const dadoY = Math.floor(s * 0.62);
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          let h = 0.6 + Math.sin(x * 0.14) * Math.cos(y * 0.19) * 0.14;
          if (Math.abs(y - dadoY) < 6) h = 0.96;
          else if (y > dadoY && (x % 64 < 3 || (y - dadoY) % 64 < 3)) h = 0.16;
          heights[y * s + x] = h;
        }
      }
    },
    undefined,
    2.6
  );

  // 3. Rusted Riveted Industrial Metal PBR Set
  const metalSet = buildPBRTextureSet(
    256,
    maxAniso,
    2,
    2,
    (ctx, s) => {
      ctx.fillStyle = '#292e33';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 54; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(98, 38, 16, 0.42)' : 'rgba(12, 14, 16, 0.44)';
        ctx.beginPath();
        ctx.arc((i * 53) % s, (i * 89) % s, 6 + (i % 18), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(10, 12, 14, 0.78)';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, s - 8, s - 8);
      for (let r = 16; r < s; r += 32) {
        ctx.fillStyle = '#5a626b';
        ctx.beginPath();
        ctx.arc(r, 12, 3, 0, Math.PI * 2);
        ctx.arc(r, s - 12, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    (heights, s) => {
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const edge = x < 6 || y < 6 || x > s - 6 || y > s - 6;
          heights[y * s + x] = edge ? 0.22 : 0.66 + (Math.sin(x * 0.5) * Math.cos(y * 0.5)) * 0.16;
        }
      }
    },
    undefined,
    2.9
  );

  // 4. Monster Decaying Flesh, Scars & Pulsing Veins PBR Set
  const skinSet = buildPBRTextureSet(
    256,
    maxAniso,
    2,
    2,
    (ctx, s) => {
      ctx.fillStyle = '#2d2326';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 36; i++) {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(105, 14, 22, 0.48)' : 'rgba(18, 12, 14, 0.45)';
        ctx.beginPath();
        ctx.arc((i * 47) % s, (i * 71) % s, 8 + (i % 16), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(128, 16, 26, 0.72)';
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 32; i++) {
        ctx.beginPath();
        const sx = (i * 39) % s;
        ctx.moveTo(sx, 0);
        ctx.bezierCurveTo(sx + 22, s * 0.33, sx - 24, s * 0.66, sx + 8, s);
        ctx.stroke();
      }
    },
    (heights, s) => {
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const vein = Math.abs(Math.sin(x * 0.19 + Math.sin(y * 0.09) * 2.7));
          heights[y * s + x] = 0.35 + vein * 0.55;
        }
      }
    },
    undefined,
    3.8
  );

  const woodDesk = makeSimpleCanvasTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#3b2518';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(16, 9, 5, 0.55)';
      ctx.lineWidth = 2;
      for (let y = 0; y < s; y += 7) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(s * 0.3, y + 4, s * 0.7, y - 4, s, y);
        ctx.stroke();
      }
    },
    maxAniso,
    2,
    2
  );

  const ceilingTile = makeSimpleCanvasTex(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#191d1c';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#0c0f0f';
      ctx.lineWidth = 4;
      for (let i = 0; i <= s; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, s);
        ctx.moveTo(0, i);
        ctx.lineTo(s, i);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(10, 14, 11, 0.45)';
      ctx.beginPath();
      ctx.arc(110, 90, 42, 0, Math.PI * 2);
      ctx.fill();
    },
    maxAniso,
    10,
    8
  );

  const bloodTrail = makeSimpleCanvasTex(
    256,
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      const g = ctx.createRadialGradient(s / 2, s / 2, 8, s / 2, s / 2, s * 0.44);
      g.addColorStop(0, 'rgba(98, 6, 10, 0.92)');
      g.addColorStop(0.55, 'rgba(65, 5, 8, 0.65)');
      g.addColorStop(1, 'rgba(40, 2, 4, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      // Drag streak smears
      ctx.fillStyle = 'rgba(72, 4, 7, 0.6)';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(58 + i * 24, 24, 9, s - 48);
      }
    },
    maxAniso,
    1,
    1
  );

  const wallBloodSplatter = makeSimpleCanvasTex(
    256,
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      ctx.fillStyle = 'rgba(88, 6, 10, 0.85)';
      ctx.beginPath();
      ctx.arc(s * 0.5, s * 0.42, 34, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 12; i++) {
        const dx = s * 0.34 + i * 7.5;
        ctx.fillRect(dx, s * 0.42, 3 + (i % 3), 45 + (i * 19) % 85);
      }
    },
    maxAniso,
    1,
    1
  );

  return {
    floorTile: floorSet.map,
    floorNormal: floorSet.normalMap,
    floorRoughness: floorSet.roughnessMap!,
    hospitalWall: wallSet.map,
    wallNormal: wallSet.normalMap,
    rustedMetal: metalSet.map,
    metalNormal: metalSet.normalMap,
    woodDesk,
    organicSkin: skinSet.map,
    skinNormal: skinSet.normalMap,
    ceilingTile,
    bloodTrail,
    wallBloodSplatter,
    dispose: () => {
      floorSet.map.dispose();
      floorSet.normalMap.dispose();
      floorSet.roughnessMap?.dispose();
      wallSet.map.dispose();
      wallSet.normalMap.dispose();
      metalSet.map.dispose();
      metalSet.normalMap.dispose();
      skinSet.map.dispose();
      skinSet.normalMap.dispose();
      woodDesk.dispose();
      ceilingTile.dispose();
      bloodTrail.dispose();
      wallBloodSplatter.dispose();
    },
  };
}

export interface MonsterRig {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  jawPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  heartCore: THREE.Mesh;
  eyeLight: THREE.PointLight;
  shadowVortex: THREE.Points;
  setDissolve: (opacity01: number) => void;
}

/**
 * Terrifying Anatomically Detailed 24-Part Horror Creature (~2.78m tall).
 * Grounded bottom-center at y = 0, with built-in Shadow Dissolve animation support.
 */
export function createMonsterModel(textures?: ProceduralHorrorTextures): MonsterRig {
  const root = new THREE.Group();
  const fadeMats: THREE.MeshStandardMaterial[] = [];

  const regMat = (mat: THREE.MeshStandardMaterial) => {
    fadeMats.push(mat);
    return mat;
  };

  const fleshMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x352529,
      map: textures?.organicSkin ?? null,
      normalMap: textures?.skinNormal ?? null,
      normalScale: new THREE.Vector2(1.7, 1.7),
      roughness: 0.25, // Wet bloodied horror sinew
      metalness: 0.12,
    })
  );
  const paleSkullMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xa49486,
      normalMap: textures?.skinNormal ?? null,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.56,
      metalness: 0.05,
    })
  );
  const goreMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c0810,
      roughness: 0.16,
      metalness: 0.15,
    })
  );
  const shroudMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b0a0c,
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  const socketMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x040203,
      roughness: 0.98,
    })
  );
  const eyeMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xff1a1a,
      emissive: 0xff0d0d,
      emissiveIntensity: 5.5,
      roughness: 0.08,
    })
  );

  // Articulated Digitigrade-Inspired Legs + Bony Knees + Scarred Feet
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.25, 1.26, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.082, 0.64, 12), fleshMat);
    thigh.position.set(0, -0.31, 0.04);
    thigh.rotation.x = -0.1;
    thigh.castShadow = true;
    hip.add(thigh);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), paleSkullMat);
    kneeCap.position.set(0, -0.62, 0.08);
    hip.add(kneeCap);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.045, 0.64, 12), fleshMat);
    shin.position.set(0, -0.94, -0.03);
    shin.rotation.x = 0.16;
    shin.castShadow = true;
    hip.add(shin);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.36), paleSkullMat);
    foot.position.set(0, -1.22, 0.08);
    hip.add(foot);

    for (let toe = -1; toe <= 1; toe++) {
      const talon = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.14, 5), paleSkullMat);
      talon.rotation.x = Math.PI / 2;
      talon.position.set(toe * 0.048, -1.23, 0.29);
      hip.add(talon);
    }
    return hip;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  root.add(leftLeg, rightLeg);

  // Hunched Anatomical Torso
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.26, 0);
  root.add(torsoGroup);

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.28, 12), shroudMat);
  pelvis.position.y = 0.08;
  torsoGroup.add(pelvis);

  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.45, 12), fleshMat);
  abdomen.position.set(0, 0.36, 0.02);
  torsoGroup.add(abdomen);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.21, 0.56, 14), fleshMat);
  chest.position.set(0, 0.78, 0.06);
  chest.rotation.x = 0.16;
  chest.castShadow = true;
  torsoGroup.add(chest);

  // Pulsing exposed dark crimson heart core inside ribcage
  const heartCore = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), eyeMat);
  heartCore.position.set(0.04, 0.78, 0.14);
  torsoGroup.add(heartCore);

  // Exposed asymmetrical bone ribs & jagged dorsal spine column
  for (let i = 0; i < 5; i++) {
    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(0.3 - i * 0.024, 0.022, 7, 16, Math.PI * 1.45),
      paleSkullMat
    );
    rib.rotation.x = Math.PI / 2 + 0.16;
    rib.rotation.z = -Math.PI * 0.22;
    rib.position.set(0, 0.96 - i * 0.12, 0.08);
    torsoGroup.add(rib);

    const spineSpike = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.18, 6), paleSkullMat);
    spineSpike.rotation.x = -Math.PI / 2.1;
    spineSpike.position.set(0, 0.98 - i * 0.15, -0.2);
    torsoGroup.add(spineSpike);
  }

  // Broad hunched shoulders & tattered hanging hospital burial rags
  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.24, 0.4), fleshMat);
  shoulders.position.set(0, 1.07, 0.08);
  shoulders.castShadow = true;
  torsoGroup.add(shoulders);

  [-0.25, 0, 0.25].forEach((ox, idx) => {
    const rag = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 1.15 + (idx % 2) * 0.28), shroudMat);
    rag.position.set(ox, 0.42, -0.24);
    rag.rotation.x = 0.12;
    torsoGroup.add(rag);
  });

  // Sculpted Horror Skull + Sunken Eye Sockets + Gaping Hinged Jaw + Torn Cheek Tendons
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.29, 0.2);
  torsoGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.24, 10), fleshMat);
  neck.position.set(0, -0.08, -0.05);
  neck.rotation.x = 0.35;
  headGroup.add(neck);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), paleSkullMat);
  cranium.scale.set(0.84, 1.24, 1.05);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Brow & gaunt cheekbones
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.065, 0.18), fleshMat);
  brow.position.set(0, 0.095, 0.16);
  headGroup.add(brow);

  [-0.1, 0.1].forEach((ex) => {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), socketMat);
    socket.position.set(ex, 0.035, 0.19);
    headGroup.add(socket);

    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 10), eyeMat);
    eyeball.position.set(ex, 0.035, 0.22);
    headGroup.add(eyeball);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), socketMat);
    pupil.position.set(ex, 0.035, 0.248);
    headGroup.add(pupil);

    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.12), paleSkullMat);
    cheek.position.set(ex * 1.18, -0.05, 0.16);
    headGroup.add(cheek);
  });

  // Upper teeth + Gaping hinged lower jaw + crimson throat
  const throat = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), goreMat);
  throat.position.set(0, -0.09, 0.08);
  headGroup.add(throat);

  for (let t = -3; t <= 3; t++) {
    const upperFang = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.065, 5), paleSkullMat);
    upperFang.rotation.x = Math.PI;
    upperFang.position.set(t * 0.025, -0.08, 0.21);
    headGroup.add(upperFang);
  }

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.13, 0.02);
  const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.26), paleSkullMat);
  lowerJaw.position.set(0, -0.09, 0.09);
  jawPivot.add(lowerJaw);

  for (let t = -2; t <= 2; t++) {
    const lowerFang = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.075, 5), paleSkullMat);
    lowerFang.position.set(t * 0.032, -0.015, 0.19);
    jawPivot.add(lowerFang);
  }
  headGroup.add(jawPivot);

  // Calcified Asymmetric Horns
  const hornGeo = new THREE.ConeGeometry(0.044, 0.44, 7);
  const leftHorn = new THREE.Mesh(hornGeo, shroudMat);
  leftHorn.position.set(-0.15, 0.28, -0.04);
  leftHorn.rotation.z = 0.42;
  const rightHorn = new THREE.Mesh(hornGeo, shroudMat);
  rightHorn.position.set(0.15, 0.28, -0.04);
  rightHorn.rotation.z = -0.42;
  headGroup.add(leftHorn, rightHorn);

  const eyeLight = new THREE.PointLight(0xff1e1e, 2.5, 7.2, 1.7);
  eyeLight.position.set(0, 0.04, 0.36);
  headGroup.add(eyeLight);

  // Multi-Jointed Long Clawed Arms (Upper + Elbow + Forearm + 5 Talons)
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.56, 1.05, 0.08);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.056, 0.66, 10), fleshMat);
    upper.position.y = -0.33;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 8), paleSkullMat);
    elbow.position.y = -0.64;
    shoulder.add(elbow);

    const forearm = new THREE.Group();
    forearm.position.set(0, -0.64, 0);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.036, 0.66, 10), fleshMat);
    lower.position.y = -0.33;
    lower.castShadow = true;
    forearm.add(lower);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.07), goreMat);
    palm.position.set(0, -0.68, 0.02);
    forearm.add(palm);

    for (let c = -2; c <= 2; c++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.28, 5), paleSkullMat);
      claw.position.set(c * 0.022, -0.78, 0.065);
      claw.rotation.x = Math.PI + 0.38;
      forearm.add(claw);
    }
    shoulder.add(forearm);
    return { shoulder, forearm };
  };

  const leftA = buildArm(-1);
  const rightA = buildArm(1);
  torsoGroup.add(leftA.shoulder, rightA.shoulder);

  // Swirling Shadow-Smoke Vortex for Realistic Vanish / Materialize Animation
  const smokeCount = 160;
  const smokePos = new Float32Array(smokeCount * 3);
  for (let i = 0; i < smokeCount; i++) {
    const ang = (i / smokeCount) * Math.PI * 10;
    const rad = 0.25 + (i % 7) * 0.14;
    smokePos[i * 3] = Math.cos(ang) * rad;
    smokePos[i * 3 + 1] = (i / smokeCount) * 2.85;
    smokePos[i * 3 + 2] = Math.sin(ang) * rad;
  }
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokeMat = new THREE.PointsMaterial({
    color: 0x110508,
    size: 0.28,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const shadowVortex = new THREE.Points(smokeGeo, smokeMat);
  shadowVortex.visible = false;
  root.add(shadowVortex);

  const setDissolve = (opacity01: number) => {
    const clamped = THREE.MathUtils.clamp(opacity01, 0, 1);
    const isDissolving = clamped < 0.99;
    for (const m of fadeMats) {
      m.transparent = isDissolving;
      m.opacity = clamped;
      m.depthWrite = clamped > 0.85;
    }
    eyeLight.intensity = 2.5 * clamped * clamped;
    heartCore.visible = clamped > 0.1;

    shadowVortex.visible = clamped > 0.02 && clamped < 0.98;
    if (shadowVortex.visible) {
      smokeMat.opacity = Math.sin(clamped * Math.PI) * 0.85;
      shadowVortex.rotation.y += 0.16;
      shadowVortex.scale.setScalar(0.75 + (1 - clamped) * 0.75);
    }

    // Subtle sinking/stretching during materialization
    root.scale.set(
      0.85 + clamped * 0.15,
      0.35 + clamped * 0.65,
      0.85 + clamped * 0.15
    );
  };

  return {
    root,
    torsoGroup,
    headGroup,
    jawPivot,
    leftArm: leftA.shoulder,
    rightArm: rightA.shoulder,
    leftForearm: leftA.forearm,
    rightForearm: rightA.forearm,
    leftLeg,
    rightLeg,
    heartCore,
    eyeLight,
    shadowVortex,
    setDissolve,
  };
}

export interface SurvivorRig {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  flashlightCone: THREE.SpotLight | null;
}

/**
 * Anatomically Detailed Human Survivor Model (Multi-layered face, hair, utility jacket,
 * belt, cargo trousers, lace boots, survival pack & tactical flashlight).
 */
export function createSurvivorModel(colorHex: string, withSpotLight = false): SurvivorRig {
  const root = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    roughness: 0.76,
    metalness: 0.05,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex).multiplyScalar(0.58),
    roughness: 0.85,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1d232b, roughness: 0.86 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x141110, roughness: 0.62 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd4aa8e, roughness: 0.56 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1512, roughness: 0.88 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2 });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xa1a8b0,
    roughness: 0.26,
    metalness: 0.86,
  });

  // Articulated Legs with Knees & Boots
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.13, 0.84, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.082, 0.42, 10), pantsMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hip.add(thigh);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.068, 0.38, 10), pantsMat);
    shin.position.y = -0.58;
    shin.castShadow = true;
    hip.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.12, 0.24), bootMat);
    boot.position.set(0, -0.78, 0.04);
    boot.castShadow = true;
    hip.add(boot);
    return hip;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  root.add(leftLeg, rightLeg);

  // Articulated Torso + Layered Jacket + Belt + Survival Pack
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.86;
  root.add(torsoGroup);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.22, 0.09, 12), bootMat);
  belt.position.y = 0.04;
  torsoGroup.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.04), metalMat);
  buckle.position.set(0, 0.04, 0.21);
  torsoGroup.add(buckle);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.56, 12), jacketMat);
  chest.scale.set(1.08, 1, 0.68);
  chest.position.y = 0.34;
  chest.castShadow = true;
  torsoGroup.add(chest);

  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.52, 0.04), collarMat);
  zipper.position.set(0, 0.34, 0.155);
  torsoGroup.add(zipper);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.042, 8, 14), collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.62, 0);
  torsoGroup.add(collar);

  // Detailed Survival Backpack with straps & rolled sleeping mat
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.16), collarMat);
  pack.position.set(0, 0.34, -0.2);
  pack.castShadow = true;
  torsoGroup.add(pack);

  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 10), pantsMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.56, -0.2);
  torsoGroup.add(bedroll);

  // Sculpted Human Head + Facial Features + Hair / Knit Cap
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.77;
  torsoGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.08, 0.14, 10), skinMat);
  neck.position.y = -0.11;
  headGroup.add(neck);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 16), skinMat);
  skull.scale.set(0.92, 1.12, 0.98);
  skull.castShadow = true;
  headGroup.add(skull);

  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.13), skinMat);
  jaw.position.set(0, -0.075, 0.03);
  headGroup.add(jaw);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.055, 6), skinMat);
  nose.rotation.x = Math.PI / 2.2;
  nose.position.set(0, -0.01, 0.145);
  headGroup.add(nose);

  [-0.048, 0.048].forEach((ex) => {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeWhiteMat);
    sclera.position.set(ex, 0.025, 0.125);
    headGroup.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), irisMat);
    iris.position.set(ex, 0.025, 0.142);
    headGroup.add(iris);

    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), skinMat);
    ear.scale.set(0.45, 1, 0.7);
    ear.position.set(ex * 2.85, 0.01, 0);
    headGroup.add(ear);
  });

  // Layered Hair + Rear Hood
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.156, 14, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairCap.position.set(0, 0.025, -0.015);
  headGroup.add(hairCap);

  // Articulated Left Arm
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.29, 0.55, 0);
  const laUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.52, 10), jacketMat);
  laUpper.position.y = -0.25;
  laUpper.castShadow = true;
  const laHand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), skinMat);
  laHand.position.y = -0.53;
  leftArm.add(laUpper, laHand);
  torsoGroup.add(leftArm);

  // Articulated Right Arm gripping Tactical Flashlight
  const rightArm = new THREE.Group();
  rightArm.position.set(0.29, 0.55, 0);
  rightArm.rotation.x = -Math.PI / 2.5;
  const raUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.5, 10), jacketMat);
  raUpper.position.y = -0.24;
  raUpper.castShadow = true;
  const raHand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), skinMat);
  raHand.position.y = -0.5;
  const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.22, 10), metalMat);
  torchBody.position.set(0, -0.56, 0.04);
  const torchLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.034, 0.03, 10),
    new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xfff1c4,
      emissiveIntensity: 2.0,
    })
  );
  torchLens.position.set(0, -0.67, 0.04);
  rightArm.add(raUpper, raHand, torchBody, torchLens);
  torsoGroup.add(rightArm);

  let flashlightCone: THREE.SpotLight | null = null;
  if (withSpotLight) {
    flashlightCone = new THREE.SpotLight(0xfff1d6, 3.8, 18, Math.PI / 5.8, 0.45, 1.45);
    flashlightCone.position.set(0.29, 1.32, 0.58);
    const target = new THREE.Object3D();
    target.position.set(0.29, 1.15, 7);
    root.add(target);
    flashlightCone.target = target;
    root.add(flashlightCone);
  }

  return {
    root,
    torsoGroup,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    flashlightCone,
  };
}

export interface HospitalDoorRig {
  root: THREE.Group;
  leftLeafPivot: THREE.Group;
  rightLeafPivot: THREE.Group;
  lockBolt: THREE.Mesh;
  statusLedMat: THREE.MeshStandardMaterial;
  setOpenProgress: (t: number, isLocked?: boolean) => void;
}

/**
 * Heavy Psychiatric Hospital Door with Edge-Hinged Swinging Leaves, Sliding Lock Bolt & Status Indicator.
 */
export function createHospitalDoorMesh(
  width: number,
  height: number,
  isExit: boolean,
  metalTex: THREE.CanvasTexture,
  metalNormal?: THREE.Texture,
  initiallyLocked = false
): HospitalDoorRig {
  const g = new THREE.Group();
  const leafMat = new THREE.MeshStandardMaterial({
    color: isExit ? 0x7f1d1d : 0x454e52,
    map: metalTex,
    normalMap: metalNormal ?? null,
    roughness: 0.42,
    metalness: 0.78,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e2426,
    roughness: 0.5,
    metalness: 0.85,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: isExit ? 0x99f6e4 : 0x64748b,
    roughness: 0.28,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.9,
    roughness: 0.2,
  });

  // Outer frame lintel & side posts (fixed while doors swing open)
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(width + 0.26, 0.22, 0.34), frameMat);
  lintel.position.set(0, height / 2 + 0.05, 0);
  const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, height, 0.32), frameMat);
  leftPost.position.set(-width / 2 - 0.04, 0, 0);
  const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, height, 0.32), frameMat);
  rightPost.position.set(width / 2 + 0.04, 0, 0);
  g.add(lintel, leftPost, rightPost);

  // Edge-hinged Left & Right Leaf Pivots
  const leafWidth = width * 0.485;
  const panelH = height - 0.04;

  const leftLeafPivot = new THREE.Group();
  leftLeafPivot.position.set(-width / 2, 0, 0);
  const leafLeft = new THREE.Mesh(new THREE.BoxGeometry(leafWidth, panelH, 0.16), leafMat);
  leafLeft.position.set(leafWidth / 2, 0, 0);
  leafLeft.castShadow = true;
  leftLeafPivot.add(leafLeft);

  const rightLeafPivot = new THREE.Group();
  rightLeafPivot.position.set(width / 2, 0, 0);
  const leafRight = new THREE.Mesh(new THREE.BoxGeometry(leafWidth, panelH, 0.16), leafMat);
  leafRight.position.set(-leafWidth / 2, 0, 0);
  leafRight.castShadow = true;
  rightLeafPivot.add(leafRight);

  // Vision glass strips, hinges & stainless push-bars attached to each pivoting leaf
  [
    { pivot: leftLeafPivot, cx: leafWidth / 2, hingeX: 0.04 },
    { pivot: rightLeafPivot, cx: -leafWidth / 2, hingeX: -0.04 },
  ].forEach(({ pivot, cx, hingeX }) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.96, 0.19), glassMat);
    win.position.set(cx, 0.35, 0);
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, width * 0.32, 8),
      chromeMat
    );
    bar.rotation.z = Math.PI / 2;
    bar.position.set(cx, -0.18, 0.11);
    const barBack = bar.clone();
    barBack.position.z = -0.11;
    pivot.add(win, bar, barBack);

    [-height * 0.32, 0, height * 0.32].forEach((hy) => {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.18, 8), frameMat);
      hinge.position.set(hingeX, hy, 0);
      pivot.add(hinge);
    });
  });

  // Heavy Sliding Lock Bolt spanning the center seam
  const lockBolt = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.24), chromeMat);
  lockBolt.position.set(0, -0.18, 0);
  g.add(leftLeafPivot, rightLeafPivot, lockBolt);

  // Status LED Lock Indicator Bar on both sides of door header
  const initialColor = initiallyLocked ? 0xef4444 : 0xf59e0b;
  const statusLedMat = new THREE.MeshStandardMaterial({
    color: initialColor,
    emissive: initialColor,
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });
  const ledFront = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.09, 0.06), statusLedMat);
  ledFront.position.set(0, height / 2 - 0.16, 0.16);
  const ledBack = ledFront.clone();
  ledBack.position.z = -0.16;
  g.add(ledFront, ledBack);

  const setOpenProgress = (t: number, isLocked = initiallyLocked) => {
    const clamped = Math.max(0, Math.min(1, t));
    // Phase 1 (0..0.28): Retract lock bolt smoothly
    const boltPhase = Math.min(1, clamped / 0.28);
    lockBolt.position.x = -0.38 * boltPhase;
    lockBolt.scale.x = Math.max(0.15, 1 - 0.72 * boltPhase);
    lockBolt.visible = clamped < 0.34;

    // Phase 2 (0.15..1.0): Swing both door leaves outward ~97 degrees
    const swingRaw = Math.max(0, Math.min(1, (clamped - 0.15) / 0.85));
    const eased = 1 - Math.pow(1 - swingRaw, 3);
    const angle = eased * (Math.PI * 0.54);
    leftLeafPivot.rotation.y = -angle;
    rightLeafPivot.rotation.y = angle;

    const ledHex = clamped > 0.05 ? 0x22c55e : isLocked ? 0xef4444 : 0xf59e0b;
    statusLedMat.color.setHex(ledHex);
    statusLedMat.emissive.setHex(ledHex);
  };

  return {
    root: g,
    leftLeafPivot,
    rightLeafPivot,
    lockBolt,
    statusLedMat,
    setOpenProgress,
  };
}

export interface ItemContainerRig {
  root: THREE.Group;
  itemAnchor: THREE.Group;
  setOpenProgress: (t: number, hasItem?: boolean) => void;
}

/**
 * Interactive 3D Drawer Chest or Medicine Cabinet holding a visible pickup inside.
 */
export function createItemContainerMesh(
  kind: 'drawer' | 'cabinet',
  woodTex: THREE.CanvasTexture,
  metalTex: THREE.CanvasTexture,
  metalNormal?: THREE.Texture
): ItemContainerRig {
  const root = new THREE.Group();
  const itemAnchor = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0x7c5a43,
    roughness: 0.72,
    metalness: 0.08,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    map: metalTex,
    normalMap: metalNormal ?? null,
    color: 0x4b5856,
    roughness: 0.45,
    metalness: 0.76,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    metalness: 0.9,
    roughness: 0.22,
  });
  const indicatorMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });

  if (kind === 'drawer') {
    // Medical Wooden Desk/Chest with hollow upper drawer recess
    const leftSide = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.88, 0.68), woodMat);
    leftSide.position.set(-0.54, 0.44, 0);
    leftSide.castShadow = true;
    const rightSide = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.88, 0.68), woodMat);
    rightSide.position.set(0.54, 0.44, 0);
    rightSide.castShadow = true;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.88, 0.06), woodMat);
    backWall.position.set(0, 0.44, -0.31);
    const topSlab = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.07, 0.74), woodMat);
    topSlab.position.set(0, 0.88, 0);
    topSlab.castShadow = true;
    topSlab.receiveShadow = true;
    const lowerBase = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.48, 0.64), woodMat);
    lowerBase.position.set(0, 0.24, -0.01);
    const lowerHandle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.05), handleMat);
    lowerHandle.position.set(0, 0.28, 0.33);
    root.add(leftSide, rightSide, backWall, topSlab, lowerBase, lowerHandle);

    // Sliding Upper Drawer Box (starts flush inside chest, slides out +Z)
    const drawerPivot = new THREE.Group();
    drawerPivot.position.set(0, 0.66, 0);

    const trayFloor = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.04, 0.58), woodMat);
    trayFloor.position.set(0, -0.1, 0.01);
    const trayLeft = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.58), woodMat);
    trayLeft.position.set(-0.46, 0, 0.01);
    const trayRight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.58), woodMat);
    trayRight.position.set(0.46, 0, 0.01);
    const trayBack = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.2, 0.04), woodMat);
    trayBack.position.set(0, 0, -0.26);
    const trayFront = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.25, 0.05), woodMat);
    trayFront.position.set(0, 0.01, 0.31);
    const topHandle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.06), handleMat);
    topHandle.position.set(0, 0.02, 0.36);
    const glint = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.02), indicatorMat);
    glint.position.set(0, 0.09, 0.34);

    itemAnchor.position.set(0, 0.0, 0.05);
    drawerPivot.add(trayFloor, trayLeft, trayRight, trayBack, trayFront, topHandle, glint, itemAnchor);
    root.add(drawerPivot);

    return {
      root,
      itemAnchor,
      setOpenProgress: (t: number, hasItem = true) => {
        const clamped = Math.max(0, Math.min(1, t));
        const eased = 1 - Math.pow(1 - clamped, 3);
        drawerPivot.position.z = eased * 0.52;
        indicatorMat.emissiveIntensity = hasItem ? (clamped > 0.3 ? 1.5 : 0.9) : 0.08;
      },
    };
  }

  // Tall Medical Supply Cabinet with Recessed Shelf & Hinged Wire-Glass Door
  const bottomBase = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.14, 0.62), metalMat);
  bottomBase.position.set(0, 0.07, 0);
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.1, 0.64), metalMat);
  topCap.position.set(0, 1.72, 0);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.66, 0.6), metalMat);
  leftWall.position.set(-0.505, 0.9, 0);
  leftWall.castShadow = true;
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.66, 0.6), metalMat);
  rightWall.position.set(0.505, 0.9, 0);
  rightWall.castShadow = true;
  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(1.04, 1.66, 0.06), metalMat);
  backPlate.position.set(0, 0.9, -0.27);
  const midShelf = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.54), metalMat);
  midShelf.position.set(0, 0.98, -0.01);
  const lowShelf = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.54), metalMat);
  lowShelf.position.set(0, 0.52, -0.01);
  root.add(bottomBase, topCap, leftWall, rightWall, backPlate, midShelf, lowShelf);

  // Hinged Front Door Pivot on left edge
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.48, 0.91, 0.29);

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x94a3b8,
    roughness: 0.25,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const doorFrameBottom = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.54, 0.05), metalMat);
  doorFrameBottom.position.set(0.48, -0.49, 0);
  const doorFrameTop = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.05), metalMat);
  doorFrameTop.position.set(0.48, 0.68, 0);
  const doorFrameLeft = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.05), metalMat);
  doorFrameLeft.position.set(0.05, 0.2, 0);
  const doorFrameRight = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.05), metalMat);
  doorFrameRight.position.set(0.91, 0.2, 0);
  const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.82, 0.025), glassMat);
  doorGlass.position.set(0.48, 0.2, 0);
  const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.06), handleMat);
  doorHandle.position.set(0.88, 0.02, 0.045);
  const glint = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.02), indicatorMat);
  glint.position.set(0.88, 0.2, 0.035);
  doorPivot.add(
    doorFrameBottom,
    doorFrameTop,
    doorFrameLeft,
    doorFrameRight,
    doorGlass,
    doorHandle,
    glint
  );
  root.add(doorPivot);

  itemAnchor.position.set(0, 1.12, 0.04);
  root.add(itemAnchor);

  return {
    root,
    itemAnchor,
    setOpenProgress: (t: number, hasItem = true) => {
      const clamped = Math.max(0, Math.min(1, t));
      const eased = 1 - Math.pow(1 - clamped, 3);
      doorPivot.rotation.y = -eased * (Math.PI * 0.68);
      indicatorMat.emissiveIntensity = hasItem ? (clamped > 0.3 ? 1.5 : 0.9) : 0.08;
    },
  };
}

/**
 * Detailed 20-Step Concrete Staircase with Steel Balusters & Handrails.
 */
export function createStaircaseGroup(
  floorMat: THREE.Material,
  metalTex: THREE.CanvasTexture
): THREE.Group {
  const g = new THREE.Group();
  const stepCount = 20;
  const startZ = -11.5;
  const endZ = 1.5;
  const totalY = 4.2;
  const stepDepth = (endZ - startZ) / stepCount;
  const stepHeight = totalY / stepCount;

  const nosingMat = new THREE.MeshStandardMaterial({
    color: 0x16191b,
    roughness: 0.8,
  });
  const railMat = new THREE.MeshStandardMaterial({
    map: metalTex,
    color: 0x4b5563,
    roughness: 0.35,
    metalness: 0.85,
  });

  for (let i = 0; i < stepCount; i++) {
    const z = startZ + (i + 0.5) * stepDepth;
    const y = (i + 1) * stepHeight;
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(7.0, stepHeight + 0.08, stepDepth + 0.06),
      floorMat
    );
    step.position.set(0, y - stepHeight * 0.5, z);
    step.receiveShadow = true;
    g.add(step);

    const nosing = new THREE.Mesh(new THREE.BoxGeometry(7.02, 0.03, 0.08), nosingMat);
    nosing.position.set(0, y + 0.01, z - stepDepth * 0.45);
    g.add(nosing);
  }

  // Handrails & Vertical Balusters on both sides
  const railLen = Math.hypot(endZ - startZ, totalY);
  const slopeAngle = Math.atan2(totalY, endZ - startZ);
  [-3.45, 3.45].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, railLen, 8), railMat);
    rail.rotation.x = Math.PI / 2 - slopeAngle;
    rail.position.set(rx, totalY / 2 + 0.95, (startZ + endZ) / 2);
    g.add(rail);

    for (let b = 0; b <= 6; b++) {
      const t = b / 6;
      const bz = THREE.MathUtils.lerp(startZ + 0.3, endZ - 0.3, t);
      const by = t * totalY + 0.48;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.96, 6), railMat);
      post.position.set(rx, by, bz);
      g.add(post);
    }
  });

  return g;
}

export function createLockerMesh(
  metalTex: THREE.CanvasTexture,
  metalNormal?: THREE.Texture
): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x3b4846,
    map: metalTex,
    normalMap: metalNormal ?? null,
    roughness: 0.52,
    metalness: 0.72,
  });
  const slatMat = new THREE.MeshStandardMaterial({ color: 0x090c0d, roughness: 0.9 });

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.28, 0.95), bodyMat);
  box.position.y = 1.14;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);

  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.04), slatMat);
    slat.position.set(0, 1.62 + i * 0.11, 0.48);
    g.add(slat);
  }

  const handle = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.22, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xb0b8c0, metalness: 0.88, roughness: 0.22 })
  );
  handle.position.set(0.38, 1.15, 0.5);
  g.add(handle);

  return g;
}

export function createTableMesh(woodTex: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.68,
    metalness: 0.08,
  });
  const legMat = new THREE.MeshStandardMaterial({
    color: 0x2a2e33,
    roughness: 0.4,
    metalness: 0.8,
  });

  const top = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.1, 1.28), topMat);
  top.position.y = 0.88;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  const offsets = [
    [-0.94, -0.52],
    [0.94, -0.52],
    [-0.94, 0.52],
    [0.94, 0.52],
  ];
  for (const [lx, lz] of offsets) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.86, 8), legMat);
    leg.position.set(lx, 0.43, lz);
    g.add(leg);
  }
  return g;
}

export function createHospitalBedMesh(metalTex: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    map: metalTex,
    color: 0x5c6368,
    roughness: 0.45,
    metalness: 0.78,
  });
  const mattressMat = new THREE.MeshStandardMaterial({ color: 0x57544d, roughness: 0.92 });
  const pillowMat = new THREE.MeshStandardMaterial({ color: 0x6b675c, roughness: 0.95 });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 2.2), steelMat);
  frame.position.y = 0.52;
  frame.castShadow = true;
  g.add(frame);

  [
    [-0.5, -1.0],
    [0.5, -1.0],
    [-0.5, 1.0],
    [0.5, 1.0],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.52, 8), steelMat);
    leg.position.set(lx, 0.26, lz);
    g.add(leg);
  });

  const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 0.06), steelMat);
  headboard.position.set(0, 0.85, -1.08);
  g.add(headboard);

  const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.16, 2.08), mattressMat);
  mattress.position.y = 0.64;
  mattress.receiveShadow = true;
  g.add(mattress);

  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.36), pillowMat);
  pillow.position.set(0, 0.75, -0.76);
  g.add(pillow);

  const ivPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.95, 6), steelMat);
  ivPole.position.set(0.7, 0.98, -0.7);
  g.add(ivPole);

  return g;
}

export function createWheelchairMesh(): THREE.Group {
  const g = new THREE.Group();
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0x737b84,
    roughness: 0.32,
    metalness: 0.85,
  });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x1f1918, roughness: 0.85 });

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.52), leatherMat);
  seat.position.y = 0.52;
  g.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.07), leatherMat);
  back.position.set(0, 0.82, -0.24);
  back.rotation.x = -0.12;
  g.add(back);

  [-0.31, 0.31].forEach((side) => {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 8, 18), chromeMat);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(side, 0.32, -0.04);
    wheel.castShadow = true;
    g.add(wheel);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.48), chromeMat);
    arm.position.set(side * 0.9, 0.72, 0);
    g.add(arm);
  });
  return g;
}

export function createCeilingLampFixture(broken = false): THREE.Group {
  const g = new THREE.Group();
  const hoodMat = new THREE.MeshStandardMaterial({
    color: 0x2e3438,
    roughness: 0.55,
    metalness: 0.75,
  });
  const tubeMat = new THREE.MeshStandardMaterial({
    color: 0xd1fae5,
    emissive: 0x99e2d0,
    emissiveIntensity: broken ? 0.25 : 2.2,
    roughness: 0.2,
  });

  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.08, 0.36), hoodMat);
  g.add(hood);

  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.32, 8), tubeMat);
  tube.rotation.z = Math.PI / 2;
  tube.position.y = -0.06;
  if (broken) tube.rotation.x = 0.25;
  g.add(tube);
  return g;
}

export function createGeneratorMesh(
  metalTex: THREE.CanvasTexture,
  metalNormal?: THREE.Texture
): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x8a3014,
    map: metalTex,
    normalMap: metalNormal ?? null,
    roughness: 0.5,
    metalness: 0.68,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3b424c,
    roughness: 0.32,
    metalness: 0.88,
  });
  const indicatorMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 2.5,
    roughness: 0.18,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 1.35), steelMat);
  base.position.y = 0.12;
  g.add(base);

  const engine = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.08, 1.02), frameMat);
  engine.position.y = 0.76;
  engine.castShadow = true;
  g.add(engine);

  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.3, 12), steelMat);
  tank.rotation.z = Math.PI / 2;
  tank.position.set(0.1, 1.4, -0.2);
  g.add(tank);

  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.95, 10), steelMat);
  exhaust.position.set(-0.55, 1.72, 0);
  g.add(exhaust);

  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), indicatorMat);
  bulb.name = 'genIndicator';
  bulb.position.set(0.55, 1.34, 0.46);
  g.add(bulb);

  return g;
}

export function createPineTreeGroup(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x1d140d, roughness: 0.96 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x0c1911, roughness: 0.92 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 3.2, 8), trunkMat);
  trunk.position.y = 1.6;
  g.add(trunk);

  for (let i = 0; i < 4; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.9 - i * 0.34, 2.6, 8), leafMat);
    cone.position.y = 3.2 + i * 1.45;
    g.add(cone);
  }
  g.scale.setScalar(scale);
  return g;
}

export function createDustParticles(
  count: number,
  boundsX: number,
  boundsY: number,
  boundsZ: number,
  colorHex = 0xcbd5e1,
  size = 0.055,
  opacity = 0.32
): THREE.Points {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * boundsX;
    positions[i * 3 + 1] = Math.random() * boundsY;
    positions[i * 3 + 2] = (Math.random() - 0.5) * boundsZ;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: colorHex,
    size,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}

export const HorrorCinemaShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uDanger: { value: 0 },
    uGrain: { value: 0.055 },
    uVignette: { value: 1.15 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uDanger;
    uniform float uGrain;
    uniform float uVignette;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);
      float ab = 0.0018 + uDanger * 0.0088;

      float r = texture2D(tDiffuse, vUv - dir * ab * dist).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv + dir * ab * dist).b;
      vec3 col = vec3(r, g, b);

      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma * 0.88, luma * 0.96, luma * 1.02), col, 0.82);

      float n = (rand(vUv + fract(uTime)) - 0.5) * (uGrain + uDanger * 0.065);
      col += n;

      float vig = smoothstep(0.95, 0.22, dist * uVignette);
      col *= mix(0.26, 1.0, vig);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};
