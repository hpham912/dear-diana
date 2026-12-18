// Save system: localStorage slots + autosave + persistent settings.
// Pure logic with an injectable storage backend so it is unit-testable
// in Node (tests/save-system.test.ts) and reusable on native builds.
import type { CharacterProgression } from '../data/attributes';
import type { RolledItem } from '../data/loot';
import type { ConsequenceState } from './consequences';
import type { ActId, EquipmentSlot } from './types';

export type LanguageId = 'en' | 'vi';
export type QualityLevel = 'low' | 'medium' | 'high';
export type SaveSlotId = 'autosave' | 'slot1' | 'slot2' | 'slot3';
export const MANUAL_SAVE_SLOTS: SaveSlotId[] = ['slot1', 'slot2', 'slot3'];

export interface GameSettings {
  language: LanguageId;
  narrationEnabled: boolean;
  subtitlesEnabled: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  muted: boolean;
  landscapeLock: boolean;
  quality: QualityLevel;
  showMinimap: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  language: 'vi',
  narrationEnabled: true,
  subtitlesEnabled: true,
  masterVolume: 0.9,
  musicVolume: 0.7,
  sfxVolume: 1,
  ambientVolume: 0.8,
  muted: false,
  landscapeLock: true,
  quality: 'high',
  showMinimap: false,
};

export type SliceStageSave = 'village' | 'bridge' | 'kiba' | 'complete';

// Everything needed to restore a run. The engine exports/imports this
// shape; the UI only stamps metadata (slot, time, play time).
export interface SaveStateData {
  actId: ActId;
  zoneId: string;
  sliceStage: SliceStageSave;
  heroPosition: { x: number; z: number; rotationY: number };
  heroHealth: number;
  heroHealthPercent: number;
  progression: CharacterProgression;
  gold: number;
  potions: number;
  // Bag = unequipped loot only. Equipped rolled items are separate.
  inventory: RolledItem[];
  equippedRolledItems: Partial<Record<EquipmentSlot, RolledItem>>;
  equippedBaseItemIds: Partial<Record<EquipmentSlot, string>>;
  defeatedBossIds: string[];
  talkedNpcIds: string[];
  consequences: ConsequenceState;
}

export interface SaveFile {
  version: 1;
  slotId: SaveSlotId;
  savedAtIso: string;
  playTimeSeconds: number;
  state: SaveStateData;
}

export interface SaveSlotSummary {
  slotId: SaveSlotId;
  savedAtIso: string;
  playTimeSeconds: number;
  level: number;
  zoneId: string;
  sliceStage: SliceStageSave;
  gold: number;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const SETTINGS_KEY = 'dear-diana:settings:v1';
const SAVE_KEY_PREFIX = 'dear-diana:save:v1:';

export function browserStorage(): KeyValueStorage | null {
  try {
    const probeKey = 'dear-diana:probe';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return window.localStorage;
  } catch {
    return null;
  }
}

function clampVolume(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : fallback;
}

export function sanitizeSettings(raw: unknown): GameSettings {
  const partial = (raw ?? {}) as Partial<GameSettings>;
  return {
    language: partial.language === 'en' ? 'en' : 'vi',
    narrationEnabled: partial.narrationEnabled !== false,
    subtitlesEnabled: partial.subtitlesEnabled !== false,
    masterVolume: clampVolume(partial.masterVolume, DEFAULT_SETTINGS.masterVolume),
    musicVolume: clampVolume(partial.musicVolume, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: clampVolume(partial.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    ambientVolume: clampVolume(partial.ambientVolume, DEFAULT_SETTINGS.ambientVolume),
    muted: partial.muted === true,
    landscapeLock: partial.landscapeLock !== false,
    quality:
      partial.quality === 'low' || partial.quality === 'medium' ? partial.quality : 'high',
    showMinimap: partial.showMinimap === true,
  };
}

export function loadSettings(storage: KeyValueStorage | null): GameSettings {
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    return raw ? sanitizeSettings(JSON.parse(raw)) : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function storeSettings(storage: KeyValueStorage | null, settings: GameSettings): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage full/blocked: settings simply do not persist.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// Validate enough that a corrupt/foreign save can never crash the game:
// unknown fields are dropped by the engine import, missing core fields
// reject the whole file.
export function parseSaveFile(raw: string | null): SaveFile | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed) || parsed.version !== 1 || !isRecord(parsed.state)) return null;
    const state = parsed.state as unknown as SaveStateData;
    if (
      !isRecord(state.progression) ||
      typeof state.progression.level !== 'number' ||
      !Array.isArray(state.inventory) ||
      !isRecord(state.consequences) ||
      !isRecord(state.heroPosition)
    ) {
      return null;
    }
    return parsed as unknown as SaveFile;
  } catch {
    return null;
  }
}

export function writeSave(
  storage: KeyValueStorage | null,
  slotId: SaveSlotId,
  state: SaveStateData,
  playTimeSeconds: number,
  now: Date = new Date(),
): SaveFile | null {
  if (!storage) return null;
  const saveFile: SaveFile = {
    version: 1,
    slotId,
    savedAtIso: now.toISOString(),
    playTimeSeconds: Math.max(0, Math.round(playTimeSeconds)),
    state,
  };
  try {
    storage.setItem(SAVE_KEY_PREFIX + slotId, JSON.stringify(saveFile));
    return saveFile;
  } catch {
    return null;
  }
}

export function readSave(storage: KeyValueStorage | null, slotId: SaveSlotId): SaveFile | null {
  if (!storage) return null;
  try {
    return parseSaveFile(storage.getItem(SAVE_KEY_PREFIX + slotId));
  } catch {
    return null;
  }
}

export function deleteSave(storage: KeyValueStorage | null, slotId: SaveSlotId): void {
  try {
    storage?.removeItem(SAVE_KEY_PREFIX + slotId);
  } catch {
    // Nothing to do if storage is blocked.
  }
}

export function summarizeSave(saveFile: SaveFile): SaveSlotSummary {
  return {
    slotId: saveFile.slotId,
    savedAtIso: saveFile.savedAtIso,
    playTimeSeconds: saveFile.playTimeSeconds,
    level: saveFile.state.progression.level,
    zoneId: saveFile.state.zoneId,
    sliceStage: saveFile.state.sliceStage,
    gold: saveFile.state.gold,
  };
}

export function listSaveSummaries(
  storage: KeyValueStorage | null,
): Partial<Record<SaveSlotId, SaveSlotSummary>> {
  const summaries: Partial<Record<SaveSlotId, SaveSlotSummary>> = {};
  (['autosave', ...MANUAL_SAVE_SLOTS] as SaveSlotId[]).forEach((slotId) => {
    const saveFile = readSave(storage, slotId);
    if (saveFile) summaries[slotId] = summarizeSave(saveFile);
  });
  return summaries;
}

// Continue = newest save across autosave + manual slots.
export function newestSaveSlot(
  summaries: Partial<Record<SaveSlotId, SaveSlotSummary>>,
): SaveSlotId | null {
  let newest: SaveSlotSummary | null = null;
  Object.values(summaries).forEach((summary) => {
    if (summary && (!newest || summary.savedAtIso > newest.savedAtIso)) newest = summary;
  });
  return newest ? (newest as SaveSlotSummary).slotId : null;
}

export function formatPlayTime(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}
