import type { BossId, HeroId } from '../types';

export type CharacterAssetId = HeroId | BossId | 'vision';

export type CharacterAnimState =
  | 'idle'
  | 'run'
  | 'jump'
  | 'fall'
  | 'land'
  | 'air_attack'
  | 'attack'
  | 'attack2'
  | 'kick'
  | 'heavy'
  | 'block'
  | 'parry'
  | 'dodge'
  | 'special'
  | 'hit'
  | 'defeat';

export const RECOMMENDED_ANIM_CLIPS: CharacterAnimState[] = [
  'idle',
  'run',
  'jump',
  'fall',
  'land',
  'air_attack',
  'attack',
  'attack2',
  'kick',
  'heavy',
  'block',
  'parry',
  'dodge',
  'special',
  'hit',
  'defeat',
];

export interface CharacterTransformConfig {
  scale: number;
  positionOffset: [number, number, number];
  rotationYOffset: number;
  targetHeight: number | null;
  autoGround: boolean;
}

export interface CharacterAssetConfig {
  id: CharacterAssetId;
  displayName: string;
  role: 'hero' | 'ally' | 'boss';
  filename: string;
  modelPath: string;
  animationFiles?: Partial<Record<CharacterAnimState, string>>;
  clipAliases: Record<CharacterAnimState, string[]>;
  transform: CharacterTransformConfig;
  collisionRadius: number;
  envMapIntensity: number;
  hitHeightOffset: number;
  attachRiftShield?: boolean;
  attachAllyRing?: boolean;
}

const DEFAULT_CLIP_ALIASES: Record<CharacterAnimState, string[]> = {
  idle: ['idle', 'stand', 'breath', 'rest', 'wait'],
  run: ['run', 'sprint', 'jog', 'walk', 'move', 'locomotion', 'fly'],
  jump: ['jump', 'leap', 'hop', 'takeoff', 'jump_start'],
  fall: ['fall', 'falling', 'air_idle', 'midair', 'descent'],
  land: ['land', 'landing', 'touchdown', 'jump_end'],
  air_attack: ['air_attack', 'jump_attack', 'air_slam', 'air_kick', 'dive'],
  attack: ['attack1', 'punch1', 'jab', 'attack', 'punch', 'slash', 'strike', 'melee'],
  attack2: ['attack2', 'punch2', 'cross', 'combo2', 'hook', 'backhand', 'swing2'],
  kick: ['kick', 'roundhouse', 'attack3', 'combo3', 'finisher', 'spin'],
  heavy: ['heavy', 'smash', 'slam', 'charge_attack', 'uppercut', 'power_strike'],
  block: ['block', 'guard', 'defend', 'shield_idle', 'brace'],
  parry: ['parry', 'deflect', 'counter', 'repel'],
  dodge: ['dodge', 'roll', 'dash', 'evade', 'step'],
  special: ['special', 'cast', 'skill', 'ability', 'ultimate', 'beam', 'power', 'roar'],
  hit: ['hit', 'hurt', 'damage', 'impact', 'stagger', 'flinch', 'react'],
  defeat: ['defeat', 'die', 'death', 'dead', 'fall', 'ko', 'knockout'],
};

export const CHARACTER_ASSET_MANIFEST: Record<CharacterAssetId, CharacterAssetConfig> = {
  ironman: {
    id: 'ironman',
    displayName: 'Iron Man',
    role: 'hero',
    filename: 'iron-man.glb',
    modelPath: '/assets/iron-man.glb',
    clipAliases: {
      ...DEFAULT_CLIP_ALIASES,
      attack: ['repulsor_punch', 'punch1', 'jab', 'attack', 'punch'],
      kick: ['thruster_kick', 'kick', 'attack3', 'combo3'],
      special: ['unibeam', 'flight_dash', 'salvo', 'special', 'ultimate', 'beam'],
    },
    transform: {
      scale: 1.0,
      positionOffset: [0, 0, 0],
      rotationYOffset: 0,
      targetHeight: 2.25,
      autoGround: true,
    },
    collisionRadius: 0.85,
    envMapIntensity: 1.25,
    hitHeightOffset: 1.6,
  },
  thor: {
    id: 'thor',
    displayName: 'Thor',
    role: 'hero',
    filename: 'thor.glb',
    modelPath: '/assets/thor.glb',
    clipAliases: {
      ...DEFAULT_CLIP_ALIASES,
      attack: ['hammer_swing', 'swing', 'hammer', 'attack', 'strike'],
      attack2: ['backhand', 'swing2', 'attack2', 'combo2'],
      heavy: ['ground_slam', 'slam', 'heavy', 'smash'],
      special: ['thunder', 'lightning', 'bifrost', 'special', 'ultimate'],
    },
    transform: {
      scale: 1.0,
      positionOffset: [0, 0, 0],
      rotationYOffset: 0,
      targetHeight: 2.35,
      autoGround: true,
    },
    collisionRadius: 0.9,
    envMapIntensity: 1.15,
    hitHeightOffset: 1.65,
  },
  captain: {
    id: 'captain',
    displayName: 'Captain America',
    role: 'hero',
    filename: 'captain-america.glb',
    modelPath: '/assets/captain-america.glb',
    clipAliases: {
      ...DEFAULT_CLIP_ALIASES,
      attack: ['jab', 'punch1', 'punch', 'attack'],
      attack2: ['cross', 'hook', 'punch2', 'attack2'],
      kick: ['roundhouse', 'kick', 'attack3', 'spin'],
      heavy: ['shield_bash', 'bash', 'heavy', 'slam'],
      block: ['shield_block', 'block', 'guard', 'defend'],
      special: ['shield_charge', 'throw', 'charge', 'special', 'ultimate'],
    },
    transform: {
      scale: 1.0,
      positionOffset: [0, 0, 0],
      rotationYOffset: 0,
      targetHeight: 2.22,
      autoGround: true,
    },
    collisionRadius: 0.88,
    envMapIntensity: 1.05,
    hitHeightOffset: 1.55,
  },
  vision: {
    id: 'vision',
    displayName: 'Vision',
    role: 'ally',
    filename: 'vision.glb',
    modelPath: '/assets/vision.glb',
    clipAliases: {
      ...DEFAULT_CLIP_ALIASES,
      idle: ['hover', 'float', 'idle', 'stand'],
      run: ['fly', 'glide', 'run', 'move', 'walk'],
      special: ['beam', 'mind', 'laser', 'cast', 'special'],
    },
    transform: {
      scale: 1.0,
      positionOffset: [0, 0.35, 0],
      rotationYOffset: 0,
      targetHeight: 2.28,
      autoGround: true,
    },
    collisionRadius: 0.9,
    envMapIntensity: 1.2,
    hitHeightOffset: 2.0,
    attachAllyRing: true,
  },
  loki: {
    id: 'loki',
    displayName: 'Loki',
    role: 'boss',
    filename: 'loki.glb',
    modelPath: '/assets/loki.glb',
    clipAliases: {
      ...DEFAULT_CLIP_ALIASES,
      special: ['cast', 'magic', 'scepter', 'illusion', 'special'],
    },
    transform: {
      scale: 1.48,
      positionOffset: [0, 0, 0],
      rotationYOffset: 0,
      targetHeight: 2.3,
      autoGround: true,
    },
    collisionRadius: 1.9,
    envMapIntensity: 1.15,
    hitHeightOffset: 2.4,
  },
  ultron: {
    id: 'ultron',
    displayName: 'Ultron',
    role: 'boss',
    filename: 'ultron.glb',
    modelPath: '/assets/ultron.glb',
    clipAliases: {
      ...DEFAULT_CLIP_ALIASES,
      special: ['laser', 'beam', 'blast', 'cast', 'special'],
    },
    transform: {
      scale: 1.72,
      positionOffset: [0, 0, 0],
      rotationYOffset: 0,
      targetHeight: 2.45,
      autoGround: true,
    },
    collisionRadius: 2.1,
    envMapIntensity: 1.35,
    hitHeightOffset: 2.8,
  },
  thanos: {
    id: 'thanos',
    displayName: 'Thanos',
    role: 'boss',
    filename: 'thanos.glb',
    modelPath: '/assets/thanos.glb',
    clipAliases: {
      ...DEFAULT_CLIP_ALIASES,
      special: ['snap', 'smash', 'slam', 'charge', 'special', 'roar'],
    },
    transform: {
      scale: 1.92,
      positionOffset: [0, 0, 0],
      rotationYOffset: 0,
      targetHeight: 2.55,
      autoGround: true,
    },
    collisionRadius: 2.35,
    envMapIntensity: 1.2,
    hitHeightOffset: 3.1,
  },
  doom: {
    id: 'doom',
    displayName: 'Doctor Doom',
    role: 'boss',
    filename: 'doctor-doom.glb',
    modelPath: '/assets/doctor-doom.glb',
    clipAliases: {
      ...DEFAULT_CLIP_ALIASES,
      special: ['cast', 'magic', 'rift', 'beam', 'doom', 'special', 'roar'],
    },
    transform: {
      scale: 2.38,
      positionOffset: [0, 0, 0],
      rotationYOffset: 0,
      targetHeight: 2.45,
      autoGround: true,
    },
    collisionRadius: 2.55,
    envMapIntensity: 1.3,
    hitHeightOffset: 3.6,
    attachRiftShield: true,
  },
};

export const ALL_CHARACTER_ASSET_IDS: CharacterAssetId[] = [
  'ironman',
  'thor',
  'captain',
  'loki',
  'ultron',
  'thanos',
  'doom',
  'vision',
];

export type AssetLoadStatusKind = 'pending' | 'loading' | 'glb' | 'fallback';

export interface CharacterAssetStatus {
  id: CharacterAssetId;
  displayName: string;
  filename: string;
  status: AssetLoadStatusKind;
  clipsFound: string[];
  missingAnimations: CharacterAnimState[];
  message?: string;
}

export interface LoadingProgressSnapshot {
  isLoading: boolean;
  progress: number;
  currentLabel: string;
  statuses: Record<CharacterAssetId, CharacterAssetStatus>;
  glbLoadedCount: number;
  fallbackCount: number;
}
