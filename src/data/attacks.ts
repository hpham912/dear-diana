// Hero basic-attack tuning: TAP = light combo chain, HOLD = charged
// heavy. Data-driven so balance lives here, not in input/rig code.
//
// Light: fast 3-hit chain, chip damage through guard/armor, small
// poise build-up. Heavy: hold to charge (glow + shake feedback),
// release to unleash — longer hold = stronger. Heavy breaks enemy
// guard/armor phase, dumps huge poise damage (stagger / punish window
// opener), big knockback, slower recovery so whiffing hurts.

export const LIGHT_ATTACK = {
  // Press shorter than this = tap (light). Longer = charging heavy.
  tapThresholdSeconds: 0.18,
  durationSeconds: 0.42,
  // Combo step damage multipliers (diagonal, backhand, overhead).
  comboDamageMultipliers: [1, 1.05, 1.3],
  radiusMeters: 1.9,
  arcDegrees: 130,
  poiseDamage: 26,
  knockbackForce: 2.2,
} as const;

export const HEAVY_ATTACK = {
  // Hold this long past the tap threshold for a full charge.
  fullChargeSeconds: 0.85,
  durationSeconds: 0.85,
  // Damage multiplier scales min -> max with charge.
  minDamageMultiplier: 1.7,
  maxDamageMultiplier: 3.2,
  radiusMeters: 2.3,
  arcDegrees: 150,
  // Poise damage scales with charge too; full charge staggers most
  // enemies outright and cracks boss poise in two hits.
  minPoiseDamage: 90,
  maxPoiseDamage: 220,
  knockbackForce: 7.5,
  // Extra lockout after the swing: heavy whiffs are punishable.
  recoveryLockoutSeconds: 0.35,
} as const;

// Charge fraction 0..1 from hold duration (past the tap threshold).
export function chargeFractionForHold(holdSeconds: number): number {
  const chargingSeconds = holdSeconds - LIGHT_ATTACK.tapThresholdSeconds;
  if (chargingSeconds <= 0) {
    return 0;
  }
  return Math.min(1, chargingSeconds / HEAVY_ATTACK.fullChargeSeconds);
}

export function heavyDamageMultiplier(chargeFraction: number): number {
  return (
    HEAVY_ATTACK.minDamageMultiplier +
    (HEAVY_ATTACK.maxDamageMultiplier - HEAVY_ATTACK.minDamageMultiplier) * chargeFraction
  );
}

export function heavyPoiseDamage(chargeFraction: number): number {
  return (
    HEAVY_ATTACK.minPoiseDamage +
    (HEAVY_ATTACK.maxPoiseDamage - HEAVY_ATTACK.minPoiseDamage) * chargeFraction
  );
}
