import { Music2, Volume2, VolumeX, X } from 'lucide-react';
import { AUDIO_TRACK_ASSETS, CHARACTER_THEME_IDS } from '../game/audioAssets';
import type { AudioStatusSnapshot } from '../game/types';

interface AudioSettingsModalProps {
  audio: AudioStatusSnapshot;
  onClose: () => void;
  onToggleMute: () => void;
  onMusicVolume: (v: number) => void;
  onSfxVolume: (v: number) => void;
}

export function AudioSettingsModal({
  audio,
  onClose,
  onToggleMute,
  onMusicVolume,
  onSfxVolume,
}: AudioSettingsModalProps) {
  const musicPct = Math.round(audio.musicVolume * 100);
  const sfxPct = Math.round(audio.sfxVolume * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Audio Settings"
      onClick={onClose}
    >
      <div
        className="hud-chamfer-sm w-full max-w-md border border-cyan-400/45 bg-[#080d1a]/95 p-5 text-white shadow-[0_18px_50px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Music2 className="h-4.5 w-4.5 text-cyan-300" />
            <h2 className="font-display text-lg font-bold italic uppercase tracking-wider">
              Audio Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audio settings"
            className="rounded-full p-1 text-white/70 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Master Mute */}
          <div className="flex items-center justify-between">
            <span className="font-display text-sm font-semibold uppercase tracking-wide text-slate-200">
              Master Audio
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              className={`inline-flex items-center gap-2 rounded border px-3 py-1 font-mono-num text-xs font-bold transition-colors ${
                audio.muted
                  ? 'border-orange-400/60 bg-orange-500/20 text-orange-200'
                  : 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
              }`}
            >
              {audio.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span>{audio.muted ? 'MUTED' : 'ON'}</span>
            </button>
          </div>

          {/* Music Bus Volume */}
          <div>
            <div className="flex items-center justify-between text-xs font-mono-num mb-1.5">
              <span className="font-display font-semibold uppercase tracking-wide text-slate-200">
                Music Volume
              </span>
              <span className="text-cyan-300 font-bold">{musicPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={musicPct}
              onChange={(e) => onMusicVolume(Number(e.target.value) / 100)}
              aria-label="Music volume"
              className="h-1.5 w-full cursor-pointer accent-cyan-400"
            />
          </div>

          {/* SFX Bus Volume */}
          <div>
            <div className="flex items-center justify-between text-xs font-mono-num mb-1.5">
              <span className="font-display font-semibold uppercase tracking-wide text-slate-200">
                Sound Effects Volume
              </span>
              <span className="text-amber-300 font-bold">{sfxPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={sfxPct}
              onChange={(e) => onSfxVolume(Number(e.target.value) / 100)}
              aria-label="Sound effects volume"
              className="h-1.5 w-full cursor-pointer accent-amber-400"
            />
          </div>

          {/* Active Track & Transparent Asset Status */}
          <div className="rounded border border-white/10 bg-black/40 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/60">Active Theme</span>
              <span className="font-display font-bold italic text-white">
                {audio.activeTrackLabel ?? 'Silent (Menu)'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 font-mono-num text-[11px]">
              <span className="text-white/60">Soundtrack Source</span>
              <span className={audio.externalLoadedCount > 0 ? 'text-emerald-300' : 'text-amber-300'}>
                {audio.externalLoadedCount}/{audio.externalTotalCount} MP3s ·{' '}
                {audio.activeTrackSource === 'file' ? 'External File' : 'Original Web Audio Synth'}
              </span>
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-white/50">
              All themes are original procedural Web Audio arrangements (zero copyrighted tracks).
              Optional custom MP3 overrides go in <code className="text-cyan-200/80">public/assets/audio/</code>:
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {CHARACTER_THEME_IDS.map((id) => (
                <span
                  key={id}
                  className="rounded bg-white/5 px-1.5 py-0.5 font-mono-num text-[9.5px] text-white/65"
                >
                  {AUDIO_TRACK_ASSETS[id].filename}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
