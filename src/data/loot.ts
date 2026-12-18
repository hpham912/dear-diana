import { ITEMS, itemById, type ItemDefinition } from './items';
import type { GearTotals } from './attributes';
import type { EquipmentSlot } from '../game/types';

// Loot system: rarity tiers, random affixes, boss drop tables.
// Diablo/PoE flavor: white -> blue -> yellow -> orange, named rares,
// legendaries with build-changing special effects (fixed items in
// data/items.ts, metadata here).

export type ItemRarity = 'common' | 'magic' | 'rare' | 'legendary';

export const RARITY_INFO: Record<
  ItemRarity,
  { name: string; colorHex: string; affixCount: [number, number]; statMultiplier: number }
> = {
  common: { name: 'Common', colorHex: '#d8d4c8', affixCount: [0, 0], statMultiplier: 1 },
  magic: { name: 'Magic', colorHex: '#6f9be0', affixCount: [1, 2], statMultiplier: 1.15 },
  rare: { name: 'Rare', colorHex: '#e0c34f', affixCount: [3, 4], statMultiplier: 1.35 },
  legendary: { name: 'Legendary', colorHex: '#e07f2e', affixCount: [2, 3], statMultiplier: 1.6 },
};

export type AffixStatKey =
  | 'bonusStrength'
  | 'bonusDexterity'
  | 'bonusVitality'
  | 'bonusSpirit'
  | 'bonusMaxHealth'
  | 'bonusCritChance'
  | 'bonusMoveSpeedPercent'
  | 'bonusSkillDamagePercent'
  | 'bonusCooldownReductionPercent'
  | 'lifeOnHit'
  | 'emberDamage'
  | 'defense'
  | 'blockChance';

export interface AffixDefinition {
  id: string;
  // Name fragment: prefixes go before the base name, suffixes after.
  label: string;
  position: 'prefix' | 'suffix';
  statKey: AffixStatKey;
  // Value range at item level 1; scales +8% per item level.
  minValue: number;
  maxValue: number;
  format: (value: number) => string;
  allowedSlots?: EquipmentSlot[];
}

const percent = (value: number): string => `${Math.round(value * 100)}%`;
const flat = (value: number): string => `${Math.round(value)}`;

export const AFFIXES: AffixDefinition[] = [
  { id: 'of-the-bear', label: 'of the Bear', position: 'suffix', statKey: 'bonusStrength', minValue: 2, maxValue: 5, format: (value) => `+${flat(value)} Strength` },
  { id: 'of-the-fox', label: 'of the Fox', position: 'suffix', statKey: 'bonusDexterity', minValue: 2, maxValue: 5, format: (value) => `+${flat(value)} Dexterity` },
  { id: 'of-the-boar', label: 'of the Boar', position: 'suffix', statKey: 'bonusVitality', minValue: 2, maxValue: 5, format: (value) => `+${flat(value)} Vitality` },
  { id: 'of-the-shrine', label: 'of the Shrine', position: 'suffix', statKey: 'bonusSpirit', minValue: 2, maxValue: 5, format: (value) => `+${flat(value)} Spirit` },
  { id: 'sturdy', label: 'Sturdy', position: 'prefix', statKey: 'bonusMaxHealth', minValue: 10, maxValue: 28, format: (value) => `+${flat(value)} Max HP` },
  { id: 'keen', label: 'Keen', position: 'prefix', statKey: 'bonusCritChance', minValue: 0.02, maxValue: 0.05, format: (value) => `+${percent(value)} Crit Chance`, allowedSlots: ['rightHand', 'head'] },
  { id: 'swift', label: 'Swift', position: 'prefix', statKey: 'bonusMoveSpeedPercent', minValue: 3, maxValue: 7, format: (value) => `+${flat(value)}% Move Speed`, allowedSlots: ['back', 'chest', 'boots', 'legs'] },
  { id: 'ember-touched', label: 'Ember-Touched', position: 'prefix', statKey: 'emberDamage', minValue: 2, maxValue: 6, format: (value) => `+${flat(value)} Ember Damage`, allowedSlots: ['rightHand'] },
  { id: 'of-embers', label: 'of Embers', position: 'suffix', statKey: 'bonusSkillDamagePercent', minValue: 4, maxValue: 10, format: (value) => `+${flat(value)}% Skill Damage` },
  { id: 'of-the-bell', label: 'of the Bell', position: 'suffix', statKey: 'bonusCooldownReductionPercent', minValue: 3, maxValue: 7, format: (value) => `-${flat(value)}% Skill Cooldowns`, allowedSlots: ['head', 'back'] },
  { id: 'vampiric', label: 'Vampiric', position: 'prefix', statKey: 'lifeOnHit', minValue: 1, maxValue: 3, format: (value) => `+${flat(value)} Life on Hit`, allowedSlots: ['rightHand'] },
  { id: 'reinforced', label: 'Reinforced', position: 'prefix', statKey: 'defense', minValue: 2, maxValue: 6, format: (value) => `+${flat(value)} Defense`, allowedSlots: ['chest', 'head', 'leftHand', 'legs', 'boots', 'gloves'] },
  { id: 'of-warding', label: 'of Warding', position: 'suffix', statKey: 'blockChance', minValue: 0.03, maxValue: 0.07, format: (value) => `+${percent(value)} Block Chance`, allowedSlots: ['leftHand'] },
];

export interface RolledAffix {
  affixId: string;
  statKey: AffixStatKey;
  value: number;
  text: string;
}

export interface RolledItem {
  uid: string;
  baseItemId: string;
  name: string;
  rarity: ItemRarity;
  itemLevel: number;
  slot: EquipmentSlot;
  modelKey: string;
  // Scaled base stats (damage/defense/block) after rarity multiplier.
  damage: number;
  defense: number;
  blockChance: number;
  affixes: RolledAffix[];
  specialEffect?: string;
}

// Legendaries: fixed items + the effect text the UI shows in orange.
// Which boss can drop which legendary lives in data/bosses.ts loot tables.
export const LEGENDARY_EFFECTS: Record<string, string> = {
  'katana-rootfang': 'Whirlwind leaves a ring of burning roots that damages enemies standing in it.',
  'sword-lantern-oath': 'Ember Slam echoes: a second, smaller slam lands 0.6s later.',
  'armor-grovewarden': 'Standing still for 1s roots you: +40% defense until you move.',
  'helmet-bellwarden': 'Dash Strike ends with a stunning chime (1s stun).',
  'shield-stag': 'Blocking an attack restores 3% of max HP.',
  'cape-widow': 'Kills have a 15% chance to spawn a friendly spiderling for 20s.',
};

export const LEGENDARY_ITEM_IDS = Object.keys(LEGENDARY_EFFECTS);

// Base items that random loot can roll from (legendaries excluded).
const ROLLABLE_BASE_ITEMS = ITEMS.filter((item) => !LEGENDARY_ITEM_IDS.includes(item.id));

export type LootSourceKind = 'trash' | 'elite' | 'destructible' | 'miniBoss' | 'secretBoss' | 'finalBoss';

export interface LootTable {
  // How many items drop (inclusive range).
  itemCount: [number, number];
  // Rarity weights; mini-bosses guarantee rare+ via minimumRarity.
  rarityWeights: Record<ItemRarity, number>;
  minimumRarity?: ItemRarity;
  // Chance (0-1) that one drop is replaced by a legendary from this pool.
  legendaryChance: number;
  legendaryPool?: string[];
  goldRange: [number, number];
  potionChance: number;
}

export const LOOT_TABLES: Record<LootSourceKind, LootTable> = {
  trash: {
    itemCount: [0, 1],
    rarityWeights: { common: 70, magic: 26, rare: 4, legendary: 0 },
    legendaryChance: 0,
    goldRange: [2, 14],
    potionChance: 0.06,
  },
  elite: {
    itemCount: [1, 2],
    rarityWeights: { common: 25, magic: 50, rare: 25, legendary: 0 },
    legendaryChance: 0.01,
    legendaryPool: LEGENDARY_ITEM_IDS,
    goldRange: [25, 70],
    potionChance: 0.35,
  },
  destructible: {
    itemCount: [0, 1],
    rarityWeights: { common: 80, magic: 18, rare: 2, legendary: 0 },
    legendaryChance: 0,
    goldRange: [1, 10],
    potionChance: 0.12,
  },
  miniBoss: {
    itemCount: [2, 3],
    rarityWeights: { common: 0, magic: 35, rare: 65, legendary: 0 },
    minimumRarity: 'rare',
    legendaryChance: 0.08,
    legendaryPool: LEGENDARY_ITEM_IDS,
    goldRange: [120, 260],
    potionChance: 1,
  },
  secretBoss: {
    itemCount: [3, 4],
    rarityWeights: { common: 0, magic: 20, rare: 80, legendary: 0 },
    minimumRarity: 'rare',
    legendaryChance: 0.35,
    goldRange: [250, 500],
    potionChance: 1,
  },
  finalBoss: {
    itemCount: [4, 5],
    rarityWeights: { common: 0, magic: 10, rare: 90, legendary: 0 },
    minimumRarity: 'rare',
    legendaryChance: 0.6,
    legendaryPool: ['katana-rootfang', 'armor-grovewarden', 'sword-lantern-oath'],
    goldRange: [500, 900],
    potionChance: 1,
  },
};

export interface LootDrop {
  items: RolledItem[];
  gold: number;
  potions: number;
}

let nextUid = 1;

function randomBetween(random: () => number, min: number, max: number): number {
  return min + random() * (max - min);
}

function randomInt(random: () => number, min: number, max: number): number {
  return Math.floor(randomBetween(random, min, max + 1));
}

function pickWeightedRarity(
  random: () => number,
  weights: Record<ItemRarity, number>,
): ItemRarity {
  const totalWeight =
    weights.common + weights.magic + weights.rare + weights.legendary;
  let roll = random() * totalWeight;
  const order: ItemRarity[] = ['common', 'magic', 'rare', 'legendary'];
  for (const rarity of order) {
    roll -= weights[rarity];
    if (roll <= 0) {
      return rarity;
    }
  }
  return 'common';
}

const RARITY_RANK: Record<ItemRarity, number> = {
  common: 0,
  magic: 1,
  rare: 2,
  legendary: 3,
};

const RARE_NAME_PREFIXES = ['Grim', 'Hollow', 'Ember', 'Thorn', 'Mist', 'Iron', 'Silent', 'Root'];
const RARE_NAME_SUFFIXES = ['Ward', 'Bite', 'Veil', 'Oath', 'Crown', 'Thorn', 'Bell', 'Fang'];

function rollAffixes(
  random: () => number,
  baseItem: ItemDefinition,
  rarity: ItemRarity,
  itemLevel: number,
): RolledAffix[] {
  const [minCount, maxCount] = RARITY_INFO[rarity].affixCount;
  const count = randomInt(random, minCount, maxCount);
  const candidates = AFFIXES.filter(
    (affix) => !affix.allowedSlots || affix.allowedSlots.includes(baseItem.slot),
  );
  const shuffled = [...candidates].sort(() => random() - 0.5);
  const levelScale = 1 + (itemLevel - 1) * 0.08;
  return shuffled.slice(0, count).map((affix) => {
    const rawValue = randomBetween(random, affix.minValue, affix.maxValue) * levelScale;
    // Flat stats read better as integers; chances keep two decimals.
    const value =
      affix.statKey === 'bonusCritChance' || affix.statKey === 'blockChance'
        ? Math.round(rawValue * 100) / 100
        : Math.max(1, Math.round(rawValue));
    return { affixId: affix.id, statKey: affix.statKey, value, text: affix.format(value) };
  });
}

function buildRolledItem(
  random: () => number,
  baseItem: ItemDefinition,
  rarity: ItemRarity,
  itemLevel: number,
): RolledItem {
  const affixes = rollAffixes(random, baseItem, rarity, itemLevel);
  const multiplier = RARITY_INFO[rarity].statMultiplier * (1 + (itemLevel - 1) * 0.06);
  let name = baseItem.name;
  if (rarity === 'magic' && affixes.length > 0) {
    const firstAffix = AFFIXES.find((affix) => affix.id === affixes[0].affixId);
    if (firstAffix) {
      name =
        firstAffix.position === 'prefix'
          ? `${firstAffix.label} ${baseItem.name}`
          : `${baseItem.name} ${firstAffix.label}`;
    }
  } else if (rarity === 'rare') {
    const prefix = RARE_NAME_PREFIXES[randomInt(random, 0, RARE_NAME_PREFIXES.length - 1)];
    const suffix = RARE_NAME_SUFFIXES[randomInt(random, 0, RARE_NAME_SUFFIXES.length - 1)];
    name = `${prefix}${suffix.toLowerCase()} ${baseItem.name}`;
  } else if (rarity === 'legendary') {
    name = baseItem.name;
  }
  return {
    uid: `item-${nextUid++}`,
    baseItemId: baseItem.id,
    name,
    rarity,
    itemLevel,
    slot: baseItem.slot,
    modelKey: baseItem.modelKey,
    damage: Math.round((baseItem.stats.damage ?? 0) * multiplier),
    defense: Math.round((baseItem.stats.defense ?? 0) * multiplier),
    blockChance: Math.min(0.6, (baseItem.stats.blockChance ?? 0) * (rarity === 'common' ? 1 : 1.1)),
    affixes,
    specialEffect: LEGENDARY_EFFECTS[baseItem.id],
  };
}

export function rollLegendary(
  random: () => number,
  itemLevel: number,
  legendaryPool: string[] = LEGENDARY_ITEM_IDS,
): RolledItem {
  const legendaryId = legendaryPool[randomInt(random, 0, legendaryPool.length - 1)];
  const baseItem = itemById(legendaryId);
  if (!baseItem) {
    throw new Error(`Unknown legendary: ${legendaryId}`);
  }
  return buildRolledItem(random, baseItem, 'legendary', itemLevel);
}

// Main entry: roll a full drop for a kill / break / boss.
export function rollLoot(
  source: LootSourceKind,
  itemLevel: number,
  random: () => number = Math.random,
  tableOverride?: LootTable,
): LootDrop {
  const table = tableOverride ?? LOOT_TABLES[source];
  const itemCount = randomInt(random, table.itemCount[0], table.itemCount[1]);
  const items: RolledItem[] = [];
  for (let itemIndex = 0; itemIndex < itemCount; itemIndex += 1) {
    let rarity = pickWeightedRarity(random, table.rarityWeights);
    // First drop from a boss always honors the guaranteed floor.
    if (
      itemIndex === 0 &&
      table.minimumRarity &&
      RARITY_RANK[rarity] < RARITY_RANK[table.minimumRarity]
    ) {
      rarity = table.minimumRarity;
    }
    const baseItem = ROLLABLE_BASE_ITEMS[randomInt(random, 0, ROLLABLE_BASE_ITEMS.length - 1)];
    items.push(buildRolledItem(random, baseItem, rarity, itemLevel));
  }
  if (table.legendaryChance > 0 && random() < table.legendaryChance) {
    items.push(rollLegendary(random, itemLevel, table.legendaryPool));
  }
  return {
    items,
    gold: randomInt(random, table.goldRange[0], table.goldRange[1]),
    potions: random() < table.potionChance ? 1 : 0,
  };
}

// Sum a set of equipped rolled items into the totals deriveStats consumes.
export function gearTotalsFromItems(equippedItems: RolledItem[]): GearTotals {
  const totals: GearTotals = {
    weaponDamage: 0,
    defense: 0,
    blockChance: 0,
    bonusStrength: 0,
    bonusDexterity: 0,
    bonusVitality: 0,
    bonusSpirit: 0,
    bonusMaxHealth: 0,
    bonusCritChance: 0,
    bonusMoveSpeedPercent: 0,
    bonusSkillDamagePercent: 0,
    bonusCooldownReductionPercent: 0,
    lifeOnHit: 0,
    emberDamage: 0,
  };
  equippedItems.forEach((item) => {
    if (item.slot === 'rightHand') {
      totals.weaponDamage += item.damage;
    }
    totals.defense += item.defense;
    totals.blockChance += item.blockChance;
    item.affixes.forEach((affix) => {
      totals[affix.statKey] += affix.value;
    });
  });
  return totals;
}
