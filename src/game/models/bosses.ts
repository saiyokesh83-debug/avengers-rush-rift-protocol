import * as THREE from 'three';
import type { BossId } from '../types';
import type { ArenaTextures } from '../textures';
import {
  attachHitFlashTracking,
  createContactShadow,
  disposeGroupResources,
  type RiggedCharacter,
} from './modelRegistry';

function setShadows(group: THREE.Group, castShadow: boolean): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = false;
    }
  });
}

function makeCapsuleLimb(radius: number, length: number, mat: THREE.Material, y: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 6, 12), mat);
  m.position.y = y;
  return m;
}

export function createBossModel(
  bossId: BossId,
  textures: ArenaTextures,
  scale: number,
  isSoftwareGl: boolean
): RiggedCharacter {
  let rig: RiggedCharacter;
  if (bossId === 'doom') rig = buildDoctorDoom(textures, isSoftwareGl);
  else if (bossId === 'loki') rig = buildLoki(textures, isSoftwareGl);
  else if (bossId === 'ultron') rig = buildUltron(textures, isSoftwareGl);
  else rig = buildThanos(textures, isSoftwareGl);

  rig.root.scale.setScalar(scale);
  return rig;
}

function buildDoctorDoom(textures: ArenaTextures, isSoftwareGl: boolean): RiggedCharacter {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const doomSteel = new THREE.MeshStandardMaterial({
    color: '#9ca3af',
    metalness: 0.92,
    roughness: 0.24,
  });
  const darkIron = new THREE.MeshStandardMaterial({
    color: '#2a303c',
    metalness: 0.85,
    roughness: 0.42,
  });
  const latveriaGreen = new THREE.MeshStandardMaterial({
    color: '#14532d',
    roughness: 0.78,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });
  const goldClasp = new THREE.MeshStandardMaterial({
    color: '#eab308',
    metalness: 0.92,
    roughness: 0.18,
  });
  const doomArcane = new THREE.MeshStandardMaterial({
    color: '#bbf7d0',
    emissive: '#22c55e',
    emissiveIntensity: 3.1,
    roughness: 0.1,
  });
  const riftViolet = new THREE.MeshStandardMaterial({
    color: '#e9d5ff',
    emissive: '#a855f7',
    emissiveIntensity: 2.8,
    roughness: 0.1,
  });

  // Heavy armored legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.29, 0.98, 0);
  leftLeg.add(makeCapsuleLimb(0.17, 0.56, doomSteel, -0.34));
  const lGreave = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.44), darkIron);
  lGreave.position.set(0, -0.82, 0.08);
  leftLeg.add(lGreave);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.29, 0.98, 0);
  rightLeg.add(makeCapsuleLimb(0.17, 0.56, doomSteel, -0.34));
  const rGreave = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.44), darkIron);
  rGreave.position.set(0, -0.82, 0.08);
  rightLeg.add(rGreave);
  body.add(rightLeg);

  // Armored tunic & Latverian green tabard
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.32, 0.34, 8), goldClasp);
  waist.position.y = 1.02;
  body.add(waist);

  const tabard = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.72, 0.08), latveriaGreen);
  tabard.position.set(0, 0.66, 0.28);
  body.add(tabard);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.36, 0.82, 8), doomSteel);
  chest.position.y = 1.5;
  chest.scale.set(1.18, 1, 0.76);
  body.add(chest);

  const tunic = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.64, 0.52), latveriaGreen);
  tunic.position.set(0, 1.46, 0.04);
  body.add(tunic);

  // Signature twin gold cloak clasps & emerald chest sigil
  [-0.32, 0.32].forEach((x) => {
    const clasp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 12), goldClasp);
    clasp.rotation.x = Math.PI / 2;
    clasp.position.set(x, 1.72, 0.36);
    body.add(clasp);
  });
  const gorget = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.075, 8, 20), goldClasp);
  gorget.rotation.x = Math.PI / 2.2;
  gorget.position.set(0, 1.88, 0.04);
  body.add(gorget);
  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), doomArcane);
  chestCore.position.set(0, 1.5, 0.34);
  chestCore.scale.set(0.95, 1.25, 0.35);
  body.add(chestCore);

  // Towering Emerald Sovereign Cloak & Armored Shoulder Mantle
  const mantle = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.32, 0.62), latveriaGreen);
  mantle.position.set(0, 1.88, -0.06);
  body.add(mantle);
  const capeGeo = new THREE.BoxGeometry(1.48, 1.82, 0.08);
  capeGeo.translate(0, -0.88, 0);
  const cape = new THREE.Mesh(capeGeo, latveriaGreen);
  cape.position.set(0, 1.9, -0.36);
  body.add(cape);

  // Heavy Armored Pauldrons & Arcane Gauntlets
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.78, 1.72, 0);
  const lPauldron = new THREE.Mesh(new THREE.SphereGeometry(0.31, 12, 10), doomSteel);
  lPauldron.scale.set(1.18, 0.9, 1.12);
  leftArm.add(lPauldron);
  const lTrim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 6, 16), goldClasp);
  lTrim.rotation.y = Math.PI / 2;
  lTrim.position.set(-0.08, 0, 0);
  leftArm.add(lTrim);
  leftArm.add(makeCapsuleLimb(0.155, 0.56, darkIron, -0.4));
  const lGauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.145, 0.4, 8), doomSteel);
  lGauntlet.position.y = -0.74;
  leftArm.add(lGauntlet);
  const lRune = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 10), doomArcane);
  lRune.position.y = -0.96;
  leftArm.add(lRune);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.78, 1.72, 0);
  const rPauldron = new THREE.Mesh(new THREE.SphereGeometry(0.31, 12, 10), doomSteel);
  rPauldron.scale.set(1.18, 0.9, 1.12);
  rightArm.add(rPauldron);
  const rTrim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 6, 16), goldClasp);
  rTrim.rotation.y = Math.PI / 2;
  rTrim.position.set(0.08, 0, 0);
  rightArm.add(rTrim);
  rightArm.add(makeCapsuleLimb(0.155, 0.56, darkIron, -0.4));
  const rGauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.145, 0.4, 8), doomSteel);
  rGauntlet.position.y = -0.74;
  rightArm.add(rGauntlet);
  const rRune = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 10), riftViolet);
  rRune.position.y = -0.96;
  rightArm.add(rRune);
  body.add(rightArm);

  // Hooded Head & Iconic Silver Mask
  const head = new THREE.Group();
  head.position.set(0, 2.12, 0.04);
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.39, 0.62, 10), latveriaGreen);
  hood.position.set(0, 0.06, -0.05);
  head.add(hood);
  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.39, 0.23), doomSteel);
  mask.position.set(0, 0.02, 0.14);
  head.add(mask);
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 0.08), darkIron);
  brow.position.set(0, 0.16, 0.24);
  head.add(brow);
  [-0.085, 0.085].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.042, 0.05), doomArcane);
    eye.position.set(x, 0.08, 0.255);
    head.add(eye);
  });
  body.add(head);

  // Dual Counter-Rotating Arcane Latverian Sigil Rings around Doom
  const orbitRing = new THREE.Group();
  orbitRing.position.y = 1.55;
  const ringTorus = new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.036, 8, 48), doomArcane);
  ringTorus.rotation.x = Math.PI / 2;
  orbitRing.add(ringTorus);
  const outerRuneRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.022, 6, 48), riftViolet);
  outerRuneRing.rotation.x = Math.PI / 2.35;
  orbitRing.add(outerRuneRing);
  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI * 2) / 6;
    const node = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.125, 0),
      i % 2 === 0 ? riftViolet : doomArcane
    );
    node.position.set(Math.cos(ang) * 1.26, Math.sin(ang * 2) * 0.12, Math.sin(ang) * 1.26);
    orbitRing.add(node);
  }
  root.add(orbitRing);

  // Animated Cooperative Rift Aegis Energy Dome (GLSL Fresnel + Pulse Scanlines + Hit Flash)
  const shieldUniforms: THREE.ShaderMaterial['uniforms'] = {
    uTime: { value: 0 },
    uHit: { value: 0 },
    uColorA: { value: new THREE.Color('#a855f7') },
    uColorB: { value: new THREE.Color('#22c55e') },
  };
  const shieldMat = new THREE.ShaderMaterial({
    uniforms: shieldUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uHit;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(n, v)), 2.2);

        // Moving arcane latitude/longitude lattice
        float lat = sin(vLocalPos.y * 14.0 - uTime * 3.8);
        float lon = sin(atan(vLocalPos.z, vLocalPos.x) * 12.0 + uTime * 1.4);
        float grid = smoothstep(0.68, 0.96, max(lat, lon));

        // Vertical energy pulse wave
        float wave = 0.5 + 0.5 * sin(vLocalPos.y * 4.5 - uTime * 4.2);

        vec3 col = mix(uColorA, uColorB, wave * 0.45 + grid * 0.35);
        col = mix(col, vec3(1.0, 0.98, 0.85), uHit * 0.85);

        float alpha = (fresnel * 0.65 + grid * 0.32 + uHit * 0.45) * 0.85;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
  const shieldBubble = new THREE.Mesh(new THREE.SphereGeometry(1.72, 28, 22), shieldMat);
  shieldBubble.position.y = 1.35;
  shieldBubble.visible = false;
  root.add(shieldBubble);

  // Subtle floor rune circle beneath Doom for boss presence
  const bossBaseRing = new THREE.Mesh(
    new THREE.RingGeometry(1.38, 1.56, 40),
    new THREE.MeshBasicMaterial({
      color: '#22c55e',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  bossBaseRing.rotation.x = -Math.PI / 2;
  bossBaseRing.position.y = 0.05;
  root.add(bossBaseRing);

  setShadows(root, !isSoftwareGl);
  const contactShadow = createContactShadow(textures.contactShadow, 1.58, 0.68);
  root.add(contactShadow);
  const { hitFlashMaterials, baseEmissives } = attachHitFlashTracking(body);

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    cape,
    core: chestCore,
    orbitRing,
    shieldBubble,
    shieldUniforms,
    contactShadow,
    hitFlashMaterials,
    baseEmissives,
    attackTimer: 0,
    attackDuration: 0.3,
    meleePose: 'none',
    castTimer: 0,
    hitFlashTimer: 0,
    shieldHitTimer: 0,
    isProceduralPlaceholder: true,
    dispose: () => disposeGroupResources(root),
  };
}

function buildLoki(textures: ArenaTextures, isSoftwareGl: boolean): RiggedCharacter {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const emerald = new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.52, metalness: 0.25 });
  const gold = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.9, roughness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.7, metalness: 0.3 });
  const skin = new THREE.MeshStandardMaterial({ color: '#e5c1a1', roughness: 0.65 });
  const magic = new THREE.MeshStandardMaterial({
    color: '#86efac',
    emissive: '#22c55e',
    emissiveIntensity: 3.0,
    roughness: 0.1,
  });

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.2, 0.94, 0);
  leftLeg.add(makeCapsuleLimb(0.11, 0.56, dark, -0.34));
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.2, 0.94, 0);
  rightLeg.add(makeCapsuleLimb(0.11, 0.56, dark, -0.34));
  body.add(rightLeg);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.24, 0.78, 8), emerald);
  torso.position.y = 1.44;
  torso.scale.set(1.08, 1, 0.7);
  body.add(torso);
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.44), gold);
  chestPlate.position.set(0, 1.68, 0.08);
  body.add(chestPlate);

  const capeGeo = new THREE.BoxGeometry(0.95, 1.55, 0.05);
  capeGeo.translate(0, -0.75, 0);
  const cape = new THREE.Mesh(capeGeo, emerald);
  cape.position.set(0, 1.78, -0.26);
  body.add(cape);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.52, 1.66, 0);
  leftArm.add(makeCapsuleLimb(0.1, 0.5, dark, -0.36));
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.52, 1.66, 0);
  rightArm.add(makeCapsuleLimb(0.1, 0.5, dark, -0.36));
  // Mind Scepter staff
  const staff = new THREE.Group();
  staff.position.set(0, -0.72, 0.14);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.65, 8), gold);
  pole.position.y = 0.25;
  staff.add(pole);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), magic);
  gem.position.y = 1.12;
  staff.add(gem);
  rightArm.add(staff);
  body.add(rightArm);

  // Head + Iconic Curved Golden Horns
  const head = new THREE.Group();
  head.position.set(0, 2.04, 0.02);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), skin));
  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 8, 16), gold);
  crown.rotation.x = Math.PI / 2;
  crown.position.y = 0.14;
  head.add(crown);
  [-0.2, 0.2].forEach((x, idx) => {
    const horn = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.045, 8, 16, Math.PI * 0.9), gold);
    horn.position.set(x * 0.85, 0.34, 0.08);
    horn.rotation.y = idx === 0 ? -0.55 : 0.55;
    horn.rotation.z = idx === 0 ? 0.5 : -0.5;
    head.add(horn);
  });
  body.add(head);

  setShadows(root, !isSoftwareGl);
  const contactShadow = createContactShadow(textures.contactShadow, 1.25, 0.54);
  root.add(contactShadow);
  const { hitFlashMaterials, baseEmissives } = attachHitFlashTracking(body);

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    cape,
    weapon: staff,
    contactShadow,
    hitFlashMaterials,
    baseEmissives,
    attackTimer: 0,
    attackDuration: 0.3,
    meleePose: 'none',
    castTimer: 0,
    hitFlashTimer: 0,
    shieldHitTimer: 0,
    isProceduralPlaceholder: true,
    dispose: () => disposeGroupResources(root),
  };
}

function buildUltron(textures: ArenaTextures, isSoftwareGl: boolean): RiggedCharacter {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const chrome = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.95,
    roughness: 0.18,
  });
  const gunmetal = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.88,
    roughness: 0.35,
  });
  const crimsonGlow = new THREE.MeshStandardMaterial({
    color: '#fecaca',
    emissive: '#ef4444',
    emissiveIntensity: 3.3,
    roughness: 0.1,
  });

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.26, 0.98, 0);
  leftLeg.add(makeCapsuleLimb(0.14, 0.58, chrome, -0.34));
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.26, 0.98, 0);
  rightLeg.add(makeCapsuleLimb(0.14, 0.58, chrome, -0.34));
  body.add(rightLeg);

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.42, 8), gunmetal);
  spine.position.y = 1.08;
  body.add(spine);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.3, 0.78, 8), chrome);
  chest.position.y = 1.56;
  chest.scale.set(1.22, 1, 0.76);
  body.add(chest);

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), crimsonGlow);
  core.position.set(0, 1.58, 0.36);
  body.add(core);

  // Back thruster fins
  [-0.36, 0.36].forEach((x) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.42), gunmetal);
    fin.position.set(x, 1.72, -0.38);
    fin.rotation.z = x > 0 ? -0.35 : 0.35;
    body.add(fin);
  });

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.74, 1.74, 0);
  leftArm.add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.38), chrome));
  leftArm.add(makeCapsuleLimb(0.13, 0.52, gunmetal, -0.4));
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.74, 1.74, 0);
  rightArm.add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.38), chrome));
  rightArm.add(makeCapsuleLimb(0.13, 0.52, gunmetal, -0.4));
  body.add(rightArm);

  const head = new THREE.Group();
  head.position.set(0, 2.12, 0.04);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 12), chrome);
  skull.scale.set(0.92, 1.15, 1.05);
  head.add(skull);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.14), crimsonGlow);
  visor.position.set(0, 0.05, 0.22);
  head.add(visor);
  [-0.24, 0.24].forEach((x) => {
    const antenna = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.34, 6), chrome);
    antenna.position.set(x, 0.05, 0.02);
    head.add(antenna);
  });
  body.add(head);

  setShadows(root, !isSoftwareGl);
  const contactShadow = createContactShadow(textures.contactShadow, 1.38, 0.58);
  root.add(contactShadow);
  const { hitFlashMaterials, baseEmissives } = attachHitFlashTracking(body);

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    core,
    contactShadow,
    hitFlashMaterials,
    baseEmissives,
    attackTimer: 0,
    attackDuration: 0.3,
    meleePose: 'none',
    castTimer: 0,
    hitFlashTimer: 0,
    shieldHitTimer: 0,
    isProceduralPlaceholder: true,
    dispose: () => disposeGroupResources(root),
  };
}

function buildThanos(textures: ArenaTextures, isSoftwareGl: boolean): RiggedCharacter {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const titanGold = new THREE.MeshStandardMaterial({
    color: '#d4a029',
    metalness: 0.9,
    roughness: 0.24,
  });
  const titanNavy = new THREE.MeshStandardMaterial({
    color: '#1e1b4b',
    metalness: 0.65,
    roughness: 0.42,
  });
  const titanSkin = new THREE.MeshStandardMaterial({
    color: '#6b4c7a',
    roughness: 0.68,
    metalness: 0.08,
  });

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.32, 0.98, 0);
  leftLeg.add(makeCapsuleLimb(0.2, 0.54, titanNavy, -0.34));
  const lBoot = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.48), titanGold);
  lBoot.position.set(0, -0.82, 0.08);
  leftLeg.add(lBoot);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.32, 0.98, 0);
  rightLeg.add(makeCapsuleLimb(0.2, 0.54, titanNavy, -0.34));
  const rBoot = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.48), titanGold);
  rBoot.position.set(0, -0.82, 0.08);
  rightLeg.add(rBoot);
  body.add(rightLeg);

  // Massive titan torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.4, 0.88, 8), titanGold);
  torso.position.y = 1.52;
  torso.scale.set(1.18, 1, 0.82);
  body.add(torso);
  const sash = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.36, 0.66), titanNavy);
  sash.position.set(0, 1.18, 0);
  body.add(sash);

  // Left Arm with Infinity Gauntlet & 6 glowing stones
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.84, 1.76, 0);
  leftArm.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.46), titanGold));
  leftArm.add(makeCapsuleLimb(0.18, 0.52, titanSkin, -0.4));
  const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.44, 8), titanGold);
  gauntlet.position.y = -0.78;
  leftArm.add(gauntlet);
  const stoneColors = ['#ef4444', '#3b82f6', '#a855f7', '#f59e0b', '#22c55e', '#facc15'];
  stoneColors.forEach((col, i) => {
    const stone = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 8, 8),
      new THREE.MeshBasicMaterial({ color: col })
    );
    stone.position.set(-0.14 + (i % 3) * 0.14, -0.72 - Math.floor(i / 3) * 0.14, 0.19);
    leftArm.add(stone);
  });
  body.add(leftArm);

  // Right Arm with Twin-Blade Broadsword
  const rightArm = new THREE.Group();
  rightArm.position.set(0.84, 1.76, 0);
  rightArm.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.46), titanGold));
  rightArm.add(makeCapsuleLimb(0.18, 0.52, titanSkin, -0.4));
  const bladeGrp = new THREE.Group();
  bladeGrp.position.set(0, -0.82, 0.25);
  bladeGrp.rotation.x = Math.PI * 0.35;
  const sword = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 2.35, 0.06),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.94, roughness: 0.16 })
  );
  bladeGrp.add(sword);
  rightArm.add(bladeGrp);
  body.add(rightArm);

  const head = new THREE.Group();
  head.position.set(0, 2.16, 0.05);
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), titanSkin);
  cranium.scale.set(0.95, 1.12, 1.02);
  head.add(cranium);
  const chin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.24), titanSkin);
  chin.position.set(0, -0.18, 0.16);
  head.add(chin);
  const helm = new THREE.Mesh(
    new THREE.SphereGeometry(0.295, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    titanGold
  );
  head.add(helm);
  body.add(head);

  setShadows(root, !isSoftwareGl);
  const contactShadow = createContactShadow(textures.contactShadow, 1.55, 0.65);
  root.add(contactShadow);
  const { hitFlashMaterials, baseEmissives } = attachHitFlashTracking(body);

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weapon: bladeGrp,
    contactShadow,
    hitFlashMaterials,
    baseEmissives,
    attackTimer: 0,
    attackDuration: 0.3,
    meleePose: 'none',
    castTimer: 0,
    hitFlashTimer: 0,
    shieldHitTimer: 0,
    isProceduralPlaceholder: true,
    dispose: () => disposeGroupResources(root),
  };
}
