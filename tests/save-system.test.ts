// Save system tests: slots, autosave, settings, corruption safety.
// Run: npx esbuild tests/save-system.test.ts --bundle --platform=node
//        --format=esm --outfile=/tmp/save-test.mjs && node /tmp/save-test.mjs
import { createProgression } from '../src/data/attributes';
import { createConsequenceState } from '../src/game/consequences';
import {
  deleteSave,
  formatPlayTime,
  listSaveSummaries,
  loadSettings,
  newestSaveSlot,
  parseSaveFile,
  readSave,
  sanitizeSettings,
  storeSettings,
  writeSave,
  type KeyValueStorage,
  type SaveStateData,
} from '../src/game/save';

let passed = 0;
function check(name: string, condition: boolean): void {
  if (!condition) throw new Error(`FAIL: ${name}`);
  passed += 1;
  console.log(`ok - ${name}`);
}

function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

function sampleState(level: number): SaveStateData {
  const progression = createProgression();
  progression.level = level;
  progression.experience = 42;
  progression.unspentPoints = 6;
  progression.allocated.strength = 3;
  const consequences = createConsequenceState();
  consequences.questStates['blacksmiths-apprentice'] = {
    questId: 'blacksmiths-apprentice',
    currentStepId: 'find-apprentice',
    status: 'active',
    choicesMade: [],
  };
  consequences.flags['saved-bear-cub'] = true;
  return {
    actId: 'act1-forest',
    zoneId: 'emberfall-village',
    sliceStage: 'bridge',
    heroPosition: { x: 1.5, z: -8, rotationY: Math.PI },
    heroHealth: 87,
    heroHealthPercent: 72,
    progression,
    gold: 145,
    potions: 3,
    inventory: [
      {
        uid: 'item-99',
        baseItemId: 'katana-rootfang',
        name: 'Rootfang, Blade of the Grove',
        rarity: 'legendary',
        itemLevel: 8,
        slot: 'rightHand',
        modelKey: 'katana-rootfang',
        damage: 26,
        defense: 0,
        blockChance: 0,
        affixes: [],
        specialEffect: 'Whirlwind leaves burning roots.',
      },
    ],
    equippedRolledItems: {},
    equippedBaseItemIds: { rightHand: 'katana-plain', chest: 'armor-ronin-worn' },
    defeatedBossIds: [],
    talkedNpcIds: ['elder-matsu'],
    consequences,
  };
}

const storage = memoryStorage();

// Settings round-trip + sanitizing.
check('default language is Vietnamese', loadSettings(storage).language === 'vi');
storeSettings(storage, { ...loadSettings(storage), language: 'en', musicVolume: 0.3 });
check('settings persist', loadSettings(storage).language === 'en');
check('settings volume persists', loadSettings(storage).musicVolume === 0.3);
check('bad volume clamped', sanitizeSettings({ musicVolume: 9 }).musicVolume === 1);
check('bad language falls back', sanitizeSettings({ language: 'fr' }).language === 'vi');
check('bad quality falls back', sanitizeSettings({ quality: 'ultra' }).quality === 'high');

// Slot write/read/summary/continue/delete.
writeSave(storage, 'slot1', sampleState(4), 754, new Date('2026-12-17T10:00:00Z'));
writeSave(storage, 'autosave', sampleState(5), 900, new Date('2026-12-17T11:00:00Z'));
const loaded = readSave(storage, 'slot1');
check('save round-trips level', loaded?.state.progression.level === 4);
check('save round-trips inventory legendary', loaded?.state.inventory[0]?.rarity === 'legendary');
check('save round-trips quest', Boolean(loaded?.state.consequences.questStates['blacksmiths-apprentice']));
check('save round-trips flags', loaded?.state.consequences.flags['saved-bear-cub'] === true);
check('save round-trips gear', loaded?.state.equippedBaseItemIds.rightHand === 'katana-plain');
const summaries = listSaveSummaries(storage);
check('summaries list both saves', Boolean(summaries.slot1 && summaries.autosave));
check('continue picks newest (autosave)', newestSaveSlot(summaries) === 'autosave');
deleteSave(storage, 'autosave');
check('delete removes slot', readSave(storage, 'autosave') === null);
check('continue falls back to slot1', newestSaveSlot(listSaveSummaries(storage)) === 'slot1');

// Corruption safety.
check('corrupt json rejected', parseSaveFile('{nope') === null);
check('wrong version rejected', parseSaveFile(JSON.stringify({ version: 99, state: {} })) === null);
check('missing core fields rejected', parseSaveFile(JSON.stringify({ version: 1, state: {} })) === null);
check('empty rejected', parseSaveFile(null) === null);
check('no storage is safe', readSave(null, 'slot1') === null && writeSave(null, 'slot1', sampleState(1), 0) === null);

check('play time formats', formatPlayTime(754) === '12:34' && formatPlayTime(3725) === '1:02:05');

console.log(`\n${passed} save-system checks passed`);
