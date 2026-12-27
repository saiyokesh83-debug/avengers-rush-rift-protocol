import * as THREE from 'three';
import { ARENA_RADIUS } from './constants';
import type { ArenaTextures } from './textures';

export interface FloatingDebrisItem {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  orbitAngle: number;
  orbitRadius: number;
  orbitSpeed: number;
  bobSpeed: number;
  bobAmp: number;
  spin: THREE.Vector3;
  phase: number;
}

export interface ArenaHandle {
  group: THREE.Group;
  portalUniforms: THREE.ShaderMaterial['uniforms'][];
  skyMaterial: THREE.ShaderMaterial;
  portalLights: THREE.PointLight[];
  floatingDebris: FloatingDebrisItem[];
  rimRing: THREE.Mesh;
  portalSpawnPoints: THREE.Vector3[];
  update: (
    elapsed: number,
    dt: number,
    portalColorHex: string,
    theme?: 'multiverse' | 'city' | 'cosmic' | 'throne',
    horizonHex?: string,
    zenithHex?: string
  ) => void;
  dispose: () => void;
}

function createRuneRingTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(216, 180, 254, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(c, c, 232, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(167, 139, 250, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c, c, 206, 0, Math.PI * 2);
  ctx.stroke();

  // Angular geometric glyphs around the ring band
  ctx.strokeStyle = 'rgba(233, 213, 255, 0.92)';
  ctx.lineWidth = 2.6;
  const count = 24;
  for (let i = 0; i < count; i++) {
    const ang = (i * Math.PI * 2) / count;
    ctx.save();
    ctx.translate(c + Math.cos(ang) * 219, c + Math.sin(ang) * 219);
    ctx.rotate(ang + Math.PI / 2);
    ctx.beginPath();
    if (i % 3 === 0) {
      ctx.moveTo(-6, -8);
      ctx.lineTo(0, 8);
      ctx.lineTo(6, -8);
      ctx.moveTo(-5, 0);
      ctx.lineTo(5, 0);
    } else if (i % 3 === 1) {
      ctx.moveTo(-5, -8);
      ctx.lineTo(-5, 8);
      ctx.moveTo(-5, -8);
      ctx.lineTo(5, -2);
      ctx.lineTo(-5, 3);
    } else {
      ctx.moveTo(0, -9);
      ctx.lineTo(6, 0);
      ctx.lineTo(0, 9);
      ctx.lineTo(-6, 0);
      ctx.closePath();
    }
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCosmicArena(
  scene: THREE.Scene,
  textures: ArenaTextures,
  isSoftwareGl: boolean
): ArenaHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // --- Cosmic Nebula Sky Dome Shader ---
  const skyGeo = new THREE.SphereGeometry(145, 32, 20);
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uAccent: { value: new THREE.Color('#8b5cf6') },
      uHorizon: { value: new THREE.Color('#241344') },
      uZenith: { value: new THREE.Color('#050618') },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform float uTime;
      uniform vec3 uAccent;
      uniform vec3 uHorizon;
      uniform vec3 uZenith;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float elev = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

        vec3 bottomCol = uZenith * 0.7;
        vec3 horizonCol = uHorizon;
        vec3 zenithCol = uZenith;

        vec3 col = mix(bottomCol, horizonCol, smoothstep(0.12, 0.52, elev));
        col = mix(col, zenithCol, smoothstep(0.50, 0.94, elev));

        vec2 uv1 = dir.xz / (abs(dir.y) + 0.52) * 2.1 + vec2(uTime * 0.014, -uTime * 0.01);
        float n1 = noise(uv1 * 1.45);
        float n2 = noise(uv1 * 3.1 - vec2(uTime * 0.022, 1.3));
        float nebula = smoothstep(0.38, 0.86, n1 * 0.62 + n2 * 0.38);
        float band = smoothstep(0.10, 0.58, 1.0 - abs(dir.y - 0.16));

        col += uAccent * nebula * band * 0.52;
        col += vec3(0.14, 0.52, 0.92) * smoothstep(0.52, 0.92, n2) * band * 0.18;

        float rift = exp(-abs(dir.y - 0.03) * 12.0);
        col += uAccent * rift * 0.36;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMaterial);
  group.add(skyDome);
  disposables.push(skyGeo, skyMaterial);

  // --- Instanced Starfield ---
  const starCount = 380;
  const starGeo = new THREE.OctahedronGeometry(0.19, 0);
  const starMat = new THREE.MeshBasicMaterial({ color: 0xf3e8ff });
  const stars = new THREE.InstancedMesh(starGeo, starMat, starCount);
  const dummy = new THREE.Object3D();
  const sColor = new THREE.Color();
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const radius = 58 + Math.random() * 62;
    dummy.position.set(
      Math.sin(phi) * Math.cos(theta) * radius,
      Math.max(-20, Math.cos(phi) * radius),
      Math.sin(phi) * Math.sin(theta) * radius
    );
    const sc = 0.45 + Math.random() * 1.75;
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    stars.setMatrixAt(i, dummy.matrix);
    const tint = Math.random();
    if (tint < 0.35) sColor.set('#ffffff');
    else if (tint < 0.72) sColor.set('#d8b4fe');
    else sColor.set('#7dd3fc');
    stars.setColorAt(i, sColor);
  }
  stars.computeBoundingSphere();
  group.add(stars);
  disposables.push(starGeo, starMat);

  // --- Main Multi-Tiered Stone & Metal Battle Platform ---
  const deckGeo = new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS - 0.9, 1.5, 64);
  const deckMat = new THREE.MeshStandardMaterial({
    map: textures.floorColor,
    roughnessMap: textures.floorRoughness,
    emissiveMap: textures.floorEmissive,
    emissive: new THREE.Color('#9333ea'),
    emissiveIntensity: 0.85,
    roughness: 0.56,
    metalness: 0.48,
  });
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.position.y = -0.75;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);
  disposables.push(deckGeo, deckMat);

  // Subtle recessed metallic stepped collar beneath deck
  const collarGeo = new THREE.CylinderGeometry(ARENA_RADIUS + 0.55, ARENA_RADIUS - 0.4, 0.48, 32);
  const metalStructMat = new THREE.MeshStandardMaterial({
    color: '#2d3345',
    roughness: 0.34,
    metalness: 0.86,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#26213c',
    roughness: 0.82,
    metalness: 0.18,
  });
  const collar = new THREE.Mesh(collarGeo, metalStructMat);
  collar.position.y = -1.45;
  group.add(collar);
  disposables.push(collarGeo, metalStructMat, stoneMat);

  // Lower tapered stone reactor citadel hull
  const underHullGeo = new THREE.CylinderGeometry(ARENA_RADIUS - 1.5, 7.6, 5.8, 24);
  const underHull = new THREE.Mesh(underHullGeo, stoneMat);
  underHull.position.y = -4.55;
  group.add(underHull);
  disposables.push(underHullGeo);

  // Glowing outer energy rim torus
  const rimGeo = new THREE.TorusGeometry(ARENA_RADIUS + 0.14, 0.22, 12, 96);
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#e9d5ff',
    emissive: '#9333ea',
    emissiveIntensity: 2.3,
    roughness: 0.18,
    metalness: 0.9,
  });
  const rimRing = new THREE.Mesh(rimGeo, rimMat);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.03;
  group.add(rimRing);
  disposables.push(rimGeo, rimMat);

  // Counter-rotating Glowing Arcane Rune Ring inlaid on arena floor (no Z-fighting)
  const runeTex = createRuneRingTexture();
  const runeOuterMat = new THREE.MeshBasicMaterial({
    map: runeTex,
    color: '#c084fc',
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const runeOuter = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_RADIUS * 1.92, ARENA_RADIUS * 1.92), runeOuterMat);
  runeOuter.rotation.x = -Math.PI / 2;
  runeOuter.position.y = 0.032;
  group.add(runeOuter);

  const runeInnerMat = new THREE.MeshBasicMaterial({
    map: runeTex,
    color: '#38bdf8',
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const runeInner = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_RADIUS * 0.95, ARENA_RADIUS * 0.95), runeInnerMat);
  runeInner.rotation.x = -Math.PI / 2;
  runeInner.position.y = 0.038;
  group.add(runeInner);
  disposables.push(runeTex, runeOuterMat, runeInnerMat, runeOuter.geometry, runeInner.geometry);

  // 16 Stepped carved stone bastion slabs along the arena edge
  const curbGeo = new THREE.BoxGeometry(4.5, 0.56, 1.32);
  const curbInst = new THREE.InstancedMesh(curbGeo, stoneMat, 16);
  curbInst.receiveShadow = true;
  curbInst.castShadow = !isSoftwareGl;
  for (let i = 0; i < 16; i++) {
    const ang = (i * Math.PI * 2) / 16;
    const rad = ARENA_RADIUS + 0.45;
    dummy.position.set(Math.cos(ang) * rad, 0.14, Math.sin(ang) * rad);
    dummy.rotation.set(0, -ang + Math.PI / 2, 0);
    const sc = 0.92 + (i % 3) * 0.05;
    dummy.scale.set(sc, 0.85 + ((i * 5) % 4) * 0.16, 1);
    dummy.updateMatrix();
    curbInst.setMatrixAt(i, dummy.matrix);
  }
  curbInst.computeBoundingSphere();
  group.add(curbInst);
  disposables.push(curbGeo);

  // 8 Metallic Structural Buttresses & Glowing Arcane Pylons framing the arena
  const pylonBaseGeo = new THREE.CylinderGeometry(0.65, 1.05, 1.4, 8);
  const pylonShaftGeo = new THREE.BoxGeometry(0.62, 6.2, 0.72);
  const pylonCapGeo = new THREE.OctahedronGeometry(0.62, 0);
  const stripGeo = new THREE.BoxGeometry(0.16, 5.1, 0.82);
  const runeGlowMat = new THREE.MeshStandardMaterial({
    color: '#f3e8ff',
    emissive: '#a855f7',
    emissiveIntensity: 2.5,
    roughness: 0.15,
    metalness: 0.85,
  });
  const pylonCrystals: THREE.Mesh[] = [];
  disposables.push(pylonBaseGeo, pylonShaftGeo, pylonCapGeo, stripGeo, runeGlowMat);

  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI * 2) / 8 + Math.PI / 8;
    // Skip direct front sightline behind camera so behind-hero view stays unobstructed
    if (Math.sin(ang) > 0.75) continue;

    const rad = ARENA_RADIUS + 2.35;
    const pylonGrp = new THREE.Group();
    pylonGrp.position.set(Math.cos(ang) * rad, -0.5, Math.sin(ang) * rad);
    pylonGrp.lookAt(0, -0.5, 0);

    const base = new THREE.Mesh(pylonBaseGeo, stoneMat);
    base.position.y = 0.7;
    pylonGrp.add(base);

    const shaft = new THREE.Mesh(pylonShaftGeo, metalStructMat);
    shaft.position.y = 4.2;
    shaft.rotation.x = 0.14;
    shaft.castShadow = !isSoftwareGl;
    pylonGrp.add(shaft);

    const strip = new THREE.Mesh(stripGeo, runeGlowMat);
    strip.position.set(0, 4.1, 0.04);
    strip.rotation.x = 0.14;
    pylonGrp.add(strip);

    const crystal = new THREE.Mesh(pylonCapGeo, runeGlowMat);
    crystal.position.set(0, 7.9, 0.42);
    crystal.scale.set(0.68, 1.32, 0.68);
    pylonGrp.add(crystal);
    pylonCrystals.push(crystal);

    group.add(pylonGrp);
  }

  // Outer Floating Fractured Stone Islands (creates rich environmental parallax)
  const islandGeo = new THREE.CylinderGeometry(2.8, 1.6, 1.2, 7);
  const islandConfigs = [
    { x: -24, y: -1.8, z: -12, s: 1.35 },
    { x: 25, y: -0.9, z: -10, s: 1.15 },
    { x: -21, y: 1.6, z: -26, s: 1.65 },
    { x: 22, y: 0.8, z: -25, s: 1.5 },
    { x: 0, y: -2.4, z: -34, s: 1.9 },
  ];
  islandConfigs.forEach((cfg) => {
    const isl = new THREE.Mesh(islandGeo, stoneMat);
    isl.position.set(cfg.x, cfg.y, cfg.z);
    isl.scale.set(cfg.s, cfg.s * 0.9, cfg.s);
    isl.rotation.y = cfg.x * 0.13;
    group.add(isl);
  });
  disposables.push(islandGeo);

  // --- 3 Towering Upgraded Purple Cosmic Rift Portals ---
  const portalUniforms: THREE.ShaderMaterial['uniforms'][] = [];
  const portalOuterRings: THREE.Mesh[] = [];
  const portalLights: THREE.PointLight[] = [];
  const portalPlacements = [
    { angle: -Math.PI / 2, dist: ARENA_RADIUS + 6.8, scale: 1.48 },
    { angle: -Math.PI / 2 - 0.64, dist: ARENA_RADIUS + 7.8, scale: 1.02 },
    { angle: -Math.PI / 2 + 0.64, dist: ARENA_RADIUS + 7.8, scale: 1.02 },
  ];

  const archFrameMat = new THREE.MeshStandardMaterial({
    color: '#222638',
    roughness: 0.42,
    metalness: 0.78,
  });
  disposables.push(archFrameMat);

  portalPlacements.forEach((p, idx) => {
    const pGroup = new THREE.Group();
    const px = Math.cos(p.angle) * p.dist;
    const pz = Math.sin(p.angle) * p.dist;
    pGroup.position.set(px, 4.9 * p.scale, pz);
    pGroup.lookAt(0, 2.2, 0);
    pGroup.scale.setScalar(p.scale);

    // Sculpted metallic gateway ring
    const frameGeo = new THREE.TorusGeometry(4.4, 0.62, 10, 32);
    const frame = new THREE.Mesh(frameGeo, archFrameMat);
    pGroup.add(frame);

    // Counter-rotating rune energy halo ring
    const innerGeo = new THREE.TorusGeometry(3.92, 0.16, 8, 42);
    const inner = new THREE.Mesh(innerGeo, runeGlowMat);
    pGroup.add(inner);

    const outerSpinGeo = new THREE.TorusGeometry(5.15, 0.08, 6, 40, Math.PI * 1.45);
    const outerSpin = new THREE.Mesh(outerSpinGeo, runeGlowMat);
    pGroup.add(outerSpin);
    portalOuterRings.push(outerSpin);

    // Flanking stone obelisk pillars on main portal
    if (idx === 0) {
      [-4.9, 4.9].forEach((sideX) => {
        const flank = new THREE.Mesh(new THREE.BoxGeometry(0.95, 7.6, 1.25), stoneMat);
        flank.position.set(sideX, -1.6, 0.1);
        pGroup.add(flank);
        const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), runeGlowMat);
        cap.position.set(sideX, 2.75, 0.1);
        pGroup.add(cap);
      });
    }

    // Custom GLSL Deep Swirling Rift Vortex Shader
    const discGeo = new THREE.CircleGeometry(3.9, 48);
    const discMat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new THREE.Color('#9333ea') },
        uColorB: { value: new THREE.Color('#38bdf8') },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform vec3 uColorA;
        uniform vec3 uColorB;

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float a = atan(p.y, p.x);

          float swirl = sin(a * 5.0 - r * 12.0 + uTime * 3.3);
          float swirl2 = cos(a * 4.0 + r * 8.5 - uTime * 2.4);
          float vortex = 0.5 + 0.5 * (swirl * 0.58 + swirl2 * 0.42);

          float core = exp(-r * r * 5.5);
          float edge = smoothstep(1.0, 0.72, r);
          float rimGlow = exp(-pow((r - 0.87) * 9.5, 2.0));

          vec3 col = mix(uColorA * 0.42, uColorA * 1.65, vortex);
          col = mix(col, uColorB * 1.45, rimGlow * 0.72);
          col += vec3(0.96, 0.92, 1.0) * core * 1.05;

          float alpha = edge * (0.68 + vortex * 0.3 + rimGlow * 0.45);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    pGroup.add(disc);
    portalUniforms.push(discMat.uniforms);

    if (idx === 0) {
      const pLight = new THREE.PointLight('#a855f7', 22, 48, 1.4);
      pLight.position.set(0, 1.4, 2.8);
      pGroup.add(pLight);
      portalLights.push(pLight);
    }

    group.add(pGroup);
    disposables.push(frameGeo, innerGeo, outerSpinGeo, discGeo, discMat);
  });

  // --- Floating Fractured Cosmic Monoliths & Glowing Shards ---
  const floatingDebris: FloatingDebrisItem[] = [];
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#2a2442',
    roughness: 0.84,
    metalness: 0.22,
    flatShading: true,
  });
  const shardGeo = new THREE.OctahedronGeometry(0.68, 0);
  const shardMat = new THREE.MeshStandardMaterial({
    color: '#e9d5ff',
    emissive: '#9333ea',
    emissiveIntensity: 1.9,
    roughness: 0.16,
    metalness: 0.85,
  });
  disposables.push(rockGeo, rockMat, shardGeo, shardMat);

  for (let i = 0; i < 24; i++) {
    const isCrystal = i % 3 === 0;
    const mesh = new THREE.Mesh(isCrystal ? shardGeo : rockGeo, isCrystal ? shardMat : rockMat);
    const orbitAngle = (i / 24) * Math.PI * 2 + Math.random() * 0.2;
    const orbitRadius = ARENA_RADIUS + 4.4 + (i % 5) * 3.1;
    const baseY = -2.2 + (i % 7) * 2.0;
    const sc = isCrystal ? 0.5 + (i % 3) * 0.28 : 0.72 + (i % 4) * 0.62;
    mesh.scale.set(sc * (0.85 + Math.random() * 0.35), sc * (0.72 + Math.random() * 0.65), sc);
    const basePos = new THREE.Vector3(Math.cos(orbitAngle) * orbitRadius, baseY, Math.sin(orbitAngle) * orbitRadius);
    mesh.position.copy(basePos);
    group.add(mesh);

    floatingDebris.push({
      mesh,
      basePos,
      orbitAngle,
      orbitRadius,
      orbitSpeed: (0.04 + Math.random() * 0.05) * (i % 2 === 0 ? 1 : -1),
      bobSpeed: 0.85 + Math.random() * 1.1,
      bobAmp: 0.45 + Math.random() * 0.8,
      spin: new THREE.Vector3(
        (Math.random() - 0.5) * 0.55,
        (Math.random() - 0.5) * 0.65,
        (Math.random() - 0.5) * 0.4
      ),
      phase: Math.random() * Math.PI * 2,
    });
  }

  // --- Lightweight Ambient Rising Cosmic Dust / Ember Particles ---
  const emberCount = 110;
  const emberPositions = new Float32Array(emberCount * 3);
  const emberSpeeds = new Float32Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    const r = ARENA_RADIUS * (0.45 + Math.random() * 0.9);
    const ang = Math.random() * Math.PI * 2;
    emberPositions[i * 3] = Math.cos(ang) * r;
    emberPositions[i * 3 + 1] = Math.random() * 14 - 1;
    emberPositions[i * 3 + 2] = Math.sin(ang) * r;
    emberSpeeds[i] = 0.55 + Math.random() * 1.15;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
  const emberMat = new THREE.PointsMaterial({
    map: textures.glowSprite,
    color: '#c084fc',
    size: 0.48,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  group.add(emberPoints);
  disposables.push(emberGeo, emberMat);

  // --- Dramatic Balanced Warm-vs-Cool 3-Point Lighting Rig ---
  const hemiLight = new THREE.HemisphereLight('#8b9cf8', '#1c1230', 1.2);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#ffebd2', 2.85);
  keyLight.position.set(16, 30, 18);
  keyLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    keyLight.shadow.mapSize.set(2048, 2048);
    const d = 23;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 72;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
  }
  group.add(keyLight);

  // Strong purple rim backlight separating Doom & hero silhouettes from cosmos
  const rimLight = new THREE.DirectionalLight('#b066ff', 2.25);
  rimLight.position.set(-16, 17, -22);
  group.add(rimLight);

  // Cool cyan fill light from opposite flank for heroic metallic glint
  const fillLight = new THREE.DirectionalLight('#38bdf8', 1.05);
  fillLight.position.set(-22, 10, 14);
  group.add(fillLight);

  // --- Stage-Specific Environmental Set Dressing ---
  // Stage 2: Damaged futuristic city skyline silhouettes around the perimeter
  const cityGroup = new THREE.Group();
  const buildingMat = new THREE.MeshStandardMaterial({
    color: '#1e2029',
    roughness: 0.78,
    metalness: 0.42,
  });
  const winGlowMat = new THREE.MeshStandardMaterial({
    color: '#fca5a5',
    emissive: '#ef4444',
    emissiveIntensity: 1.6,
    roughness: 0.3,
  });
  disposables.push(buildingMat, winGlowMat);
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    if (Math.sin(ang) > 0.78) continue; // Keep camera sightline clear
    const dist = ARENA_RADIUS + 11.5 + (i % 3) * 6.5;
    const h = 10 + (i % 5) * 6.5;
    const w = 3.2 + (i % 3) * 1.4;
    const bMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.9), buildingMat);
    bMesh.position.set(Math.cos(ang) * dist, h * 0.5 - 6.5, Math.sin(ang) * dist);
    bMesh.rotation.z = (i % 2 === 0 ? 1 : -1) * (0.04 + (i % 3) * 0.03);
    bMesh.rotation.y = -ang;
    cityGroup.add(bMesh);
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 0.35, 0.25), winGlowMat);
    beacon.position.set(Math.cos(ang) * (dist - w * 0.48), h * 0.55 - 4.5, Math.sin(ang) * (dist - w * 0.48));
    beacon.lookAt(0, beacon.position.y, 0);
    cityGroup.add(beacon);
    disposables.push(bMesh.geometry, beacon.geometry);
  }
  cityGroup.visible = false;
  group.add(cityGroup);

  // Stage 3: Golden Infinity monolith shards framing Thanos cosmic reach
  const cosmicGroup = new THREE.Group();
  const titanGoldMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    emissive: '#d97706',
    emissiveIntensity: 1.45,
    roughness: 0.22,
    metalness: 0.88,
  });
  const monolithGeo = new THREE.OctahedronGeometry(1.5, 0);
  disposables.push(titanGoldMat, monolithGeo);
  for (let i = 0; i < 6; i++) {
    const ang = -Math.PI + (i / 5) * Math.PI;
    const dist = ARENA_RADIUS + 8.5 + (i % 2) * 3.5;
    const m = new THREE.Mesh(monolithGeo, titanGoldMat);
    m.scale.set(0.85, 3.6 + (i % 2) * 1.4, 0.85);
    m.position.set(Math.cos(ang) * dist, 3.2 + (i % 2) * 1.5, Math.sin(ang) * dist);
    m.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.2;
    cosmicGroup.add(m);
  }
  cosmicGroup.visible = false;
  group.add(cosmicGroup);

  // Stage 4: Multiverse Sovereign Throne Dais framing Doctor Doom's arena
  const throneGroup = new THREE.Group();
  const throneMat = new THREE.MeshStandardMaterial({
    color: '#1b2626',
    roughness: 0.35,
    metalness: 0.84,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    color: '#15803d',
    emissive: '#065f46',
    emissiveIntensity: 0.6,
    roughness: 0.55,
    metalness: 0.35,
  });
  disposables.push(throneMat, bannerMat);
  const dais = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.4, 4.2), throneMat);
  dais.position.set(0, 0.7, -(ARENA_RADIUS + 2.4));
  throneGroup.add(dais);
  const throneBack = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6.2, 0.7), throneMat);
  throneBack.position.set(0, 4.0, -(ARENA_RADIUS + 3.8));
  throneGroup.add(throneBack);
  const throneCrown = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), runeGlowMat);
  throneCrown.position.set(0, 7.6, -(ARENA_RADIUS + 3.6));
  throneGroup.add(throneCrown);
  [-7.2, 7.2].forEach((bx) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 8.8, 1.1), throneMat);
    pillar.position.set(bx, 4.2, -(ARENA_RADIUS + 1.8));
    throneGroup.add(pillar);
    const banner = new THREE.Mesh(new THREE.BoxGeometry(1.3, 5.2, 0.14), bannerMat);
    banner.position.set(bx, 4.4, -(ARENA_RADIUS + 1.15));
    throneGroup.add(banner);
    disposables.push(pillar.geometry, banner.geometry);
  });
  disposables.push(dais.geometry, throneBack.geometry, throneCrown.geometry);
  group.add(throneGroup);

  const portalSpawnPoints = [
    new THREE.Vector3(0, 0, -(ARENA_RADIUS - 3.6)),
    new THREE.Vector3(-10.5, 0, -(ARENA_RADIUS - 6.8)),
    new THREE.Vector3(10.5, 0, -(ARENA_RADIUS - 6.8)),
  ];

  scene.add(group);

  const targetColor = new THREE.Color('#9333ea');
  const currentPortalColor = new THREE.Color('#9333ea');
  const targetHorizon = new THREE.Color('#241344');
  const targetZenith = new THREE.Color('#050618');

  const update = (
    elapsed: number,
    dt: number,
    portalColorHex: string,
    theme: 'multiverse' | 'city' | 'cosmic' | 'throne' = 'throne',
    horizonHex = '#241344',
    zenithHex = '#050618'
  ) => {
    targetColor.set(portalColorHex);
    currentPortalColor.lerp(targetColor, Math.min(1, dt * 3.0));
    targetHorizon.set(horizonHex);
    targetZenith.set(zenithHex);

    cityGroup.visible = theme === 'city';
    cosmicGroup.visible = theme === 'cosmic';
    throneGroup.visible = theme === 'throne';

    skyMaterial.uniforms.uTime.value = elapsed;
    skyMaterial.uniforms.uAccent.value.copy(currentPortalColor);
    skyMaterial.uniforms.uHorizon.value.lerp(targetHorizon, Math.min(1, dt * 3.0));
    skyMaterial.uniforms.uZenith.value.lerp(targetZenith, Math.min(1, dt * 3.0));

    deckMat.emissive.copy(currentPortalColor);
    deckMat.emissiveIntensity = 0.65 + Math.sin(elapsed * 1.9) * 0.16;
    rimMat.emissive.copy(currentPortalColor);
    runeGlowMat.emissive.copy(currentPortalColor);
    shardMat.emissive.copy(currentPortalColor);
    runeOuterMat.color.copy(currentPortalColor);
    emberMat.color.copy(currentPortalColor);

    runeOuter.rotation.z = elapsed * 0.09;
    runeInner.rotation.z = -elapsed * 0.19;

    pylonCrystals.forEach((c, idx) => {
      c.rotation.y = elapsed * 1.2 + idx;
      c.position.y = 7.9 + Math.sin(elapsed * 2.2 + idx * 0.9) * 0.18;
    });
    portalOuterRings.forEach((r, idx) => {
      r.rotation.z = elapsed * (idx % 2 === 0 ? 0.45 : -0.58);
    });

    if (cosmicGroup.visible) {
      cosmicGroup.children.forEach((m, i) => {
        m.rotation.y = elapsed * 0.45 + i;
      });
    }

    portalUniforms.forEach((u, i) => {
      u.uTime.value = elapsed + i * 1.3;
      u.uColorA.value.copy(currentPortalColor);
    });
    portalLights.forEach((pl) => {
      pl.color.copy(currentPortalColor);
      pl.intensity = 20 + Math.sin(elapsed * 2.5) * 4.0;
    });

    for (let i = 0; i < floatingDebris.length; i++) {
      const d = floatingDebris[i];
      d.orbitAngle += d.orbitSpeed * dt;
      d.mesh.position.x = Math.cos(d.orbitAngle) * d.orbitRadius;
      d.mesh.position.z = Math.sin(d.orbitAngle) * d.orbitRadius;
      d.mesh.position.y = d.basePos.y + Math.sin(elapsed * d.bobSpeed + d.phase) * d.bobAmp;
      d.mesh.rotation.x += d.spin.x * dt;
      d.mesh.rotation.y += d.spin.y * dt;
      d.mesh.rotation.z += d.spin.z * dt;
    }

    const posAttr = emberGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < emberCount; i++) {
      let y = posAttr.getY(i) + emberSpeeds[i] * dt;
      if (y > 14) y = -1;
      posAttr.setY(i, y);
    }
    posAttr.needsUpdate = true;
  };

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
    scene.remove(group);
  };

  return {
    group,
    portalUniforms,
    skyMaterial,
    portalLights,
    floatingDebris,
    rimRing,
    portalSpawnPoints,
    update,
    dispose,
  };
}
