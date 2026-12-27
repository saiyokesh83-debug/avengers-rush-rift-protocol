import { SkipForward } from 'lucide-react';
import { HEROES } from '../game/constants';
import type { HeroIntroSnapshot } from '../game/types';
import { HeroAbilityIcon } from './hud/HudPortraits';

interface HeroIntroOverlayProps {
  intro: HeroIntroSnapshot;
  onSkip: () => void;
}

export function HeroIntroOverlay({ intro, onSkip }: HeroIntroOverlayProps) {
  const hero = HEROES[intro.heroId];
  const progressPct = Math.max(0, Math.min(100, (intro.elapsed / Math.max(0.1, intro.duration)) * 100));
  const accent =
    intro.heroId === 'ironman'
      ? '#38bdf8'
      : intro.heroId === 'thor'
      ? '#67e8f9'
      : '#60a5fa';

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
      {/* Subtle top cinematic letterbox bar */}
      <div className="flex h-12 sm:h-14 w-full items-center justify-between bg-black/82 px-4 sm:px-8 border-b border-white/10">
        <span className="font-mono-num text-[11px] font-semibold tracking-widest text-slate-300 uppercase">
          {intro.showRoundBanner ? 'ROUND 1 INCOMING' : 'HERO INTRODUCTION'}
        </span>

        <button
          type="button"
          onClick={onSkip}
          className="pointer-events-auto hud-chamfer-sm flex items-center gap-1.5 border border-white/25 bg-white/10 hover:bg-white/20 px-3.5 py-1.5 font-display text-xs font-bold tracking-wider text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
        >
          <span>SKIP INTRO</span>
          <SkipForward className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Middle Showcase Content */}
      {intro.showRoundBanner ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="hud-angled-white px-7 py-2 font-display text-sm sm:text-base font-bold italic tracking-widest">
            ROUND 1
          </div>
          <h2 className="mt-3 font-display text-3xl sm:text-5xl md:text-6xl font-bold italic tracking-tight text-white hud-text-shadow">
            LOKI & CHITAURI
          </h2>
          <p className="mt-2 font-display text-xs sm:text-sm font-semibold tracking-widest text-emerald-300 hud-text-shadow uppercase">
            Multiverse Bifrost Deck · 270s Match Timer Begins
          </p>
        </div>
      ) : (
        <div className="flex flex-1 items-end justify-between p-6 sm:p-10">
          {/* Lower-Left Hero Title & Tagline */}
          <div className="max-w-lg">
            <div
              className="h-1 w-16 mb-3"
              style={{
                background: `linear-gradient(90deg, ${accent} 0%, transparent 100%)`,
              }}
            />
            <h1 className="font-display text-4xl sm:text-6xl font-bold italic tracking-tight text-white hud-text-shadow uppercase leading-none">
              {hero.name}
            </h1>
            <p
              className="mt-2 font-display text-sm sm:text-base font-bold tracking-[0.22em] hud-text-shadow uppercase"
              style={{ color: accent }}
            >
              {intro.tagline}
            </p>
          </div>

          {/* Lower-Right 3 Signature Ability Showcase Strip */}
          <div className="hidden md:flex flex-col gap-2 min-w-[260px]">
            {hero.abilities.map((ab, idx) => {
              const isActive = intro.activeAbilityIndex === idx;
              return (
                <div
                  key={ab.slot}
                  className={`hud-chamfer-sm flex items-center gap-3 px-3.5 py-2 border transition-all duration-200 ${
                    isActive
                      ? 'border-cyan-300/90 scale-[1.03]'
                      : 'border-white/12 opacity-60'
                  }`}
                  style={{
                    backgroundColor: isActive ? 'rgba(8, 18, 34, 0.88)' : 'rgba(6, 10, 18, 0.62)',
                    boxShadow: isActive ? `0 0 22px ${accent}55` : 'none',
                  }}
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center hud-chamfer-sm border border-white/15 bg-black/50"
                    style={{ color: isActive ? '#ffffff' : accent }}
                  >
                    <HeroAbilityIcon heroId={intro.heroId} slot={ab.slot} className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0 leading-tight">
                    <div className="font-display text-xs font-bold italic text-white truncate">
                      {ab.name}
                    </div>
                    <div className="text-[10.5px] text-slate-300 truncate">{ab.shortDesc}</div>
                  </div>
                  <span className="ml-auto font-mono-num text-[10px] font-bold text-slate-300">
                    {ab.key}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Subtle bottom cinematic letterbox bar + progress line */}
      <div className="relative flex h-11 sm:h-12 w-full items-center justify-between bg-black/82 px-4 sm:px-8 border-t border-white/10">
        <div
          className="pointer-events-none absolute top-0 left-0 h-[2px] transition-all duration-75"
          style={{ width: `${progressPct}%`, backgroundColor: accent }}
        />
        <span className="font-mono-num text-[10px] text-slate-400">
          {(() => {
            const filename =
              intro.heroId === 'ironman'
                ? 'iron-man.glb'
                : intro.heroId === 'thor'
                ? 'thor.glb'
                : 'captain-america.glb';
            return intro.isFallbackRig
              ? `Procedural animation (${filename} missing in public/assets/)`
              : `${filename} loaded`;
          })()}
        </span>
        <span className="font-mono-num text-[10px] text-slate-400 hidden sm:inline">
          Press Enter or Esc to skip
        </span>
      </div>
    </div>
  );
}
