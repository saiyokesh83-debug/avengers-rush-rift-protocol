import { BOSSES, HEROES, MATCH_DURATION } from '../game/constants';
import type { HudSnapshot } from '../game/types';

interface ResultOverlayProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function ResultOverlay({
  hud,
  onResume,
  onRestart,
  onMenu,
}: ResultOverlayProps) {
  const boss = BOSSES[hud.bossId];
  const hero = HEROES[hud.heroId];
  const timeUsed = Math.round(MATCH_DURATION - hud.timer);
  const bestTime = hud.bestTimes[hud.bossId];

  if (hud.phase === 'paused') {
    return (
      <div
        className="fixed inset-0 z-40 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(6, 5, 14, 0.72)' }}
      >
        <div
          className="w-full max-w-sm rounded-2xl border border-white/15 p-6 text-center"
          style={{ backgroundColor: 'rgba(13, 12, 26, 0.96)' }}
        >
          <h2 className="font-display text-2xl font-bold text-white">Paused</h2>
          <p className="mt-1 text-sm text-slate-400">
            {hud.activeRound === 4 ? 'Final Round' : `Round ${hud.activeRound}`} · {hero.name} vs {boss.name}
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="font-display rounded-lg bg-purple-600 hover:bg-purple-500 px-5 py-2.5 text-sm font-bold text-white transition-colors"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="font-display rounded-lg border border-white/15 hover:border-white/35 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors"
            >
              Restart from Round 1
            </button>
            <button
              type="button"
              onClick={onMenu}
              className="font-display rounded-lg border border-white/10 hover:border-white/25 px-5 py-2.5 text-sm font-medium text-slate-300 transition-colors"
            >
              Hero Select
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isVictory = hud.phase === 'victory';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 5, 14, 0.78)' }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/15 p-6 sm:p-7"
        style={{ backgroundColor: 'rgba(12, 11, 24, 0.96)' }}
      >
        <p
          className={`font-display text-xs font-semibold tracking-wider ${
            isVictory ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {isVictory
            ? 'Rift Protocol Victory · All Rounds Cleared'
            : `Defeat · ${hud.activeRound === 4 ? 'Final Round' : `Round ${hud.activeRound}`}`}
        </p>
        <h2 className="mt-1 font-display text-3xl font-bold text-white">
          {isVictory ? 'Doctor Doom Sealed!' : `${hero.name} Fallen`}
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          {isVictory
            ? `You and Vision finished Doom with Rift Link in ${formatDuration(timeUsed)}.`
            : hud.timer <= 0
            ? 'The 270-second match timer expired.'
            : 'Use Perfect Dodges (Shift) and Parries (RMB / V) to recharge Rift Resonance Energy.'}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-b border-white/10 py-4 text-sm">
          <div>
            <div className="text-xs text-slate-400">Damage Dealt</div>
            <div className="font-mono-num text-base font-bold text-white">
              {hud.damageDealt.toLocaleString()}
              {hud.damageMultiplier > 1 && (
                <span className="ml-1.5 text-xs font-semibold text-amber-300">
                  ({hud.damageMultiplier.toFixed(2)}x)
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Time Elapsed</div>
            <div className="font-mono-num text-base font-bold text-white">
              {formatDuration(timeUsed)}
              {bestTime !== undefined && (
                <span className="ml-1.5 text-xs font-normal text-slate-400">
                  Best {formatDuration(bestTime)}
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Dodges · Parries</div>
            <div className="font-mono-num text-base font-bold text-sky-300">
              {hud.perfectDodges} perf · {hud.parriesPerformed} parry
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">
              {hud.activeRound === 4 ? 'Teamwork Combos' : 'Enemies Cleared'}
            </div>
            <div className="font-mono-num text-base font-bold text-amber-300">
              {hud.activeRound === 4 ? hud.teamworkCombos : hud.minionsDefeated}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onRestart}
            className="font-display flex-1 rounded-lg bg-purple-600 hover:bg-purple-500 px-4 py-2.5 text-sm font-bold text-white transition-colors whitespace-nowrap"
          >
            Restart
          </button>
          <button
            type="button"
            onClick={onMenu}
            className="font-display rounded-lg border border-white/15 hover:border-white/35 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors whitespace-nowrap"
          >
            Hero Select
          </button>
        </div>
      </div>
    </div>
  );
}
