import {
  AUDIO_SETTINGS_STORAGE_KEY,
  AUDIO_TRACK_ASSETS,
  CHARACTER_THEME_IDS,
  type AudioSettings,
  type MusicTrackId,
} from './audioAssets';
import type { AudioStatusSnapshot, BossId } from './types';

function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_SETTINGS_STORAGE_KEY);
    if (!raw) return { musicVolume: 0.7, sfxVolume: 0.85, muted: false };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      musicVolume:
        typeof parsed.musicVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.musicVolume))
          : 0.7,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.sfxVolume))
          : 0.85,
      muted: !!parsed.muted,
    };
  } catch {
    return { musicVolume: 0.7, sfxVolume: 0.85, muted: false };
  }
}

function saveAudioSettings(settings: AudioSettings): void {
  try {
    localStorage.setItem(AUDIO_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Multi-bus procedural Web Audio engine with modular external MP3 support.
 * Uses strictly original compositions and synthesized SFX.
 * Enforces a single active music theme at a time with smooth fade transitions.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;

  private settings: AudioSettings = loadAudioSettings();

  // Single active music track management (zero overlap)
  private musicTimer: number | null = null;
  private musicStep = 0;
  private activeTrackId: MusicTrackId | null = null;
  private activeTrackSource: 'file' | 'synth' | 'none' = 'none';
  private activeAudioEl: HTMLAudioElement | null = null;
  private activeTrackGain: GainNode | null = null;
  private externalAvailability = new Map<MusicTrackId, boolean>();
  private fadeTimer: number | null = null;

  public isMuted(): boolean {
    return this.settings.muted;
  }

  public getMusicVolume(): number {
    return this.settings.musicVolume;
  }

  public getSfxVolume(): number {
    return this.settings.sfxVolume;
  }

  public getStatus(): AudioStatusSnapshot {
    let loadedCount = 0;
    this.externalAvailability.forEach((avail, key) => {
      if (avail && CHARACTER_THEME_IDS.includes(key as (typeof CHARACTER_THEME_IDS)[number])) {
        loadedCount += 1;
      }
    });
    return {
      musicVolume: this.settings.musicVolume,
      sfxVolume: this.settings.sfxVolume,
      muted: this.settings.muted,
      activeTrackLabel: this.activeTrackId ? AUDIO_TRACK_ASSETS[this.activeTrackId].label : null,
      activeTrackSource: this.activeTrackSource,
      externalLoadedCount: loadedCount,
      externalTotalCount: CHARACTER_THEME_IDS.length,
    };
  }

  public setMuted(m: boolean): void {
    this.settings.muted = m;
    saveAudioSettings(this.settings);
    this.applyBusVolumes(0.08);
  }

  public toggleMute(): boolean {
    this.setMuted(!this.settings.muted);
    return this.settings.muted;
  }

  public setMusicVolume(v: number): void {
    this.settings.musicVolume = Math.max(0, Math.min(1, v));
    saveAudioSettings(this.settings);
    this.applyBusVolumes(0.06);
  }

  public setSfxVolume(v: number): void {
    this.settings.sfxVolume = Math.max(0, Math.min(1, v));
    saveAudioSettings(this.settings);
    this.applyBusVolumes(0.06);
  }

  private applyBusVolumes(rampSec = 0.08): void {
    const musicTarget = this.settings.muted ? 0 : this.settings.musicVolume;
    const sfxTarget = this.settings.muted ? 0 : this.settings.sfxVolume;

    if (this.ctx && this.musicBus && this.sfxBus) {
      const now = this.ctx.currentTime;
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setTargetAtTime(musicTarget, now, Math.max(0.015, rampSec * 0.4));
      this.sfxBus.gain.cancelScheduledValues(now);
      this.sfxBus.gain.setTargetAtTime(sfxTarget, now, Math.max(0.015, rampSec * 0.4));
    }

    if (this.activeAudioEl) {
      this.activeAudioEl.volume = musicTarget;
    }
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.musicBus = this.ctx.createGain();
        this.sfxBus = this.ctx.createGain();
        this.musicBus.gain.value = this.settings.muted ? 0 : this.settings.musicVolume;
        this.sfxBus.gain.value = this.settings.muted ? 0 : this.settings.sfxVolume;
        this.musicBus.connect(this.ctx.destination);
        this.sfxBus.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private getSfxOut(): { ctx: AudioContext; out: AudioNode } | null {
    if (this.settings.muted || this.settings.sfxVolume <= 0.001) return null;
    if (!this.ctx || !this.sfxBus || this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, out: this.sfxBus };
  }

  private getMusicOut(): { ctx: AudioContext; out: AudioNode } | null {
    if (!this.ctx || !this.musicBus || this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, out: this.musicBus };
  }

  /**
   * Probes public/assets/audio once per track without throwing console errors if missing.
   */
  private async probeExternalTrack(trackId: MusicTrackId): Promise<boolean> {
    if (this.externalAvailability.has(trackId)) {
      return this.externalAvailability.get(trackId)!;
    }
    const asset = AUDIO_TRACK_ASSETS[trackId];
    try {
      const res = await fetch(asset.publicPath, { method: 'HEAD' });
      const contentType = res.headers.get('content-type') || '';
      const ok = res.ok && contentType.startsWith('audio/');
      this.externalAvailability.set(trackId, ok);
      return ok;
    } catch {
      this.externalAvailability.set(trackId, false);
      return false;
    }
  }

  /**
   * Plays an original theme exclusively — stops any previous theme cleanly with smooth fade.
   */
  public playTheme(trackId: MusicTrackId, fadeInMs = 350): void {
    if (this.activeTrackId === trackId && (this.musicTimer !== null || this.activeAudioEl)) {
      return;
    }
    this.stopMusicImmediate();
    this.activeTrackId = trackId;
    this.musicStep = 0;

    // Immediately start procedural theme fallback so audio stays synced on frame 0
    this.startSynthTheme(trackId, fadeInMs);

    // Check asynchronously if user supplied a real external stereo MP3 for this track
    void this.probeExternalTrack(trackId).then((available) => {
      if (!available || this.activeTrackId !== trackId) return;
      if (this.settings.muted) return;
      const asset = AUDIO_TRACK_ASSETS[trackId];
      try {
        const el = new Audio(asset.publicPath);
        el.loop = true;
        el.volume = 0;
        el.play()
          .then(() => {
            if (this.activeTrackId !== trackId) {
              el.pause();
              return;
            }
            // Swap cleanly from synth fallback to external file
            this.stopSynthTimerOnly();
            this.activeAudioEl = el;
            this.activeTrackSource = 'file';
            const target = this.settings.muted ? 0 : this.settings.musicVolume;
            el.volume = target;
          })
          .catch(() => {
            // Keep synth fallback active seamlessly
          });
      } catch {
        // Keep synth fallback active seamlessly
      }
    });
  }

  public startMusic(stage: BossId): void {
    this.playTheme(`battle_${stage}`, 480);
  }

  public setMusicStage(stage: BossId): void {
    this.playTheme(`battle_${stage}`, 480);
  }

  private stopSynthTimerOnly(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.activeTrackGain && this.ctx) {
      const g = this.activeTrackGain;
      const now = this.ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0.0001, now, 0.05);
      window.setTimeout(() => {
        try {
          g.disconnect();
        } catch {
          // ignore
        }
      }, 220);
      this.activeTrackGain = null;
    }
  }

  private stopMusicImmediate(): void {
    if (this.fadeTimer !== null) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
    this.stopSynthTimerOnly();
    if (this.activeAudioEl) {
      try {
        this.activeAudioEl.pause();
        this.activeAudioEl.currentTime = 0;
      } catch {
        // ignore
      }
      this.activeAudioEl = null;
    }
    this.activeTrackId = null;
    this.activeTrackSource = 'none';
  }

  public stopMusic(fadeOutMs = 260): void {
    if (this.fadeTimer !== null) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (fadeOutMs <= 0) {
      this.stopMusicImmediate();
      return;
    }
    if (this.activeTrackGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.activeTrackGain.gain.cancelScheduledValues(now);
      this.activeTrackGain.gain.linearRampToValueAtTime(0.0001, now + fadeOutMs / 1000);
    }
    if (this.activeAudioEl) {
      this.activeAudioEl.volume = 0;
    }
    this.fadeTimer = window.setTimeout(() => {
      this.stopMusicImmediate();
    }, fadeOutMs + 20);
  }

  private startSynthTheme(trackId: MusicTrackId, fadeInMs: number): void {
    const m = this.getMusicOut();
    if (!m) {
      this.activeTrackSource = 'none';
      return;
    }
    const { ctx, out } = m;
    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    trackGain.gain.linearRampToValueAtTime(1.0, ctx.currentTime + Math.max(0.08, fadeInMs / 1000));
    trackGain.connect(out);
    this.activeTrackGain = trackGain;
    this.activeTrackSource = 'synth';

    // Distinct tempo, key, timbre & rhythmic feel for EVERY character & battle track
    const config: Record<
      MusicTrackId,
      {
        bpmMs: number;
        bass: number[];
        lead: number[];
        bassWave: OscillatorType;
        leadWave: OscillatorType;
        cutoff: number;
        bassVol: number;
        leadVol: number;
        padFreq?: number;
        percussion?: 'metal' | 'timpani' | 'snare' | 'pulse' | 'none';
      }
    > = {
      // 0. Opening / Main Menu — original orchestral superhero ensemble theme (C minor heroic rise to Eb/G brass lift)
      ensemble: {
        bpmMs: 265,
        bass: [65.41, 65.41, 77.78, 98.0, 87.31, 98.0, 116.54, 98.0],
        lead: [261.63, 392.0, 311.13, 392.0, 523.25, 466.16, 392.0, 311.13],
        bassWave: 'sawtooth',
        leadWave: 'triangle',
        cutoff: 1080,
        bassVol: 0.064,
        leadVol: 0.044,
        padFreq: 130.81,
        percussion: 'timpani',
      },
      // 1. Iron Man — futuristic electronic orchestral hero theme (E minor -> G bright)
      ironman: {
        bpmMs: 225,
        bass: [164.81, 164.81, 196.0, 164.81, 220.0, 196.0, 146.83, 196.0],
        lead: [329.63, 493.88, 392.0, 659.25, 587.33, 493.88, 392.0, 440.0],
        bassWave: 'sawtooth',
        leadWave: 'triangle',
        cutoff: 1200,
        bassVol: 0.048,
        leadVol: 0.036,
        padFreq: 164.81,
        percussion: 'pulse',
      },
      // 2. Thor — epic thunder orchestral theme (D minor resonant fifths)
      thor: {
        bpmMs: 270,
        bass: [73.42, 73.42, 110.0, 73.42, 87.31, 110.0, 98.0, 73.42],
        lead: [293.66, 440.0, 349.23, 440.0, 523.25, 440.0, 392.0, 293.66],
        bassWave: 'sawtooth',
        leadWave: 'sawtooth',
        cutoff: 720,
        bassVol: 0.068,
        leadVol: 0.032,
        padFreq: 146.83,
        percussion: 'timpani',
      },
      // 3. Captain America — heroic orchestral brass theme (F major fanfare)
      captain: {
        bpmMs: 255,
        bass: [87.31, 130.81, 87.31, 130.81, 110.0, 130.81, 116.54, 130.81],
        lead: [349.23, 440.0, 523.25, 698.46, 523.25, 440.0, 587.33, 523.25],
        bassWave: 'sawtooth',
        leadWave: 'triangle',
        cutoff: 980,
        bassVol: 0.056,
        leadVol: 0.042,
        padFreq: 174.61,
        percussion: 'snare',
      },
      // 4. Loki — mysterious magical villain theme (D harmonic minor chromatic celesta)
      loki: {
        bpmMs: 295,
        bass: [146.83, 138.59, 146.83, 155.56, 146.83, 130.81, 110.0, 138.59],
        lead: [587.33, 554.37, 440.0, 466.16, 554.37, 698.46, 554.37, 440.0],
        bassWave: 'triangle',
        leadWave: 'sine',
        cutoff: 640,
        bassVol: 0.046,
        leadVol: 0.032,
        padFreq: 146.83,
        percussion: 'none',
      },
      // 5. Ultron — dark mechanical industrial theme (A Phrygian cold metal)
      ultron: {
        bpmMs: 240,
        bass: [110.0, 116.54, 110.0, 110.0, 103.83, 116.54, 110.0, 82.41],
        lead: [220.0, 233.08, 329.63, 220.0, 233.08, 311.13, 220.0, 207.65],
        bassWave: 'square',
        leadWave: 'sawtooth',
        cutoff: 1350,
        bassVol: 0.042,
        leadVol: 0.025,
        percussion: 'metal',
      },
      // 6. Thanos — powerful cosmic orchestral theme (G minor monumental swells)
      thanos: {
        bpmMs: 345,
        bass: [98.0, 98.0, 73.42, 98.0, 103.83, 98.0, 87.31, 65.41],
        lead: [196.0, 293.66, 233.08, 311.13, 293.66, 233.08, 196.0, 261.63],
        bassWave: 'sawtooth',
        leadWave: 'sawtooth',
        cutoff: 580,
        bassVol: 0.072,
        leadVol: 0.03,
        padFreq: 98.0,
        percussion: 'timpani',
      },
      // 7. Doctor Doom — dark epic orchestral final boss theme (C minor cathedral organ + brass)
      doom: {
        bpmMs: 310,
        bass: [65.41, 65.41, 77.78, 65.41, 73.42, 65.41, 58.27, 61.74],
        lead: [261.63, 311.13, 392.0, 369.99, 311.13, 261.63, 246.94, 311.13],
        bassWave: 'sawtooth',
        leadWave: 'sawtooth',
        cutoff: 820,
        bassVol: 0.078,
        leadVol: 0.038,
        padFreq: 130.81,
        percussion: 'timpani',
      },
      // 8. Vision — atmospheric futuristic heroic theme (A major / ethereal mind gem)
      vision: {
        bpmMs: 320,
        bass: [110.0, 138.59, 164.81, 146.83, 110.0, 164.81, 185.0, 164.81],
        lead: [440.0, 554.37, 659.25, 880.0, 659.25, 554.37, 739.99, 659.25],
        bassWave: 'sine',
        leadWave: 'sine',
        cutoff: 1600,
        bassVol: 0.044,
        leadVol: 0.028,
        padFreq: 220.0,
        percussion: 'none',
      },
      // Battle loop variants (keep steady energetic background groove without overwhelming SFX)
      battle_loki: {
        bpmMs: 265,
        bass: [146.83, 146.83, 174.61, 146.83, 130.81, 146.83, 196.0, 174.61],
        lead: [293.66, 349.23, 293.66, 440.0, 293.66, 329.63, 392.0, 349.23],
        bassWave: 'sawtooth',
        leadWave: 'triangle',
        cutoff: 440,
        bassVol: 0.036,
        leadVol: 0.017,
        percussion: 'pulse',
      },
      battle_ultron: {
        bpmMs: 230,
        bass: [110.0, 110.0, 164.81, 110.0, 123.47, 110.0, 155.56, 146.83],
        lead: [220.0, 233.08, 220.0, 329.63, 220.0, 246.94, 311.13, 293.66],
        bassWave: 'sawtooth',
        leadWave: 'square',
        cutoff: 520,
        bassVol: 0.036,
        leadVol: 0.013,
        percussion: 'metal',
      },
      battle_thanos: {
        bpmMs: 270,
        bass: [98.0, 98.0, 146.83, 130.81, 98.0, 116.54, 146.83, 130.81],
        lead: [196.0, 233.08, 293.66, 261.63, 196.0, 233.08, 293.66, 261.63],
        bassWave: 'sawtooth',
        leadWave: 'triangle',
        cutoff: 420,
        bassVol: 0.044,
        leadVol: 0.018,
        percussion: 'timpani',
      },
      battle_doom: {
        bpmMs: 245,
        bass: [65.41, 77.78, 98.0, 130.81, 65.41, 87.31, 103.83, 146.83],
        lead: [261.63, 311.13, 392.0, 311.13, 261.63, 349.23, 415.3, 392.0],
        bassWave: 'sawtooth',
        leadWave: 'triangle',
        cutoff: 560,
        bassVol: 0.046,
        leadVol: 0.02,
        padFreq: 130.81,
        percussion: 'timpani',
      },
    };

    const cfg = config[trackId];

    const playStep = () => {
      if (!this.ctx || !this.activeTrackGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const idx = this.musicStep % cfg.bass.length;
      const bassFreq = cfg.bass[idx];
      const leadFreq = cfg.lead[idx];

      // Bass voice
      const bass = this.ctx.createOscillator();
      const bassFilter = this.ctx.createBiquadFilter();
      const bassGain = this.ctx.createGain();
      bass.type = cfg.bassWave;
      bass.frequency.setValueAtTime(bassFreq, now);
      bassFilter.type = 'lowpass';
      bassFilter.frequency.setValueAtTime(cfg.cutoff, now);
      bassGain.gain.setValueAtTime(0.001, now);
      bassGain.gain.linearRampToValueAtTime(cfg.bassVol, now + 0.018);
      bassGain.gain.exponentialRampToValueAtTime(0.0008, now + cfg.bpmMs / 1000 * 0.94);
      bass.connect(bassFilter);
      bassFilter.connect(bassGain);
      bassGain.connect(this.activeTrackGain);
      bass.start(now);
      bass.stop(now + cfg.bpmMs / 1000);

      // Lead / melodic motif voice
      if (this.musicStep % 2 === 0 || trackId === 'ironman' || trackId === 'loki' || trackId === 'vision') {
        const lead = this.ctx.createOscillator();
        const leadGain = this.ctx.createGain();
        lead.type = cfg.leadWave;
        lead.frequency.setValueAtTime(leadFreq, now);
        leadGain.gain.setValueAtTime(0.001, now);
        leadGain.gain.linearRampToValueAtTime(cfg.leadVol, now + 0.024);
        leadGain.gain.exponentialRampToValueAtTime(0.0008, now + cfg.bpmMs / 1000 * 0.92);
        lead.connect(leadGain);
        leadGain.connect(this.activeTrackGain);
        lead.start(now);
        lead.stop(now + cfg.bpmMs / 1000);
      }

      // Atmospheric sustained orchestral pad chord every 8 beats
      if (cfg.padFreq && this.musicStep % 8 === 0) {
        const pad = this.ctx.createOscillator();
        const padFilter = this.ctx.createBiquadFilter();
        const padGain = this.ctx.createGain();
        pad.type = trackId === 'vision' ? 'sine' : 'triangle';
        pad.frequency.setValueAtTime(cfg.padFreq, now);
        padFilter.type = 'lowpass';
        padFilter.frequency.setValueAtTime(480, now);
        const padDur = (cfg.bpmMs / 1000) * 7.8;
        padGain.gain.setValueAtTime(0.001, now);
        padGain.gain.linearRampToValueAtTime(0.028, now + 0.25);
        padGain.gain.exponentialRampToValueAtTime(0.0008, now + padDur);
        pad.connect(padFilter);
        padFilter.connect(padGain);
        padGain.connect(this.activeTrackGain);
        pad.start(now);
        pad.stop(now + padDur + 0.05);
      }

      // Character percussion pulse
      if (cfg.percussion === 'timpani' && this.musicStep % 4 === 0) {
        const drum = this.ctx.createOscillator();
        const dGain = this.ctx.createGain();
        drum.type = 'sine';
        drum.frequency.setValueAtTime(105, now);
        drum.frequency.exponentialRampToValueAtTime(38, now + 0.22);
        dGain.gain.setValueAtTime(0.095, now);
        dGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
        drum.connect(dGain);
        dGain.connect(this.activeTrackGain);
        drum.start(now);
        drum.stop(now + 0.25);
      } else if (cfg.percussion === 'metal' && this.musicStep % 2 === 1) {
        const clink = this.ctx.createOscillator();
        const cGain = this.ctx.createGain();
        clink.type = 'square';
        clink.frequency.setValueAtTime(940, now);
        clink.frequency.exponentialRampToValueAtTime(420, now + 0.05);
        cGain.gain.setValueAtTime(0.018, now);
        cGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);
        clink.connect(cGain);
        cGain.connect(this.activeTrackGain);
        clink.start(now);
        clink.stop(now + 0.07);
      } else if (cfg.percussion === 'snare' && this.musicStep % 4 === 2) {
        const sn = this.ctx.createOscillator();
        const sGain = this.ctx.createGain();
        sn.type = 'triangle';
        sn.frequency.setValueAtTime(240, now);
        sn.frequency.exponentialRampToValueAtTime(90, now + 0.08);
        sGain.gain.setValueAtTime(0.042, now);
        sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
        sn.connect(sGain);
        sGain.connect(this.activeTrackGain);
        sn.start(now);
        sn.stop(now + 0.1);
      } else if (cfg.percussion === 'pulse' && this.musicStep % 4 === 0) {
        const kick = this.ctx.createOscillator();
        const kGain = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(135, now);
        kick.frequency.exponentialRampToValueAtTime(46, now + 0.11);
        kGain.gain.setValueAtTime(0.06, now);
        kGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.12);
        kick.connect(kGain);
        kGain.connect(this.activeTrackGain);
        kick.start(now);
        kick.stop(now + 0.13);
      }

      this.musicStep = (this.musicStep + 1) % 64;
    };

    playStep();
    this.musicTimer = window.setInterval(playStep, cfg.bpmMs);
  }

  // --- Combat & Cinematic SFX (all routed through sfxBus) ---

  public playAttack(hero: 'ironman' | 'thor' | 'captain'): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(out);
    if (hero === 'ironman') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.14);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    } else if (hero === 'thor') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.19);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    } else {
      osc.type = 'square';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.05);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.14);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    }
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playHit(heavy = false): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(heavy ? 185 : 290, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + (heavy ? 0.2 : 0.09));
    gain.gain.setValueAtTime(heavy ? 0.13 : 0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.21 : 0.1));
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playMeleeSwing(step: number): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = step === 3 ? 280 : step === 2 ? 360 : 420;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + (step === 3 ? 0.16 : 0.11));
    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (step === 3 ? 0.17 : 0.12));
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playMeleeHit(heavy = false): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const punch = ctx.createOscillator();
    const pGain = ctx.createGain();
    punch.type = heavy ? 'sawtooth' : 'square';
    punch.frequency.setValueAtTime(heavy ? 160 : 230, now);
    punch.frequency.exponentialRampToValueAtTime(42, now + (heavy ? 0.22 : 0.11));
    pGain.gain.setValueAtTime(heavy ? 0.17 : 0.095, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.24 : 0.12));
    punch.connect(pGain);
    pGain.connect(out);
    punch.start(now);
    punch.stop(now + 0.25);

    const crack = ctx.createOscillator();
    const cGain = ctx.createGain();
    crack.type = 'triangle';
    crack.frequency.setValueAtTime(heavy ? 920 : 1240, now);
    crack.frequency.exponentialRampToValueAtTime(280, now + 0.06);
    cGain.gain.setValueAtTime(heavy ? 0.09 : 0.045, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    crack.connect(cGain);
    cGain.connect(out);
    crack.start(now);
    crack.stop(now + 0.08);
  }

  public playWhiff(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.08);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playHeavyWindup(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.34);
    gain.gain.setValueAtTime(0.02, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.28);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.37);
  }

  public playBlock(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.1);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playParry(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [987.77, 1479.98, 2093.0].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + 0.28);
      gain.gain.setValueAtTime(i === 0 ? 0.14 : 0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.32);
    });
  }

  public playAbility(slot: 'q' | 'e' | 'r'): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const base = slot === 'q' ? 320 : slot === 'e' ? 220 : 140;
    const top = slot === 'q' ? 920 : slot === 'e' ? 700 : 1240;
    const dur = slot === 'r' ? 0.55 : 0.28;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = slot === 'r' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(top, now + dur * 0.45);
    osc.frequency.exponentialRampToValueAtTime(base * 0.5, now + dur);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(slot === 'r' ? 0.14 : 0.1, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playDodge(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.16);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playBossTelegraph(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.linearRampToValueAtTime(155, now + 0.28);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playBossSlam(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.42);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  public playCombo(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.05);
      gain.gain.setValueAtTime(0.09, now + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.05 + 0.34);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.36);
    });
  }

  public playShieldBreak(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [880, 620, 410, 180].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, now + i * 0.04);
      osc.frequency.exponentialRampToValueAtTime(f * 0.45, now + i * 0.04 + 0.25);
      gain.gain.setValueAtTime(0.08, now + i * 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.26);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + i * 0.04);
      osc.stop(now + i * 0.04 + 0.28);
    });
  }

  public playVictory(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.11);
      gain.gain.setValueAtTime(0.11, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.65);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.68);
    });
  }

  public playDefeat(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [293.66, 261.63, 220, 146.83].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now + i * 0.14);
      gain.gain.setValueAtTime(0.08, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.52);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.55);
    });
  }

  public playPerfectDodge(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.035);
      gain.gain.setValueAtTime(0.09, now + i * 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.035 + 0.28);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + i * 0.035);
      osc.stop(now + i * 0.035 + 0.3);
    });
  }

  public playMinionKill(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.22);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playStageClear(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [329.63, 392, 493.88, 659.25, 783.99].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.075);
      gain.gain.setValueAtTime(0.1, now + i * 0.075);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.075 + 0.5);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.52);
    });
  }

  public playUiChime(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playUiHover(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.045);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.028, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playUiConfirm(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [392.0, 523.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.042;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.055, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.24);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  public playJump(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.13);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playLand(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playTeleport(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.24);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playCloneBreak(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [740, 520, 310].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.03);
      osc.frequency.exponentialRampToValueAtTime(f * 0.5, now + i * 0.03 + 0.16);
      gain.gain.setValueAtTime(0.07, now + i * 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.03 + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + i * 0.03);
      osc.stop(now + i * 0.03 + 0.19);
    });
  }

  public playRagePhase(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [110, 146.83, 196].forEach((f) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.78, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, now + 0.45);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.07, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.68);
    });
  }

  public playHealthBooster(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.075;
      osc.frequency.setValueAtTime(f * 0.94, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.09);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public playDamageBooster(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [196.0, 293.66, 392.0, 587.33].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = i < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.8, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.18, now + 0.16);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.48);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(700, now);
      filter.frequency.exponentialRampToValueAtTime(2400, now + 0.18);
      filter.frequency.exponentialRampToValueAtTime(900, now + 0.5);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(i < 2 ? 0.065 : 0.08, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.54);
    });
  }

  public playRiftLinkFinisher(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [130.81, 196.0, 261.63, 392.0, 523.25, 659.25, 1046.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.85, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.22);
      osc.frequency.exponentialRampToValueAtTime(f * 1.02, now + 1.05);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(i < 2 ? 0.07 : 0.055, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 1.2);
    });
  }

  // --- Hero & Villain Cinematic Intro SFX ---

  public playIntroThruster(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.5);
    osc.frequency.exponentialRampToValueAtTime(110, now + 1.45);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.6);
    filter.frequency.exponentialRampToValueAtTime(320, now + 1.45);
    filter.Q.value = 1.6;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 1.55);
  }

  public playIntroLanding(hero: 'ironman' | 'thor' | 'captain'): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(hero === 'thor' ? 150 : 120, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.55);
    sGain.gain.setValueAtTime(hero === 'captain' ? 0.14 : 0.24, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    sub.connect(sGain);
    sGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.6);
    if (hero === 'ironman') {
      const clang = ctx.createOscillator();
      const cGain = ctx.createGain();
      clang.type = 'square';
      clang.frequency.setValueAtTime(420, now);
      clang.frequency.exponentialRampToValueAtTime(140, now + 0.18);
      cGain.gain.setValueAtTime(0.06, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      clang.connect(cGain);
      cGain.connect(out);
      clang.start(now);
      clang.stop(now + 0.22);
    }
  }

  public playIntroPowerUp(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [220, 329.63, 440, 659.25].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.72, now + i * 0.04);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.35 + i * 0.05);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.055, now + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + i * 0.04);
      osc.stop(now + 0.9);
    });
  }

  public playIntroThunder(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 1.15);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.9);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 1.1);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);

    const crack = ctx.createOscillator();
    const cGain = ctx.createGain();
    crack.type = 'sawtooth';
    crack.frequency.setValueAtTime(640, now);
    crack.frequency.exponentialRampToValueAtTime(68, now + 0.28);
    cGain.gain.setValueAtTime(0.08, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    crack.connect(cGain);
    cGain.connect(out);
    crack.start(now);
    crack.stop(now + 0.32);
  }

  public playIntroShieldSpin(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.24);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.56);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  public playIntroShieldCatch(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [740, 1480, 2217].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.99, now + 0.42);
      gain.gain.setValueAtTime(i === 0 ? 0.12 : 0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.48);
    });
  }

  public playIntroRoundBanner(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [110, 164.81, 220].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(360, now);
      filter.frequency.exponentialRampToValueAtTime(1400, now + 0.25);
      filter.frequency.exponentialRampToValueAtTime(420, now + 1.15);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.08 : 0.055, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 1.3);
    });
  }

  public playHeavyMetallicFootstep(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.36);
    sGain.gain.setValueAtTime(0.28, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    sub.connect(sGain);
    sGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.4);

    // Metallic armor plate clank
    const clank = ctx.createOscillator();
    const cGain = ctx.createGain();
    clank.type = 'square';
    clank.frequency.setValueAtTime(310, now);
    clank.frequency.exponentialRampToValueAtTime(125, now + 0.11);
    cGain.gain.setValueAtTime(0.065, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    clank.connect(cGain);
    cGain.connect(out);
    clank.start(now);
    clank.stop(now + 0.14);
  }

  public playMultiversePortalOpen(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [95, 190, 285].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.55, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.45, now + 0.9);
      osc.frequency.exponentialRampToValueAtTime(f, now + 1.65);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(260, now);
      filter.frequency.exponentialRampToValueAtTime(1400, now + 0.8);
      filter.frequency.exponentialRampToValueAtTime(420, now + 1.65);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.11 : 0.06, now + 0.3);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.75);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 1.8);
    });
  }

  public playDoomShieldActivate(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [329.63, 493.88, 659.25, 987.77].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 0.85, now + i * 0.04);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.25 + i * 0.04);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.075, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + i * 0.04);
      osc.stop(now + 1.0);
    });
  }

  public playDoomClimaxChord(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    // Deep epic C minor orchestral organ/brass climax hit
    [65.41, 130.81, 155.56, 196.0, 261.63, 311.13].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = i < 3 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, now);
      filter.frequency.exponentialRampToValueAtTime(2100, now + 0.22);
      filter.frequency.exponentialRampToValueAtTime(520, now + 1.8);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(i < 2 ? 0.11 : 0.065, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 1.95);
    });
  }

  public playMechanicalActivation(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [220, 440, 880].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const t = now + i * 0.18;
      osc.frequency.setValueAtTime(f * 0.5, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.14);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playCosmicGauntletCharge(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [146.83, 220, 293.66, 440, 587.33].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(f * 0.7, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.08, now + 0.75);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.055, now + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 1.3);
    });
  }

  public playVisionEntry(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.07, t + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 1.0);
    });
  }

  public isUnlocked(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  public playComicPanelFlip(accentIndex = 0): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;

    // Fast metallic kinetic swoosh
    const bufSize = Math.floor(ctx.sampleRate * 0.22);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.36));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq = 520 + accentIndex * 180;
    filter.frequency.setValueAtTime(baseFreq * 2.2, now);
    filter.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, now + 0.18);
    filter.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.14, now + 0.025);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    noise.start(now);

    // Subtle heroic brass snap
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    const note = accentIndex === 0 ? 196.0 : accentIndex === 1 ? 220.0 : 261.63;
    osc.frequency.setValueAtTime(note, now);
    osc.frequency.exponentialRampToValueAtTime(note * 0.5, now + 0.28);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 680;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.3);
    osc.connect(lp);
    lp.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playOpeningRiser(durationSec = 2.1): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;

    // Swelling orchestral strings + rising sub tension
    [130.81, 196.0, 261.63, 392.0].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.85, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.02, now + durationSec);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240, now);
      lp.frequency.exponentialRampToValueAtTime(1600, now + durationSec);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.048, now + durationSec * 0.92);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec + 0.12);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + durationSec + 0.18);
    });
  }

  public playLogoExplosion(): void {
    const s = this.getSfxOut();
    if (!s) return;
    const { ctx, out } = s;
    const now = ctx.currentTime;

    // Deep sub-bass boom
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.9);
    subGain.gain.setValueAtTime(0.28, now);
    subGain.gain.exponentialRampToValueAtTime(0.0008, now + 1.15);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 1.2);

    // Radiant superhero brass & string power chord (C major/open fifth fanfare)
    [130.81, 196.0, 261.63, 329.63, 392.0, 523.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = i < 3 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, now);
      lp.frequency.exponentialRampToValueAtTime(620, now + 1.8);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.056, now + 0.045);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 2.1);
      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 2.2);
    });
  }
}

export const soundEngine = new SoundEngine();
