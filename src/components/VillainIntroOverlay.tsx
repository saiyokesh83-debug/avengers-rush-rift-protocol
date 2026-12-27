import { FastForward, Music2 } from 'lucide-react';
import { AUDIO_TRACK_ASSETS } from '../game/audioAssets';
import type { AudioStatusSnapshot, VillainIntroSnapshot } from '../game/types';

interface VillainIntroOverlayProps {
  intro: VillainIntroSnapshot;
  audio?: AudioStatusSnapshot;
  onSkip: () => void;
}

const BOSS_ACCENTS: Record<VillainIntroSnapshot['bossId'], { primary: string; glow: string; glb: string }> = {
  loki: {
    primary: '#34d399',
    glow: 'rgba(16, 185, 129, 0.45)',
    glb: 'loki.glb',
  },
  ultron: {
    primary: '#fb7185',
    glow: 'rgba(239, 68, 68, 0.45)',
    glb: 'ultron.glb',
  },
  thanos: {
    primary: '#c084fc',
    glow: 'rgba(168, 85, 247, 0.45)',
    glb: 'thanos.glb',
  },
  doom: {
    primary: '#4ade80',
    glow: 'rgba(34, 197, 94, 0.5)',
    glb: 'doctor-doom.glb',
  },
};

export function VillainIntroOverlay({ intro, audio, onSkip }: VillainIntroOverlayProps) {
  const accent = BOSS_ACCENTS[intro.bossId];
  const progress = Math.max(0, Math.min(1, intro.elapsed / Math.max(0.1, intro.duration)));
  const isDoom = intro.bossId === 'doom';
  const expectedAudio = intro.showVisionBanner
    ? AUDIO_TRACK_ASSETS.vision.filename
    : AUDIO_TRACK_ASSETS[intro.bossId].filename;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between overflow-hidden">
      {/* Fade-to-dark curtain (used for Doctor Doom's dramatic opening) */}
      {intro.fadeDarkness > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 bg-[#020308]"
          style={{ opacity: Math.min(1, intro.fadeDarkness) }}
          aria-hidden="true"
        />
      )}

      {/* Subtle cinematic top letterbox bar */}
      <div className="relative z-10 flex items-center justify-between bg-gradient-to-b from-black/85 via-black/55 to-transparent px-5 pt-4 pb-8">
        <div className="flex flex-col gap-1">
          <div className="hud-angled-white inline-flex items-center gap-2 pl-3 pr-6 py-1">
            <span className="font-display text-xs sm:text-sm font-bold italic tracking-wider uppercase text-slate-950">
              {isDoom ? 'FINAL ROUND' : `ROUND ${intro.roundNumber}`}
            </span>
          </div>
          {audio?.activeTrackLabel && (
            <div className="flex items-center gap-1.5 pl-1 text-[10px] font-mono-num text-cyan-200/85 hud-text-shadow">
              <Music2 className="h-3 w-3 text-cyan-300" />
              <span>{audio.activeTrackLabel}</span>
              <span className="text-white/45">·</span>
              <span className="text-white/65">
                {audio.activeTrackSource === 'file' ? 'External MP3' : 'Original Synth'}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onSkip}
          className="pointer-events-auto hud-chamfer-sm inline-flex items-center gap-2 border border-white/40 bg-black/60 px-4 py-1.5 font-display text-xs font-bold italic tracking-wider text-white hover:border-cyan-300 hover:bg-cyan-500/20 hover:text-cyan-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
        >
          <span>SKIP INTRO</span>
          <FastForward className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Center / lower cinematic title cards */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-end px-4 pb-10 text-center">
        {intro.showTitleCard && (
          <div
            className="max-w-3xl"
            style={{
              textShadow: `0 4px 28px ${accent.glow}, 0 2px 10px rgba(0,0,0,0.95)`,
            }}
          >
            <h1
              className={`font-display font-bold italic uppercase tracking-[0.14em] text-white ${
                isDoom ? 'text-4xl sm:text-6xl md:text-7xl' : 'text-4xl sm:text-6xl'
              }`}
              style={{ color: isDoom ? '#f0fdf4' : '#ffffff' }}
            >
              {intro.title}
            </h1>
            <div
              className="mx-auto mt-2 h-[2px] w-48 sm:w-72"
              style={{
                background: `linear-gradient(90deg, transparent, ${accent.primary}, transparent)`,
                boxShadow: `0 0 14px ${accent.glow}`,
              }}
            />
            <p
              className={`mt-2.5 font-display font-bold italic uppercase tracking-[0.22em] ${
                isDoom ? 'text-sm sm:text-xl text-emerald-300' : 'text-xs sm:text-base text-slate-200'
              }`}
            >
              {intro.subtitle}
            </p>
          </div>
        )}

        {intro.showVisionBanner && (
          <div className="mt-4 max-w-xl hud-text-shadow">
            <div className="inline-flex items-center gap-2 border-y border-cyan-300/60 bg-black/45 px-6 py-1.5 backdrop-blur-sm">
              <span className="h-2 w-2 rounded-full bg-yellow-300 shadow-[0_0_8px_#fde047]" />
              <span className="font-display text-sm sm:text-lg font-bold italic uppercase tracking-[0.2em] text-cyan-200">
                Vision Joins the Battle
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom letterbox progress & transparent asset fallback note */}
      <div className="relative z-10 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-5 pt-6 pb-4">
        <div className="h-[3px] w-full overflow-hidden bg-white/15">
          <div
            className="h-full transition-all duration-75"
            style={{
              width: `${Math.round(progress * 100)}%`,
              background: accent.primary,
              boxShadow: `0 0 10px ${accent.glow}`,
            }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[10px] font-mono-num text-white/55">
          <span>
            {intro.isFallbackRig
              ? `Procedural fallback rig (${accent.glb} not present)`
              : `GLB rig: ${accent.glb}`}
          </span>
          <span>
            {audio?.activeTrackSource === 'file'
              ? `Loaded: /assets/audio/${expectedAudio}`
              : `Synth fallback (/assets/audio/${expectedAudio} not added)`}
          </span>
        </div>
      </div>
    </div>
  );
}
