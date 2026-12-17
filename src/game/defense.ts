// Sekiro-style defense: dodge (i-frames), block (chip + posture),
// deflect (tight tap window, no damage, enemy poise chunk, chain
// escalation), perilous attacks (unblockable — dodge or guard-break).
// Pure logic, no Three.js — engine owns state/input/effects, combat
// owns applying enemy poise + spark effects, tests cover the rules.

import type { WeaponKind } from '../data/enemies';

export const DEFENSE = {
  // Tap block within this long before impact = deflect.
  deflectWindowSeconds: 0.18,
  // Block: fraction of damage that still gets through.
  blockChipFraction: 0.22,
  // Hero posture: blocking fills it; full = staggered/vulnerable.
  heroPostureMax: 100,
  blockPosturePerDamage: 0.85,
  deflectPostureRelief: 14,
  postureRegenPerSecond: 16,
  postureRegenDelaySeconds: 1.1,
  heroStaggerSeconds: 1.5,
  // Deflect reward: enemy poise damage, scaled by attack size + chain.
  deflectBasePoiseDamage: 55,
  deflectPoisePerDamage: 1.6,
  deflectChainPoiseBonus: 22,
  deflectChainWindowSeconds: 2.2,
  // Dodge: quick step with i-frames, stamina-gated.
  dodgeDurationSeconds: 0.34,
  dodgeIFrameSeconds: 0.26,
  dodgeDistanceMeters: 3.1,
  dodgeStaminaCost: 26,
  staminaMax: 100,
  staminaRegenPerSecond: 42,
  staminaRegenDelaySeconds: 0.55,
  // Perilous vs block/deflect attempt: guard break + heavy damage.
  perilousGuardBreakMultiplier: 1.35,
} as const;

export type DefenseOutcomeKind =
  | 'dodged'
  | 'deflected'
  | 'blocked'
  | 'perilous-guard-break'
  | 'hit'
  | 'ignored';

export interface IncomingHit {
  amount: number;
  perilous: boolean;
  deflectable: boolean;
  // Physical source for impact audio: metal clank is reserved for
  // 'metal-blade' meeting the hero's katana/shield (block/deflect).
  weaponKind: WeaponKind;
  sourceName: string;
  attackerAgentId: number | null;
  attackerIsBoss: boolean;
}

export interface DefenseState {
  // Engine-clock time block was pressed, null if not holding.
  blockPressedAt: number | null;
  blocking: boolean;
  // Engine-clock time dodge i-frames end.
  dodgeIFramesUntil: number;
  heroPosture: number;
  heroStaggeredUntil: number;
  deflectChain: number;
  lastDeflectAt: number;
}

export interface DefenseResolution {
  kind: DefenseOutcomeKind;
  // Damage the hero actually takes (before armor reduction).
  heroDamage: number;
  // Posture added to the hero (negative = relief on deflect).
  heroPostureDelta: number;
  // Poise damage dealt back to the attacker (deflect reward).
  enemyPoiseDamage: number;
  // Deflect chain count after this hit (0 unless deflected).
  chain: number;
  // Hero guard broke (posture full, or blocked a perilous attack).
  guardBroken: boolean;
  knockbackScale: number;
}

export function createDefenseState(): DefenseState {
  return {
    blockPressedAt: null,
    blocking: false,
    dodgeIFramesUntil: 0,
    heroPosture: 0,
    heroStaggeredUntil: 0,
    deflectChain: 0,
    lastDeflectAt: -999,
  };
}

export function resolveIncomingHit(
  state: DefenseState,
  hit: IncomingHit,
  nowSeconds: number,
): DefenseResolution {
  const base: DefenseResolution = {
    kind: 'hit',
    heroDamage: hit.amount,
    heroPostureDelta: 0,
    enemyPoiseDamage: 0,
    chain: 0,
    guardBroken: false,
    knockbackScale: 1,
  };

  // Dodge i-frames beat everything, including perilous.
  if (nowSeconds < state.dodgeIFramesUntil) {
    return { ...base, kind: 'dodged', heroDamage: 0, knockbackScale: 0 };
  }

  const staggered = nowSeconds < state.heroStaggeredUntil;
  const blockAge =
    state.blocking && state.blockPressedAt !== null
      ? nowSeconds - state.blockPressedAt
      : null;

  if (hit.perilous) {
    if (blockAge !== null && !staggered) {
      // Tried to block/deflect the unblockable: guard break lesson.
      return {
        ...base,
        kind: 'perilous-guard-break',
        heroDamage: hit.amount * DEFENSE.perilousGuardBreakMultiplier,
        heroPostureDelta: DEFENSE.heroPostureMax,
        guardBroken: true,
        knockbackScale: 1.6,
      };
    }
    return base;
  }

  if (blockAge !== null && !staggered) {
    const inDeflectWindow =
      hit.deflectable && blockAge <= DEFENSE.deflectWindowSeconds;
    if (inDeflectWindow) {
      const chain =
        nowSeconds - state.lastDeflectAt <= DEFENSE.deflectChainWindowSeconds
          ? state.deflectChain + 1
          : 1;
      return {
        ...base,
        kind: 'deflected',
        heroDamage: 0,
        heroPostureDelta: -DEFENSE.deflectPostureRelief,
        enemyPoiseDamage:
          DEFENSE.deflectBasePoiseDamage +
          hit.amount * DEFENSE.deflectPoisePerDamage +
          (chain - 1) * DEFENSE.deflectChainPoiseBonus,
        chain,
        knockbackScale: 0.12,
      };
    }
    // Held block (or missed deflect window): chip + posture.
    const postureDelta = hit.amount * DEFENSE.blockPosturePerDamage;
    const guardBroken = state.heroPosture + postureDelta >= DEFENSE.heroPostureMax;
    return {
      ...base,
      kind: 'blocked',
      heroDamage: hit.amount * DEFENSE.blockChipFraction,
      heroPostureDelta: postureDelta,
      guardBroken,
      knockbackScale: 0.45,
    };
  }

  return base;
}

// Apply a resolution's posture/chain bookkeeping to the state.
export function applyDefenseResolution(
  state: DefenseState,
  resolution: DefenseResolution,
  nowSeconds: number,
): void {
  state.heroPosture = Math.max(
    0,
    Math.min(DEFENSE.heroPostureMax, state.heroPosture + resolution.heroPostureDelta),
  );
  if (resolution.kind === 'deflected') {
    state.deflectChain = resolution.chain;
    state.lastDeflectAt = nowSeconds;
  } else if (resolution.kind !== 'dodged') {
    state.deflectChain = 0;
  }
  if (resolution.guardBroken) {
    state.heroPosture = 0;
    state.heroStaggeredUntil = nowSeconds + DEFENSE.heroStaggerSeconds;
    state.blocking = false;
    state.blockPressedAt = null;
  }
}
