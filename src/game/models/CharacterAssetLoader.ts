import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinnedObject } from 'three/addons/utils/SkeletonUtils.js';
import {
  ALL_CHARACTER_ASSET_IDS,
  CHARACTER_ASSET_MANIFEST,
  RECOMMENDED_ANIM_CLIPS,
  type CharacterAnimState,
  type CharacterAssetConfig,
  type CharacterAssetId,
  type CharacterAssetStatus,
  type LoadingProgressSnapshot,
} from './characterAssets';
import {
  attachHitFlashTracking,
  createContactShadow,
  createDoomRiftShieldOverlay,
  disposeGroupResources,
  type RiggedCharacter,
  type SkeletalAnimController,
} from './modelRegistry';
import { createHeroModel, createVisionAllyModel } from './heroes';
import { createBossModel } from './bosses';
import type { ArenaTextures } from '../textures';
import type { BossId, HeroId } from '../types';

interface CachedGltfEntry {
  source: 'glb' | 'missing';
  gltf?: GLTF;
  extraClips: Partial<Record<CharacterAnimState, THREE.AnimationClip>>;
}

const LOOPING_STATES = new Set<CharacterAnimState>(['idle', 'run', 'block']);

function findMatchingClip(
  clips: THREE.AnimationClip[],
  aliases: string[]
): THREE.AnimationClip | null {
  if (clips.length === 0) return null;
  for (const alias of aliases) {
    const exact = clips.find((c) => c.name.toLowerCase() === alias);
    if (exact) return exact;
  }
  for (const alias of aliases) {
    const partial = clips.find((c) => c.name.toLowerCase().includes(alias));
    if (partial) return partial;
  }
  return null;
}

function buildSkeletalController(
  modelRoot: THREE.Object3D,
  embeddedClips: THREE.AnimationClip[],
  extraClips: Partial<Record<CharacterAnimState, THREE.AnimationClip>>,
  config: CharacterAssetConfig
): SkeletalAnimController | undefined {
  const allClips = [
    ...embeddedClips,
    ...Object.values(extraClips).filter((c): c is THREE.AnimationClip => !!c),
  ];
  if (allClips.length === 0) return undefined;

  const mixer = new THREE.AnimationMixer(modelRoot);
  const actions: Partial<Record<CharacterAnimState, THREE.AnimationAction>> = {};

  (Object.keys(config.clipAliases) as CharacterAnimState[]).forEach((state) => {
    const clip =
      extraClips[state] ?? findMatchingClip(embeddedClips, config.clipAliases[state]);
    if (!clip) return;
    const action = mixer.clipAction(clip);
    if (LOOPING_STATES.has(state)) {
      action.setLoop(THREE.LoopRepeat, Infinity);
    } else {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = state === 'defeat';
    }
    actions[state] = action;
  });

  // Fallback idle action if GLB contains clips with generic names (e.g. "mixamo.com" / "Action")
  if (!actions.idle && allClips.length > 0) {
    const fallbackIdle = mixer.clipAction(allClips[0]);
    fallbackIdle.setLoop(THREE.LoopRepeat, Infinity);
    actions.idle = fallbackIdle;
  }

  let currentState: CharacterAnimState = 'idle';
  let activeOneShot: CharacterAnimState | null = null;
  let activeAction: THREE.AnimationAction | undefined = actions.idle;

  if (activeAction) {
    activeAction.reset().play();
  }

  mixer.addEventListener('finished', (evt) => {
    const finishedAction = evt.action;
    if (activeOneShot && actions[activeOneShot] === finishedAction && activeOneShot !== 'defeat') {
      activeOneShot = null;
      const nextState: CharacterAnimState = 'idle';
      const nextAction = actions[nextState];
      if (nextAction && nextAction !== finishedAction) {
        finishedAction.fadeOut(0.18);
        nextAction.reset().fadeIn(0.18).play();
        activeAction = nextAction;
        currentState = nextState;
      }
    }
  });

  const playState = (
    state: CharacterAnimState,
    options?: { force?: boolean; timeScale?: number }
  ) => {
    const nextAction = actions[state];
    if (!nextAction) return;
    if (currentState === 'defeat' && state !== 'defeat') return;
    if (!options?.force && currentState === state && LOOPING_STATES.has(state)) {
      if (options?.timeScale !== undefined) {
        nextAction.timeScale = options.timeScale;
      }
      return;
    }

    const fadeDur = state === 'dodge' || state === 'attack' || state === 'hit' ? 0.1 : 0.2;
    if (activeAction && activeAction !== nextAction) {
      activeAction.fadeOut(fadeDur);
    }
    nextAction.reset();
    if (options?.timeScale !== undefined) {
      nextAction.timeScale = options.timeScale;
    } else {
      nextAction.timeScale = 1.0;
    }
    nextAction.fadeIn(fadeDur).play();
    activeAction = nextAction;
    currentState = state;
    activeOneShot = LOOPING_STATES.has(state) ? null : state;
  };

  const update = (dt: number, speedRatio: number) => {
    if (currentState !== 'defeat' && !activeOneShot) {
      if (speedRatio > 0.12 && actions.run) {
        playState('run', { timeScale: 0.78 + speedRatio * 0.55 });
      } else if (actions.idle) {
        playState('idle', { timeScale: 1.0 });
      }
    }
    mixer.update(dt);
  };

  const dispose = () => {
    mixer.stopAllAction();
    mixer.uncacheRoot(modelRoot);
  };

  return {
    mixer,
    actions,
    get currentState() {
      return currentState;
    },
    get activeOneShot() {
      return activeOneShot;
    },
    playState,
    update,
    dispose,
  };
}

/**
 * Modular GLB/GLTF Character Asset Loader.
 *
 * Checks public/assets/<filename>, handles Vite SPA HTML fallbacks safely,
 * configures PBR textures & shadows, supports separate animation GLB files,
 * caches templates, and seamlessly falls back to temporary procedural geometry
 * ONLY when an actual GLB file is missing.
 */
export class CharacterAssetLoader {
  private gltfLoader = new GLTFLoader();
  private cache = new Map<CharacterAssetId, CachedGltfEntry>();
  private statuses: Record<CharacterAssetId, CharacterAssetStatus>;
  private maxAnisotropy: number;
  private isSoftwareGl: boolean;
  private textures: ArenaTextures;
  private onProgress?: (snap: LoadingProgressSnapshot) => void;

  constructor(
    textures: ArenaTextures,
    maxAnisotropy: number,
    isSoftwareGl: boolean,
    onProgress?: (snap: LoadingProgressSnapshot) => void
  ) {
    this.textures = textures;
    this.maxAnisotropy = maxAnisotropy;
    this.isSoftwareGl = isSoftwareGl;
    this.onProgress = onProgress;

    this.statuses = {} as Record<CharacterAssetId, CharacterAssetStatus>;
    ALL_CHARACTER_ASSET_IDS.forEach((id) => {
      const cfg = CHARACTER_ASSET_MANIFEST[id];
      this.statuses[id] = {
        id,
        displayName: cfg.displayName,
        filename: cfg.filename,
        status: 'pending',
        clipsFound: [],
        missingAnimations: [...RECOMMENDED_ANIM_CLIPS],
      };
    });
  }

  public getSnapshot(isLoading: boolean, currentLabel: string): LoadingProgressSnapshot {
    const list = Object.values(this.statuses);
    const done = list.filter((s) => s.status === 'glb' || s.status === 'fallback').length;
    const glbLoadedCount = list.filter((s) => s.status === 'glb').length;
    const fallbackCount = list.filter((s) => s.status === 'fallback').length;
    return {
      isLoading,
      progress: Math.round((done / ALL_CHARACTER_ASSET_IDS.length) * 100),
      currentLabel,
      statuses: { ...this.statuses },
      glbLoadedCount,
      fallbackCount,
    };
  }

  private emitProgress(isLoading: boolean, currentLabel: string): void {
    this.onProgress?.(this.getSnapshot(isLoading, currentLabel));
  }

  /**
   * Checks whether a static GLB file actually exists and is not Vite's index.html SPA fallback.
   */
  private async checkBinaryAssetExists(url: string): Promise<boolean> {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (!res.ok) return false;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('text/plain')) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  private loadGltf(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(url, resolve, undefined, reject);
    });
  }

  /**
   * Probes & preloads all 8 registered characters with real progress reporting.
   */
  public async preloadAll(): Promise<LoadingProgressSnapshot> {
    this.emitProgress(true, 'Scanning /public/assets for character models...');

    for (const id of ALL_CHARACTER_ASSET_IDS) {
      const cfg = CHARACTER_ASSET_MANIFEST[id];
      this.statuses[id] = {
        ...this.statuses[id],
        status: 'loading',
        message: `Checking ${cfg.filename}`,
      };
      this.emitProgress(true, `Checking ${cfg.filename}...`);
      await this.loadEntry(id);
    }

    const finalSnap = this.getSnapshot(false, 'Ready');
    this.emitProgress(false, 'Ready');
    return finalSnap;
  }

  public async loadEntry(id: CharacterAssetId): Promise<CachedGltfEntry> {
    const existing = this.cache.get(id);
    if (existing) return existing;

    const cfg = CHARACTER_ASSET_MANIFEST[id];
    const exists = await this.checkBinaryAssetExists(cfg.modelPath);

    if (!exists) {
      const miss: CachedGltfEntry = { source: 'missing', extraClips: {} };
      this.cache.set(id, miss);
      this.statuses[id] = {
        id,
        displayName: cfg.displayName,
        filename: cfg.filename,
        status: 'fallback',
        clipsFound: [],
        missingAnimations: [...RECOMMENDED_ANIM_CLIPS],
        message: `Missing /public/assets/${cfg.filename} (using temporary fallback)`,
      };
      return miss;
    }

    try {
      const gltf = await this.loadGltf(cfg.modelPath);
      const extraClips: Partial<Record<CharacterAnimState, THREE.AnimationClip>> = {};

      if (cfg.animationFiles) {
        for (const [state, animUrl] of Object.entries(cfg.animationFiles)) {
          if (!animUrl) continue;
          const animExists = await this.checkBinaryAssetExists(animUrl);
          if (!animExists) continue;
          try {
            const animGltf = await this.loadGltf(animUrl);
            if (animGltf.animations.length > 0) {
              extraClips[state as CharacterAnimState] = animGltf.animations[0];
            }
          } catch {
            // Skip incompatible optional external animation clip cleanly
          }
        }
      }

      const clipNames = [
        ...gltf.animations.map((c) => c.name),
        ...Object.keys(extraClips),
      ];
      const missingAnimations = RECOMMENDED_ANIM_CLIPS.filter(
        (st) => !extraClips[st] && !findMatchingClip(gltf.animations, cfg.clipAliases[st])
      );
      const entry: CachedGltfEntry = { source: 'glb', gltf, extraClips };
      this.cache.set(id, entry);
      this.statuses[id] = {
        id,
        displayName: cfg.displayName,
        filename: cfg.filename,
        status: 'glb',
        clipsFound: clipNames,
        missingAnimations,
        message: `Loaded ${cfg.filename}`,
      };
      return entry;
    } catch {
      const miss: CachedGltfEntry = { source: 'missing', extraClips: {} };
      this.cache.set(id, miss);
      this.statuses[id] = {
        id,
        displayName: cfg.displayName,
        filename: cfg.filename,
        status: 'fallback',
        clipsFound: [],
        missingAnimations: [...RECOMMENDED_ANIM_CLIPS],
        message: `Failed to parse ${cfg.filename} (using temporary fallback)`,
      };
      return miss;
    }
  }

  /**
   * Builds a ready-to-render RiggedCharacter from cached GLB if available,
   * otherwise from the temporary procedural fallback geometry.
   */
  public instantiateCharacter(id: CharacterAssetId): RiggedCharacter {
    const cfg = CHARACTER_ASSET_MANIFEST[id];
    const cached = this.cache.get(id);

    if (cached && cached.source === 'glb' && cached.gltf) {
      return this.buildFromGltf(cfg, cached.gltf, cached.extraClips);
    }
    return this.buildFallback(cfg);
  }

  private buildFromGltf(
    cfg: CharacterAssetConfig,
    gltf: GLTF,
    extraClips: Partial<Record<CharacterAnimState, THREE.AnimationClip>>
  ): RiggedCharacter {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const model = cloneSkinnedObject(gltf.scene);

    // Configure PBR textures, anisotropy, shadows & environment reflections
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = !this.isSoftwareGl;
        obj.receiveShadow = !this.isSoftwareGl;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.envMapIntensity = cfg.envMapIntensity;
            if (m.map) {
              m.map.colorSpace = THREE.SRGBColorSpace;
              m.map.anisotropy = this.maxAnisotropy;
            }
            if (m.emissiveMap) {
              m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
              m.emissiveMap.anisotropy = this.maxAnisotropy;
            }
            if (m.normalMap) m.normalMap.anisotropy = this.maxAnisotropy;
            if (m.roughnessMap) m.roughnessMap.anisotropy = this.maxAnisotropy;
            if (m.metalnessMap) m.metalnessMap.anisotropy = this.maxAnisotropy;
            m.needsUpdate = true;
          }
        });
      }
    });

    // Apply rotation offset before measuring bounds
    model.rotation.y = cfg.transform.rotationYOffset;
    model.updateMatrixWorld(true);

    // Optional bounding-box height normalization + automatic floor grounding (y = 0)
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    let finalScale = cfg.transform.scale;
    if (cfg.transform.targetHeight !== null && size.y > 0.01) {
      finalScale = (cfg.transform.targetHeight / size.y) * cfg.transform.scale;
    }
    model.scale.setScalar(finalScale);
    model.updateMatrixWorld(true);

    if (cfg.transform.autoGround) {
      const groundedBox = new THREE.Box3().setFromObject(model);
      model.position.y -= groundedBox.min.y;
    }
    model.position.x += cfg.transform.positionOffset[0];
    model.position.y += cfg.transform.positionOffset[1];
    model.position.z += cfg.transform.positionOffset[2];

    body.add(model);

    // Skeletal AnimationMixer controller
    const animController = buildSkeletalController(model, gltf.animations, extraClips, cfg);

    // Dummy sub-group anchors for interface compatibility
    const dummyNode = () => new THREE.Group();
    const head = dummyNode();
    const leftArm = dummyNode();
    const rightArm = dummyNode();
    const leftLeg = dummyNode();
    const rightLeg = dummyNode();

    // Preserve Doctor Doom's Rift Aegis dome overlay on GLB replacements too
    let shieldBubble: THREE.Mesh | undefined;
    let shieldUniforms: THREE.ShaderMaterial['uniforms'] | undefined;
    if (cfg.attachRiftShield) {
      const shield = createDoomRiftShieldOverlay(cfg.transform.scale);
      shieldBubble = shield.shieldBubble;
      shieldUniforms = shield.shieldUniforms;
      root.add(shieldBubble);
    }

    // Preserve Vision's golden ally ring marker on GLB replacements too
    let aura: THREE.Object3D | undefined;
    if (cfg.attachAllyRing) {
      const allyRing = new THREE.Mesh(
        new THREE.RingGeometry(0.75, 0.92, 32),
        new THREE.MeshBasicMaterial({
          color: '#facc15',
          transparent: true,
          opacity: 0.58,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      allyRing.rotation.x = -Math.PI / 2;
      allyRing.position.y = 0.06;
      root.add(allyRing);
      aura = allyRing;
    }

    const contactShadow = createContactShadow(
      this.textures.contactShadow,
      Math.max(1.0, cfg.collisionRadius * 0.95),
      cfg.role === 'boss' ? 0.65 : 0.54
    );
    root.add(contactShadow);
    const { hitFlashMaterials, baseEmissives } = attachHitFlashTracking(body);

    const rig: RiggedCharacter = {
      root,
      body,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      aura,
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
      isProceduralPlaceholder: false,
      animController,
      assetSource: 'glb',
      collisionRadius: cfg.collisionRadius,
      playAnim: (state, force) => {
        animController?.playState(state, { force });
        if (state === 'attack' || state === 'attack2') {
          rig.meleePose = state;
          rig.attackDuration = 0.32;
          rig.attackTimer = 0.32;
        } else if (state === 'kick') {
          rig.meleePose = 'kick';
          rig.attackDuration = 0.46;
          rig.attackTimer = 0.46;
        } else if (state === 'heavy') {
          rig.meleePose = 'heavy';
          rig.attackDuration = 0.68;
          rig.attackTimer = 0.68;
        } else if (state === 'parry') {
          rig.meleePose = 'parry';
          rig.attackDuration = 0.28;
          rig.attackTimer = 0.28;
        }
        if (state === 'special') rig.castTimer = 0.65;
      },
      dispose: () => {
        animController?.dispose();
        disposeGroupResources(root);
      },
    };
    return rig;
  }

  private buildFallback(cfg: CharacterAssetConfig): RiggedCharacter {
    let rig: RiggedCharacter;
    if (cfg.role === 'hero') {
      rig = createHeroModel(cfg.id as HeroId, this.textures, this.isSoftwareGl);
    } else if (cfg.role === 'ally') {
      rig = createVisionAllyModel(this.textures, this.isSoftwareGl);
    } else {
      rig = createBossModel(
        cfg.id as BossId,
        this.textures,
        cfg.transform.scale,
        this.isSoftwareGl
      );
    }

    rig.assetSource = 'fallback';
    rig.collisionRadius = cfg.collisionRadius;
    rig.playAnim = (state) => {
      if (state === 'attack' || state === 'attack2') {
        rig.meleePose = state;
        rig.attackDuration = 0.32;
        rig.attackTimer = 0.32;
      } else if (state === 'kick') {
        rig.meleePose = 'kick';
        rig.attackDuration = 0.46;
        rig.attackTimer = 0.46;
      } else if (state === 'heavy') {
        rig.meleePose = 'heavy';
        rig.attackDuration = 0.68;
        rig.attackTimer = 0.68;
      } else if (state === 'parry') {
        rig.meleePose = 'parry';
        rig.attackDuration = 0.28;
        rig.attackTimer = 0.28;
      } else if (state === 'special') {
        rig.castTimer = 0.65;
      } else if (state === 'hit') {
        rig.hitFlashTimer = 0.14;
      }
    };
    return rig;
  }
}
