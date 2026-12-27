import * as THREE from 'three';
import { createContactShadow, disposeGroupResources } from './modelRegistry';
import type { MinionType } from '../stages';

export interface MinionRig {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  thrusterRing?: THREE.Mesh;
  hitFlashMaterials: THREE.MeshStandardMaterial[];
  baseEmissives: THREE.Color[];
  attackTimer: number;
  hitFlashTimer: number;
  dispose: () => void;
}

/**
 * Modular original procedural enemy minion rigs for Stage 1 (Chitauri soldiers)
 * and Stage 2 (Ultron robotic drones). Kept separate so GLB assets can drop in later.
 */
export function createMinionRig(type: MinionType, shadowTexture: THREE.Texture): MinionRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();

  const contactShadow = createContactShadow(shadowTexture, type === 'ultron_drone' ? 0.72 : 0.78, 0.45);
  root.add(contactShadow);
  root.add(body);

  let thrusterRing: THREE.Mesh | undefined;

  if (type === 'chitauri') {
    // Original armored multiverse alien raider
    const armorMat = new THREE.MeshStandardMaterial({
      color: '#525866',
      roughness: 0.46,
      metalness: 0.68,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#a3894c',
      roughness: 0.34,
      metalness: 0.82,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#6b7568',
      roughness: 0.65,
      metalness: 0.12,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: '#86efac',
      emissive: '#22c55e',
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.72, 0.34), armorMat);
    torso.position.y = 1.08;
    torso.castShadow = true;
    body.add(torso);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.4), trimMat);
    chestPlate.position.set(0, 1.22, 0.04);
    body.add(chestPlate);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), glowMat);
    core.position.set(0, 1.22, 0.26);
    body.add(core);

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.3), armorMat);
    pelvis.position.y = 0.68;
    body.add(pelvis);

    head.position.y = 1.56;
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.36), trimMat);
    head.add(helm);
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.12), skinMat);
    face.position.set(0, -0.02, 0.16);
    head.add(face);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), glowMat);
    visor.position.set(0, 0.05, 0.2);
    head.add(visor);
    body.add(head);

    // Arms + energy spear rifle
    leftArm.position.set(-0.4, 1.32, 0);
    const lUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.18), armorMat);
    lUpper.position.y = -0.22;
    leftArm.add(lUpper);
    body.add(leftArm);

    rightArm.position.set(0.4, 1.32, 0);
    const rUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.18), armorMat);
    rUpper.position.y = -0.22;
    rightArm.add(rUpper);
    const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.92), trimMat);
    rifle.position.set(0, -0.42, 0.34);
    rightArm.add(rifle);
    const muzzle = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), glowMat);
    muzzle.position.set(0, -0.42, 0.84);
    rightArm.add(muzzle);
    body.add(rightArm);

    // Legs
    leftLeg.position.set(-0.17, 0.62, 0);
    const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.22), armorMat);
    lLeg.position.y = -0.31;
    leftLeg.add(lLeg);
    body.add(leftLeg);

    rightLeg.position.set(0.17, 0.62, 0);
    const rLeg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.22), armorMat);
    rLeg.position.y = -0.31;
    rightLeg.add(rLeg);
    body.add(rightLeg);
  } else {
    // Original hovering robotic support drone for Ultron
    const chassisMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.26,
      metalness: 0.88,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.4,
      metalness: 0.8,
    });
    const opticMat = new THREE.MeshStandardMaterial({
      color: '#fecaca',
      emissive: '#ef4444',
      emissiveIntensity: 2.8,
      roughness: 0.15,
    });

    body.position.y = 1.65;

    const coreHull = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 1), chassisMat);
    coreHull.scale.set(1.05, 0.72, 1.25);
    coreHull.castShadow = true;
    body.add(coreHull);

    const visorBand = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.24), darkMat);
    visorBand.position.set(0, 0.04, 0.48);
    body.add(visorBand);

    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.08), opticMat);
    eye.position.set(0, 0.04, 0.61);
    body.add(eye);

    // Side weapon pods
    leftArm.position.set(-0.72, -0.05, 0.05);
    const lPod = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.74), darkMat);
    leftArm.add(lPod);
    const lTip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 8), opticMat);
    lTip.rotation.x = Math.PI / 2;
    lTip.position.z = 0.42;
    leftArm.add(lTip);
    body.add(leftArm);

    rightArm.position.set(0.72, -0.05, 0.05);
    const rPod = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.74), darkMat);
    rightArm.add(rPod);
    const rTip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 8), opticMat);
    rTip.rotation.x = Math.PI / 2;
    rTip.position.z = 0.42;
    rightArm.add(rTip);
    body.add(rightArm);

    // Spinning thruster ring underneath
    thrusterRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.065, 8, 20), opticMat);
    thrusterRing.rotation.x = Math.PI / 2;
    thrusterRing.position.y = -0.38;
    body.add(thrusterRing);
  }

  const seen = new Set<THREE.Material>();
  const hitFlashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissives: THREE.Color[] = [];
  body.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial && !seen.has(obj.material)) {
      seen.add(obj.material);
      hitFlashMaterials.push(obj.material);
      baseEmissives.push(obj.material.emissive.clone());
    }
  });

  return {
    root,
    body,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    thrusterRing,
    hitFlashMaterials,
    baseEmissives,
    attackTimer: 0,
    hitFlashTimer: 0,
    dispose: () => disposeGroupResources(root),
  };
}

export function updateMinionAnimation(
  rig: MinionRig,
  type: MinionType,
  elapsed: number,
  dt: number,
  speedRatio: number,
  seed: number
): void {
  if (rig.hitFlashTimer > 0) {
    rig.hitFlashTimer = Math.max(0, rig.hitFlashTimer - dt);
    const f = rig.hitFlashTimer / 0.12;
    for (let i = 0; i < rig.hitFlashMaterials.length; i++) {
      rig.hitFlashMaterials[i].emissive.setRGB(
        THREE.MathUtils.lerp(rig.baseEmissives[i].r, 1.0, f * 0.78),
        THREE.MathUtils.lerp(rig.baseEmissives[i].g, 1.0, f * 0.78),
        THREE.MathUtils.lerp(rig.baseEmissives[i].b, 1.0, f * 0.78)
      );
    }
  }
  if (rig.attackTimer > 0) rig.attackTimer = Math.max(0, rig.attackTimer - dt);

  if (type === 'chitauri') {
    const stride = Math.sin(elapsed * 9.5 + seed) * 0.65 * speedRatio;
    rig.leftLeg.rotation.x = stride;
    rig.rightLeg.rotation.x = -stride;
    rig.leftArm.rotation.x = -stride * 0.6;
    rig.rightArm.rotation.x = rig.attackTimer > 0 ? -1.35 : -0.45 + stride * 0.25;
    rig.body.position.y = Math.abs(Math.sin(elapsed * 9.5 + seed)) * 0.08 * speedRatio;
  } else {
    rig.body.position.y = 1.65 + Math.sin(elapsed * 3.8 + seed) * 0.24;
    rig.body.rotation.x = 0.08 + speedRatio * 0.16;
    if (rig.thrusterRing) {
      rig.thrusterRing.rotation.z = elapsed * 5.2 + seed;
    }
    const kick = rig.attackTimer > 0 ? -0.32 : 0;
    rig.leftArm.position.z = 0.05 + kick;
    rig.rightArm.position.z = 0.05 + kick;
  }
}
