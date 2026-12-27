import {
  ArrowUp,
  Check,
  Flame,
  Hammer,
  HeartPulse,
  HelpCircle,
  Link2,
  Pause,
  Shield,
  SlidersHorizontal,
  Swords,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { BOSSES, HEROES } from '../game/constants';
import type { AbilitySlot, HudSnapshot } from '../game/types';
import { HeroAbilityIcon, HeroPortrait, VillainCrest, VisionPortrait } from './hud/HudPortraits';

interface GameHUDProps {
  hud: HudSnapshot;
  onAbilityTrigger: (slot: AbilitySlot) => void;
  onBlockChange: (held: boolean) => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onOpenAudioSettings?: () => void;
  onDismissTutorial: () => void;
  onToggleTutorial: () => void;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * Clean floating segmented health bar inspired by kinetic hero-action shooters (no heavy outer box).
 */
function SegmentedHealthBar({
  pct,
  segments = 20,
  color,
  emptyColor = 'rgba(15, 23, 42, 0.56)',
  heightClass = 'h-3.5',
}: {
  pct: number;
  segments?: number;
  color: string;
  emptyColor?: string;
  heightClass?: string;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className={`hud-skew flex w-full gap-[2.5px] ${heightClass}`} aria-hidden="true">
      {Array.from({ length: segments }).map((_, i) => {
        const segStart = (i / segments) * 100;
        const segEnd = ((i + 1) / segments) * 100;
        const fill =
          clamped >= segEnd
            ? 100
            : clamped <= segStart
            ? 0
            : ((clamped - segStart) / (segEnd - segStart)) * 100;
        return (
          <div
            key={i}
            className="relative flex-1 overflow-hidden border border-black/45"
            style={{ backgroundColor: emptyColor }}
          >
            {fill > 0 && (
              <div
                className="h-full transition-all duration-75"
                style={{
                  width: `${fill}%`,
                  background: color,
                  boxShadow: fill > 80 ? `0 0 8px ${color}66` : 'none',
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Original borderless floating glyph button with animated circular cooldown sweep.
 */
function FloatingActionGlyph({
  label,
  keyHint,
  accent,
  size = 'md',
  cooldown,
  maxCooldown,
  energyCost = 0,
  currentEnergy = 100,
  active = false,
  progressOverride,
  showName = false,
  starburst = false,
  onClick,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  icon,
}: {
  label: string;
  keyHint: string;
  accent: string;
  size?: 'sm' | 'md' | 'lg';
  cooldown: number;
  maxCooldown: number;
  energyCost?: number;
  currentEnergy?: number;
  active?: boolean;
  progressOverride?: number;
  showName?: boolean;
  starburst?: boolean;
  onClick?: () => void;
  onPointerDown?: () => void;
  onPointerUp?: () => void;
  onPointerLeave?: () => void;
  icon: React.ReactNode;
}) {
  const dim = size === 'lg' ? 84 : size === 'md' ? 60 : 40;
  const r = dim / 2 - (size === 'sm' ? 3 : 4);
  const circumference = 2 * Math.PI * r;
  const ratio =
    progressOverride !== undefined
      ? Math.max(0, Math.min(1, progressOverride))
      : maxCooldown > 0
      ? Math.max(0, Math.min(1, cooldown / maxCooldown))
      : 0;
  const dashOffset = circumference * (1 - ratio);
  const insufficientEnergy = energyCost > 0 && currentEnergy < energyCost;
  const onCd = cooldown > 0.05;
  const ready = !onCd && !insufficientEnergy;

  if (starburst) {
    return (
      <div className="flex flex-col items-center gap-0.5">
        <button
          type="button"
          onClick={onClick}
          aria-label={`${label} (${keyHint})`}
          title={`${label} [${keyHint}]${energyCost > 0 ? ` · ${energyCost} Energy` : ''}`}
          className={`group relative flex items-center justify-center transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300 ${
            ready ? 'hud-star-pulse' : ''
          }`}
          style={{ width: dim, height: dim }}
        >
          {/* Original angular double-diamond starburst frame */}
          <svg
            viewBox="0 0 80 80"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <polygon
              points="40,3 50,24 75,18 59,39 77,58 50,55 40,77 30,55 3,58 21,39 5,18 30,24"
              fill={ready ? 'rgba(250, 204, 21, 0.22)' : 'rgba(15, 23, 42, 0.48)'}
              stroke={ready ? accent : 'rgba(226, 232, 240, 0.38)'}
              strokeWidth={ready ? '3.2' : '2'}
              strokeLinejoin="miter"
            />
            <polygon
              points="40,12 49,31 68,28 54,42 63,60 40,51 17,60 26,42 12,28 31,31"
              fill={ready ? 'rgba(253, 224, 71, 0.92)' : 'rgba(15, 23, 42, 0.52)'}
              stroke={ready ? '#fef9c3' : 'rgba(148, 163, 184, 0.25)'}
              strokeWidth="1.2"
            />
          </svg>

          {/* Animated cooldown ring overlay while charging/cooling */}
          {ratio > 0 && (
            <svg
              width={dim}
              height={dim}
              className="pointer-events-none absolute inset-0 -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx={dim / 2}
                cy={dim / 2}
                r={dim / 2 - 9}
                fill="none"
                stroke={accent}
                strokeWidth={3}
                strokeDasharray={2 * Math.PI * (dim / 2 - 9)}
                strokeDashoffset={2 * Math.PI * (dim / 2 - 9) * (1 - ratio)}
                strokeLinecap="round"
                style={{ transition: 'stroke-dashoffset 80ms linear' }}
              />
            </svg>
          )}

          <span
            className={`relative z-10 flex items-center justify-center transition-transform duration-150 ${
              ready ? 'text-slate-950 group-hover:scale-110' : 'text-slate-200/80'
            }`}
          >
            {onCd ? (
              <span className="font-mono-num text-base font-bold text-white hud-text-shadow">
                {cooldown.toFixed(1)}
              </span>
            ) : (
              icon
            )}
          </span>
        </button>

        <div className="flex flex-col items-center gap-0.5 leading-none">
          <span className="hud-keycap px-2 py-[2px] font-mono-num text-[11px] font-bold">
            {keyHint}
          </span>
          {showName && (
            <span className="font-display text-[11px] font-bold italic text-white hud-text-shadow whitespace-nowrap">
              {label}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-0.5">
      <button
        type="button"
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        aria-label={`${label} (${keyHint})`}
        title={`${label} [${keyHint}]${energyCost > 0 ? ` · ${energyCost} Energy` : ''}`}
        className="group relative flex items-center justify-center rounded-full transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
        style={{
          width: dim,
          height: dim,
          backgroundColor: active
            ? `${accent}33`
            : ready
            ? 'rgba(6, 10, 18, 0.36)'
            : 'rgba(6, 10, 18, 0.62)',
          backdropFilter: 'blur(4px)',
        }}
      >
        <svg
          width={dim}
          height={dim}
          className="pointer-events-none absolute inset-0 -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke={active ? accent : 'rgba(255, 255, 255, 0.28)'}
            strokeWidth={active ? 3 : size === 'sm' ? 1.5 : 2.2}
          />
          {ratio > 0 && (
            <circle
              cx={dim / 2}
              cy={dim / 2}
              r={r}
              fill="none"
              stroke={progressOverride !== undefined ? '#facc15' : accent}
              strokeWidth={size === 'sm' ? 2.8 : 3.6}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 80ms linear' }}
            />
          )}
        </svg>

        <span
          className={`relative z-10 flex items-center justify-center transition-transform duration-150 ${
            ready ? 'opacity-100 group-hover:scale-110' : 'opacity-50'
          }`}
          style={{
            color: insufficientEnergy && !onCd ? '#94a3b8' : active ? '#ffffff' : accent,
            filter: ready ? 'drop-shadow(0 2px 6px rgba(0,0,0,0.95))' : 'none',
          }}
        >
          {onCd ? (
            <span
              className={`font-mono-num font-bold text-white hud-text-shadow ${
                size === 'sm' ? 'text-[11px]' : 'text-sm'
              }`}
            >
              {cooldown.toFixed(1)}
            </span>
          ) : (
            icon
          )}
        </span>

        {energyCost > 0 && (
          <span
            className={`pointer-events-none absolute -top-1.5 -right-1 font-mono-num font-bold text-cyan-200 hud-text-shadow ${
              size === 'sm' ? 'text-[9px]' : 'text-[11px]'
            }`}
          >
            {energyCost}
          </span>
        )}
      </button>

      <div className="flex flex-col items-center leading-none gap-0.5">
        <span
          className={`hud-keycap font-mono-num font-bold whitespace-nowrap ${
            size === 'sm' ? 'px-1 py-[1px] text-[8.5px]' : 'px-1.5 py-[1.5px] text-[10.5px]'
          }`}
        >
          {keyHint}
        </span>
        {showName && (
          <span className="max-w-[96px] truncate font-display text-[10.5px] font-bold italic text-slate-100 hud-text-shadow">
            {label}
          </span>
        )}
      </div>
    </div>
  );
}

export function GameHUD({
  hud,
  onAbilityTrigger,
  onBlockChange,
  onTogglePause,
  onToggleMute,
  onOpenAudioSettings,
  onDismissTutorial,
  onToggleTutorial,
}: GameHUDProps) {
  const hero = HEROES[hud.heroId];
  const boss = BOSSES[hud.bossId];

  const bossPct = Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100));
  const shieldPct =
    hud.bossMaxShield > 0
      ? Math.max(0, Math.min(100, (hud.bossShield / Math.max(1, hud.bossMaxShield)) * 100))
      : 0;
  const playerHpPct = Math.max(0, Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100));
  const energyPct = Math.max(
    0,
    Math.min(100, (hud.playerEnergy / Math.max(1, hud.playerMaxEnergy)) * 100)
  );
  const visionPct = Math.max(0, Math.min(100, (hud.visionHp / Math.max(1, hud.visionMaxHp)) * 100));
  const teamworkPct = Math.max(
    0,
    Math.min(100, (hud.teamworkMeter / Math.max(1, hud.teamworkMax)) * 100)
  );

  const lowTime = hud.timer <= 30;
  const lowHp = playerHpPct < 30;
  const midHp = playerHpPct >= 30 && playerHpPct < 60;
  const nextBoss = hud.transitionTargetBoss ? BOSSES[hud.transitionTargetBoss] : null;
  const isFinalRound = hud.activeRound === 4;

  // Accurate enemy count strictly from current round state (no future round leaks)
  const bossAliveCount = hud.bossHp > 0 ? 1 : 0;
  const totalMinionsRemaining =
    hud.requiredEnemiesTotal > 0
      ? Math.max(hud.enemiesRemaining, hud.requiredEnemiesTotal - hud.roundMinionsDefeated)
      : hud.enemiesRemaining;
  const totalEnemiesRemaining = bossAliveCount + totalMinionsRemaining;

  // Earned boosters (strictly hidden until earned)
  const healthBoosters = hud.earnedBoosters.filter((b) => b.kind === 'health');
  const latestHealthBooster = healthBoosters[healthBoosters.length - 1] ?? null;

  // Hero abilities (constants order: [E Special, Q Ultimate, R Secondary])
  const specialAb = hero.abilities[0];
  const ultAb = hero.abilities[1];
  const secondaryAb = hero.abilities[2];

  const hpBarColor = lowHp
    ? 'linear-gradient(90deg, #ef4444 0%, #fb7185 100%)'
    : midHp
    ? 'linear-gradient(90deg, #f59e0b 0%, #fde047 100%)'
    : 'linear-gradient(90deg, #22c55e 0%, #4ade80 100%)';

  const bossBarColor =
    hud.bossId === 'doom'
      ? 'linear-gradient(90deg, #22c55e 0%, #22d3ee 60%, #fb923c 100%)'
      : hud.bossId === 'ultron'
      ? 'linear-gradient(90deg, #ef4444 0%, #fb923c 100%)'
      : hud.bossId === 'thanos'
      ? 'linear-gradient(90deg, #9333ea 0%, #f59e0b 100%)'
      : 'linear-gradient(90deg, #22c55e 0%, #eab308 100%)';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
      {/* Subtle center aim crosshair reticle matching over-the-shoulder action shooters */}
      {hud.phase === 'playing' && (
        <div
          className="pointer-events-none fixed left-1/2 top-[43%] -translate-x-1/2 -translate-y-1/2"
          aria-hidden="true"
        >
          <svg
            width="44"
            height="44"
            viewBox="0 0 44 44"
            fill="none"
            className="opacity-75 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
          >
            <circle
              cx="22"
              cy="22"
              r="7.5"
              stroke={hud.parryReady ? '#facc15' : hud.isAirborne ? '#38bdf8' : '#ffffff'}
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
            <circle cx="22" cy="22" r="1.4" fill="#ffffff" />
            <path d="M22 4V11M22 33V40M4 22H11M33 22H40" stroke="#ffffff" strokeWidth="1.15" strokeOpacity="0.7" />
            <path d="M31 13L35 9M9 35L13 31" stroke="#ffffff" strokeWidth="1" strokeOpacity="0.45" />
          </svg>
        </div>
      )}

      {/* Subtle hit-impact crimson edge flash */}
      {hud.playerHitFlash > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            opacity: hud.playerHitFlash * 0.52,
            boxShadow: 'inset 0 0 110px 28px rgba(244, 63, 94, 0.72)',
          }}
        />
      )}

      {/* Round Transition + Earned Reward Overlay (sleek angled style) */}
      {hud.phase === 'stageTransition' && nextBoss && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(5, 9, 18, 0.72)' }}
        >
          <div className="w-full max-w-lg text-center">
            <div className="hud-angled-white inline-block px-6 py-1.5 font-display text-sm font-bold italic tracking-wider">
              ROUND {hud.completedRound ?? hud.activeRound} COMPLETE
            </div>
            <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold italic text-white hud-text-shadow">
              Next: {nextBoss.name}
            </h2>

            {hud.roundReward && (() => {
              const rw = hud.roundReward;
              const animPct = Math.max(
                0,
                Math.min(100, (rw.animatedHp / Math.max(1, hud.playerMaxHp)) * 100)
              );
              const boostedBasic = Math.max(1, Math.round(hud.heroBaseDamage * rw.damageMultAfter));
              return (
                <div className="mt-4 space-y-3 text-left">
                  <div className="grid grid-cols-2 gap-3">
                    <div
                      className="hud-chamfer-sm border border-emerald-400/75 px-4 py-3"
                      style={{ backgroundColor: 'rgba(6, 36, 26, 0.85)' }}
                    >
                      <div className="flex items-center gap-2 text-emerald-300">
                        <HeartPulse className="h-4.5 w-4.5 shrink-0" />
                        <span className="font-display text-xs font-bold italic tracking-wider">
                          HEALTH BOOSTER
                        </span>
                      </div>
                      <p className="mt-1 font-mono-num text-lg font-bold text-white">
                        +{rw.hpHealFlat} HP
                      </p>
                      <p className="font-mono-num text-[11px] text-emerald-200/90">
                        {rw.hpRestored > 0
                          ? `${rw.hpBefore} → ${rw.hpAfter}`
                          : `Full (${rw.hpAfter}/${hud.playerMaxHp})`}
                      </p>
                    </div>

                    <div
                      className="hud-chamfer-sm border border-amber-400/80 px-4 py-3"
                      style={{ backgroundColor: 'rgba(46, 28, 8, 0.88)' }}
                    >
                      <div className="flex items-center gap-2 text-amber-300">
                        <Flame className="h-4.5 w-4.5 shrink-0" />
                        <span className="font-display text-xs font-bold italic tracking-wider">
                          DAMAGE BOOST
                        </span>
                      </div>
                      <p className="mt-1 font-mono-num text-lg font-bold text-white">
                        +{rw.damageBoostPct}% DMG
                      </p>
                      <p className="font-mono-num text-[11px] text-amber-200/90">
                        {rw.damageMultBefore.toFixed(2)}x → {rw.damageMultAfter.toFixed(2)}x
                      </p>
                    </div>
                  </div>

                  <div className="px-1">
                    <div className="flex items-center justify-between text-xs font-mono-num text-white hud-text-shadow mb-1">
                      <span>HP {rw.animatedHp}/{hud.playerMaxHp}</span>
                      <span>Base {hud.heroBaseDamage} → {boostedBasic}</span>
                    </div>
                    <SegmentedHealthBar
                      pct={animPct}
                      segments={20}
                      color="linear-gradient(90deg, #16a34a 0%, #4ade80 100%)"
                      heightClass="h-3"
                    />
                  </div>
                </div>
              );
            })()}

            <p className="mt-4 font-display text-lg font-bold italic text-amber-300 hud-text-shadow">
              Round {nextBoss.stageNumber} in {Math.max(1, Math.ceil(hud.transitionCountdown))}...
            </p>
          </div>
        </div>
      )}

      {/* Floating Damage Numbers */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {hud.floatingNumbers.map((fn) => {
          const opacity = Math.max(0, 1 - fn.life / fn.maxLife);
          return (
            <div
              key={fn.id}
              className={`font-display font-bold italic whitespace-nowrap hud-text-shadow ${
                fn.isCombo ? 'text-xl sm:text-2xl' : fn.isCrit ? 'text-lg' : 'text-sm'
              }`}
              style={{
                position: 'absolute',
                left: `${fn.x}%`,
                top: `${fn.y}%`,
                transform: 'translate(-50%, -50%)',
                color: fn.color,
                opacity,
              }}
            >
              {fn.text}
            </div>
          );
        })}
      </div>

      {/* =====================================================================
          TOP REGION: Angled White Round Tag | Floating Boss Bar | Clean Icons
         ===================================================================== */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Exact reference-style crisp white angled banner + minimal rows */}
        <div className="flex flex-col items-start gap-1 shrink-0 min-w-[168px] sm:min-w-[216px]">
          <div className="hud-angled-white flex items-center gap-2 pl-2.5 pr-6 py-1">
            <VillainCrest bossId={hud.bossId} className="h-4.5 w-4.5 shrink-0" />
            <span className="font-display text-sm sm:text-base font-bold italic tracking-wide uppercase whitespace-nowrap">
              {isFinalRound ? 'FINAL ROUND' : `ROUND ${hud.activeRound}`}
            </span>
          </div>

          <div className="hud-angled-dark pl-2 pr-5 py-0.5 flex items-center gap-2 text-[10.5px] font-display font-semibold tracking-wider text-white/95">
            <span className="font-mono-num font-bold text-amber-300">
              {totalEnemiesRemaining} {totalEnemiesRemaining === 1 ? 'FOE' : 'FOES'}
            </span>
            {hud.minionLabel && hud.requiredEnemiesTotal > 0 ? (
              <>
                <span aria-hidden="true" className="text-white/40">·</span>
                <span className="font-mono-num text-white/90">
                  {hud.enemiesRemaining} active ({totalMinionsRemaining}/{hud.requiredEnemiesTotal})
                </span>
              </>
            ) : (
              <>
                <span aria-hidden="true" className="text-white/40">·</span>
                <span className="truncate max-w-[110px]">{hud.bossHp <= 0 ? 'Cleared' : boss.name}</span>
              </>
            )}
          </div>

          {hud.lokiClonesActive > 0 && (
            <div className="hud-angled-dark pl-2 pr-5 py-0.5 text-[10px] font-mono-num font-bold text-emerald-300">
              {hud.lokiClonesActive} Illusions Active
            </div>
          )}

          <div className="hud-angled-dark hidden sm:flex items-center gap-2 pl-2 pr-5 py-0.5 text-[10px] font-display font-semibold tracking-wider text-white/85">
            <span className="hud-keycap px-1 py-[0.5px] font-mono-num text-[9px] font-bold">ESC</span>
            <span>PAUSE</span>
            <span className="hud-keycap px-1 py-[0.5px] font-mono-num text-[9px] font-bold ml-1">H</span>
            <span>GUIDE</span>
          </div>
        </div>

        {/* Top-Center: Clean Floating Villain Health Bar & Match Timer (no box!) */}
        <div className="flex-1 max-w-xl flex flex-col items-center min-w-0 pt-0.5">
          <div className="flex w-full items-baseline justify-between gap-3 px-0.5 hud-text-shadow">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-display text-base sm:text-lg font-bold italic tracking-wide uppercase text-white truncate">
                {boss.name}
              </span>
              <span
                className={`hidden md:inline font-mono-num text-[10.5px] font-bold whitespace-nowrap ${
                  hud.bossRaging || hud.doomLastStand
                    ? 'text-orange-300'
                    : hud.bossStaggered
                    ? 'text-cyan-300'
                    : 'text-white/75'
                }`}
              >
                {hud.doomLastStand
                  ? 'RIFT LINK REQUIRED'
                  : hud.bossRaging
                  ? 'ENRAGED'
                  : hud.bossStaggered
                  ? `P${hud.bossPhase} · EXPOSED`
                  : `P${hud.bossPhase}`}
              </span>
            </div>

            <div className="flex items-baseline gap-3 shrink-0">
              <span className="font-mono-num text-xs sm:text-sm font-bold text-white">
                {hud.bossHp}
                <span className="text-white/55 text-[11px]"> / {hud.bossMaxHp}</span>
              </span>
              <span
                className={`font-mono-num text-sm sm:text-base font-bold italic ${
                  lowTime ? 'text-rose-400 hud-alert-flash' : 'text-cyan-200'
                }`}
                title="Match countdown timer"
              >
                {formatTimer(hud.timer)}
              </span>
            </div>
          </div>

          <div className="mt-1 w-full">
            <SegmentedHealthBar
              pct={bossPct}
              segments={24}
              color={bossBarColor}
              heightClass="h-2.5 sm:h-3"
            />
          </div>

          {hud.bossShield > 0 && (
            <div className="mt-1 w-10/12">
              <div className="flex items-center justify-between text-[10px] font-mono-num font-bold text-cyan-200 hud-text-shadow">
                <span>Rift Aegis</span>
                <span>{hud.bossShield}</span>
              </div>
              <div className="hud-skew mt-0.5 h-1.5 w-full overflow-hidden bg-black/60">
                <div
                  className="h-full transition-all duration-100"
                  style={{
                    width: `${shieldPct}%`,
                    background: 'linear-gradient(90deg, #0ea5e9 0%, #67e8f9 100%)',
                  }}
                />
              </div>
            </div>
          )}

          {hud.bossAttackName && (
            <div className="hud-angled-dark hud-alert-flash mt-1.5 px-4 py-0.5 font-display text-xs font-bold italic tracking-wider text-orange-300 hud-text-shadow">
              {hud.bossAttackName}
            </div>
          )}
          {hud.bossBanner && !hud.bossAttackName && (
            <div className="hud-angled-dark mt-1.5 px-4 py-0.5 font-display text-xs font-bold italic tracking-wide text-cyan-200 hud-text-shadow">
              {hud.bossBanner}
            </div>
          )}
        </div>

        {/* Top-Right: Minimalist Borderless Utility Icons */}
        <div className="pointer-events-auto flex items-center justify-end gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTutorial}
            aria-label="Toggle quick guide"
            title="Guide [H]"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white/85 hover:bg-black/60 hover:text-cyan-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            title={hud.muted ? 'Unmute' : 'Mute'}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white/85 hover:bg-black/60 hover:text-cyan-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            {hud.muted ? <VolumeX className="h-4 w-4 text-orange-300" /> : <Volume2 className="h-4 w-4" />}
          </button>
          {onOpenAudioSettings && (
            <button
              type="button"
              onClick={onOpenAudioSettings}
              aria-label="Audio settings"
              title="Audio settings"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white/85 hover:bg-black/60 hover:text-cyan-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onTogglePause}
            aria-label="Pause game"
            title="Pause [Esc]"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white/85 hover:bg-black/60 hover:text-orange-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* =====================================================================
          BOTTOM REGION: Portrait Crest | Floating Segmented HP | Starburst Strip
         ===================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        {/* BOTTOM LEFT: Minimalist Portrait Crest + Diagonal Slash + Rift Energy / Boosters */}
        <div className="flex flex-col gap-2 shrink-0">
          {hud.tutorial.active && hud.phase === 'playing' && (
            <div className="pointer-events-auto hud-angled-dark pl-3 pr-5 py-2 max-w-[260px]">
              <div className="flex items-center justify-between gap-3">
                <span className="font-display text-[11px] font-bold italic text-cyan-300 hud-text-shadow">
                  {hud.tutorial.completed ? 'READY FOR COMBAT' : 'CONTROLS'}
                </span>
                <button
                  type="button"
                  onClick={onDismissTutorial}
                  aria-label="Dismiss guide"
                  className="text-white/70 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <ul className="mt-1 space-y-0.5 text-[10.5px] hud-text-shadow">
                {[
                  { done: hud.tutorial.moved, label: 'WASD Move · Space Jump' },
                  { done: hud.tutorial.attacked, label: 'LMB Combo/Air · Hold Heavy' },
                  { done: hud.tutorial.dodged, label: 'Shift Dodge · RMB Block' },
                  { done: hud.tutorial.usedSpecial, label: 'E Special · Q Ult · R Move' },
                ].map((item) => (
                  <li
                    key={item.label}
                    className={`flex items-center gap-1.5 ${
                      item.done ? 'text-emerald-300' : 'text-white/90'
                    }`}
                  >
                    <Check
                      className={`h-3 w-3 shrink-0 ${
                        item.done ? 'text-emerald-400 opacity-100' : 'opacity-30'
                      }`}
                    />
                    <span>{item.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-end gap-2.5 sm:gap-3">
            {/* Faceted floating portrait ring (exact visual rhythm of reference bottom-left) */}
            <div className="relative h-[68px] w-[68px] sm:h-[76px] sm:w-[76px] shrink-0">
              <div
                className="h-full w-full rounded-full overflow-hidden border-[2.5px] shadow-[0_6px_22px_rgba(0,0,0,0.65)]"
                style={{
                  borderColor: lowHp
                    ? '#f43f5e'
                    : hud.parryReady
                    ? '#facc15'
                    : hud.isAirborne
                    ? '#38bdf8'
                    : '#e2e8f0',
                  backgroundColor: '#090f1d',
                }}
              >
                <HeroPortrait heroId={hud.heroId} className="h-full w-full" />
              </div>
            </div>

            {/* Crisp diagonal white slash divider */}
            <div
              className="h-10 w-[2.5px] shrink-0 rotate-[18deg] bg-white/80 mb-2 shadow-[0_0_8px_rgba(0,0,0,0.8)]"
              aria-hidden="true"
            />

            {/* Unboxed Energy, Damage Multiplier & Earned Booster Readouts */}
            <div className="flex flex-col justify-end pb-1 gap-1 hud-text-shadow">
              <span className="font-display text-xs sm:text-sm font-bold italic uppercase tracking-wide text-white leading-none">
                {hero.name}
              </span>

              <div className="flex items-center gap-2 leading-none">
                <Zap className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                <span className="font-mono-num text-sm sm:text-base font-bold italic text-white">
                  {hud.playerEnergy}
                  <span className="text-white/60 text-xs">/{hud.playerMaxEnergy}</span>
                </span>
              </div>
              <div className="hud-skew h-1 w-24 overflow-hidden bg-black/55">
                <div
                  className="h-full transition-all duration-100"
                  style={{
                    width: `${energyPct}%`,
                    background: 'linear-gradient(90deg, #0ea5e9 0%, #38bdf8 100%)',
                  }}
                />
              </div>

              <div className="flex items-center gap-2.5 text-[10.5px] font-mono-num font-bold pt-0.5 leading-none">
                <span className={hud.damageMultiplier > 1 ? 'text-amber-300' : 'text-white/80'}>
                  DMG {hud.damageMultiplier.toFixed(2)}x
                </span>
                {latestHealthBooster && (
                  <span className="flex items-center gap-1 text-emerald-300">
                    <HeartPulse className="h-3 w-3" />
                    {latestHealthBooster.valueText}
                    {healthBoosters.length > 1 ? ` ×${healthBoosters.length}` : ''}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM CENTER: Iconic Floating Segmented HP Bar + Compact Core Actions */}
        <div className="pointer-events-auto flex flex-col items-center gap-1.5 flex-1 max-w-[380px] mx-auto order-last lg:order-none w-full">
          {/* Active Combat State Micro-Callout */}
          {(hud.isAirborne || hud.comboStep > 0 || hud.isBlocking || hud.hitStreak >= 3) && (
            <div className="font-display text-[11px] font-bold italic uppercase tracking-wider hud-text-shadow">
              {hud.isAirborne ? (
                <span className="text-cyan-300">Airborne · {hero.airAttackName}</span>
              ) : hud.parryReady ? (
                <span className="text-yellow-300">Parry Window</span>
              ) : hud.isBlocking ? (
                <span className="text-sky-300">{hero.blockName}</span>
              ) : hud.comboStep > 0 ? (
                <span className="text-cyan-200">
                  {hud.comboStep}/{hud.comboMax} {hud.comboLabel}
                </span>
              ) : (
                <span className="text-amber-300">{hud.hitStreak} Hit Chain</span>
              )}
            </div>
          )}

          {/* Heavy Attack Windup Thin Bar */}
          {hud.heavyWindupProgress > 0 && (
            <div className="hud-skew h-1.5 w-36 overflow-hidden bg-black/70">
              <div
                className="h-full bg-yellow-400 transition-all duration-75"
                style={{ width: `${Math.round(hud.heavyWindupProgress * 100)}%` }}
              />
            </div>
          )}

          {/* Bold Italic Numeric HP + Floating Segmented Bar (Exact Reference Centerpiece!) */}
          <div className="w-full max-w-[320px]">
            <div className="flex items-baseline justify-center gap-1 leading-none mb-1 hud-text-shadow">
              <span
                className={`font-display text-2xl sm:text-[26px] font-bold italic tabular-nums ${
                  lowHp ? 'text-rose-400' : 'text-white'
                }`}
              >
                {hud.playerHp}
              </span>
              <span className="font-mono-num text-sm font-semibold italic text-white/65">
                / {hud.playerMaxHp} HP
              </span>
            </div>
            <SegmentedHealthBar
              pct={playerHpPct}
              segments={20}
              color={hpBarColor}
              heightClass="h-3 sm:h-3.5"
            />
          </div>

          {/* Core Action Controls with Cooldown Rings (Basic, Heavy, Jump, Dodge, Block) */}
          <div className="flex items-end justify-center gap-2 sm:gap-2.5 pt-1">
            <FloatingActionGlyph
              label="Basic"
              keyHint="LMB"
              accent="#ffffff"
              size="sm"
              cooldown={hud.cooldowns.basic.remaining}
              maxCooldown={hud.cooldowns.basic.max}
              active={hud.comboStep > 0}
              onClick={() => onAbilityTrigger('basic')}
              icon={<Swords className="h-4 w-4" />}
            />
            <FloatingActionGlyph
              label="Heavy"
              keyHint="Hold"
              accent="#fb923c"
              size="sm"
              cooldown={hud.cooldowns.heavy.remaining}
              maxCooldown={hud.cooldowns.heavy.max}
              progressOverride={hud.heavyWindupProgress > 0 ? hud.heavyWindupProgress : undefined}
              onClick={() => onAbilityTrigger('heavy')}
              icon={<Hammer className="h-4 w-4" />}
            />
            <FloatingActionGlyph
              label="Jump"
              keyHint="Space"
              accent="#38bdf8"
              size="sm"
              cooldown={0}
              maxCooldown={1}
              active={hud.isAirborne}
              onClick={() => onAbilityTrigger('jump')}
              icon={<ArrowUp className="h-4 w-4" />}
            />
            <FloatingActionGlyph
              label="Dodge"
              keyHint="Shift"
              accent="#e2e8f0"
              size="sm"
              cooldown={hud.cooldowns.dodge.remaining}
              maxCooldown={hud.cooldowns.dodge.max}
              onClick={() => onAbilityTrigger('dodge')}
              icon={<Wind className="h-4 w-4" />}
            />
            <FloatingActionGlyph
              label="Block"
              keyHint="RMB"
              accent={hud.parryReady ? '#facc15' : '#60a5fa'}
              size="sm"
              cooldown={0}
              maxCooldown={1}
              active={hud.isBlocking}
              onPointerDown={() => onBlockChange(true)}
              onPointerUp={() => onBlockChange(false)}
              onPointerLeave={() => onBlockChange(false)}
              icon={<Shield className="h-4 w-4" />}
            />
          </div>
        </div>

        {/* BOTTOM RIGHT: Vision AI (Final Round ONLY) + Borderless Hero Ability & Starburst Ult Strip */}
        <div className="pointer-events-auto flex flex-col items-end gap-2 shrink-0">
          {/* FINAL ROUND ONLY: Borderless Floating Vision AI Status */}
          {isFinalRound && hud.visionActive && (
            <div className="flex flex-col items-end gap-1 hud-text-shadow max-w-[270px]">
              <div className="flex items-center gap-2.5">
                <div className="flex flex-col items-end min-w-[148px]">
                  <div className="flex items-baseline justify-between gap-2 w-full">
                    <span className="font-mono-num text-[10px] font-bold text-cyan-300">
                      {hud.visionState}
                    </span>
                    <span className="font-display text-xs font-bold italic uppercase text-white">
                      Vision AI
                    </span>
                  </div>
                  <div className="w-full mt-0.5">
                    <SegmentedHealthBar
                      pct={visionPct}
                      segments={12}
                      color="linear-gradient(90deg, #10b981 0%, #34d399 100%)"
                      heightClass="h-2"
                    />
                  </div>
                  <div className="mt-0.5 flex items-center justify-between w-full text-[9.5px] font-mono-num text-white/85">
                    <span>HP {hud.visionHp}/{hud.visionMaxHp}</span>
                    <span className="text-amber-300">Link {teamworkPct.toFixed(0)}%</span>
                  </div>
                </div>
                <div
                  className="h-12 w-12 shrink-0 rounded-full overflow-hidden border-2 shadow-[0_4px_16px_rgba(0,0,0,0.65)]"
                  style={{ borderColor: hud.riftLinkReady ? '#facc15' : '#22d3ee' }}
                >
                  <VisionPortrait className="h-full w-full" />
                </div>
              </div>

              <div className="hud-skew h-1.5 w-44 overflow-hidden bg-black/55">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${teamworkPct}%`,
                    background: hud.riftLinkReady
                      ? 'linear-gradient(90deg, #22d3ee 0%, #facc15 100%)'
                      : 'linear-gradient(90deg, #0284c7 0%, #38bdf8 100%)',
                  }}
                />
              </div>

              {hud.visionCallout && !hud.riftLinkReady && (
                <span className="text-[10px] text-cyan-100/90 max-w-[240px] truncate">
                  {hud.visionCallout}
                </span>
              )}
              {hud.riftLinkReady && (
                <button
                  type="button"
                  onClick={() => onAbilityTrigger('riftlink')}
                  className="hud-keycap px-3 py-1 font-display text-[11px] font-bold italic tracking-wider bg-yellow-300 text-slate-950 hover:bg-yellow-200 transition-colors"
                >
                  {hud.doomLastStand ? 'RIFT LINK FINISHER [F]' : 'RIFT LINK READY [F]'}
                </button>
              )}
            </div>
          )}

          {/* Borderless Floating Hero-Specific Ability Strip (E, R, + Starburst Q Ult) */}
          <div className="flex items-end gap-3.5 sm:gap-4.5">
            {isFinalRound && hud.visionActive && hud.riftLinkReady && (
              <FloatingActionGlyph
                label="Rift Link"
                keyHint="F"
                accent="#22d3ee"
                size="lg"
                starburst
                showName
                cooldown={0}
                maxCooldown={1}
                onClick={() => onAbilityTrigger('riftlink')}
                icon={<Link2 className="h-8 w-8" />}
              />
            )}

            <FloatingActionGlyph
              label={secondaryAb.name}
              keyHint={secondaryAb.key}
              accent="#ffffff"
              size="md"
              showName
              cooldown={hud.cooldowns[secondaryAb.slot].remaining}
              maxCooldown={hud.cooldowns[secondaryAb.slot].max}
              energyCost={secondaryAb.energyCost}
              currentEnergy={hud.playerEnergy}
              active={hud.comboReady}
              onClick={() => onAbilityTrigger(secondaryAb.slot)}
              icon={<HeroAbilityIcon heroId={hud.heroId} slot={secondaryAb.slot} className="h-7 w-7" />}
            />

            <FloatingActionGlyph
              label={specialAb.name}
              keyHint={specialAb.key}
              accent="#38bdf8"
              size="md"
              showName
              cooldown={hud.cooldowns[specialAb.slot].remaining}
              maxCooldown={hud.cooldowns[specialAb.slot].max}
              energyCost={specialAb.energyCost}
              currentEnergy={hud.playerEnergy}
              active={hud.comboReady}
              onClick={() => onAbilityTrigger(specialAb.slot)}
              icon={<HeroAbilityIcon heroId={hud.heroId} slot={specialAb.slot} className="h-7 w-7" />}
            />

            <FloatingActionGlyph
              label={ultAb.name}
              keyHint={ultAb.key}
              accent="#facc15"
              size="lg"
              starburst
              showName
              cooldown={hud.cooldowns[ultAb.slot].remaining}
              maxCooldown={hud.cooldowns[ultAb.slot].max}
              energyCost={ultAb.energyCost}
              currentEnergy={hud.playerEnergy}
              onClick={() => onAbilityTrigger(ultAb.slot)}
              icon={<HeroAbilityIcon heroId={hud.heroId} slot={ultAb.slot} className="h-8 w-8" />}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
