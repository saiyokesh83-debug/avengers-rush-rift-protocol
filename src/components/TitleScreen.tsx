import { useEffect, useRef, useState } from 'react';
import {
  HelpCircle,
  LogOut,
  Music2,
  Play,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AudioStatusSnapshot, HeroId, OpeningSnapshot } from '../game/types';
import { HeroPortrait } from './hud/HudPortraits';

interface TitleScreenProps {
  screen: 'title' | 'mainMenu';
  muted: boolean;
  opening?: OpeningSnapshot;
  audio?: AudioStatusSnapshot;
  onContinueOrAdvance: () => void;
  onSkipOpening: () => void;
  onUnlockOpeningAudio: () => void;
  onStartGame: () => void;
  onOpenSettings: () => void;
  onExitToTitle: () => void;
  onToggleMute: () => void;
  onUiHover: () => void;
  onUiConfirm: () => void;
}

interface ComicPanelDef {
  heroId: HeroId;
  name: string;
  tagline: string;
  kicker: string;
  accent: string;
  border: string;
  bgGradient: string;
}

const COMIC_PANELS: ComicPanelDef[] = [
  {
    heroId: 'ironman',
    name: 'IRON MAN',
    tagline: 'REPULSOR OVERDRIVE · MARK LXXXV',
    kicker: 'UNIT 01',
    accent: '#f59e0b',
    border: '#ef4444',
    bgGradient: 'linear-gradient(135deg, #2b0909 0%, #450a0a 45%, #0c1f38 100%)',
  },
  {
    heroId: 'thor',
    name: 'THOR',
    tagline: 'GOD OF THUNDER · BIFROST STORM',
    kicker: 'UNIT 02',
    accent: '#38bdf8',
    border: '#67e8f9',
    bgGradient: 'linear-gradient(135deg, #061830 0%, #172554 48%, #3b0764 100%)',
  },
  {
    heroId: 'captain',
    name: 'CAPTAIN AMERICA',
    tagline: 'SHIELD OF JUSTICE · VIBRANIUM CORE',
    kicker: 'UNIT 03',
    accent: '#60a5fa',
    border: '#f87171',
    bgGradient: 'linear-gradient(135deg, #081c3e 0%, #1e3a8a 46%, #450a0a 100%)',
  },
];

const CONTROLS = [
  { key: 'WASD', action: 'Move hero & air steering' },
  { key: 'Mouse', action: 'Camera and aiming' },
  { key: 'Left Click', action: '3-hit combo / Air attack' },
  { key: 'Hold LMB', action: 'Heavy wind-up attack' },
  { key: 'Space', action: 'Jump' },
  { key: 'Shift', action: 'Dodge / dash' },
  { key: 'Right Click', action: 'Block & timed parry' },
  { key: 'E / Q / R', action: 'Special / Ultimate / Secondary' },
  { key: 'F', action: 'Vision Rift Link finisher (Final Round)' },
  { key: 'Escape', action: 'Pause match / skip intro' },
];

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  color: string;
}

export function TitleScreen({
  screen,
  muted,
  opening,
  audio,
  onContinueOrAdvance,
  onSkipOpening,
  onUnlockOpeningAudio,
  onStartGame,
  onOpenSettings,
  onExitToTitle,
  onToggleMute,
  onUiHover,
  onUiConfirm,
}: TitleScreenProps) {
  const [showGuide, setShowGuide] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stage = opening?.stage ?? 'hold';
  const elapsed = opening?.elapsed ?? 9;
  const panelIndex = Math.max(0, Math.min(2, opening?.panelIndex ?? 0));
  const activePanel = COMIC_PANELS[panelIndex];
  const blackFadeOpacity =
    screen === 'title' && elapsed < 0.45 ? Math.max(0, 1 - elapsed / 0.45) : 0;

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setShowGuide(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [showGuide]);

  // Ambient red, blue & gold glowing spark particles layered smoothly over the 3D scene
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const palette = ['#ef4444', '#38bdf8', '#f59e0b', '#fde68a', '#93c5fd'];
    const sparks: SparkParticle[] = Array.from({ length: 62 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 28,
      vy: -14 - Math.random() * 34,
      r: 0.9 + Math.random() * 2.1,
      alpha: 0.3 + Math.random() * 0.65,
      color: palette[Math.floor(Math.random() * palette.length)],
    }));

    let raf = 0;
    let last = performance.now();

    const draw = (dt: number) => {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.y < -12) {
          s.y = height + 12;
          s.x = Math.random() * width;
        }
        if (s.x < -12) s.x = width + 12;
        if (s.x > width + 12) s.x = -12;

        ctx.globalAlpha = s.alpha;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    draw(0);
    if (!prefersReduced) {
      const tick = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        draw(dt);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }

    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const handleOpenGuide = () => {
    onUiConfirm();
    setShowGuide(true);
  };

  const handleOpenSettingsClick = () => {
    onUiConfirm();
    onOpenSettings();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col justify-between overflow-hidden"
      onClick={screen === 'title' ? onContinueOrAdvance : undefined}
      role={screen === 'title' ? 'button' : undefined}
      tabIndex={screen === 'title' ? 0 : undefined}
      aria-label={screen === 'title' ? 'Opening sequence — click or press any key' : undefined}
    >
      {/* Subtle dark atmospheric vignette keeping the live 3D red/blue/gold multiverse portal front & center */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            screen === 'title' && stage === 'montage'
              ? 'radial-gradient(ellipse 80% 70% at 50% 50%, rgba(5, 6, 16, 0.72) 0%, rgba(2, 3, 8, 0.96) 100%)'
              : 'radial-gradient(ellipse 68% 64% at 50% 48%, rgba(4, 6, 16, 0.14) 0%, rgba(2, 4, 12, 0.76) 100%)',
          transition: 'background 650ms ease',
        }}
        aria-hidden="true"
      />

      {/* Scene 2 Multiverse Energy glowing ambient aura behind the live 3D portal */}
      {screen === 'title' && (stage === 'portal' || stage === 'logo' || stage === 'hold') && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              stage === 'portal'
                ? 'radial-gradient(circle at 38% 48%, rgba(239, 68, 68, 0.28) 0%, transparent 45%), radial-gradient(circle at 62% 52%, rgba(56, 189, 248, 0.3) 0%, transparent 45%), radial-gradient(circle at 50% 45%, rgba(245, 158, 11, 0.26) 0%, transparent 50%)'
                : 'radial-gradient(circle at 35% 50%, rgba(239, 68, 68, 0.18) 0%, transparent 46%), radial-gradient(circle at 65% 50%, rgba(56, 189, 248, 0.2) 0%, transparent 46%), radial-gradient(circle at 50% 48%, rgba(245, 158, 11, 0.16) 0%, transparent 52%)',
            transition: 'opacity 500ms ease',
          }}
          aria-hidden="true"
        />
      )}

      {/* Scene 3 Energy explosion impact flash */}
      {screen === 'title' && stage === 'logo' && (
        <div
          key="logo-impact-flash"
          className="opening-flash-boom pointer-events-none fixed inset-0 z-20"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, #fef08a 0%, rgba(56,189,248,0.55) 35%, rgba(239,68,68,0.35) 65%, transparent 100%)',
          }}
          aria-hidden="true"
        />
      )}

      {/* Opening fade-in from pure black */}
      {blackFadeOpacity > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 z-30 bg-black"
          style={{ opacity: blackFadeOpacity }}
          aria-hidden="true"
        />
      )}

      {/* Dynamic glowing red/blue/gold spark canvas */}
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />

      {/* Top utility bar */}
      <div
        className="relative z-40 flex items-center justify-between gap-4 px-5 py-4 sm:px-8 sm:py-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-[11px] font-mono-num text-slate-200/85 hud-text-shadow">
          {screen === 'mainMenu' && audio?.activeTrackLabel ? (
            <>
              <Music2 className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              <span className="truncate max-w-[260px]">{audio.activeTrackLabel}</span>
              <span className="hidden sm:inline text-white/40">·</span>
              <span className="hidden sm:inline text-white/60">
                {audio.activeTrackSource === 'file' ? 'External MP3' : 'Original Synth'}
              </span>
            </>
          ) : screen === 'title' && !opening?.audioUnlocked && !muted ? (
            <button
              type="button"
              onClick={onUnlockOpeningAudio}
              className="inline-flex items-center gap-1.5 rounded border border-amber-300/45 bg-black/60 px-2.5 py-1 text-[10.5px] font-bold tracking-wider text-amber-200 hover:bg-amber-400/20 transition-colors"
            >
              <Music2 className="h-3 w-3" />
              <span>ENABLE SOUND</span>
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {screen === 'title' && stage !== 'hold' && (
            <button
              type="button"
              onClick={onSkipOpening}
              className="hud-chamfer-sm inline-flex h-9 items-center gap-1.5 border border-white/30 bg-black/65 px-3.5 font-display text-xs font-bold uppercase tracking-wider text-white hover:border-amber-300 hover:text-amber-200 transition-colors"
            >
              <span>SKIP</span>
              <SkipForward className="h-3.5 w-3.5" />
            </button>
          )}
          {screen === 'mainMenu' && (
            <button
              type="button"
              onMouseEnter={onUiHover}
              onClick={handleOpenSettingsClick}
              aria-label="Audio settings"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-white/25 bg-[#070b18]/75 px-3 text-xs font-semibold tracking-wider text-slate-100 hover:border-sky-300/70 hover:text-white transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-sky-300" />
              <span className="hidden sm:inline">AUDIO</span>
            </button>
          )}
          <button
            type="button"
            onMouseEnter={onUiHover}
            onClick={() => {
              onUiConfirm();
              onToggleMute();
            }}
            aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/25 bg-[#070b18]/75 px-3 text-xs font-semibold tracking-wider text-slate-100 hover:border-sky-300/70 hover:text-white transition-colors whitespace-nowrap"
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-slate-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-amber-300" />
            )}
            <span className="hidden sm:inline">{muted ? 'SOUND OFF' : 'SOUND ON'}</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          SCENE 1: FAST-MOVING COMIC UNIVERSE MONTAGE (Iron Man, Thor, Cap)
         ===================================================================== */}
      {screen === 'title' && stage === 'montage' && (
        <div className="relative z-10 flex flex-1 items-center justify-center overflow-hidden px-4">
          {/* Background flipping angled comic strips for depth */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-25">
            <div className="comic-halftone grid grid-cols-3 gap-4 w-[120%] h-[80%] -skew-x-12 rotate-[-4deg]">
              <div className="border-2 border-red-500/50 bg-red-950/35" />
              <div className="border-2 border-sky-400/50 bg-blue-950/35" />
              <div className="border-2 border-amber-400/50 bg-amber-950/35" />
            </div>
          </div>

          {/* Primary Active Comic Hero Panel */}
          <div
            key={activePanel.heroId}
            className="comic-panel-anim relative flex w-full max-w-2xl overflow-hidden border-[3px] shadow-[0_24px_80px_rgba(0,0,0,0.9)]"
            style={{
              borderColor: activePanel.border,
              background: activePanel.bgGradient,
              boxShadow: `0 0 60px ${activePanel.accent}55, 0 24px 80px rgba(0,0,0,0.92)`,
            }}
          >
            {/* Comic halftone overlay + diagonal speed lines */}
            <div className="comic-halftone pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
            <div
              className="pointer-events-none absolute inset-0 opacity-30"
              style={{
                background:
                  'repeating-linear-gradient(-22deg, transparent 0px, transparent 18px, rgba(255,255,255,0.22) 19px, transparent 22px)',
              }}
              aria-hidden="true"
            />

            {/* Hero Portrait Frame */}
            <div className="relative w-[42%] sm:w-[44%] min-h-[240px] sm:min-h-[320px] shrink-0 overflow-hidden border-r-[3px] border-white/80 bg-[#050812]">
              <HeroPortrait heroId={activePanel.heroId} className="h-full w-full scale-[1.04]" />
            </div>

            {/* Dramatic Comic Typography Callout */}
            <div className="relative z-10 flex flex-1 flex-col justify-center px-5 py-6 sm:px-8 text-left">
              <span
                className="font-mono-num text-[11px] font-bold tracking-[0.3em] uppercase"
                style={{ color: activePanel.accent }}
              >
                {activePanel.kicker}
              </span>
              <h2 className="mt-1 font-display text-3xl sm:text-5xl font-bold italic uppercase tracking-tight text-white hud-text-shadow leading-[0.94]">
                {activePanel.name}
              </h2>
              <div
                className="mt-3 h-[3px] w-24"
                style={{ backgroundColor: activePanel.accent }}
              />
              <p className="mt-3 font-display text-xs sm:text-sm font-bold italic uppercase tracking-[0.18em] text-slate-100/95 hud-text-shadow">
                {activePanel.tagline}
              </p>
            </div>

            {/* Metallic comic corner notch accent */}
            <div
              className="pointer-events-none absolute top-0 right-0 h-10 w-10"
              style={{
                background: `linear-gradient(225deg, ${activePanel.accent} 0%, transparent 55%)`,
              }}
              aria-hidden="true"
            />
          </div>
        </div>
      )}

      {/* =====================================================================
          SCENE 2: MULTIVERSE ENERGY TRANSITION (Pure view of live 3D portal!)
         ===================================================================== */}
      {screen === 'title' && stage === 'portal' && (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-end pb-16 text-center pointer-events-none">
          <p className="font-display text-xs sm:text-sm font-bold italic uppercase tracking-[0.38em] text-amber-200 hud-text-shadow animate-pulse">
            The Multiverse Rift Opens
          </p>
        </div>
      )}

      {/* =====================================================================
          SCENE 3 & 4: METALLIC LOGO REVEAL + LIGHT SWEEP + PRESS ANY KEY
         ===================================================================== */}
      {screen === 'title' && (stage === 'logo' || stage === 'hold') && (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="logo-reveal-impact relative max-w-5xl overflow-hidden px-4 py-3">
            {/* Dramatic metallic light sweep gliding across the title */}
            <div
              className="logo-light-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.42) 50%, transparent 100%)',
              }}
              aria-hidden="true"
            />

            <h1
              className="font-display title-metallic text-5xl sm:text-7xl lg:text-[6.2rem] font-bold leading-[0.94] tracking-[0.08em]"
              style={{
                textWrap: 'balance',
                filter:
                  'drop-shadow(0 8px 28px rgba(0,0,0,0.95)) drop-shadow(0 0 32px rgba(245,158,11,0.38))',
              }}
            >
              AVENGERS RUSH
            </h1>

            <div className="mt-4 flex items-center justify-center gap-4">
              <span
                className="h-[2px] w-14 sm:w-28"
                style={{
                  background: 'linear-gradient(90deg, transparent, #ef4444, #f59e0b)',
                }}
              />
              <p className="font-display text-lg sm:text-2xl lg:text-3xl font-bold tracking-[0.38em] text-amber-200 hud-text-shadow whitespace-nowrap">
                RIFT PROTOCOL
              </p>
              <span
                className="h-[2px] w-14 sm:w-28"
                style={{
                  background: 'linear-gradient(90deg, #38bdf8, #6366f1, transparent)',
                }}
              />
            </div>
          </div>

          {stage === 'hold' && (
            <div className="press-prompt-pulse mt-12 flex flex-col items-center gap-1.5">
              <p className="font-display text-sm sm:text-lg font-bold tracking-[0.3em] text-white hud-text-shadow uppercase">
                Press Any Key to Continue
              </p>
              <span className="text-[11px] font-mono-num tracking-[0.14em] text-sky-200/85 hud-text-shadow">
                Click anywhere or press a key to open Main Menu
              </span>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          SCREEN 2: MAIN MENU (Live 3D portal spinning behind cleanly!)
         ===================================================================== */}
      {screen === 'mainMenu' && (
        <div
          className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 pb-8 text-center"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="max-w-3xl">
            <h1
              className="font-display title-metallic text-4xl sm:text-6xl lg:text-[4.6rem] font-bold leading-[0.95] tracking-[0.07em]"
              style={{ textWrap: 'balance' }}
            >
              AVENGERS RUSH
            </h1>
            <p className="mt-2 font-display text-sm sm:text-lg font-bold tracking-[0.36em] text-amber-200 hud-text-shadow">
              RIFT PROTOCOL
            </p>
          </div>

          <nav
            className="mt-8 sm:mt-10 flex w-full max-w-[300px] flex-col gap-3"
            aria-label="Main Menu"
          >
            <button
              type="button"
              onMouseEnter={onUiHover}
              onClick={onStartGame}
              className="hud-chamfer-sm group inline-flex h-13 w-full items-center justify-center gap-3 border border-amber-300/80 font-display text-base sm:text-lg font-bold tracking-[0.18em] text-white transition-all duration-150 hover:-translate-y-0.5 hover:border-sky-300 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              style={{
                background: 'linear-gradient(135deg, #b91c1c 0%, #1d4ed8 58%, #f59e0b 100%)',
                boxShadow:
                  '0 10px 30px rgba(245, 158, 11, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.35)',
              }}
            >
              <Play className="h-5 w-5 fill-current transition-transform duration-150 group-hover:translate-x-0.5" />
              <span>START GAME</span>
            </button>

            <button
              type="button"
              onMouseEnter={onUiHover}
              onClick={handleOpenGuide}
              className="hud-chamfer-sm inline-flex h-11 w-full items-center justify-center gap-2.5 border border-white/25 bg-[#070b18]/78 font-display text-sm font-bold tracking-[0.16em] text-slate-100 hover:border-sky-300/70 hover:bg-[#0e172f]/90 hover:text-white transition-colors"
            >
              <HelpCircle className="h-4 w-4 text-sky-300" />
              <span>HOW TO PLAY</span>
            </button>

            <button
              type="button"
              onMouseEnter={onUiHover}
              onClick={handleOpenSettingsClick}
              className="hud-chamfer-sm inline-flex h-11 w-full items-center justify-center gap-2.5 border border-white/25 bg-[#070b18]/78 font-display text-sm font-bold tracking-[0.16em] text-slate-100 hover:border-amber-300/70 hover:bg-[#0e172f]/90 hover:text-white transition-colors"
            >
              <SlidersHorizontal className="h-4 w-4 text-amber-300" />
              <span>SETTINGS</span>
            </button>

            <button
              type="button"
              onMouseEnter={onUiHover}
              onClick={() => {
                onUiConfirm();
                onExitToTitle();
              }}
              className="hud-chamfer-sm inline-flex h-10 w-full items-center justify-center gap-2 border border-white/15 bg-[#050812]/65 font-display text-xs font-bold tracking-[0.18em] text-slate-300 hover:border-rose-400/60 hover:text-rose-200 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>REPLAY INTRO / EXIT</span>
            </button>
          </nav>
        </div>
      )}

      {/* Minimal Bottom Cue */}
      <div
        className="relative z-10 pb-3 text-center text-[10.5px] font-mono-num tracking-[0.08em] text-slate-300/75 hud-text-shadow"
        onClick={(e) => e.stopPropagation()}
      >
        {screen === 'title'
          ? stage === 'hold'
            ? 'Replaceable soundtrack slot: public/assets/audio/theme-ensemble.mp3 (Synth active)'
            : 'No enemies or match timer active during opening'
          : 'Round 1 starts only after Hero Selection'}
      </div>

      {/* Dismissible How to Play Controls Guide */}
      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="how-to-play-title"
          onClick={(e) => {
            e.stopPropagation();
            setShowGuide(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="hud-chamfer-sm w-full max-w-md border border-sky-400/35 bg-[#090d1b]/95 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.8)]"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2
                id="how-to-play-title"
                className="font-display text-xl font-bold italic tracking-wider uppercase text-white"
              >
                How to Play
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close controls guide"
                className="flex h-9 w-9 items-center justify-center rounded border border-white/15 text-slate-300 hover:border-white/40 hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {CONTROLS.map((c) => (
                <div
                  key={c.key}
                  className="flex items-center justify-between gap-4 border-b border-white/6 pb-2 text-sm last:border-b-0 last:pb-0"
                >
                  <span className="font-mono-num font-bold text-sky-300 whitespace-nowrap">
                    {c.key}
                  </span>
                  <span className="text-right text-slate-200">{c.action}</span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 h-10 w-full rounded bg-sky-600 hover:bg-sky-500 font-display text-sm font-bold tracking-wider uppercase text-white transition-colors"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
