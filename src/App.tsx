import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { itemById, STARTING_GEAR } from './data/items';
import type { AttributeId } from './data/attributes';
import {
  createGameEngine,
  type EngineStateSnapshot,
  type GameEngine,
} from './game/engine';
import type { MinimapState } from './game/minimap';
import {
  browserStorage,
  deleteSave,
  listSaveSummaries,
  loadSettings,
  newestSaveSlot,
  readSave,
  storeSettings,
  writeSave,
  type GameSettings,
  type SaveSlotId,
  type SaveSlotSummary,
} from './game/save';
import type { ActId, EquipmentSlot } from './game/types';
import { Hud } from './ui/Hud';
import { MainMenu } from './ui/Menus';
import { RotateDeviceOverlay } from './ui/RotateDeviceOverlay';
import { IntroOverlay } from './ui/IntroOverlay';

// React shell: main menu -> intro -> gameplay, with save slots,
// autosave, options and inventory. The engine owns the 3D world;
// this shell owns screens, settings and persistence (game/save.ts).

// Dev/screenshot deep link: ?demo=showcase seeds a rich save (all
// rarities) so menu/inventory presentation can be judged with real UI.
function seedShowcaseDemo(): void {
  const storage = browserStorage();
  if (!storage) return;
  const rolled = (
    uid: string, baseItemId: string, name: string,
    rarity: 'common' | 'magic' | 'rare' | 'legendary',
    slot: EquipmentSlot, damage: number, defense: number, blockChance = 0,
  ) => ({
    uid, baseItemId, name, rarity, itemLevel: 8, slot,
    modelKey: itemById(baseItemId)?.modelKey ?? baseItemId,
    damage, defense, blockChance,
    affixes: rarity === 'common' ? [] : [
      { affixId: 'of-the-bear', statKey: 'bonusStrength' as const, value: 4, text: '+4 Strength' },
      { affixId: 'keen', statKey: 'bonusCritChance' as const, value: 0.04, text: '+4% Crit Chance' },
    ],
    specialEffect: baseItemId === 'katana-rootfang'
      ? 'Whirlwind leaves a ring of burning roots that damages enemies standing in it.'
      : undefined,
  });
  const state = {
    actId: 'act1-forest' as const,
    zoneId: 'emberfall-village',
    sliceStage: 'bridge' as const,
    heroPosition: { x: 0, z: 14, rotationY: Math.PI },
    heroHealth: 132,
    heroHealthPercent: 88,
    progression: {
      level: 7, experience: 210, unspentPoints: 6,
      allocated: { strength: 6, dexterity: 3, vitality: 4, spirit: 2 },
    },
    gold: 486,
    potions: 4,
    inventory: [
      rolled('demo-legendary', 'katana-rootfang', 'Rootfang, Blade of the Grove', 'legendary', 'rightHand', 26, 0),
      rolled('demo-rare-sword', 'sword-knight', 'Grimfang Knight\'s Sword', 'rare', 'rightHand', 15, 0),
      rolled('demo-magic-sword', 'katana-chipped', 'Ember-Touched Chipped Katana', 'magic', 'rightHand', 9, 0),
      rolled('demo-common-sword', 'sword-rusty', 'Rusty Sword', 'common', 'rightHand', 4, 0),
      rolled('demo-rare-armor', 'armor-darksteel', 'Hollowward Darksteel Lamellar', 'rare', 'chest', 0, 11),
      rolled('demo-magic-armor', 'armor-leather', 'Sturdy Worn Leather', 'magic', 'chest', 0, 5),
      rolled('demo-legendary-helm', 'helmet-bellwarden', 'Bellwarden Kabuto', 'legendary', 'head', 0, 10),
      rolled('demo-rare-shield', 'shield-round', 'Mistveil Vale Round Shield', 'rare', 'leftHand', 0, 7, 0.3),
    ],
    equippedRolledItems: {},
    equippedBaseItemIds: { ...STARTING_GEAR },
    defeatedBossIds: [],
    talkedNpcIds: ['elder-matsu'],
    consequences: {
      flags: {}, reputation: { 'emberfall-village': 10, 'shrine-keepers': 0, deserters: 0, merchants: 5, spirits: 0 },
      npcStates: {}, priceModifierPercent: { 'emberfall-village': 0, 'shrine-keepers': 0, deserters: 0, merchants: 0, spirits: 0 },
      allies: [], unlockedSecretBossIds: [], completedVariantIds: [], lastFiredZoneByTemplate: {},
      questStates: { 'blacksmiths-apprentice': { questId: 'blacksmiths-apprentice', currentStepId: 'find-apprentice', status: 'active' as const, choicesMade: [] } },
    },
  };
  writeSave(storage, 'slot1', state, 2745);
  writeSave(storage, 'autosave', state, 2810);
  storeSettings(storage, { ...loadSettings(storage), language: 'en' });
}

export default function App() {
  const demoSeededRef = useRef(false);
  if (!demoSeededRef.current) {
    demoSeededRef.current = true;
    if (new URLSearchParams(window.location.search).get('demo') === 'showcase') {
      seedShowcaseDemo();
    }
  }
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const storageRef = useRef(browserStorage());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings(storageRef.current));
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [summaries, setSummaries] = useState<Partial<Record<SaveSlotId, SaveSlotSummary>>>(
    () => listSaveSummaries(storageRef.current),
  );
  // Deep links (?slice=, ?boss=, ?pack=, ?fx=, ?introScene=) skip the
  // main menu for testing/screenshots, exactly as before.
  const [screen, setScreen] = useState<'main-menu' | 'playing'>(() => {
    const params = new URLSearchParams(window.location.search);
    const deepLink =
      params.has('slice') || params.has('zone') ||
      params.has('boss') ||
      params.has('pack') ||
      params.has('fx') ||
      params.has('introScene') ||
      params.get('intro') === 'skip' ||
      params.get('screen') === 'playing';
    return deepLink ? 'playing' : 'main-menu';
  });
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const [currentAct, setCurrentAct] = useState<ActId>('act1-forest');
  const [engineState, setEngineState] = useState<EngineStateSnapshot | null>(null);
  const engineStateRef = useRef<EngineStateSnapshot | null>(null);
  engineStateRef.current = engineState;
  const [minimapState, setMinimapState] = useState<MinimapState | null>(null);
  const [equippedItemIds, setEquippedItemIds] =
    useState<Partial<Record<EquipmentSlot, string>>>(STARTING_GEAR);
  const [activeSlot, setActiveSlot] = useState<SaveSlotId>('slot1');
  const [autosaveNotice, setAutosaveNotice] = useState(false);
  // CSS-rotated landscape fallback (iOS Safari has no orientation
  // lock): 'rotated' turns the stage 90deg in portrait, 'portrait'
  // dismisses the rotate prompt and plays upright. null = prompt.
  const [landscapeFallback, setLandscapeFallback] = useState<'rotated' | 'portrait' | null>(null);
  useEffect(() => {
    if (!landscapeFallback) return;
    // Stage size changed without a window resize; tell the engine.
    const frame = window.requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    return () => window.cancelAnimationFrame(frame);
  }, [landscapeFallback]);
  const playTimeBaseRef = useRef(0);
  const playSessionStartedRef = useRef<number | null>(null);

  const refreshSummaries = useCallback((): void => {
    setSummaries(listSaveSummaries(storageRef.current));
  }, []);

  const currentPlayTime = useCallback((): number => {
    const sessionSeconds = playSessionStartedRef.current
      ? (Date.now() - playSessionStartedRef.current) / 1000
      : 0;
    return playTimeBaseRef.current + sessionSeconds;
  }, []);

  const saveToSlot = useCallback(
    (slotId: SaveSlotId, quiet = false): boolean => {
      const engine = engineRef.current;
      if (!engine) return false;
      const written = writeSave(
        storageRef.current,
        slotId,
        engine.exportSaveState(),
        currentPlayTime(),
      );
      if (written) {
        refreshSummaries();
        if (slotId === 'autosave' && !quiet) {
          setAutosaveNotice(true);
          window.setTimeout(() => setAutosaveNotice(false), 2200);
        }
      }
      return Boolean(written);
    },
    [currentPlayTime, refreshSummaries],
  );

  const applySettings = useCallback((next: GameSettings): void => {
    setSettings(next);
    storeSettings(storageRef.current, next);
    engineRef.current?.setAudioSettings({
      masterVolume: next.masterVolume,
      musicVolume: next.musicVolume,
      sfxVolume: next.sfxVolume,
      ambientVolume: next.ambientVolume,
      muted: next.muted,
    });
    engineRef.current?.setQuality(next.quality);
  }, []);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }
    const startInMenu = screenRef.current === 'main-menu';
    const engine = createGameEngine(
      containerRef.current,
      {
        onStateChange: setEngineState,
        onMinimapUpdate: setMinimapState,
      },
      { startInMenu },
    );
    engineRef.current = engine;
    const initial = settingsRef.current;
    engine.setAudioSettings({
      masterVolume: initial.masterVolume,
      musicVolume: initial.musicVolume,
      sfxVolume: initial.sfxVolume,
      ambientVolume: initial.ambientVolume,
      muted: initial.muted,
    });
    engine.setQuality(initial.quality);
    const params = new URLSearchParams(window.location.search);
    const bossParam = params.get('boss');
    const packParam = params.get('pack');
    const sliceParam = params.get('slice');
    if (params.get('demo') === 'showcase' && params.get('screen') === 'playing') {
      const demoSave = readSave(storageRef.current, 'autosave');
      if (demoSave) {
        engine.importSaveState(demoSave.state);
        engine.setPaused(params.has('pause'));
      }
    } else if (params.get('zone')) {
      engine.startAtZone(params.get('zone') as string);
    } else if (sliceParam === 'village' || sliceParam === 'bridge' || sliceParam === 'kiba') {
      engine.startSliceAt(sliceParam);
    } else if (bossParam) {
      engine.spawnBossArena(bossParam);
    } else if (packParam) {
      engine.spawnArenaPack(packParam);
    }
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Engine mounts once; screen/settings flow through refs + setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autosave: every 20s while playing (not in intro/menu/dead), plus
  // when the tab hides. Quiet writes; a small toast confirms.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const state = engineStateRef.current;
      if (screenRef.current === 'playing' && state && !state.intro && !state.heroDead) {
        saveToSlot('autosave');
      }
    }, 20000);
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden' && screenRef.current === 'playing') {
        saveToSlot('autosave', true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [saveToSlot]);

  function beginPlaying(playTimeBase: number): void {
    playTimeBaseRef.current = playTimeBase;
    playSessionStartedRef.current = Date.now();
    setScreen('playing');
    engineRef.current?.setPaused(false);
  }

  function syncEquippedFromEngine(): void {
    const snapshot = engineRef.current?.getStateSnapshot();
    if (snapshot) {
      setEquippedItemIds(snapshot.equippedBaseItemIds);
      setCurrentAct(snapshot.actId);
    }
  }

  function handleNewGame(slotId: SaveSlotId): void {
    setActiveSlot(slotId);
    engineRef.current?.newGame(true);
    syncEquippedFromEngine();
    beginPlaying(0);
    // Stamp the slot immediately so Continue works even before autosave.
    window.setTimeout(() => saveToSlot(slotId, true), 50);
  }

  function handleLoad(slotId: SaveSlotId): void {
    const saveFile = readSave(storageRef.current, slotId);
    if (!saveFile || !engineRef.current) return;
    setActiveSlot(slotId === 'autosave' ? 'slot1' : slotId);
    engineRef.current.importSaveState(saveFile.state);
    syncEquippedFromEngine();
    beginPlaying(saveFile.playTimeSeconds);
  }

  function handleContinue(): void {
    const slotId = newestSaveSlot(summaries);
    if (slotId) handleLoad(slotId);
  }

  function handleDeleteSave(slotId: SaveSlotId): void {
    deleteSave(storageRef.current, slotId);
    refreshSummaries();
  }

  function handleSaveAndMainMenu(): void {
    saveToSlot(activeSlot, true);
    saveToSlot('autosave', true);
    playSessionStartedRef.current = null;
    setScreen('main-menu');
    engineRef.current?.setPaused(true);
    refreshSummaries();
  }

  function handleSelectAct(actId: ActId): void {
    setCurrentAct(actId);
    engineRef.current?.setAct(actId);
  }

  function handleEquipItem(itemId: string): void {
    const item = itemById(itemId);
    if (!item || !engineRef.current?.equipItem(itemId)) {
      return;
    }
    setEquippedItemIds((previous) => ({ ...previous, [item.slot]: itemId }));
  }

  function handleAllocateAttribute(attributeId: AttributeId): void {
    engineRef.current?.allocateAttribute(attributeId);
  }

  function handleResolveEventChoice(choiceId: string): void {
    engineRef.current?.resolveEventChoice(choiceId);
  }

  function handleUnequipSlot(slot: EquipmentSlot): void {
    engineRef.current?.unequipSlot(slot);
    setEquippedItemIds((previous) => {
      const next = { ...previous };
      delete next[slot];
      return next;
    });
  }

  const continueSlot = useMemo(() => newestSaveSlot(summaries), [summaries]);

  return (
    <div className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-black">
     <div
       className={`absolute inset-0${landscapeFallback === 'rotated' ? ' forced-landscape-stage' : ''}`}
     >
      <div ref={containerRef} className="absolute inset-0" />
      {screen === 'playing' && !engineState?.intro && (
        <Hud
          currentAct={currentAct}
          equippedItemIds={equippedItemIds}
          engineState={engineState}
          onSelectAct={handleSelectAct}
          onEquipItem={handleEquipItem}
          onUnequipSlot={handleUnequipSlot}
          onAllocateAttribute={handleAllocateAttribute}
          minimapState={minimapState}
          onResolveEventChoice={handleResolveEventChoice}
          onInteract={() => engineRef.current?.interact()}
          onDialogueAction={(actionId) => engineRef.current?.resolveDialogueAction(actionId)}
          stageRotated={landscapeFallback === 'rotated'}
          onTouchMove={(screenX, screenY) => engineRef.current?.setTouchMove(screenX, screenY)}
          onAttackStart={() => engineRef.current?.touchAttackStart()}
          onAttackEnd={() => engineRef.current?.touchAttackEnd()}
          onUseSkill={(skillId) => engineRef.current?.useSkill(skillId)}
          onDodge={() => engineRef.current?.dodge()}
          onSetBlocking={(held) => engineRef.current?.setBlocking(held)}
          onUsePotion={() => engineRef.current?.usePotion()}
          onRespawn={() => engineRef.current?.respawn()}
          onSetPaused={(paused) => engineRef.current?.setPaused(paused)}
          settings={settings}
          onSettingsChange={applySettings}
          saveSummaries={summaries}
          onSaveToSlot={(slotId) => {
            setActiveSlot(slotId);
            saveToSlot(slotId, true);
          }}
          onLoadSlot={handleLoad}
          onDeleteSave={handleDeleteSave}
          onSaveAndMainMenu={handleSaveAndMainMenu}
          onEquipRolled={(itemUid) => engineRef.current?.equipRolledItem(itemUid)}
          autosaveNotice={autosaveNotice}
          initialMenuTab={
            (new URLSearchParams(window.location.search).get('pause') as
              | 'character'
              | 'inventory'
              | 'save'
              | 'options'
              | null) ?? undefined
          }
        />
      )}
      {screen === 'playing' && engineState?.intro && (
        <IntroOverlay
          intro={engineState.intro}
          onSkip={() => engineRef.current?.skipIntro()}
          language={settings.language}
          narrationEnabled={settings.narrationEnabled}
          subtitlesEnabled={settings.subtitlesEnabled}
          onLanguageChange={(language) => applySettings({ ...settings, language })}
        />
      )}
      {screen === 'main-menu' && (
        <MainMenu
          settings={settings}
          summaries={summaries}
          continueSlot={continueSlot}
          onSettingsChange={applySettings}
          onContinue={handleContinue}
          onNewGame={handleNewGame}
          onLoad={handleLoad}
          onDelete={handleDeleteSave}
          initialView={
            (new URLSearchParams(window.location.search).get('menu') as
              | 'main'
              | 'new'
              | 'load'
              | 'options'
              | null) ?? 'main'
          }
        />
      )}
     </div>
      {landscapeFallback === null && (
        <RotateDeviceOverlay
          enabled={settings.landscapeLock}
          onPlayLandscape={() => setLandscapeFallback('rotated')}
          onPlayPortrait={() => setLandscapeFallback('portrait')}
        />
      )}
    </div>
  );
}
