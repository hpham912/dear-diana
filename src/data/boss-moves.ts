import type { CombatMoveDefinition } from './enemies';

// Boss movesets: every captain fights differently, all data-driven.
// The boss brain (game/ai.ts) picks from these by phase, range band,
// cooldown, and weight; the combat system (game/combat.ts) executes the
// move kind. Big moves carry a punishWindowSeconds — after dodging one,
// the boss is staggered and takes bonus damage. That window is the
// satisfying part, so it is tuned per move, not global.

export interface BossPhaseDefinition {
  // Phase starts when health fraction drops to/below this (1 = opener).
  healthFraction: number;
  name: string;
  moveSpeedMultiplier: number;
  damageMultiplier: number;
  // Extra cooldown scaling in this phase (<1 = attacks more often).
  cooldownMultiplier: number;
}

export interface BossMoveset {
  bossId: string;
  // Rooted bosses (Elderroot) barely move; the arena comes to the hero.
  moveSpeed: number;
  radiusMeters: number;
  poise: number;
  knockbackResistance: number;
  preferredRangeMeters: number;
  phases: BossPhaseDefinition[];
  moves: CombatMoveDefinition[];
  // Elderroot only: extra arena-buff moves, each tied to a captain who
  // is still alive (data/bosses.ts lieutenantBuffsRemaining). Killing
  // the captain removes the move from the fight.
  lieutenantBuffMoves?: Array<{ buffName: string; move: CombatMoveDefinition }>;
}

const STANDARD_PHASES: BossPhaseDefinition[] = [
  { healthFraction: 1, name: 'Opening', moveSpeedMultiplier: 1, damageMultiplier: 1, cooldownMultiplier: 1 },
  { healthFraction: 0.5, name: 'Enraged', moveSpeedMultiplier: 1.25, damageMultiplier: 1.15, cooldownMultiplier: 0.8 },
];

export const BOSS_MOVESETS: BossMoveset[] = [
  {
    bossId: 'kiba-alpha',
    moveSpeed: 4.4,
    radiusMeters: 0.7,
    poise: 260,
    knockbackResistance: 0.55,
    preferredRangeMeters: 3.2,
    phases: [
      { healthFraction: 1, name: 'Alpha', moveSpeedMultiplier: 1, damageMultiplier: 1, cooldownMultiplier: 1 },
      { healthFraction: 0.5, name: 'Cornered Frenzy', moveSpeedMultiplier: 1.35, damageMultiplier: 1.2, cooldownMultiplier: 0.7 },
    ],
    moves: [
      {
        id: 'kiba-pounce', name: 'Pounce', kind: 'charge', perilous: true,
        telegraphSeconds: 0.55, activeSeconds: 0.38, recoverySeconds: 0.6,
        cooldownSeconds: 4, damageMultiplier: 1.4, rangeMeters: 6, minRangeMeters: 2,
        radiusMeters: 0.9, weight: 3,
        description: 'Crouches low, then pounces the locked line.',
      },
      {
        id: 'kiba-dash-bites', name: 'Circling Dash Bites', kind: 'charge',
        telegraphSeconds: 0.4, activeSeconds: 0.9, recoverySeconds: 0.8,
        cooldownSeconds: 6, damageMultiplier: 0.9, rangeMeters: 4.5,
        radiusMeters: 0.85, weight: 2, phase: 1, punishWindowSeconds: 1.2,
        description: 'Three quick dash-bites re-aiming at the hero; ends winded.',
      },
      {
        id: 'kiba-pack-howl', name: 'Pack Howl', kind: 'summon',
        telegraphSeconds: 0.9, activeSeconds: 0.4, recoverySeconds: 0.7,
        cooldownSeconds: 14, damageMultiplier: 0, rangeMeters: 30,
        summonEnemyId: 'gaunt-wolf', summonCount: 2, weight: 2,
        description: 'Howls two gaunt wolves into the fight. Interrupt the howl.',
      },
      {
        id: 'kiba-maul', name: 'Maul', kind: 'melee-arc',
        telegraphSeconds: 0.35, activeSeconds: 0.25, recoverySeconds: 0.5,
        cooldownSeconds: 2, damageMultiplier: 1.1, rangeMeters: 2.1,
        arcDegrees: 100, weight: 3,
        description: 'Heavy bite arc at close range.',
      },
      {
        id: 'kiba-frenzy-howl', name: 'Frenzy Howl', kind: 'howl',
        telegraphSeconds: 0.7, activeSeconds: 0.4, recoverySeconds: 0.5,
        cooldownSeconds: 16, damageMultiplier: 0, rangeMeters: 30,
        weight: 1, phase: 2,
        description: 'Enrage howl: Kiba and his pack speed up.',
      },
    ],
  },
  {
    bossId: 'goro-bellkeeper',
    moveSpeed: 2.3,
    radiusMeters: 0.8,
    poise: 420,
    knockbackResistance: 0.8,
    preferredRangeMeters: 2.6,
    phases: STANDARD_PHASES,
    moves: [
      {
        id: 'goro-club-slam', name: 'Bell Club Slam', kind: 'aoe-slam', perilous: true,
        telegraphSeconds: 0.9, activeSeconds: 0.3, recoverySeconds: 1,
        cooldownSeconds: 4.5, damageMultiplier: 1.8, rangeMeters: 3.4,
        radiusMeters: 2.4, weight: 3, punishWindowSeconds: 1.6,
        description: 'Overhead club slam with a shockwave ring. Big punish window.',
      },
      {
        id: 'goro-belly-charge', name: 'Belly Charge', kind: 'charge', perilous: true,
        telegraphSeconds: 0.7, activeSeconds: 0.7, recoverySeconds: 1.1,
        cooldownSeconds: 7, damageMultiplier: 1.5, rangeMeters: 8, minRangeMeters: 3,
        radiusMeters: 1.1, weight: 2, punishWindowSeconds: 1.4,
        description: 'Bell swinging, Goro charges the line and crashes past.',
      },
      {
        id: 'goro-rock-throw', name: 'Terrace Rock', kind: 'projectile',
        telegraphSeconds: 0.65, activeSeconds: 0.25, recoverySeconds: 0.7,
        cooldownSeconds: 5, damageMultiplier: 1.2, rangeMeters: 11, minRangeMeters: 4,
        projectileCount: 1, projectileSpeed: 11, weight: 2,
        description: 'Rips up a terrace stone and hurls it.',
      },
      {
        id: 'goro-spin', name: 'Bell Spin', kind: 'spin',
        telegraphSeconds: 0.6, activeSeconds: 1.4, recoverySeconds: 1,
        cooldownSeconds: 9, damageMultiplier: 1.1, rangeMeters: 3.2,
        radiusMeters: 2.7, weight: 2, phase: 2, punishWindowSeconds: 1.5,
        description: 'Spins with club out — get clear, then punish the dizziness.',
      },
      {
        id: 'goro-club-sweep', name: 'Club Sweep', kind: 'melee-arc',
        telegraphSeconds: 0.55, activeSeconds: 0.3, recoverySeconds: 0.7,
        cooldownSeconds: 2.4, damageMultiplier: 1.1, rangeMeters: 2.8,
        arcDegrees: 150, weight: 3,
        description: 'Wide club arc; behind him is safe.',
      },
    ],
  },
  {
    bossId: 'captain-daigo',
    moveSpeed: 3.9,
    radiusMeters: 0.5,
    poise: 300,
    knockbackResistance: 0.5,
    preferredRangeMeters: 2.2,
    phases: STANDARD_PHASES,
    moves: [
      {
        id: 'daigo-dual-combo', name: 'Dual Slash Combo', kind: 'melee-arc', weaponKind: 'metal-blade',
        telegraphSeconds: 0.35, activeSeconds: 0.9, recoverySeconds: 0.8,
        cooldownSeconds: 3.5, damageMultiplier: 0.8, rangeMeters: 2.3,
        arcDegrees: 120, projectileCount: 3, weight: 3,
        description: 'Three alternating blade arcs — keep moving through them.',
      },
      {
        id: 'daigo-smoke-reposition', name: 'Smoke Bomb', kind: 'teleport',
        telegraphSeconds: 0.4, activeSeconds: 0.3, recoverySeconds: 0.35,
        cooldownSeconds: 8, damageMultiplier: 0, rangeMeters: 30,
        weight: 2,
        description: 'Smoke burst; Daigo reappears behind the hero.',
      },
      {
        id: 'daigo-crossbow-volley', name: 'Crossbow Volley', kind: 'volley', weaponKind: 'projectile',
        telegraphSeconds: 0.8, activeSeconds: 0.6, recoverySeconds: 0.8,
        cooldownSeconds: 10, damageMultiplier: 1.1, rangeMeters: 30,
        radiusMeters: 1.3, projectileCount: 5, weight: 2, phase: 1,
        punishWindowSeconds: 1,
        description: 'Signals the tower: bolts rain on marked circles.',
      },
      {
        id: 'daigo-dirty-kick', name: 'Dirty Kick', kind: 'melee-arc',
        telegraphSeconds: 0.3, activeSeconds: 0.2, recoverySeconds: 0.45,
        cooldownSeconds: 4, damageMultiplier: 0.7, rangeMeters: 1.8,
        arcDegrees: 70, weight: 2,
        description: 'Boot to the chest: low damage, big knockback.',
      },
      {
        id: 'daigo-iaido-dash', name: 'Deserter Iaido', kind: 'charge', perilous: true, weaponKind: 'metal-blade',
        telegraphSeconds: 0.6, activeSeconds: 0.35, recoverySeconds: 0.9,
        cooldownSeconds: 7, damageMultiplier: 1.6, rangeMeters: 7, minRangeMeters: 2.5,
        radiusMeters: 0.8, weight: 2, phase: 2, punishWindowSeconds: 1.3,
        description: 'Hand on hilt, then a passing cut through the hero.',
      },
    ],
  },
  {
    bossId: 'hina-lantern-witch',
    moveSpeed: 2.8,
    radiusMeters: 0.5,
    poise: 280,
    knockbackResistance: 0.45,
    preferredRangeMeters: 6,
    phases: STANDARD_PHASES,
    moves: [
      {
        id: 'hina-spirit-bolts', name: 'Spirit Bolt Pattern', kind: 'projectile',
        telegraphSeconds: 0.6, activeSeconds: 0.7, recoverySeconds: 0.8,
        cooldownSeconds: 4.5, damageMultiplier: 0.9, rangeMeters: 12, minRangeMeters: 3,
        projectileCount: 5, projectileSpeed: 9, weight: 3,
        description: 'Fan of spirit bolts from her lantern staff.',
      },
      {
        id: 'hina-lantern-drain', name: 'Lantern Drain', kind: 'beam',
        telegraphSeconds: 0.7, activeSeconds: 2.2, recoverySeconds: 1,
        cooldownSeconds: 12, damageMultiplier: 0.55, rangeMeters: 9,
        weight: 2, punishWindowSeconds: 1.4,
        description: 'Channels a drain beam: hurts the hero, heals Hina. Break range or stagger her.',
      },
      {
        id: 'hina-lantern-teleport', name: 'Lantern Step', kind: 'teleport',
        telegraphSeconds: 0.45, activeSeconds: 0.3, recoverySeconds: 0.4,
        cooldownSeconds: 6, damageMultiplier: 0, rangeMeters: 30,
        weight: 2,
        description: 'Vanishes into one shrine lantern, steps out of another.',
      },
      {
        id: 'hina-summon-spirits', name: 'Call the Fallen', kind: 'summon',
        telegraphSeconds: 1, activeSeconds: 0.4, recoverySeconds: 0.8,
        cooldownSeconds: 15, damageMultiplier: 0, rangeMeters: 30,
        summonEnemyId: 'drowned-farmer', summonCount: 2, weight: 2,
        description: 'Raises two drowned spirits to screen her.',
      },
      {
        id: 'hina-lantern-burst', name: 'Lantern Burst', kind: 'aoe-slam', perilous: true,
        telegraphSeconds: 0.75, activeSeconds: 0.3, recoverySeconds: 0.9,
        cooldownSeconds: 6, damageMultiplier: 1.4, rangeMeters: 4,
        radiusMeters: 2.2, weight: 2, phase: 2, punishWindowSeconds: 1.2,
        description: 'When cornered, her lantern explodes outward.',
      },
    ],
  },
  {
    bossId: 'gantetsu-oni-chief',
    moveSpeed: 2.5,
    radiusMeters: 0.9,
    poise: 520,
    knockbackResistance: 0.85,
    preferredRangeMeters: 3,
    phases: [
      { healthFraction: 1, name: 'Chief of the Gate', moveSpeedMultiplier: 1, damageMultiplier: 1, cooldownMultiplier: 1 },
      { healthFraction: 0.55, name: 'Bramble Armor', moveSpeedMultiplier: 0.9, damageMultiplier: 1.1, cooldownMultiplier: 0.9 },
      { healthFraction: 0.3, name: 'Ember Rage', moveSpeedMultiplier: 1.2, damageMultiplier: 1.3, cooldownMultiplier: 0.75 },
    ],
    moves: [
      {
        id: 'gantetsu-club-arc', name: 'Gate Club Arc', kind: 'melee-arc',
        telegraphSeconds: 0.6, activeSeconds: 0.35, recoverySeconds: 0.8,
        cooldownSeconds: 3, damageMultiplier: 1.3, rangeMeters: 3.2,
        arcDegrees: 160, weight: 3,
        description: 'Enormous club arc covering his whole front.',
      },
      {
        id: 'gantetsu-thorn-cage', name: 'Thorn Cage', kind: 'cage',
        telegraphSeconds: 0.8, activeSeconds: 0.3, recoverySeconds: 0.8,
        cooldownSeconds: 11, damageMultiplier: 0.5, rangeMeters: 10,
        radiusMeters: 1.4, weight: 2, punishWindowSeconds: 0.8,
        description: 'Cage of thorns erupts on the hero — smash out or dash before it closes.',
      },
      {
        id: 'gantetsu-root-spikes', name: 'Root Spike Line', kind: 'root-line', perilous: true,
        telegraphSeconds: 0.7, activeSeconds: 0.8, recoverySeconds: 0.9,
        cooldownSeconds: 8, damageMultiplier: 1.3, rangeMeters: 10, minRangeMeters: 2.5,
        radiusMeters: 0.9, weight: 2,
        description: 'Spikes erupt in a line toward the hero, one after another.',
      },
      {
        id: 'gantetsu-vine-whip', name: 'Vine Whip', kind: 'melee-arc',
        telegraphSeconds: 0.45, activeSeconds: 0.25, recoverySeconds: 0.6,
        cooldownSeconds: 4.5, damageMultiplier: 1, rangeMeters: 4.6, minRangeMeters: 2,
        arcDegrees: 60, weight: 2,
        description: 'Long vine lash that punishes mid-range hovering.',
      },
      {
        id: 'gantetsu-bramble-armor', name: 'Bramble Armor', kind: 'armor',
        telegraphSeconds: 0.8, activeSeconds: 4, recoverySeconds: 0.6,
        cooldownSeconds: 18, damageMultiplier: 0, rangeMeters: 30,
        weight: 2, phase: 2,
        description: 'Thorns plate over him: heavy damage reduction while it lasts.',
      },
      {
        id: 'gantetsu-gate-slam', name: 'Gate Slam', kind: 'aoe-slam', perilous: true,
        telegraphSeconds: 1, activeSeconds: 0.35, recoverySeconds: 1.2,
        cooldownSeconds: 9, damageMultiplier: 2, rangeMeters: 4,
        radiusMeters: 3, weight: 2, phase: 3, punishWindowSeconds: 1.8,
        description: 'Ember club crater. Dodge it, then unload.',
      },
    ],
  },
  {
    bossId: 'elderroot',
    moveSpeed: 0.7,
    radiusMeters: 1.5,
    poise: 900,
    knockbackResistance: 1,
    preferredRangeMeters: 7,
    phases: [
      { healthFraction: 1, name: 'Heart of Rot', moveSpeedMultiplier: 1, damageMultiplier: 1, cooldownMultiplier: 1 },
      { healthFraction: 0.5, name: 'Heart Exposed', moveSpeedMultiplier: 1.1, damageMultiplier: 1.15, cooldownMultiplier: 0.8 },
      { healthFraction: 0.15, name: 'Last Bloom', moveSpeedMultiplier: 1.2, damageMultiplier: 1.3, cooldownMultiplier: 0.65 },
    ],
    moves: [
      {
        id: 'elderroot-root-slam', name: 'Root Slam', kind: 'aoe-slam', perilous: true,
        telegraphSeconds: 0.95, activeSeconds: 0.35, recoverySeconds: 1.1,
        cooldownSeconds: 5, damageMultiplier: 1.6, rangeMeters: 12,
        radiusMeters: 2.6, weight: 3, punishWindowSeconds: 1.2,
        description: 'A root fist erupts where the hero stands.',
      },
      {
        id: 'elderroot-spore-clouds', name: 'Spore Clouds', kind: 'spore-cloud',
        telegraphSeconds: 0.8, activeSeconds: 0.4, recoverySeconds: 0.9,
        cooldownSeconds: 10, damageMultiplier: 0.5, rangeMeters: 12,
        radiusMeters: 2.2, projectileCount: 3, weight: 2,
        description: 'Rot spore clouds bloom and linger — do not stand in them.',
      },
      {
        id: 'elderroot-summon-corrupted', name: 'Spawn the Rot', kind: 'summon',
        telegraphSeconds: 1.1, activeSeconds: 0.4, recoverySeconds: 1,
        cooldownSeconds: 16, damageMultiplier: 0, rangeMeters: 30,
        summonEnemyId: 'drowned-farmer', summonCount: 3, weight: 2,
        description: 'Sheds corrupted spawn from his bark.',
      },
      {
        id: 'elderroot-branch-sweep', name: 'Branch Sweep', kind: 'melee-arc',
        telegraphSeconds: 0.65, activeSeconds: 0.35, recoverySeconds: 0.9,
        cooldownSeconds: 3.5, damageMultiplier: 1.2, rangeMeters: 4.2,
        arcDegrees: 170, weight: 3,
        description: 'Branch arm sweeps his whole front when the hero crowds him.',
      },
      {
        id: 'elderroot-root-barrage', name: 'Root Barrage', kind: 'volley', perilous: true,
        telegraphSeconds: 0.9, activeSeconds: 0.9, recoverySeconds: 1.2,
        cooldownSeconds: 11, damageMultiplier: 1.3, rangeMeters: 30,
        radiusMeters: 1.5, projectileCount: 7, weight: 2, phase: 2,
        punishWindowSeconds: 1.6,
        description: 'Root spears erupt under marked circles across the arena.',
      },
    ],
    // Arena buffs from living captains (bosses.ts lieutenantBuffRemoved).
    lieutenantBuffMoves: [
      {
        buffName: 'Pack Howl adds in the grove',
        move: {
          id: 'elderroot-buff-wolves', name: 'Hollow Fang Howl', kind: 'summon',
          telegraphSeconds: 1, activeSeconds: 0.4, recoverySeconds: 0.8,
          cooldownSeconds: 18, damageMultiplier: 0, rangeMeters: 30,
          summonEnemyId: 'gaunt-wolf', summonCount: 2, weight: 1,
          description: 'Kiba lives: his pack answers Elderroot.',
        },
      },
      {
        buffName: 'Flood patches in the arena',
        move: {
          id: 'elderroot-buff-flood', name: 'Drowned Flood', kind: 'spore-cloud',
          telegraphSeconds: 0.9, activeSeconds: 0.4, recoverySeconds: 0.9,
          cooldownSeconds: 14, damageMultiplier: 0.4, rangeMeters: 12,
          radiusMeters: 2.6, projectileCount: 2, weight: 1,
          description: 'Goro lives: terrace water floods the grove floor.',
        },
      },
      {
        buffName: 'Archer volleys from the roots',
        move: {
          id: 'elderroot-buff-volley', name: 'Root Archer Volley', kind: 'volley',
          telegraphSeconds: 0.85, activeSeconds: 0.7, recoverySeconds: 0.9,
          cooldownSeconds: 13, damageMultiplier: 1, rangeMeters: 30,
          radiusMeters: 1.3, projectileCount: 5, weight: 1,
          description: 'Daigo lives: his archers shoot from the roots.',
        },
      },
      {
        buffName: 'Darkness phase drains lanterns to heal',
        move: {
          id: 'elderroot-buff-drain', name: 'Lantern Drain', kind: 'beam',
          telegraphSeconds: 0.8, activeSeconds: 2, recoverySeconds: 1,
          cooldownSeconds: 15, damageMultiplier: 0.45, rangeMeters: 10,
          weight: 1,
          description: 'Hina lives: stolen lantern light feeds the rot.',
        },
      },
      {
        buffName: 'Thorn cages',
        move: {
          id: 'elderroot-buff-cage', name: 'Thorn Cage', kind: 'cage',
          telegraphSeconds: 0.85, activeSeconds: 0.3, recoverySeconds: 0.9,
          cooldownSeconds: 13, damageMultiplier: 0.5, rangeMeters: 11,
          radiusMeters: 1.4, weight: 1,
          description: 'Gantetsu lives: the gate thorns answer Elderroot.',
        },
      },
    ],
  },
];

export function movesetForBoss(bossId: string): BossMoveset {
  const found = BOSS_MOVESETS.find((moveset) => moveset.bossId === bossId);
  if (!found) {
    throw new Error(`No moveset for boss: ${bossId}`);
  }
  return found;
}

// Phase (1-based) for a health fraction, from the phase thresholds.
export function bossPhaseForHealth(moveset: BossMoveset, healthFraction: number): number {
  let phase = 1;
  moveset.phases.forEach((phaseDefinition, phaseIndex) => {
    if (healthFraction <= phaseDefinition.healthFraction) {
      phase = phaseIndex + 1;
    }
  });
  return phase;
}
