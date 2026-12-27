import type { LoadingProgressSnapshot } from './models/characterAssets';

export type HeroId = 'ironman' | 'thor' | 'captain';
export type BossId = 'loki' | 'ultron' | 'thanos' | 'doom';
export type GamePhase =
  | 'title'
  | 'mainMenu'
  | 'menu'
  | 'heroIntro'
  | 'villainIntro'
  | 'playing'
  | 'stageTransition'
  | 'paused'
  | 'victory'
  | 'defeat';

export type MatchMode = 'campaign' | 'single';

export type VisionAIState =
  | 'ORBIT'
  | 'FLANK'
  | 'MIND BEAM'
  | 'SHIELD BREAK'
  | 'EXPOSED STRIKE'
  | 'PROTECT'
  | 'EVADE'
  | 'RIFT LINK';

export type AbilitySlot = 'basic' | 'heavy' | 'jump' | 'block' | 'q' | 'e' | 'r' | 'dodge' | 'riftlink';

export interface AbilityDef {
  slot: 'q' | 'e' | 'r';
  key: 'Q' | 'E' | 'R';
  name: string;
  shortDesc: string;
  cooldown: number;
  energyCost: number;
  color: string;
  damage: number;
}

export interface HeroDef {
  id: HeroId;
  name: string;
  title: string;
  maxHp: number;
  maxEnergy: number;
  moveSpeed: number;
  basicDamage: number;
  basicCooldown: number;
  basicRange: number;
  heavyDamage: number;
  heavyRange: number;
  heavyCooldown: number;
  heavyName: string;
  comboNames: [string, string, string];
  energyPerHit: number;
  primaryColor: string;
  accentColor: string;
  energyColor: string;
  statPower: number;
  statSpeed: number;
  statArmor: number;
  basicName: string;
  airAttackName: string;
  airAttackDamage: number;
  blockName: string;
  abilities: [AbilityDef, AbilityDef, AbilityDef];
}

export interface BossDef {
  id: BossId;
  stageNumber: number;
  name: string;
  title: string;
  maxHp: number;
  scale: number;
  moveSpeed: number;
  primaryColor: string;
  accentColor: string;
  portalColor: string;
  hasVisionAlly: boolean;
  hasRiftShield: boolean;
  difficultyLabel: string;
  introLine: string;
}

export interface FloatingDamage {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  isCrit: boolean;
  isCombo: boolean;
  life: number;
  maxLife: number;
}

export interface AbilityCooldownSnapshot {
  remaining: number;
  max: number;
}

export interface TutorialSnapshot {
  active: boolean;
  moved: boolean;
  attacked: boolean;
  dodged: boolean;
  usedSpecial: boolean;
  completed: boolean;
}

export interface EarnedBooster {
  id: string;
  round: 1 | 2 | 3;
  kind: 'health' | 'damage';
  label: string;
  valueText: string;
}

export interface RoundRewardSnapshot {
  round: 1 | 2 | 3;
  hpHealFlat: number;
  damageBoostPct: number;
  hpBefore: number;
  hpAfter: number;
  hpRestored: number;
  animatedHp: number;
  damageMultBefore: number;
  damageMultAfter: number;
  damageActive: boolean;
  progress: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: MatchMode;
  activeRound: 1 | 2 | 3 | 4;
  completedRound: 1 | 2 | 3 | 4 | null;
  stageNumber: number;
  totalStages: number;
  stageArenaTitle: string;
  objectiveLabel: string;
  transitionTargetBoss: BossId | null;
  transitionCountdown: number;
  roundReward: RoundRewardSnapshot | null;
  damageMultiplier: number;
  heroBaseDamage: number;
  earnedBoosters: EarnedBooster[];
  heroId: HeroId;
  bossId: BossId;
  timer: number;
  playerHp: number;
  playerMaxHp: number;
  playerEnergy: number;
  playerMaxEnergy: number;
  bossHp: number;
  bossMaxHp: number;
  bossPhase: 1 | 2 | 3;
  bossShield: number;
  bossMaxShield: number;
  bossStaggered: boolean;
  bossRaging: boolean;
  lokiClonesActive: number;
  bossAttackName: string | null;
  bossBanner: string | null;
  doomLastStand: boolean;
  enemiesRemaining: number;
  requiredEnemiesTotal: number;
  roundMinionsDefeated: number;
  minionLabel: string | null;
  visionActive: boolean;
  visionHp: number;
  visionMaxHp: number;
  visionState: VisionAIState;
  visionThreat: number;
  visionCallout: string | null;
  comboReady: boolean;
  comboWindow: number;
  comboStep: number;
  comboMax: number;
  comboLabel: string | null;
  isAirborne: boolean;
  isBlocking: boolean;
  parryReady: boolean;
  heavyWindupProgress: number;
  parriesPerformed: number;
  teamworkCombos: number;
  teamworkMeter: number;
  teamworkMax: number;
  teamworkCharged: boolean;
  riftLinkReady: boolean;
  playerHitFlash: number;
  damageDealt: number;
  damageTaken: number;
  dodgesPerformed: number;
  perfectDodges: number;
  minionsDefeated: number;
  hitStreak: number;
  cooldowns: {
    basic: AbilityCooldownSnapshot;
    heavy: AbilityCooldownSnapshot;
    block: AbilityCooldownSnapshot;
    q: AbilityCooldownSnapshot;
    e: AbilityCooldownSnapshot;
    r: AbilityCooldownSnapshot;
    dodge: AbilityCooldownSnapshot;
  };
  floatingNumbers: FloatingDamage[];
  tutorial: TutorialSnapshot;
  muted: boolean;
  clearedBosses: BossId[];
  campaignCleared: boolean;
  bestTimes: Partial<Record<BossId, number>>;
  loading?: LoadingProgressSnapshot;
  heroAssetSource?: 'glb' | 'fallback';
  bossAssetSource?: 'glb' | 'fallback';
  visionAssetSource?: 'glb' | 'fallback';
  heroIntro?: HeroIntroSnapshot;
  villainIntro?: VillainIntroSnapshot;
  opening?: OpeningSnapshot;
  audio?: AudioStatusSnapshot;
}

export interface OpeningSnapshot {
  elapsed: number;
  stage: 'montage' | 'portal' | 'logo' | 'hold';
  panelIndex: number; // 0 Iron Man, 1 Thor, 2 Captain America
  audioUnlocked: boolean;
}

export interface AudioStatusSnapshot {
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  activeTrackLabel: string | null;
  activeTrackSource: 'file' | 'synth' | 'none';
  externalLoadedCount: number;
  externalTotalCount: number;
}

export interface HeroIntroSnapshot {
  heroId: HeroId;
  elapsed: number;
  duration: number;
  stage: 'entrance' | 'showcase' | 'pose' | 'establishing';
  activeAbilityIndex: number; // -1 none, 0..2 hero.abilities[i]
  tagline: string;
  showRoundBanner: boolean;
  isFallbackRig: boolean;
}

export interface VillainIntroSnapshot {
  bossId: BossId;
  roundNumber: 1 | 2 | 3 | 4;
  elapsed: number;
  duration: number;
  title: string;
  subtitle: string;
  fadeDarkness: number; // 0..1 overlay fade-to-dark curtain
  showTitleCard: boolean;
  showVisionBanner: boolean;
  isFallbackRig: boolean;
}

export interface SavedProgress {
  clearedBosses: BossId[];
  campaignCleared?: boolean;
  bestTimes: Partial<Record<BossId, number>>;
  selectedHero: HeroId;
  selectedBoss: BossId;
}
