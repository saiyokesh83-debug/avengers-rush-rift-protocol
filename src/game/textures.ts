import * as THREE from 'three';

export interface ArenaTextures {
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  floorEmissive: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  shieldFace: THREE.CanvasTexture;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ArenaTextures {
  const size = 1024;
  const cx = size / 2;
  const cy = size / 2;

  // --- Arena Floor Color Map ---
  const [colCanvas, col] = makeCanvas(size);
  const bgGrad = col.createRadialGradient(cx, cy, 40, cx, cy, size * 0.5);
  bgGrad.addColorStop(0, '#27233f');
  bgGrad.addColorStop(0.38, '#19172e');
  bgGrad.addColorStop(0.75, '#131122');
  bgGrad.addColorStop(1, '#0a0914');
  col.fillStyle = bgGrad;
  col.fillRect(0, 0, size, size);

  // Subtle carved basalt noise tiles
  for (let i = 0; i < 650; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const r = Math.sqrt(i / 650) * size * 0.49;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    col.fillStyle = i % 2 === 0 ? 'rgba(130, 120, 185, 0.04)' : 'rgba(10, 8, 22, 0.09)';
    col.beginPath();
    col.arc(x, y, 8 + (i % 18), 0, Math.PI * 2);
    col.fill();
  }

  // Hexagonal arcane stone inlays
  col.strokeStyle = 'rgba(148, 130, 210, 0.22)';
  col.lineWidth = 2;
  const hexR = 64;
  for (let row = -9; row <= 9; row++) {
    for (let colIdx = -9; colIdx <= 9; colIdx++) {
      const hx = cx + colIdx * hexR * 1.5;
      const hy = cy + row * hexR * Math.sqrt(3) + (colIdx % 2 === 0 ? 0 : (hexR * Math.sqrt(3)) / 2);
      const dist = Math.hypot(hx - cx, hy - cy);
      if (dist > size * 0.46) continue;
      col.beginPath();
      for (let s = 0; s < 6; s++) {
        const ang = (s * Math.PI) / 3;
        const px = hx + Math.cos(ang) * (hexR - 3);
        const py = hy + Math.sin(ang) * (hexR - 3);
        if (s === 0) col.moveTo(px, py);
        else col.lineTo(px, py);
      }
      col.closePath();
      col.stroke();
    }
  }

  // Concentric metallic battle rings
  const ringRadii = [110, 210, 325, 430, 476];
  ringRadii.forEach((r, idx) => {
    col.strokeStyle = idx === 4 ? '#9366ff' : idx % 2 === 0 ? '#5b5280' : '#7b64b8';
    col.lineWidth = idx === 4 ? 10 : idx === 2 ? 6 : 3;
    col.beginPath();
    col.arc(cx, cy, r, 0, Math.PI * 2);
    col.stroke();
  });

  // Radial rift compass lines (12 divisions)
  for (let i = 0; i < 12; i++) {
    const ang = (i * Math.PI * 2) / 12;
    col.strokeStyle = i % 3 === 0 ? 'rgba(175, 130, 255, 0.48)' : 'rgba(110, 95, 170, 0.25)';
    col.lineWidth = i % 3 === 0 ? 4 : 2;
    col.beginPath();
    col.moveTo(cx + Math.cos(ang) * 110, cy + Math.sin(ang) * 110);
    col.lineTo(cx + Math.cos(ang) * 476, cy + Math.sin(ang) * 476);
    col.stroke();
  }

  // Central sigil star
  col.strokeStyle = 'rgba(192, 132, 252, 0.65)';
  col.lineWidth = 4;
  col.beginPath();
  for (let i = 0; i <= 8; i++) {
    const ang = (i * Math.PI * 2) / 8;
    const rad = i % 2 === 0 ? 106 : 48;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    if (i === 0) col.moveTo(px, py);
    else col.lineTo(px, py);
  }
  col.closePath();
  col.stroke();

  const floorColor = new THREE.CanvasTexture(colCanvas);
  floorColor.colorSpace = THREE.SRGBColorSpace;
  floorColor.anisotropy = maxAnisotropy;

  // --- Arena Floor Roughness Map ---
  const [roughCanvas, rough] = makeCanvas(512);
  rough.fillStyle = '#9a9a9a';
  rough.fillRect(0, 0, 512, 512);
  // Smoother metallic inlaid rings
  rough.strokeStyle = '#383838';
  [55, 105, 162, 215, 238].forEach((r, idx) => {
    rough.lineWidth = idx === 4 ? 7 : 4;
    rough.beginPath();
    rough.arc(256, 256, r, 0, Math.PI * 2);
    rough.stroke();
  });
  for (let i = 0; i < 400; i++) {
    const a = i * 1.9;
    const r = Math.sqrt(i / 400) * 245;
    rough.fillStyle = i % 2 === 0 ? 'rgba(200,200,200,0.08)' : 'rgba(60,60,60,0.1)';
    rough.beginPath();
    rough.arc(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 6 + (i % 10), 0, Math.PI * 2);
    rough.fill();
  }
  const floorRoughness = new THREE.CanvasTexture(roughCanvas);
  floorRoughness.anisotropy = maxAnisotropy;

  // --- Arena Floor Emissive Map ---
  const [emCanvas, em] = makeCanvas(512);
  em.fillStyle = '#000000';
  em.fillRect(0, 0, 512, 512);
  em.strokeStyle = '#7c3aed';
  em.lineWidth = 4;
  em.beginPath();
  em.arc(256, 256, 238, 0, Math.PI * 2);
  em.stroke();
  em.strokeStyle = '#9333ea';
  em.lineWidth = 2.5;
  em.beginPath();
  em.arc(256, 256, 162, 0, Math.PI * 2);
  em.stroke();
  em.strokeStyle = '#6366f1';
  em.lineWidth = 2;
  em.beginPath();
  em.arc(256, 256, 55, 0, Math.PI * 2);
  em.stroke();
  for (let i = 0; i < 12; i++) {
    const ang = (i * Math.PI * 2) / 12;
    if (i % 3 !== 0) continue;
    em.strokeStyle = '#a855f7';
    em.lineWidth = 2;
    em.beginPath();
    em.moveTo(256 + Math.cos(ang) * 55, 256 + Math.sin(ang) * 55);
    em.lineTo(256 + Math.cos(ang) * 238, 256 + Math.sin(ang) * 238);
    em.stroke();
  }
  const floorEmissive = new THREE.CanvasTexture(emCanvas);
  floorEmissive.colorSpace = THREE.SRGBColorSpace;
  floorEmissive.anisotropy = maxAnisotropy;

  // --- Soft Contact Shadow ---
  const [shCanvas, sh] = makeCanvas(128);
  const shGrad = sh.createRadialGradient(64, 64, 6, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  shGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  shGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  sh.fillStyle = shGrad;
  sh.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shCanvas);

  // --- Additive Glow Sprite ---
  const [glCanvas, gl] = makeCanvas(128);
  const glGrad = gl.createRadialGradient(64, 64, 2, 64, 64, 62);
  glGrad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  glGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0.65)');
  glGrad.addColorStop(0.65, 'rgba(255, 255, 255, 0.16)');
  glGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  gl.fillStyle = glGrad;
  gl.fillRect(0, 0, 128, 128);
  const glowSprite = new THREE.CanvasTexture(glCanvas);
  glowSprite.colorSpace = THREE.SRGBColorSpace;

  // --- Captain America Vibranium Shield Texture ---
  const [sdCanvas, sd] = makeCanvas(256);
  const sc = 128;
  sd.fillStyle = '#c81e1e';
  sd.beginPath();
  sd.arc(sc, sc, 124, 0, Math.PI * 2);
  sd.fill();
  sd.fillStyle = '#e5e7eb';
  sd.beginPath();
  sd.arc(sc, sc, 96, 0, Math.PI * 2);
  sd.fill();
  sd.fillStyle = '#c81e1e';
  sd.beginPath();
  sd.arc(sc, sc, 68, 0, Math.PI * 2);
  sd.fill();
  sd.fillStyle = '#1e3a8a';
  sd.beginPath();
  sd.arc(sc, sc, 42, 0, Math.PI * 2);
  sd.fill();
  // Five-point vibranium star
  sd.fillStyle = '#f8fafc';
  sd.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 34 : 14;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = sc + Math.cos(ang) * r;
    const py = sc + Math.sin(ang) * r;
    if (i === 0) sd.moveTo(px, py);
    else sd.lineTo(px, py);
  }
  sd.closePath();
  sd.fill();
  const shieldFace = new THREE.CanvasTexture(sdCanvas);
  shieldFace.colorSpace = THREE.SRGBColorSpace;
  shieldFace.anisotropy = maxAnisotropy;

  return {
    floorColor,
    floorRoughness,
    floorEmissive,
    contactShadow,
    glowSprite,
    shieldFace,
  };
}
