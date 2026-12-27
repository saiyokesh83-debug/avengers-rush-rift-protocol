import { ALL_CHARACTER_ASSET_IDS, type LoadingProgressSnapshot } from '../game/models/characterAssets';

interface LoadingScreenProps {
  loading: LoadingProgressSnapshot;
}

export function LoadingScreen({ loading }: LoadingScreenProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      style={{ backgroundColor: 'rgba(8, 7, 18, 0.94)' }}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-white/14 p-6 sm:p-7"
        style={{ backgroundColor: 'rgba(13, 11, 26, 0.96)' }}
      >
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Avengers Rush
            </h2>
            <p className="font-display text-xs font-medium tracking-widest text-purple-300">
              Loading Character Assets
            </p>
          </div>
          <span className="font-mono-num text-lg font-bold text-white">
            {loading.progress}%
          </span>
        </div>

        {/* Progress Bar */}
        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full transition-all duration-150"
            style={{
              width: `${loading.progress}%`,
              background: 'linear-gradient(90deg, #7e22ce 0%, #38bdf8 100%)',
            }}
          />
        </div>
        <p className="mt-2 text-xs text-slate-400 truncate">
          {loading.currentLabel}
        </p>

        {/* Per-character GLB check grid */}
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-white/10 pt-4 text-xs">
          {ALL_CHARACTER_ASSET_IDS.map((id) => {
            const item = loading.statuses[id];
            const statusText =
              item.status === 'glb'
                ? 'GLB Loaded'
                : item.status === 'fallback'
                ? 'Fallback Rig'
                : item.status === 'loading'
                ? 'Checking...'
                : 'Queued';
            const statusColor =
              item.status === 'glb'
                ? 'text-emerald-400'
                : item.status === 'fallback'
                ? 'text-amber-300'
                : item.status === 'loading'
                ? 'text-sky-300'
                : 'text-slate-500';
            return (
              <div key={id} className="flex items-center justify-between gap-2">
                <span className="text-slate-200 truncate">{item.displayName}</span>
                <span className={`font-mono-num text-[11px] shrink-0 ${statusColor}`}>
                  {statusText}
                </span>
              </div>
            );
          })}
        </div>

        <p className="mt-4 text-[11px] leading-relaxed text-slate-400">
          Missing <span className="font-mono-num text-slate-300">.glb</span> models in{' '}
          <span className="font-mono-num text-slate-300">public/assets/</span> use articulated
          fallback rigs. Required skeletal clips:{' '}
          <span className="font-mono-num text-slate-300">
            idle, run, attack, attack2, kick, heavy, block, parry, dodge, special, hit, defeat
          </span>
          .
        </p>
      </div>
    </div>
  );
}
