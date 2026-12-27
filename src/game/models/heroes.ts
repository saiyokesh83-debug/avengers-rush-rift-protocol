import * as THREE from 'three';
import type { HeroId } from '../types';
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

function makeCapsuleLimb(
  radius: number,
  length: number,
  mat: THREE.Material,
  yOffset: number
): THREE.Mesh {
  const geo = new THREE.CapsuleGeometry(radius, length, 6, 12);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = yOffset;
  return mesh;
}

export function createHeroModel(
  heroId: HeroId,
  textures: ArenaTextures,
  isSoftwareGl: boolean
): RiggedCharacter {
  if (heroId === 'ironman') return buildIronMan(textures, isSoftwareGl);
  if (heroId === 'thor') return buildThor(textures, isSoftwareGl);
  return buildCaptainAmerica(textures, isSoftwareGl);
}

function buildIronMan(textures: ArenaTextures, isSoftwareGl: boolean): RiggedCharacter {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const redArmor = new THREE.MeshStandardMaterial({
    color: '#c81d25',
    metalness: 0.88,
    roughness: 0.22,
  });
  const goldArmor = new THREE.MeshStandardMaterial({
    color: '#f2b84b',
    metalness: 0.92,
    roughness: 0.18,
  });
  const darkJoint = new THREE.MeshStandardMaterial({
    color: '#252936',
    metalness: 0.65,
    roughness: 0.55,
  });
  const arcGlow = new THREE.MeshStandardMaterial({
    color: '#e0f2fe',
    emissive: '#38bdf8',
    emissiveIntensity: 3.0,
    roughness: 0.1,
    metalness: 0.2,
  });

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.22, 0.92, 0);
  leftLeg.add(makeCapsuleLimb(0.13, 0.52, redArmor, -0.32));
  const lKnee = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.24), goldArmor);
  lKnee.position.set(0, -0.36, 0.04);
  leftLeg.add(lKnee);
  const lBoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.38), redArmor);
  lBoot.position.set(0, -0.82, 0.07);
  leftLeg.add(lBoot);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.22, 0.92, 0);
  rightLeg.add(makeCapsuleLimb(0.13, 0.52, redArmor, -0.32));
  const rKnee = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.24), goldArmor);
  rKnee.position.set(0, -0.36, 0.04);
  rightLeg.add(rKnee);
  const rBoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.38), redArmor);
  rBoot.position.set(0, -0.82, 0.07);
  rightLeg.add(rBoot);
  body.add(rightLeg);

  // Pelvis / Waist
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.22, 0.32, 8), goldArmor);
  waist.position.y = 0.98;
  body.add(waist);

  // Tapered armored chest
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.26, 0.68, 8), redArmor);
  chest.position.y = 1.42;
  chest.scale.set(1.15, 1, 0.72);
  body.add(chest);

  // Back flight thruster pack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.46, 0.24), darkJoint);
  pack.position.set(0, 1.46, -0.28);
  body.add(pack);
  [-0.14, 0.14].forEach((x) => {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.18, 10), arcGlow);
    nozzle.position.set(x, 1.24, -0.32);
    body.add(nozzle);
  });

  // Glowing Arc Reactor core
  const coreFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.07, 16), goldArmor);
  coreFrame.rotation.x = Math.PI / 2;
  coreFrame.position.set(0, 1.48, 0.28);
  body.add(coreFrame);
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), arcGlow);
  core.position.set(0, 1.48, 0.325);
  body.add(core);

  // Shoulders / Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.56, 1.62, 0);
  const lPauldron = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), redArmor);
  lPauldron.scale.set(1.05, 0.9, 1.15);
  leftArm.add(lPauldron);
  leftArm.add(makeCapsuleLimb(0.11, 0.46, goldArmor, -0.36));
  const lGauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.34, 8), redArmor);
  lGauntlet.position.y = -0.66;
  leftArm.add(lGauntlet);
  const lRepulsor = new THREE.Mesh(new THREE.CircleGeometry(0.07, 10), arcGlow);
  lRepulsor.rotation.x = Math.PI / 2;
  lRepulsor.position.y = -0.84;
  leftArm.add(lRepulsor);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.56, 1.62, 0);
  const rPauldron = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), redArmor);
  rPauldron.scale.set(1.05, 0.9, 1.15);
  rightArm.add(rPauldron);
  rightArm.add(makeCapsuleLimb(0.11, 0.46, goldArmor, -0.36));
  const rGauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.34, 8), redArmor);
  rGauntlet.position.y = -0.66;
  rightArm.add(rGauntlet);
  const rRepulsor = new THREE.Mesh(new THREE.CircleGeometry(0.07, 10), arcGlow);
  rRepulsor.rotation.x = Math.PI / 2;
  rRepulsor.position.y = -0.84;
  rightArm.add(rRepulsor);
  body.add(rightArm);

  // Head / Helmet
  const head = new THREE.Group();
  head.position.set(0, 1.98, 0.02);
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 14), redArmor);
  helm.scale.set(0.92, 1.12, 1.0);
  head.add(helm);
  const faceplate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.16), goldArmor);
  faceplate.position.set(0, -0.02, 0.15);
  head.add(faceplate);
  [-0.08, 0.08].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.04), arcGlow);
    eye.position.set(x, 0.05, 0.23);
    head.add(eye);
  });
  body.add(head);

  setShadows(root, !isSoftwareGl);
  const contactShadow = createContactShadow(textures.contactShadow, 1.05, 0.56);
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

function buildThor(textures: ArenaTextures, isSoftwareGl: boolean): RiggedCharacter {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const darkSteel = new THREE.MeshStandardMaterial({
    color: '#283244',
    metalness: 0.78,
    roughness: 0.32,
  });
  const silverPlate = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.9,
    roughness: 0.22,
  });
  const crimsonCape = new THREE.MeshStandardMaterial({
    color: '#b91c1c',
    roughness: 0.78,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: '#eab896',
    roughness: 0.65,
    metalness: 0.04,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: '#c89b52',
    roughness: 0.68,
    metalness: 0.1,
  });
  const stormGlow = new THREE.MeshStandardMaterial({
    color: '#ecfeff',
    emissive: '#38bdf8',
    emissiveIntensity: 3.1,
    roughness: 0.1,
  });

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.24, 0.96, 0);
  leftLeg.add(makeCapsuleLimb(0.14, 0.56, darkSteel, -0.34));
  const lBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.24, 8), silverPlate);
  lBoot.position.y = -0.82;
  leftLeg.add(lBoot);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.24, 0.96, 0);
  rightLeg.add(makeCapsuleLimb(0.14, 0.56, darkSteel, -0.34));
  const rBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.24, 8), silverPlate);
  rBoot.position.y = -0.82;
  rightLeg.add(rBoot);
  body.add(rightLeg);

  // Broad heroic torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.3, 0.78, 8), darkSteel);
  torso.position.y = 1.44;
  torso.scale.set(1.18, 1, 0.74);
  body.add(torso);

  // Iconic 6 silver Asgardian armor discs
  for (let row = 0; row < 2; row++) {
    [-0.18, 0.18].forEach((x) => {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 12), silverPlate);
      disc.rotation.x = Math.PI / 2;
      disc.position.set(x, 1.56 - row * 0.26, 0.32);
      body.add(disc);
    });
  }

  // Flowing Crimson Cape
  const capeGeo = new THREE.BoxGeometry(0.92, 1.45, 0.06);
  capeGeo.translate(0, -0.7, 0);
  const cape = new THREE.Mesh(capeGeo, crimsonCape);
  cape.position.set(0, 1.76, -0.26);
  body.add(cape);

  // Left arm
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.62, 1.66, 0);
  leftArm.add(new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 10), silverPlate));
  leftArm.add(makeCapsuleLimb(0.12, 0.5, darkSteel, -0.38));
  body.add(leftArm);

  // Right arm holding Mjolnir / Stormbreaker hammer
  const rightArm = new THREE.Group();
  rightArm.position.set(0.62, 1.66, 0);
  rightArm.add(new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 10), silverPlate));
  rightArm.add(makeCapsuleLimb(0.12, 0.5, darkSteel, -0.38));

  const weapon = new THREE.Group();
  weapon.position.set(0, -0.76, 0.2);
  weapon.rotation.x = Math.PI * 0.45;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.72, 8), hairMat);
  handle.position.y = 0.25;
  weapon.add(handle);
  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.44), silverPlate);
  headMesh.position.y = 0.62;
  weapon.add(headMesh);
  const lightningBand = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.46), stormGlow);
  lightningBand.position.y = 0.62;
  weapon.add(lightningBand);
  rightArm.add(weapon);
  body.add(rightArm);

  // Head + Winged Asgardian Helm
  const head = new THREE.Group();
  head.position.set(0, 2.04, 0.02);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), skinMat);
  face.scale.set(0.95, 1.08, 0.96);
  head.add(face);
  const helmDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.255, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    silverPlate
  );
  head.add(helmDome);
  [-0.25, 0.25].forEach((x, idx) => {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 4), silverPlate);
    wing.position.set(x, 0.14, -0.02);
    wing.rotation.z = idx === 0 ? 0.55 : -0.55;
    head.add(wing);
  });
  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.2), hairMat);
  mane.position.set(0, -0.1, -0.18);
  head.add(mane);
  body.add(head);

  setShadows(root, !isSoftwareGl);
  const contactShadow = createContactShadow(textures.contactShadow, 1.15, 0.56);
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
    weapon,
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

function buildCaptainAmerica(textures: ArenaTextures, isSoftwareGl: boolean): RiggedCharacter {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const navySuit = new THREE.MeshStandardMaterial({
    color: '#1e3a8a',
    roughness: 0.62,
    metalness: 0.22,
  });
  const crimsonTrim = new THREE.MeshStandardMaterial({
    color: '#b91c1c',
    roughness: 0.55,
    metalness: 0.25,
  });
  const whiteTrim = new THREE.MeshStandardMaterial({
    color: '#e5e7eb',
    roughness: 0.45,
    metalness: 0.2,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: '#452719',
    roughness: 0.78,
    metalness: 0.08,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: '#e5b393',
    roughness: 0.68,
    metalness: 0.04,
  });
  const shieldFaceMat = new THREE.MeshStandardMaterial({
    map: textures.shieldFace,
    metalness: 0.85,
    roughness: 0.18,
  });
  const shieldRimMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.94,
    roughness: 0.14,
  });

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.22, 0.94, 0);
  leftLeg.add(makeCapsuleLimb(0.13, 0.54, navySuit, -0.32));
  const lBoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.36), leatherMat);
  lBoot.position.set(0, -0.78, 0.06);
  leftLeg.add(lBoot);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.22, 0.94, 0);
  rightLeg.add(makeCapsuleLimb(0.13, 0.54, navySuit, -0.32));
  const rBoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.36), leatherMat);
  rBoot.position.set(0, -0.78, 0.06);
  rightLeg.add(rBoot);
  body.add(rightLeg);

  // Waist belt
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.28, 0.16, 10), leatherMat);
  belt.position.y = 0.98;
  body.add(belt);

  // Striped midsection + Star chest
  const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.27, 0.32, 10), crimsonTrim);
  mid.position.y = 1.18;
  mid.scale.set(1.12, 1, 0.72);
  body.add(mid);
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.32, 0.44, 10), navySuit);
  chest.position.y = 1.52;
  chest.scale.set(1.15, 1, 0.72);
  body.add(chest);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), whiteTrim);
  star.position.set(0, 1.54, 0.31);
  star.scale.set(1, 1, 0.25);
  body.add(star);

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.54, 1.62, 0);
  leftArm.add(makeCapsuleLimb(0.115, 0.48, navySuit, -0.34));
  const lGlove = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.24, 8), crimsonTrim);
  lGlove.position.y = -0.68;
  leftArm.add(lGlove);

  // Vibranium Shield mounted to left forearm
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(-0.18, -0.58, 0.14);
  shieldGroup.rotation.y = -Math.PI / 2.2;
  const shieldDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.56, 0.06, 28),
    [shieldRimMat, shieldFaceMat, shieldRimMat]
  );
  shieldDisc.rotation.x = Math.PI / 2;
  shieldGroup.add(shieldDisc);
  leftArm.add(shieldGroup);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.54, 1.62, 0);
  rightArm.add(makeCapsuleLimb(0.115, 0.48, navySuit, -0.34));
  const rGlove = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.24, 8), crimsonTrim);
  rGlove.position.y = -0.68;
  rightArm.add(rGlove);
  body.add(rightArm);

  // Head / Helmet
  const head = new THREE.Group();
  head.position.set(0, 1.98, 0.02);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), skinMat));
  const capDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.252, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    navySuit
  );
  head.add(capDome);
  const emblemA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.04), whiteTrim);
  emblemA.position.set(0, 0.11, 0.24);
  head.add(emblemA);
  body.add(head);

  setShadows(root, !isSoftwareGl);
  const contactShadow = createContactShadow(textures.contactShadow, 1.08, 0.56);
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
    weapon: shieldGroup,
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

/**
 * Vision AI Ally model — ONLY spawned during the Doctor Doom final battle.
 */
export function createVisionAllyModel(
  textures: ArenaTextures,
  isSoftwareGl: boolean
): RiggedCharacter {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const synthezoidRed = new THREE.MeshStandardMaterial({
    color: '#9f1239',
    metalness: 0.72,
    roughness: 0.28,
  });
  const tealArmor = new THREE.MeshStandardMaterial({
    color: '#0f766e',
    metalness: 0.68,
    roughness: 0.34,
  });
  const solarGold = new THREE.MeshStandardMaterial({
    color: '#facc15',
    metalness: 0.85,
    roughness: 0.2,
  });
  const mindStoneMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#facc15',
    emissiveIntensity: 3.4,
    roughness: 0.1,
  });
  const goldCapeMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    emissive: '#854d0e',
    emissiveIntensity: 0.25,
    roughness: 0.48,
    metalness: 0.35,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });

  // Hovering sleek legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.18, 0.92, 0);
  leftLeg.add(makeCapsuleLimb(0.11, 0.56, tealArmor, -0.34));
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.18, 0.92, 0);
  rightLeg.add(makeCapsuleLimb(0.11, 0.56, tealArmor, -0.34));
  body.add(rightLeg);

  // Torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.23, 0.72, 10), tealArmor);
  torso.position.y = 1.42;
  torso.scale.set(1.12, 1, 0.72);
  body.add(torso);

  const chestDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), solarGold);
  chestDiamond.position.set(0, 1.5, 0.26);
  chestDiamond.scale.set(0.9, 1.2, 0.3);
  body.add(chestDiamond);

  // Translucent Gold Cape
  const capeGeo = new THREE.BoxGeometry(0.84, 1.42, 0.04);
  capeGeo.translate(0, -0.7, 0);
  const cape = new THREE.Mesh(capeGeo, goldCapeMat);
  cape.position.set(0, 1.72, -0.24);
  body.add(cape);

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.5, 1.62, 0);
  leftArm.add(makeCapsuleLimb(0.1, 0.48, synthezoidRed, -0.34));
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.5, 1.62, 0);
  rightArm.add(makeCapsuleLimb(0.1, 0.48, synthezoidRed, -0.34));
  body.add(rightArm);

  // Head + Glowing Mind Stone
  const head = new THREE.Group();
  head.position.set(0, 1.96, 0.02);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), synthezoidRed);
  face.scale.set(0.9, 1.1, 0.98);
  head.add(face);
  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 16, Math.PI), tealArmor);
  crown.position.set(0, 0.06, 0.03);
  head.add(crown);
  const mindStone = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), mindStoneMat);
  mindStone.position.set(0, 0.13, 0.21);
  head.add(mindStone);
  body.add(head);

  // Subtle ally halo ring around feet so players instantly distinguish Vision
  const allyRing = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.84, 32),
    new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  allyRing.rotation.x = -Math.PI / 2;
  allyRing.position.y = 0.06;
  root.add(allyRing);

  setShadows(root, !isSoftwareGl);
  const contactShadow = createContactShadow(textures.contactShadow, 0.95, 0.42);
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
    core: mindStone,
    aura: allyRing,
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
