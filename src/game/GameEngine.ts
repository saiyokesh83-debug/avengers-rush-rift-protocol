import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ARENA_RADIUS,
  BOSS_ORDER,
  BOSSES,
  HERO_ARMOR_MITIGATION,
  HEROES,
  MATCH_DURATION,
  PLAYER_COLLISION_RADIUS,
  loadSavedProgress,
  saveProgress,
} from './constants';
import type {
  AbilitySlot,
  BossId,
  EarnedBooster,
  FloatingDamage,
  GamePhase,
  HeroId,
  HudSnapshot,
  MatchMode,
  RoundRewardSnapshot,
  SavedProgress,
  TutorialSnapshot,
  VisionAIState,
} from './types';
import { ROUND_REWARDS, STAGE_CONFIGS, type MinionType } from './stages';
import { createProceduralTextures, type ArenaTextures } from './textures';
import { buildCosmicArena, type ArenaHandle } from './arena';
import { CharacterAssetLoader } from './models/CharacterAssetLoader';
import { CHARACTER_ASSET_MANIFEST, type LoadingProgressSnapshot } from './models/characterAssets';
import { updateRigAnimation, type RiggedCharacter } from './models/modelRegistry';
import { createMinionRig, updateMinionAnimation, type MinionRig } from './models/minions';
import { VfxManager } from './vfx';
import { soundEngine } from './audio';

interface ActiveMinion {
  id: number;
  type: MinionType;
  rig: MinionRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  facing: number;
  hp: number;
  maxHp: number;
  attackCooldown: number;
  supportCooldown: number;
  orbitOffset: number;
  seed: number;
}

interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fromPlayer: boolean;
  fromVision?: boolean;
  damage: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  homingBoss?: boolean;
  boomerang?: boolean;
  returning?: boolean;
  hitsRemaining?: number;
  hitCooldown?: number;
}

interface PendingMeleeHit {
  timer: number;
  step: 1 | 2 | 3 | 4; // 1..3 = combo, 4 = heavy
  damage: number;
  range: number;
  arcCos: number;
  knockback: number;
  isHeavy: boolean;
  color: string;
  tilt: number;
  sweepDir: number;
  hitDone: boolean;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _aimGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) return true;
    const ext = probe.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
    const gpu = String(probe.getParameter(param));
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ArenaTextures;
  private arena: ArenaHandle;
  private vfx: VfxManager;
  private assetLoader: CharacterAssetLoader;
  private loadingSnapshot: LoadingProgressSnapshot;
  private isSoftwareGl: boolean;

  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private elapsed = 0;
  private hudEmitTimer = 0;

  // Game state — single authoritative round state (only one round active at a time)
  private phase: GamePhase = 'title';
  private mode: MatchMode = 'campaign';
  private saved: SavedProgress;
  private heroId: HeroId;
  private activeRound: 1 | 2 | 3 | 4 = 1;
  private completedRound: 1 | 2 | 3 | 4 | null = null;
  private transitionInProgress = false;
  private bossId: BossId = 'loki';
  private timer = MATCH_DURATION;
  private transitionTimer = 0;
  private transitionTargetBoss: BossId | null = null;
  private carriedEnergy = 75;

  // Automatic round reward & booster state (reset on full match restart)
  private damageMultiplier = 1.0;
  private rewardsClaimedRounds = new Set<number>();
  private earnedBoosters: EarnedBooster[] = [];
  private roundRewardSnapshot: RoundRewardSnapshot | null = null;
  private rewardDamageSfxPlayed = false;

  // Cinematic individual Hero Introduction state (plays once per match before Round 1)
  private introPlayedForMatch = false;
  private introElapsed = 0;
  private readonly introDuration = 8.8;
  private introMilestones = new Set<string>();
  private introKeyLight: THREE.PointLight | null = null;
  private introRimLight: THREE.PointLight | null = null;
  private introShieldProp: THREE.Mesh | null = null;
  private introStage: 'entrance' | 'showcase' | 'pose' | 'establishing' = 'entrance';
  private introActiveAbility = -1;
  private introEnemiesSpawned = false;

  // Cinematic Villain Introduction state (plays once per round per match)
  private villainIntrosPlayed = new Set<BossId>();
  private villainIntroElapsed = 0;
  private villainIntroDuration = 6.2;
  private villainIntroMilestones = new Set<string>();
  private villainIntroPortal: THREE.Group | null = null;
  private villainIntroFadeDarkness = 0;
  private villainIntroShowTitle = false;
  private villainIntroShowVision = false;
  private villainIntroRound: 1 | 2 | 3 | 4 = 1;
  private villainIntroPendingResetHp = false;
  private villainIntroTitle = '';
  private villainIntroSubtitle = '';

  // Cinematic Comic-to-Multiverse Opening Sequence state (runs during 'title' phase)
  private openingElapsed = 0;
  private openingStage: 'montage' | 'portal' | 'logo' | 'hold' = 'montage';
  private openingPanelIndex = 0;
  private openingMilestones = new Set<string>();
  private openingPortalGroup: THREE.Group | null = null;

  // Actors
  private heroRig: RiggedCharacter | null = null;
  private bossRig: RiggedCharacter | null = null;
  private visionRig: RiggedCharacter | null = null;
  private minions: ActiveMinion[] = [];
  private nextMinionId = 1;
  private waveSpawnedTotal = 0;
  private waveSpawnTimer = 0;
  private roundMinionsDefeated = 0;
  private minionsDefeated = 0;
  private waitingForMinionsClear = false;

  private playerPos = new THREE.Vector3(0, 0, 8.5);
  private playerVel = new THREE.Vector3();
  private playerVelY = 0;
  private isGrounded = true;
  private landAnimTimer = 0;
  private airAttackActive = false;
  private airAttackDiveHero: HeroId | null = null;
  private lmbHeldTime = 0;
  private lmbHeavyTriggered = false;
  private playerFacing = Math.PI;
  private playerHp = 200;
  private playerMaxHp = 200;
  private playerEnergy = 75;
  private playerMaxEnergy = 100;
  private dodgeTimer = 0;
  private dodgeDir = new THREE.Vector3();
  private invulnTimer = 0;
  private shieldBuffer = 0;
  private perfectDodges = 0;
  private perfectDodgeCooldown = 0;
  private playerKnockbackVel = new THREE.Vector3();

  // Melee combat, 3-hit combo, heavy wind-up, block & timed parry
  private comboStep = 0;
  private comboResetTimer = 0;
  private queuedMeleeAttack = false;
  private pendingMeleeHit: PendingMeleeHit | null = null;
  private meleeLungeTimer = 0;
  private meleeLungeDir = new THREE.Vector3();
  private meleeLungeSpeed = 0;
  private heavyWindupTimer = 0;
  private readonly heavyWindupDuration = 0.36;
  private isBlocking = false;
  private blockHeldByKey = false;
  private blockHeldByMouse = false;
  private blockHeldByUi = false;
  private parryWindowTimer = 0;
  private parriesPerformed = 0;

  private bossPos = new THREE.Vector3(0, 0, -6.5);
  private bossFacing = 0;
  private bossHp = 300;
  private bossMaxHp = 300;
  private bossPhase: 1 | 2 | 3 = 1;
  private bossShield = 0;
  private bossMaxShield = 0;
  private shieldTriggered72 = false;
  private shieldTriggered38 = false;
  private bossStaggerTimer = 0;
  private bossActionTimer = 1.6;
  private bossAttackName: string | null = null;
  private bossAttackNameTimer = 0;
  private bossBanner: string | null = null;
  private bossBannerTimer = 0;
  private bossChargeVel = new THREE.Vector3();
  private bossChargeTimer = 0;
  private bossKnockbackVel = new THREE.Vector3();
  private bossRageActive = false;
  private bossDefenseShieldTimer = 0;
  private ultronDashHeight = 0;
  private lokiClones: Array<{
    rig: RiggedCharacter;
    pos: THREE.Vector3;
    angle: number;
    life: number;
    maxLife: number;
  }> = [];
  private doomLastStand = false;
  private bossDefeatedInStage = false;

  // Vision autonomous AI (active ONLY during Stage 4 Doctor Doom battle)
  private visionPos = new THREE.Vector3(-6.2, 0, 4.2);
  private visionFacing = 0;
  private visionHp = 240;
  private visionMaxHp = 240;
  private visionState: VisionAIState = 'ORBIT';
  private visionThreat = 0;
  private visionStateTimer = 0;
  private visionFireCooldown = 0.8;
  private visionBeamTimer = 0;
  private visionCallout: string | null = null;
  private visionCalloutTimer = 0;
  private visionOrbitAngle = 1.9;
  private visionActiveHitTimer = 0;
  private visionRepairTimer = 0;

  // Teamwork combo tracking & Rift Link finisher
  private comboReady = false;
  private comboWindow = 0;
  private teamworkCombos = 0;
  private teamworkMeter = 25;
  private readonly teamworkMax = 100;
  private teamworkCharged = false;
  private riftLinkReady = false;
  private riftLinkAnimating = 0;
  private playerHitFlash = 0;
  private hitstopTimer = 0;
  private fovKick = 0;
  private trailTimer = 0;
  private damageDealt = 0;
  private damageTaken = 0;
  private dodgesPerformed = 0;
  private hitStreak = 0;
  private hitStreakTimer = 0;

  // Interactive 20-second tutorial tracker
  private tutorial: TutorialSnapshot = {
    active: false,
    moved: false,
    attacked: false,
    dodged: false,
    usedSpecial: false,
    completed: false,
  };
  private tutorialTimer = 0;

  // Cooldowns
  private cooldowns: Record<Exclude<AbilitySlot, 'riftlink' | 'jump'>, number> = {
    basic: 0,
    heavy: 0,
    block: 0,
    q: 0,
    e: 0,
    r: 0,
    dodge: 0,
  };
  private maxCooldowns: Record<Exclude<AbilitySlot, 'riftlink' | 'jump'>, number> = {
    basic: 0.34,
    heavy: 2.4,
    block: 0.3,
    q: 5.0,
    e: 7.5,
    r: 14.0,
    dodge: 1.55,
  };

  // Camera & Aiming
  private camShake = 0;
  private aimWorldPos = new THREE.Vector3(0, 0, -6);
  private aimReticle: THREE.Mesh;
  private raycaster = new THREE.Raycaster();
  private mouseNdc = new THREE.Vector2(0, 0);
  private mouseHasMoved = false;

  // Input flags
  private keys = new Set<string>();
  private firingHeld = false;

  // Projectiles & Floating numbers
  private projectiles: Projectile[] = [];
  private projGeoOrb = new THREE.SphereGeometry(0.28, 10, 10);
  private projGeoShield = new THREE.CylinderGeometry(0.55, 0.55, 0.08, 18);
  private floatingNumbers: FloatingDamage[] = [];
  private nextDamageId = 1;

  // Event handler refs for cleanup
  private onResizeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerUpBound: () => void;
  private onContextMenuBound: (e: MouseEvent) => void;
  private onContextLostBound: (e: Event) => void;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.saved = loadSavedProgress();
    this.heroId = this.saved.selectedHero;
    this.activeRound = 1;
    this.bossId = 'loki';
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#090714');
    this.scene.fog = new THREE.FogExp2('#0d091f', 0.0145);

    // Studio environment reflection for crisp metallic armor
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 240);
    this.camera.position.set(0, 14.5, 22.5);
    this.camera.lookAt(0, 1.5, -2);

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.arena = buildCosmicArena(this.scene, this.textures, this.isSoftwareGl);
    this.vfx = new VfxManager(this.scene);

    // Modular GLB/GLTF character asset loader with graceful fallback when files are absent
    this.assetLoader = new CharacterAssetLoader(
      this.textures,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.isSoftwareGl,
      (snap) => {
        this.loadingSnapshot = snap;
        this.emitHud();
      }
    );
    this.loadingSnapshot = this.assetLoader.getSnapshot(true, 'Initializing character assets...');

    // Crisp ground aim reticle ring
    const retMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.aimReticle = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 28), retMat);
    this.aimReticle.rotation.x = -Math.PI / 2;
    this.aimReticle.position.y = 0.07;
    this.aimReticle.visible = false;
    this.scene.add(this.aimReticle);

    // Spawn immediate fallback rigs so arena is alive while async GLB check runs
    this.rebuildActorsForCurrentSelection();
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Asynchronously probe/load all 8 GLB character models from public/assets/
    void this.assetLoader.preloadAll().then(() => {
      if (this.disposed) return;
      if (this.phase === 'menu') {
        this.rebuildActorsForCurrentSelection();
      }
      this.emitHud();
    });

    // Attach listeners
    this.onResizeBound = () => this.handleResize();
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerUpBound = () => {
      this.firingHeld = false;
      this.blockHeldByMouse = false;
      this.syncBlockState();
    };
    this.onContextMenuBound = (e) => e.preventDefault();
    this.onContextLostBound = (e) => e.preventDefault();

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);

    this.emitHud();
    this.lastTimestamp = performance.now();
    this.startLoop();
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.update(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.scheduleAfterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private scheduleAfterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  // --- Public UI Controls ---

  public selectHero(heroId: HeroId): void {
    if (this.heroId === heroId) return;
    this.heroId = heroId;
    this.saved.selectedHero = heroId;
    saveProgress(this.saved);
    this.rebuildActorsForCurrentSelection();
    this.emitHud();
  }

  public selectBoss(_bossId: BossId): void {
    // Future rounds cannot be activated before their round is reached.
    if (this.phase === 'menu' && (this.activeRound !== 1 || this.bossId !== 'loki')) {
      this.activeRound = 1;
      this.bossId = 'loki';
      this.saved.selectedBoss = 'loki';
      saveProgress(this.saved);
      this.rebuildActorsForCurrentSelection();
      this.emitHud();
    }
  }

  public startCampaign(): void {
    soundEngine.unlock();
    this.mode = 'campaign';
    this.activeRound = 1;
    this.completedRound = null;
    this.transitionInProgress = false;
    this.bossId = 'loki';
    this.saved.selectedBoss = 'loki';
    saveProgress(this.saved);
    this.timer = MATCH_DURATION;
    this.carriedEnergy = 75;
    this.damageMultiplier = 1.0;
    this.rewardsClaimedRounds.clear();
    this.earnedBoosters = [];
    this.roundRewardSnapshot = null;
    this.rewardDamageSfxPlayed = false;
    this.damageDealt = 0;
    this.damageTaken = 0;
    this.dodgesPerformed = 0;
    this.perfectDodges = 0;
    this.parriesPerformed = 0;
    this.roundMinionsDefeated = 0;
    this.minionsDefeated = 0;
    this.teamworkCombos = 0;
    this.resetTutorial(true);
    this.villainIntrosPlayed.clear();
    if (!this.introPlayedForMatch) {
      this.introPlayedForMatch = true;
      this.startHeroIntro();
    } else {
      this.initStage(1, true);
    }
  }

  public startBattle(): void {
    // Always start from Round 1 so future rounds never spawn early.
    this.startCampaign();
  }

  private resetTutorial(active: boolean): void {
    this.tutorial = {
      active,
      moved: false,
      attacked: false,
      dodged: false,
      usedSpecial: false,
      completed: false,
    };
    this.tutorialTimer = 0;
  }

  public dismissTutorial(): void {
    this.tutorial.active = false;
    this.emitHud();
  }

  public toggleTutorial(): void {
    this.tutorial.active = !this.tutorial.active;
    if (this.tutorial.active) {
      this.tutorial.completed = false;
      this.tutorialTimer = 0;
    }
    this.emitHud();
  }

  private initStage(round: 1 | 2 | 3 | 4, resetPlayerHp: boolean): void {
    this.activeRound = round;
    const bossId = BOSS_ORDER[round - 1];
    this.bossId = bossId;
    this.completedRound = null;
    this.transitionInProgress = false;
    this.roundMinionsDefeated = 0;
    this.clearProjectiles();
    this.clearMinions();
    this.clearLokiClones();
    this.vfx.clearAll();
    this.floatingNumbers = [];

    const hero = HEROES[this.heroId];
    const boss = BOSSES[this.bossId];
    const stage = STAGE_CONFIGS[this.bossId];

    this.phase = 'playing';
    this.transitionTimer = 0;
    this.transitionTargetBoss = null;
    this.roundRewardSnapshot = null;
    this.rewardDamageSfxPlayed = false;

    this.playerMaxHp = hero.maxHp;
    if (resetPlayerHp) {
      this.playerHp = hero.maxHp;
    } else {
      // Carry exact player health between automatic rounds
      this.playerHp = Math.max(1, Math.min(hero.maxHp, this.playerHp));
    }
    this.playerMaxEnergy = hero.maxEnergy;
    if (resetPlayerHp) {
      this.playerEnergy = Math.min(hero.maxEnergy, this.carriedEnergy);
    } else {
      // Carry exact player energy between automatic rounds
      this.playerEnergy = Math.max(0, Math.min(hero.maxEnergy, this.carriedEnergy));
    }
    this.playerPos.set(0, 0, 9.2);
    this.playerVel.set(0, 0, 0);
    this.playerVelY = 0;
    this.isGrounded = true;
    this.landAnimTimer = 0;
    this.airAttackActive = false;
    this.airAttackDiveHero = null;
    this.lmbHeldTime = 0;
    this.lmbHeavyTriggered = false;
    this.playerKnockbackVel.set(0, 0, 0);
    this.playerFacing = Math.PI;
    this.dodgeTimer = 0;
    this.invulnTimer = 0.8;
    this.shieldBuffer = 0;
    this.perfectDodgeCooldown = 0;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.queuedMeleeAttack = false;
    this.pendingMeleeHit = null;
    this.meleeLungeTimer = 0;
    this.heavyWindupTimer = 0;
    this.isBlocking = false;
    this.blockHeldByKey = false;
    this.blockHeldByMouse = false;
    this.blockHeldByUi = false;
    this.parryWindowTimer = 0;
    this.bossRageActive = false;
    this.bossDefenseShieldTimer = 0;
    this.ultronDashHeight = 0;

    this.bossMaxHp = boss.maxHp;
    this.bossHp = boss.maxHp;
    this.bossPhase = 1;
    this.bossShield = 0;
    this.bossMaxShield = 0;
    this.shieldTriggered72 = false;
    this.shieldTriggered38 = false;
    this.bossPos.set(0, 0, -6.5);
    this.bossFacing = 0;
    this.bossStaggerTimer = 0;
    this.bossActionTimer = 1.45;
    this.bossChargeTimer = 0;
    this.bossKnockbackVel.set(0, 0, 0);
    this.bossAttackName = null;
    this.bossAttackNameTimer = 0;
    this.doomLastStand = false;
    this.bossDefeatedInStage = false;
    this.waitingForMinionsClear = false;
    this.waveSpawnedTotal = 0;
    this.waveSpawnTimer = stage.wave ? stage.wave.respawnInterval : 0;

    this.showBanner(`Round ${round}: ${boss.name} · ${stage.arenaSubtitle}`, 2.8);

    // Vision ONLY joins during Round 4 (Doctor Doom)
    this.visionHp = this.visionMaxHp;
    this.visionPos.set(-6.5, 0, 4.8);
    this.visionState = 'ORBIT';
    this.visionThreat = 0;
    this.visionStateTimer = 1.2;
    this.visionFireCooldown = 0.9;
    this.visionBeamTimer = 0;
    this.visionRepairTimer = 0;
    this.visionCallout = round === 4 ? 'Linked for Round 4! Disrupt Doom’s Aegis.' : null;
    this.visionCalloutTimer = round === 4 ? 3.4 : 0;

    this.comboReady = false;
    this.comboWindow = 0;
    this.teamworkMeter = round === 4 ? 25 : 0;
    this.teamworkCharged = false;
    this.riftLinkReady = false;
    this.riftLinkAnimating = 0;
    this.playerHitFlash = 0;
    this.hitstopTimer = 0;
    this.fovKick = 0;
    this.hitStreak = 0;
    this.hitStreakTimer = 0;

    this.maxCooldowns = {
      basic: hero.basicCooldown,
      heavy: hero.heavyCooldown,
      block: 0.3,
      e: hero.abilities[0].cooldown,
      q: hero.abilities[1].cooldown,
      r: hero.abilities[2].cooldown,
      dodge: 1.55,
    };
    this.cooldowns = { basic: 0, heavy: 0, block: 0, q: 0, e: 0, r: 0, dodge: 0 };

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(stage.fogColor);
      this.scene.fog.density = stage.fogDensity;
    }

    this.rebuildActorsForCurrentSelection();

    // Spawn only the current round's required minion wave (Round 1 Chitauri / Round 2 Drones)
    if (stage.wave) {
      for (let i = 0; i < stage.wave.initialCount; i++) {
        this.spawnMinion(stage.wave.minionType, i);
      }
    }

    soundEngine.startMusic(bossId);
    this.aimReticle.visible = true;
    (this.aimReticle.material as THREE.MeshBasicMaterial).color.set(hero.energyColor);
    this.emitHud();
  }

  private getHeroIntroTagline(heroId: HeroId): string {
    if (heroId === 'ironman') return 'ARMORED FOR THE RIFT';
    if (heroId === 'thor') return 'GOD OF THUNDER';
    return 'SHIELD OF THE MULTIVERSE';
  }

  private clearIntroProps(): void {
    if (this.introKeyLight) {
      this.scene.remove(this.introKeyLight);
      this.introKeyLight.dispose();
      this.introKeyLight = null;
    }
    if (this.introRimLight) {
      this.scene.remove(this.introRimLight);
      this.introRimLight.dispose();
      this.introRimLight = null;
    }
    if (this.introShieldProp) {
      this.scene.remove(this.introShieldProp);
      this.introShieldProp.geometry.dispose();
      const mats = Array.isArray(this.introShieldProp.material)
        ? this.introShieldProp.material
        : [this.introShieldProp.material];
      mats.forEach((m) => m.dispose());
      this.introShieldProp = null;
    }
    if (this.villainIntroPortal) {
      this.scene.remove(this.villainIntroPortal);
      this.villainIntroPortal.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => m.dispose());
        }
      });
      this.villainIntroPortal = null;
    }
    if (this.openingPortalGroup && this.phase !== 'title' && this.phase !== 'mainMenu') {
      this.disposeOpeningPortal();
    }
    this.villainIntroFadeDarkness = 0;
    this.villainIntroShowTitle = false;
    this.villainIntroShowVision = false;
    if (this.heroRig?.weapon) {
      this.heroRig.weapon.visible = true;
    }
    this.introEnemiesSpawned = false;
  }

  private ensureOpeningPortal(): THREE.Group {
    if (this.openingPortalGroup) return this.openingPortalGroup;
    const group = new THREE.Group();
    group.position.set(0, 3.0, -3.5);

    const makeRing = (radius: number, tube: number, color: string, opacity: number, tiltX: number, tiltY: number) => {
      const geo = new THREE.TorusGeometry(radius, tube, 16, 64);
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.set(tiltX, tiltY, 0);
      return mesh;
    };

    // Dramatic red, blue, and gold interlocking multiverse rings
    group.add(makeRing(4.8, 0.19, '#ef4444', 0.92, 0.25, -0.15)); // Crimson
    group.add(makeRing(4.1, 0.16, '#38bdf8', 0.95, -0.32, 0.22)); // Electric Blue
    group.add(makeRing(3.4, 0.14, '#f59e0b', 0.92, 0.18, 0.42)); // Molten Gold
    group.add(makeRing(2.55, 0.12, '#fde68a', 0.85, -0.2, -0.35)); // Inner Gold Flare

    // Luminous inner rift disc
    const coreGeo = new THREE.CircleGeometry(3.7, 48);
    const coreMat = new THREE.MeshBasicMaterial({
      color: '#1d4ed8',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    group.add(new THREE.Mesh(coreGeo, coreMat));

    // Outer halo ring
    const haloGeo = new THREE.RingGeometry(4.6, 5.9, 64);
    const haloMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.z = -0.15;
    group.add(halo);

    group.scale.setScalar(0.02);
    this.openingPortalGroup = group;
    this.scene.add(group);
    return group;
  }

  private disposeOpeningPortal(): void {
    if (!this.openingPortalGroup) return;
    this.scene.remove(this.openingPortalGroup);
    this.openingPortalGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => m.dispose());
      }
    });
    this.openingPortalGroup = null;
  }

  public unlockOpeningAudio(): void {
    soundEngine.unlock();
    soundEngine.playTheme('ensemble', 1400);
    this.emitHud();
  }

  public skipOpeningToMenu(): void {
    soundEngine.unlock();
    this.openMainMenu();
  }

  public advanceOpeningOrHold(): void {
    soundEngine.unlock();
    soundEngine.playTheme('ensemble', 1200);
    if (this.openingStage === 'hold') {
      this.openMainMenu();
    } else {
      // First click/key unlocks audio and jumps straight to Scene 4 logo hold
      this.openingElapsed = 8.85;
      this.openingStage = 'hold';
      this.openingPanelIndex = 2;
      const portal = this.ensureOpeningPortal();
      portal.scale.setScalar(1.22);
      soundEngine.playLogoExplosion();
      this.vfx.spawnShockwave(0, -3.5, 11.5, '#ef4444', 0.65);
      this.vfx.spawnShockwave(0, -3.5, 9.2, '#38bdf8', 0.58);
      this.vfx.spawnShockwave(0, -3.5, 7.2, '#f59e0b', 0.52);
      this.emitHud();
    }
  }

  private createIntroPortal(colorA: string, colorB: string, scale = 1): THREE.Group {
    const group = new THREE.Group();
    const outerGeo = new THREE.TorusGeometry(3.1 * scale, 0.24 * scale, 16, 48);
    const outerMat = new THREE.MeshBasicMaterial({
      color: colorA,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(outerGeo, outerMat);
    group.add(outer);

    const innerGeo = new THREE.TorusGeometry(2.35 * scale, 0.14 * scale, 12, 42);
    const innerMat = new THREE.MeshBasicMaterial({
      color: colorB,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    group.add(inner);

    const coreGeo = new THREE.CircleGeometry(2.85 * scale, 36);
    const coreMat = new THREE.MeshBasicMaterial({
      color: colorA,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core);

    const swirlGeo = new THREE.RingGeometry(1.1 * scale, 2.55 * scale, 32);
    const swirlMat = new THREE.MeshBasicMaterial({
      color: colorB,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const swirl = new THREE.Mesh(swirlGeo, swirlMat);
    swirl.position.z = 0.04;
    group.add(swirl);

    return group;
  }

  private startHeroIntro(): void {
    this.phase = 'heroIntro';
    this.activeRound = 1;
    this.bossId = 'loki';
    this.timer = MATCH_DURATION;
    this.firingHeld = false;
    this.aimReticle.visible = false;
    this.clearProjectiles();
    this.clearMinions();
    this.clearLokiClones();
    this.clearIntroProps();
    this.vfx.clearAll();
    this.floatingNumbers = [];

    this.introElapsed = 0;
    this.introMilestones.clear();
    this.introStage = 'entrance';
    this.introActiveAbility = -1;
    this.introEnemiesSpawned = false;

    const stage = STAGE_CONFIGS.loki;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(stage.fogColor);
      this.scene.fog.density = stage.fogDensity;
    }

    // Build ONLY the selected hero for the showcase — no future-round enemies, no Vision
    this.rebuildActorsForCurrentSelection();
    this.playerPos.set(0, 0, 2.0);
    this.playerFacing = 0;

    // Dramatic spotlighting dedicated to the Hero Intro scene
    const heroColor =
      this.heroId === 'ironman'
        ? '#38bdf8'
        : this.heroId === 'thor'
        ? '#67e8f9'
        : '#60a5fa';
    const rimColor =
      this.heroId === 'ironman'
        ? '#f97316'
        : this.heroId === 'thor'
        ? '#a5f3fc'
        : '#f87171';

    this.introKeyLight = new THREE.PointLight(heroColor, 4.2, 24, 1.4);
    this.introKeyLight.position.set(2.4, 4.5, 5.2);
    this.scene.add(this.introKeyLight);

    this.introRimLight = new THREE.PointLight(rimColor, 3.6, 20, 1.4);
    this.introRimLight.position.set(-3.2, 3.8, -1.6);
    this.scene.add(this.introRimLight);

    // Iron Man starts high in the sky; Thor drops through lightning; Cap enters low & poised
    if (this.heroId === 'ironman') {
      this.playerPos.set(0, 14.0, 2.0);
      this.camera.position.set(3.2, 4.2, 7.6);
    } else if (this.heroId === 'thor') {
      this.playerPos.set(0, 12.5, 2.0);
      this.camera.position.set(-3.6, 3.6, 8.2);
    } else {
      this.playerPos.set(0, 0, 4.6);
      this.camera.position.set(2.6, 1.9, 7.4);
    }
    this.syncRigTransforms();
    soundEngine.playTheme(this.heroId, 320);
    this.emitHud();
  }

  public skipIntro(): void {
    if (this.phase !== 'heroIntro') return;
    soundEngine.unlock();
    this.clearIntroProps();
    this.introPlayedForMatch = true;
    this.villainIntrosPlayed.add('loki');
    this.initStage(1, true);
  }

  public skipVillainIntro(): void {
    if (this.phase !== 'villainIntro') return;
    soundEngine.unlock();
    const round = this.villainIntroRound;
    const resetHp = this.villainIntroPendingResetHp;
    this.clearIntroProps();
    this.initStage(round, resetHp);
  }

  private startVillainIntro(round: 1 | 2 | 3 | 4, resetPlayerHp: boolean): void {
    const bossId = BOSS_ORDER[round - 1];
    const boss = BOSSES[bossId];
    const stage = STAGE_CONFIGS[bossId];

    this.villainIntrosPlayed.add(bossId);
    this.phase = 'villainIntro';
    this.activeRound = round;
    this.bossId = bossId;
    this.villainIntroRound = round;
    this.villainIntroPendingResetHp = resetPlayerHp;
    this.villainIntroElapsed = 0;
    this.villainIntroMilestones.clear();
    this.villainIntroFadeDarkness = bossId === 'doom' ? 1 : 0;
    this.villainIntroShowTitle = false;
    this.villainIntroShowVision = false;
    this.firingHeld = false;
    this.aimReticle.visible = false;

    this.clearProjectiles();
    this.clearMinions();
    this.clearLokiClones();
    this.clearIntroProps();
    this.vfx.clearAll();
    this.floatingNumbers = [];

    if (bossId === 'loki') {
      this.villainIntroDuration = 6.2;
      this.villainIntroTitle = 'LOKI';
      this.villainIntroSubtitle = 'GOD OF MISCHIEF · CHITAURI VANGUARD';
    } else if (bossId === 'ultron') {
      this.villainIntroDuration = 6.2;
      this.villainIntroTitle = 'ULTRON';
      this.villainIntroSubtitle = 'APEX PROTOCOL · DRONE LEGION';
    } else if (bossId === 'thanos') {
      this.villainIntroDuration = 6.6;
      this.villainIntroTitle = 'THANOS';
      this.villainIntroSubtitle = 'WIELDER OF THE INFINITY GAUNTLET';
    } else {
      this.villainIntroDuration = 11.0;
      this.villainIntroTitle = 'DOCTOR DOOM';
      this.villainIntroSubtitle = 'THE END OF ALL REALITIES';
    }

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(stage.fogColor);
      this.scene.fog.density = stage.fogDensity;
    }

    // Build Hero + Villain (Vision spawns dynamically during Doom's reveal at 8.4s)
    if (this.heroRig) {
      this.scene.remove(this.heroRig.root);
      this.heroRig.dispose();
      this.heroRig = null;
    }
    if (this.bossRig) {
      this.scene.remove(this.bossRig.root);
      this.bossRig.dispose();
      this.bossRig = null;
    }
    if (this.visionRig) {
      this.scene.remove(this.visionRig.root);
      this.visionRig.dispose();
      this.visionRig = null;
    }

    this.heroRig = this.assetLoader.instantiateCharacter(this.heroId);
    this.scene.add(this.heroRig.root);
    this.bossRig = this.assetLoader.instantiateCharacter(bossId);
    this.scene.add(this.bossRig.root);

    this.playerPos.set(0, 0, 9.2);
    this.playerFacing = Math.PI;
    this.bossFacing = 0;

    if (bossId === 'loki') {
      this.bossPos.set(0, 0, -9.2);
      this.villainIntroPortal = this.createIntroPortal('#10b981', '#eab308', 0.95);
      this.villainIntroPortal.position.set(0, 2.8, -10.0);
      this.villainIntroPortal.scale.setScalar(0.05);
      this.scene.add(this.villainIntroPortal);
      this.introKeyLight = new THREE.PointLight('#22c55e', 4.6, 26, 1.3);
      this.introKeyLight.position.set(2.8, 4.2, -4.0);
      this.introRimLight = new THREE.PointLight('#eab308', 3.4, 22, 1.3);
      this.introRimLight.position.set(-3.4, 3.6, -9.5);
      this.camera.position.set(2.8, 3.2, -0.5);
    } else if (bossId === 'ultron') {
      this.bossPos.set(0, 0, -6.8);
      this.introKeyLight = new THREE.PointLight('#ef4444', 4.5, 24, 1.3);
      this.introKeyLight.position.set(2.2, 4.0, -2.5);
      this.introRimLight = new THREE.PointLight('#38bdf8', 3.0, 22, 1.3);
      this.introRimLight.position.set(-3.2, 3.4, -9.0);
      this.camera.position.set(-2.9, 2.6, -1.8);
    } else if (bossId === 'thanos') {
      this.bossPos.set(0, 0, -8.8);
      this.introKeyLight = new THREE.PointLight('#a855f7', 5.0, 28, 1.2);
      this.introKeyLight.position.set(3.2, 5.2, -3.2);
      this.introRimLight = new THREE.PointLight('#f59e0b', 4.0, 24, 1.2);
      this.introRimLight.position.set(-3.5, 3.8, -10.2);
      this.camera.position.set(3.6, 2.5, -1.8);
    } else {
      // Doctor Doom: starts hidden inside the giant multiverse portal behind him
      this.bossPos.set(0, 0, -10.8);
      this.villainIntroPortal = this.createIntroPortal('#10b981', '#8b5cf6', 1.45);
      this.villainIntroPortal.position.set(0, 3.4, -10.6);
      this.villainIntroPortal.scale.setScalar(0.02);
      this.scene.add(this.villainIntroPortal);
      this.introKeyLight = new THREE.PointLight('#22c55e', 5.2, 30, 1.15);
      this.introKeyLight.position.set(2.4, 4.8, -3.6);
      this.introRimLight = new THREE.PointLight('#a855f7', 4.4, 28, 1.15);
      this.introRimLight.position.set(-3.4, 4.2, -11.4);
      this.camera.position.set(0.9, 1.2, -2.4);
    }

    if (this.introKeyLight) this.scene.add(this.introKeyLight);
    if (this.introRimLight) this.scene.add(this.introRimLight);

    // Ensure boss shield starts hidden until Doom activates it
    if (this.bossRig.shieldBubble) {
      this.bossRig.shieldBubble.visible = false;
    }

    soundEngine.playTheme(bossId, bossId === 'doom' ? 600 : 420);
    this.syncRigTransforms();
    this.showBanner(`Round ${round}: ${boss.name}`, 2.0);
    this.emitHud();
  }

  private updateVillainIntro(dt: number): void {
    this.villainIntroElapsed += dt;
    const t = this.villainIntroElapsed;
    const bossId = this.bossId;
    const rig = this.bossRig;

    const once = (key: string, fn: () => void) => {
      if (!this.villainIntroMilestones.has(key)) {
        this.villainIntroMilestones.add(key);
        fn();
      }
    };

    // Animate multiverse portal if present
    if (this.villainIntroPortal) {
      this.villainIntroPortal.rotation.z += dt * 1.4;
      const inner = this.villainIntroPortal.children[1];
      if (inner) inner.rotation.z -= dt * 2.2;
      const swirl = this.villainIntroPortal.children[3];
      if (swirl) swirl.rotation.z += dt * 3.1;
    }

    if (bossId === 'loki') {
      // 0..1.4s: Emerald portal tears open
      if (this.villainIntroPortal) {
        const openP = t < 5.2 ? Math.min(1, t / 1.15) : Math.max(0, 1 - (t - 5.2) / 0.9);
        const eased = 1 - Math.pow(1 - openP, 3);
        this.villainIntroPortal.scale.setScalar(Math.max(0.02, eased));
      }
      once('loki_portal', () => {
        soundEngine.playMultiversePortalOpen();
        this.vfx.spawnShockwave(0, -9.2, 5.8, '#10b981', 0.65);
      });
      // Emerge forward
      const walkP = THREE.MathUtils.clamp((t - 0.8) / 1.8, 0, 1);
      this.bossPos.set(0, 0, THREE.MathUtils.lerp(-9.2, -6.5, walkP * walkP * (3 - 2 * walkP)));
      this.bossFacing = 0;

      // Staff / scepter glow reveal
      if (t >= 2.2) {
        once('loki_scepter', () => {
          soundEngine.playIntroPowerUp();
          this.villainIntroShowTitle = true;
          this.vfx.spawnShockwave(0, -6.5, 6.2, '#eab308', 0.5);
          this.vfx.spawnBurst(new THREE.Vector3(0.75, 2.2, -6.0), '#22c55e', 24, 6.8, 1.1);
        });
      }
      // Chitauri army reveal
      if (t >= 3.6) {
        once('loki_army', () => {
          const wave = STAGE_CONFIGS.loki.wave;
          if (wave) {
            this.waveSpawnedTotal = 0;
            for (let i = 0; i < wave.initialCount; i++) {
              this.spawnMinion(wave.minionType, i);
              const m = this.minions[this.minions.length - 1];
              if (m) {
                this.vfx.spawnShockwave(m.pos.x, m.pos.z, 3.2, '#10b981', 0.45);
                this.vfx.spawnBurst(m.pos.clone().setY(1.2), '#34d399', 14, 5.2, 0.9);
              }
            }
          }
          soundEngine.playIntroRoundBanner();
        });
      }

      // Camera: dramatic reveal into flanking wide shot showing Loki + Chitauri
      if (t < 3.4) {
        const p = Math.min(1, t / 3.4);
        const angle = THREE.MathUtils.lerp(0.48, -0.35, p);
        _vec3A.set(Math.sin(angle) * 6.8, THREE.MathUtils.lerp(2.2, 3.1, p), this.bossPos.z + Math.cos(angle) * 6.8);
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-4.0 * dt));
        this.camera.lookAt(0, 2.0, this.bossPos.z);
      } else {
        const p = Math.min(1, (t - 3.4) / 2.8);
        _vec3A.set(THREE.MathUtils.lerp(-3.5, 2.2, p), THREE.MathUtils.lerp(4.4, 5.2, p), THREE.MathUtils.lerp(3.2, 6.2, p));
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.4 * dt));
        this.camera.lookAt(0, 1.8, -5.6);
      }
    } else if (bossId === 'ultron') {
      // Dormant silhouette -> mechanical activation -> glowing eyes -> drone legion reveal
      this.bossPos.set(0, t >= 1.7 ? Math.sin(t * 2.5) * 0.14 + 0.18 : 0, -6.8);
      this.bossFacing = 0;

      if (t >= 1.35) {
        once('ultron_boot', () => {
          soundEngine.playMechanicalActivation();
          this.camShake = 0.28;
          this.vfx.spawnShockwave(0, -6.8, 5.6, '#ef4444', 0.55);
          this.vfx.spawnBurst(new THREE.Vector3(0, 2.4, -6.5), '#fb7185', 22, 7.5, 1.0);
        });
      }
      if (t >= 2.35) {
        once('ultron_eyes', () => {
          this.villainIntroShowTitle = true;
          soundEngine.playIntroPowerUp();
          this.vfx.spawnBurst(new THREE.Vector3(0, 2.95, -6.3), '#ef4444', 20, 6.5, 0.9);
          this.vfx.spawnShockwave(0, -6.8, 7.2, '#f97316', 0.5);
        });
        if (this.introKeyLight) {
          this.introKeyLight.intensity = 4.6 + Math.sin(t * 14) * 1.1;
        }
      }
      if (t >= 3.65) {
        once('ultron_drones', () => {
          const wave = STAGE_CONFIGS.ultron.wave;
          if (wave) {
            this.waveSpawnedTotal = 0;
            for (let i = 0; i < wave.initialCount; i++) {
              this.spawnMinion(wave.minionType, i);
              const m = this.minions[this.minions.length - 1];
              if (m) {
                this.vfx.spawnShockwave(m.pos.x, m.pos.z, 3.0, '#ef4444', 0.45);
                this.vfx.spawnBurst(m.pos.clone().setY(1.8), '#f97316', 14, 5.6, 0.85);
              }
            }
          }
          soundEngine.playIntroRoundBanner();
        });
      }

      if (t < 3.4) {
        const p = Math.min(1, t / 3.4);
        const angle = THREE.MathUtils.lerp(-0.52, 0.45, p);
        _vec3A.set(Math.sin(angle) * 6.0, THREE.MathUtils.lerp(1.6, 2.9, p), -6.8 + Math.cos(angle) * 6.0);
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-4.2 * dt));
        this.camera.lookAt(0, THREE.MathUtils.lerp(1.5, 2.6, p), -6.8);
      } else {
        const p = Math.min(1, (t - 3.4) / 2.8);
        _vec3A.set(THREE.MathUtils.lerp(3.6, -2.0, p), 4.8, THREE.MathUtils.lerp(2.6, 5.8, p));
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.4 * dt));
        this.camera.lookAt(0, 1.9, -5.6);
      }
    } else if (bossId === 'thanos') {
      // Slow cosmic walk + Infinity Gauntlet multi-stone reveal
      const walkP = THREE.MathUtils.clamp(t / 2.9, 0, 1);
      this.bossPos.set(0, 0, THREE.MathUtils.lerp(-9.8, -6.5, walkP * walkP * (3 - 2 * walkP)));
      this.bossFacing = 0;

      if (t >= 0.9) once('thanos_step1', () => { soundEngine.playHeavyMetallicFootstep(); this.camShake = 0.25; });
      if (t >= 1.9) once('thanos_step2', () => { soundEngine.playHeavyMetallicFootstep(); this.camShake = 0.28; });

      if (t >= 2.85) {
        once('thanos_gauntlet', () => {
          this.villainIntroShowTitle = true;
          soundEngine.playCosmicGauntletCharge();
          this.camShake = 0.42;
          const colors = ['#a855f7', '#3b82f6', '#ef4444', '#f59e0b', '#22c55e', '#facc15'];
          colors.forEach((c, idx) => {
            this.vfx.spawnBurst(
              new THREE.Vector3(-0.95, 2.35 + idx * 0.08, this.bossPos.z + 0.55),
              c,
              10,
              6.5,
              1.0
            );
          });
          this.vfx.spawnShockwave(0, this.bossPos.z, 9.5, '#a855f7', 0.65);
          this.vfx.spawnShockwave(0, this.bossPos.z, 6.8, '#f59e0b', 0.52);
        });
      }
      if (t >= 4.4 && Math.random() < 0.28) {
        const stoneColors = ['#a855f7', '#38bdf8', '#f59e0b', '#ef4444', '#22c55e'];
        const c = stoneColors[Math.floor(Math.random() * stoneColors.length)];
        this.vfx.spawnTrailNode(new THREE.Vector3(-0.95, 2.6, this.bossPos.z + 0.55), c, 1.0);
      }

      if (t < 3.6) {
        const p = Math.min(1, t / 3.6);
        const angle = THREE.MathUtils.lerp(0.62, -0.45, p);
        _vec3A.set(Math.sin(angle) * 6.4, THREE.MathUtils.lerp(1.55, 2.95, p), this.bossPos.z + Math.cos(angle) * 6.4);
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.6 * dt));
        this.camera.lookAt(0, THREE.MathUtils.lerp(1.3, 2.4, p), this.bossPos.z);
      } else {
        const p = Math.min(1, (t - 3.6) / 3.0);
        _vec3A.set(THREE.MathUtils.lerp(-4.2, 2.4, p), THREE.MathUtils.lerp(3.2, 4.6, p), THREE.MathUtils.lerp(-0.5, 4.8, p));
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.2 * dt));
        this.camera.lookAt(0, 2.2, this.bossPos.z);
      }
    } else {
      // === DOCTOR DOOM FINAL BOSS INTRODUCTION (11.0s) ===
      // 0.0–1.1s: Fade gameplay into darkness as dark orchestral theme begins
      this.villainIntroFadeDarkness = t < 1.1 ? Math.max(0, 1 - t / 1.1) : 0;

      // 1.1–2.8s: Giant multiverse portal opens
      if (this.villainIntroPortal) {
        const openP = t < 1.1 ? 0 : t < 8.1 ? Math.min(1, (t - 1.1) / 1.65) : Math.max(0, 1 - (t - 8.1) / 1.1);
        const eased = 1 - Math.pow(1 - openP, 3);
        this.villainIntroPortal.scale.setScalar(Math.max(0.02, eased));
      }
      if (t >= 1.1) {
        once('doom_portal', () => {
          soundEngine.playMultiversePortalOpen();
          this.camShake = 0.35;
          this.vfx.spawnShockwave(0, -10.4, 10.5, '#10b981', 0.78);
          this.vfx.spawnShockwave(0, -10.4, 7.2, '#a855f7', 0.62);
        });
      }

      // 2.8–4.8s: Doom emerges from portal with heavy metallic footsteps
      const emergeP = THREE.MathUtils.clamp((t - 2.6) / 2.4, 0, 1);
      const emergeEased = emergeP * emergeP * (3 - 2 * emergeP);
      this.bossPos.set(0, 0, THREE.MathUtils.lerp(-10.8, -6.5, emergeEased));
      this.bossFacing = 0;

      if (t >= 3.1) once('doom_step1', () => { soundEngine.playHeavyMetallicFootstep(); this.camShake = 0.32; });
      if (t >= 3.9) once('doom_step2', () => { soundEngine.playHeavyMetallicFootstep(); this.camShake = 0.36; });
      if (t >= 4.6) once('doom_step3', () => { soundEngine.playHeavyMetallicFootstep(); this.camShake = 0.42; });

      // 6.0–7.2s: Green energy shield activates
      if (t >= 6.0) {
        once('doom_shield', () => {
          soundEngine.playDoomShieldActivate();
          this.camShake = 0.38;
          this.vfx.spawnShockwave(0, this.bossPos.z, 8.8, '#22c55e', 0.62);
          this.vfx.spawnShockwave(0, this.bossPos.z, 6.2, '#4ade80', 0.5);
          this.vfx.spawnBurst(new THREE.Vector3(0, 2.2, this.bossPos.z), '#22c55e', 28, 8.2, 1.2);
        });
      }

      // 7.2–8.4s: Synchronize music climax with "DOCTOR DOOM — THE END OF ALL REALITIES"
      if (t >= 7.2) {
        once('doom_climax', () => {
          this.villainIntroShowTitle = true;
          soundEngine.playDoomClimaxChord();
          this.camShake = 0.55;
          this.vfx.spawnShockwave(0, this.bossPos.z, 12.0, '#10b981', 0.72);
          this.vfx.spawnShockwave(0, this.bossPos.z, 9.2, '#a855f7', 0.65);
          this.vfx.spawnBurst(new THREE.Vector3(0, 2.6, this.bossPos.z), '#4ade80', 36, 10.5, 1.35);
        });
      }

      // 8.4–10.8s: Introduce Vision with Vision's original theme
      if (t >= 8.4) {
        once('doom_vision_entry', () => {
          this.villainIntroShowTitle = false;
          this.villainIntroShowVision = true;
          if (!this.visionRig) {
            this.visionRig = this.assetLoader.instantiateCharacter('vision');
            this.scene.add(this.visionRig.root);
          }
          this.visionPos.set(-6.5, 6.5, 4.8);
          this.visionFacing = Math.PI * 0.75;
          soundEngine.playTheme('vision', 420);
          soundEngine.playVisionEntry();
          this.vfx.spawnShockwave(-6.5, 4.8, 5.2, '#22d3ee', 0.55);
          this.vfx.spawnBurst(new THREE.Vector3(-6.5, 2.4, 4.8), '#facc15', 22, 6.5, 1.0);
        });
        const vp = THREE.MathUtils.clamp((t - 8.4) / 1.3, 0, 1);
        const ve = 1 - Math.pow(1 - vp, 3);
        this.visionPos.set(-6.5, THREE.MathUtils.lerp(6.5, 0.35, ve), 4.8);
        if (this.visionRig) {
          this.visionRig.root.position.copy(this.visionPos);
          this.visionRig.root.rotation.y = Math.PI * 0.78;
          updateRigAnimation(this.visionRig, this.elapsed, dt, 0, { isFlying: true });
        }
      }

      // Camera choreography for Doctor Doom
      if (t < 3.0) {
        // Frame the giant portal opening above the arena floor
        _vec3A.set(THREE.MathUtils.lerp(0.8, -0.6, t / 3.0), THREE.MathUtils.lerp(1.4, 1.9, t / 3.0), -1.8);
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.0 * dt));
        this.camera.lookAt(0, 2.8, -10.4);
      } else if (t < 6.0) {
        // Slow vertical camera climb from metallic boots (y=0.55) up to Doom's mask (y=4.6)
        const p = (t - 3.0) / 3.0;
        const eased = p * p * (3 - 2 * p);
        const lookY = THREE.MathUtils.lerp(0.55, 4.0, eased);
        const camY = THREE.MathUtils.lerp(0.95, 4.35, eased);
        const camX = THREE.MathUtils.lerp(-1.4, 1.35, eased);
        const camZ = this.bossPos.z + THREE.MathUtils.lerp(4.6, 4.9, eased);
        _vec3A.set(camX, camY, camZ);
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.6 * dt));
        this.camera.lookAt(0, lookY, this.bossPos.z);
      } else if (t < 8.4) {
        // Dramatic wide heroic pull-back for green shield & title climax
        const p = (t - 6.0) / 2.4;
        _vec3A.set(THREE.MathUtils.lerp(1.35, 0.2, p), THREE.MathUtils.lerp(4.35, 3.6, p), THREE.MathUtils.lerp(-1.4, 2.6, p));
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.2 * dt));
        this.camera.lookAt(0, 2.45, this.bossPos.z);
      } else {
        // Frame Vision arriving alongside the player facing Doom
        const p = Math.min(1, (t - 8.4) / 2.4);
        _vec3A.set(THREE.MathUtils.lerp(-2.5, -1.8, p), THREE.MathUtils.lerp(4.8, 5.6, p), THREE.MathUtils.lerp(12.2, 15.8, p));
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.0 * dt));
        this.camera.lookAt(-1.5, 2.1, -1.8);
      }
    }

    if (this.camShake > 0) {
      this.camShake = Math.max(0, this.camShake - dt * 2.1);
      this.camera.position.x += (Math.random() - 0.5) * this.camShake;
      this.camera.position.y += (Math.random() - 0.5) * this.camShake * 0.7;
    }

    this.syncRigTransforms();
    if (rig) {
      this.applyVillainIntroPose(bossId, rig, t, dt);
    }
    if (this.heroRig) {
      updateRigAnimation(this.heroRig, this.elapsed, dt, 0);
    }
    for (let i = 0; i < this.minions.length; i++) {
      const m = this.minions[i];
      updateMinionAnimation(m.rig, m.type, this.elapsed, dt, 0.2, m.seed);
    }

    this.vfx.update(dt, () => {}, () => {});

    if (t >= this.villainIntroDuration) {
      const round = this.villainIntroRound;
      const resetHp = this.villainIntroPendingResetHp;
      this.clearIntroProps();
      this.initStage(round, resetHp);
      return;
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.05) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private applyVillainIntroPose(
    bossId: BossId,
    rig: RiggedCharacter,
    t: number,
    dt: number
  ): void {
    if (rig.animController) {
      rig.animController.update(dt, 0);
      return;
    }
    const damp = 1 - Math.exp(-10 * dt);
    if (bossId === 'loki') {
      if (t >= 2.1) {
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -1.85, damp);
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -0.35, damp);
      } else {
        updateRigAnimation(rig, this.elapsed, dt, 0.5);
      }
      if (rig.cape) rig.cape.rotation.x = 0.24 + Math.sin(this.elapsed * 5.2) * 0.1;
      return;
    }
    if (bossId === 'ultron') {
      if (t < 1.35) {
        // Dormant powered-down slump
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, 0.35, damp);
        rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, 0.42, damp);
      } else {
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, -0.06, damp);
        rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, 0, damp);
        rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, 0.38, damp);
        rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, -0.38, damp);
      }
      return;
    }
    if (bossId === 'thanos') {
      if (t < 2.8) {
        updateRigAnimation(rig, this.elapsed, dt, 0.4);
      } else {
        // Raise Infinity Gauntlet left arm forward
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -1.65, damp);
        rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.2, damp);
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -0.25, damp);
      }
      return;
    }
    // Doctor Doom heavy stride -> commanding arms spread for shield activation
    if (t >= 2.6 && t < 5.0) {
      const stride = Math.sin((t - 2.6) * 4.4);
      rig.leftLeg.rotation.x = stride * 0.32;
      rig.rightLeg.rotation.x = -stride * 0.32;
      rig.leftArm.rotation.x = -stride * 0.18;
      rig.rightArm.rotation.x = stride * 0.18;
    } else if (t >= 5.9 && t < 8.6) {
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0, damp);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0, damp);
      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -1.1, damp);
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, 0.55, damp);
      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -1.1, damp);
      rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, -0.55, damp);
    } else {
      updateRigAnimation(rig, this.elapsed, dt, 0);
    }
    if (rig.cape) rig.cape.rotation.x = 0.28 + Math.sin(this.elapsed * 4.8) * 0.12;
  }

  private updateHeroIntro(dt: number): void {
    this.introElapsed += dt;
    const t = this.introElapsed;
    const heroId = this.heroId;
    const rig = this.heroRig;

    const once = (key: string, fn: () => void) => {
      if (!this.introMilestones.has(key)) {
        this.introMilestones.add(key);
        fn();
      }
    };

    // Update active stage & ability highlight index for HeroIntroOverlay
    if (t < 2.2) {
      this.introStage = 'entrance';
      this.introActiveAbility = -1;
    } else if (t < 6.2) {
      this.introStage = 'showcase';
      if (t < 3.65) this.introActiveAbility = 0;
      else if (t < 5.05) this.introActiveAbility = 1;
      else this.introActiveAbility = 2;
    } else if (t < 7.0) {
      this.introStage = 'pose';
      this.introActiveAbility = -1;
    } else {
      this.introStage = 'establishing';
      this.introActiveAbility = -1;
    }

    // --- INDIVIDUAL ENTRANCE & ABILITY SHOWCASE VFX + SFX ---
    if (heroId === 'ironman') {
      if (t < 1.5) {
        once('im_thruster', () => {
          soundEngine.playIntroThruster();
          rig?.playAnim?.('fall', true);
        });
        const p = Math.min(1, t / 1.5);
        const eased = p * p * (3 - 2 * p);
        this.playerPos.set(0, THREE.MathUtils.lerp(14.0, 0, eased), 2.0);
        this.playerFacing = 0;
        if (Math.random() < 0.65) {
          this.vfx.spawnTrailNode(
            new THREE.Vector3(this.playerPos.x + (Math.random() - 0.5) * 0.45, this.playerPos.y + 0.3, this.playerPos.z - 0.15),
            '#38bdf8',
            0.85
          );
        }
        // Dim reactor before ignition
        if (rig?.core && rig.core.material instanceof THREE.MeshStandardMaterial) {
          rig.core.material.emissiveIntensity = 0.6;
        }
      } else {
        this.playerPos.x = 0;
        this.playerPos.z = 2.0;
        this.playerPos.y = t >= 5.1 && t < 5.95 ? Math.sin(((t - 5.1) / 0.85) * Math.PI) * 1.45 : 0;

        once('im_land', () => {
          soundEngine.playIntroLanding('ironman');
          this.camShake = 0.45;
          this.vfx.spawnShockwave(0, 2.0, 6.4, '#38bdf8', 0.52);
          this.vfx.spawnShockwave(0, 2.0, 4.2, '#f97316', 0.42);
          this.vfx.spawnBurst(new THREE.Vector3(0, 0.25, 2.0), '#fbbf24', 22, 8.5, 1.0);
          rig?.playAnim?.('land', true);
        });

        if (t >= 1.8) {
          once('im_powerup', () => {
            soundEngine.playIntroPowerUp();
            this.vfx.spawnBurst(new THREE.Vector3(0, 1.48, 2.35), '#38bdf8', 18, 5.2, 0.85, 0.2);
          });
          if (rig?.core && rig.core.material instanceof THREE.MeshStandardMaterial) {
            rig.core.material.emissiveIntensity = 3.8 + Math.sin(t * 14) * 0.8;
          }
          if (this.introKeyLight) {
            this.introKeyLight.intensity = 6.2 + Math.sin(t * 10) * 1.0;
          }
        }
        if (t >= 2.3) {
          once('im_ab0', () => {
            // Shoulder Missiles demo
            soundEngine.playAbility('e');
            rig?.playAnim?.('special', true);
            for (let i = 0; i < 4; i++) {
              const side = i % 2 === 0 ? -0.65 : 0.65;
              const start = new THREE.Vector3(side, 1.85, 2.1);
              const end = new THREE.Vector3(side * 3.8, 3.8 + i * 0.5, -3.5 - i * 0.8);
              this.vfx.spawnBeam(start, end, '#f59e0b', 0.12, 0.34);
              this.vfx.spawnBurst(end, '#fb923c', 10, 6.5, 0.9);
            }
          });
        }
        if (t >= 3.7) {
          once('im_ab1', () => {
            // Unibeam Overdrive demo
            soundEngine.playAbility('q');
            this.camShake = 0.38;
            rig?.playAnim?.('special', true);
            const from = new THREE.Vector3(0, 1.48, 2.35);
            const to = new THREE.Vector3(0, 1.5, -10.5);
            this.vfx.spawnBeam(from, to, '#38bdf8', 0.42, 0.72);
            this.vfx.spawnShockwave(0, 2.0, 5.2, '#60a5fa', 0.5);
            this.vfx.spawnBurst(from, '#e0f2fe', 18, 7.0, 0.95, 0.4);
          });
        }
        if (t >= 5.1) {
          once('im_ab2', () => {
            // Flight Dash / Repulsor Attack demo
            soundEngine.playAttack('ironman');
            rig?.playAnim?.('attack', true);
            const lStart = new THREE.Vector3(-0.55, 1.9, 2.25);
            const rStart = new THREE.Vector3(0.55, 1.9, 2.25);
            this.vfx.spawnBeam(lStart, new THREE.Vector3(-1.4, 1.6, -5.2), '#38bdf8', 0.16, 0.36);
            this.vfx.spawnBeam(rStart, new THREE.Vector3(1.4, 1.6, -5.2), '#38bdf8', 0.16, 0.36);
            this.vfx.spawnShockwave(0, 2.0, 4.6, '#38bdf8', 0.44);
          });
        }
      }
    } else if (heroId === 'thor') {
      if (t >= 0.05) {
        once('th_sky1', () => {
          soundEngine.playIntroThunder();
          this.vfx.spawnSkyPillar(0, 2.0, '#67e8f9', 0.65);
          this.vfx.spawnSkyPillar(-3.5, -1.5, '#38bdf8', 0.48);
        });
      }
      if (t >= 0.55) {
        once('th_sky2', () => {
          this.vfx.spawnSkyPillar(3.2, 0.2, '#a5f3fc', 0.52);
          if (this.introKeyLight) this.introKeyLight.intensity = 9.0;
        });
      }
      if (t < 1.4) {
        const p = Math.min(1, t / 1.4);
        const eased = p * p;
        this.playerPos.set(0, THREE.MathUtils.lerp(12.5, 0, eased), 2.0);
        this.playerFacing = 0;
        if (Math.random() < 0.55) {
          this.vfx.spawnTrailNode(
            new THREE.Vector3((Math.random() - 0.5) * 0.8, this.playerPos.y + 1.0, 2.0),
            '#67e8f9',
            0.9
          );
        }
      } else {
        this.playerPos.set(0, 0, 2.0);
        once('th_land', () => {
          soundEngine.playIntroLanding('thor');
          soundEngine.playIntroThunder();
          this.camShake = 0.58;
          this.vfx.spawnSkyPillar(0, 2.0, '#e0f2fe', 0.45);
          this.vfx.spawnShockwave(0, 2.0, 7.6, '#67e8f9', 0.58);
          this.vfx.spawnShockwave(0, 2.0, 4.8, '#38bdf8', 0.42);
          this.vfx.spawnBurst(new THREE.Vector3(0, 0.4, 2.0), '#67e8f9', 26, 10.0, 1.15);
          rig?.playAnim?.('heavy', true);
        });
        if (t >= 1.8) {
          once('th_charge', () => {
            soundEngine.playIntroPowerUp();
            this.vfx.spawnBurst(new THREE.Vector3(0.65, 1.9, 2.2), '#a5f3fc', 16, 4.8, 0.85, 0.1);
          });
        }
        if (t >= 2.3) {
          once('th_ab0', () => {
            // Lightning Strike demo
            soundEngine.playIntroThunder();
            rig?.playAnim?.('special', true);
            this.vfx.spawnSkyPillar(0.8, -4.0, '#67e8f9', 0.62);
            this.vfx.spawnShockwave(0.8, -4.0, 5.4, '#38bdf8', 0.46);
            this.vfx.spawnBurst(new THREE.Vector3(0.8, 0.5, -4.0), '#e0f2fe', 16, 8.0, 1.0);
          });
        }
        if (t >= 3.7) {
          once('th_ab1', () => {
            // Thunder Ultimate twin pillars demo
            soundEngine.playAbility('q');
            soundEngine.playIntroThunder();
            this.camShake = 0.48;
            rig?.playAnim?.('special', true);
            this.vfx.spawnSkyPillar(-3.2, -3.2, '#a5f3fc', 0.72);
            this.vfx.spawnSkyPillar(3.2, -3.2, '#67e8f9', 0.72);
            this.vfx.spawnShockwave(0, 2.0, 8.4, '#67e8f9', 0.6);
          });
        }
        if (t >= 5.1) {
          once('th_ab2', () => {
            // Mjolnir Throw demo
            soundEngine.playAttack('thor');
            rig?.playAnim?.('attack2', true);
            const from = new THREE.Vector3(0.6, 1.5, 2.2);
            const to = new THREE.Vector3(0.0, 1.4, -7.2);
            this.vfx.spawnBeam(from, to, '#67e8f9', 0.24, 0.48);
            this.vfx.spawnShockwave(0, -7.2, 4.2, '#a5f3fc', 0.45);
          });
        }
      }
    } else {
      // Captain America: shield-ready entrance, spin, charge, surge, actual 3D throw & catch!
      if (t < 1.6) {
        const p = Math.min(1, t / 1.6);
        const eased = 1 - Math.pow(1 - p, 3);
        this.playerPos.set(0, 0, THREE.MathUtils.lerp(4.6, 2.0, eased));
        this.playerFacing = 0;
        once('ca_enter', () => {
          soundEngine.playIntroLanding('captain');
          rig?.playAnim?.('block', true);
        });
      } else {
        this.playerPos.set(0, 0, 2.0);
        if (t >= 1.9 && t < 2.25) {
          once('ca_spin', () => {
            soundEngine.playIntroShieldSpin();
            this.vfx.spawnBurst(new THREE.Vector3(-0.65, 1.15, 2.3), '#93c5fd', 10, 3.6, 0.7, 0.2);
          });
        }
        if (t >= 2.3) {
          once('ca_ab0', () => {
            // Shield Charge demo
            soundEngine.playAbility('e');
            rig?.playAnim?.('attack', true);
            this.vfx.spawnSlashArc(new THREE.Vector3(0, 0, 2.0), 0, 3.1, Math.PI * 0.9, '#60a5fa', 0.34, 0.15, 1);
            this.vfx.spawnShockwave(0, 2.0, 4.2, '#fbbf24', 0.42);
          });
        }
        if (t >= 3.7) {
          once('ca_ab1', () => {
            // Vibranium Surge demo
            soundEngine.playAbility('q');
            this.camShake = 0.36;
            rig?.playAnim?.('heavy', true);
            this.vfx.spawnShockwave(0, 2.0, 6.8, '#60a5fa', 0.54);
            this.vfx.spawnShockwave(0, 2.0, 4.4, '#f87171', 0.42);
            this.vfx.spawnBurst(new THREE.Vector3(0, 1.0, 2.0), '#e0f2fe', 18, 7.5, 0.95);
          });
        }
        if (t >= 5.1 && t < 6.18) {
          once('ca_throw', () => {
            soundEngine.playIntroShieldSpin();
            rig?.playAnim?.('attack2', true);
            if (rig?.weapon) rig.weapon.visible = false;
            const shieldFaceMat = new THREE.MeshStandardMaterial({
              map: this.textures.shieldFace,
              metalness: 0.88,
              roughness: 0.18,
            });
            const shieldRimMat = new THREE.MeshStandardMaterial({
              color: '#e2e8f0',
              metalness: 0.95,
              roughness: 0.12,
            });
            const prop = new THREE.Mesh(
              new THREE.CylinderGeometry(0.56, 0.56, 0.06, 28),
              [shieldRimMat, shieldFaceMat, shieldRimMat]
            );
            prop.position.set(-0.4, 1.45, 2.2);
            this.scene.add(prop);
            this.introShieldProp = prop;
          });
          if (this.introShieldProp) {
            const p = (t - 5.1) / 1.08; // 0 -> 1 out and back
            const outBack = Math.sin(p * Math.PI);
            const curveX = Math.sin(p * Math.PI * 2) * 1.15;
            this.introShieldProp.position.set(
              -0.4 + curveX,
              1.48 + outBack * 0.45,
              2.2 - outBack * 6.8
            );
            this.introShieldProp.rotation.y = t * 22;
            this.introShieldProp.rotation.x = Math.PI * 0.06;
            if (Math.random() < 0.75) {
              this.vfx.spawnTrailNode(this.introShieldProp.position, '#60a5fa', 0.65);
            }
            if (p >= 0.48) {
              once('ca_apex', () => {
                this.vfx.spawnBurst(this.introShieldProp!.position, '#93c5fd', 14, 6.2, 0.85, 0.4);
              });
            }
          }
        } else if (t >= 6.18) {
          once('ca_catch', () => {
            soundEngine.playIntroShieldCatch();
            if (this.introShieldProp) {
              this.scene.remove(this.introShieldProp);
              this.introShieldProp.geometry.dispose();
              const mats = Array.isArray(this.introShieldProp.material)
                ? this.introShieldProp.material
                : [this.introShieldProp.material];
              mats.forEach((m) => m.dispose());
              this.introShieldProp = null;
            }
            if (rig?.weapon) rig.weapon.visible = true;
            this.vfx.spawnBurst(new THREE.Vector3(-0.62, 1.32, 2.2), '#fde047', 16, 5.2, 0.85, 0.5);
          });
        }
      }
    }

    // --- Spawn Round 1 Enemies ONLY during the Battlefield Establishing Shot (7.0s+) ---
    if (t >= 7.0 && !this.introEnemiesSpawned) {
      this.introEnemiesSpawned = true;
      once('round1_banner_sfx', () => {
        soundEngine.playIntroRoundBanner();
      });
      // Smoothly position hero facing Round 1 enemies
      this.playerPos.set(0, 0, 9.2);
      this.playerFacing = Math.PI;
      // Spawn ONLY Loki and the 3 Chitauri soldiers — never future rounds or Vision
      this.bossId = 'loki';
      this.activeRound = 1;
      if (!this.bossRig) {
        this.bossRig = this.assetLoader.instantiateCharacter('loki');
        this.scene.add(this.bossRig.root);
      }
      this.bossPos.set(0, 0, -6.5);
      this.bossFacing = 0;
      const wave = STAGE_CONFIGS.loki.wave;
      if (wave) {
        this.waveSpawnedTotal = 0;
        for (let i = 0; i < wave.initialCount; i++) {
          this.spawnMinion(wave.minionType, i);
        }
      }
      // Fade intro spotlight gently during establishing pan
      if (this.introKeyLight) this.introKeyLight.intensity = 1.6;
      if (this.introRimLight) this.introRimLight.intensity = 1.2;
    }

    // Sync hero rig & apply procedural hero entrance animation
    this.syncRigTransforms();
    if (rig) {
      this.applyHeroIntroPose(heroId, rig, t, dt);
    }
    if (this.bossRig && this.introEnemiesSpawned) {
      updateRigAnimation(this.bossRig, this.elapsed, dt, 0);
    }
    for (let i = 0; i < this.minions.length; i++) {
      const m = this.minions[i];
      updateMinionAnimation(m.rig, m.type, this.elapsed, dt, 0.2, m.seed);
    }

    // --- CINEMATIC CAMERA CHOREOGRAPHY ---
    if (t < 2.2) {
      // Dramatic close-up rising into full-body reveal
      const p = Math.min(1, t / 2.2);
      const angle = THREE.MathUtils.lerp(-0.55, 0.38, p);
      const dist = THREE.MathUtils.lerp(4.4, 6.2, p);
      const camY = THREE.MathUtils.lerp(1.75, 2.35, p);
      _vec3A.set(Math.sin(angle) * dist, camY + this.playerPos.y * 0.35, 2.0 + Math.cos(angle) * dist);
      this.camera.position.lerp(_vec3A, 1 - Math.exp(-5.0 * dt));
      this.camera.lookAt(0, 1.35 + this.playerPos.y * 0.48, 2.0);
    } else if (t < 6.2) {
      // Smooth slow orbit sweeping around hero during the 3 ability showcases
      const p = (t - 2.2) / 4.0;
      const angle = THREE.MathUtils.lerp(0.38, Math.PI * 1.15, p);
      const dist = 6.8 + Math.sin(p * Math.PI) * 0.8;
      const camY = 2.6 + Math.sin(p * Math.PI * 1.5) * 0.4;
      _vec3A.set(Math.sin(angle) * dist, camY, 2.0 + Math.cos(angle) * dist);
      this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.6 * dt));
      this.camera.lookAt(0, 1.45, 1.8);
    } else if (t < 7.0) {
      // Heroic front three-quarter power pose hold
      _vec3A.set(-1.9, 1.9, 6.2);
      this.camera.position.lerp(_vec3A, 1 - Math.exp(-4.5 * dt));
      this.camera.lookAt(0, 1.42, 2.0);
    } else {
      // Round 1 Battlefield Establishing Shot: sweep from behind hero to reveal Loki & Chitauri!
      const p = Math.min(1, (t - 7.0) / 1.8);
      const eased = 1 - Math.pow(1 - p, 2);
      const camX = THREE.MathUtils.lerp(4.8, 1.65, eased);
      const camY = THREE.MathUtils.lerp(7.2, 5.8, eased);
      const camZ = THREE.MathUtils.lerp(15.6, 17.2, eased);
      _vec3A.set(camX, camY, camZ);
      this.camera.position.lerp(_vec3A, 1 - Math.exp(-4.2 * dt));
      this.camera.lookAt(0, 2.1, THREE.MathUtils.lerp(-5.5, -2.2, eased));
    }

    if (this.camShake > 0) {
      this.camShake = Math.max(0, this.camShake - dt * 2.4);
      this.camera.position.x += (Math.random() - 0.5) * this.camShake;
      this.camera.position.y += (Math.random() - 0.5) * this.camShake * 0.7;
    }

    this.vfx.update(dt, () => {}, () => {});

    // Finish hero intro -> launch Loki villain intro once, then start Round 1 gameplay
    if (t >= this.introDuration) {
      this.clearIntroProps();
      if (!this.villainIntrosPlayed.has('loki')) {
        this.startVillainIntro(1, true);
      } else {
        this.initStage(1, true);
      }
      return;
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.05) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private applyHeroIntroPose(
    heroId: HeroId,
    rig: RiggedCharacter,
    t: number,
    dt: number
  ): void {
    // Use real GLB mixer when available
    if (rig.animController) {
      rig.animController.update(dt, 0);
      return;
    }

    const damp = 1 - Math.exp(-12 * dt);

    if (heroId === 'ironman') {
      if (t < 1.5) {
        // Angled rocket flight descent
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, 0.42, damp);
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, 0.45, damp);
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, 0.45, damp);
        rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, 0.35, damp);
        rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, -0.35, damp);
        rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0.15, damp);
        rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, -0.25, damp);
      } else if (t < 2.2) {
        // Iconic 3-point hero landing crouch rising up into reactor reveal
        const rise = THREE.MathUtils.clamp((t - 1.78) / 0.42, 0, 1);
        rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, THREE.MathUtils.lerp(-0.42, 0, rise), damp);
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, THREE.MathUtils.lerp(0.55, 0, rise), damp);
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, THREE.MathUtils.lerp(-0.7, -0.15, rise), damp);
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, THREE.MathUtils.lerp(-1.1, -0.2, rise), damp);
        rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, THREE.MathUtils.lerp(-0.95, 0, rise), damp);
        rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, THREE.MathUtils.lerp(0.65, 0, rise), damp);
      } else if (t >= 3.7 && t < 4.7) {
        // Unibeam overdrive thrust stance
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, -0.18, damp);
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, 0.35, damp);
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, 0.35, damp);
        rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, 0.55, damp);
        rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, -0.55, damp);
      } else if (t >= 5.1 && t < 6.0) {
        // Dual palm repulsor hover pose
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, 0.12, damp);
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -1.55, damp);
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -1.55, damp);
      } else {
        updateRigAnimation(rig, this.elapsed, dt, 0);
      }
      return;
    }

    if (heroId === 'thor') {
      if (t < 1.4) {
        // Descending thunder drop raising Mjolnir overhead
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, -0.15, damp);
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -2.55, damp);
        rig.rightArm.rotation.z = THREE.MathUtils.lerp(rig.rightArm.rotation.z, -0.22, damp);
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -0.6, damp);
      } else if (t < 2.2) {
        // Powerful hammer landing pose
        const rise = THREE.MathUtils.clamp((t - 1.75) / 0.45, 0, 1);
        rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, THREE.MathUtils.lerp(-0.34, 0, rise), damp);
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, THREE.MathUtils.lerp(0.42, 0, rise), damp);
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, THREE.MathUtils.lerp(-0.4, -0.2, rise), damp);
      } else if (t >= 3.7 && t < 4.7) {
        // Twin lightning ultimate arms skyward
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -2.6, damp);
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -2.3, damp);
        rig.body.rotation.x = THREE.MathUtils.lerp(rig.body.rotation.x, -0.16, damp);
      } else {
        updateRigAnimation(rig, this.elapsed, dt, 0);
      }
      if (rig.cape) {
        rig.cape.rotation.x = 0.32 + Math.sin(this.elapsed * 7.5) * 0.14;
      }
      return;
    }

    // Captain America: shield ready stance, spin flourish, throw & catch
    if (t >= 1.85 && t < 2.35 && rig.weapon) {
      rig.weapon.rotation.z += dt * 16;
    } else if (rig.weapon && t < 5.1) {
      rig.weapon.rotation.z = THREE.MathUtils.lerp(rig.weapon.rotation.z, 0, damp);
    }

    if (t < 2.2) {
      // Heroic shield-ready guard
      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -1.18, damp);
      rig.leftArm.rotation.z = THREE.MathUtils.lerp(rig.leftArm.rotation.z, -0.26, damp);
      rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -0.55, damp);
      rig.body.rotation.y = THREE.MathUtils.lerp(rig.body.rotation.y, 0.28, damp);
    } else if (t >= 5.1 && t < 6.18) {
      // Dramatic throwing follow-through & catch reach
      const p = (t - 5.1) / 1.08;
      rig.body.rotation.y = THREE.MathUtils.lerp(rig.body.rotation.y, p < 0.5 ? -0.62 : 0.32, damp);
      rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -1.65, damp);
    } else {
      updateRigAnimation(rig, this.elapsed, dt, 0);
    }
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.firingHeld = false;
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastTimestamp = performance.now();
      this.emitHud();
    }
  }

  public openMainMenu(): void {
    soundEngine.unlock();
    this.phase = 'mainMenu';
    this.activeRound = 1;
    this.completedRound = null;
    this.transitionInProgress = false;
    this.bossId = 'loki';
    this.timer = MATCH_DURATION;
    this.firingHeld = false;
    this.clearIntroProps();
    this.clearProjectiles();
    this.clearMinions();
    this.vfx.clearAll();
    this.aimReticle.visible = false;
    this.rebuildActorsForCurrentSelection();
    soundEngine.playTheme('ensemble', 650);
    soundEngine.playUiConfirm();
    this.emitHud();
  }

  public playUiHover(): void {
    soundEngine.playUiHover();
  }

  public playUiConfirm(): void {
    soundEngine.unlock();
    soundEngine.playUiConfirm();
  }

  public openHeroSelect(): void {
    soundEngine.unlock();
    this.phase = 'menu';
    this.activeRound = 1;
    this.completedRound = null;
    this.transitionInProgress = false;
    this.bossId = 'loki';
    this.timer = MATCH_DURATION;
    this.firingHeld = false;
    this.clearIntroProps();
    this.introPlayedForMatch = false;
    this.villainIntrosPlayed.clear();
    this.clearProjectiles();
    this.clearMinions();
    this.vfx.clearAll();
    this.aimReticle.visible = false;
    this.rebuildActorsForCurrentSelection();
    // Smoothly keep the ensemble theme playing across Main Menu -> Hero Selection
    soundEngine.playTheme('ensemble', 500);
    soundEngine.playUiConfirm();
    this.emitHud();
  }

  public returnToTitle(): void {
    this.returnToMenu();
    this.phase = 'title';
    this.openingElapsed = 0;
    this.openingStage = 'montage';
    this.openingPanelIndex = 0;
    this.openingMilestones.clear();
    this.disposeOpeningPortal();
    this.rebuildActorsForCurrentSelection();
    soundEngine.playTheme('ensemble', 900);
    this.emitHud();
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.activeRound = 1;
    this.completedRound = null;
    this.transitionInProgress = false;
    this.transitionTargetBoss = null;
    this.transitionTimer = 0;
    this.bossId = 'loki';
    this.bossDefeatedInStage = false;
    this.waitingForMinionsClear = false;
    this.roundMinionsDefeated = 0;
    this.damageMultiplier = 1.0;
    this.rewardsClaimedRounds.clear();
    this.earnedBoosters = [];
    this.roundRewardSnapshot = null;
    this.rewardDamageSfxPlayed = false;
    this.playerHp = HEROES[this.heroId].maxHp;
    this.playerMaxHp = HEROES[this.heroId].maxHp;
    this.timer = MATCH_DURATION;
    this.firingHeld = false;
    this.pendingMeleeHit = null;
    this.queuedMeleeAttack = false;
    this.heavyWindupTimer = 0;
    this.isBlocking = false;
    this.blockHeldByKey = false;
    this.blockHeldByMouse = false;
    this.blockHeldByUi = false;
    soundEngine.playTheme('ensemble', 480);
    this.clearIntroProps();
    this.introPlayedForMatch = false;
    this.villainIntrosPlayed.clear();
    this.clearProjectiles();
    this.clearMinions();
    this.clearLokiClones();
    this.vfx.clearAll();
    this.floatingNumbers = [];
    this.aimReticle.visible = false;
    this.playerPos.set(-2.4, 0, 5.2);
    this.playerVelY = 0;
    this.isGrounded = true;
    this.landAnimTimer = 0;
    this.airAttackActive = false;
    this.airAttackDiveHero = null;
    this.bossRageActive = false;
    this.bossDefenseShieldTimer = 0;
    this.ultronDashHeight = 0;
    this.bossPos.set(0.8, 0, -3.5);
    this.visionPos.set(-6.0, 0, 2.5);
    this.rebuildActorsForCurrentSelection();
    this.emitHud();
  }

  public triggerAbilityFromUI(slot: AbilitySlot): void {
    soundEngine.unlock();
    if (this.phase !== 'playing') return;
    if (slot === 'basic') this.performBasicAttack();
    else if (slot === 'heavy') this.performHeavyAttack();
    else if (slot === 'jump') this.performJump();
    else if (slot === 'block') this.setUiBlock(true);
    else if (slot === 'dodge') this.performDodge();
    else if (slot === 'riftlink') this.executeRiftLinkFinisher();
    else this.performSpecialAbility(slot);
  }

  public setUiBlock(held: boolean): void {
    soundEngine.unlock();
    this.blockHeldByUi = held;
    this.syncBlockState();
  }

  private syncBlockState(): void {
    const want = this.phase === 'playing' && (this.blockHeldByKey || this.blockHeldByMouse || this.blockHeldByUi);
    if (want && !this.isBlocking && this.dodgeTimer <= 0 && this.heavyWindupTimer <= 0) {
      this.isBlocking = true;
      this.parryWindowTimer = 0.28;
      this.pendingMeleeHit = null;
      this.queuedMeleeAttack = false;
      this.heroRig?.playAnim?.('block', true);
    } else if (!want && this.isBlocking) {
      this.isBlocking = false;
      this.parryWindowTimer = 0;
    }
  }

  public toggleMute(): void {
    soundEngine.unlock();
    const muted = soundEngine.toggleMute();
    if (!muted) {
      soundEngine.playUiChime();
    }
    this.emitHud();
  }

  public setMusicVolume(v: number): void {
    soundEngine.unlock();
    soundEngine.setMusicVolume(v);
    this.emitHud();
  }

  public setSfxVolume(v: number): void {
    soundEngine.unlock();
    soundEngine.setSfxVolume(v);
    this.emitHud();
  }

  public getProgress(): SavedProgress {
    return this.saved;
  }

  // --- Model Lifecycle ---

  private rebuildActorsForCurrentSelection(): void {
    if (this.heroRig) {
      this.scene.remove(this.heroRig.root);
      this.heroRig.dispose();
      this.heroRig = null;
    }
    if (this.bossRig) {
      this.scene.remove(this.bossRig.root);
      this.bossRig.dispose();
      this.bossRig = null;
    }
    if (this.visionRig) {
      this.scene.remove(this.visionRig.root);
      this.visionRig.dispose();
      this.visionRig = null;
    }

    // Title and Main Menu screens show the pure cinematic multiverse artwork (no placeholder shapes or enemies)
    if (this.phase === 'title' || this.phase === 'mainMenu') {
      return;
    }

    // Hero Selection ('menu') shows ONLY the selected hero — no Loki, no Chitauri, no Vision, no AI
    this.heroRig = this.assetLoader.instantiateCharacter(this.heroId);
    this.scene.add(this.heroRig.root);

    if (this.phase === 'menu' || this.phase === 'heroIntro') {
      this.playerPos.set(0, 0, this.phase === 'heroIntro' ? 2.0 : 2.2);
      this.playerFacing = this.phase === 'heroIntro' ? 0 : 0.25;
      this.syncRigTransforms();
      return;
    }

    this.bossRig = this.assetLoader.instantiateCharacter(this.bossId);
    this.scene.add(this.bossRig.root);

    // Vision ONLY spawns during active Round 4 (Doctor Doom) — never in title, menu, or Rounds 1-3
    if (this.activeRound === 4) {
      this.visionRig = this.assetLoader.instantiateCharacter('vision');
      this.scene.add(this.visionRig.root);
    }

    this.syncRigTransforms();
  }

  private syncRigTransforms(): void {
    if (this.heroRig) {
      this.heroRig.root.position.copy(this.playerPos);
      this.heroRig.root.rotation.y = this.playerFacing;
    }
    if (this.bossRig) {
      this.bossRig.root.position.copy(this.bossPos);
      this.bossRig.root.rotation.y = this.bossFacing;
      if (this.bossRig.shieldBubble) {
        const showShield =
          this.bossShield > 0 ||
          this.bossDefenseShieldTimer > 0 ||
          (this.phase === 'villainIntro' && this.bossId === 'doom' && this.villainIntroElapsed >= 6.0) ||
          (this.phase === 'menu' && this.bossId === 'doom');
        this.bossRig.shieldBubble.visible = showShield;
        if (showShield) {
          this.bossRig.shieldBubble.rotation.y = this.elapsed * 0.9;
          const pulse = 1 + Math.sin(this.elapsed * 5.2) * 0.032;
          this.bossRig.shieldBubble.scale.setScalar(pulse);
        }
      }
    }
    if (this.visionRig) {
      this.visionRig.root.position.copy(this.visionPos);
      this.visionRig.root.rotation.y = this.visionFacing;
    }
  }

  // --- Main Simulation Update ---

  private update(dt: number): void {
    const bossDef = BOSSES[this.bossId];
    const stageCfg = STAGE_CONFIGS[this.bossId];

    // Keep cosmic arena animated with current stage theme, sky gradient & portals
    this.elapsed += dt;
    this.arena.update(
      this.elapsed,
      dt,
      bossDef.portalColor,
      stageCfg.theme,
      stageCfg.skyHorizon,
      stageCfg.skyZenith
    );

    if (this.phase === 'title') {
      this.updateOpeningSequence(dt);
      return;
    }

    if (this.phase === 'mainMenu') {
      const portal = this.ensureOpeningPortal();
      portal.scale.lerp(_vec3B.set(1.18, 1.18, 1.18), Math.min(1, dt * 2.5));
      portal.children[0].rotation.z += dt * 0.42;
      portal.children[1].rotation.z -= dt * 0.58;
      portal.children[2].rotation.z += dt * 0.72;
      portal.children[3].rotation.z -= dt * 0.9;
      portal.children[5].rotation.z += dt * 0.25;
      const sway = Math.sin(this.elapsed * 0.16) * 1.1;
      this.camera.position.lerp(_vec3A.set(sway, 3.2, 11.4), Math.min(1, dt * 1.6));
      this.camera.lookAt(0, 2.9, -3.5);
      this.vfx.update(dt, () => {}, () => {});
      return;
    }

    if (this.phase === 'menu') {
      // Hero Selection orbit — selected hero framed unobstructed center-stage, zero enemies, timer frozen
      const orbitAngle = Math.sin(this.elapsed * 0.28) * 0.36;
      const camX = Math.sin(orbitAngle) * 5.6;
      const camZ = 6.9 + Math.cos(orbitAngle) * 1.1;
      this.camera.position.lerp(_vec3A.set(camX, 2.35, camZ), Math.min(1, dt * 3.2));
      this.camera.lookAt(0, 1.5, 2.15);

      this.playerFacing = Math.sin(this.elapsed * 0.42) * 0.28;
      this.syncRigTransforms();
      if (this.heroRig) updateRigAnimation(this.heroRig, this.elapsed, dt, 0);
      return;
    }

    if (this.phase === 'heroIntro') {
      this.updateHeroIntro(dt);
      return;
    }

    if (this.phase === 'villainIntro') {
      this.updateVillainIntro(dt);
      return;
    }

    if (this.phase === 'stageTransition') {
      // Keep global 270-second match timer running during round transitions
      this.timer = Math.max(0, this.timer - dt);
      if (this.timer <= 0) {
        this.finishBattle(false);
        return;
      }

      this.transitionTimer -= dt;
      const transitionElapsed = Math.max(0, 3.0 - this.transitionTimer);
      if (this.roundRewardSnapshot) {
        const healT = Math.min(1, transitionElapsed / 1.05);
        const eased = 1 - Math.pow(1 - healT, 3);
        this.roundRewardSnapshot.animatedHp = Math.round(
          this.roundRewardSnapshot.hpBefore +
            (this.roundRewardSnapshot.hpAfter - this.roundRewardSnapshot.hpBefore) * eased
        );
        this.roundRewardSnapshot.progress = Math.min(1, transitionElapsed / 3.0);

        if (!this.rewardDamageSfxPlayed && transitionElapsed >= 0.52) {
          this.rewardDamageSfxPlayed = true;
          this.roundRewardSnapshot.damageActive = true;
          soundEngine.playDamageBooster();
          this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 6.2, '#f59e0b', 0.48);
          this.vfx.spawnBurst(this.playerPos.clone().setY(1.6), '#facc15', 22, 9.5, 1.25);
        }
      }

      this.vfx.update(dt, () => {}, () => {});
      this.updateFloatingNumbers(dt);
      this.syncRigTransforms();
      if (this.bossRig) updateRigAnimation(this.bossRig, this.elapsed, dt, 0, { isDefeated: true });
      if (this.heroRig) updateRigAnimation(this.heroRig, this.elapsed, dt, 0);
      if (this.transitionTimer <= 0 && this.activeRound < 4) {
        const nextRound = (this.activeRound + 1) as 1 | 2 | 3 | 4;
        this.carriedEnergy = this.playerEnergy;
        const nextBossId = BOSS_ORDER[nextRound - 1];
        if (!this.villainIntrosPlayed.has(nextBossId)) {
          this.startVillainIntro(nextRound, false);
        } else {
          this.initStage(nextRound, false);
        }
      } else {
        this.hudEmitTimer += dt;
        if (this.hudEmitTimer >= 0.05) {
          this.hudEmitTimer = 0;
          this.emitHud();
        }
      }
      return;
    }

    if (this.phase === 'paused' || this.phase === 'victory' || this.phase === 'defeat') {
      this.syncRigTransforms();
      if (this.heroRig) {
        updateRigAnimation(this.heroRig, this.elapsed, dt, 0, {
          isDefeated: this.phase === 'defeat',
        });
      }
      if (this.bossRig) {
        updateRigAnimation(this.bossRig, this.elapsed, dt, 0, {
          isDefeated: this.phase === 'victory',
        });
      }
      if (this.visionRig) updateRigAnimation(this.visionRig, this.elapsed, dt, 0, { isFlying: true });
      this.vfx.update(dt, () => {}, () => {});
      return;
    }

    // --- Rift Link Cinematic Finisher sequence ---
    if (this.riftLinkAnimating > 0) {
      this.riftLinkAnimating -= dt;
      this.camShake = Math.max(this.camShake, 0.45);
      this.updateCamera(dt);
      this.vfx.update(dt, () => {}, () => {});
      this.updateFloatingNumbers(dt);
      if (this.riftLinkAnimating <= 0) {
        this.bossHp = 0;
        this.bossDefeatedInStage = true;
        this.doomLastStand = false;
        this.finishBattle(true);
      }
      return;
    }

    // --- Active Combat Simulation ---
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt * 0.35);
      return;
    }

    this.timer = Math.max(0, this.timer - dt);
    if (this.timer <= 0) {
      this.finishBattle(false);
      return;
    }

    // Interactive tutorial auto-dismiss after 22s or once all 4 steps complete
    if (this.tutorial.active) {
      this.tutorialTimer += dt;
      if (
        this.tutorial.moved &&
        this.tutorial.attacked &&
        this.tutorial.dodged &&
        this.tutorial.usedSpecial
      ) {
        this.tutorial.completed = true;
        if (this.tutorialTimer > 2.2) {
          this.tutorial.active = false;
        }
      } else if (this.tutorialTimer >= 22) {
        this.tutorial.active = false;
      }
    }

    // Rift Resonance gentle passive flow
    this.playerEnergy = Math.min(this.playerMaxEnergy, this.playerEnergy + dt * 4.2);
    if (this.playerHitFlash > 0) this.playerHitFlash = Math.max(0, this.playerHitFlash - dt * 2.8);
    if (this.fovKick > 0) this.fovKick = Math.max(0, this.fovKick - dt * 16);
    if (this.perfectDodgeCooldown > 0) this.perfectDodgeCooldown = Math.max(0, this.perfectDodgeCooldown - dt);

    // Decay cooldowns & status timers
    (Object.keys(this.cooldowns) as Array<Exclude<AbilitySlot, 'riftlink' | 'jump'>>).forEach((k) => {
      if (this.cooldowns[k] > 0) {
        this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
      }
    });
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.parryWindowTimer > 0) this.parryWindowTimer = Math.max(0, this.parryWindowTimer - dt);
    if (this.heavyWindupTimer > 0) this.heavyWindupTimer = Math.max(0, this.heavyWindupTimer - dt);
    if (this.comboResetTimer > 0) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }
    if (this.bossStaggerTimer > 0) this.bossStaggerTimer = Math.max(0, this.bossStaggerTimer - dt);
    if (this.bossAttackNameTimer > 0) {
      this.bossAttackNameTimer -= dt;
      if (this.bossAttackNameTimer <= 0) this.bossAttackName = null;
    }
    if (this.bossBannerTimer > 0) {
      this.bossBannerTimer -= dt;
      if (this.bossBannerTimer <= 0) this.bossBanner = null;
    }
    if (this.visionCalloutTimer > 0) {
      this.visionCalloutTimer -= dt;
      if (this.visionCalloutTimer <= 0) this.visionCallout = null;
    }
    if (this.visionActiveHitTimer > 0) this.visionActiveHitTimer -= dt;
    if (this.hitStreakTimer > 0) {
      this.hitStreakTimer -= dt;
      if (this.hitStreakTimer <= 0) this.hitStreak = 0;
    }
    if (this.comboWindow > 0) {
      this.comboWindow = Math.max(0, this.comboWindow - dt);
      if (this.comboWindow <= 0) this.comboReady = false;
    }

    // Animation-timed melee hit resolution
    if (this.pendingMeleeHit && !this.pendingMeleeHit.hitDone) {
      this.pendingMeleeHit.timer -= dt;
      if (this.pendingMeleeHit.timer <= 0) {
        const hit = this.pendingMeleeHit;
        hit.hitDone = true;
        this.pendingMeleeHit = null;
        this.resolveMeleeHit(hit);
        if (this.phase !== 'playing') return;
      }
    }

    // Buffered combo follow-up once basic cooldown finishes
    if (this.queuedMeleeAttack && this.cooldowns.basic <= 0 && !this.isBlocking && this.dodgeTimer <= 0 && this.heavyWindupTimer <= 0) {
      this.queuedMeleeAttack = false;
      this.performBasicAttack();
    }

    this.updateAimPoint();
    this.updatePlayer(dt);
    if (this.phase === 'playing' && !this.bossDefeatedInStage) {
      this.updateBoss(dt);
    }
    if (this.phase === 'playing') {
      this.updateMinions(dt);
      this.updateLokiClones(dt);
    }
    if (this.phase === 'playing' && this.activeRound === 4 && this.visionRig) {
      this.updateVisionAI(dt);
    }
    if (this.phase === 'playing') {
      this.updateProjectiles(dt);
    }

    // Check if Round 1 / Round 2 boss is down and remaining minions were just cleared
    if (
      this.waitingForMinionsClear &&
      this.bossDefeatedInStage &&
      this.minions.length === 0 &&
      !this.transitionInProgress
    ) {
      this.waitingForMinionsClear = false;
      this.handleStageCleared();
      return;
    }

    this.vfx.update(
      dt,
      (circle) => {
        const dist = Math.hypot(this.playerPos.x - circle.x, this.playerPos.z - circle.z);
        if (dist <= circle.radius + 0.35) {
          this.damagePlayer(circle.damage);
        }
        // Vision AI can take real splash damage if caught inside Doom's telegraph
        if (this.visionRig && bossDef.hasVisionAlly) {
          const vDist = Math.hypot(this.visionPos.x - circle.x, this.visionPos.z - circle.z);
          if (vDist <= circle.radius + 0.2) {
            this.visionHp = Math.max(180, this.visionHp - Math.round(circle.damage * 0.45));
          }
        }
        soundEngine.playBossSlam();
        this.camShake = Math.max(this.camShake, 0.36);
        this.vfx.spawnBurst(_vec3A.set(circle.x, 0.4, circle.z), circle.color, 16, 9, 1.35);
      },
      (line) => {
        const px = this.playerPos.x - line.origin.x;
        const pz = this.playerPos.z - line.origin.z;
        const proj = px * line.dir.x + pz * line.dir.z;
        if (proj >= -0.4 && proj <= line.length + 0.4) {
          const perp = Math.abs(px * -line.dir.z + pz * line.dir.x);
          if (perp <= line.width * 0.55) {
            this.damagePlayer(line.damage);
          }
        }
        soundEngine.playBossSlam();
        this.camShake = Math.max(this.camShake, 0.32);
      }
    );

    this.updateFloatingNumbers(dt);
    this.syncRigTransforms();

    const playerSpeedRatio = Math.min(1, this.playerVel.length() / Math.max(1, HEROES[this.heroId].moveSpeed));
    const playerJumpState: 'grounded' | 'jump' | 'fall' | 'land' = !this.isGrounded
      ? this.playerVelY >= 0
        ? 'jump'
        : 'fall'
      : this.landAnimTimer > 0
      ? 'land'
      : 'grounded';
    if (this.heroRig) {
      updateRigAnimation(this.heroRig, this.elapsed, dt, playerSpeedRatio, {
        isDodging: this.dodgeTimer > 0,
        isBlocking: this.isBlocking,
        jumpState: playerJumpState,
      });
    }
    if (this.bossRig) {
      const moving = this.bossStaggerTimer <= 0 && this.bossChargeTimer > 0 ? 1 : 0.45;
      updateRigAnimation(this.bossRig, this.elapsed, dt, moving, {
        isStaggered: this.bossStaggerTimer > 0,
        isDefeated: this.bossDefeatedInStage,
        isRaging: this.bossRageActive,
      });
    }
    if (this.visionRig) {
      updateRigAnimation(this.visionRig, this.elapsed, dt, 0.65, { isFlying: true });
    }

    this.updateCamera(dt);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.05) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private updateCamera(dt: number): void {
    // Cinematic behind-the-hero third-person camera framing smaller hero in foreground
    // and towering Doctor Doom + swirling purple rift portals looming ahead!
    _vec3B.set(
      this.bossPos.x - this.playerPos.x,
      0,
      this.bossPos.z - this.playerPos.z
    );
    const separation = _vec3B.length();
    if (separation > 0.01) {
      _vec3B.divideScalar(separation);
    } else {
      _vec3B.set(0, 0, -1);
    }

    // Right shoulder offset for classic cinematic action-RPG composition
    const rightX = -_vec3B.z;
    const rightZ = _vec3B.x;
    const followDist = THREE.MathUtils.clamp(9.4 + separation * 0.14, 9.2, 12.6);
    const followHeight = THREE.MathUtils.clamp(5.6 + separation * 0.12, 5.5, 7.8);
    const shoulder = 1.65;

    _vec3A.set(
      this.playerPos.x - _vec3B.x * followDist + rightX * shoulder,
      followHeight,
      this.playerPos.z - _vec3B.z * followDist + rightZ * shoulder
    );

    const smooth = 1 - Math.exp(-6.2 * dt);
    this.camera.position.lerp(_vec3A, smooth);

    if (this.camShake > 0) {
      this.camShake = Math.max(0, this.camShake - dt * 2.1);
      this.camera.position.x += (Math.random() - 0.5) * this.camShake;
      this.camera.position.y += (Math.random() - 0.5) * this.camShake * 0.72;
    }

    // Dynamic FOV punch during dodges, ultimates & teamwork combos
    const targetFov = 48 + this.fovKick;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-10 * dt));
      this.camera.updateProjectionMatrix();
    }

    // Look past the hero toward Doom's upper torso so boss feels massive and commanding
    const lookX = THREE.MathUtils.lerp(this.playerPos.x, this.bossPos.x, 0.74);
    const lookZ = THREE.MathUtils.lerp(this.playerPos.z, this.bossPos.z, 0.74);
    const lookY = BOSSES[this.bossId].scale > 2.0 ? 2.8 : 2.1;
    _vec3B.set(lookX, lookY, lookZ);
    this.camera.lookAt(_vec3B);
  }

  private updateAimPoint(): void {
    if (this.mouseHasMoved) {
      this.raycaster.setFromCamera(this.mouseNdc, this.camera);
      const hit = this.raycaster.ray.intersectPlane(_aimGroundPlane, _vec3A);
      if (hit) {
        const len = Math.hypot(_vec3A.x, _vec3A.z);
        if (len > ARENA_RADIUS - 0.6) {
          _vec3A.x = (_vec3A.x / len) * (ARENA_RADIUS - 0.6);
          _vec3A.z = (_vec3A.z / len) * (ARENA_RADIUS - 0.6);
        }
        this.aimWorldPos.set(_vec3A.x, 0, _vec3A.z);
      }
    } else {
      this.aimWorldPos.copy(this.bossPos);
    }
    this.aimReticle.position.set(this.aimWorldPos.x, 0.07, this.aimWorldPos.z);
    this.aimReticle.rotation.z = this.elapsed * 1.6;
  }

  private updatePlayer(dt: number): void {
    const hero = HEROES[this.heroId];

    // Dodge roll movement
    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      const dodgeSpeed = 24.5;
      this.playerPos.x += this.dodgeDir.x * dodgeSpeed * dt;
      this.playerPos.z += this.dodgeDir.z * dodgeSpeed * dt;
      this.playerFacing = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
      this.clampToArena(this.playerPos, PLAYER_COLLISION_RADIUS);
      return;
    }

    let ix = 0;
    let iz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;

    if (ix !== 0 || iz !== 0) {
      this.tutorial.moved = true;
      // Camera-relative movement on the arena floor so W always drives forward toward Boss
      this.camera.getWorldDirection(_vec3A);
      _vec3A.y = 0;
      if (_vec3A.lengthSq() > 0.001) _vec3A.normalize();
      else _vec3A.set(0, 0, -1);
      const rightX = -_vec3A.z;
      const rightZ = _vec3A.x;

      let mx = _vec3A.x * iz + rightX * ix;
      let mz = _vec3A.z * iz + rightZ * ix;
      const mLen = Math.hypot(mx, mz);
      if (mLen > 0.001) {
        mx /= mLen;
        mz /= mLen;
      }
      const moveScale = this.isBlocking ? 0.44 : this.heavyWindupTimer > 0 ? 0.25 : 1.0;
      this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, mx * hero.moveSpeed * moveScale, 1 - Math.exp(-14 * dt));
      this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, mz * hero.moveSpeed * moveScale, 1 - Math.exp(-14 * dt));
    } else {
      this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, 0, 1 - Math.exp(-14 * dt));
      this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, 0, 1 - Math.exp(-14 * dt));
    }

    // Short forward lunge impulse on melee swings
    if (this.meleeLungeTimer > 0) {
      this.meleeLungeTimer = Math.max(0, this.meleeLungeTimer - dt);
      this.playerPos.x += this.meleeLungeDir.x * this.meleeLungeSpeed * dt;
      this.playerPos.z += this.meleeLungeDir.z * this.meleeLungeSpeed * dt;
    }

    // Physical knockback impulse on player when struck unblocked
    if (this.playerKnockbackVel.lengthSq() > 0.04) {
      this.playerPos.addScaledVector(this.playerKnockbackVel, dt);
      this.playerKnockbackVel.multiplyScalar(Math.exp(-10 * dt));
    }

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;
    this.clampToArena(this.playerPos, PLAYER_COLLISION_RADIUS);

    // Real vertical jump physics, gravity & ground collision (no infinite jump)
    if (this.landAnimTimer > 0) this.landAnimTimer = Math.max(0, this.landAnimTimer - dt);
    if (!this.isGrounded || this.playerVelY > 0) {
      const gravity = this.airAttackActive && this.airAttackDiveHero === 'thor' ? 52 : 28;
      this.playerVelY -= gravity * dt;
      this.playerPos.y += this.playerVelY * dt;
      if (this.playerPos.y <= 0) {
        this.playerPos.y = 0;
        this.playerVelY = 0;
        this.isGrounded = true;
        this.landAnimTimer = 0.16;
        soundEngine.playLand();
        this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 2.2, '#94a3b8', 0.22);
        if (this.airAttackActive) {
          this.resolveAirLandingImpact();
        }
      }
    }

    // Keep separation using per-character manifest collision radii
    if (!this.bossDefeatedInStage) {
      const playerColR = this.heroRig?.collisionRadius ?? CHARACTER_ASSET_MANIFEST[this.heroId].collisionRadius ?? PLAYER_COLLISION_RADIUS;
      const bossColR = this.bossRig?.collisionRadius ?? CHARACTER_ASSET_MANIFEST[this.bossId].collisionRadius ?? 2.2;
      const minSep = playerColR + bossColR;
      const dx = this.playerPos.x - this.bossPos.x;
      const dz = this.playerPos.z - this.bossPos.z;
      const d = Math.hypot(dx, dz);
      if (d < minSep && d > 0.001) {
        this.playerPos.x = this.bossPos.x + (dx / d) * minSep;
        this.playerPos.z = this.bossPos.z + (dz / d) * minSep;
      }
    }

    // Face cursor aim direction
    const aimDx = this.aimWorldPos.x - this.playerPos.x;
    const aimDz = this.aimWorldPos.z - this.playerPos.z;
    if (Math.hypot(aimDx, aimDz) > 0.25) {
      const targetAngle = Math.atan2(aimDx, aimDz);
      let diff = targetAngle - this.playerFacing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerFacing += diff * Math.min(1, dt * 16);
    }

    // Hold left click >= 0.36s triggers Heavy Attack automatically
    if (this.firingHeld && !this.isBlocking && this.isGrounded) {
      this.lmbHeldTime += dt;
      if (!this.lmbHeavyTriggered && this.lmbHeldTime >= 0.36 && this.cooldowns.heavy <= 0) {
        this.lmbHeavyTriggered = true;
        this.performHeavyAttack();
      }
    } else if (this.keys.has('KeyJ') && !this.isBlocking) {
      this.performBasicAttack();
    }
  }

  private performJump(): void {
    if (this.phase !== 'playing' || !this.isGrounded || this.dodgeTimer > 0) return;
    this.isGrounded = false;
    this.playerVelY = 11.8;
    this.landAnimTimer = 0;
    this.isBlocking = false;
    this.parryWindowTimer = 0;
    this.heavyWindupTimer = 0;
    this.pendingMeleeHit = null;
    this.queuedMeleeAttack = false;
    soundEngine.playJump();
    this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 2.0, HEROES[this.heroId].energyColor, 0.24);
    this.heroRig?.playAnim?.('jump', true);
  }

  private performAirAttack(): void {
    if (this.isGrounded || this.airAttackActive || this.cooldowns.basic > 0) return;
    this.tutorial.attacked = true;
    const hero = HEROES[this.heroId];
    this.airAttackActive = true;
    this.airAttackDiveHero = this.heroId;
    this.cooldowns.basic = 0.5;
    this.maxCooldowns.basic = 0.5;
    const dir = this.getAimDirection();
    this.playerFacing = Math.atan2(dir.x, dir.z);

    if (this.heroRig) {
      this.heroRig.attackDuration = 0.42;
      this.heroRig.attackTimer = 0.42;
      this.heroRig.meleePose = 'air_attack';
      this.heroRig.playAnim?.('air_attack', true);
    }

    soundEngine.playMeleeSwing(3);
    this.spawnFloatingText(
      this.playerPos.clone().setY(this.playerPos.y + 2.4),
      hero.airAttackName.toUpperCase(),
      hero.energyColor,
      false,
      false
    );

    if (this.heroId === 'thor') {
      // Air Slam: meteor dive to ground triggering shockwave on touchdown
      this.playerVelY = Math.min(this.playerVelY, -14.5);
      this.meleeLungeDir.copy(dir);
      this.meleeLungeSpeed = 10.5;
      this.meleeLungeTimer = 0.22;
    } else if (this.heroId === 'ironman') {
      // Repulsor Dive: downward thruster blast cone + slight hover boost
      this.playerVelY = Math.max(this.playerVelY, 2.5);
      const dmg = this.getBoostedDamage(hero.airAttackDamage);
      this.vfx.spawnBeam(
        this.playerPos.clone().setY(this.playerPos.y + 1.2),
        this.playerPos.clone().addScaledVector(dir, 5.2).setY(0.4),
        hero.energyColor,
        0.34,
        0.24
      );
      this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 5.0, hero.energyColor, 0.3);
      this.damageEnemiesInRadius(this.playerPos, 5.8, dmg, true, 10.5);
    } else {
      // Captain America: Air Kick — forward spinning dropkick
      this.meleeLungeDir.copy(dir);
      this.meleeLungeSpeed = 12.5;
      this.meleeLungeTimer = 0.2;
      const dmg = this.getBoostedDamage(hero.airAttackDamage);
      this.vfx.spawnSlashArc(this.playerPos, this.playerFacing, 4.6, Math.PI * 0.9, '#60a5fa', 0.22, -0.22, 1);
      this.damageEnemiesInRadius(this.playerPos.clone().addScaledVector(dir, 1.8), 4.6, dmg, true, 13.5);
    }
  }

  private resolveAirLandingImpact(): void {
    const heroId = this.airAttackDiveHero;
    this.airAttackActive = false;
    this.airAttackDiveHero = null;
    if (heroId === 'thor') {
      const hero = HEROES.thor;
      const dmg = this.getBoostedDamage(hero.airAttackDamage);
      this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 6.8, hero.energyColor, 0.42);
      this.vfx.spawnSkyPillar(this.playerPos.x, this.playerPos.z, hero.energyColor, 0.32);
      this.vfx.spawnBurst(this.playerPos.clone().setY(0.8), hero.energyColor, 20, 10.5, 1.15);
      this.camShake = Math.max(this.camShake, 0.48);
      soundEngine.playMeleeHit(true);
      this.damageEnemiesInRadius(this.playerPos, 6.8, dmg, true, 14);
    }
  }

  private damageEnemiesInRadius(
    center: THREE.Vector3,
    radius: number,
    damage: number,
    isHeavy: boolean,
    knockback: number
  ): void {
    for (let i = this.lokiClones.length - 1; i >= 0; i--) {
      if (Math.hypot(this.lokiClones[i].pos.x - center.x, this.lokiClones[i].pos.z - center.z) <= radius + 0.9) {
        this.destroyLokiCloneAt(i);
      }
    }
    for (let i = this.minions.length - 1; i >= 0; i--) {
      const m = this.minions[i];
      const dx = m.pos.x - center.x;
      const dz = m.pos.z - center.z;
      const d = Math.hypot(dx, dz);
      if (d <= radius + 0.9) {
        if (d > 0.05) {
          m.vel.x += (dx / d) * knockback;
          m.vel.z += (dz / d) * knockback;
        }
        this.damageMinion(i, damage, isHeavy);
      }
    }
    if (!this.bossDefeatedInStage) {
      const bossColR = this.bossRig?.collisionRadius ?? CHARACTER_ASSET_MANIFEST[this.bossId].collisionRadius ?? 2.2;
      const dx = this.bossPos.x - center.x;
      const dz = this.bossPos.z - center.z;
      const d = Math.hypot(dx, dz);
      if (d <= radius + bossColR) {
        if (d > 0.05) {
          this.bossKnockbackVel.x += (dx / d) * knockback * 0.5;
          this.bossKnockbackVel.z += (dz / d) * knockback * 0.5;
        }
        this.damageBoss(damage, isHeavy, false);
      }
    }
  }

  private performDodge(): void {
    if (this.cooldowns.dodge > 0 || this.dodgeTimer > 0) return;
    // Dodge cancels melee wind-up and guard cleanly for crisp action feel
    this.isBlocking = false;
    this.parryWindowTimer = 0;
    this.pendingMeleeHit = null;
    this.heavyWindupTimer = 0;
    this.queuedMeleeAttack = false;
    let dx = 0;
    let dz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
    if (dx === 0 && dz === 0) {
      dx = Math.sin(this.playerFacing);
      dz = Math.cos(this.playerFacing);
    } else {
      this.camera.getWorldDirection(_vec3A);
      _vec3A.y = 0;
      if (_vec3A.lengthSq() > 0.001) _vec3A.normalize();
      else _vec3A.set(0, 0, -1);
      const rightX = -_vec3A.z;
      const rightZ = _vec3A.x;
      const forwardSign = -dz;
      const mx = _vec3A.x * forwardSign + rightX * dx;
      const mz = _vec3A.z * forwardSign + rightZ * dx;
      const len = Math.hypot(mx, mz);
      dx = mx / Math.max(0.001, len);
      dz = mz / Math.max(0.001, len);
    }

    // Check RIFT RESONANCE Perfect Dodge (dodging inside a telegraph, near projectile, or near boss charge)
    let isPerfect = false;
    if (this.perfectDodgeCooldown <= 0) {
      const circles = this.vfx.getActiveTelegraphCircles();
      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        const dist = Math.hypot(this.playerPos.x - c.x, this.playerPos.z - c.z);
        if (dist <= c.radius + 1.0 && c.elapsed / c.duration > 0.25) {
          isPerfect = true;
          break;
        }
      }
      if (!isPerfect) {
        for (let i = 0; i < this.projectiles.length; i++) {
          const p = this.projectiles[i];
          if (!p.fromPlayer && p.pos.distanceTo(this.playerPos.clone().setY(1.2)) <= 3.6) {
            isPerfect = true;
            break;
          }
        }
      }
      if (!isPerfect && this.bossChargeTimer > 0 && this.playerPos.distanceTo(this.bossPos) <= 6.2) {
        isPerfect = true;
      }
    }

    this.dodgeDir.set(dx, 0, dz);
    this.dodgeTimer = 0.24;
    this.invulnTimer = isPerfect ? 0.65 : 0.44;
    this.fovKick = isPerfect ? 7.5 : 5.5;
    this.cooldowns.dodge = this.maxCooldowns.dodge;
    this.dodgesPerformed += 1;
    this.tutorial.dodged = true;

    if (isPerfect) {
      this.perfectDodges += 1;
      this.perfectDodgeCooldown = 1.1;
      this.playerEnergy = Math.min(this.playerMaxEnergy, this.playerEnergy + 28);
      this.hitstopTimer = 0.04;
      soundEngine.playPerfectDodge();
      this.spawnFloatingText(this.playerPos.clone().setY(2.8), 'PERFECT DODGE +28 EN', '#38bdf8', true, true);
      this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 4.2, '#38bdf8', 0.35);
      this.vfx.spawnBurst(_vec3A.set(this.playerPos.x, 1.2, this.playerPos.z), '#facc15', 18, 9.5, 1.05, 1.5);
      if (BOSSES[this.bossId].hasVisionAlly) {
        this.addTeamworkCharge(16);
      }
    } else {
      if (BOSSES[this.bossId].hasVisionAlly) {
        this.addTeamworkCharge(6);
      }
      soundEngine.playDodge();
      this.vfx.spawnBurst(_vec3A.set(this.playerPos.x, 1.0, this.playerPos.z), HEROES[this.heroId].energyColor, 10, 6.8, 0.85, 1.0);
    }

    this.heroRig?.playAnim?.('dodge', true);
  }

  private getAimDirection(): THREE.Vector3 {
    const dir = new THREE.Vector3(
      this.bossPos.x - this.playerPos.x,
      0,
      this.bossPos.z - this.playerPos.z
    );
    if (this.mouseHasMoved) {
      const mouseDir = new THREE.Vector3(
        this.aimWorldPos.x - this.playerPos.x,
        0,
        this.aimWorldPos.z - this.playerPos.z
      );
      if (mouseDir.lengthSq() > 0.2) {
        dir.copy(mouseDir);
      }
    }
    return dir.lengthSq() > 0.001 ? dir.normalize() : new THREE.Vector3(0, 0, -1);
  }

  private performBasicAttack(): void {
    if (this.dodgeTimer > 0 || this.isBlocking || this.heavyWindupTimer > 0) return;
    if (!this.isGrounded) {
      this.performAirAttack();
      return;
    }
    if (this.cooldowns.basic > 0) {
      if (this.cooldowns.basic < 0.22) {
        this.queuedMeleeAttack = true;
      }
      return;
    }

    this.tutorial.attacked = true;
    const hero = HEROES[this.heroId];
    const nextStep = ((this.comboStep % 3) + 1) as 1 | 2 | 3;
    this.comboStep = nextStep;
    this.comboResetTimer = 0.95;

    const animDuration = nextStep === 3 ? 0.42 : nextStep === 2 ? 0.32 : 0.3;
    const hitDelay = nextStep === 3 ? 0.16 : nextStep === 2 ? 0.12 : 0.11;
    const dmgMult = nextStep === 3 ? 1.65 : nextStep === 2 ? 1.2 : 1.0;
    const rangeAdd = nextStep === 3 ? 0.75 : nextStep === 2 ? 0.35 : 0;
    const arcCos = nextStep === 3 ? 0.08 : nextStep === 2 ? 0.24 : 0.32;
    const knockback = nextStep === 3 ? 11.5 : nextStep === 2 ? 6.0 : 4.2;

    this.cooldowns.basic = animDuration;
    this.maxCooldowns.basic = animDuration;

    const dir = this.getAimDirection();
    this.playerFacing = Math.atan2(dir.x, dir.z);

    // Subtle forward melee lunge step toward target
    this.meleeLungeDir.copy(dir);
    this.meleeLungeSpeed = nextStep === 3 ? 7.2 : nextStep === 2 ? 5.2 : 4.2;
    this.meleeLungeTimer = 0.11;

    if (this.heroRig) {
      const pose = nextStep === 3 ? 'kick' : nextStep === 2 ? 'attack2' : 'attack';
      this.heroRig.attackDuration = animDuration;
      this.heroRig.attackTimer = animDuration;
      this.heroRig.meleePose = pose;
      this.heroRig.playAnim?.(pose, true);
    }

    soundEngine.playMeleeSwing(nextStep);

    this.pendingMeleeHit = {
      timer: hitDelay,
      step: nextStep,
      damage: this.getBoostedDamage(hero.basicDamage * dmgMult),
      range: hero.basicRange + rangeAdd,
      arcCos,
      knockback,
      isHeavy: nextStep === 3,
      color: hero.energyColor,
      tilt: nextStep === 2 ? 0.28 : nextStep === 3 ? -0.18 : -0.08,
      sweepDir: nextStep === 2 ? -1 : 1,
      hitDone: false,
    };
  }

  private performHeavyAttack(): void {
    if (
      this.cooldowns.heavy > 0 ||
      this.dodgeTimer > 0 ||
      this.isBlocking ||
      this.heavyWindupTimer > 0
    ) {
      return;
    }
    this.tutorial.attacked = true;
    const hero = HEROES[this.heroId];
    this.cooldowns.heavy = hero.heavyCooldown;
    this.maxCooldowns.heavy = hero.heavyCooldown;
    this.cooldowns.basic = Math.max(this.cooldowns.basic, 0.56);
    this.queuedMeleeAttack = false;
    this.comboStep = 0;

    const dir = this.getAimDirection();
    this.playerFacing = Math.atan2(dir.x, dir.z);
    this.heavyWindupTimer = this.heavyWindupDuration;

    if (this.heroRig) {
      this.heroRig.attackDuration = 0.62;
      this.heroRig.attackTimer = 0.62;
      this.heroRig.meleePose = 'heavy';
      this.heroRig.playAnim?.('heavy', true);
    }

    soundEngine.playHeavyWindup();
    this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 2.2, '#facc15', this.heavyWindupDuration);

    this.pendingMeleeHit = {
      timer: this.heavyWindupDuration,
      step: 4,
      damage: this.getBoostedDamage(hero.heavyDamage),
      range: hero.heavyRange,
      arcCos: -0.35, // wide slam cone around front/sides
      knockback: 16.5,
      isHeavy: true,
      color: '#facc15',
      tilt: 0.05,
      sweepDir: 1,
      hitDone: false,
    };
  }

  private resolveMeleeHit(hit: PendingMeleeHit): void {
    const dirX = Math.sin(this.playerFacing);
    const dirZ = Math.cos(this.playerFacing);

    // Visual melee crescent swing arc matching real reach & cone
    const arcRad = hit.step === 4 ? Math.PI * 1.45 : hit.step === 3 ? Math.PI * 0.95 : Math.PI * 0.72;
    this.vfx.spawnSlashArc(
      this.playerPos,
      this.playerFacing,
      hit.range,
      arcRad,
      hit.color,
      hit.isHeavy ? 0.24 : 0.16,
      hit.tilt,
      hit.sweepDir
    );
    if (hit.step === 4) {
      this.vfx.spawnShockwave(
        this.playerPos.x + dirX * 1.3,
        this.playerPos.z + dirZ * 1.3,
        hit.range * 1.05,
        hit.color,
        0.38
      );
      this.camShake = Math.max(this.camShake, 0.42);
    }

    let hitAnything = false;

    // 0. Check Loki illusion clones (vanish in emerald puff when struck)
    for (let i = this.lokiClones.length - 1; i >= 0; i--) {
      const c = this.lokiClones[i];
      const dx = c.pos.x - this.playerPos.x;
      const dz = c.pos.z - this.playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= hit.range + 1.0) {
        const dot = dist > 0.05 ? (dx * dirX + dz * dirZ) / dist : 1;
        if (dot >= hit.arcCos) {
          hitAnything = true;
          this.destroyLokiCloneAt(i);
        }
      }
    }

    // 1. Check real melee distance + cone arc against minions
    for (let i = this.minions.length - 1; i >= 0; i--) {
      const m = this.minions[i];
      const dx = m.pos.x - this.playerPos.x;
      const dz = m.pos.z - this.playerPos.z;
      const dist = Math.hypot(dx, dz);
      const effectiveRange = hit.range + 0.85;
      if (dist <= effectiveRange) {
        const dot = dist > 0.05 ? (dx * dirX + dz * dirZ) / dist : 1;
        if (dot >= hit.arcCos) {
          hitAnything = true;
          const kbDirX = dist > 0.05 ? dx / dist : dirX;
          const kbDirZ = dist > 0.05 ? dz / dist : dirZ;
          m.vel.x += kbDirX * hit.knockback * 1.25;
          m.vel.z += kbDirZ * hit.knockback * 1.25;
          this.damageMinion(i, hit.damage, hit.isHeavy);
        }
      }
    }

    // 2. Check real melee distance + cone arc against Boss
    if (!this.bossDefeatedInStage) {
      const bossColR =
        this.bossRig?.collisionRadius ?? CHARACTER_ASSET_MANIFEST[this.bossId].collisionRadius ?? 2.2;
      const dx = this.bossPos.x - this.playerPos.x;
      const dz = this.bossPos.z - this.playerPos.z;
      const dist = Math.hypot(dx, dz);
      const effectiveRange = hit.range + bossColR;
      if (dist <= effectiveRange) {
        const dot = dist > 0.05 ? (dx * dirX + dz * dirZ) / dist : 1;
        if (dot >= hit.arcCos) {
          hitAnything = true;
          const kbDirX = dist > 0.05 ? dx / dist : dirX;
          const kbDirZ = dist > 0.05 ? dz / dist : dirZ;
          // Heavy & combo finishers visibly push bosses back and stagger
          this.bossKnockbackVel.x += kbDirX * hit.knockback * 0.55;
          this.bossKnockbackVel.z += kbDirZ * hit.knockback * 0.55;
          if (hit.step === 4) {
            this.bossStaggerTimer = Math.max(this.bossStaggerTimer, 0.9);
          }
          const isTeamworkStrike =
            hit.step === 4 && ((this.comboReady && this.comboWindow > 0) || this.teamworkCharged);
          this.damageBoss(hit.damage, hit.isHeavy, isTeamworkStrike);
          if (this.phase !== 'playing') return;
        }
      }
    }

    if (hitAnything) {
      soundEngine.playMeleeHit(hit.isHeavy);
      if (hit.isHeavy) {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.036);
        this.fovKick = Math.max(this.fovKick, 3.8);
      }
    } else {
      soundEngine.playWhiff();
      if (hit.step === 4) {
        this.spawnFloatingText(
          this.playerPos.clone().setY(2.6),
          'OUT OF RANGE',
          '#94a3b8',
          false,
          false
        );
      }
    }
  }

  private performSpecialAbility(slot: 'q' | 'e' | 'r'): void {
    if (this.doomLastStand && this.riftLinkReady) {
      this.executeRiftLinkFinisher();
      return;
    }
    const hero = HEROES[this.heroId];
    // Ability order in HEROES: [0]=E Special, [1]=Q Ultimate, [2]=R Secondary
    const ab = hero.abilities.find((a) => a.slot === slot);
    if (!ab || this.cooldowns[slot] > 0 || this.playerEnergy < ab.energyCost) return;

    this.tutorial.usedSpecial = true;
    this.isBlocking = false;
    this.parryWindowTimer = 0;
    this.pendingMeleeHit = null;
    this.heavyWindupTimer = 0;
    this.cooldowns[slot] = ab.cooldown;
    this.playerEnergy = Math.max(0, this.playerEnergy - ab.energyCost);
    if (this.heroRig) {
      this.heroRig.castTimer = 0.65;
      this.heroRig.playAnim?.('special', true);
    }
    soundEngine.playAbility(slot);

    const dir = this.getAimDirection();
    this.playerFacing = Math.atan2(dir.x, dir.z);
    const playerOrigin = this.playerPos.clone().setY(Math.max(1.55, this.playerPos.y + 1.55));
    const bossCenter = this.bossPos.clone().setY(2.0);

    const isTeamworkTrigger =
      (this.comboReady && this.comboWindow > 0) || this.teamworkCharged;
    if (slot === 'q') this.fovKick = 7.0;
    else if (slot === 'e') this.fovKick = 3.8;

    if (this.heroId === 'ironman') {
      if (slot === 'e') {
        // E Special — Shoulder Missiles: 5 homing micro-rockets
        for (let i = 0; i < 5; i++) {
          const spread = (i - 2) * 0.34;
          const sDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread);
          const m = new THREE.Mesh(this.projGeoOrb, new THREE.MeshBasicMaterial({ color: ab.color }));
          m.scale.setScalar(1.05);
          m.position.copy(playerOrigin);
          this.scene.add(m);
          this.projectiles.push({
            mesh: m,
            pos: playerOrigin.clone(),
            vel: sDir.multiplyScalar(18).setY(3.8),
            fromPlayer: true,
            damage: this.getBoostedDamage(ab.damage / 5),
            radius: 1.0,
            color: ab.color,
            life: 0,
            maxLife: 2.2,
            homingBoss: true,
          });
        }
      } else if (slot === 'q') {
        // Q Ultimate — Unibeam Overdrive: chest-core piercing beam
        const endPt = playerOrigin.clone().addScaledVector(dir, 22);
        this.vfx.spawnBeam(playerOrigin, endPt, ab.color, 0.78, 0.58);
        for (let i = this.minions.length - 1; i >= 0; i--) {
          if (this.minions[i].pos.distanceTo(this.playerPos) <= 14) {
            this.damageMinion(i, this.getBoostedDamage(ab.damage * 0.7), true);
          }
        }
        if (!this.bossDefeatedInStage) {
          this.vfx.spawnBeam(playerOrigin, bossCenter, '#93c5fd', 0.44, 0.55);
          this.damageBoss(this.getBoostedDamage(ab.damage), true, isTeamworkTrigger);
        }
        this.camShake = Math.max(this.camShake, 0.58);
      } else {
        // R Secondary — Flight Dash: jet rush + impact punch
        const dashDist = 8.4;
        const startPos = this.playerPos.clone();
        this.playerPos.addScaledVector(dir, dashDist);
        this.clampToArena(this.playerPos, PLAYER_COLLISION_RADIUS);
        this.invulnTimer = Math.max(this.invulnTimer, 0.48);
        this.vfx.spawnBeam(startPos.setY(1.3), this.playerPos.clone().setY(1.3), ab.color, 0.45, 0.28);
        this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 5.4, ab.color, 0.35);
        this.vfx.spawnBurst(this.playerPos.clone().setY(1.4), ab.color, 18, 10, 1.15);
        for (let i = this.minions.length - 1; i >= 0; i--) {
          if (this.minions[i].pos.distanceTo(this.playerPos) <= 5.5) {
            this.minions[i].vel.addScaledVector(dir, 14);
            this.damageMinion(i, this.getBoostedDamage(ab.damage * 0.8), true);
          }
        }
        if (!this.bossDefeatedInStage && this.playerPos.distanceTo(this.bossPos) <= 6.2) {
          this.bossKnockbackVel.addScaledVector(dir, 9.5);
          this.bossStaggerTimer = Math.max(this.bossStaggerTimer, 1.0);
          this.damageBoss(this.getBoostedDamage(ab.damage), true, isTeamworkTrigger);
        }
        this.camShake = Math.max(this.camShake, 0.36);
      }
    } else if (this.heroId === 'thor') {
      if (slot === 'e') {
        // E Special — Lightning Strike: focused sky bolt + shock
        const target = !this.bossDefeatedInStage ? this.bossPos.clone() : this.aimWorldPos.clone();
        this.vfx.spawnSkyPillar(target.x, target.z, ab.color, 0.48);
        this.vfx.spawnShockwave(target.x, target.z, 6.2, ab.color, 0.42);
        this.vfx.spawnBurst(target.clone().setY(1.8), ab.color, 20, 10, 1.15);
        for (let i = this.minions.length - 1; i >= 0; i--) {
          if (this.minions[i].pos.distanceTo(target) <= 6.2) {
            this.damageMinion(i, this.getBoostedDamage(ab.damage * 0.82), true);
          }
        }
        if (!this.bossDefeatedInStage && target.distanceTo(this.bossPos) <= 6.0) {
          this.bossStaggerTimer = Math.max(this.bossStaggerTimer, 1.1);
          this.damageBoss(this.getBoostedDamage(ab.damage), true, isTeamworkTrigger);
        }
        this.camShake = Math.max(this.camShake, 0.42);
      } else if (slot === 'q') {
        // Q Ultimate — Thunder Ultimate: twin Bifrost storm pillars
        const center = !this.bossDefeatedInStage ? this.bossPos : this.playerPos;
        this.vfx.spawnSkyPillar(center.x, center.z, ab.color, 0.68);
        this.vfx.spawnSkyPillar(center.x + 1.8, center.z - 1.4, '#38bdf8', 0.68);
        this.vfx.spawnShockwave(center.x, center.z, 10.5, ab.color, 0.58);
        for (let i = this.minions.length - 1; i >= 0; i--) {
          if (this.minions[i].pos.distanceTo(center) <= 10.8) {
            this.damageMinion(i, this.getBoostedDamage(ab.damage * 0.78), true);
          }
        }
        if (!this.bossDefeatedInStage) {
          this.bossStaggerTimer = Math.max(this.bossStaggerTimer, 1.5);
          this.damageBoss(this.getBoostedDamage(ab.damage), true, isTeamworkTrigger);
        }
        this.camShake = Math.max(this.camShake, 0.65);
      } else {
        // R Secondary — Returning Hammer Throw (Mjolnir boomerang)
        const m = new THREE.Mesh(this.projGeoOrb, new THREE.MeshBasicMaterial({ color: ab.color }));
        m.scale.set(1.35, 1.1, 2.2);
        m.position.copy(playerOrigin);
        this.scene.add(m);
        this.projectiles.push({
          mesh: m,
          pos: playerOrigin.clone(),
          vel: dir.multiplyScalar(28),
          fromPlayer: true,
          damage: this.getBoostedDamage(ab.damage * 0.65),
          radius: 1.4,
          color: ab.color,
          life: 0,
          maxLife: 2.2,
          boomerang: true,
          hitsRemaining: 2,
          hitCooldown: 0,
        });
      }
    } else {
      // Captain America
      if (slot === 'e') {
        // E Special — Shield Charge: armor-breaking rush + stagger
        const toward = !this.bossDefeatedInStage
          ? this.bossPos.clone().sub(this.playerPos).setY(0).normalize()
          : dir;
        const jumpDist = !this.bossDefeatedInStage
          ? Math.max(0, Math.min(11, this.playerPos.distanceTo(this.bossPos) - 3.0))
          : 9.0;
        this.playerPos.addScaledVector(toward, jumpDist);
        this.clampToArena(this.playerPos, PLAYER_COLLISION_RADIUS);
        this.invulnTimer = Math.max(this.invulnTimer, 0.65);
        this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 7.6, ab.color, 0.5);
        this.vfx.spawnBurst(this.playerPos.clone().setY(1.6), ab.color, 22, 11, 1.25);
        for (let i = this.minions.length - 1; i >= 0; i--) {
          if (this.minions[i].pos.distanceTo(this.playerPos) <= 7.8) {
            this.minions[i].vel.addScaledVector(toward, 16);
            this.damageMinion(i, this.getBoostedDamage(ab.damage * 0.8), true);
          }
        }
        if (!this.bossDefeatedInStage) {
          this.bossKnockbackVel.addScaledVector(toward, 12);
          this.bossStaggerTimer = Math.max(this.bossStaggerTimer, 1.6);
          this.damageBoss(this.getBoostedDamage(ab.damage), true, isTeamworkTrigger);
        }
        this.camShake = Math.max(this.camShake, 0.48);
      } else if (slot === 'q') {
        // Q Ultimate — Vibranium Surge: fortified shield guard + massive radial shockwave
        this.shieldBuffer = Math.min(70, this.shieldBuffer + 45);
        this.parryWindowTimer = 0.75;
        this.invulnTimer = Math.max(this.invulnTimer, 0.7);
        this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 9.5, ab.color, 0.55);
        this.vfx.spawnBurst(this.playerPos.clone().setY(1.5), '#93c5fd', 28, 12, 1.4);
        this.spawnFloatingText(this.playerPos.clone().setY(2.6), 'VIBRANIUM SURGE +45', '#93c5fd', true, false);
        for (let i = this.minions.length - 1; i >= 0; i--) {
          const m = this.minions[i];
          const d = m.pos.distanceTo(this.playerPos);
          if (d <= 9.8) {
            const push = m.pos.clone().sub(this.playerPos).setY(0).normalize();
            m.vel.addScaledVector(push, 18);
            this.damageMinion(i, this.getBoostedDamage(ab.damage * 0.75), true);
          }
        }
        if (!this.bossDefeatedInStage && this.playerPos.distanceTo(this.bossPos) <= 10.2) {
          this.bossStaggerTimer = Math.max(this.bossStaggerTimer, 1.8);
          this.damageBoss(this.getBoostedDamage(ab.damage), true, isTeamworkTrigger);
        }
        this.camShake = Math.max(this.camShake, 0.58);
      } else {
        // R Secondary — Returning Shield Throw (triple-strike Vibranium disc)
        const m = new THREE.Mesh(this.projGeoShield, new THREE.MeshBasicMaterial({ color: ab.color }));
        m.scale.setScalar(1.25);
        m.position.copy(playerOrigin);
        this.scene.add(m);
        this.projectiles.push({
          mesh: m,
          pos: playerOrigin.clone(),
          vel: dir.multiplyScalar(25),
          fromPlayer: true,
          damage: this.getBoostedDamage(ab.damage * 0.6),
          radius: 1.3,
          color: ab.color,
          life: 0,
          maxLife: 2.3,
          boomerang: true,
          hitsRemaining: 3,
          hitCooldown: 0,
        });
      }
    }
  }

  private damageBoss(rawDamage: number, isHeavy: boolean, isTeamwork: boolean): void {
    if (this.phase !== 'playing' || this.bossDefeatedInStage) return;
    const bossDef = BOSSES[this.bossId];
    const stageCfg = STAGE_CONFIGS[this.bossId];

    // If Doom's Rift Aegis shield is up, absorb damage into the shield!
    if (this.bossShield > 0) {
      const shieldBonus = this.visionActiveHitTimer > 0 ? 1.85 : 0.55;
      const dmgToShield = Math.round(rawDamage * shieldBonus);
      this.bossShield = Math.max(0, this.bossShield - dmgToShield);
      if (this.bossRig) {
        this.bossRig.hitFlashTimer = 0.1;
        this.bossRig.shieldHitTimer = 0.22;
      }
      if (bossDef.hasVisionAlly) {
        this.addTeamworkCharge(this.visionActiveHitTimer > 0 ? 14 : 6);
      }
      soundEngine.playHit(false);
      this.spawnFloatingText(
        this.bossPos.clone().setY(4.4),
        `SHIELD -${dmgToShield}`,
        this.visionActiveHitTimer > 0 ? '#facc15' : '#c084fc',
        false,
        this.visionActiveHitTimer > 0
      );
      this.playerEnergy = Math.min(this.playerMaxEnergy, this.playerEnergy + HEROES[this.heroId].energyPerHit);

      if (this.bossShield <= 0) {
        this.bossStaggerTimer = 3.6;
        this.comboReady = true;
        this.comboWindow = 4.8;
        this.addTeamworkCharge(38);
        this.hitstopTimer = 0.04;
        this.fovKick = 6.5;
        soundEngine.playShieldBreak();
        this.camShake = Math.max(this.camShake, 0.7);
        this.vfx.spawnShockwave(this.bossPos.x, this.bossPos.z, 12.2, '#facc15', 0.62);
        this.vfx.spawnBurst(this.bossPos.clone().setY(2.8), '#c084fc', 30, 13.5, 1.5);
        this.showBanner('Core Exposed · Strike with Vision!', 2.4);
        this.visionCallout = 'Aegis shattered! Doom’s core is exposed!';
        this.visionCalloutTimer = 3.4;
      }
      return;
    }

    // PREVENT SOLO VICTORY AGAINST DOCTOR DOOM:
    if (stageCfg.requiresRiftLinkFinisher && this.doomLastStand) {
      if (this.riftLinkReady) {
        this.executeRiftLinkFinisher();
        return;
      }
      this.addTeamworkCharge(isHeavy ? 22 : 12);
      if (this.bossRig) this.bossRig.hitFlashTimer = 0.1;
      this.spawnFloatingText(
        this.bossPos.clone().setY(4.3),
        'RIFT LINK REQUIRED',
        '#facc15',
        true,
        true
      );
      this.playerEnergy = Math.min(this.playerMaxEnergy, this.playerEnergy + HEROES[this.heroId].energyPerHit);
      soundEngine.playHit(false);
      return;
    }

    let finalDmg = rawDamage;
    // Ultron's temporary defensive shield cuts incoming damage by 60%
    if (this.bossDefenseShieldTimer > 0) {
      finalDmg = Math.max(1, Math.round(finalDmg * 0.4));
      if (this.bossRig) this.bossRig.shieldHitTimer = 0.2;
    }
    let triggeredCombo = false;
    if (isTeamwork && this.visionRig && bossDef.hasVisionAlly) {
      finalDmg = Math.round(rawDamage * 1.95);
      triggeredCombo = true;
      this.comboReady = false;
      this.comboWindow = 0;
      if (!this.doomLastStand) {
        this.teamworkCharged = false;
        this.teamworkMeter = 0;
        this.riftLinkReady = false;
      }
      this.teamworkCombos += 1;
      this.hitstopTimer = 0.045;
      this.fovKick = 8.0;
      this.playerEnergy = Math.min(this.playerMaxEnergy, this.playerEnergy + 26);
      soundEngine.playCombo();
      this.vfx.spawnBeam(this.visionPos.clone().setY(2.0), this.bossPos.clone().setY(2.6), '#facc15', 0.62, 0.55);
      this.vfx.spawnBeam(this.playerPos.clone().setY(1.6), this.bossPos.clone().setY(2.6), '#a855f7', 0.52, 0.5);
      this.vfx.spawnShockwave(this.bossPos.x, this.bossPos.z, 12.4, '#facc15', 0.6);
      this.showBanner('Rift Protocol Teamwork Combo!', 2.0);
    } else if (this.bossStaggerTimer > 0) {
      finalDmg = Math.round(rawDamage * 1.45);
    } else if (bossDef.hasVisionAlly) {
      this.addTeamworkCharge(this.visionActiveHitTimer > 0 ? 12 : 6);
    }

    if (isHeavy) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.028);
      this.camShake = Math.max(this.camShake, 0.28);
    }

    const nextHp = this.bossHp - finalDmg;
    if (stageCfg.requiresRiftLinkFinisher && nextHp <= 1) {
      // Lock Doom at 1 HP until Rift Link coordinated finisher fires!
      this.bossHp = 1;
      this.damageDealt += finalDmg;
      this.doomLastStand = true;
      this.bossStaggerTimer = 2.6;
      this.addTeamworkCharge(30);
      this.showBanner(
        this.riftLinkReady
          ? 'PRESS [F] · RIFT LINK FINISHER!'
          : 'Solo Strike Blocked · Fill Teamwork for Rift Link!',
        3.2
      );
      this.visionCallout = this.riftLinkReady
        ? 'Rift Link locked! Press F now!'
        : 'Keep striking with me to charge Rift Link!';
      this.visionCalloutTimer = 3.8;
      this.spawnFloatingText(this.bossPos.clone().setY(4.5), 'LAST STAND · 1 HP', '#facc15', true, true);
      soundEngine.playShieldBreak();
      return;
    }

    this.bossHp = Math.max(0, nextHp);
    this.damageDealt += finalDmg;
    this.hitStreak += 1;
    this.hitStreakTimer = 2.6;
    this.playerEnergy = Math.min(this.playerMaxEnergy, this.playerEnergy + HEROES[this.heroId].energyPerHit);

    if (this.bossRig) {
      this.bossRig.hitFlashTimer = 0.14;
      if (this.bossRig.castTimer <= 0 && !isTeamwork) {
        this.bossRig.playAnim?.('hit');
      }
    }
    soundEngine.playHit(isHeavy || triggeredCombo);
    this.vfx.spawnBurst(
      this.bossPos.clone().setY(2.1 + Math.random() * 1.1),
      triggeredCombo ? '#facc15' : HEROES[this.heroId].energyColor,
      triggeredCombo ? 24 : isHeavy ? 14 : 7,
      triggeredCombo ? 12 : 7.5,
      triggeredCombo ? 1.4 : 0.95
    );
    this.spawnFloatingText(
      this.bossPos.clone().setY(3.8),
      triggeredCombo ? `COMBO ${finalDmg}!` : `${finalDmg}`,
      triggeredCombo ? '#facc15' : isHeavy ? '#7dd3fc' : '#f8fafc',
      isHeavy || triggeredCombo,
      triggeredCombo
    );

    const hpPct = this.bossHp / this.bossMaxHp;
    if (hpPct <= 0.66 && this.bossPhase === 1) {
      this.bossPhase = 2;
      this.showBanner(`${bossDef.name} · Phase 2`, 2.0);
    }
    if (hpPct <= 0.35 && this.bossId === 'thanos' && !this.bossRageActive) {
      this.bossRageActive = true;
      this.bossPhase = 3;
      soundEngine.playRagePhase();
      this.vfx.spawnShockwave(this.bossPos.x, this.bossPos.z, 11, '#f59e0b', 0.65);
      this.vfx.spawnBurst(this.bossPos.clone().setY(2.4), '#a855f7', 30, 13, 1.45);
      this.showBanner('THANOS ENRAGED · Infinity Surge!', 2.8);
    } else if (hpPct <= 0.33 && this.bossPhase === 2) {
      this.bossPhase = 3;
      this.showBanner(`${bossDef.name} · Final Phase`, 2.2);
    }

    if (bossDef.hasRiftShield && !this.shieldTriggered72 && hpPct <= 0.72) {
      this.shieldTriggered72 = true;
      this.activateDoomRiftShield(120);
    } else if (bossDef.hasRiftShield && !this.shieldTriggered38 && hpPct <= 0.38) {
      this.shieldTriggered38 = true;
      this.activateDoomRiftShield(160);
    }

    if (this.bossHp <= 0) {
      this.bossDefeatedInStage = true;
      this.bossRig?.playAnim?.('defeat', true);
      this.vfx.spawnBurst(this.bossPos.clone().setY(2.5), '#facc15', 34, 13, 1.5);
      this.vfx.spawnShockwave(this.bossPos.x, this.bossPos.z, 13, bossDef.portalColor, 0.72);
      if (this.minions.length > 0) {
        this.waitingForMinionsClear = true;
        this.showBanner(`${bossDef.name} Fallen · Clear Remaining Enemies!`, 3.2);
        soundEngine.playHit(true);
      } else {
        this.handleStageCleared();
      }
    }
  }

  private executeRiftLinkFinisher(): void {
    if (this.phase !== 'playing' || !BOSSES[this.bossId].hasVisionAlly) return;
    if (!this.riftLinkReady && !this.teamworkCharged) return;
    if (this.riftLinkAnimating > 0) return;

    this.riftLinkAnimating = 1.45;
    this.riftLinkReady = false;
    this.teamworkCharged = false;
    this.teamworkMeter = 0;
    this.teamworkCombos += 1;
    this.invulnTimer = 2.5;
    this.fovKick = 12.0;
    this.camShake = 0.9;
    this.bossShield = 0;
    this.bossStaggerTimer = 2.5;

    const pOrig = this.playerPos.clone().setY(1.8);
    const vOrig = this.visionPos.clone().setY(2.15);
    const dCore = this.bossPos.clone().setY(2.8);
    this.vfx.spawnBeam(pOrig, dCore, HEROES[this.heroId].energyColor, 1.05, 1.4);
    this.vfx.spawnBeam(vOrig, dCore, '#facc15', 1.05, 1.4);
    this.vfx.spawnSkyPillar(this.bossPos.x, this.bossPos.z, '#facc15', 1.4);
    this.vfx.spawnShockwave(this.bossPos.x, this.bossPos.z, 16, '#a855f7', 1.1);
    this.vfx.spawnBurst(dCore, '#facc15', 46, 15, 1.7);

    this.heroRig?.playAnim?.('special', true);
    this.visionRig?.playAnim?.('special', true);
    soundEngine.playRiftLinkFinisher();
    this.showBanner('RIFT LINK · COORDINATED FINISHER!', 2.4);
    this.visionCallout = 'Rift Protocol complete — Doom is sealed!';
    this.visionCalloutTimer = 3.0;
    this.spawnFloatingText(dCore.clone().setY(4.8), 'RIFT LINK FINISHER!', '#facc15', true, true);
  }

  private activateDoomRiftShield(amount: number): void {
    this.bossMaxShield = amount;
    this.bossShield = amount;
    this.vfx.spawnShockwave(this.bossPos.x, this.bossPos.z, 11.5, '#a855f7', 0.65);
    this.showBanner('Rift Aegis Active · Coordinate with Vision!', 2.8);
    this.visionState = 'SHIELD BREAK';
    this.visionCallout = 'Focusing Mind Beam on the Aegis — attack now!';
    this.visionCalloutTimer = 4.5;
    soundEngine.playBossTelegraph();
  }

  private damagePlayer(amount: number, sourcePos?: THREE.Vector3): void {
    if (this.phase !== 'playing' || this.invulnTimer > 0) return;

    // 1. Timed Parry (0.28s window on raising guard / Shield Block Surge)
    if (this.parryWindowTimer > 0) {
      this.parryWindowTimer = 0;
      this.parriesPerformed += 1;
      this.invulnTimer = 0.42;
      this.hitstopTimer = 0.055;
      this.fovKick = Math.max(this.fovKick, 6.2);
      this.playerEnergy = Math.min(this.playerMaxEnergy, this.playerEnergy + 32);
      this.camShake = Math.max(this.camShake, 0.35);
      if (this.heroRig) {
        this.heroRig.attackDuration = 0.32;
        this.heroRig.attackTimer = 0.32;
        this.heroRig.meleePose = 'parry';
        this.heroRig.playAnim?.('parry', true);
      }
      if (!this.bossDefeatedInStage && this.playerPos.distanceTo(this.bossPos) <= 8.5) {
        this.bossStaggerTimer = Math.max(this.bossStaggerTimer, 1.5);
        const push = this.bossPos.clone().sub(this.playerPos).setY(0).normalize();
        this.bossKnockbackVel.addScaledVector(push, 8.5);
      }
      if (BOSSES[this.bossId].hasVisionAlly) {
        this.addTeamworkCharge(20);
      }
      soundEngine.playParry();
      this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 4.6, '#facc15', 0.35);
      this.vfx.spawnBurst(this.playerPos.clone().setY(1.4), '#facc15', 22, 11, 1.15, 1.5);
      this.spawnFloatingText(this.playerPos.clone().setY(2.8), 'PARRY! +32 EN', '#facc15', true, true);
      return;
    }

    // Apply per-hero passive armor mitigation (keeps hero identity distinct at 100 starting HP)
    let remaining = Math.max(1, Math.round(amount * (1 - HERO_ARMOR_MITIGATION[this.heroId])));
    let wasBlocked = false;

    // 2. Active Block reduces incoming damage by 70% and prevents knockback
    if (this.isBlocking) {
      wasBlocked = true;
      remaining = Math.max(1, Math.round(remaining * 0.3));
      this.playerEnergy = Math.max(0, this.playerEnergy - 5);
      soundEngine.playBlock();
      this.vfx.spawnBurst(this.playerPos.clone().setY(1.4), '#60a5fa', 10, 6.5, 0.85, 2.0);
    }

    if (this.shieldBuffer > 0) {
      const absorbed = Math.min(this.shieldBuffer, remaining);
      this.shieldBuffer -= absorbed;
      remaining -= absorbed;
    }

    if (remaining > 0) {
      this.playerHp = Math.max(0, this.playerHp - remaining);
      // RIFT RESONANCE: Unblocked hits drain energy
      const energyDrain = wasBlocked ? 0 : Math.min(this.playerEnergy, 12);
      if (energyDrain > 0) {
        this.playerEnergy = Math.max(0, this.playerEnergy - energyDrain);
      }
      this.damageTaken += remaining;
      this.invulnTimer = wasBlocked ? 0.16 : 0.3;
      this.playerHitFlash = wasBlocked ? 0.3 : 0.9;
      if (!wasBlocked && this.heroRig) {
        this.heroRig.hitFlashTimer = 0.16;
        this.heroRig.playAnim?.('hit');
      }
      if (!wasBlocked && sourcePos) {
        const kb = this.playerPos.clone().sub(sourcePos).setY(0);
        if (kb.lengthSq() > 0.01) {
          kb.normalize();
          this.playerKnockbackVel.addScaledVector(kb, 9.5);
        }
      }
      this.camShake = Math.max(this.camShake, wasBlocked ? 0.16 : 0.42);
      if (!wasBlocked) soundEngine.playHit(true);
      this.spawnFloatingText(
        this.playerPos.clone().setY(2.5),
        wasBlocked
          ? `BLOCKED -${remaining}`
          : energyDrain >= 2
          ? `-${remaining} (-${Math.round(energyDrain)} EN)`
          : `-${remaining}`,
        wasBlocked ? '#93c5fd' : '#f87171',
        false,
        false
      );
    } else {
      this.spawnFloatingText(this.playerPos.clone().setY(2.5), 'BLOCKED', '#93c5fd', false, false);
    }

    if (this.playerHp <= 0) {
      this.finishBattle(false);
    }
  }

  // --- Boss AI State & Attack Patterns ---

  private updateBoss(dt: number): void {
    const boss = BOSSES[this.bossId];

    // Tick temporary defensive shield & flying dash height
    if (this.bossDefenseShieldTimer > 0) {
      this.bossDefenseShieldTimer = Math.max(0, this.bossDefenseShieldTimer - dt);
    }
    if (this.ultronDashHeight > 0 && this.bossChargeTimer <= 0) {
      this.ultronDashHeight = Math.max(0, this.ultronDashHeight - dt * 5);
      this.bossPos.y = this.ultronDashHeight;
    }

    // Apply physical knockback velocity from player melee finishers & heavies
    if (this.bossKnockbackVel.lengthSq() > 0.04) {
      this.bossPos.addScaledVector(this.bossKnockbackVel, dt);
      this.bossKnockbackVel.multiplyScalar(Math.exp(-8.5 * dt));
      this.clampToArena(this.bossPos, 2.2);
    }

    // Staggered pause
    if (this.bossStaggerTimer > 0) {
      return;
    }

    // Active dash/charge motion (Thanos Forward Charge / Ultron Flying Dash)
    if (this.bossChargeTimer > 0) {
      this.bossChargeTimer -= dt;
      this.bossPos.addScaledVector(this.bossChargeVel, dt);
      if (this.bossId === 'ultron') {
        this.ultronDashHeight = Math.min(1.6, this.ultronDashHeight + dt * 8);
        this.bossPos.y = this.ultronDashHeight;
      }
      this.clampToArena(this.bossPos, 2.2);
      if (this.bossPos.distanceTo(this.playerPos) <= 3.1) {
        this.damagePlayer(this.bossId === 'thanos' ? (this.bossRageActive ? 26 : 22) : 18, this.bossPos);
        this.bossChargeTimer = 0;
      }
      return;
    }

    // Face player and slowly advance/stalk
    const dx = this.playerPos.x - this.bossPos.x;
    const dz = this.playerPos.z - this.bossPos.z;
    const dist = Math.hypot(dx, dz);
    this.bossFacing = Math.atan2(dx, dz);

    const speedBoost = this.bossRageActive ? 1.4 : this.bossPhase === 3 ? 1.26 : this.bossPhase === 2 ? 1.12 : 1.0;
    if (dist > 4.6) {
      const spd = boss.moveSpeed * speedBoost;
      this.bossPos.x += (dx / dist) * spd * dt;
      this.bossPos.z += (dz / dist) * spd * dt;
      this.clampToArena(this.bossPos, 2.2);
    }

    this.bossActionTimer -= dt;
    if (this.bossActionTimer > 0) return;

    const cdScale = this.bossRageActive ? 0.65 : this.bossPhase === 3 ? 0.76 : this.bossPhase === 2 ? 0.88 : 1.0;
    this.bossActionTimer = (2.25 + Math.random() * 0.85) * cdScale;
    if (this.bossRig) {
      this.bossRig.castTimer = 0.62;
      this.bossRig.playAnim?.('special', true);
    }
    soundEngine.playBossTelegraph();

    const roll = Math.random();
    const baseDir = new THREE.Vector3(dx, 0, dz).normalize();

    if (this.bossId === 'doom') {
      if (roll < 0.24) {
        // Doom Teleport across the throne deck
        this.setBossAttackName('Latverian Rift Step');
        this.teleportBossAroundPlayer(8.5, '#9333ea');
      } else if (roll < 0.54) {
        this.setBossAttackName('Latverian Meteor Rift');
        const count = this.bossPhase >= 2 ? 4 : 3;
        for (let i = 0; i < count; i++) {
          const tx = i === 0 ? this.playerPos.x : this.playerPos.x + (Math.random() - 0.5) * 9.5;
          const tz = i === 0 ? this.playerPos.z : this.playerPos.z + (Math.random() - 0.5) * 9.5;
          const clamped = new THREE.Vector3(tx, 0, tz);
          this.clampToArena(clamped, 2.5);
          this.vfx.spawnTelegraphCircle(clamped.x, clamped.z, 3.6, 1.32, 24, '#22c55e');
        }
      } else if (roll < 0.78) {
        this.setBossAttackName('Doom Sovereign Beam');
        this.vfx.spawnTelegraphLine(this.bossPos, baseDir, 22, 2.6, 1.08, 26, '#a855f7');
      } else {
        this.setBossAttackName('Rift Bolt Volley');
        const volleyCount = this.bossPhase >= 2 ? 7 : 5;
        for (let i = 0; i < volleyCount; i++) {
          const spread = (i - (volleyCount - 1) / 2) * 0.24;
          const d = baseDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread);
          this.spawnBossProjectile(d, 15.5, 20, '#a855f7');
        }
      }
    } else if (this.bossId === 'loki') {
      if (dist < 6.4 && roll < 0.38) {
        // Loki Staff Strike (close melee sweep)
        this.setBossAttackName('Scepter Staff Strike');
        if (this.bossRig) {
          this.bossRig.attackDuration = 0.45;
          this.bossRig.attackTimer = 0.45;
          this.bossRig.meleePose = 'attack';
        }
        this.vfx.spawnSlashArc(this.bossPos, this.bossFacing, 5.8, Math.PI * 0.85, '#eab308', 0.28, 0.1, 1);
        this.vfx.spawnTelegraphCircle(
          this.bossPos.x + baseDir.x * 2.6,
          this.bossPos.z + baseDir.z * 2.6,
          3.4,
          0.62,
          16,
          '#eab308'
        );
      } else if (roll < 0.22) {
        // Loki Teleport
        this.setBossAttackName('Trickster Blink');
        this.teleportBossAroundPlayer(7.2, '#22c55e');
      } else if (roll < 0.42 && this.lokiClones.length < 2) {
        // Loki Illusion Clones
        this.setBossAttackName('Illusion Clones');
        this.spawnLokiClones();
      } else if (roll < 0.66) {
        this.setBossAttackName('Scepter Rift Bolts');
        for (let i = -2; i <= 2; i++) {
          const d = baseDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.26);
          this.spawnBossProjectile(d, 14.0, 14, '#22c55e');
        }
      } else if (roll < 0.85) {
        this.setBossAttackName('Area Magic Nova');
        this.vfx.spawnTelegraphCircle(this.playerPos.x, this.playerPos.z, 3.6, 1.25, 18, '#22c55e');
        this.vfx.spawnTelegraphCircle(this.bossPos.x, this.bossPos.z, 4.3, 1.2, 16, '#eab308');
      } else {
        this.setBossAttackName('Portal Ambush');
        const w = STAGE_CONFIGS.loki.wave;
        if (
          this.activeRound === 1 &&
          !this.bossDefeatedInStage &&
          w &&
          this.minions.length < w.maxAlive &&
          this.waveSpawnedTotal < w.totalBudget
        ) {
          this.spawnMinion('chitauri', Math.floor(Math.random() * 3));
        }
        this.spawnBossProjectile(baseDir, 15.5, 15, '#eab308');
      }
    } else if (this.bossId === 'ultron') {
      if (dist < 6.4 && roll < 0.34) {
        // Ultron Mechanical Punch Combo
        this.setBossAttackName('Mechanical Punch Combo');
        if (this.bossRig) {
          this.bossRig.attackDuration = 0.5;
          this.bossRig.attackTimer = 0.5;
          this.bossRig.meleePose = 'attack2';
        }
        this.vfx.spawnSlashArc(this.bossPos, this.bossFacing, 5.6, Math.PI * 0.9, '#ef4444', 0.28, -0.1, -1);
        this.vfx.spawnTelegraphCircle(
          this.bossPos.x + baseDir.x * 2.4,
          this.bossPos.z + baseDir.z * 2.4,
          3.6,
          0.6,
          19,
          '#ef4444'
        );
      } else if (roll < 0.26) {
        // Ultron Flying Dash
        this.setBossAttackName('Thruster Flying Dash');
        this.bossChargeVel.copy(baseDir).multiplyScalar(17.5);
        this.bossChargeTimer = 0.62;
      } else if (roll < 0.48) {
        // Ultron Energy Beam
        this.setBossAttackName('Extinction Laser Sweep');
        this.vfx.spawnTelegraphLine(this.bossPos, baseDir, 22, 2.7, 1.0, 22, '#ef4444');
      } else if (roll < 0.68) {
        // Ultron Ground Shockwave
        this.setBossAttackName('Ground Shockwave');
        this.vfx.spawnTelegraphCircle(this.bossPos.x, this.bossPos.z, 6.2, 1.05, 20, '#f97316');
        for (let i = 0; i < 3; i++) {
          const ang = (i * Math.PI * 2) / 3 + this.elapsed;
          const pt = new THREE.Vector3(
            this.playerPos.x + Math.cos(ang) * 4.4,
            0,
            this.playerPos.z + Math.sin(ang) * 4.4
          );
          this.clampToArena(pt, 2.5);
          this.vfx.spawnTelegraphCircle(pt.x, pt.z, 3.2, 1.2, 18, '#ef4444');
        }
      } else if (roll < 0.84 && this.bossDefenseShieldTimer <= 0) {
        // Ultron Defensive Shield
        this.setBossAttackName('Defensive Shield');
        this.bossDefenseShieldTimer = 4.0;
        this.vfx.spawnShockwave(this.bossPos.x, this.bossPos.z, 5.5, '#ef4444', 0.45);
        this.showBanner('Ultron Activated Defensive Shield!', 1.8);
      } else {
        // Drone Support & Pulse Volley
        this.setBossAttackName('Drone Support Volley');
        const w = STAGE_CONFIGS.ultron.wave;
        if (w && this.minions.length < w.maxAlive && this.waveSpawnedTotal < w.totalBudget) {
          this.spawnMinion('ultron_drone', this.waveSpawnedTotal);
        }
        for (let i = -2; i <= 2; i++) {
          const d = baseDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.2);
          this.spawnBossProjectile(d, 17.0, 16, '#f97316');
        }
      }
    } else {
      // Thanos — Heavy Punch Combo, Ground Slam, Infinity Gauntlet, Forward Charge, Area Shockwave, Rage Phase
      const dmgMult = this.bossRageActive ? 1.22 : 1.0;
      if (dist < 6.8 && roll < 0.34) {
        this.setBossAttackName('Heavy Punch Combo');
        if (this.bossRig) {
          this.bossRig.attackDuration = 0.56;
          this.bossRig.attackTimer = 0.56;
          this.bossRig.meleePose = 'heavy';
        }
        this.vfx.spawnSlashArc(this.bossPos, this.bossFacing, 6.2, Math.PI, '#f59e0b', 0.32, 0.08, 1);
        this.vfx.spawnTelegraphCircle(
          this.bossPos.x + baseDir.x * 2.8,
          this.bossPos.z + baseDir.z * 2.8,
          4.2,
          0.66,
          Math.round(22 * dmgMult),
          '#f59e0b'
        );
      } else if (roll < 0.30) {
        this.setBossAttackName('Ground Slam');
        this.vfx.spawnTelegraphCircle(this.bossPos.x, this.bossPos.z, 6.8, 1.15, Math.round(22 * dmgMult), '#f59e0b');
        this.vfx.spawnTelegraphCircle(this.playerPos.x, this.playerPos.z, 4.4, 1.25, Math.round(22 * dmgMult), '#a855f7');
      } else if (roll < 0.54) {
        this.setBossAttackName('Forward Charge');
        this.bossChargeVel.copy(baseDir).multiplyScalar(this.bossRageActive ? 19.5 : 16.5);
        this.bossChargeTimer = 0.74;
      } else if (roll < 0.78) {
        this.setBossAttackName('Infinity Gauntlet Volley');
        for (let i = 0; i < 4; i++) {
          const tx = i === 0 ? this.playerPos.x : this.playerPos.x + (Math.random() - 0.5) * 10;
          const tz = i === 0 ? this.playerPos.z : this.playerPos.z + (Math.random() - 0.5) * 10;
          const pt = new THREE.Vector3(tx, 0, tz);
          this.clampToArena(pt, 2.5);
          this.vfx.spawnTelegraphCircle(pt.x, pt.z, 3.4, 1.15 + i * 0.14, Math.round(20 * dmgMult), '#f43f5e');
        }
      } else {
        this.setBossAttackName('Area Shockwave');
        this.vfx.spawnTelegraphLine(this.bossPos, baseDir, 22, 3.6, 1.05, Math.round(23 * dmgMult), '#f59e0b');
      }
    }
  }

  private teleportBossAroundPlayer(radius: number, color: string): void {
    this.vfx.spawnBurst(this.bossPos.clone().setY(2.0), color, 18, 9, 1.1);
    this.vfx.spawnShockwave(this.bossPos.x, this.bossPos.z, 4.2, color, 0.35);
    const behindAngle = this.playerFacing + Math.PI + (Math.random() - 0.5) * 1.4;
    this.bossPos.set(
      this.playerPos.x + Math.sin(behindAngle) * radius,
      0,
      this.playerPos.z + Math.cos(behindAngle) * radius
    );
    this.clampToArena(this.bossPos, 2.8);
    this.bossFacing = Math.atan2(this.playerPos.x - this.bossPos.x, this.playerPos.z - this.bossPos.z);
    this.vfx.spawnShockwave(this.bossPos.x, this.bossPos.z, 4.8, color, 0.42);
    this.vfx.spawnBurst(this.bossPos.clone().setY(2.0), color, 20, 10, 1.2);
    soundEngine.playTeleport();
  }

  private spawnLokiClones(): void {
    this.clearLokiClones();
    for (let i = 0; i < 2; i++) {
      const rig = this.assetLoader.instantiateCharacter('loki');
      rig.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          const mat = obj.material.clone();
          mat.transparent = true;
          mat.opacity = 0.56;
          mat.emissive.set('#22c55e');
          mat.emissiveIntensity = 0.65;
          obj.material = mat;
        }
      });
      const angle = (i === 0 ? 1 : -1) * 1.9 + this.elapsed;
      const pos = new THREE.Vector3(
        this.bossPos.x + Math.cos(angle) * 5.2,
        0,
        this.bossPos.z + Math.sin(angle) * 5.2
      );
      this.clampToArena(pos, 1.8);
      rig.root.position.copy(pos);
      this.scene.add(rig.root);
      this.vfx.spawnShockwave(pos.x, pos.z, 3.0, '#22c55e', 0.35);
      this.lokiClones.push({ rig, pos, angle, life: 0, maxLife: 9.0 });
    }
    soundEngine.playTeleport();
  }

  private updateLokiClones(dt: number): void {
    for (let i = this.lokiClones.length - 1; i >= 0; i--) {
      const c = this.lokiClones[i];
      c.life += dt;
      if (c.life >= c.maxLife || this.bossDefeatedInStage) {
        this.destroyLokiCloneAt(i);
        continue;
      }
      c.angle += dt * 0.85 * (i % 2 === 0 ? 1 : -1);
      const tx = this.playerPos.x + Math.cos(c.angle) * 6.5;
      const tz = this.playerPos.z + Math.sin(c.angle) * 6.5;
      c.pos.x = THREE.MathUtils.lerp(c.pos.x, tx, 1 - Math.exp(-3.2 * dt));
      c.pos.z = THREE.MathUtils.lerp(c.pos.z, tz, 1 - Math.exp(-3.2 * dt));
      this.clampToArena(c.pos, 1.6);
      c.rig.root.position.copy(c.pos);
      c.rig.root.rotation.y = Math.atan2(this.playerPos.x - c.pos.x, this.playerPos.z - c.pos.z);
      updateRigAnimation(c.rig, this.elapsed + i, dt, 0.55);
    }
  }

  private destroyLokiCloneAt(idx: number): void {
    const c = this.lokiClones[idx];
    if (!c) return;
    this.vfx.spawnBurst(c.pos.clone().setY(1.8), '#22c55e', 14, 7.5, 0.9);
    this.spawnFloatingText(c.pos.clone().setY(2.8), 'ILLUSION!', '#4ade80', false, false);
    soundEngine.playCloneBreak();
    this.scene.remove(c.rig.root);
    c.rig.dispose();
    this.lokiClones.splice(idx, 1);
  }

  private clearLokiClones(): void {
    for (let i = 0; i < this.lokiClones.length; i++) {
      this.scene.remove(this.lokiClones[i].rig.root);
      this.lokiClones[i].rig.dispose();
    }
    this.lokiClones = [];
  }

  private setBossAttackName(name: string): void {
    this.bossAttackName = name;
    this.bossAttackNameTimer = 1.8;
  }

  private spawnBossProjectile(dir: THREE.Vector3, speed: number, damage: number, color: string): void {
    const start = this.bossPos.clone().setY(2.2).addScaledVector(dir, 1.8);
    const mesh = new THREE.Mesh(this.projGeoOrb, new THREE.MeshBasicMaterial({ color }));
    mesh.scale.setScalar(1.35);
    mesh.position.copy(start);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      pos: start,
      vel: dir.clone().multiplyScalar(speed),
      fromPlayer: false,
      damage,
      radius: 0.72,
      color,
      life: 0,
      maxLife: 3.1,
    });
  }

  // --- Modular Minion Wave System (Stage 1 Chitauri & Stage 2 Ultron Drones) ---

  private spawnMinion(type: MinionType, portalIndex: number): void {
    const wave = STAGE_CONFIGS[this.bossId].wave;
    if (!wave) return;
    const spawnPts = this.arena.portalSpawnPoints;
    const basePt = spawnPts[portalIndex % spawnPts.length] ?? new THREE.Vector3(0, 0, -12);
    const pos = basePt.clone().add(
      new THREE.Vector3((Math.random() - 0.5) * 3.0, 0, (Math.random() - 0.5) * 2.0)
    );
    this.clampToArena(pos, 1.5);

    const rig = createMinionRig(type, this.textures.contactShadow);
    rig.root.position.copy(pos);
    this.scene.add(rig.root);

    this.vfx.spawnShockwave(pos.x, pos.z, 2.5, type === 'chitauri' ? '#22c55e' : '#ef4444', 0.35);
    this.waveSpawnedTotal += 1;

    this.minions.push({
      id: this.nextMinionId++,
      type,
      rig,
      pos,
      vel: new THREE.Vector3(),
      facing: 0,
      hp: wave.minionHp,
      maxHp: wave.minionHp,
      attackCooldown: 1.0 + Math.random() * 1.1,
      supportCooldown: 4.5 + Math.random() * 2.5,
      orbitOffset: Math.random() * Math.PI * 2,
      seed: Math.random() * Math.PI * 2,
    });
  }

  private updateMinions(dt: number): void {
    if (this.phase !== 'playing' || this.transitionInProgress) return;
    const wave = STAGE_CONFIGS[this.bossId].wave;
    if (wave && !this.bossDefeatedInStage && this.waveSpawnedTotal < wave.totalBudget) {
      this.waveSpawnTimer -= dt;
      if (this.waveSpawnTimer <= 0 && this.minions.length < wave.maxAlive) {
        this.waveSpawnTimer = wave.respawnInterval;
        this.spawnMinion(wave.minionType, this.waveSpawnedTotal);
      }
    }

    for (let i = 0; i < this.minions.length; i++) {
      const m = this.minions[i];
      const dx = this.playerPos.x - m.pos.x;
      const dz = this.playerPos.z - m.pos.z;
      const dist = Math.hypot(dx, dz);
      m.facing = Math.atan2(dx, dz);

      const speed = wave?.minionSpeed ?? 4.5;
      const preferredDist = m.type === 'chitauri' ? 7.2 : 8.8;
      let vx = 0;
      let vz = 0;
      if (dist > preferredDist + 1.1) {
        vx = (dx / Math.max(0.1, dist)) * speed;
        vz = (dz / Math.max(0.1, dist)) * speed;
      } else if (dist < preferredDist - 1.5) {
        vx = -(dx / Math.max(0.1, dist)) * speed * 0.7;
        vz = -(dz / Math.max(0.1, dist)) * speed * 0.7;
      } else {
        // Independent strafing flank around the hero
        const sign = m.id % 2 === 0 ? 1 : -1;
        vx = (-dz / Math.max(0.1, dist)) * speed * 0.65 * sign;
        vz = (dx / Math.max(0.1, dist)) * speed * 0.65 * sign;
      }

      // Soft separation between minions
      for (let j = 0; j < this.minions.length; j++) {
        if (i === j) continue;
        const ox = m.pos.x - this.minions[j].pos.x;
        const oz = m.pos.z - this.minions[j].pos.z;
        const od = Math.hypot(ox, oz);
        if (od < 2.3 && od > 0.01) {
          vx += (ox / od) * 3.5;
          vz += (oz / od) * 3.5;
        }
      }

      m.vel.x = THREE.MathUtils.lerp(m.vel.x, vx, 1 - Math.exp(-8 * dt));
      m.vel.z = THREE.MathUtils.lerp(m.vel.z, vz, 1 - Math.exp(-8 * dt));
      m.pos.x += m.vel.x * dt;
      m.pos.z += m.vel.z * dt;
      this.clampToArena(m.pos, 1.4);

      m.rig.root.position.copy(m.pos);
      m.rig.root.rotation.y = m.facing;
      updateMinionAnimation(m.rig, m.type, this.elapsed, dt, Math.min(1, m.vel.length() / speed), m.seed);

      // Minion attacks: Chitauri use BOTH melee spear strikes (close) and plasma bolts (ranged)
      m.attackCooldown -= dt;
      if (m.attackCooldown <= 0 && dist < 17) {
        m.attackCooldown = (wave?.attackInterval ?? 2.2) + Math.random() * 0.65;
        m.rig.attackTimer = 0.28;
        const dir = new THREE.Vector3(dx, 0, dz).normalize();
        if (m.type === 'chitauri' && dist <= 3.6) {
          this.vfx.spawnSlashArc(m.pos, m.facing, 2.8, Math.PI * 0.65, '#4ade80', 0.18, 0.1, 1);
          this.damagePlayer((wave?.minionDamage ?? 8) + 2, m.pos);
        } else {
          const start = m.pos.clone().setY(m.type === 'ultron_drone' ? 1.6 : 1.15).addScaledVector(dir, 0.7);
          const col = m.type === 'chitauri' ? '#4ade80' : '#f87171';
          const mesh = new THREE.Mesh(this.projGeoOrb, new THREE.MeshBasicMaterial({ color: col }));
          mesh.scale.setScalar(0.85);
          mesh.position.copy(start);
          this.scene.add(mesh);
          this.projectiles.push({
            mesh,
            pos: start,
            vel: dir.multiplyScalar(m.type === 'ultron_drone' ? 14 : 12),
            fromPlayer: false,
            damage: wave?.minionDamage ?? 8,
            radius: 0.45,
            color: col,
            life: 0,
            maxLife: 2.3,
          });
        }
      }

      // Ultron drones actively support Ultron with a crimson repair pulse beam!
      if (m.type === 'ultron_drone' && !this.bossDefeatedInStage && this.bossHp < this.bossMaxHp) {
        m.supportCooldown -= dt;
        if (m.supportCooldown <= 0) {
          m.supportCooldown = 7.5;
          const healAmt = 12;
          this.bossHp = Math.min(this.bossMaxHp, this.bossHp + healAmt);
          this.vfx.spawnBeam(m.pos.clone().setY(1.65), this.bossPos.clone().setY(2.2), '#ef4444', 0.24, 0.42);
          this.spawnFloatingText(this.bossPos.clone().setY(3.6), `+${healAmt} DRONE`, '#f87171', false, false);
        }
      }
    }
  }

  private damageMinion(idx: number, rawDamage: number, isHeavy: boolean): void {
    const m = this.minions[idx];
    if (!m) return;
    m.hp -= rawDamage;
    m.rig.hitFlashTimer = 0.12;
    this.damageDealt += rawDamage;
    this.playerEnergy = Math.min(this.playerMaxEnergy, this.playerEnergy + HEROES[this.heroId].energyPerHit * 0.65);
    soundEngine.playHit(false);
    this.vfx.spawnBurst(m.pos.clone().setY(1.2), m.type === 'chitauri' ? '#4ade80' : '#f87171', isHeavy ? 10 : 5, 6.5, 0.8);
    this.spawnFloatingText(m.pos.clone().setY(2.1), `${rawDamage}`, '#e2e8f0', isHeavy, false);

    if (m.hp <= 0) {
      const energyGain = STAGE_CONFIGS[this.bossId].wave?.energyOnKill ?? 10;
      this.playerEnergy = Math.min(this.playerMaxEnergy, this.playerEnergy + energyGain);
      this.roundMinionsDefeated += 1;
      this.minionsDefeated += 1;
      soundEngine.playMinionKill();
      this.vfx.spawnBurst(m.pos.clone().setY(1.2), m.type === 'chitauri' ? '#22c55e' : '#ef4444', 16, 9, 1.1);
      this.spawnFloatingText(m.pos.clone().setY(2.4), `+${energyGain} EN`, '#38bdf8', true, false);
      this.scene.remove(m.rig.root);
      m.rig.dispose();
      this.minions.splice(idx, 1);

      if (
        this.waitingForMinionsClear &&
        this.bossDefeatedInStage &&
        this.minions.length === 0 &&
        !this.transitionInProgress
      ) {
        this.waitingForMinionsClear = false;
        this.handleStageCleared();
      }
    }
  }

  private clearMinions(): void {
    for (let i = 0; i < this.minions.length; i++) {
      this.scene.remove(this.minions[i].rig.root);
      this.minions[i].rig.dispose();
    }
    this.minions = [];
  }

  // --- Upgraded Autonomous Vision AI (Stage 4 Doctor Doom Finale Only) ---

  private updateVisionAI(dt: number): void {
    if (this.phase !== 'playing' || this.activeRound !== 4 || !this.visionRig) return;
    const distToDoom = this.visionPos.distanceTo(this.bossPos);
    const playerHpRatio = this.playerHp / Math.max(1, this.playerMaxHp);
    const visionHpRatio = this.visionHp / Math.max(1, this.visionMaxHp);

    // 1. Compute live threat level (0..100) from Doom telegraphs, proximity, projectiles & player HP
    let threat = 0;
    let evadeVecX = 0;
    let evadeVecZ = 0;
    let inDanger = false;

    const circles = this.vfx.getActiveTelegraphCircles();
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      const dx = this.visionPos.x - c.x;
      const dz = this.visionPos.z - c.z;
      const d = Math.hypot(dx, dz);
      if (d < c.radius + 1.8) {
        threat += 55;
        inDanger = true;
        if (d > 0.01) {
          evadeVecX += dx / d;
          evadeVecZ += dz / d;
        }
      }
    }
    if (distToDoom < 5.5) threat += 25;
    if (this.bossAttackName) threat += 20;
    if (playerHpRatio < 0.35) threat += 18;
    if (visionHpRatio < 0.4) threat += 22;
    this.visionThreat = Math.min(100, Math.round(threat));

    // Self-repair gradually when threat is low
    if (!inDanger && this.visionHp < this.visionMaxHp) {
      this.visionRepairTimer += dt;
      if (this.visionRepairTimer >= 1.2) {
        this.visionRepairTimer = 0;
        this.visionHp = Math.min(this.visionMaxHp, this.visionHp + 16);
      }
    }

    // 2. Utility-based autonomous decision selection using health, distance, enemy state & threat
    if (inDanger || (visionHpRatio < 0.32 && distToDoom < 6.5)) {
      this.visionState = 'EVADE';
      const len = Math.hypot(evadeVecX, evadeVecZ) || 1;
      this.visionPos.x += (evadeVecX / len) * 12.8 * dt;
      this.visionPos.z += (evadeVecZ / len) * 12.8 * dt;
    } else if (this.doomLastStand && this.riftLinkReady) {
      this.visionState = 'RIFT LINK';
      const targetR = 7.2;
      this.visionOrbitAngle += 0.35 * dt;
      this.visionPos.x = THREE.MathUtils.lerp(this.visionPos.x, this.bossPos.x + Math.cos(this.visionOrbitAngle) * targetR, 1 - Math.exp(-4 * dt));
      this.visionPos.z = THREE.MathUtils.lerp(this.visionPos.z, this.bossPos.z + Math.sin(this.visionOrbitAngle) * targetR, 1 - Math.exp(-4 * dt));
    } else if (this.bossShield > 0) {
      this.visionState = 'SHIELD BREAK';
      const targetR = 7.5;
      this.visionOrbitAngle += 0.65 * dt;
      this.visionPos.x = THREE.MathUtils.lerp(this.visionPos.x, this.bossPos.x + Math.cos(this.visionOrbitAngle) * targetR, 1 - Math.exp(-3.6 * dt));
      this.visionPos.z = THREE.MathUtils.lerp(this.visionPos.z, this.bossPos.z + Math.sin(this.visionOrbitAngle) * targetR, 1 - Math.exp(-3.6 * dt));
    } else if (this.bossStaggerTimer > 0) {
      this.visionState = 'EXPOSED STRIKE';
      const targetR = 6.8;
      this.visionOrbitAngle += 0.4 * dt;
      this.visionPos.x = THREE.MathUtils.lerp(this.visionPos.x, this.bossPos.x + Math.cos(this.visionOrbitAngle) * targetR, 1 - Math.exp(-3.8 * dt));
      this.visionPos.z = THREE.MathUtils.lerp(this.visionPos.z, this.bossPos.z + Math.sin(this.visionOrbitAngle) * targetR, 1 - Math.exp(-3.8 * dt));
    } else if (playerHpRatio < 0.35 && this.visionThreat >= 35) {
      this.visionState = 'PROTECT';
      // Position between Doom and low-HP player
      const midX = THREE.MathUtils.lerp(this.playerPos.x, this.bossPos.x, 0.55);
      const midZ = THREE.MathUtils.lerp(this.playerPos.z, this.bossPos.z, 0.55);
      this.visionPos.x = THREE.MathUtils.lerp(this.visionPos.x, midX, 1 - Math.exp(-3.2 * dt));
      this.visionPos.z = THREE.MathUtils.lerp(this.visionPos.z, midZ, 1 - Math.exp(-3.2 * dt));
    } else {
      if (this.visionBeamTimer > 0) {
        this.visionState = 'MIND BEAM';
      } else {
        this.visionStateTimer -= dt;
        if (this.visionStateTimer <= 0) {
          this.visionState = distToDoom > 10.5 ? 'FLANK' : 'ORBIT';
          this.visionStateTimer = 2.4 + Math.random() * 1.4;
        }
      }
      const orbitSpeed = this.visionState === 'FLANK' ? 1.0 : 0.58;
      this.visionOrbitAngle += orbitSpeed * dt;
      const targetRadius = this.visionState === 'FLANK' ? 8.2 : 9.4;
      const tx = this.bossPos.x + Math.cos(this.visionOrbitAngle) * targetRadius;
      const tz = this.bossPos.z + Math.sin(this.visionOrbitAngle) * targetRadius;
      this.visionPos.x = THREE.MathUtils.lerp(this.visionPos.x, tx, 1 - Math.exp(-3.4 * dt));
      this.visionPos.z = THREE.MathUtils.lerp(this.visionPos.z, tz, 1 - Math.exp(-3.4 * dt));
    }

    this.clampToArena(this.visionPos, 1.2);
    this.visionFacing = Math.atan2(this.bossPos.x - this.visionPos.x, this.bossPos.z - this.visionPos.z);

    // Fire Mind Stone beam autonomously
    if (this.visionBeamTimer > 0) this.visionBeamTimer -= dt;
    this.visionFireCooldown -= dt;
    if (this.visionFireCooldown <= 0 && !this.bossDefeatedInStage) {
      this.visionActiveHitTimer = 1.1;
      const headPos = this.visionPos.clone().setY(2.15);
      const bossTarget = this.bossPos.clone().setY(2.35);

      if (this.bossShield > 0) {
        this.visionFireCooldown = 0.72;
        this.visionBeamTimer = 0.45;
        this.vfx.spawnBeam(headPos, bossTarget, '#facc15', 0.44, 0.42);
        this.bossShield = Math.max(0, this.bossShield - 18);
        if (this.bossRig) this.bossRig.shieldHitTimer = 0.22;
        this.addTeamworkCharge(10);
        this.spawnFloatingText(this.bossPos.clone().setY(4.7), 'VISION -18', '#facc15', false, false);
        if (this.bossShield <= 0) {
          this.bossStaggerTimer = 3.6;
          this.comboReady = true;
          this.comboWindow = 4.8;
          this.addTeamworkCharge(38);
          soundEngine.playShieldBreak();
          this.showBanner('Core Exposed · Strike with Vision!', 2.4);
          this.visionCallout = 'Shield down! Core exposed — attack now!';
          this.visionCalloutTimer = 3.5;
        }
      } else {
        this.visionFireCooldown = this.bossStaggerTimer > 0 ? 1.0 : 1.75;
        this.visionBeamTimer = 0.35;
        this.vfx.spawnBeam(headPos, bossTarget, '#facc15', 0.32, 0.3);
        const aiDmg = this.bossStaggerTimer > 0 ? 11 : 7;
        if (!this.doomLastStand) {
          this.bossHp = Math.max(1, this.bossHp - aiDmg);
        }
        this.damageDealt += aiDmg;
        this.addTeamworkCharge(this.doomLastStand ? 14 : 7);
        this.spawnFloatingText(this.bossPos.clone().setY(4.7), `VISION ${aiDmg}`, '#fde047', false, false);

        if (!this.comboReady && this.bossStaggerTimer <= 0 && Math.random() < 0.28) {
          this.comboReady = true;
          this.comboWindow = 3.8;
          this.visionCallout = 'Opening detected! Press E / Q / R!';
          this.visionCalloutTimer = 2.8;
        }
      }
      if (this.visionRig) this.visionRig.castTimer = 0.35;
    }
  }

  // --- Projectile Update ---

  private updateProjectiles(dt: number): void {
    const bossTarget = this.bossPos.clone().setY(2.4);
    const bossRadius = 1.75 + BOSSES[this.bossId].scale * 0.48;
    this.trailTimer += dt;
    const emitTrail = this.trailTimer >= 0.045;
    if (emitTrail) this.trailTimer = 0;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p) continue;
      p.life += dt;
      if (p.hitCooldown && p.hitCooldown > 0) p.hitCooldown -= dt;

      if (p.homingBoss) {
        const toBoss = bossTarget.clone().sub(p.pos).normalize();
        const speed = p.vel.length();
        p.vel.lerp(toBoss.multiplyScalar(speed), Math.min(1, dt * 6.5));
      } else if (p.boomerang) {
        if (p.life > 0.48) p.returning = true;
        if (p.returning) {
          const back = this.playerPos.clone().setY(1.4).sub(p.pos).normalize();
          p.vel.lerp(back.multiplyScalar(28), Math.min(1, dt * 9));
          if (p.pos.distanceTo(this.playerPos.clone().setY(1.4)) < 1.1) {
            this.removeProjectileAt(i);
            continue;
          }
        }
        p.mesh.rotation.y += dt * 18;
      }

      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      // Luminous energy trail puffs behind active projectiles
      if (emitTrail) {
        this.vfx.spawnTrailNode(p.pos, p.color, p.fromPlayer ? 0.65 : 0.85);
      }

      let expired = p.life >= p.maxLife;
      if (Math.hypot(p.pos.x, p.pos.z) > ARENA_RADIUS + 4) expired = true;

      if (!expired && p.fromPlayer) {
        // Check hit on Loki illusion clones first
        let hitClone = false;
        for (let cIdx = this.lokiClones.length - 1; cIdx >= 0; cIdx--) {
          const c = this.lokiClones[cIdx];
          if (Math.hypot(p.pos.x - c.pos.x, p.pos.z - c.pos.z) <= p.radius + 1.0) {
            this.destroyLokiCloneAt(cIdx);
            hitClone = true;
            if (!p.boomerang) {
              expired = true;
              break;
            }
          }
        }
        // Check hit on Chitauri / Ultron drone minions
        let hitMinion = false;
        if (!expired && !hitClone) {
          for (let mIdx = this.minions.length - 1; mIdx >= 0; mIdx--) {
            const m = this.minions[mIdx];
            const mDist = Math.hypot(p.pos.x - m.pos.x, p.pos.z - m.pos.z);
            if (mDist <= p.radius + 0.95) {
              this.damageMinion(mIdx, p.damage, !!p.homingBoss);
              hitMinion = true;
              if (!p.boomerang) {
                expired = true;
                break;
              }
            }
          }
        }
        if (!expired && !hitMinion && !this.bossDefeatedInStage) {
          const distToBoss = Math.hypot(p.pos.x - this.bossPos.x, p.pos.z - this.bossPos.z);
          if (distToBoss <= bossRadius && (!p.hitCooldown || p.hitCooldown <= 0)) {
            this.damageBoss(p.damage, !!p.homingBoss, false);
            if (this.phase !== 'playing' || this.projectiles[i] !== p) {
              return;
            }
            if (p.boomerang && p.hitsRemaining && p.hitsRemaining > 1) {
              p.hitsRemaining -= 1;
              p.hitCooldown = 0.25;
              p.returning = true;
            } else {
              expired = true;
            }
          }
        }
      } else if (!expired && !p.fromPlayer) {
        const distToPlayer = Math.hypot(p.pos.x - this.playerPos.x, p.pos.z - this.playerPos.z);
        if (distToPlayer <= p.radius + 0.55) {
          this.damagePlayer(p.damage, p.pos);
          if (this.phase !== 'playing' || this.projectiles[i] !== p) {
            return;
          }
          expired = true;
        }
      }

      if (expired && this.projectiles[i] === p) {
        this.removeProjectileAt(i);
      }
    }
  }

  private removeProjectileAt(idx: number): void {
    if (idx < 0 || idx >= this.projectiles.length) return;
    const p = this.projectiles[idx];
    if (!p) return;
    (p.mesh.material as THREE.Material).dispose();
    this.scene.remove(p.mesh);
    this.projectiles.splice(idx, 1);
  }

  private clearProjectiles(): void {
    while (this.projectiles.length > 0) {
      this.removeProjectileAt(this.projectiles.length - 1);
    }
  }

  // --- Stage Progression, Match Conclusion & Persistence ---

  private handleStageCleared(): void {
    if (this.transitionInProgress || this.phase !== 'playing') return;
    this.transitionInProgress = true;

    const timeTaken = Math.round(MATCH_DURATION - this.timer);
    if (!this.saved.clearedBosses.includes(this.bossId)) {
      this.saved.clearedBosses.push(this.bossId);
    }
    const prevBest = this.saved.bestTimes[this.bossId];
    if (prevBest === undefined || timeTaken < prevBest) {
      this.saved.bestTimes[this.bossId] = timeTaken;
    }

    // Immediately stop all combat, spawning, projectiles, and lingering telegraphs
    this.firingHeld = false;
    this.isBlocking = false;
    this.blockHeldByKey = false;
    this.blockHeldByMouse = false;
    this.blockHeldByUi = false;
    this.queuedMeleeAttack = false;
    this.pendingMeleeHit = null;
    this.heavyWindupTimer = 0;
    this.bossChargeTimer = 0;
    this.bossAttackName = null;
    this.bossAttackNameTimer = 0;
    this.waitingForMinionsClear = false;
    this.clearProjectiles();
    this.clearMinions();
    this.clearLokiClones();
    this.vfx.clearAll();

    if (this.activeRound < 4) {
      const completed = this.activeRound as 1 | 2 | 3;
      const nextBoss = BOSS_ORDER[this.activeRound];
      this.completedRound = completed;
      this.carriedEnergy = this.playerEnergy;

      // Award automatic +50 HP & additive Damage Booster EXACTLY ONCE per completed round
      if (!this.rewardsClaimedRounds.has(completed)) {
        this.rewardsClaimedRounds.add(completed);
        const reward = ROUND_REWARDS[completed];
        const hpBefore = Math.round(this.playerHp);
        const rawHeal = reward.healthRestoreFlat;
        const hpAfter = Math.min(this.playerMaxHp, Math.max(1, hpBefore + rawHeal));
        const hpRestored = hpAfter - hpBefore;
        this.playerHp = hpAfter;

        const damageMultBefore = this.damageMultiplier;
        const damageMultAfter = Math.round((damageMultBefore + reward.damageBoostAdd) * 100) / 100;
        this.damageMultiplier = damageMultAfter;

        const dmgPctLabel = Math.round(reward.damageBoostAdd * 100);

        this.earnedBoosters.push(
          {
            id: `r${completed}-hp`,
            round: completed,
            kind: 'health',
            label: `R${completed} Health Restore`,
            valueText: `+${rawHeal} HP`,
          },
          {
            id: `r${completed}-dmg`,
            round: completed,
            kind: 'damage',
            label: `R${completed} Damage Booster`,
            valueText: `+${dmgPctLabel}% DMG`,
          }
        );

        this.roundRewardSnapshot = {
          round: completed,
          hpHealFlat: rawHeal,
          damageBoostPct: dmgPctLabel,
          hpBefore,
          hpAfter,
          hpRestored,
          animatedHp: hpBefore,
          damageMultBefore,
          damageMultAfter,
          damageActive: false,
          progress: 0,
        };
        this.rewardDamageSfxPlayed = false;

        // Play healing chime + visual recovery aura in 3D space
        this.vfx.spawnShockwave(this.playerPos.x, this.playerPos.z, 5.5, '#34d399', 0.55);
        this.vfx.spawnBurst(this.playerPos.clone().setY(1.4), '#10b981', 20, 8.5, 1.15);
        this.spawnFloatingText(this.playerPos.clone().setY(2.8), `+${rawHeal} HP`, '#34d399', true, true);
        soundEngine.playHealthBooster();
      } else {
        soundEngine.playStageClear();
      }

      this.phase = 'stageTransition';
      this.transitionTargetBoss = nextBoss;
      this.transitionTimer = 3.0;
      saveProgress(this.saved);
      this.emitHud();
      return;
    }

    this.saved.campaignCleared = true;
    saveProgress(this.saved);
    this.finishBattle(true);
  }

  private finishBattle(victory: boolean): void {
    this.transitionInProgress = false;
    this.phase = victory ? 'victory' : 'defeat';
    this.firingHeld = false;
    this.isBlocking = false;
    this.pendingMeleeHit = null;
    this.heavyWindupTimer = 0;
    this.aimReticle.visible = false;
    soundEngine.stopMusic();
    this.clearProjectiles();
    this.clearMinions();
    this.vfx.clearAll();

    if (victory) {
      this.bossRig?.playAnim?.('defeat', true);
      soundEngine.playVictory();
      const timeTaken = Math.round(MATCH_DURATION - this.timer);
      if (!this.saved.clearedBosses.includes(this.bossId)) {
        this.saved.clearedBosses.push(this.bossId);
      }
      const prevBest = this.saved.bestTimes[this.bossId];
      if (prevBest === undefined || timeTaken < prevBest) {
        this.saved.bestTimes[this.bossId] = timeTaken;
      }
      saveProgress(this.saved);
      this.vfx.spawnBurst(this.bossPos.clone().setY(2.5), '#facc15', 38, 13, 1.6);
      this.vfx.spawnShockwave(this.bossPos.x, this.bossPos.z, 14, '#a855f7', 0.8);
    } else {
      this.heroRig?.playAnim?.('defeat', true);
      soundEngine.playDefeat();
    }

    this.emitHud();
  }

  // --- Helpers ---

  private clampToArena(pos: THREE.Vector3, margin: number): void {
    const maxR = ARENA_RADIUS - margin;
    const len = Math.hypot(pos.x, pos.z);
    if (len > maxR && len > 0.001) {
      pos.x = (pos.x / len) * maxR;
      pos.z = (pos.z / len) * maxR;
    }
  }

  private getBoostedDamage(baseDamage: number): number {
    return Math.max(1, Math.round(baseDamage * this.damageMultiplier));
  }

  private showBanner(text: string, duration: number): void {
    this.bossBanner = text;
    this.bossBannerTimer = duration;
  }

  private spawnFloatingText(
    worldPos: THREE.Vector3,
    text: string,
    color: string,
    isCrit: boolean,
    isCombo: boolean
  ): void {
    _projVec.copy(worldPos);
    _projVec.x += (Math.random() - 0.5) * 1.4;
    _projVec.project(this.camera);
    const sx = (_projVec.x * 0.5 + 0.5) * 100;
    const sy = (-_projVec.y * 0.5 + 0.5) * 100;
    if (this.floatingNumbers.length > 18) this.floatingNumbers.shift();
    this.floatingNumbers.push({
      id: this.nextDamageId++,
      x: THREE.MathUtils.clamp(sx, 8, 92),
      y: THREE.MathUtils.clamp(sy, 12, 85),
      text,
      color,
      isCrit,
      isCombo,
      life: 0,
      maxLife: isCombo ? 1.15 : 0.78,
    });
  }

  private updateFloatingNumbers(dt: number): void {
    for (let i = this.floatingNumbers.length - 1; i >= 0; i--) {
      const n = this.floatingNumbers[i];
      n.life += dt;
      n.y -= dt * (n.isCombo ? 8 : 11);
      if (n.life >= n.maxLife) this.floatingNumbers.splice(i, 1);
    }
  }

  private addTeamworkCharge(amount: number): void {
    if (!BOSSES[this.bossId].hasVisionAlly) return;
    if (this.teamworkCharged) return;
    this.teamworkMeter = Math.min(this.teamworkMax, this.teamworkMeter + amount);
    if (this.teamworkMeter >= this.teamworkMax) {
      this.teamworkCharged = true;
      this.riftLinkReady = true;
      this.comboReady = true;
      this.comboWindow = 7.0;
      this.visionCallout = this.doomLastStand
        ? 'RIFT LINK READY! Press [F] to finish Doom!'
        : 'Rift Link Ready! Press [F] or Q/E/R!';
      this.visionCalloutTimer = 4.5;
      soundEngine.playCombo();
      this.showBanner(
        this.doomLastStand ? 'RIFT LINK READY · Press [F]!' : 'Teamwork Meter Full · Unleash Rift Link!',
        2.6
      );
    }
  }

  private emitHud(): void {
    const stageCfg = STAGE_CONFIGS[this.bossId];
    const minionLabel =
      stageCfg.wave?.minionType === 'chitauri'
        ? 'Chitauri'
        : stageCfg.wave?.minionType === 'ultron_drone'
        ? 'Drones'
        : null;

    this.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      activeRound: this.activeRound,
      completedRound: this.completedRound,
      stageNumber: this.activeRound,
      totalStages: 4,
      stageArenaTitle: stageCfg.arenaTitle,
      objectiveLabel: stageCfg.objectiveLabel,
      transitionTargetBoss: this.transitionTargetBoss,
      transitionCountdown: Math.max(0, this.transitionTimer),
      roundReward: this.roundRewardSnapshot ? { ...this.roundRewardSnapshot } : null,
      damageMultiplier: this.damageMultiplier,
      heroBaseDamage: HEROES[this.heroId].basicDamage,
      earnedBoosters: [...this.earnedBoosters],
      heroId: this.heroId,
      bossId: this.bossId,
      timer: this.timer,
      playerHp: Math.round(this.playerHp),
      playerMaxHp: this.playerMaxHp,
      playerEnergy: Math.round(this.playerEnergy),
      playerMaxEnergy: this.playerMaxEnergy,
      bossHp: Math.round(this.bossHp),
      bossMaxHp: this.bossMaxHp,
      bossPhase: this.bossPhase,
      bossShield: Math.round(this.bossShield),
      bossMaxShield: this.bossMaxShield,
      bossStaggered: this.bossStaggerTimer > 0,
      bossRaging: this.bossRageActive,
      lokiClonesActive: this.lokiClones.length,
      bossAttackName: this.bossAttackName,
      bossBanner: this.bossBanner,
      doomLastStand: this.doomLastStand,
      enemiesRemaining: this.minions.length,
      requiredEnemiesTotal: stageCfg.wave?.totalBudget ?? 0,
      roundMinionsDefeated: this.roundMinionsDefeated,
      minionLabel,
      visionActive: this.activeRound === 4 && this.phase !== 'menu',
      visionHp: Math.round(this.visionHp),
      visionMaxHp: this.visionMaxHp,
      visionState: this.visionState,
      visionThreat: this.visionThreat,
      visionCallout: this.visionCallout,
      comboReady: this.comboReady,
      comboWindow: this.comboWindow,
      comboStep: this.comboStep,
      comboMax: 3,
      comboLabel: this.comboStep > 0 ? HEROES[this.heroId].comboNames[this.comboStep - 1] : null,
      isAirborne: !this.isGrounded,
      isBlocking: this.isBlocking,
      parryReady: this.parryWindowTimer > 0,
      heavyWindupProgress:
        this.heavyWindupTimer > 0
          ? Math.min(1, 1 - this.heavyWindupTimer / this.heavyWindupDuration)
          : 0,
      parriesPerformed: this.parriesPerformed,
      teamworkCombos: this.teamworkCombos,
      teamworkMeter: Math.round(this.teamworkMeter),
      teamworkMax: this.teamworkMax,
      teamworkCharged: this.teamworkCharged,
      riftLinkReady: this.riftLinkReady,
      playerHitFlash: this.playerHitFlash,
      damageDealt: this.damageDealt,
      damageTaken: this.damageTaken,
      dodgesPerformed: this.dodgesPerformed,
      perfectDodges: this.perfectDodges,
      minionsDefeated: this.minionsDefeated,
      hitStreak: this.hitStreak,
      cooldowns: {
        basic: { remaining: this.cooldowns.basic, max: this.maxCooldowns.basic },
        heavy: { remaining: this.cooldowns.heavy, max: this.maxCooldowns.heavy },
        block: { remaining: this.cooldowns.block, max: this.maxCooldowns.block },
        q: { remaining: this.cooldowns.q, max: this.maxCooldowns.q },
        e: { remaining: this.cooldowns.e, max: this.maxCooldowns.e },
        r: { remaining: this.cooldowns.r, max: this.maxCooldowns.r },
        dodge: { remaining: this.cooldowns.dodge, max: this.maxCooldowns.dodge },
      },
      floatingNumbers: [...this.floatingNumbers],
      tutorial: { ...this.tutorial },
      muted: soundEngine.isMuted(),
      clearedBosses: [...this.saved.clearedBosses],
      campaignCleared: !!this.saved.campaignCleared,
      bestTimes: { ...this.saved.bestTimes },
      loading: this.loadingSnapshot,
      heroAssetSource: this.heroRig?.assetSource ?? 'fallback',
      bossAssetSource: this.bossRig?.assetSource ?? 'fallback',
      visionAssetSource: this.visionRig?.assetSource,
      heroIntro:
        this.phase === 'heroIntro'
          ? {
              heroId: this.heroId,
              elapsed: this.introElapsed,
              duration: this.introDuration,
              stage: this.introStage,
              activeAbilityIndex: this.introActiveAbility,
              tagline: this.getHeroIntroTagline(this.heroId),
              showRoundBanner: this.introStage === 'establishing',
              isFallbackRig: this.heroRig?.isProceduralPlaceholder ?? true,
            }
          : undefined,
      villainIntro:
        this.phase === 'villainIntro'
          ? {
              bossId: this.bossId,
              roundNumber: this.villainIntroRound,
              elapsed: this.villainIntroElapsed,
              duration: this.villainIntroDuration,
              title: this.villainIntroTitle,
              subtitle: this.villainIntroSubtitle,
              fadeDarkness: this.villainIntroFadeDarkness,
              showTitleCard: this.villainIntroShowTitle,
              showVisionBanner: this.villainIntroShowVision,
              isFallbackRig: this.bossRig?.isProceduralPlaceholder ?? true,
            }
          : undefined,
      opening:
        this.phase === 'title' || this.phase === 'mainMenu'
          ? {
              elapsed: this.openingElapsed,
              stage: this.openingStage,
              panelIndex: this.openingPanelIndex,
              audioUnlocked: soundEngine.isUnlocked(),
            }
          : undefined,
      audio: soundEngine.getStatus(),
    });
  }

  private updateOpeningSequence(dt: number): void {
    this.openingElapsed += dt;
    const t = this.openingElapsed;
    const portal = this.ensureOpeningPortal();

    const once = (key: string, fn: () => void) => {
      if (!this.openingMilestones.has(key)) {
        this.openingMilestones.add(key);
        fn();
      }
    };

    if (t < 3.9) {
      this.openingStage = 'montage';
      this.openingPanelIndex = t < 1.55 ? 0 : t < 2.75 ? 1 : 2;
      portal.scale.setScalar(0.02);

      if (t >= 0.35) {
        once('panel_0', () => {
          soundEngine.playComicPanelFlip(0);
          this.vfx.spawnBurst(new THREE.Vector3(-2.5, 3.2, -2.5), '#ef4444', 16, 6.2, 1.0);
          this.vfx.spawnBurst(new THREE.Vector3(2.2, 2.8, -2.5), '#f59e0b', 14, 5.5, 0.9);
        });
      }
      if (t >= 1.55) {
        once('panel_1', () => {
          soundEngine.playComicPanelFlip(1);
          this.vfx.spawnBurst(new THREE.Vector3(0, 3.6, -2.5), '#38bdf8', 20, 7.2, 1.1);
        });
      }
      if (t >= 2.75) {
        once('panel_2', () => {
          soundEngine.playComicPanelFlip(2);
          this.vfx.spawnBurst(new THREE.Vector3(1.8, 3.0, -2.5), '#60a5fa', 16, 6.2, 1.0);
          this.vfx.spawnBurst(new THREE.Vector3(-1.8, 3.0, -2.5), '#ef4444', 14, 5.8, 0.95);
        });
      }

      // Dramatic gliding camera through cosmic void
      const p = t / 3.9;
      _vec3A.set(Math.sin(t * 0.7) * 1.6, THREE.MathUtils.lerp(4.4, 3.6, p), THREE.MathUtils.lerp(15.2, 13.0, p));
      this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.0 * dt));
      this.camera.lookAt(0, 3.0, -3.5);
    } else if (t < 6.2) {
      // Scene 2: Dramatic red, blue, and golden 3D multiverse portal erupts
      this.openingStage = 'portal';
      this.openingPanelIndex = 2;
      const p = (t - 3.9) / 2.3;
      const eased = 1 - Math.pow(1 - p, 3);
      portal.scale.setScalar(THREE.MathUtils.lerp(0.06, 1.38, eased));
      portal.children[0].rotation.z += dt * (1.2 + p * 2.8);
      portal.children[1].rotation.z -= dt * (1.6 + p * 3.1);
      portal.children[2].rotation.z += dt * (2.0 + p * 3.4);
      portal.children[3].rotation.z -= dt * (2.4 + p * 3.8);
      portal.children[5].rotation.z += dt * 0.8;

      once('portal_open', () => {
        soundEngine.playOpeningRiser(2.2);
        soundEngine.playMultiversePortalOpen();
        this.vfx.spawnShockwave(0, -3.5, 8.8, '#38bdf8', 0.65);
      });

      if (Math.random() < 0.45) {
        const angle = Math.random() * Math.PI * 2;
        const rad = 3.2 + Math.random() * 1.8;
        const palette = ['#ef4444', '#38bdf8', '#f59e0b'];
        this.vfx.spawnTrailNode(
          new THREE.Vector3(Math.cos(angle) * rad, 3.0 + Math.sin(angle) * rad, -3.4),
          palette[Math.floor(Math.random() * palette.length)],
          1.1
        );
      }

      _vec3A.set(Math.sin(t * 0.9) * 0.9, 3.3, THREE.MathUtils.lerp(13.0, 10.6, eased));
      this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.4 * dt));
      this.camera.lookAt(0, 3.0, -3.5);
    } else if (t < 8.8) {
      // Scene 3: Metallic logo reveal explosion
      this.openingStage = 'logo';
      const p = (t - 6.2) / 2.6;
      portal.scale.setScalar(THREE.MathUtils.lerp(1.38, 1.18, Math.min(1, p)));
      portal.children[0].rotation.z += dt * 0.8;
      portal.children[1].rotation.z -= dt * 1.1;
      portal.children[2].rotation.z += dt * 1.35;
      portal.children[3].rotation.z -= dt * 1.7;
      portal.children[5].rotation.z += dt * 0.45;

      once('logo_boom', () => {
        soundEngine.playLogoExplosion();
        soundEngine.playTheme('ensemble', 1800);
        this.camShake = 0.55;
        this.vfx.spawnShockwave(0, -3.5, 13.5, '#ef4444', 0.72);
        this.vfx.spawnShockwave(0, -3.5, 11.2, '#38bdf8', 0.65);
        this.vfx.spawnShockwave(0, -3.5, 8.8, '#f59e0b', 0.58);
        this.vfx.spawnBurst(new THREE.Vector3(0, 3.0, -3.2), '#f59e0b', 34, 11.5, 1.3);
        this.vfx.spawnBurst(new THREE.Vector3(0, 3.0, -3.2), '#ef4444', 24, 10.2, 1.15);
        this.vfx.spawnBurst(new THREE.Vector3(0, 3.0, -3.2), '#38bdf8', 24, 10.2, 1.15);
      });

      _vec3A.set(Math.sin(t * 0.3) * 0.5, 3.15, THREE.MathUtils.lerp(9.9, 10.8, p));
      this.camera.position.lerp(_vec3A, 1 - Math.exp(-3.6 * dt));
      this.camera.lookAt(0, 2.95, -3.5);
    } else {
      // Scene 4: Steady dramatic hold with Press Any Key to Continue
      this.openingStage = 'hold';
      portal.scale.lerp(_vec3B.set(1.18, 1.18, 1.18), Math.min(1, dt * 2.0));
      portal.children[0].rotation.z += dt * 0.48;
      portal.children[1].rotation.z -= dt * 0.66;
      portal.children[2].rotation.z += dt * 0.82;
      portal.children[3].rotation.z -= dt * 1.05;
      portal.children[5].rotation.z += dt * 0.3;

      const sway = Math.sin(this.elapsed * 0.18) * 1.0;
      _vec3A.set(sway, 3.15, 10.9);
      this.camera.position.lerp(_vec3A, 1 - Math.exp(-2.2 * dt));
      this.camera.lookAt(0, 2.95, -3.5);
    }

    if (this.camShake > 0) {
      this.camShake = Math.max(0, this.camShake - dt * 1.8);
      this.camera.position.x += (Math.random() - 0.5) * this.camShake;
      this.camera.position.y += (Math.random() - 0.5) * this.camShake * 0.7;
    }

    this.vfx.update(dt, () => {}, () => {});

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.05) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  // --- Input Handlers ---

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
    }
    soundEngine.unlock();
    this.keys.add(e.code);

    if (this.phase === 'title') {
      if (!e.repeat) {
        if (e.code === 'Escape') {
          this.skipOpeningToMenu();
        } else {
          this.advanceOpeningOrHold();
        }
      }
      return;
    }

    if (this.phase === 'mainMenu' || this.phase === 'menu') {
      return;
    }

    if (this.phase === 'heroIntro') {
      if (e.code === 'Escape' || e.code === 'Enter') {
        this.skipIntro();
      }
      return;
    }

    if (this.phase === 'villainIntro') {
      if (e.code === 'Escape' || e.code === 'Enter') {
        this.skipVillainIntro();
      }
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      this.togglePause();
      return;
    }
    if (e.code === 'KeyH' && this.phase === 'playing') {
      this.toggleTutorial();
      return;
    }
    if (this.phase !== 'playing') return;

    if (e.code === 'Space') {
      this.performJump();
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.performDodge();
    } else if (e.code === 'KeyG') {
      this.performHeavyAttack();
    } else if (e.code === 'KeyV') {
      this.blockHeldByKey = true;
      this.syncBlockState();
    } else if (e.code === 'KeyF') {
      this.executeRiftLinkFinisher();
    } else if (e.code === 'KeyE' || e.code === 'Digit1') {
      this.performSpecialAbility('e');
    } else if (e.code === 'KeyQ' || e.code === 'Digit2') {
      this.performSpecialAbility('q');
    } else if (e.code === 'KeyR' || e.code === 'Digit3') {
      this.performSpecialAbility('r');
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (e.code === 'KeyV') {
      this.blockHeldByKey = false;
      this.syncBlockState();
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.mouseNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.mouseHasMoved = true;
  }

  private handlePointerDown(e: PointerEvent): void {
    soundEngine.unlock();
    if (this.phase !== 'playing') return;
    this.handlePointerMove(e);
    if (e.button === 2) {
      this.blockHeldByMouse = true;
      this.syncBlockState();
    } else {
      this.firingHeld = true;
      this.lmbHeldTime = 0;
      this.lmbHeavyTriggered = false;
      this.performBasicAttack();
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);

    soundEngine.stopMusic();
    this.clearIntroProps();
    this.disposeOpeningPortal();
    this.clearProjectiles();
    this.clearMinions();
    this.clearLokiClones();
    this.vfx.dispose();
    if (this.heroRig) this.heroRig.dispose();
    if (this.bossRig) this.bossRig.dispose();
    if (this.visionRig) this.visionRig.dispose();
    this.arena.dispose();

    this.projGeoOrb.dispose();
    this.projGeoShield.dispose();
    this.aimReticle.geometry.dispose();
    (this.aimReticle.material as THREE.Material).dispose();
    Object.values(this.textures).forEach((t) => t.dispose());

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
