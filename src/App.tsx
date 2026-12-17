import { useEffect, useRef, useState } from 'react';
import { itemById, STARTING_GEAR } from './data/items';
import type { AttributeId } from './data/attributes';
import {
  createGameEngine,
  type EngineStateSnapshot,
  type GameEngine,
} from './game/engine';
import type { MinimapState } from './game/minimap';
import type { ActId, EquipmentSlot } from './game/types';
import { Hud } from './ui/Hud';
import { RotateDeviceOverlay } from './ui/RotateDeviceOverlay';
import { IntroOverlay } from './ui/IntroOverlay';

// React shell: mounts the Three.js canvas and overlays the HUD.
// Game state that React needs (act, equipped items) lives here; the engine
// owns everything inside the 3D world.
export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [currentAct, setCurrentAct] = useState<ActId>('act1-forest');
  const [engineState, setEngineState] = useState<EngineStateSnapshot | null>(null);
  const [minimapState, setMinimapState] = useState<MinimapState | null>(null);
  const [equippedItemIds, setEquippedItemIds] =
    useState<Partial<Record<EquipmentSlot, string>>>(STARTING_GEAR);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }
    const engine = createGameEngine(containerRef.current, {
      onStateChange: setEngineState,
      onMinimapUpdate: setMinimapState,
    });
    engineRef.current = engine;
    // Demo deep-links: ?boss=kiba-alpha spawns a boss arena,
    // ?pack=wolves|mixed|oni|bandits spawns an enemy pack.
    const params = new URLSearchParams(window.location.search);
    const bossParam = params.get('boss');
    const packParam = params.get('pack');
    const sliceParam = params.get('slice');
    if (sliceParam === 'village' || sliceParam === 'bridge' || sliceParam === 'kiba') {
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
  }, []);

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

  return (
    <div className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-black">
      <div ref={containerRef} className="absolute inset-0" />
      {!engineState?.intro && (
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
        onTouchMove={(screenX, screenY) => engineRef.current?.setTouchMove(screenX, screenY)}
        onAttackStart={() => engineRef.current?.touchAttackStart()}
        onAttackEnd={() => engineRef.current?.touchAttackEnd()}
        onUseSkill={(skillId) => engineRef.current?.useSkill(skillId)}
        onDodge={() => engineRef.current?.dodge()}
        onSetBlocking={(held) => engineRef.current?.setBlocking(held)}
        onUsePotion={() => engineRef.current?.usePotion()}
        onRespawn={() => engineRef.current?.respawn()}
        onSetPaused={(paused) => engineRef.current?.setPaused(paused)}
      />
      )}
      {engineState?.intro && (
        <IntroOverlay
          intro={engineState.intro}
          onSkip={() => engineRef.current?.skipIntro()}
        />
      )}
      <RotateDeviceOverlay />
    </div>
  );
}
