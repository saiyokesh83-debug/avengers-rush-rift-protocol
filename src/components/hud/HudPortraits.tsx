import { useState } from 'react';
import type { BossId, HeroId } from '../../game/types';
import thorPortrait from '../../assets/images/portrait_thor_1798316540653.jpg';
import captainPortrait from '../../assets/images/portrait_captain_1798316542724.jpg';
import visionPortrait from '../../assets/images/portrait_vision_1798316543278.jpg';

/**
 * Original portrait image assets generated for the HUD.
 * Iron Man uses a custom layered metallic vector bust (stream fallback) so zero slots break.
 */
const HERO_PORTRAIT_META: Record<
  HeroId,
  { src: string | null; imgClass: string; accent: string; secondary: string }
> = {
  ironman: {
    src: null,
    imgClass: '',
    accent: '#22d3ee',
    secondary: '#f97316',
  },
  thor: {
    src: thorPortrait,
    imgClass: 'h-full w-full object-cover object-[50%_18%] scale-[1.14]',
    accent: '#38bdf8',
    secondary: '#fb923c',
  },
  captain: {
    src: captainPortrait,
    imgClass: 'h-full w-full object-cover object-[50%_26%] scale-[1.34]',
    accent: '#60a5fa',
    secondary: '#f87171',
  },
};

const VISION_PORTRAIT_SRC = visionPortrait;

function IronManVectorPortrait({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="imBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="55%" stopColor="#1e1b2e" />
          <stop offset="100%" stopColor="#091322" />
        </linearGradient>
        <linearGradient id="imArmor" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#dc2626" />
          <stop offset="55%" stopColor="#991b1b" />
          <stop offset="100%" stopColor="#450a0a" />
        </linearGradient>
        <linearGradient id="imGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="45%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <radialGradient id="imArc" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="45%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="120" height="120" fill="url(#imBg)" />
      {/* Subtle blueprint crosshairs */}
      <path d="M0 30H120M0 90H120M30 0V120M90 0V120" stroke="#38bdf8" strokeOpacity="0.1" strokeWidth="0.7" />
      <circle cx="60" cy="54" r="46" fill="url(#imArc)" opacity="0.28" />
      {/* Shoulders */}
      <path
        d="M14 120L24 94L42 86H78L96 94L106 120Z"
        fill="url(#imArmor)"
        stroke="#fb923c"
        strokeOpacity="0.5"
        strokeWidth="1.2"
      />
      <path d="M36 92L48 118H72L84 92L60 99Z" fill="#0f172a" opacity="0.55" />
      {/* Chest Arc Core */}
      <polygon points="60,96 71,103 60,115 49,103" fill="#082f49" stroke="#38bdf8" strokeWidth="1.5" />
      <polygon points="60,99 67,103.5 60,111 53,103.5" fill="#e0f2fe" />
      {/* Helmet Outer Shell */}
      <path
        d="M37 46C37 25 46 16 60 16C74 16 83 25 83 46L81 74L72 88L60 93L48 88L39 74Z"
        fill="url(#imArmor)"
        stroke="#f97316"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      {/* Cheek & brow rim highlight */}
      <path d="M40 38L44 26L52 21M80 38L76 26L68 21" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="1.1" fill="none" />
      {/* Gold Faceplate */}
      <path
        d="M44 40L52 34H68L76 40L74 71L66 84L60 87L54 84L46 71Z"
        fill="url(#imGold)"
        stroke="#78350f"
        strokeWidth="1"
      />
      {/* Angular cheek vents & brow */}
      <path d="M44 45L54 49L60 46L66 49L76 45" stroke="#451a03" strokeWidth="2.2" fill="none" />
      <path d="M49 71L55 75H65L71 71" stroke="#451a03" strokeWidth="1.8" fill="none" />
      <path d="M51 64L56 67H64L69 64" stroke="#92400e" strokeWidth="1.1" fill="none" />
      {/* Center crest line */}
      <path d="M60 18V34" stroke="#fca5a5" strokeOpacity="0.5" strokeWidth="1.5" />
      {/* Glowing Cyan Eyes */}
      <polygon points="46,51 57,54 55,58 47,56" fill="#e0f2fe" stroke="#22d3ee" strokeWidth="1.1" />
      <polygon points="74,51 63,54 65,58 73,56" fill="#e0f2fe" stroke="#22d3ee" strokeWidth="1.1" />
    </svg>
  );
}

function HeroFallbackPortrait({ heroId }: { heroId: HeroId }) {
  if (heroId === 'ironman') {
    return <IronManVectorPortrait className="h-full w-full" />;
  }
  const color = HERO_PORTRAIT_META[heroId].accent;
  const label = heroId === 'thor' ? 'TH' : 'CA';
  return (
    <div
      className="flex h-full w-full items-center justify-center font-display text-2xl font-bold text-white"
      style={{
        background: `radial-gradient(circle at 50% 35%, ${color}44 0%, #0b1220 72%)`,
      }}
    >
      {label}
    </div>
  );
}

export function HeroPortrait({ heroId, className = '' }: { heroId: HeroId; className?: string }) {
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const meta = HERO_PORTRAIT_META[heroId];

  if (!meta.src || failed[heroId]) {
    return (
      <div className={`overflow-hidden ${className}`}>
        <HeroFallbackPortrait heroId={heroId} />
      </div>
    );
  }

  return (
    <div className={`overflow-hidden bg-[#0a101d] ${className}`}>
      <img
        src={meta.src}
        alt={`${heroId} portrait`}
        referrerPolicy="no-referrer"
        onError={() => setFailed((prev) => ({ ...prev, [heroId]: true }))}
        className={meta.imgClass}
      />
    </div>
  );
}

export function VisionPortrait({ className = '' }: { className?: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-[#0a1322] font-display text-xl font-bold text-cyan-200 ${className}`}
      >
        VS
      </div>
    );
  }

  return (
    <div className={`overflow-hidden bg-[#0a1322] ${className}`}>
      <img
        src={VISION_PORTRAIT_SRC}
        alt="Vision AI partner portrait"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover object-[50%_18%] scale-[1.32]"
      />
    </div>
  );
}

export function VillainCrest({ bossId, className = 'h-6 w-6' }: { bossId: BossId; className?: string }) {
  if (bossId === 'loki') {
    return (
      <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
        <path
          d="M5 10C4 5 7 3 10 4L12 11L14 9L16 11L18 4C21 3 24 5 23 10C21 12 18 13 18 15L14 23L10 15C10 13 7 12 5 10Z"
          fill="#22c55e"
          fillOpacity="0.22"
          stroke="#4ade80"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <polygon points="14,13 17,16 14,20 11,16" fill="#eab308" />
      </svg>
    );
  }
  if (bossId === 'ultron') {
    return (
      <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
        <polygon
          points="14,3 23,8 22,20 14,25 6,20 5,8"
          fill="#ef4444"
          fillOpacity="0.2"
          stroke="#f87171"
          strokeWidth="1.6"
        />
        <path d="M9 13L13 14.5M19 13L15 14.5" stroke="#fb923c" strokeWidth="2" strokeLinecap="round" />
        <path d="M10 19H18" stroke="#f87171" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (bossId === 'thanos') {
    return (
      <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
        <polygon
          points="14,2 24,10 20,24 8,24 4,10"
          fill="#a855f7"
          fillOpacity="0.24"
          stroke="#fbbf24"
          strokeWidth="1.6"
        />
        <circle cx="14" cy="14" r="3" fill="#f59e0b" />
        <circle cx="8.5" cy="11.5" r="1.4" fill="#38bdf8" />
        <circle cx="19.5" cy="11.5" r="1.4" fill="#f43f5e" />
        <circle cx="11" cy="19.5" r="1.4" fill="#4ade80" />
        <circle cx="17" cy="19.5" r="1.4" fill="#c084fc" />
      </svg>
    );
  }
  // Doctor Doom
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
      <path
        d="M14 2L24 7L22 20L14 26L6 20L4 7Z"
        fill="#16a34a"
        fillOpacity="0.22"
        stroke="#cbd5e1"
        strokeWidth="1.6"
      />
      <polygon points="14,6 19,12 19,19 14,22 9,19 9,12" fill="#0f172a" stroke="#22d3ee" strokeWidth="1" />
      <path d="M10.5 13.5H13M15 13.5H17.5" stroke="#4ade80" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Original hero-specific ability vector icons so each ability tile reads cleanly without relying on generic icons.
 */
export function HeroAbilityIcon({
  heroId,
  slot,
  className = 'h-5 w-5',
}: {
  heroId: HeroId;
  slot: 'e' | 'q' | 'r';
  className?: string;
}) {
  if (heroId === 'ironman') {
    if (slot === 'e') {
      // Shoulder Missiles
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <path d="M4 15l5-5 2 2-5 5-2-2z" />
          <path d="M10 9l5-5 4-1-1 4-5 5" />
          <path d="M12 19l6-6 2 2-6 6-2-2z" />
          <path d="M15 14l2-2" strokeLinecap="round" />
        </svg>
      );
    }
    if (slot === 'q') {
      // Unibeam Overdrive
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <polygon points="12,3 21,9 12,21 3,9" />
          <circle cx="12" cy="11" r="3" fill="currentColor" fillOpacity="0.35" />
          <path d="M12 2v3M2 10h3M19 10h3" strokeLinecap="round" />
        </svg>
      );
    }
    // Flight Dash
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
        <path d="M4 14l14-6-6 12-2-5-6-1z" strokeLinejoin="round" />
        <path d="M3 19l4-3" strokeLinecap="round" />
        <path d="M8 21l2-3" strokeLinecap="round" />
      </svg>
    );
  }

  if (heroId === 'thor') {
    if (slot === 'e') {
      // Lightning Strike
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <path d="M13 2L4 14h6l-1 8 11-12h-6l-1-8z" strokeLinejoin="round" />
        </svg>
      );
    }
    if (slot === 'q') {
      // Thunder Ultimate
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <path d="M9 2L4 11h4l-1 9 6-9H9l1-9z" strokeLinejoin="round" />
          <path d="M17 4l-3 7h3l-1 9 5-10h-3l1-6z" strokeLinejoin="round" />
        </svg>
      );
    }
    // Mjolnir Throw
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
        <rect x="8" y="4" width="12" height="7" rx="1" transform="rotate(-18 14 7.5)" />
        <path d="M11 10L5 20" strokeLinecap="round" strokeWidth="2.2" />
        <path d="M17 16c2-1 3-3 3-5" strokeLinecap="round" strokeDasharray="2 2" />
      </svg>
    );
  }

  // Captain America
  if (slot === 'e') {
    // Shield Charge
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
        <circle cx="14" cy="12" r="7" />
        <circle cx="14" cy="12" r="3.5" />
        <path d="M2 8h4M1 12h4M2 16h4" strokeLinecap="round" />
      </svg>
    );
  }
  if (slot === 'q') {
    // Vibranium Surge
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="9" strokeDasharray="3 2" />
        <circle cx="12" cy="12" r="5" />
        <path d="M12 7l1.3 3.2L16.5 11l-2.5 2 .7 3.2L12 14.5 9.3 16.2l.7-3.2-2.5-2 3.2-.8L12 7z" />
      </svg>
    );
  }
  // Shield Throw
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <ellipse cx="14" cy="10" rx="7" ry="4" transform="rotate(-15 14 10)" />
      <path d="M4 17c3 2 9 2 14-1" strokeLinecap="round" />
      <path d="M6 19l-2-2 3-1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
