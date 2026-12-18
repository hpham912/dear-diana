import type { EquipmentSlot } from '../game/types';

// Data-driven item definitions. Adding an item = one entry here + one model
// function registered in src/models/equipment/registry.ts under `modelKey`.
// The engine equips by item id; it never hard-codes item behavior.

export interface ItemStats {
  damage?: number;
  defense?: number;
  blockChance?: number;
}

export interface ItemDefinition {
  id: string;
  name: string;
  slot: EquipmentSlot;
  modelKey: string;
  stats: ItemStats;
  description: string;
}

// STARTING SET — lowest tier in every slot (poor ronin). Renjiro
// begins in worn/chipped/rusty gear; anything better is loot/vendor.
export const STARTING_GEAR: Partial<Record<EquipmentSlot, string>> = {
  rightHand: 'katana-plain',
  leftHand: 'shield-battered',
  chest: 'armor-ronin-worn',
  legs: 'pants-hakama-worn',
  boots: 'boots-wrapped-worn',
  gloves: 'gloves-wraps-worn',
  back: 'cape-tattered',
};

export const ITEMS: ItemDefinition[] = [
  // Starting gear (lowest tier)
  {
    id: 'katana-plain',
    name: 'Plain Katana',
    slot: 'rightHand',
    modelKey: 'katana-plain',
    stats: { damage: 4 },
    description: 'Dull iron, chipped edge, faded wrap. The sword he buried.',
  },
  {
    id: 'shield-battered',
    name: 'Battered Shield',
    slot: 'leftHand',
    modelKey: 'shield-battered',
    stats: { defense: 1, blockChance: 0.12 },
    description: 'Cracked planks, rusted rim, rope holding it together.',
  },
  {
    id: 'armor-ronin-worn',
    name: 'Worn Ronin Armor',
    slot: 'chest',
    modelKey: 'armor-ronin-worn',
    stats: { defense: 2 },
    description: 'Rusty breastplate, frayed lamellar. A poor ronin\'s armor.',
  },
  // Weapons (right hand)
  {
    id: 'katana-chipped',
    name: 'Chipped Katana',
    slot: 'rightHand',
    modelKey: 'katana-chipped',
    stats: { damage: 7 },
    description: 'His own blade, carried home. The edge remembers every fight.',
  },
  {
    id: 'katana-ember',
    name: 'Ember Katana',
    slot: 'rightHand',
    modelKey: 'katana-ember',
    stats: { damage: 18 },
    description: 'Forged in the tomb fires. It never cools.',
  },
  {
    id: 'sword-rusty',
    name: 'Rusty Sword',
    slot: 'rightHand',
    modelKey: 'sword-rusty',
    stats: { damage: 4 },
    description: 'What the warrior carried home from the war.',
  },
  {
    id: 'sword-knight',
    name: "Knight's Sword",
    slot: 'rightHand',
    modelKey: 'sword-knight',
    stats: { damage: 9 },
    description: 'Clean steel, kept sharp.',
  },
  {
    id: 'sword-ember',
    name: 'Emberbrand',
    slot: 'rightHand',
    modelKey: 'sword-ember',
    stats: { damage: 15 },
    description: 'The blade smoulders and never cools.',
  },
  // Shields (left hand)
  {
    id: 'shield-round',
    name: 'Vale Round Shield',
    slot: 'leftHand',
    modelKey: 'shield-round',
    stats: { defense: 4, blockChance: 0.22 },
    description: 'Deep green, silver wings. The valley crest.',
  },
  {
    id: 'shield-wood',
    name: 'Wooden Shield',
    slot: 'leftHand',
    modelKey: 'shield-wood',
    stats: { defense: 2, blockChance: 0.15 },
    description: 'Village-made. Better than nothing.',
  },
  {
    id: 'shield-tower',
    name: 'Tower Shield',
    slot: 'leftHand',
    modelKey: 'shield-tower',
    stats: { defense: 6, blockChance: 0.3 },
    description: 'A door of iron. Slow, but nothing gets through.',
  },
  // Helmets (head)
  {
    id: 'helmet-cap',
    name: 'Iron Cap',
    slot: 'head',
    modelKey: 'helmet-cap',
    stats: { defense: 2 },
    description: 'Simple. Dented. Works.',
  },
  {
    id: 'helmet-horned',
    name: 'Horned Helm',
    slot: 'head',
    modelKey: 'helmet-horned',
    stats: { defense: 5 },
    description: 'Taken from something that no longer needs it.',
  },
  // Armor (chest)
  {
    id: 'armor-darksteel',
    name: 'Darksteel Lamellar',
    slot: 'chest',
    modelKey: 'armor-darksteel',
    stats: { defense: 7 },
    description: 'European breastplate, samurai lamellar, emerald lacing.',
  },
  {
    id: 'armor-leather',
    name: 'Worn Leather',
    slot: 'chest',
    modelKey: 'armor-leather',
    stats: { defense: 3 },
    description: 'Travel-worn, patched twice.',
  },
  {
    id: 'armor-plate',
    name: 'Dark Plate',
    slot: 'chest',
    modelKey: 'armor-plate',
    stats: { defense: 9 },
    description: 'Blackened plate from the crypt armory.',
  },
  // Cape (back)
  {
    id: 'cape-tattered',
    name: 'Tattered Cape',
    slot: 'back',
    modelKey: 'cape-tattered',
    stats: { defense: 1 },
    description: 'Dark cloth, faded lining, torn by the road home.',
  },
  // Hat (head slot, cloth alternative to helmets)
  {
    id: 'hat-kasa',
    name: 'Straw Kasa',
    slot: 'head',
    modelKey: 'hat-kasa',
    stats: { defense: 1 },
    description: 'A wandering ronin\'s hat. Rain, sun, and prying eyes kept off.',
  },
  // Pants (legs)
  {
    id: 'pants-hakama-worn',
    name: 'Worn Hakama',
    slot: 'legs',
    modelKey: 'pants-hakama-worn',
    stats: { defense: 1 },
    description: 'Baggy, patched, road-worn.',
  },
  {
    id: 'pants-hakama',
    name: 'Charcoal Hakama',
    slot: 'legs',
    modelKey: 'pants-hakama',
    stats: { defense: 3 },
    description: 'Clean charcoal cloth, gathered at the shin.',
  },
  {
    id: 'pants-lamellar',
    name: 'Lamellar Haidate',
    slot: 'legs',
    modelKey: 'pants-lamellar',
    stats: { defense: 6 },
    description: 'Blackened thigh guards over hakama cloth.',
  },
  // Boots (boots)
  {
    id: 'boots-wrapped-worn',
    name: 'Wrapped Boots',
    slot: 'boots',
    modelKey: 'boots-wrapped-worn',
    stats: { defense: 1 },
    description: 'Dull shin plate, leather wraps, tired soles.',
  },
  {
    id: 'boots-greaves',
    name: 'Blacksteel Greaves',
    slot: 'boots',
    modelKey: 'boots-greaves',
    stats: { defense: 5 },
    description: 'Shaped shin plates and knee cops, blackened steel.',
  },
  // Gloves (gloves)
  {
    id: 'gloves-wraps-worn',
    name: 'Cloth Hand Wraps',
    slot: 'gloves',
    modelKey: 'gloves-wraps-worn',
    stats: { defense: 1 },
    description: 'Faded wraps and a leather forearm guard.',
  },
  {
    id: 'gloves-kote',
    name: 'Lamellar Kote',
    slot: 'gloves',
    modelKey: 'gloves-kote',
    stats: { defense: 4 },
    description: 'Steel-banded forearm guards, samurai kote.',
  },
  // Legendaries — fixed items with special effects (see data/loot.ts).
  // They equip through the same attach-point flow as everything else.
  {
    id: 'katana-rootfang',
    name: 'Rootfang, Blade of the Grove',
    slot: 'rightHand',
    modelKey: 'katana-rootfang',
    stats: { damage: 26 },
    description: 'Carved from Elderroot\'s heartwood, edged in ember. Whirlwind leaves burning roots.',
  },
  {
    id: 'sword-lantern-oath',
    name: 'Oath of the Fallen Lantern',
    slot: 'rightHand',
    modelKey: 'sword-lantern-oath',
    stats: { damage: 24 },
    description: 'The shrine blade. Ember Slam calls down a second, smaller slam.',
  },
  {
    id: 'armor-grovewarden',
    name: 'Grovewarden Plate',
    slot: 'chest',
    modelKey: 'armor-grovewarden',
    stats: { defense: 16 },
    description: 'Plate grown over with living bark. Standing still roots you: +40% defense.',
  },
  {
    id: 'helmet-bellwarden',
    name: 'Bellwarden Kabuto',
    slot: 'head',
    modelKey: 'helmet-bellwarden',
    stats: { defense: 10 },
    description: 'It tolls when danger is near. Dash Strike leaves a stunning chime.',
  },
  {
    id: 'shield-stag',
    name: 'Aegis of the White Stag',
    slot: 'leftHand',
    modelKey: 'shield-stag',
    stats: { defense: 10, blockChance: 0.38 },
    description: 'Antler-crowned and moon-pale. Blocking restores 3% max HP.',
  },
  {
    id: 'cape-widow',
    name: "Widow's Veil",
    slot: 'back',
    modelKey: 'cape-widow',
    stats: { defense: 4 },
    description: 'Woven from cellar silk. Kills have a chance to spawn a friendly spiderling.',
  },
];

export function itemById(itemId: string): ItemDefinition | undefined {
  return ITEMS.find((item) => item.id === itemId);
}

export function itemsForSlot(slot: EquipmentSlot): ItemDefinition[] {
  return ITEMS.filter((item) => item.slot === slot);
}
