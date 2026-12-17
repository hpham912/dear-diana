// Enemy definitions + the shared combat-move vocabulary.
// Pure data (no Three.js): the AI (game/ai.ts), the combat system
// (game/combat.ts), and future acts all read from here. Adding an enemy
// = one entry here + one model in src/models/characters/enemies.ts.
// Enemy ids match data/zones.ts pack tables and data/events.ts ambushes.

// How a move actually plays out in the combat system. Enemy attacks and
// boss moves share this vocabulary — bosses just get more of them.
export type MoveKind =
  | 'melee-arc' // telegraphed swing/bite, hits in a facing arc
  | 'charge' // telegraphed dash along a locked line, contact damage
  | 'aoe-slam' // telegraphed ring at a target point, delayed strike
  | 'projectile' // fires projectileCount projectiles at the hero
  | 'volley' // marked circles rain projectiles (crossbow volley)
  | 'summon' // calls minions (howl, spirits, corrupted)
  | 'beam' // channeled drain beam on the hero
  | 'teleport' // vanish + reappear (lantern points / behind hero)
  | 'cage' // thorn cage erupts at the hero, roots until broken
  | 'root-line' // telegraphed line of erupting root spikes
  | 'spore-cloud' // lingering damage zone
  | 'spin' // rotating AoE around the attacker
  | 'armor' // defensive stance: heavy damage reduction for a while
  | 'howl'; // buff/roar: speeds up self + nearby allies

// What physically reaches the hero. Audio rule (Hoang): metallic
// clink/clank ONLY for metal-blade vs the hero's katana/shield on a
// block/deflect/parry. Claws, teeth, clubs, roots, spirit and
// projectiles must never ring like sword-on-sword.
export type WeaponKind =
  | 'metal-blade'
  | 'natural'
  | 'blunt'
  | 'projectile'
  | 'magic'
  | 'environment';

export interface CombatMoveDefinition {
  id: string;
  name: string;
  kind: MoveKind;
  // Defaults to natural/blunt by move kind in combat.ts; set
  // 'metal-blade' only for an actual sword/knife swung in melee.
  weaponKind?: WeaponKind;
  // Windup before the strike lands — the dodge window. A telegraph
  // (ring/line/flash) shows for exactly this long.
  telegraphSeconds: number;
  // How long the strike itself lasts (charge travel, spin, beam channel).
  activeSeconds: number;
  // Vulnerable tail after the strike before normal behavior resumes.
  recoverySeconds: number;
  cooldownSeconds: number;
  // Multiplied by the attacker's damagePerHit.
  damageMultiplier: number;
  // Trigger range band: the AI only picks the move inside it.
  rangeMeters: number;
  minRangeMeters?: number;
  // AoE / spin / cage / cloud radius.
  radiusMeters?: number;
  // Melee arc width.
  arcDegrees?: number;
  projectileCount?: number;
  projectileSpeed?: number;
  summonEnemyId?: string;
  summonCount?: number;
  // Bosses only: earliest phase (1-based) that may use the move.
  phase?: number;
  // Bosses only: relative pick weight among ready moves.
  weight?: number;
  // Bosses only: after this move the boss is staggered and takes bonus
  // damage — the punish window that makes dodging feel rewarding.
  punishWindowSeconds?: number;
  // Perilous (Sekiro-style): unblockable + undeflectable — must dodge.
  // Red kanji telegraph + warning sound; blocking it guard-breaks.
  perilous?: boolean;
  // False for lingering ticks (beam/spore) that can be blocked for
  // chip but never deflected. Defaults true.
  deflectable?: boolean;
  description: string;
}

// Movement personality. The AI steers differently per behavior so packs
// surround instead of stacking on one point.
export type EnemyBehavior = 'pack-circle' | 'brute' | 'strafer' | 'shambler';

export interface EnemyDefinition {
  id: string;
  name: string;
  modelKey: string;
  level: number;
  maxHealth: number;
  damagePerHit: number;
  experience: number;
  moveSpeed: number;
  aggroRangeMeters: number;
  leashRangeMeters: number;
  radiusMeters: number;
  scale: number;
  behavior: EnemyBehavior;
  // Pack-circlers hold this ring radius around the hero before lunging.
  circleRadiusMeters?: number;
  // Damage needed to break poise and stagger (interrupt windups).
  poise: number;
  // 0 = launched by knockback, 1 = immovable.
  knockbackResistance: number;
  moves: CombatMoveDefinition[];
}

export const ACT1_ENEMIES: EnemyDefinition[] = [
  {
    id: 'gaunt-wolf',
    name: 'Gaunt Wolf',
    modelKey: 'enemy-wolf',
    level: 2,
    maxHealth: 90,
    damagePerHit: 9,
    experience: 18,
    moveSpeed: 4.6,
    aggroRangeMeters: 9,
    leashRangeMeters: 22,
    radiusMeters: 0.45,
    scale: 1,
    behavior: 'pack-circle',
    circleRadiusMeters: 2.6,
    poise: 30,
    knockbackResistance: 0.15,
    moves: [
      {
        id: 'wolf-lunge',
        name: 'Lunge Bite',
        kind: 'charge',
        telegraphSeconds: 0.45,
        activeSeconds: 0.32,
        recoverySeconds: 0.55,
        cooldownSeconds: 2.2,
        damageMultiplier: 1,
        rangeMeters: 3.4,
        minRangeMeters: 1.2,
        radiusMeters: 0.7,
        description: 'Crouches, then lunges in a straight line. Sidestep the line.',
      },
      {
        id: 'wolf-bite',
        name: 'Snap Bite',
        kind: 'melee-arc',
        telegraphSeconds: 0.3,
        activeSeconds: 0.18,
        recoverySeconds: 0.4,
        cooldownSeconds: 1.4,
        damageMultiplier: 0.8,
        rangeMeters: 1.5,
        arcDegrees: 80,
        description: 'Quick snap when already on top of the hero.',
      },
    ],
  },
  {
    id: 'oni-imp',
    name: 'Oni Imp',
    modelKey: 'enemy-oni-imp',
    level: 3,
    maxHealth: 220,
    damagePerHit: 16,
    experience: 24,
    moveSpeed: 2.1,
    aggroRangeMeters: 8,
    leashRangeMeters: 20,
    radiusMeters: 0.55,
    scale: 1,
    behavior: 'brute',
    poise: 85,
    knockbackResistance: 0.6,
    moves: [
      {
        id: 'oni-overhead-slam',
        name: 'Overhead Slam',
        kind: 'aoe-slam',
        telegraphSeconds: 0.85,
        activeSeconds: 0.25,
        recoverySeconds: 0.9,
        cooldownSeconds: 3.2,
        damageMultiplier: 1.5,
        rangeMeters: 2.6,
        radiusMeters: 1.7,
        description: 'Raises the club high, slams a ring into the dirt. Walk out of the ring.',
      },
      {
        id: 'oni-club-swipe',
        name: 'Club Swipe',
        kind: 'melee-arc',
        telegraphSeconds: 0.5,
        activeSeconds: 0.25,
        recoverySeconds: 0.6,
        cooldownSeconds: 2,
        damageMultiplier: 1,
        rangeMeters: 2.1,
        arcDegrees: 130,
        description: 'Wide club arc — the safe spot is behind him.',
      },
    ],
  },
  {
    id: 'hooded-bandit',
    name: 'Hooded Bandit',
    modelKey: 'enemy-bandit',
    level: 4,
    maxHealth: 150,
    damagePerHit: 12,
    experience: 30,
    moveSpeed: 3.6,
    aggroRangeMeters: 10,
    leashRangeMeters: 24,
    radiusMeters: 0.42,
    scale: 1,
    behavior: 'strafer',
    poise: 45,
    knockbackResistance: 0.3,
    moves: [
      {
        id: 'bandit-slash-combo',
        name: 'Slash Combo',
        kind: 'melee-arc',
        weaponKind: 'metal-blade',
        telegraphSeconds: 0.32,
        activeSeconds: 0.55,
        recoverySeconds: 0.7,
        cooldownSeconds: 2.6,
        damageMultiplier: 0.75,
        rangeMeters: 1.9,
        arcDegrees: 100,
        projectileCount: 2, // reused as hit count for the combo
        description: 'Two quick slashes, then hops back and strafes.',
      },
      {
        id: 'bandit-throwing-knife',
        name: 'Throwing Knife',
        kind: 'projectile',
        weaponKind: 'projectile',
        telegraphSeconds: 0.45,
        activeSeconds: 0.2,
        recoverySeconds: 0.5,
        cooldownSeconds: 4,
        damageMultiplier: 0.9,
        rangeMeters: 8,
        minRangeMeters: 3.5,
        projectileCount: 1,
        projectileSpeed: 13,
        description: 'Punishes kiting: a knife when the hero keeps distance.',
      },
    ],
  },
  {
    id: 'drowned-farmer',
    name: 'Drowned Farmer',
    modelKey: 'enemy-ghoul',
    level: 4,
    maxHealth: 180,
    damagePerHit: 14,
    experience: 28,
    moveSpeed: 2.4,
    aggroRangeMeters: 8.5,
    leashRangeMeters: 20,
    radiusMeters: 0.45,
    scale: 1,
    behavior: 'shambler',
    poise: 60,
    knockbackResistance: 0.45,
    moves: [
      {
        id: 'ghoul-grab-lunge',
        name: 'Grab Lunge',
        kind: 'charge',
        telegraphSeconds: 0.7,
        activeSeconds: 0.4,
        recoverySeconds: 1,
        cooldownSeconds: 3.6,
        damageMultiplier: 1.4,
        rangeMeters: 4.2,
        minRangeMeters: 1.4,
        radiusMeters: 0.8,
        description: 'Arms wide, then a desperate grab-lunge. Long windup, heavy hit.',
      },
      {
        id: 'ghoul-claw',
        name: 'Claw Rake',
        kind: 'melee-arc',
        telegraphSeconds: 0.4,
        activeSeconds: 0.2,
        recoverySeconds: 0.55,
        cooldownSeconds: 1.8,
        damageMultiplier: 0.9,
        rangeMeters: 1.7,
        arcDegrees: 90,
        description: 'Raking claws at close range.',
      },
    ],
  },
];

export function enemyById(enemyId: string): EnemyDefinition {
  const found = ACT1_ENEMIES.find((enemy) => enemy.id === enemyId);
  if (!found) {
    throw new Error(`Unknown enemy: ${enemyId}`);
  }
  return found;
}

// Demo/arena packs: what the combat arena spawns per selection.
export const ARENA_PACKS: Record<string, Array<{ enemyId: string; count: number }>> = {
  wolves: [{ enemyId: 'gaunt-wolf', count: 5 }],
  mixed: [
    { enemyId: 'gaunt-wolf', count: 3 },
    { enemyId: 'oni-imp', count: 2 },
    { enemyId: 'hooded-bandit', count: 2 },
    { enemyId: 'drowned-farmer', count: 2 },
  ],
  oni: [{ enemyId: 'oni-imp', count: 3 }],
  bandits: [
    { enemyId: 'hooded-bandit', count: 4 },
    { enemyId: 'drowned-farmer', count: 2 },
  ],
};
