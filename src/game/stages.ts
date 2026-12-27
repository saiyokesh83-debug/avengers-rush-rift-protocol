import type { BossId } from './types';

export type MinionType = 'chitauri' | 'ultron_drone';

export interface StageWaveConfig {
  minionType: MinionType;
  initialCount: number;
  maxAlive: number;
  respawnInterval: number;
  totalBudget: number;
  minionHp: number;
  minionSpeed: number;
  minionDamage: number;
  attackInterval: number;
  energyOnKill: number;
}

export interface StageConfig {
  id: BossId;
  stageNumber: 1 | 2 | 3 | 4;
  arenaTitle: string;
  arenaSubtitle: string;
  theme: 'multiverse' | 'city' | 'cosmic' | 'throne';
  fogColor: string;
  fogDensity: number;
  skyHorizon: string;
  skyZenith: string;
  accentColor: string;
  secondaryColor: string;
  wave: StageWaveConfig | null;
  difficultyMult: number;
  requiresRiftLinkFinisher: boolean;
  hasVisionAlly: boolean;
  objectiveLabel: string;
}

export const STAGE_CONFIGS: Record<BossId, StageConfig> = {
  loki: {
    id: 'loki',
    stageNumber: 1,
    arenaTitle: 'Multiverse Bifrost Deck',
    arenaSubtitle: 'Loki & Chitauri Vanguard',
    theme: 'multiverse',
    fogColor: '#071412',
    fogDensity: 0.0135,
    skyHorizon: '#0b3528',
    skyZenith: '#070c1c',
    accentColor: '#22c55e',
    secondaryColor: '#eab308',
    wave: {
      minionType: 'chitauri',
      initialCount: 3,
      maxAlive: 4,
      respawnInterval: 8.5,
      totalBudget: 6,
      minionHp: 40,
      minionSpeed: 4.8,
      minionDamage: 8,
      attackInterval: 2.5,
      energyOnKill: 10,
    },
    difficultyMult: 1.0,
    requiresRiftLinkFinisher: false,
    hasVisionAlly: false,
    objectiveLabel: 'Defeat Loki & remaining Chitauri',
  },
  ultron: {
    id: 'ultron',
    stageNumber: 2,
    arenaTitle: 'Ruined Metro Sector',
    arenaSubtitle: 'Ultron Prime & Drone Swarm',
    theme: 'city',
    fogColor: '#190a0d',
    fogDensity: 0.016,
    skyHorizon: '#3c1414',
    skyZenith: '#0e0c14',
    accentColor: '#ef4444',
    secondaryColor: '#f97316',
    wave: {
      minionType: 'ultron_drone',
      initialCount: 3,
      maxAlive: 4,
      respawnInterval: 8.0,
      totalBudget: 5,
      minionHp: 50,
      minionSpeed: 5.5,
      minionDamage: 10,
      attackInterval: 2.2,
      energyOnKill: 12,
    },
    difficultyMult: 1.15,
    requiresRiftLinkFinisher: false,
    hasVisionAlly: false,
    objectiveLabel: 'Destroy Ultron & support drones',
  },
  thanos: {
    id: 'thanos',
    stageNumber: 3,
    arenaTitle: 'Shattered Titan Reach',
    arenaSubtitle: 'Thanos · Infinity Gauntlet',
    theme: 'cosmic',
    fogColor: '#12081f',
    fogDensity: 0.014,
    skyHorizon: '#2e104d',
    skyZenith: '#09061a',
    accentColor: '#a855f7',
    secondaryColor: '#f59e0b',
    wave: null,
    difficultyMult: 1.28,
    requiresRiftLinkFinisher: false,
    hasVisionAlly: false,
    objectiveLabel: 'Dodge Gauntlet surges & break Thanos',
  },
  doom: {
    id: 'doom',
    stageNumber: 4,
    arenaTitle: 'Multiverse Sovereign Throne',
    arenaSubtitle: 'Doctor Doom · Rift Link Finale',
    theme: 'throne',
    fogColor: '#0d091f',
    fogDensity: 0.0145,
    skyHorizon: '#241344',
    skyZenith: '#050618',
    accentColor: '#9333ea',
    secondaryColor: '#22c55e',
    wave: null,
    difficultyMult: 1.38,
    requiresRiftLinkFinisher: true,
    hasVisionAlly: true,
    objectiveLabel: 'Coordinate with Vision · Finish with Rift Link',
  },
};

export interface RoundRewardConfig {
  round: 1 | 2 | 3;
  healthRestoreFlat: number;
  damageBoostAdd: number;
}

/** Exact automatic round completion rewards granted once per completed round.
 * Additive damage multiplier progression: 1.00 -> 1.15 -> 1.35 -> 1.60. */
export const ROUND_REWARDS: Record<1 | 2 | 3, RoundRewardConfig> = {
  1: { round: 1, healthRestoreFlat: 50, damageBoostAdd: 0.15 },
  2: { round: 2, healthRestoreFlat: 50, damageBoostAdd: 0.20 },
  3: { round: 3, healthRestoreFlat: 50, damageBoostAdd: 0.25 },
};
