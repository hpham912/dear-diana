import { useEffect, useRef, useState } from 'react';
import { ATTRIBUTES, type AttributeId } from '../data/attributes';
import { SKILLS } from '../data/skills';
import type { EngineStateSnapshot } from '../game/engine';
import type { MinimapState } from '../game/minimap';
import type { ActId, EquipmentSlot, HeroSkillId } from '../game/types';
import { Minimap } from './Minimap';
import { COPY, uiText } from './translations';
import { InventoryScreen, OptionsPanel, SaveSlotList } from './Menus';
import type { GameSettings, SaveSlotId, SaveSlotSummary } from '../game/save';

// Immersive HUD (Hoang feedback): the world carries the screen.
// Objectives, stats, gear and act switching live in the pause menu;
// boss bar sits at the top Diablo-style; minimap is off unless the
// player turns it on in the menu. What remains in play: a health
// orb, touch controls, skill buttons, potion — small, translucent,
// and fading when nothing is happening.

interface HudProps {
  currentAct: ActId;
  equippedItemIds: Partial<Record<EquipmentSlot, string>>;
  engineState: EngineStateSnapshot | null;
  onSelectAct: (actId: ActId) => void;
  onEquipItem: (itemId: string) => void;
  onUnequipSlot: (slot: EquipmentSlot) => void;
  onAllocateAttribute: (attributeId: AttributeId) => void;
  minimapState: MinimapState | null;
  onResolveEventChoice: (choiceId: string) => void;
  onInteract: () => void;
  onDialogueAction: (actionId: string) => void;
  stageRotated?: boolean;
  onTouchMove: (screenX: number, screenY: number) => void;
  onAttackStart: () => void;
  onAttackEnd: () => void;
  onUseSkill: (skillId: HeroSkillId) => void;
  onDodge: () => void;
  onSetBlocking: (held: boolean) => void;
  onUsePotion: () => void;
  onRespawn: () => void;
  onSetPaused: (paused: boolean) => void;
  settings: GameSettings;
  onSettingsChange: (settings: GameSettings) => void;
  saveSummaries: Partial<Record<SaveSlotId, SaveSlotSummary>>;
  onSaveToSlot: (slotId: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSave: (slotId: SaveSlotId) => void;
  onSaveAndMainMenu: () => void;
  onEquipRolled: (itemUid: string) => void;
  autosaveNotice: boolean;
  initialMenuTab?: 'character' | 'inventory' | 'save' | 'options';
}

const OBJECTIVE_BY_STAGE = {
  village: COPY.objectiveVillage,
  bridge: COPY.objectiveBridge,
  kiba: COPY.objectiveKiba,
  complete: COPY.objectiveComplete,
} as const;

const ZONE_BY_STAGE = {
  village: COPY.zoneVillage,
  bridge: COPY.zoneBridge,
  kiba: COPY.zoneKiba,
  complete: COPY.zoneComplete,
} as const;

const HUD_SKILLS = SKILLS.filter((skill) => skill.id !== 'slash-combo');

export function Hud({
  currentAct,
  equippedItemIds,
  engineState,
  onSelectAct,
  onEquipItem,
  onUnequipSlot,
  onAllocateAttribute,
  minimapState,
  onResolveEventChoice,
  onInteract,
  onDialogueAction,
  stageRotated = false,
  onTouchMove,
  onAttackStart,
  onAttackEnd,
  onUseSkill,
  onDodge,
  onSetBlocking,
  onUsePotion,
  onRespawn,
  onSetPaused,
  settings,
  onSettingsChange,
  saveSummaries,
  onSaveToSlot,
  onLoadSlot,
  onDeleteSave,
  onSaveAndMainMenu,
  onEquipRolled,
  autosaveNotice,
  initialMenuTab,
}: HudProps) {
  const text = uiText(settings.language);
  const [menuTab, setMenuTab] = useState<'character' | 'inventory' | 'save' | 'options'>(initialMenuTab ?? 'character');
  const [menuOpen, setMenuOpen] = useState(Boolean(initialMenuTab));
  const showMinimap = settings.showMinimap;
  const [controlsAwake, setControlsAwake] = useState(true);
  const [joystickKnob, setJoystickKnob] = useState({ offsetX: 0, offsetY: 0 });
  const joystickPointerId = useRef<number | null>(null);
  const idleTimer = useRef<number | null>(null);

  // Controls fade after a few quiet seconds; any touch, boss fight,
  // charge, or low health wakes them back up.
  const forcedAwake = Boolean(
    engineState?.boss ||
      (engineState && engineState.chargeFraction > 0) ||
      (engineState && engineState.heroHealth < engineState.heroMaxHealth * 0.45),
  );
  function wakeControls(): void {
    setControlsAwake(true);
    if (idleTimer.current !== null) {
      window.clearTimeout(idleTimer.current);
    }
    idleTimer.current = window.setTimeout(() => setControlsAwake(false), 4200);
  }
  useEffect(() => {
    wakeControls();
    return () => {
      if (idleTimer.current !== null) {
        window.clearTimeout(idleTimer.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const controlsOpacity = controlsAwake || forcedAwake || menuOpen ? 1 : 0.38;

  function setMenu(nextOpen: boolean): void {
    setMenuOpen(nextOpen);
    onSetPaused(nextOpen);
    wakeControls();
  }

  function handleJoystickPointer(event: React.PointerEvent<HTMLDivElement>): void {
    const bounds = event.currentTarget.getBoundingClientRect();
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    // CSS-rotated stage (portrait phone, landscape game): screen
    // axes map to stage axes as localX = screenY, localY = -screenX,
    // and the bounding rect's width/height are swapped visually.
    const screenDeltaX = event.clientX - centerX;
    const screenDeltaY = event.clientY - centerY;
    const rawX = stageRotated
      ? screenDeltaY / (bounds.height / 2)
      : screenDeltaX / (bounds.width / 2);
    const rawY = stageRotated
      ? -screenDeltaX / (bounds.width / 2)
      : screenDeltaY / (bounds.height / 2);
    const magnitude = Math.hypot(rawX, rawY);
    const clampedScale = magnitude > 1 ? 1 / magnitude : 1;
    const moveX = rawX * clampedScale;
    const moveY = rawY * clampedScale;
    setJoystickKnob({ offsetX: moveX * 30, offsetY: moveY * 30 });
    onTouchMove(moveX, moveY);
  }

  function releaseJoystick(): void {
    joystickPointerId.current = null;
    setJoystickKnob({ offsetX: 0, offsetY: 0 });
    onTouchMove(0, 0);
  }

  const healthFraction = engineState
    ? Math.max(0, Math.min(1, engineState.heroHealth / Math.max(1, engineState.heroMaxHealth)))
    : 1;

  return (
    <div
      className="pointer-events-none absolute inset-0"
      onPointerDown={wakeControls}
    >
      {/* Boss bar — top of screen, Diablo-style. Name, rank, HP, poise. */}
      {engineState?.boss && !menuOpen && (
        <div className="hud-boss-bar pointer-events-none absolute inset-x-0 mx-auto w-full max-w-xl px-4">
          <p className="text-center text-[10px] font-bold tracking-[0.35em] text-red-400/90 uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
            {engineState.boss.rankTitle}
          </p>
          <p className="text-center text-lg leading-tight font-black tracking-wide text-stone-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
            {engineState.boss.name}
            <span className="ml-2 text-xs font-semibold text-stone-300 italic">
              {engineState.boss.title}
            </span>
          </p>
          <div className="mt-1.5 h-3 overflow-hidden rounded-sm border border-stone-500/60 bg-black/70 shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
            <div
              className="h-full bg-gradient-to-b from-red-500 to-red-800 transition-all duration-150"
              style={{ width: `${engineState.boss.healthFraction * 100}%` }}
            />
          </div>
          <div
            className="mx-auto mt-1 h-1 w-3/4 overflow-hidden rounded-sm bg-black/60"
            aria-label={COPY.poiseLabel}
          >
            <div
              className="h-full bg-amber-400/90 transition-all duration-100"
              style={{ width: `${engineState.boss.poiseFraction * 100}%` }}
            />
          </div>
          {engineState.boss.finisherReady && (
            <p className="mt-2 animate-pulse text-center text-sm font-black tracking-widest text-amber-300 uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
              {COPY.finisherPrompt}
              {engineState.boss.finisherName ? `: ${engineState.boss.finisherName}` : ''}
            </p>
          )}
        </div>
      )}

      {/* Boss intro card — brief, then only the top bar remains. */}
      {engineState?.bossIntro && !menuOpen && (
        <div className="pointer-events-none absolute inset-x-0 top-[22%] text-center">
          <p className="text-[11px] font-bold tracking-[0.35em] text-red-400 uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
            {engineState.bossIntro.rankTitle}
          </p>
          <h2 className="mt-1 text-4xl font-black tracking-wide text-stone-100 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            {engineState.bossIntro.name}
          </h2>
          <p className="mt-1 text-sm text-stone-300 italic drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
            {engineState.bossIntro.title}
          </p>
        </div>
      )}

      {/* Menu button — the only permanent chrome besides controls. */}
      {!menuOpen && (
        <button
          type="button"
          data-hud-control
          onClick={() => setMenu(true)}
          className="hud-menu-button pointer-events-auto absolute rounded-full border border-stone-500/40 bg-black/45 px-3.5 py-1.5 text-[11px] font-bold tracking-widest text-stone-200 uppercase backdrop-blur-sm transition-opacity duration-700 hover:bg-black/70"
          style={{ opacity: controlsOpacity }}
        >
          {text.options === 'Options' ? COPY.menuButton : 'Menu'}
          {(engineState?.unspentPoints ?? 0) > 0 && (
            <span className="absolute -top-1 -right-1 h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
          )}
        </button>
      )}

      {autosaveNotice && !menuOpen && (
        <p className="pointer-events-none absolute right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] rounded-full bg-black/60 px-3 py-1 text-[10px] font-black tracking-widest text-emerald-200 uppercase">
          {text.autosaved}
        </p>
      )}

      {/* Minimap only if the player opted in from the menu. */}
      {showMinimap && !menuOpen && (
        <div
          className="hud-minimap pointer-events-none absolute origin-top-right scale-[0.62] opacity-80 md:scale-90"
          aria-label={COPY.minimapLabel}
        >
          <Minimap state={minimapState} />
        </div>
      )}

      {engineState?.heroDead && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/60">
          <h2 className="text-5xl font-black tracking-[0.2em] text-red-700 uppercase">
            {COPY.youDied}
          </h2>
          <p className="mt-3 text-sm text-stone-300">{COPY.respawnHint}</p>
          <button
            type="button"
            onClick={onRespawn}
            className="pointer-events-auto mt-4 rounded bg-red-900 px-5 py-2.5 text-sm font-bold text-red-100 hover:bg-red-800"
          >
            {COPY.respawnButton}
          </button>
        </div>
      )}

      {/* Interaction panels (event / dialogue / talk) — only while used. */}
      <div className="hud-interaction-panel absolute inset-x-0 flex flex-col items-center px-3">
        {engineState?.executable && !engineState.boss?.finisherReady && !menuOpen && (
          <p className="mb-2 rounded-full bg-red-950/80 px-3 py-1 text-center text-[11px] font-bold text-red-100">
            {COPY.executePrompt}: {engineState.executable.executionName} (
            {engineState.executable.enemyName})
          </p>
        )}
        {engineState?.activeEvent && !menuOpen && (
          <div className="hud-dialogue-panel pointer-events-auto w-full max-w-md rounded-lg border border-amber-700/60 bg-black/80 px-4 py-3 backdrop-blur-sm">
            <p className="text-[10px] font-bold tracking-widest text-amber-400 uppercase">
              {COPY.eventLabel}
            </p>
            <h2 className="text-base font-bold text-amber-100">{engineState.activeEvent.title}</h2>
            {engineState.activeEvent.dialogue.map((line) => (
              <p key={line} className="mt-1 text-xs text-stone-300 italic">
                {line}
              </p>
            ))}
            <div className="mt-3 flex flex-col gap-1.5">
              {engineState.activeEvent.choices.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  title={choice.description}
                  onClick={() => onResolveEventChoice(choice.id)}
                  className="rounded bg-stone-800 px-3 py-2 text-left text-xs text-stone-200 hover:bg-emerald-900"
                >
                  <span className="font-semibold">{choice.label}</span>
                  <span className="block text-[11px] text-stone-400">{choice.description}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {engineState?.dialogue && !menuOpen && (
          <div
            data-hud-control
            className="hud-dialogue-panel pointer-events-auto w-full max-w-lg rounded-lg border border-amber-700/60 bg-black/85 px-4 py-3 backdrop-blur-sm"
          >
            <p className="text-sm font-black text-amber-100">
              {engineState.dialogue.npcName}
              <span className="ml-2 text-[10px] font-bold tracking-widest text-stone-400 uppercase">
                {engineState.dialogue.npcRole}
              </span>
            </p>
            {engineState.dialogue.lines.map((line) => (
              <p key={line} className="mt-1.5 text-[13px] leading-snug text-stone-200">
                {line}
              </p>
            ))}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {engineState.dialogue.actions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => onDialogueAction(action.id)}
                  className={`rounded px-3 py-2 text-xs font-semibold ${
                    action.id === 'close'
                      ? 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                      : 'bg-emerald-900 text-emerald-100 hover:bg-emerald-800'
                  }`}
                >
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {engineState?.interactNpcName && !engineState.dialogue && !menuOpen && (
          <button
            type="button"
            onClick={onInteract}
            className="pointer-events-auto rounded-full bg-amber-800/90 px-4 py-2 text-xs font-black tracking-wide text-amber-50 shadow-lg hover:bg-amber-700"
          >
            {COPY.talkPrompt}: {engineState.interactNpcName}
          </button>
        )}
      </div>

      {/* Deflect pulse: white-gold vignette flash + chain counter. */}
      {engineState && engineState.deflectFlashAt > 0 && (
        <div
          key={engineState.deflectFlashAt}
          className="deflect-flash pointer-events-none absolute inset-0 z-20"
        />
      )}
      {engineState && engineState.deflectChain > 1 && (
        <p className="pointer-events-none absolute top-[22%] left-1/2 z-20 -translate-x-1/2 text-lg font-black tracking-[0.3em] text-amber-200 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
          {COPY.deflectLabel} x{engineState.deflectChain}
        </p>
      )}

      {/* Bottom controls: joystick, health orb, skills, potion, attack. */}
      {!menuOpen && (
        <div
          className="hud-bottom-controls absolute inset-x-0 bottom-0 flex items-end justify-between transition-opacity duration-700"
          style={{ opacity: controlsOpacity }}
        >
          <div className="flex items-end gap-3">
            <div
              data-hud-control
              role="application"
              aria-label="Move joystick"
              className="hud-joystick pointer-events-auto relative h-28 w-28 touch-none rounded-full border border-stone-400/30 bg-black/30 backdrop-blur-[2px] select-none"
              onPointerDown={(event) => {
                joystickPointerId.current = event.pointerId;
                event.currentTarget.setPointerCapture(event.pointerId);
                handleJoystickPointer(event);
              }}
              onPointerMove={(event) => {
                if (joystickPointerId.current === event.pointerId) {
                  handleJoystickPointer(event);
                }
              }}
              onPointerUp={releaseJoystick}
              onPointerCancel={releaseJoystick}
            >
              <div
                className="hud-joystick-knob absolute top-1/2 left-1/2 h-12 w-12 rounded-full border border-stone-300/40 bg-stone-700/60"
                style={{
                  transform: `translate(calc(-50% + ${joystickKnob.offsetX}px), calc(-50% + ${joystickKnob.offsetY}px))`,
                }}
              />
            </div>
            {/* Health orb, Diablo-style. */}
            <div className="flex flex-col items-center gap-1 pb-1">
              <div
                className="hud-health-orb relative h-16 w-16 overflow-hidden rounded-full border-2 border-stone-500/50 bg-black/60 shadow-[0_4px_16px_rgba(0,0,0,0.8)]"
                aria-label={`${COPY.healthLabel} ${engineState?.heroHealth ?? 0}/${engineState?.heroMaxHealth ?? 0}`}
              >
                <div
                  className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-red-900 via-red-700 to-red-500 transition-all duration-200"
                  style={{ height: `${healthFraction * 100}%` }}
                />
                <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_35%_25%,rgba(255,255,255,0.28),transparent_55%)]" />
                <p className="absolute inset-0 flex items-center justify-center text-[11px] font-black text-red-50 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                  {engineState?.heroHealth ?? '—'}
                </p>
              </div>
              <p className="text-[10px] font-bold tracking-widest text-stone-300/90 uppercase drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                {COPY.levelLabel} {engineState?.level ?? 1}
              </p>
              {/* Stamina (green) + posture (amber, fills = danger). */}
              <div className="h-1 w-14 overflow-hidden rounded bg-black/60">
                <div
                  className="h-full bg-emerald-400/90 transition-all duration-150"
                  style={{ width: `${(engineState?.staminaFraction ?? 1) * 100}%` }}
                />
              </div>
              <div className="h-1 w-14 overflow-hidden rounded bg-black/60">
                <div
                  className="h-full bg-amber-400 transition-all duration-150"
                  style={{ width: `${(engineState?.postureFraction ?? 0) * 100}%` }}
                />
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex items-end gap-2.5" data-hud-control>
            <div className="flex flex-col items-center gap-2 pb-1">
              <button
                type="button"
                onClick={onUsePotion}
                className="rounded-full border border-red-400/40 bg-red-950/70 px-3 py-1.5 text-[11px] font-bold text-red-100 backdrop-blur-[2px] hover:bg-red-900/80"
              >
                {COPY.potionButton} ({engineState?.potions ?? 0})
              </button>
              <div className="flex gap-1.5">
                {HUD_SKILLS.map((skill) => {
                  const cooldownRemaining = engineState?.skillCooldowns[skill.id] ?? 0;
                  const cooldownFraction =
                    skill.cooldownSeconds > 0
                      ? Math.min(1, cooldownRemaining / skill.cooldownSeconds)
                      : 0;
                  return (
                    <button
                      key={skill.id}
                      type="button"
                      title={`${skill.name} — ${skill.description}`}
                      disabled={cooldownRemaining > 0}
                      onClick={() => onUseSkill(skill.id)}
                      className="hud-skill-button relative h-12 w-12 overflow-hidden rounded-full border border-emerald-400/40 bg-emerald-950/65 text-[10px] font-black tracking-wide text-emerald-100 backdrop-blur-[2px] hover:bg-emerald-900/75 disabled:text-stone-400"
                    >
                      <span
                        className="absolute inset-x-0 bottom-0 bg-black/65"
                        style={{ height: `${cooldownFraction * 100}%` }}
                      />
                      <span className="relative">
                        {cooldownRemaining > 0
                          ? Math.ceil(cooldownRemaining)
                          : COPY.skillLabels[skill.id as keyof typeof COPY.skillLabels]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-col items-center gap-2 pb-1">
              <button
                type="button"
                aria-label={COPY.dodgeButton}
                className="hud-action-button h-14 w-14 touch-none rounded-full border border-sky-400/45 bg-sky-950/65 text-[9px] font-black tracking-widest text-sky-100 backdrop-blur-[2px] select-none active:bg-sky-800/80"
                onPointerDown={(event) => {
                  event.preventDefault();
                  onDodge();
                }}
                onContextMenu={(event) => event.preventDefault()}
              >
                {COPY.dodgeButton}
              </button>
              <button
                type="button"
                aria-label={COPY.blockButton}
                className={`hud-action-button h-14 w-14 touch-none rounded-full border text-[9px] font-black tracking-widest backdrop-blur-[2px] select-none ${
                  engineState?.blocking
                    ? 'border-amber-300 bg-amber-700/85 text-amber-50'
                    : 'border-stone-400/45 bg-stone-900/65 text-stone-100 active:bg-stone-700/80'
                }`}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  onSetBlocking(true);
                }}
                onPointerUp={() => onSetBlocking(false)}
                onPointerCancel={() => onSetBlocking(false)}
                onContextMenu={(event) => event.preventDefault()}
              >
                {COPY.blockButton}
              </button>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              {engineState?.comboMoveName && (
                <p className="rounded bg-black/45 px-2 py-0.5 text-[10px] font-black tracking-widest text-amber-200/95">
                  {engineState.comboMoveName}
                </p>
              )}
              {engineState && engineState.chargeFraction > 0 && (
                <div className="h-1.5 w-20 overflow-hidden rounded bg-black/60">
                  <div
                    className="h-full bg-orange-500"
                    style={{ width: `${engineState.chargeFraction * 100}%` }}
                  />
                </div>
              )}
              <button
                type="button"
                aria-label={COPY.attackButton}
                className="hud-attack-button h-24 w-24 touch-none rounded-full border-2 border-amber-500/50 bg-amber-900/60 text-base font-black tracking-widest text-amber-50 backdrop-blur-[2px] select-none active:bg-amber-700/75 md:h-20 md:w-20"
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  onAttackStart();
                }}
                onPointerUp={onAttackEnd}
                onPointerCancel={onAttackEnd}
                onContextMenu={(event) => event.preventDefault()}
              >
                {COPY.attackButton}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause menu: objectives, character, gear, acts, minimap toggle. */}
      {menuOpen && (
        <div
          data-hud-control
          className="pointer-events-auto absolute inset-0 overflow-y-auto bg-black/72 backdrop-blur-sm"
        >
          <div className="hud-menu-panel mx-auto w-full max-w-3xl px-5 py-6">
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-black tracking-wide text-stone-100">{COPY.gameTitle}</h1>
              <button
                type="button"
                onClick={() => setMenu(false)}
                className="rounded-full bg-emerald-900 px-4 py-2 text-xs font-black tracking-widest text-emerald-100 uppercase hover:bg-emerald-800"
              >
                {text.resume}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-stone-400">{COPY.controlsHint}</p>
            <nav className="mt-4 flex flex-wrap gap-1.5" aria-label={COPY.menuTitle}>
              {(
                [
                  ['character', text.character],
                  ['inventory', text.inventory],
                  ['save', text.saveGame],
                  ['options', text.options],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMenuTab(tab)}
                  className={`rounded-full px-4 py-2 text-xs font-black tracking-widest uppercase ${
                    menuTab === tab
                      ? 'bg-amber-900 text-amber-50'
                      : 'bg-stone-800/90 text-stone-300 hover:bg-stone-700'
                  }`}
                >
                  {label}
                  {tab === 'inventory' && engineState && engineState.inventory.length > 0
                    ? ` (${engineState.inventory.length})`
                    : ''}
                </button>
              ))}
              <button
                type="button"
                onClick={onSaveAndMainMenu}
                className="ml-auto rounded-full bg-stone-800/90 px-4 py-2 text-xs font-black tracking-widest text-stone-200 uppercase hover:bg-stone-700"
              >
                {text.saveAndMenu}
              </button>
            </nav>
            {menuTab === 'character' && (
              <>

            {engineState && currentAct === 'act1-forest' && (
              <section className="mt-5 rounded-lg border border-amber-800/50 bg-stone-950/70 px-4 py-3">
                <p className="text-[10px] font-bold tracking-[0.3em] text-amber-400 uppercase">
                  {engineState.zoneName}
                </p>
                <p className="mt-1 text-[10px] font-bold tracking-widest text-stone-400 uppercase">
                  {COPY.questLabel} · {COPY.objectiveLabel}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-amber-100">
                  {engineState.objective}
                </p>
                {engineState.sliceStage === 'complete' && (
                  <p className="mt-1 text-[11px] font-black tracking-[0.25em] text-emerald-300 uppercase">
                    {COPY.sliceCompleteTitle}
                  </p>
                )}
              </section>
            )}

            {engineState && (
              <section className="mt-4 rounded-lg border border-stone-700/60 bg-stone-950/70 px-4 py-3">
                <p className="text-[10px] font-bold tracking-[0.3em] text-stone-400 uppercase">
                  {COPY.characterLabel}
                </p>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-stone-200">
                  <span className="font-bold text-amber-100">
                    {COPY.levelLabel} {engineState.level}
                  </span>
                  <span>
                    {COPY.healthLabel} {engineState.heroHealth}/{engineState.heroMaxHealth}
                  </span>
                  <span>
                    {COPY.goldLabel} {engineState.gold}
                  </span>
                  <span>
                    {COPY.potionsLabel} {engineState.potions}
                  </span>
                  <span>
                    {COPY.inventoryLabel} {engineState.inventoryCount}
                  </span>
                  <span>
                    {COPY.damageLabel} {engineState.derivedStats.baseDamage.toFixed(1)}
                  </span>
                  <span>
                    {COPY.critLabel} {Math.round(engineState.derivedStats.critChance * 100)}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded bg-stone-800">
                  <div
                    className="h-full bg-amber-500"
                    style={{
                      width: `${Math.min(
                        100,
                        (engineState.experience / Math.max(1, engineState.experienceToNextLevel)) *
                          100,
                      )}%`,
                    }}
                  />
                </div>
                {engineState.unspentPoints > 0 && (
                  <>
                    <p className="mt-3 text-xs font-semibold text-emerald-200">
                      {engineState.unspentPoints} {COPY.attributePointsLabel} —{' '}
                      {COPY.allocateHint}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {ATTRIBUTES.map((attribute) => (
                        <button
                          key={attribute.id}
                          type="button"
                          title={`${attribute.description} ${attribute.perPointText}`}
                          onClick={() => onAllocateAttribute(attribute.id)}
                          className="rounded bg-emerald-900 px-2.5 py-1.5 text-xs text-emerald-100 hover:bg-emerald-800"
                        >
                          + {attribute.shortName} ({10 + engineState.allocated[attribute.id]})
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {engineState.lastDropSummary && (
                  <p className="mt-2 text-xs text-amber-200/90">{engineState.lastDropSummary}</p>
                )}
                {engineState.lastEventOutcome && (
                  <p className="mt-1 text-xs text-stone-300">{engineState.lastEventOutcome}</p>
                )}
              </section>
            )}

              </>
            )}
            {menuTab === 'inventory' && engineState && (
              <section className="mt-4">
                <InventoryScreen
                  language={settings.language}
                  engineState={engineState}
                  onEquipRolled={onEquipRolled}
                  onUnequip={onUnequipSlot}
                  onUsePotion={onUsePotion}
                />
              </section>
            )}
            {menuTab === 'save' && (
              <section className="mt-4 flex flex-col gap-4">
                <div>
                  <p className="mb-2 text-[10px] font-black tracking-[0.3em] text-stone-400 uppercase">
                    {text.chooseSlotSave}
                  </p>
                  <SaveSlotList
                    language={settings.language}
                    summaries={saveSummaries}
                    mode="save"
                    onPick={onSaveToSlot}
                    onDelete={onDeleteSave}
                  />
                </div>
                <div>
                  <p className="mb-2 text-[10px] font-black tracking-[0.3em] text-stone-400 uppercase">
                    {text.chooseSlotLoad}
                  </p>
                  <SaveSlotList
                    language={settings.language}
                    summaries={saveSummaries}
                    mode="load"
                    onPick={(slotId) => {
                      onLoadSlot(slotId);
                      setMenu(false);
                    }}
                    onDelete={onDeleteSave}
                  />
                </div>
              </section>
            )}
            {menuTab === 'options' && (
              <section className="mt-4 rounded-lg border border-stone-700/60 bg-stone-950/70 px-4 py-3">
                <OptionsPanel settings={settings} onSettingsChange={onSettingsChange} />
                <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-800 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectAct('act1-forest');
                      setMenu(false);
                    }}
                    className={`rounded px-3 py-2 text-xs font-semibold ${
                      currentAct === 'act1-forest'
                        ? 'bg-emerald-900 text-emerald-100'
                        : 'bg-stone-800/90 text-stone-300'
                    }`}
                  >
                    {COPY.act1Label}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectAct('act2-crypt');
                      setMenu(false);
                    }}
                    className={`rounded px-3 py-2 text-xs font-semibold ${
                      currentAct === 'act2-crypt'
                        ? 'bg-stone-600 text-stone-100'
                        : 'bg-stone-800/90 text-stone-300'
                    }`}
                  >
                    {COPY.act2Label}
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
