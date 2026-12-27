import { ArrowLeft, ChevronRight, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { HERO_ORDER, HEROES } from '../game/constants';
import type { HeroId, HudSnapshot } from '../game/types';
import { HeroAbilityIcon, HeroPortrait } from './hud/HudPortraits';

interface MenuOverlayProps {
  hud: HudSnapshot;
  onSelectHero: (id: HeroId) => void;
  onStartGame: () => void;
  onBackToMenu: () => void;
  onOpenSettings?: () => void;
  onToggleMute: () => void;
}

const HERO_THEME_ACCENT: Record<HeroId, { color: string; glow: string; ctaBg: string }> = {
  ironman: {
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.45)',
    ctaBg: 'linear-gradient(135deg, #dc2626 0%, #ea580c 55%, #f59e0b 100%)',
  },
  thor: {
    color: '#67e8f9',
    glow: 'rgba(103, 232, 249, 0.48)',
    ctaBg: 'linear-gradient(135deg, #0284c7 0%, #0891b2 55%, #22d3ee 100%)',
  },
  captain: {
    color: '#60a5fa',
    glow: 'rgba(96, 165, 250, 0.45)',
    ctaBg: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 52%, #dc2626 100%)',
  },
};

function StatMeter({ label, value, color }: { label: string; value: number; color: string }) {
  const filled = Math.round((Math.max(0, Math.min(100, value)) / 100) * 10);
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-12 font-display text-[10.5px] font-bold italic uppercase tracking-wider text-slate-300 hud-text-shadow">
        {label}
      </span>
      <div className="hud-skew flex flex-1 gap-[2.5px]">
        {Array.from({ length: 10 }).map((_, i) => (
          <div
            key={i}
            className="h-1.5 flex-1 border border-black/40 transition-colors duration-200"
            style={{
              backgroundColor: i < filled ? color : 'rgba(15, 23, 42, 0.58)',
              boxShadow: i < filled ? `0 0 6px ${color}66` : 'none',
            }}
          />
        ))}
      </div>
      <span className="w-6 text-right font-mono-num text-[10.5px] font-bold text-white hud-text-shadow">
        {value}
      </span>
    </div>
  );
}

export function MenuOverlay({
  hud,
  onSelectHero,
  onStartGame,
  onBackToMenu,
  onOpenSettings,
  onToggleMute,
}: MenuOverlayProps) {
  const selectedHero = HEROES[hud.heroId];
  const theme = HERO_THEME_ACCENT[hud.heroId];

  const missingFiles = hud.loading
    ? Object.values(hud.loading.statuses)
        .filter((s) => s.status !== 'glb')
        .map((s) => s.filename)
    : [];

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col overflow-hidden px-4 py-3 sm:px-6 sm:py-4 lg:px-8 lg:py-5">
      {/* Subtle left/right edge scrims so floating typography pops while center 3D hero stays crystal clear */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(5, 8, 18, 0.72) 0%, rgba(5, 8, 18, 0.14) 26%, rgba(5, 8, 18, 0.0) 50%, rgba(5, 8, 18, 0.28) 68%, rgba(5, 8, 18, 0.86) 100%), linear-gradient(180deg, rgba(5, 8, 18, 0.72) 0%, transparent 18%, transparent 84%, rgba(5, 8, 18, 0.72) 100%)',
        }}
        aria-hidden="true"
      />

      {/* TOP BAR: Strictly reserved row — ROUND 1 & SELECT HERO on the LEFT, Audio controls on the RIGHT */}
      <header className="relative z-20 flex shrink-0 items-center justify-between gap-4 pb-2 sm:pb-3">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5 min-w-0">
          <button
            type="button"
            onClick={onBackToMenu}
            aria-label="Back to main menu"
            className="pointer-events-auto hud-chamfer-sm flex h-9 items-center gap-1.5 border border-white/20 bg-black/65 px-3 text-xs font-display font-bold uppercase tracking-wider text-slate-100 hover:border-cyan-300/70 hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Main Menu</span>
          </button>

          <div className="hud-angled-white px-4 py-1 sm:px-5 shrink-0">
            <span className="font-display text-xs sm:text-sm font-bold italic uppercase tracking-wider text-slate-950 whitespace-nowrap">
              Select Hero
            </span>
          </div>

          <div className="hud-angled-dark pl-3 pr-5 py-1 flex items-center gap-2 font-mono-num text-[11px] font-bold tracking-wider hud-text-shadow whitespace-nowrap shrink-0">
            <span className="text-emerald-300">ROUND 1</span>
            <span className="text-white/40">·</span>
            <span className="text-white">LOKI & CHITAURI</span>
            <span className="text-white/40">·</span>
            <span className="text-cyan-200">270s</span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Audio settings"
              title="Audio settings"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white/90 hover:bg-black/80 hover:text-cyan-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            title={hud.muted ? 'Unmute' : 'Mute'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white/90 hover:bg-black/80 hover:text-cyan-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            {hud.muted ? (
              <VolumeX className="h-4 w-4 text-orange-300" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* MIDDLE: Strictly bounded between top bar & footer — zero upward overflow ever */}
      <div className="relative z-10 flex flex-1 min-h-0 flex-col lg:flex-row items-stretch lg:items-center justify-end lg:justify-between gap-3 sm:gap-5 py-1 overflow-hidden">
        {/* LEFT: Dramatic Floating Portrait Roster */}
        <div className="pointer-events-auto flex lg:flex-col justify-center gap-2 sm:gap-3 shrink-0 order-2 lg:order-1 max-h-full overflow-y-auto subtle-scroll pr-0.5">
          {HERO_ORDER.map((id) => {
            const h = HEROES[id];
            const hTheme = HERO_THEME_ACCENT[id];
            const active = hud.heroId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectHero(id)}
                className={`group relative flex items-center gap-2.5 overflow-hidden hud-chamfer-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 shrink-0 ${
                  active
                    ? 'scale-[1.02] lg:translate-x-1.5'
                    : 'opacity-72 hover:opacity-100 hover:lg:translate-x-1'
                }`}
                style={{
                  width: 'clamp(108px, 27vw, 232px)',
                  backgroundColor: active ? 'rgba(9, 16, 32, 0.9)' : 'rgba(6, 10, 20, 0.65)',
                  border: active ? `1.5px solid ${hTheme.color}` : '1px solid rgba(255,255,255,0.16)',
                  boxShadow: active ? `0 0 20px ${hTheme.glow}` : '0 8px 20px rgba(0,0,0,0.45)',
                }}
              >
                <div className="relative h-14 w-14 sm:h-16 sm:w-16 lg:h-[76px] lg:w-[76px] shrink-0 overflow-hidden bg-[#060912]">
                  <HeroPortrait
                    heroId={id}
                    className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                  />
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: active
                        ? 'linear-gradient(90deg, transparent 55%, rgba(9,16,32,0.88) 100%)'
                        : 'linear-gradient(90deg, transparent 45%, rgba(6,10,20,0.72) 100%)',
                    }}
                  />
                </div>

                <div className="hidden lg:flex flex-col items-start pr-3 text-left min-w-0">
                  <span
                    className="font-display text-sm font-bold italic uppercase tracking-wide truncate w-full"
                    style={{ color: active ? '#ffffff' : '#cbd5e1' }}
                  >
                    {h.name}
                  </span>
                  <span
                    className="mt-0.5 text-[10px] font-mono-num font-semibold truncate w-full"
                    style={{ color: active ? hTheme.color : 'rgba(148,163,184,0.85)' }}
                  >
                    HP {h.maxHp} · {h.statPower} PWR
                  </span>
                </div>

                <div className="flex lg:hidden flex-col items-start pr-2 text-left min-w-0">
                  <span className="font-display text-[11px] font-bold italic uppercase text-white truncate max-w-[82px]">
                    {h.name.replace('Captain ', 'Cap ')}
                  </span>
                  <span className="text-[9.5px] font-mono-num text-cyan-200/80">
                    {h.maxHp} HP
                  </span>
                </div>

                <span
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] transition-opacity duration-200"
                  style={{
                    backgroundColor: hTheme.color,
                    opacity: active ? 1 : 0,
                  }}
                />
              </button>
            );
          })}
        </div>

        {/* RIGHT: Clean Floating Hero Dossier — compact, bounded, scrollable on short screens */}
        <div className="pointer-events-auto hidden sm:flex flex-col gap-2.5 lg:gap-3 w-full max-w-[320px] lg:max-w-[348px] ml-auto order-1 lg:order-2 max-h-full overflow-y-auto subtle-scroll pr-1 hud-text-shadow">
          {/* Name & Title */}
          <div>
            <p
              className="font-display text-[11px] font-bold italic uppercase tracking-[0.22em]"
              style={{ color: theme.color }}
            >
              {selectedHero.title}
            </p>
            <h1 className="mt-0.5 font-display text-2xl sm:text-3xl lg:text-4xl font-bold italic uppercase tracking-tight text-white leading-tight">
              {selectedHero.name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 font-mono-num text-[11px] font-bold text-slate-200">
              <span>HP {selectedHero.maxHp}</span>
              <span className="text-white/35">·</span>
              <span className="text-cyan-300">ENERGY {selectedHero.maxEnergy}</span>
              <span className="text-white/35">·</span>
              <span>{selectedHero.blockName}</span>
            </div>
          </div>

          {/* Segmented Stat Bars */}
          <div className="space-y-1 border-y border-white/15 py-2">
            <StatMeter label="Power" value={selectedHero.statPower} color="#fb923c" />
            <StatMeter label="Speed" value={selectedHero.statSpeed} color="#38bdf8" />
            <StatMeter label="Armor" value={selectedHero.statArmor} color="#4ade80" />
          </div>

          {/* Signature Abilities (E, Q, R) */}
          <div className="space-y-1.5">
            {selectedHero.abilities.map((ab) => {
              const isUlt = ab.slot === 'q';
              return (
                <div key={ab.slot} className="flex items-center gap-2.5 py-0.5">
                  <div
                    className="flex h-9 w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-full border-2 bg-black/60 backdrop-blur-sm"
                    style={{
                      borderColor: isUlt ? '#facc15' : theme.color,
                      color: isUlt ? '#fde047' : theme.color,
                      boxShadow: isUlt ? '0 0 12px rgba(250,204,21,0.35)' : `0 0 10px ${theme.glow}`,
                    }}
                  >
                    <HeroAbilityIcon heroId={hud.heroId} slot={ab.slot} className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="flex items-center gap-1.5">
                      <span className="hud-keycap px-1.5 py-[1px] font-mono-num text-[9.5px] font-bold">
                        {ab.key}
                      </span>
                      <span className="font-display text-[13px] font-bold italic text-white truncate">
                        {ab.name}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-slate-300 truncate">{ab.shortDesc}</p>
                  </div>
                  <span className="font-mono-num text-[10px] text-cyan-200/85 shrink-0">
                    {ab.cooldown}s
                  </span>
                </div>
              );
            })}
          </div>

          {/* Primary Confirm CTA */}
          <button
            type="button"
            onClick={onStartGame}
            className="hud-chamfer-sm group mt-1 flex h-11 lg:h-12 w-full shrink-0 items-center justify-center gap-2 px-5 font-display text-sm lg:text-base font-bold italic uppercase tracking-[0.14em] text-white transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            style={{
              background: theme.ctaBg,
              boxShadow: `0 8px 24px ${theme.glow}, inset 0 1px 0 rgba(255,255,255,0.35)`,
            }}
          >
            <span>Play as {selectedHero.name}</span>
            <ChevronRight className="h-4.5 w-4.5 transition-transform duration-150 group-hover:translate-x-1" />
          </button>
        </div>
      </div>

      {/* BOTTOM BAR: Mobile Confirm CTA + quiet transparent asset status */}
      <footer className="relative z-20 flex shrink-0 flex-col sm:flex-row items-center justify-between gap-2 pt-2">
        <button
          type="button"
          onClick={onStartGame}
          className="pointer-events-auto sm:hidden hud-chamfer-sm flex h-11 w-full items-center justify-center gap-2 px-5 font-display text-sm font-bold italic uppercase tracking-[0.14em] text-white"
          style={{ background: theme.ctaBg }}
        >
          <span>Play as {selectedHero.name}</span>
          <ChevronRight className="h-4 w-4" />
        </button>

        <span
          className="font-mono-num text-[10px] text-white/50 truncate max-w-full"
          title={
            missingFiles.length > 0
              ? `Missing GLBs in public/assets/: ${missingFiles.join(', ')}`
              : 'All GLB assets loaded'
          }
        >
          {hud.loading && hud.loading.glbLoadedCount > 0
            ? `${hud.loading.glbLoadedCount}/8 GLB · ${hud.loading.fallbackCount} Fallback`
            : '0/8 GLB · Procedural Fallback Rigs'}
        </span>

        <span className="hidden sm:inline font-mono-num text-[10px] text-white/60 hud-text-shadow">
          LMB Combo · Hold Heavy · Space Jump · Shift Dodge · RMB Parry
        </span>
      </footer>
    </div>
  );
}
