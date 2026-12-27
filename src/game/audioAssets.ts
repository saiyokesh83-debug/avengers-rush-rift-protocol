import type { BossId, HeroId } from './types';

export type MusicTrackId = 'ensemble' | HeroId | BossId | 'vision' | `battle_${BossId}`;

export interface AudioTrackAsset {
  id: MusicTrackId;
  label: string;
  mood: string;
  filename: string;
  publicPath: string;
  category: 'title' | 'hero' | 'villain' | 'ally' | 'battle';
}

export const AUDIO_TRACK_ASSETS: Record<MusicTrackId, AudioTrackAsset> = {
  ensemble: {
    id: 'ensemble',
    label: 'Rift Protocol — Ensemble Theme',
    mood: 'Original orchestral superhero ensemble motif',
    filename: 'theme-ensemble.mp3',
    publicPath: '/assets/audio/theme-ensemble.mp3',
    category: 'title',
  },
  ironman: {
    id: 'ironman',
    label: 'Iron Man Theme',
    mood: 'Futuristic electronic orchestral hero motif',
    filename: 'theme-iron-man.mp3',
    publicPath: '/assets/audio/theme-iron-man.mp3',
    category: 'hero',
  },
  thor: {
    id: 'thor',
    label: 'Thor Theme',
    mood: 'Epic thunder orchestral motif',
    filename: 'theme-thor.mp3',
    publicPath: '/assets/audio/theme-thor.mp3',
    category: 'hero',
  },
  captain: {
    id: 'captain',
    label: 'Captain America Theme',
    mood: 'Heroic orchestral brass motif',
    filename: 'theme-captain-america.mp3',
    publicPath: '/assets/audio/theme-captain-america.mp3',
    category: 'hero',
  },
  loki: {
    id: 'loki',
    label: 'Loki Theme',
    mood: 'Mysterious magical villain motif',
    filename: 'theme-loki.mp3',
    publicPath: '/assets/audio/theme-loki.mp3',
    category: 'villain',
  },
  ultron: {
    id: 'ultron',
    label: 'Ultron Theme',
    mood: 'Dark mechanical industrial motif',
    filename: 'theme-ultron.mp3',
    publicPath: '/assets/audio/theme-ultron.mp3',
    category: 'villain',
  },
  thanos: {
    id: 'thanos',
    label: 'Thanos Theme',
    mood: 'Powerful cosmic orchestral motif',
    filename: 'theme-thanos.mp3',
    publicPath: '/assets/audio/theme-thanos.mp3',
    category: 'villain',
  },
  doom: {
    id: 'doom',
    label: 'Doctor Doom Theme',
    mood: 'Dark epic orchestral final boss motif',
    filename: 'theme-doctor-doom.mp3',
    publicPath: '/assets/audio/theme-doctor-doom.mp3',
    category: 'villain',
  },
  vision: {
    id: 'vision',
    label: 'Vision Theme',
    mood: 'Atmospheric futuristic heroic motif',
    filename: 'theme-vision.mp3',
    publicPath: '/assets/audio/theme-vision.mp3',
    category: 'ally',
  },
  battle_loki: {
    id: 'battle_loki',
    label: 'Battle — Multiverse Deck',
    mood: 'Driving mystic combat pulse',
    filename: 'battle-loki.mp3',
    publicPath: '/assets/audio/battle-loki.mp3',
    category: 'battle',
  },
  battle_ultron: {
    id: 'battle_ultron',
    label: 'Battle — Ruined Metro',
    mood: 'High-tension industrial combat pulse',
    filename: 'battle-ultron.mp3',
    publicPath: '/assets/audio/battle-ultron.mp3',
    category: 'battle',
  },
  battle_thanos: {
    id: 'battle_thanos',
    label: 'Battle — Titan Reach',
    mood: 'Heavy cosmic brass combat pulse',
    filename: 'battle-thanos.mp3',
    publicPath: '/assets/audio/battle-thanos.mp3',
    category: 'battle',
  },
  battle_doom: {
    id: 'battle_doom',
    label: 'Battle — Sovereign Throne',
    mood: 'Grand dark orchestral final battle',
    filename: 'battle-doom.mp3',
    publicPath: '/assets/audio/battle-doom.mp3',
    category: 'battle',
  },
};

export const CHARACTER_THEME_IDS: Array<'ensemble' | HeroId | BossId | 'vision'> = [
  'ensemble',
  'ironman',
  'thor',
  'captain',
  'loki',
  'ultron',
  'thanos',
  'doom',
  'vision',
];

export const AUDIO_SETTINGS_STORAGE_KEY = 'avengers_rush_audio_settings_v1';

export interface AudioSettings {
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
}
