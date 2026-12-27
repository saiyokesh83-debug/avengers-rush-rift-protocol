import * as THREE from 'three';
import type { CharacterAnimState } from './characterAssets';

export interface SkeletalAnimController {
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<CharacterAnimState, THREE.AnimationAction>>;
  currentState: CharacterAnimState;
  activeOneShot: CharacterAnimState | null;
  playState: (state: CharacterAnimState, options?: { force?: boolean; timeScale?: number }) => void;
  update: (dt: number, speedRatio: number) => void;
  dispose: () => void;
}

export interface RiggedCharacter {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  cape?: THREE.Mesh | THREE.Group;
  weapon?: THREE.Object3D;
  core?: THREE.Mesh;
  aura?: THREE.Object3D;
  shieldBubble?: THREE.Mesh;
  shieldUniforms?: THREE.ShaderMaterial['uniforms'];
  orbitRing?: THREE.Group;
  contactShadow: THREE.Mesh;
  hitFlashMaterials: THREE.MeshStandardMaterial[];
  baseEmissives: THREE.Color[];
  attackTimer: number;
  attackDuration: number;
  meleePose: 'none' | 'attack' | 'attack2' | 'kick' | 'heavy' | 'parry' | 'air_attack';
  castTimer: number;
  hitFlashTimer: number;
  shieldHitTimer: number;
  isProceduralPlaceholder: boolean;
  animController?: SkeletalAnimController;
  assetSource?: 'glb' | 'fallback';
  collisionRadius?: number;
  playAnim?: (state: CharacterAnimState, force?: boolean) => void;
  dispose: () => void;
}

export function createContactShadow(
  texture: THREE.Texture,
  radius: number,
  opacity = 0.52
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  return mesh;
}

export function attachHitFlashTracking(root: THREE.Object3D): {
  hitFlashMaterials: THREE.MeshStandardMaterial[];
  baseEmissives: THREE.Color[];
} {
  const seen = new Set<THREE.Material>();
  const hitFlashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissives: THREE.Color[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m instanceof THREE.MeshStandardMaterial && !seen.has(m)) {
          seen.add(m);
          hitFlashMaterials.push(m);
          baseEmissives.push(m.emissive.clone());
        }
      });
    }
  });
  return { hitFlashMaterials, baseEmissives };
}

export function createDoomRiftShieldOverlay(scale = 1.0): {
  shieldBubble: THREE.Mesh;
  shieldUniforms: THREE.ShaderMaterial['uniforms'];
} {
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
        float lat = sin(vLocalPos.y * 14.0 - uTime * 3.8);
        float lon = sin(atan(vLocalPos.z, vLocalPos.x) * 12.0 + uTime * 1.4);
        float grid = smoothstep(0.68, 0.96, max(lat, lon));
        float wave = 0.5 + 0.5 * sin(vLocalPos.y * 4.5 - uTime * 4.2);

        vec3 col = mix(uColorA, uColorB, wave * 0.45 + grid * 0.35);
        col = mix(col, vec3(1.0, 0.98, 0.85), uHit * 0.85);
        float alpha = (fresnel * 0.65 + grid * 0.32 + uHit * 0.45) * 0.85;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
  const shieldBubble = new THREE.Mesh(new THREE.SphereGeometry(1.72 * scale, 28, 22), shieldMat);
  shieldBubble.position.y = 1.35 * scale;
  shieldBubble.visible = false;
  return { shieldBubble, shieldUniforms };
}

export function updateRigAnimation(
  rig: RiggedCharacter,
  elapsed: number,
  dt: number,
  speedRatio: number,
  options?: {
    isFlying?: boolean;
    isStaggered?: boolean;
    isDodging?: boolean;
    isBlocking?: boolean;
    isDefeated?: boolean;
    jumpState?: 'grounded' | 'jump' | 'fall' | 'land';
    isRaging?: boolean;
  }
): void {
  const isFlying = options?.isFlying ?? false;
  const isStaggered = options?.isStaggered ?? false;
  const isDodging = options?.isDodging ?? false;
  const isBlocking = options?.isBlocking ?? false;
  const isDefeated = options?.isDefeated ?? false;
  const jumpState = options?.jumpState ?? 'grounded';
  const isRaging = options?.isRaging ?? false;

  // Keep contact shadow anchored flush on the ground even while airborne
  const airHeight = Math.max(0, rig.root.position.y);
  rig.contactShadow.position.y = 0.03 - airHeight;
  const shadowScale = Math.max(0.45, 1 - airHeight * 0.14);
  rig.contactShadow.scale.set(shadowScale, shadowScale, 1);

  if (rig.hitFlashTimer > 0) {
    rig.hitFlashTimer = Math.max(0, rig.hitFlashTimer - dt);
    const f = rig.hitFlashTimer / 0.14;
    for (let i = 0; i < rig.hitFlashMaterials.length; i++) {
      rig.hitFlashMaterials[i].emissive.setRGB(
        THREE.MathUtils.lerp(rig.baseEmissives[i].r, 1.0, f * 0.72),
        THREE.MathUtils.lerp(rig.baseEmissives[i].g, 1.0, f * 0.72),
        THREE.MathUtils.lerp(rig.baseEmissives[i].b, 1.0, f * 0.72)
      );
    }
  }

  if (rig.attackTimer > 0) {
    rig.attackTimer = Math.max(0, rig.attackTimer - dt);
    if (rig.attackTimer <= 0) rig.meleePose = 'none';
  }
  if (rig.castTimer > 0) rig.castTimer = Math.max(0, rig.castTimer - dt);
  if (rig.shieldHitTimer > 0) rig.shieldHitTimer = Math.max(0, rig.shieldHitTimer - dt);

  if (rig.shieldUniforms) {
    rig.shieldUniforms.uTime.value = elapsed;
    rig.shieldUniforms.uHit.value = Math.min(1, rig.shieldHitTimer / 0.22);
  }

  // Real GLB/GLTF skeletal AnimationMixer path
  if (rig.animController) {
    if (isDefeated && rig.animController.currentState !== 'defeat') {
      rig.animController.playState('defeat', { force: true });
    } else if (isStaggered && rig.animController.activeOneShot !== 'hit') {
      rig.animController.playState('hit');
    } else if (jumpState === 'jump' && !rig.animController.activeOneShot && rig.animController.actions.jump) {
      rig.animController.playState('jump');
    } else if (jumpState === 'fall' && !rig.animController.activeOneShot && rig.animController.actions.fall) {
      rig.animController.playState('fall');
    } else if (jumpState === 'land' && rig.animController.actions.land) {
      rig.animController.playState('land');
    } else if (isBlocking && rig.animController.currentState !== 'block' && !rig.animController.activeOneShot) {
      rig.animController.playState('block');
    }
    rig.animController.update(dt, speedRatio);

    if (isDefeated && !rig.animController.actions.defeat) {
      const damp = 1 - Math.exp(-7 * dt);
      rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, -Math.PI * 0.45, damp);
      rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, -0.35, damp);
    }
    if (rig.orbitRing) {
      rig.orbitRing.rotation.y = elapsed * 1.25;
      rig.orbitRing.rotation.z = Math.sin(elapsed * 1.1) * 0.16;
    }
    return;
  }

  // --- Articulated Procedural Fallback Kinematics ---
  const damp = 1 - Math.exp(-15 * dt);
  const runFreq = 11.2;
  const stride = Math.sin(elapsed * runFreq) * 0.72 * speedRatio;
  const breathe = Math.sin(elapsed * 2.5) * 0.045;

  if (isDefeated) {
    rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, -0.35, 1 - Math.exp(-6 * dt));
    rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, -Math.PI * 0.46, 1 - Math.exp(-6 * dt));
    rig.body.rotation.y = THREE.MathUtils.lerp(rig.body.rotation.y, 0, 1 - Math.exp(-6 * dt));
    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -0.8, 1 - Math.exp(-6 * dt));
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -0.6, 1 - Math.exp(-6 * dt));
    return;
  }

  let bodyTwistY = 0;

  if (rig.attackTimer > 0 && rig.meleePose !== 'none') {
    const dur = Math.max(0.18, rig.attackDuration || 0.3);
    const p = 1 - rig.attackTimer / dur; // 0 -> 1 over swing

    if (rig.meleePose === 'attack') {
      // Combo 1: snappy right jab / hook with forward torso twist
      const snap = Math.sin(p * Math.PI);
      bodyTwistY = -0.52 * snap;
      rig.body.rotation.x = 0.22 * snap;
      rig.rightArm.rotation.x = -1.78 * snap;
      rig.rightArm.rotation.z = -0.22 * snap;
      rig.leftArm.rotation.x = -0.5 + 0.35 * snap;
      rig.leftArm.rotation.z = 0.25;
      rig.leftLeg.rotation.x = 0.32 * snap;
      rig.rightLeg.rotation.x = -0.28 * snap;
    } else if (rig.meleePose === 'attack2') {
      // Combo 2: opposite left cross / backhand sweep
      const snap = Math.sin(p * Math.PI);
      bodyTwistY = 0.62 * snap;
      rig.body.rotation.x = 0.25 * snap;
      rig.leftArm.rotation.x = -1.86 * snap;
      rig.leftArm.rotation.z = 0.3 * snap;
      rig.rightArm.rotation.x = -0.45 + 0.4 * snap;
      rig.rightArm.rotation.z = -0.28;
      rig.leftLeg.rotation.x = -0.25 * snap;
      rig.rightLeg.rotation.x = 0.35 * snap;
    } else if (rig.meleePose === 'kick') {
      // Combo 3: high spinning roundhouse kick finisher!
      const snap = Math.sin(p * Math.PI);
      bodyTwistY = Math.sin(p * Math.PI * 1.15) * 0.9;
      rig.body.position.y = 0.22 * snap;
      rig.body.rotation.x = -0.28 * snap;
      rig.rightLeg.rotation.x = -1.72 * snap;
      rig.leftLeg.rotation.x = 0.22 * snap;
      rig.leftArm.rotation.x = -0.9 * snap;
      rig.rightArm.rotation.x = 0.55 * snap;
      rig.leftArm.rotation.z = 0.55 * snap;
      rig.rightArm.rotation.z = -0.55 * snap;
    } else if (rig.meleePose === 'heavy') {
      // Heavy Attack: obvious 0.0..0.52 wind-up crouch, then explosive 0.52..1.0 overhead slam!
      if (p < 0.52) {
        const w = p / 0.52;
        bodyTwistY = -0.55 * w;
        rig.body.position.y = -0.14 * w;
        rig.body.rotation.x = -0.32 * w;
        rig.rightArm.rotation.x = -2.45 * w;
        rig.leftArm.rotation.x = -2.15 * w;
        rig.rightArm.rotation.z = -0.35 * w;
        rig.leftArm.rotation.z = 0.35 * w;
        rig.leftLeg.rotation.x = -0.3 * w;
        rig.rightLeg.rotation.x = 0.3 * w;
      } else {
        const s = Math.sin(((p - 0.52) / 0.48) * Math.PI * 0.85);
        bodyTwistY = 0.45 * s;
        rig.body.position.y = 0.1 * (1 - s) - 0.12 * s;
        rig.body.rotation.x = 0.58 * s;
        rig.rightArm.rotation.x = -2.45 + 3.25 * s;
        rig.leftArm.rotation.x = -2.15 + 2.8 * s;
        rig.leftLeg.rotation.x = 0.45 * s;
        rig.rightLeg.rotation.x = -0.45 * s;
      }
    } else if (rig.meleePose === 'parry') {
      // Explosive outward deflect snap
      const snap = Math.sin(p * Math.PI);
      bodyTwistY = 0.48 * snap;
      rig.body.rotation.x = -0.12 * snap;
      rig.leftArm.rotation.x = -1.65 * snap;
      rig.leftArm.rotation.z = 0.65 * snap;
      rig.rightArm.rotation.x = -1.25 * snap;
      rig.rightArm.rotation.z = -0.55 * snap;
    } else if (rig.meleePose === 'air_attack') {
      // Dynamic diving slam / flying kick aerial pose
      const snap = Math.sin(p * Math.PI);
      bodyTwistY = 0.35 * snap;
      rig.body.rotation.x = 0.56 * snap;
      rig.rightArm.rotation.x = -2.25 * snap;
      rig.leftArm.rotation.x = -0.85 * snap;
      rig.rightLeg.rotation.x = -1.35 * snap;
      rig.leftLeg.rotation.x = 0.65 * snap;
    }

    rig.body.rotation.y = bodyTwistY;
  } else {
    rig.body.rotation.y = THREE.MathUtils.lerp(rig.body.rotation.y, 0, damp);

    if (isFlying) {
      rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, 0.6 + Math.sin(elapsed * 3.1) * 0.2, damp);
      rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, 0.2 + speedRatio * 0.24, damp);
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.25 + Math.sin(elapsed * 2.2) * 0.08, damp);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, -0.35 - Math.sin(elapsed * 2.2) * 0.08, damp);
    } else if (isStaggered) {
      rig.body.position.y = Math.sin(elapsed * 18) * 0.035;
      rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, -0.26 + Math.sin(elapsed * 9) * 0.05, damp);
      rig.body.rotation.z = Math.sin(elapsed * 11) * 0.1;
      rig.leftLeg.rotation.x = 0.18;
      rig.rightLeg.rotation.x = -0.18;
    } else if (isDodging) {
      rig.body.position.y = 0.24;
      rig.body.rotation.x = 0.66;
      rig.leftLeg.rotation.x = 0.55;
      rig.rightLeg.rotation.x = -0.55;
    } else if (jumpState === 'jump') {
      // Rising leap pose: tucked trail leg, upward lean
      rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, 0.14, damp);
      rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, -0.18, damp);
      rig.body.rotation.z = THREE.MathUtils.lerp(rig.body.rotation.z, 0, damp);
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.58, damp);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0.42, damp);
    } else if (jumpState === 'fall') {
      // Descending fall pose: flared legs ready for landing
      rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, 0.08, damp);
      rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, 0.22, damp);
      rig.body.rotation.z = THREE.MathUtils.lerp(rig.body.rotation.z, Math.sin(elapsed * 8) * 0.04, damp);
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0.35, damp);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, -0.35, damp);
    } else if (jumpState === 'land') {
      // Impact squash recovery crouch on touchdown
      rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, -0.26, damp);
      rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, 0.34, damp);
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.45, damp);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0.45, damp);
    } else if (isBlocking) {
      // Defensive brace guard stance
      rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, -0.1, damp);
      rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, 0.16, damp);
      rig.body.rotation.z = THREE.MathUtils.lerp(rig.body.rotation.z, 0, damp);
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.28, damp);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0.28, damp);
    } else {
      const rageBob = isRaging ? Math.sin(elapsed * 16) * 0.04 : 0;
      rig.body.position.y = THREE.MathUtils.lerp(
        rig.body.position.y,
        breathe + rageBob + Math.abs(Math.sin(elapsed * runFreq)) * 0.09 * speedRatio,
        damp
      );
      rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, speedRatio * 0.18 + (isRaging ? 0.12 : 0), damp);
      rig.body.rotation.z = THREE.MathUtils.lerp(
        rig.body.rotation.z,
        Math.sin(elapsed * runFreq * 0.5) * 0.05 * speedRatio,
        damp
      );
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, stride, damp);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, -stride, damp);
    }

    if (rig.castTimer > 0) {
      const raise = Math.sin((rig.castTimer / 0.65) * Math.PI) * 1.48;
      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -1.2 - raise * 0.45, damp);
      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -1.1 - raise * 0.45, damp);
      rig.rightArm.rotation.z = -0.28;
      rig.leftArm.rotation.z = 0.28;
    } else if (jumpState === 'jump') {
      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -1.1, damp);
      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -0.75, damp);
      rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, -0.45, damp);
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, 0.45, damp);
    } else if (jumpState === 'fall') {
      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -0.5, damp);
      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -0.5, damp);
      rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, -0.82, damp);
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, 0.82, damp);
    } else if (isBlocking) {
      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -1.35, damp);
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.35, damp);
      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -1.25, damp);
      rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, 0.35, damp);
    } else {
      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -stride * 0.72 + (isFlying ? -0.45 : -0.12), damp);
      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, stride * 0.72 + (isFlying ? -0.45 : -0.12), damp);
      rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, isRaging ? -0.28 : -0.12, damp);
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, isRaging ? 0.28 : 0.12, damp);
    }
  }

  rig.head.rotation.y = Math.sin(elapsed * 1.4) * 0.055;
  rig.head.rotation.x = isStaggered ? 0.22 : -rig.body.rotation.x * 0.45;

  if (rig.cape) {
    rig.cape.rotation.x = 0.18 + speedRatio * 0.45 + Math.sin(elapsed * 5.4) * (0.07 + speedRatio * 0.1);
  }

  if (rig.orbitRing) {
    rig.orbitRing.rotation.y = elapsed * 1.25;
    rig.orbitRing.rotation.z = Math.sin(elapsed * 1.1) * 0.16;
    if (rig.orbitRing.children.length > 1) {
      rig.orbitRing.children[1].rotation.x = -elapsed * 0.9;
    }
  }
}

export function disposeGroupResources(root: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      geometries.add(obj.geometry);
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => materials.add(m));
      } else {
        materials.add(obj.material);
      }
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}
