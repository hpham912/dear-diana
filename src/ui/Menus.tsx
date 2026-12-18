import { useMemo, useState } from 'react';
import { itemById } from '../data/items';
import { LEGENDARY_EFFECTS, type ItemRarity, type RolledItem } from '../data/loot';
import type { EngineStateSnapshot } from '../game/engine';
import {
  formatPlayTime,
  MANUAL_SAVE_SLOTS,
  type GameSettings,
  type LanguageId,
  type SaveSlotId,
  type SaveSlotSummary,
} from '../game/save';
import type { EquipmentSlot } from '../game/types';
import { COPY, uiText } from './translations';

// Common menu UI: main menu, save slots, options, inventory showcase.
// One panel/button language everywhere (dark glass, amber accents) so
// the pause menu, main menu and inventory feel like one game.

export const RARITY_PRESENTATION: Record<
  ItemRarity,
  { frame: string; glow: string; text: string; beam: string }
> = {
  common: {
    frame: 'border-stone-500/70',
    glow: 'shadow-[0_0_18px_rgba(168,162,158,0.25)]',
    text: 'text-stone-300',
    beam: 'from-stone-400/25',
  },
  magic: {
    frame: 'border-sky-400/80',
    glow: 'shadow-[0_0_22px_rgba(56,189,248,0.45)]',
    text: 'text-sky-300',
    beam: 'from-sky-400/35',
  },
  rare: {
    frame: 'border-purple-400/90',
    glow: 'shadow-[0_0_26px_rgba(192,132,252,0.55)]',
    text: 'text-purple-300',
    beam: 'from-purple-400/40',
  },
  legendary: {
    frame: 'border-amber-300',
    glow: 'shadow-[0_0_34px_rgba(251,191,36,0.65)]',
    text: 'text-amber-300',
    beam: 'from-amber-300/50',
  },
};

export function MenuButton({
  children,
  onClick,
  disabled,
  primary,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`w-full rounded-md border px-5 py-3 text-left text-sm font-black tracking-[0.18em] uppercase backdrop-blur-sm transition ${
        primary
          ? 'border-amber-400/70 bg-amber-900/70 text-amber-50 hover:bg-amber-800/80'
          : 'border-stone-500/40 bg-black/55 text-stone-100 hover:border-amber-500/60 hover:bg-stone-900/80'
      } disabled:cursor-not-allowed disabled:opacity-35`}
    >
      {children}
    </button>
  );
}

function ToggleRow({
  label,
  value,
  onChange,
  language,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  language: LanguageId;
}) {
  const text = uiText(language);
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <span className="text-sm font-semibold text-stone-200">{label}</span>
      <button
        type="button"
        aria-pressed={value}
        onClick={() => onChange(!value)}
        className={`min-w-16 rounded-full border px-3 py-1 text-xs font-black tracking-widest uppercase ${
          value
            ? 'border-emerald-400/70 bg-emerald-900/80 text-emerald-100'
            : 'border-stone-600 bg-stone-900 text-stone-400'
        }`}
      >
        {value ? text.on : text.off}
      </button>
    </div>
  );
}

function VolumeRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4 py-2">
      <span className="text-sm font-semibold text-stone-200">{label}</span>
      <span className="flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(value * 100)}
          onChange={(event) => onChange(Number(event.target.value) / 100)}
          className="w-36 accent-amber-500"
        />
        <span className="w-10 text-right text-xs font-bold text-stone-300">
          {Math.round(value * 100)}%
        </span>
      </span>
    </label>
  );
}

export function OptionsPanel({
  settings,
  onSettingsChange,
}: {
  settings: GameSettings;
  onSettingsChange: (settings: GameSettings) => void;
}) {
  const text = uiText(settings.language);
  const update = (partial: Partial<GameSettings>): void =>
    onSettingsChange({ ...settings, ...partial });
  return (
    <div className="divide-y divide-stone-800/80">
      <div className="flex items-center justify-between gap-4 py-2">
        <span className="text-sm font-semibold text-stone-200">{text.language}</span>
        <span className="flex overflow-hidden rounded-full border border-stone-600">
          {(['vi', 'en'] as LanguageId[]).map((language) => (
            <button
              key={language}
              type="button"
              onClick={() => update({ language })}
              className={`px-4 py-1.5 text-xs font-black tracking-widest ${
                settings.language === language
                  ? 'bg-amber-800 text-amber-50'
                  : 'bg-stone-900 text-stone-400'
              }`}
            >
              {language === 'vi' ? 'Tiếng Việt' : 'English'}
            </button>
          ))}
        </span>
      </div>
      <ToggleRow
        label={text.narration}
        value={settings.narrationEnabled}
        onChange={(narrationEnabled) => update({ narrationEnabled })}
        language={settings.language}
      />
      <ToggleRow
        label={text.subtitles}
        value={settings.subtitlesEnabled}
        onChange={(subtitlesEnabled) => update({ subtitlesEnabled })}
        language={settings.language}
      />
      <VolumeRow
        label={text.masterVolume}
        value={settings.masterVolume}
        onChange={(masterVolume) => update({ masterVolume })}
      />
      <VolumeRow
        label={text.musicVolume}
        value={settings.musicVolume}
        onChange={(musicVolume) => update({ musicVolume })}
      />
      <VolumeRow
        label={text.sfxVolume}
        value={settings.sfxVolume}
        onChange={(sfxVolume) => update({ sfxVolume })}
      />
      <VolumeRow
        label={text.ambientVolume}
        value={settings.ambientVolume}
        onChange={(ambientVolume) => update({ ambientVolume })}
      />
      <ToggleRow
        label={text.mute}
        value={settings.muted}
        onChange={(muted) => update({ muted })}
        language={settings.language}
      />
      <ToggleRow
        label={text.landscapeLock}
        value={settings.landscapeLock}
        onChange={(landscapeLock) => update({ landscapeLock })}
        language={settings.language}
      />
      <div className="flex items-center justify-between gap-4 py-2">
        <span className="text-sm font-semibold text-stone-200">{text.quality}</span>
        <span className="flex overflow-hidden rounded-full border border-stone-600">
          {(
            [
              ['low', text.qualityLow],
              ['medium', text.qualityMedium],
              ['high', text.qualityHigh],
            ] as const
          ).map(([quality, label]) => (
            <button
              key={quality}
              type="button"
              onClick={() => update({ quality })}
              className={`px-3 py-1.5 text-xs font-black ${
                settings.quality === quality
                  ? 'bg-amber-800 text-amber-50'
                  : 'bg-stone-900 text-stone-400'
              }`}
            >
              {label}
            </button>
          ))}
        </span>
      </div>
      <ToggleRow
        label={text.showMinimap}
        value={settings.showMinimap}
        onChange={(showMinimap) => update({ showMinimap })}
        language={settings.language}
      />
    </div>
  );
}

export function SaveSlotList({
  language,
  summaries,
  mode,
  onPick,
  onDelete,
}: {
  language: LanguageId;
  summaries: Partial<Record<SaveSlotId, SaveSlotSummary>>;
  mode: 'load' | 'save' | 'new';
  onPick: (slotId: SaveSlotId) => void;
  onDelete?: (slotId: SaveSlotId) => void;
}) {
  const text = uiText(language);
  const [confirmSlot, setConfirmSlot] = useState<SaveSlotId | null>(null);
  const slotIds: SaveSlotId[] =
    mode === 'load' ? ['autosave', ...MANUAL_SAVE_SLOTS] : MANUAL_SAVE_SLOTS;
  return (
    <div className="flex flex-col gap-2">
      {slotIds.map((slotId, index) => {
        const summary = summaries[slotId];
        const label =
          slotId === 'autosave' ? text.autosave : `${text.slot} ${index + (mode === 'load' ? 0 : 1)}`;
        return (
          <div
            key={slotId}
            className="rounded-md border border-stone-600/50 bg-black/55 px-4 py-3 backdrop-blur-sm"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-black tracking-[0.3em] text-amber-400 uppercase">
                  {label}
                </p>
                {summary ? (
                  <p className="mt-0.5 text-sm font-bold text-stone-100">
                    {text.level} {summary.level} · {text.stages[summary.sliceStage]} ·{' '}
                    {summary.gold} {text.gold}
                    <span className="block text-[11px] font-medium text-stone-400">
                      {new Date(summary.savedAtIso).toLocaleString(
                        language === 'vi' ? 'vi-VN' : 'en-US',
                      )}{' '}
                      · {text.playTime} {formatPlayTime(summary.playTimeSeconds)}
                    </span>
                  </p>
                ) : (
                  <p className="mt-0.5 text-sm font-semibold text-stone-500">{text.emptySlot}</p>
                )}
              </div>
              <div className="flex shrink-0 gap-1.5">
                {confirmSlot === slotId ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmSlot(null);
                        onPick(slotId);
                      }}
                      className="rounded bg-red-900 px-3 py-2 text-xs font-black text-red-100 uppercase"
                    >
                      {text.confirm}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSlot(null)}
                      className="rounded bg-stone-800 px-3 py-2 text-xs font-black text-stone-300 uppercase"
                    >
                      {text.cancel}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={mode === 'load' && !summary}
                      onClick={() => {
                        if (mode !== 'load' && summary) setConfirmSlot(slotId);
                        else onPick(slotId);
                      }}
                      className="rounded bg-amber-900 px-4 py-2 text-xs font-black tracking-widest text-amber-50 uppercase hover:bg-amber-800 disabled:opacity-35"
                    >
                      {mode === 'load' ? text.loadGame : mode === 'save' ? text.save : text.newGame}
                    </button>
                    {summary && onDelete && slotId !== 'autosave' && (
                      <button
                        type="button"
                        onClick={() => onDelete(slotId)}
                        className="rounded bg-stone-800 px-3 py-2 text-xs font-black text-stone-400 uppercase hover:bg-red-950 hover:text-red-200"
                      >
                        {text.deleteSave}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
            {confirmSlot === slotId && (
              <p className="mt-1 text-xs font-semibold text-red-300">{text.overwritePrompt}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

type MainMenuView = 'main' | 'new' | 'load' | 'options';

export function MainMenu({
  settings,
  summaries,
  continueSlot,
  onSettingsChange,
  onContinue,
  onNewGame,
  onLoad,
  onDelete,
  initialView = 'main',
}: {
  settings: GameSettings;
  summaries: Partial<Record<SaveSlotId, SaveSlotSummary>>;
  continueSlot: SaveSlotId | null;
  onSettingsChange: (settings: GameSettings) => void;
  onContinue: () => void;
  onNewGame: (slotId: SaveSlotId) => void;
  onLoad: (slotId: SaveSlotId) => void;
  onDelete: (slotId: SaveSlotId) => void;
  initialView?: MainMenuView;
}) {
  const [view, setView] = useState<MainMenuView>(initialView);
  const text = uiText(settings.language);
  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-gradient-to-r from-black/82 via-black/55 to-transparent">
      <div className="flex min-h-full w-full max-w-xl flex-col justify-center px-6 py-4 sm:px-12">
        <p className="text-[11px] font-black tracking-[0.45em] text-emerald-300/90 uppercase">
          Emberfall · Act 1
        </p>
        <h1
          className={`mt-1 font-black tracking-[0.14em] text-stone-50 uppercase drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)] ${
            view === 'main' ? 'text-5xl sm:text-6xl' : 'text-3xl sm:text-4xl'
          }`}
        >
          {COPY.gameTitle}
        </h1>
        {view === 'main' && (
          <p className="mt-3 max-w-md text-sm leading-relaxed text-stone-300 italic">{text.tagline}</p>
        )}

        <div className="mt-5 w-full max-w-sm">
          {view === 'main' && (
            <nav className="flex flex-col gap-2" aria-label={text.mainMenu}>
              <MenuButton primary disabled={!continueSlot} onClick={onContinue}>
                {text.continueGame}
                {continueSlot && summaries[continueSlot] && (
                  <span className="mt-0.5 block text-[11px] font-semibold tracking-normal text-amber-200/90 normal-case">
                    {text.level} {summaries[continueSlot].level} ·{' '}
                    {text.stages[summaries[continueSlot].sliceStage]}
                  </span>
                )}
              </MenuButton>
              <MenuButton onClick={() => setView('new')}>{text.newGame}</MenuButton>
              <MenuButton onClick={() => setView('load')}>{text.loadGame}</MenuButton>
              <MenuButton onClick={() => setView('options')}>{text.options}</MenuButton>
            </nav>
          )}
          {view !== 'main' && (
            <div className="max-h-[62dvh] overflow-y-auto rounded-lg border border-stone-600/50 bg-black/70 px-4 py-3 backdrop-blur-md">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-black tracking-[0.25em] text-amber-100 uppercase">
                  {view === 'new'
                    ? text.chooseSlotNew
                    : view === 'load'
                      ? text.chooseSlotLoad
                      : text.options}
                </h2>
                <button
                  type="button"
                  onClick={() => setView('main')}
                  className="rounded-full bg-stone-800 px-3 py-1.5 text-xs font-black tracking-widest text-stone-200 uppercase hover:bg-stone-700"
                >
                  {text.back}
                </button>
              </div>
              {view === 'options' ? (
                <OptionsPanel settings={settings} onSettingsChange={onSettingsChange} />
              ) : (
                <SaveSlotList
                  language={settings.language}
                  summaries={summaries}
                  mode={view === 'new' ? 'new' : 'load'}
                  onPick={(slotId) => (view === 'new' ? onNewGame(slotId) : onLoad(slotId))}
                  onDelete={onDelete}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// --- Inventory showcase -------------------------------------------------
// Swords/armor presented like loot worth chasing: rarity frame + glow,
// light beam, large item art, stats with compare arrows, flavor text,
// legendary effect in gold with animated shine.

function ItemArt({ item, large }: { item: RolledItem; large?: boolean }) {
  const legendary = item.rarity === 'legendary';
  const blade = legendary ? '#fbbf24' : item.rarity === 'rare' ? '#c084fc' : '#d6d3cd';
  const accent = legendary ? '#f59e0b' : '#78716c';
  const common = {
    fill: 'none',
    stroke: blade,
    strokeWidth: large ? 5 : 6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={`blade-${item.uid}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#57534e" />
          <stop offset="55%" stopColor={blade} />
          <stop offset="100%" stopColor="#ffffff" />
        </linearGradient>
      </defs>
      {item.slot === 'rightHand' && (
        <g>
          <path d="M28 78 L74 24 Q82 14 84 8 Q76 12 66 22 L22 70 Z" fill={`url(#blade-${item.uid})`} />
          <path d="M24 72 L34 82" stroke={accent} strokeWidth="7" strokeLinecap="round" />
          <path d="M18 84 L30 72" stroke="#44403c" strokeWidth="8" strokeLinecap="round" />
          <circle cx="15" cy="87" r="4" fill={accent} />
        </g>
      )}
      {item.slot === 'leftHand' && (
        <g>
          <circle cx="50" cy="50" r="34" fill="#292524" stroke={blade} strokeWidth="5" />
          <circle cx="50" cy="50" r="24" fill="none" stroke={accent} strokeWidth="3" />
          <circle cx="50" cy="50" r="8" fill={blade} />
          <path d="M50 16 V84 M16 50 H84" stroke={accent} strokeWidth="3" opacity="0.7" />
        </g>
      )}
      {item.slot === 'head' && (
        <g {...common}>
          <path d="M24 62 Q26 30 50 26 Q74 30 76 62 L66 62 Q64 44 50 42 Q36 44 34 62 Z" fill="#292524" />
          <path d="M24 62 H76 M34 74 H66" />
          {legendary && <path d="M30 34 Q14 22 12 10 M70 34 Q86 22 88 10" stroke={accent} />}
        </g>
      )}
      {item.slot === 'chest' && (
        <g {...common}>
          <path d="M34 22 L18 34 L28 48 L28 80 H72 V48 L82 34 L66 22 Q50 32 34 22 Z" fill="#292524" />
          <path d="M50 32 V80 M28 56 H72 M28 68 H72" stroke={accent} strokeWidth="3" />
        </g>
      )}
      {item.slot === 'legs' && (
        <g {...common}>
          <path d="M32 16 H68 L74 84 H58 L50 44 L42 84 H26 Z" fill="#292524" />
          <path d="M32 28 H68" stroke={accent} strokeWidth="3" />
        </g>
      )}
      {item.slot === 'boots' && (
        <g {...common}>
          <path d="M30 14 V62 Q30 72 42 72 H74 V84 H24 V14 Z" fill="#292524" />
          <path d="M24 30 H42 M24 46 H42" stroke={accent} strokeWidth="3" />
        </g>
      )}
      {item.slot === 'gloves' && (
        <g {...common}>
          <path d="M36 84 V40 Q36 26 44 22 V14 M52 20 V12 M62 22 V16 Q72 24 70 40 L66 84 Z" fill="#292524" />
          <path d="M34 62 H68 M34 74 H68" stroke={accent} strokeWidth="3" />
        </g>
      )}
      {item.slot === 'back' && (
        <g {...common}>
          <path d="M36 16 Q50 24 64 16 L76 84 Q50 72 24 84 Z" fill="#1c1917" />
          <path d="M50 24 V76" stroke={accent} strokeWidth="3" />
          <circle cx="50" cy="18" r="5" fill={accent} stroke="none" />
        </g>
      )}
    </svg>
  );
}

function itemFlavor(item: RolledItem): string {
  return itemById(item.baseItemId)?.description ?? '';
}

function StatCompareRow({
  label,
  value,
  equippedValue,
  format,
}: {
  label: string;
  value: number;
  equippedValue: number | null;
  format: (value: number) => string;
}) {
  const delta = equippedValue === null ? null : value - equippedValue;
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="text-xs font-bold tracking-widest text-stone-400 uppercase">{label}</span>
      <span className="text-sm font-black text-stone-100">
        {format(value)}
        {delta !== null && delta !== 0 && (
          <span className={`ml-2 text-xs ${delta > 0 ? 'text-emerald-300' : 'text-red-300'}`}>
            {delta > 0 ? '▲' : '▼'} {format(Math.abs(delta))}
          </span>
        )}
      </span>
    </div>
  );
}

const SLOT_ORDER: EquipmentSlot[] = ['rightHand', 'leftHand', 'head', 'chest', 'legs', 'boots', 'gloves', 'back'];

export function InventoryScreen({
  language,
  engineState,
  onEquipRolled,
  onUnequip,
  onUsePotion,
}: {
  language: LanguageId;
  engineState: EngineStateSnapshot;
  onEquipRolled: (itemUid: string) => void;
  onUnequip: (slot: EquipmentSlot) => void;
  onUsePotion: () => void;
}) {
  const text = uiText(language);
  const equippedItems = useMemo(() => {
    const items: Partial<Record<EquipmentSlot, RolledItem>> = { ...engineState.equippedRolledItems };
    SLOT_ORDER.forEach((slot) => {
      if (!items[slot] && engineState.equippedBaseItemIds[slot]) {
        const base = itemById(engineState.equippedBaseItemIds[slot] as string);
        if (base) {
          items[slot] = {
            uid: `equipped-base-${slot}`,
            baseItemId: base.id,
            name: base.name,
            rarity: 'common',
            itemLevel: 1,
            slot,
            modelKey: base.modelKey,
            damage: base.stats.damage ?? 0,
            defense: base.stats.defense ?? 0,
            blockChance: base.stats.blockChance ?? 0,
            affixes: [],
          };
        }
      }
    });
    return items;
  }, [engineState.equippedBaseItemIds, engineState.equippedRolledItems]);

  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const selected =
    engineState.inventory.find((item) => item.uid === selectedUid) ??
    Object.values(equippedItems).find((item) => item?.uid === selectedUid) ??
    engineState.inventory[0] ??
    equippedItems.rightHand ??
    null;
  const selectedEquipped = selected ? equippedItems[selected.slot] : undefined;
  const selectedIsEquipped = Boolean(
    selected && selectedEquipped && selectedEquipped.uid === selected.uid,
  );
  const presentation = selected ? RARITY_PRESENTATION[selected.rarity] : null;
  const specialEffect = selected
    ? (selected.specialEffect ?? LEGENDARY_EFFECTS[selected.baseItemId])
    : undefined;

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_320px]">
      <div>
        <p className="text-[10px] font-black tracking-[0.3em] text-stone-400 uppercase">
          {text.equipped}
        </p>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {SLOT_ORDER.map((slot) => {
            const item = equippedItems[slot];
            return (
              <button
                key={slot}
                type="button"
                disabled={!item}
                onClick={() => item && setSelectedUid(item.uid)}
                className={`relative aspect-square rounded-md border-2 bg-black/60 p-1.5 ${
                  item
                    ? `${RARITY_PRESENTATION[item.rarity].frame} ${RARITY_PRESENTATION[item.rarity].glow}`
                    : 'border-stone-800 opacity-45'
                } ${selected?.uid === item?.uid ? 'ring-2 ring-amber-300' : ''}`}
                title={item ? `${text.slots[slot]}: ${item.name}` : text.slots[slot]}
              >
                {item ? (
                  <ItemArt item={item} />
                ) : (
                  <span className="flex h-full items-center justify-center text-[9px] font-black tracking-widest text-stone-500 uppercase">
                    {text.slots[slot]}
                  </span>
                )}
                <span className="absolute inset-x-0 -bottom-4 text-center text-[9px] font-bold tracking-widest text-stone-400 uppercase">
                  {text.slots[slot]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-8 flex items-center justify-between">
          <p className="text-[10px] font-black tracking-[0.3em] text-stone-400 uppercase">
            {text.bag} · {engineState.inventory.length}
          </p>
          <p className="text-xs font-bold text-amber-200">
            {engineState.gold} {text.gold} · {engineState.potions} {text.potions}
          </p>
        </div>
        {engineState.inventory.length === 0 ? (
          <p className="mt-3 rounded-md border border-stone-800 bg-black/50 px-4 py-6 text-center text-sm text-stone-400 italic">
            {text.bagEmpty}
          </p>
        ) : (
          <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-5">
            {engineState.inventory.map((item) => (
              <button
                key={item.uid}
                type="button"
                onClick={() => setSelectedUid(item.uid)}
                className={`relative aspect-square overflow-hidden rounded-md border-2 bg-gradient-to-b ${RARITY_PRESENTATION[item.rarity].beam} to-black/70 p-1.5 ${RARITY_PRESENTATION[item.rarity].frame} ${RARITY_PRESENTATION[item.rarity].glow} ${
                  selected?.uid === item.uid ? 'ring-2 ring-amber-300' : ''
                } ${item.rarity === 'legendary' ? 'legendary-shine' : ''}`}
                title={`${item.name} (${text.rarity[item.rarity]})`}
              >
                <ItemArt item={item} />
                <span
                  className={`absolute inset-x-0 bottom-0 truncate bg-black/70 px-1 py-0.5 text-[9px] font-bold ${RARITY_PRESENTATION[item.rarity].text}`}
                >
                  {item.name}
                </span>
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          disabled={engineState.potions <= 0}
          onClick={onUsePotion}
          className="mt-4 rounded bg-red-950 px-4 py-2 text-xs font-black tracking-widest text-red-100 uppercase hover:bg-red-900 disabled:opacity-40"
        >
          {text.usePotion} ({engineState.potions})
        </button>
      </div>

      {/* Large showcase panel: the loot moment, framed. */}
      <div
        className={`relative overflow-hidden rounded-lg border-2 bg-black/75 px-5 py-4 ${
          presentation ? `${presentation.frame} ${presentation.glow}` : 'border-stone-700'
        } ${selected?.rarity === 'legendary' ? 'legendary-shine' : ''}`}
      >
        {selected && presentation ? (
          <>
            <div
              className={`pointer-events-none absolute inset-x-8 top-0 h-56 bg-gradient-to-b ${presentation.beam} to-transparent blur-md`}
            />
            <div className="relative mx-auto h-32 w-32">
              <ItemArt item={selected} large />
            </div>
            <p
              className={`relative mt-2 text-center text-[10px] font-black tracking-[0.4em] uppercase ${presentation.text}`}
            >
              {text.rarity[selected.rarity]} · {text.slots[selected.slot]} · {text.itemLevel}{' '}
              {selected.itemLevel}
            </p>
            <h3
              className={`relative mt-1 text-center text-xl leading-tight font-black ${presentation.text}`}
            >
              {selected.name}
            </h3>
            <div className="relative mt-3 divide-y divide-stone-800/80 border-y border-stone-800/80">
              {selected.damage > 0 && (
                <StatCompareRow
                  label={text.damage}
                  value={selected.damage}
                  equippedValue={
                    selectedIsEquipped ? null : (selectedEquipped?.damage ?? null)
                  }
                  format={(value) => `${Math.round(value)}`}
                />
              )}
              {selected.defense > 0 && (
                <StatCompareRow
                  label={text.defense}
                  value={selected.defense}
                  equippedValue={
                    selectedIsEquipped ? null : (selectedEquipped?.defense ?? null)
                  }
                  format={(value) => `${Math.round(value)}`}
                />
              )}
              {selected.blockChance > 0 && (
                <StatCompareRow
                  label={text.blockChance}
                  value={selected.blockChance}
                  equippedValue={
                    selectedIsEquipped ? null : (selectedEquipped?.blockChance ?? null)
                  }
                  format={(value) => `${Math.round(value * 100)}%`}
                />
              )}
            </div>
            {selected.affixes.length > 0 && (
              <ul className="relative mt-3 space-y-1">
                {selected.affixes.map((affix) => (
                  <li key={affix.affixId} className={`text-sm font-semibold ${presentation.text}`}>
                    {affix.text}
                  </li>
                ))}
              </ul>
            )}
            {specialEffect && (
              <p className="relative mt-3 rounded border border-amber-400/50 bg-amber-950/50 px-3 py-2 text-sm font-semibold text-amber-200">
                <span className="mb-0.5 block text-[9px] font-black tracking-[0.3em] uppercase">
                  {text.specialEffect}
                </span>
                {specialEffect}
              </p>
            )}
            <p className="relative mt-3 text-sm leading-relaxed text-stone-400 italic">
              {itemFlavor(selected)}
            </p>
            {!selectedIsEquipped && selectedEquipped && (
              <p className="relative mt-2 text-[11px] font-semibold text-stone-500">
                {text.compareEquipped}: {selectedEquipped.name}
              </p>
            )}
            <button
              type="button"
              onClick={() =>
                selectedIsEquipped ? onUnequip(selected.slot) : onEquipRolled(selected.uid)
              }
              className="relative mt-4 w-full rounded bg-amber-900 px-4 py-2.5 text-sm font-black tracking-[0.2em] text-amber-50 uppercase hover:bg-amber-800"
            >
              {selectedIsEquipped ? text.unequip : text.equip}
            </button>
          </>
        ) : (
          <p className="py-16 text-center text-sm text-stone-500 italic">{text.bagEmpty}</p>
        )}
      </div>
    </div>
  );
}
