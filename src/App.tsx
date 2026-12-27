import { useCallback, useEffect, useRef, useState } from 'react';
import { GameEngine } from './game/GameEngine';
import { BOSSES, HEROES, MATCH_DURATION } from './game/constants';
import { STAGE_CONFIGS } from './game/stages';
import type { AbilitySlot, HeroId, HudSnapshot } from './game/types';
import { GameHUD } from './components/GameHUD';
import { MenuOverlay } from './components/MenuOverlay';
import { ResultOverlay } from './components/ResultOverlay';
import { LoadingScreen } from './components/LoadingScreen';
import { TitleScreen } from './components/TitleScreen';
import { HeroIntroOverlay } from './components/HeroIntroOverlay';
import { VillainIntroOverlay } from './components/VillainIntroOverlay';
import { AudioSettingsModal } from './components/AudioSettingsModal';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'campaign',
  activeRound: 1,
  completedRound: null,
  stageNumber: 1,
  totalStages: 4,
  stageArenaTitle: STAGE_CONFIGS.loki.arenaTitle,
  objectiveLabel: STAGE_CONFIGS.loki.objectiveLabel,
  transitionTargetBoss: null,
  transitionCountdown: 0,
  roundReward: null,
  damageMultiplier: 1,
  heroBaseDamage: HEROES.ironman.basicDamage,
  earnedBoosters: [],
  heroId: 'ironman',
  bossId: 'loki',
  timer: MATCH_DURATION,
  playerHp: HEROES.ironman.maxHp,
  playerMaxHp: HEROES.ironman.maxHp,
  playerEnergy: 75,
  playerMaxEnergy: HEROES.ironman.maxEnergy,
  bossHp: BOSSES.loki.maxHp,
  bossMaxHp: BOSSES.loki.maxHp,
  bossPhase: 1,
  bossShield: 0,
  bossMaxShield: 0,
  bossStaggered: false,
  bossRaging: false,
  lokiClonesActive: 0,
  bossAttackName: null,
  bossBanner: null,
  doomLastStand: false,
  enemiesRemaining: 3,
  requiredEnemiesTotal: 6,
  roundMinionsDefeated: 0,
  minionLabel: 'Chitauri',
  visionActive: false,
  visionHp: 240,
  visionMaxHp: 240,
  visionState: 'ORBIT',
  visionThreat: 0,
  visionCallout: null,
  comboReady: false,
  comboWindow: 0,
  comboStep: 0,
  comboMax: 3,
  comboLabel: null,
  isAirborne: false,
  isBlocking: false,
  parryReady: false,
  heavyWindupProgress: 0,
  parriesPerformed: 0,
  teamworkCombos: 0,
  teamworkMeter: 25,
  teamworkMax: 100,
  teamworkCharged: false,
  riftLinkReady: false,
  playerHitFlash: 0,
  damageDealt: 0,
  damageTaken: 0,
  dodgesPerformed: 0,
  perfectDodges: 0,
  minionsDefeated: 0,
  hitStreak: 0,
  cooldowns: {
    basic: { remaining: 0, max: HEROES.ironman.basicCooldown },
    heavy: { remaining: 0, max: HEROES.ironman.heavyCooldown },
    block: { remaining: 0, max: 0.3 },
    e: { remaining: 0, max: HEROES.ironman.abilities[0].cooldown },
    q: { remaining: 0, max: HEROES.ironman.abilities[1].cooldown },
    r: { remaining: 0, max: HEROES.ironman.abilities[2].cooldown },
    dodge: { remaining: 0, max: 1.55 },
  },
  floatingNumbers: [],
  tutorial: {
    active: false,
    moved: false,
    attacked: false,
    dodged: false,
    usedSpecial: false,
    completed: false,
  },
  muted: false,
  clearedBosses: [],
  campaignCleared: false,
  bestTimes: {},
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [audioSettingsOpen, setAudioSettingsOpen] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const engine = new GameEngine(container, (snap) => {
        setHud(snap);
      });
      engineRef.current = engine;
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'Unable to initialize 3D WebGL renderer.'
      );
    }

    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleOpenMainMenu = useCallback(() => {
    engineRef.current?.openMainMenu();
  }, []);

  const handleAdvanceOpening = useCallback(() => {
    engineRef.current?.advanceOpeningOrHold();
  }, []);

  const handleSkipOpening = useCallback(() => {
    engineRef.current?.skipOpeningToMenu();
  }, []);

  const handleUnlockOpeningAudio = useCallback(() => {
    engineRef.current?.unlockOpeningAudio();
  }, []);

  const handleOpenHeroSelect = useCallback(() => {
    engineRef.current?.openHeroSelect();
  }, []);

  const handleReturnToTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handleUiHover = useCallback(() => {
    engineRef.current?.playUiHover();
  }, []);

  const handleUiConfirm = useCallback(() => {
    engineRef.current?.playUiConfirm();
  }, []);

  const handleSelectHero = useCallback((id: HeroId) => {
    engineRef.current?.selectHero(id);
  }, []);

  const handleStartGame = useCallback(() => {
    engineRef.current?.startCampaign();
  }, []);

  const handleSkipIntro = useCallback(() => {
    engineRef.current?.skipIntro();
  }, []);

  const handleSkipVillainIntro = useCallback(() => {
    engineRef.current?.skipVillainIntro();
  }, []);

  const handleAbilityTrigger = useCallback((slot: AbilitySlot) => {
    engineRef.current?.triggerAbilityFromUI(slot);
  }, []);

  const handleBlockChange = useCallback((held: boolean) => {
    engineRef.current?.setUiBlock(held);
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleMusicVolume = useCallback((v: number) => {
    engineRef.current?.setMusicVolume(v);
  }, []);

  const handleSfxVolume = useCallback((v: number) => {
    engineRef.current?.setSfxVolume(v);
  }, []);

  const handleOpenAudioSettings = useCallback(() => {
    setAudioSettingsOpen(true);
  }, []);

  const handleCloseAudioSettings = useCallback(() => {
    setAudioSettingsOpen(false);
  }, []);

  const handleDismissTutorial = useCallback(() => {
    engineRef.current?.dismissTutorial();
  }, []);

  const handleToggleTutorial = useCallback(() => {
    engineRef.current?.toggleTutorial();
  }, []);

  const handleMenu = useCallback(() => {
    engineRef.current?.returnToMenu();
  }, []);

  const showHud =
    hud.phase === 'playing' ||
    hud.phase === 'stageTransition' ||
    hud.phase === 'paused' ||
    hud.phase === 'victory' ||
    hud.phase === 'defeat';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#080712]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#080712] p-6 text-center">
          <div className="max-w-md rounded-xl border border-rose-500/40 bg-[#120e1e] p-6">
            <h2 className="font-display text-xl font-bold text-white">3D View Unavailable</h2>
            <p className="mt-2 text-sm text-slate-300">{webglError}</p>
          </div>
        </div>
      )}

      {!webglError && (hud.phase === 'title' || hud.phase === 'mainMenu') && (
        <TitleScreen
          screen={hud.phase === 'title' ? 'title' : 'mainMenu'}
          muted={hud.muted}
          opening={hud.opening}
          audio={hud.audio}
          onContinueOrAdvance={handleAdvanceOpening}
          onSkipOpening={handleSkipOpening}
          onUnlockOpeningAudio={handleUnlockOpeningAudio}
          onStartGame={handleOpenHeroSelect}
          onOpenSettings={handleOpenAudioSettings}
          onExitToTitle={handleReturnToTitle}
          onToggleMute={handleToggleMute}
          onUiHover={handleUiHover}
          onUiConfirm={handleUiConfirm}
        />
      )}

      {!webglError && hud.phase !== 'title' && hud.phase !== 'mainMenu' && hud.loading?.isLoading && (
        <LoadingScreen loading={hud.loading} />
      )}

      {!webglError && !hud.loading?.isLoading && hud.phase === 'menu' && (
        <MenuOverlay
          hud={hud}
          onSelectHero={handleSelectHero}
          onStartGame={handleStartGame}
          onBackToMenu={handleOpenMainMenu}
          onOpenSettings={handleOpenAudioSettings}
          onToggleMute={handleToggleMute}
        />
      )}

      {!webglError && hud.phase === 'heroIntro' && hud.heroIntro && (
        <HeroIntroOverlay intro={hud.heroIntro} onSkip={handleSkipIntro} />
      )}

      {!webglError && hud.phase === 'villainIntro' && hud.villainIntro && (
        <VillainIntroOverlay
          intro={hud.villainIntro}
          audio={hud.audio}
          onSkip={handleSkipVillainIntro}
        />
      )}

      {!webglError && showHud && (
        <GameHUD
          hud={hud}
          onAbilityTrigger={handleAbilityTrigger}
          onBlockChange={handleBlockChange}
          onTogglePause={handleTogglePause}
          onToggleMute={handleToggleMute}
          onOpenAudioSettings={handleOpenAudioSettings}
          onDismissTutorial={handleDismissTutorial}
          onToggleTutorial={handleToggleTutorial}
        />
      )}

      {!webglError && (hud.phase === 'paused' || hud.phase === 'victory' || hud.phase === 'defeat') && (
        <ResultOverlay
          hud={hud}
          onResume={handleTogglePause}
          onRestart={handleStartGame}
          onMenu={handleMenu}
        />
      )}

      {audioSettingsOpen && hud.audio && (
        <AudioSettingsModal
          audio={hud.audio}
          onClose={handleCloseAudioSettings}
          onToggleMute={handleToggleMute}
          onMusicVolume={handleMusicVolume}
          onSfxVolume={handleSfxVolume}
        />
      )}
    </div>
  );
}
