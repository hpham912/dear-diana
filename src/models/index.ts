// Shared model library — barrel export, same pattern as the church app's
// common-component/index.ts. Import models from here, never deep paths.
export { PALETTE, material, emissiveMaterial, type PaletteKey } from './materials';
export { ball, box, cone, cylinder, limb, plate, spike, taperedBox, torus, groupAt } from './helpers';

export { createHero, type HeroRig } from './characters/hero';
export { createCc0HeroRig } from './characters/cc0-base';
export { createHeroV2, type HeroV2ShowcasePose } from './characters/hero-v2';

export {
  createKatanaPlain,
  createKatanaChipped,
  createKatanaEmber,
  createKatanaRootfang,
  createSwordRusty,
  createSwordKnight,
  createSwordEmber,
  createSwordLanternOath,
} from './equipment/swords';
export {
  createArmorGrovewarden,
  createCapeWidow,
  createHelmetBellwarden,
  createShieldStag,
} from './equipment/legendary';
export { createShieldBattered, createShieldRound, createShieldWood, createShieldTower } from './equipment/shields';
export { createHelmetCap, createHelmetHorned } from './equipment/helmets';
export { createArmorDarksteel, createArmorLeather, createArmorPlate, createArmorRoninWorn } from './equipment/armors';
export { createCapeTattered } from './equipment/capes';
export {
  EQUIPMENT_MODELS,
  createEquipmentModel,
  type EquipmentModelFactory,
} from './equipment/registry';

export {
  createTorch,
  createDeadTree,
  createStonePillar,
  createBrokenPillar,
  createRock,
} from './props/props';

export {
  createVillageHouse,
  createToriiGate,
  createStoneLantern,
  createMarketStall,
  createForge,
  createOldBridge,
  createFenceSegment,
  createPineTree,
  createNpcFigure,
  type VillageHouseOptions,
  type NpcFigureOptions,
} from './props/village';
export {
  createDestructible,
  updateDestructibleShards,
  type DestructibleKind,
  type DestructibleProp,
  type DestructibleShard,
} from './props/destructibles';
export { createElderroot } from './characters/bosses';
export {
  createCreatureModel,
  createWolf,
  createOni,
  createBandit,
  createGhoul,
  createHina,
  createThornCage,
  type CreatureRig,
  type FlashMaterial,
} from './characters/enemies';

export {
  seededRng,
  radialGlowTexture,
  createGlowSprite,
  createLightPool,
  createGrassField,
  createFernPatch,
  createRockScatter,
  createPebbleScatter,
  createMushroomClusters,
  createBambooGrove,
  createCobbleSurface,
  createReedBeds,
  createDetailedPine,
  createMossBoulder,
  createFallenLog,
  createShrineStones,
  createBannerPole,
  createCrow,
  createWoodPile,
  createSackPile,
  createHandCart,
  createStoneWell,
  createBackdrop,
  createSkyDome,
  type Rng,
  type ScatterArea,
  type ScatterKeepOut,
} from './props/environment';
