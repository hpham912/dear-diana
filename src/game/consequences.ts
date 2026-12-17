import {
  EVENT_TEMPLATES,
  EVENT_VARIANTS,
  templateById,
  type Consequence,
  type EventTemplateId,
  type EventVariant,
  type FactionId,
  type NpcState,
  CROSS_ACT_PAYOFFS,
  type CrossActPayoff,
} from '../data/events';
import type { QuestProgress } from '../data/quests';

// Consequence state store: everything random events change, persisted
// across zones and acts. Pure logic (no Three.js) so it can be saved,
// loaded, and unit-tested. The engine applies reward consequences
// (gold/xp/loot/heal/damage/ambush) and this store keeps the rest:
// reputation, NPC states, prices, allies, secret-boss unlocks, flags.


export interface ConsequenceState {
  flags: Record<string, boolean | number | string>;
  reputation: Record<FactionId, number>;
  npcStates: Record<string, NpcState>;
  // Percent price adjustment per faction (negative = cheaper).
  priceModifierPercent: Record<FactionId, number>;
  allies: Array<{ allyId: string; name: string }>;
  unlockedSecretBossIds: string[];
  // Event bookkeeping for cooldowns / one-shot variants.
  completedVariantIds: string[];
  lastFiredZoneByTemplate: Partial<Record<EventTemplateId, number>>;
  // Side quest progress (data/quests.ts), persisted with everything else.
  questStates: Record<string, QuestProgress>;
}

export function createConsequenceState(): ConsequenceState {
  return {
    flags: {},
    reputation: {
      'emberfall-village': 0,
      'shrine-keepers': 0,
      deserters: 0,
      merchants: 0,
      spirits: 0,
    },
    npcStates: {},
    priceModifierPercent: {
      'emberfall-village': 0,
      'shrine-keepers': 0,
      deserters: 0,
      merchants: 0,
      spirits: 0,
    },
    allies: [],
    unlockedSecretBossIds: [],
    completedVariantIds: [],
    lastFiredZoneByTemplate: {},
    questStates: {},
  };
}

// Rewards the engine must grant; everything else lands in the store.
export interface AppliedConsequences {
  goldDelta: number;
  experience: number;
  potions: number;
  lootRolls: Array<{ source: 'trash' | 'elite' | 'destructible'; itemLevelBonus: number }>;
  ambushes: Array<{ enemyId: string; count: number }>;
  healPercent: number;
  damagePercent: number;
  // Human-readable lines for the outcome UI.
  summaryLines: string[];
}

export function applyConsequences(
  state: ConsequenceState,
  consequences: Consequence[],
): AppliedConsequences {
  const applied: AppliedConsequences = {
    goldDelta: 0,
    experience: 0,
    potions: 0,
    lootRolls: [],
    ambushes: [],
    healPercent: 0,
    damagePercent: 0,
    summaryLines: [],
  };
  consequences.forEach((consequence) => {
    switch (consequence.type) {
      case 'reputation':
        state.reputation[consequence.faction] += consequence.delta;
        applied.summaryLines.push(
          `${consequence.faction} reputation ${consequence.delta >= 0 ? '+' : ''}${consequence.delta}`,
        );
        break;
      case 'npc-state':
        state.npcStates[consequence.npcId] = consequence.state;
        break;
      case 'price-modifier':
        state.priceModifierPercent[consequence.faction] += consequence.percentDelta;
        applied.summaryLines.push(
          `${consequence.faction} prices ${consequence.percentDelta >= 0 ? '+' : ''}${consequence.percentDelta}%`,
        );
        break;
      case 'ally':
        if (!state.allies.some((ally) => ally.allyId === consequence.allyId)) {
          state.allies.push({ allyId: consequence.allyId, name: consequence.name });
          applied.summaryLines.push(`New ally: ${consequence.name}`);
        }
        break;
      case 'secret-boss-unlock':
        if (!state.unlockedSecretBossIds.includes(consequence.bossId)) {
          state.unlockedSecretBossIds.push(consequence.bossId);
          applied.summaryLines.push('A secret boss stirs somewhere…');
        }
        break;
      case 'flag':
        state.flags[consequence.flag] = consequence.value;
        break;
      case 'gold':
        applied.goldDelta += consequence.amount;
        break;
      case 'experience':
        applied.experience += consequence.amount;
        break;
      case 'potions':
        applied.potions += consequence.amount;
        break;
      case 'loot':
        applied.lootRolls.push({
          source: consequence.source,
          itemLevelBonus: consequence.itemLevelBonus,
        });
        break;
      case 'spawn-ambush':
        applied.ambushes.push({ enemyId: consequence.enemyId, count: consequence.count });
        break;
      case 'heal-percent':
        applied.healPercent += consequence.percent;
        break;
      case 'damage-percent':
        applied.damagePercent += consequence.percent;
        break;
    }
  });
  return applied;
}

export function priceFor(state: ConsequenceState, faction: FactionId, basePrice: number): number {
  const modifier = state.priceModifierPercent[faction];
  return Math.max(1, Math.round(basePrice * (1 + modifier / 100)));
}

export function reputationTier(reputation: number): string {
  if (reputation >= 40) return 'Revered';
  if (reputation >= 15) return 'Trusted';
  if (reputation > -15) return 'Neutral';
  if (reputation > -40) return 'Distrusted';
  return 'Hated';
}

// --- Event selection: same framework every act, variant by content. ---

export interface EventSpawnContext {
  act: string;
  zoneId: string;
  // Monotonic zone counter for cooldowns (zones entered this run).
  zoneCounter: number;
  playerLevel: number;
}

function variantEligible(
  variant: EventVariant,
  context: EventSpawnContext,
  state: ConsequenceState,
): boolean {
  if (variant.act !== 'any' && variant.act !== context.act) {
    return false;
  }
  if (variant.zoneIds.length > 0 && !variant.zoneIds.includes(context.zoneId)) {
    return false;
  }
  if (!variant.repeatable && state.completedVariantIds.includes(variant.id)) {
    return false;
  }
  const template = templateById(variant.templateId);
  if (context.playerLevel < template.trigger.minLevel) {
    return false;
  }
  const lastFiredZone = state.lastFiredZoneByTemplate[variant.templateId];
  if (
    lastFiredZone !== undefined &&
    context.zoneCounter - lastFiredZone < template.trigger.cooldownZones
  ) {
    return false;
  }
  return true;
}

// Roll whether any event fires here, then weighted-pick a variant.
// Returns null when nothing fires. Marks cooldown on spawn.
export function rollEventSpawn(
  context: EventSpawnContext,
  state: ConsequenceState,
  random: () => number = Math.random,
): EventVariant | null {
  const eligible = EVENT_VARIANTS.filter((variant) => variantEligible(variant, context, state));
  if (eligible.length === 0) {
    return null;
  }
  // Template chance gate: use the best chance among eligible templates.
  const bestChance = Math.max(
    ...eligible.map((variant) => templateById(variant.templateId).trigger.chance),
  );
  if (random() > bestChance) {
    return null;
  }
  const totalWeight = eligible.reduce((sum, variant) => sum + variant.weight, 0);
  let roll = random() * totalWeight;
  for (const variant of eligible) {
    roll -= variant.weight;
    if (roll <= 0) {
      state.lastFiredZoneByTemplate[variant.templateId] = context.zoneCounter;
      return variant;
    }
  }
  return eligible[eligible.length - 1];
}

// Force a specific template's variant (quest/scripted spawns, testing).
export function pickVariant(
  templateId: EventTemplateId,
  context: EventSpawnContext,
  state: ConsequenceState,
  random: () => number = Math.random,
): EventVariant | null {
  const eligible = EVENT_VARIANTS.filter(
    (variant) => variant.templateId === templateId && variantEligible(variant, context, state),
  );
  if (eligible.length === 0) {
    return null;
  }
  const totalWeight = eligible.reduce((sum, variant) => sum + variant.weight, 0);
  let roll = random() * totalWeight;
  for (const variant of eligible) {
    roll -= variant.weight;
    if (roll <= 0) {
      state.lastFiredZoneByTemplate[templateId] = context.zoneCounter;
      return variant;
    }
  }
  return eligible[eligible.length - 1];
}

export function markVariantCompleted(state: ConsequenceState, variant: EventVariant): void {
  if (!state.completedVariantIds.includes(variant.id)) {
    state.completedVariantIds.push(variant.id);
  }
}

// Choices currently offerable (flag gates applied).
export function availableChoices(
  variant: EventVariant,
  state: ConsequenceState,
): EventVariant['choices'] {
  return variant.choices.filter(
    (choice) =>
      !choice.requiresFlag || state.flags[choice.requiresFlag.flag] === choice.requiresFlag.value,
  );
}

// Save/load: the whole store is plain JSON.
export function serializeConsequenceState(state: ConsequenceState): string {
  return JSON.stringify(state);
}

export function deserializeConsequenceState(serialized: string): ConsequenceState {
  const parsed = JSON.parse(serialized) as Partial<ConsequenceState>;
  const fresh = createConsequenceState();
  return {
    ...fresh,
    ...parsed,
    reputation: { ...fresh.reputation, ...(parsed.reputation ?? {}) },
    priceModifierPercent: {
      ...fresh.priceModifierPercent,
      ...(parsed.priceModifierPercent ?? {}),
    },
  };
}

// Cross-act payoffs armed by earlier choices and due in this act.
// The consequence store is global save data — it is never reset between
// acts, so flags/allies/NPC states/prices carry the whole journey.
export function pendingCrossActPayoffs(
  state: ConsequenceState,
  act: string,
): CrossActPayoff[] {
  return CROSS_ACT_PAYOFFS.filter((payoff) => {
    if (payoff.firesInAct !== act) {
      return false;
    }
    if (state.flags[`payoff-fired:${payoff.id}`]) {
      return false;
    }
    if (
      payoff.requiresFlag &&
      state.flags[payoff.requiresFlag.flag] !== payoff.requiresFlag.value
    ) {
      return false;
    }
    if (
      payoff.requiresAllyId &&
      !state.allies.some((ally) => ally.allyId === payoff.requiresAllyId)
    ) {
      return false;
    }
    if (
      payoff.requiresNpcState &&
      state.npcStates[payoff.requiresNpcState.npcId] !== payoff.requiresNpcState.state
    ) {
      return false;
    }
    return true;
  });
}

export function markCrossActPayoffFired(state: ConsequenceState, payoffId: string): void {
  state.flags[`payoff-fired:${payoffId}`] = true;
}

export { EVENT_TEMPLATES };
