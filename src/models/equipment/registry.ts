import type * as THREE from 'three';
import { createArmorDarksteel, createArmorLeather, createArmorPlate, createArmorRoninWorn } from './armors';
import { createCapeTattered } from './capes';
import { createHelmetCap, createHelmetHorned } from './helmets';
import {
  createBootsGreaves,
  createBootsWrappedWorn,
  createGlovesKote,
  createGlovesWrapsWorn,
  createHatKasa,
  createPantsHakama,
  createPantsHakamaWorn,
  createPantsLamellar,
} from './pieces';
import { createShieldBattered, createShieldRound, createShieldTower, createShieldWood } from './shields';
import {
  createArmorGrovewarden,
  createCapeWidow,
  createHelmetBellwarden,
  createShieldStag,
} from './legendary';
import {
  createKatanaPlain,
  createKatanaChipped,
  createKatanaRootfang,
  createSwordLanternOath,
  createKatanaEmber,
  createSwordEmber,
  createSwordKnight,
  createSwordRusty,
} from './swords';

// modelKey (from src/data/items.ts) -> model factory.
// New equipment: add the model function, register it here, add the item data.
export type EquipmentModelFactory = () => THREE.Group;

export const EQUIPMENT_MODELS: Record<string, EquipmentModelFactory> = {
  // Starting set (lowest tier)
  'katana-plain': createKatanaPlain,
  'shield-battered': createShieldBattered,
  'armor-ronin-worn': createArmorRoninWorn,
  'katana-chipped': createKatanaChipped,
  'katana-ember': createKatanaEmber,
  'sword-rusty': createSwordRusty,
  'sword-knight': createSwordKnight,
  'sword-ember': createSwordEmber,
  'shield-round': createShieldRound,
  'shield-wood': createShieldWood,
  'shield-tower': createShieldTower,
  'helmet-cap': createHelmetCap,
  'helmet-horned': createHelmetHorned,
  'armor-darksteel': createArmorDarksteel,
  'armor-leather': createArmorLeather,
  'armor-plate': createArmorPlate,
  'cape-tattered': createCapeTattered,
  'hat-kasa': createHatKasa,
  'pants-hakama-worn': createPantsHakamaWorn,
  'pants-hakama': createPantsHakama,
  'pants-lamellar': createPantsLamellar,
  'boots-wrapped-worn': createBootsWrappedWorn,
  'boots-greaves': createBootsGreaves,
  'gloves-wraps-worn': createGlovesWrapsWorn,
  'gloves-kote': createGlovesKote,
  // Legendaries (data/loot.ts)
  'katana-rootfang': createKatanaRootfang,
  'sword-lantern-oath': createSwordLanternOath,
  'armor-grovewarden': createArmorGrovewarden,
  'helmet-bellwarden': createHelmetBellwarden,
  'shield-stag': createShieldStag,
  'cape-widow': createCapeWidow,
};

export function createEquipmentModel(modelKey: string): THREE.Group | null {
  const factory = EQUIPMENT_MODELS[modelKey];
  return factory ? factory() : null;
}
