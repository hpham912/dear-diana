// Attributes + leveling. Pure data/logic (no Three.js) so the engine, UI,
// and future save system all share one source of truth.
//
// Hoang's rule: every level-up grants 6 attribute points to allocate.
// Attributes: Strength, Dexterity, Vitality, Spirit.

export type AttributeId = 'strength' | 'dexterity' | 'vitality' | 'spirit';

export interface AttributeDefinition {
  id: AttributeId;
  name: string;
  shortName: string;
  description: string;
  // Human-readable per-point effect, shown in the level-up UI.
  perPointText: string;
}

export const ATTRIBUTES: AttributeDefinition[] = [
  {
    id: 'strength',
    name: 'Strength',
    shortName: 'STR',
    description: 'Raw power behind every cut.',
    perPointText: '+2% weapon damage, +0.4 flat damage',
  },
  {
    id: 'dexterity',
    name: 'Dexterity',
    shortName: 'DEX',
    description: 'Speed of hand and foot.',
    perPointText: '+0.5% crit chance, +0.6% move speed, +0.4% attack speed',
  },
  {
    id: 'vitality',
    name: 'Vitality',
    shortName: 'VIT',
    description: 'How much punishment the body can take.',
    perPointText: '+8 max HP, +0.15 HP/s regeneration',
  },
  {
    id: 'spirit',
    name: 'Spirit',
    shortName: 'SPI',
    description: 'Ember discipline behind skills.',
    perPointText: '+2.5% skill damage, -0.8% skill cooldowns (max -30%)',
  },
];

export function attributeById(attributeId: AttributeId): AttributeDefinition {
  const found = ATTRIBUTES.find((attribute) => attribute.id === attributeId);
  if (!found) {
    throw new Error(`Unknown attribute: ${attributeId}`);
  }
  return found;
}

export const POINTS_PER_LEVEL = 6;
export const MAX_LEVEL = 30;
// Act 1 is tuned to take the hero from level 1 to about level 12.
export const ACT1_EXPECTED_END_LEVEL = 12;

export type AttributeAllocation = Record<AttributeId, number>;

export const BASE_ATTRIBUTES: AttributeAllocation = {
  strength: 10,
  dexterity: 10,
  vitality: 10,
  spirit: 10,
};

// XP required to go from `level` to `level + 1`.
export function xpToNextLevel(level: number): number {
  if (level >= MAX_LEVEL) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.round(80 * Math.pow(level, 1.55));
}

// Total XP required to reach `level` from level 1.
export function totalXpForLevel(level: number): number {
  let total = 0;
  for (let currentLevel = 1; currentLevel < level; currentLevel += 1) {
    total += xpToNextLevel(currentLevel);
  }
  return total;
}

export interface CharacterProgression {
  level: number;
  // XP earned inside the current level (resets on level-up).
  experience: number;
  unspentPoints: number;
  // Points the player allocated on top of BASE_ATTRIBUTES.
  allocated: AttributeAllocation;
}

export function createProgression(): CharacterProgression {
  return {
    level: 1,
    experience: 0,
    unspentPoints: 0,
    allocated: { strength: 0, dexterity: 0, vitality: 0, spirit: 0 },
  };
}

export interface GainXpResult {
  levelsGained: number;
  pointsGranted: number;
}

// Mutates progression in place; returns what the UI should celebrate.
export function gainExperience(
  progression: CharacterProgression,
  experienceAmount: number,
): GainXpResult {
  let levelsGained = 0;
  progression.experience += Math.max(0, Math.round(experienceAmount));
  while (
    progression.level < MAX_LEVEL &&
    progression.experience >= xpToNextLevel(progression.level)
  ) {
    progression.experience -= xpToNextLevel(progression.level);
    progression.level += 1;
    progression.unspentPoints += POINTS_PER_LEVEL;
    levelsGained += 1;
  }
  if (progression.level >= MAX_LEVEL) {
    progression.experience = 0;
  }
  return { levelsGained, pointsGranted: levelsGained * POINTS_PER_LEVEL };
}

// Spend one unspent point. Returns false when none are available.
export function allocateAttribute(
  progression: CharacterProgression,
  attributeId: AttributeId,
): boolean {
  if (progression.unspentPoints <= 0) {
    return false;
  }
  progression.unspentPoints -= 1;
  progression.allocated[attributeId] += 1;
  return true;
}

// Free respec at the village shrine (Diablo-style): refund every point.
export function refundAllAttributes(progression: CharacterProgression): number {
  const refunded =
    progression.allocated.strength +
    progression.allocated.dexterity +
    progression.allocated.vitality +
    progression.allocated.spirit;
  progression.allocated = { strength: 0, dexterity: 0, vitality: 0, spirit: 0 };
  progression.unspentPoints += refunded;
  return refunded;
}

export function totalAttributes(progression: CharacterProgression): AttributeAllocation {
  return {
    strength: BASE_ATTRIBUTES.strength + progression.allocated.strength,
    dexterity: BASE_ATTRIBUTES.dexterity + progression.allocated.dexterity,
    vitality: BASE_ATTRIBUTES.vitality + progression.allocated.vitality,
    spirit: BASE_ATTRIBUTES.spirit + progression.allocated.spirit,
  };
}

// Everything combat/movement needs, derived from attributes + gear totals.
// Gear totals come from equipped items + rolled affixes (data/loot.ts).
export interface GearTotals {
  weaponDamage: number;
  defense: number;
  blockChance: number;
  bonusStrength: number;
  bonusDexterity: number;
  bonusVitality: number;
  bonusSpirit: number;
  bonusMaxHealth: number;
  bonusCritChance: number;
  bonusMoveSpeedPercent: number;
  bonusSkillDamagePercent: number;
  bonusCooldownReductionPercent: number;
  lifeOnHit: number;
  emberDamage: number;
}

export const EMPTY_GEAR_TOTALS: GearTotals = {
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

export interface DerivedStats {
  maxHealth: number;
  healthRegenPerSecond: number;
  // Damage of one basic hit before skill multiplier / crit.
  baseDamage: number;
  skillDamageMultiplier: number;
  critChance: number;
  critDamageMultiplier: number;
  moveSpeedMultiplier: number;
  attackSpeedMultiplier: number;
  cooldownMultiplier: number;
  defense: number;
  blockChance: number;
  lifeOnHit: number;
  emberDamage: number;
}

export function deriveStats(
  progression: CharacterProgression,
  gear: GearTotals = EMPTY_GEAR_TOTALS,
): DerivedStats {
  const attributes = totalAttributes(progression);
  const strength = attributes.strength + gear.bonusStrength;
  const dexterity = attributes.dexterity + gear.bonusDexterity;
  const vitality = attributes.vitality + gear.bonusVitality;
  const spirit = attributes.spirit + gear.bonusSpirit;
  // Points above the base 10 are what scale; base stats are baked into
  // the level-1 numbers so a fresh hero feels right immediately.
  const strengthOverBase = Math.max(0, strength - BASE_ATTRIBUTES.strength);
  const dexterityOverBase = Math.max(0, dexterity - BASE_ATTRIBUTES.dexterity);
  const vitalityOverBase = Math.max(0, vitality - BASE_ATTRIBUTES.vitality);
  const spiritOverBase = Math.max(0, spirit - BASE_ATTRIBUTES.spirit);

  const cooldownReductionPercent = Math.min(
    30,
    spiritOverBase * 0.8 + gear.bonusCooldownReductionPercent,
  );

  return {
    maxHealth: Math.round(120 + vitalityOverBase * 8 + (progression.level - 1) * 6 + gear.bonusMaxHealth),
    healthRegenPerSecond: 0.4 + vitalityOverBase * 0.15,
    // Flat base damage is baked in (level-1 numbers): without it a
    // chipped katana hit for 7 vs 90 HP wolves / 650 HP Kiba, which
    // made the Act 1 slice a slog instead of a fight.
    baseDamage:
      (20 + gear.weaponDamage + strengthOverBase * 0.4) * (1 + strengthOverBase * 0.02),
    skillDamageMultiplier:
      (1 + spiritOverBase * 0.025) * (1 + gear.bonusSkillDamagePercent / 100),
    critChance: Math.min(0.75, 0.05 + dexterityOverBase * 0.005 + gear.bonusCritChance),
    critDamageMultiplier: 1.6,
    moveSpeedMultiplier: 1 + dexterityOverBase * 0.006 + gear.bonusMoveSpeedPercent / 100,
    attackSpeedMultiplier: 1 + dexterityOverBase * 0.004,
    cooldownMultiplier: 1 - cooldownReductionPercent / 100,
    defense: gear.defense,
    blockChance: Math.min(0.6, gear.blockChance),
    lifeOnHit: gear.lifeOnHit,
    emberDamage: gear.emberDamage,
  };
}

// Enemy XP values by tier, scaled by zone level in data/zones.ts.
// A normal Act 1 clear (main route, most packs) lands near level 12.
export const ENEMY_XP = {
  trash: 14,
  normal: 24,
  elite: 70,
  miniBoss: 420,
  secretBoss: 650,
  finalBoss: 1100,
} as const;
