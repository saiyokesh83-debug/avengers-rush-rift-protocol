import type { BossDef, BossId, HeroDef, HeroId, SavedProgress } from './types';

export const MATCH_DURATION = 270; // 4:30 match timer
export const ARENA_RADIUS = 17.5;
export const PLAYER_COLLISION_RADIUS = 0.85;
export const STORAGE_KEY = 'avengers_rush_rift_protocol_v1';

export const HERO_ORDER: HeroId[] = ['ironman', 'thor', 'captain'];
export const BOSS_ORDER: BossId[] = ['loki', 'ultron', 'thanos', 'doom'];

/** Per-hero passive armor damage reduction (preserves hero feel at 100 starting HP). */
export const HERO_ARMOR_MITIGATION: Record<HeroId, number> = {
  ironman: 0.06,
  thor: 0.14,
  captain: 0.22,
};

export const HEROES: Record<HeroId, HeroDef> = {
  ironman: {
    id: 'ironman',
    name: 'Iron Man',
    title: 'Mark LXXXV Vanguard',
    maxHp: 200,
    maxEnergy: 100,
    moveSpeed: 9.8,
    basicDamage: 11,
    basicCooldown: 0.34,
    basicRange: 3.9,
    heavyDamage: 28,
    heavyRange: 4.9,
    heavyCooldown: 2.2,
    heavyName: 'Repulsor Slam',
    comboNames: ['Repulsor Jab', 'Thruster Cross', 'Repulsor Uppercut'],
    energyPerHit: 8,
    primaryColor: '#c82333',
    accentColor: '#f2b84b',
    energyColor: '#38bdf8',
    statPower: 86,
    statSpeed: 88,
    statArmor: 74,
    basicName: 'Repulsor Punch Combo',
    airAttackName: 'Repulsor Dive',
    airAttackDamage: 22,
    blockName: 'Armour Block',
    abilities: [
      {
        slot: 'e',
        key: 'E',
        name: 'Shoulder Missiles',
        shortDesc: '5 homing micro-rockets',
        cooldown: 6.5,
        energyCost: 22,
        color: '#f59e0b',
        damage: 42,
      },
      {
        slot: 'q',
        key: 'Q',
        name: 'Unibeam Overdrive',
        shortDesc: 'Chest-core beam ultimate',
        cooldown: 13.0,
        energyCost: 48,
        color: '#60a5fa',
        damage: 88,
      },
      {
        slot: 'r',
        key: 'R',
        name: 'Flight Dash',
        shortDesc: 'Jet rush + impact punch',
        cooldown: 4.8,
        energyCost: 16,
        color: '#38bdf8',
        damage: 34,
      },
    ],
  },
  thor: {
    id: 'thor',
    name: 'Thor',
    title: 'Stormbreaker Sovereign',
    maxHp: 200,
    maxEnergy: 100,
    moveSpeed: 9.1,
    basicDamage: 13,
    basicCooldown: 0.4,
    basicRange: 4.4,
    heavyDamage: 34,
    heavyRange: 5.9,
    heavyCooldown: 2.5,
    heavyName: 'Ground Slam',
    comboNames: ['Mjolnir Hook', 'Storm Backhand', 'Bifrost Spin'],
    energyPerHit: 10,
    primaryColor: '#334155',
    accentColor: '#d43f3a',
    energyColor: '#67e8f9',
    statPower: 94,
    statSpeed: 76,
    statArmor: 90,
    basicName: 'Hammer Combo',
    airAttackName: 'Air Slam',
    airAttackDamage: 28,
    blockName: 'Hammer Guard',
    abilities: [
      {
        slot: 'e',
        key: 'E',
        name: 'Lightning Strike',
        shortDesc: 'Focused sky bolt + shock',
        cooldown: 5.5,
        energyCost: 20,
        color: '#67e8f9',
        damage: 44,
      },
      {
        slot: 'q',
        key: 'Q',
        name: 'Thunder Ultimate',
        shortDesc: 'Twin Bifrost storm pillars',
        cooldown: 14.0,
        energyCost: 50,
        color: '#a5f3fc',
        damage: 96,
      },
      {
        slot: 'r',
        key: 'R',
        name: 'Mjolnir Throw',
        shortDesc: 'Returning storm hammer',
        cooldown: 6.2,
        energyCost: 18,
        color: '#38bdf8',
        damage: 38,
      },
    ],
  },
  captain: {
    id: 'captain',
    name: 'Captain America',
    title: 'Vibranium Tactician',
    maxHp: 200,
    maxEnergy: 100,
    moveSpeed: 9.6,
    basicDamage: 11,
    basicCooldown: 0.34,
    basicRange: 3.9,
    heavyDamage: 30,
    heavyRange: 4.7,
    heavyCooldown: 2.1,
    heavyName: 'Shield Bash',
    comboNames: ['Vibranium Jab', 'Cross Hook', 'Roundhouse Kick'],
    energyPerHit: 9,
    primaryColor: '#1d4ed8',
    accentColor: '#dc2626',
    energyColor: '#93c5fd',
    statPower: 80,
    statSpeed: 84,
    statArmor: 96,
    basicName: 'Punch & Kick Combo',
    airAttackName: 'Air Kick',
    airAttackDamage: 24,
    blockName: 'Shield Block',
    abilities: [
      {
        slot: 'e',
        key: 'E',
        name: 'Shield Charge',
        shortDesc: 'Armor-breaking rush + stagger',
        cooldown: 5.8,
        energyCost: 20,
        color: '#fbbf24',
        damage: 44,
      },
      {
        slot: 'q',
        key: 'Q',
        name: 'Vibranium Surge',
        shortDesc: 'Shield guard + shockwave',
        cooldown: 12.5,
        energyCost: 44,
        color: '#f87171',
        damage: 82,
      },
      {
        slot: 'r',
        key: 'R',
        name: 'Shield Throw',
        shortDesc: 'Returning ricochet disc',
        cooldown: 4.6,
        energyCost: 16,
        color: '#60a5fa',
        damage: 36,
      },
    ],
  },
};

export const BOSSES: Record<BossId, BossDef> = {
  loki: {
    id: 'loki',
    stageNumber: 1,
    name: 'Loki',
    title: 'God of Mischief',
    maxHp: 300,
    scale: 1.48,
    moveSpeed: 5.4,
    primaryColor: '#166534',
    accentColor: '#eab308',
    portalColor: '#22c55e',
    hasVisionAlly: false,
    hasRiftShield: false,
    difficultyLabel: 'Round 1',
    introLine: 'Illusions fracture across the rift floor.',
  },
  ultron: {
    id: 'ultron',
    stageNumber: 2,
    name: 'Ultron',
    title: 'Prime Extinction Core',
    maxHp: 400,
    scale: 1.72,
    moveSpeed: 4.9,
    primaryColor: '#94a3b8',
    accentColor: '#ef4444',
    portalColor: '#f43f5e',
    hasVisionAlly: false,
    hasRiftShield: false,
    difficultyLabel: 'Round 2',
    introLine: 'Orbital laser sweeps armed. Close the distance.',
  },
  thanos: {
    id: 'thanos',
    stageNumber: 3,
    name: 'Thanos',
    title: 'The Mad Titan',
    maxHp: 500,
    scale: 1.92,
    moveSpeed: 4.3,
    primaryColor: '#581c87',
    accentColor: '#f59e0b',
    portalColor: '#a855f7',
    hasVisionAlly: false,
    hasRiftShield: false,
    difficultyLabel: 'Round 3',
    introLine: 'Infinity shockwaves shatter the cosmic deck.',
  },
  doom: {
    id: 'doom',
    stageNumber: 4,
    name: 'Doctor Doom',
    title: 'Rift Protocol Sovereign',
    maxHp: 650,
    scale: 2.38,
    moveSpeed: 4.1,
    primaryColor: '#15803d',
    accentColor: '#cbd5e1',
    portalColor: '#9333ea',
    hasVisionAlly: true,
    hasRiftShield: true,
    difficultyLabel: 'Round 4 · With Vision',
    introLine: 'Coordinate with Vision to break Doom’s Rift Aegis.',
  },
};

export function loadSavedProgress(): SavedProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        clearedBosses: [],
        bestTimes: {},
        selectedHero: 'ironman',
        selectedBoss: 'loki',
      };
    }
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    return {
      clearedBosses: Array.isArray(parsed.clearedBosses)
        ? parsed.clearedBosses.filter((b): b is BossId => b in BOSSES)
        : [],
      bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : {},
      selectedHero: parsed.selectedHero && parsed.selectedHero in HEROES ? parsed.selectedHero : 'ironman',
      selectedBoss: 'loki',
    };
  } catch {
    return {
      clearedBosses: [],
      bestTimes: {},
      selectedHero: 'ironman',
      selectedBoss: 'loki',
    };
  }
}

export function saveProgress(progress: SavedProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or sandbox errors
  }
}
