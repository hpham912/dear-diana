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
  {
    id: 'wolf-pup-swarm',
    name: 'Wolf Pup Swarm',
    modelKey: 'enemy-wolf-pup-swarm',
    level: 5,
    maxHealth: 85,
    damagePerHit: 8,
    experience: 14,
    moveSpeed: 5.1,
    aggroRangeMeters: 9,
    leashRangeMeters: 20,
    radiusMeters: 0.5,
    scale: 1,
    behavior: 'pack-circle',
    circleRadiusMeters: 2.1,
    poise: 18,
    knockbackResistance: 0.05,
    moves: [
      {
        id: 'pup-swarm-lunge', name: 'Swarm Lunge', kind: 'charge',
        telegraphSeconds: 0.35, activeSeconds: 0.3, recoverySeconds: 0.5,
        cooldownSeconds: 2, damageMultiplier: 1, rangeMeters: 3.2,
        minRangeMeters: 1.1, radiusMeters: 0.75,
        description: 'Three starved pups lunge as one. Sidestep the whole knot.',
      },
      {
        id: 'pup-nipping-bites', name: 'Nipping Bites', kind: 'melee-arc',
        telegraphSeconds: 0.25, activeSeconds: 0.3, recoverySeconds: 0.45,
        cooldownSeconds: 1.5, damageMultiplier: 0.7, rangeMeters: 1.4,
        arcDegrees: 110, projectileCount: 3,
        description: 'Small teeth from three directions at once.',
      },
    ],
  },
  {
    id: 'marsh-spitter',
    name: 'Marsh Spitter',
    modelKey: 'enemy-marsh-spitter',
    level: 5,
    maxHealth: 185,
    damagePerHit: 15,
    experience: 38,
    moveSpeed: 2.5,
    aggroRangeMeters: 11,
    leashRangeMeters: 22,
    radiusMeters: 0.55,
    scale: 1,
    behavior: 'strafer',
    poise: 55,
    knockbackResistance: 0.4,
    moves: [
      {
        id: 'spitter-acid-glob', name: 'Acid Glob', kind: 'projectile', weaponKind: 'projectile',
        telegraphSeconds: 0.55, activeSeconds: 0.25, recoverySeconds: 0.6,
        cooldownSeconds: 2.8, damageMultiplier: 1.1, rangeMeters: 10,
        minRangeMeters: 3, projectileCount: 1, projectileSpeed: 10,
        description: 'Throat sac swells, then a glob of terrace acid arcs in.',
      },
      {
        id: 'spitter-acid-fan', name: 'Acid Fan', kind: 'projectile', weaponKind: 'projectile',
        telegraphSeconds: 0.7, activeSeconds: 0.35, recoverySeconds: 0.8,
        cooldownSeconds: 5.5, damageMultiplier: 0.75, rangeMeters: 8,
        minRangeMeters: 2.5, projectileCount: 3, projectileSpeed: 9,
        description: 'Three smaller globs in a fan when the hero closes the gap.',
      },
      {
        id: 'spitter-jaw-snap', name: 'Jaw Snap', kind: 'melee-arc',
        telegraphSeconds: 0.4, activeSeconds: 0.2, recoverySeconds: 0.6,
        cooldownSeconds: 2, damageMultiplier: 1.2, rangeMeters: 1.8,
        arcDegrees: 90,
        description: 'A wide, wet jaw snap at close range.',
      },
    ],
  },
  {
    id: 'deserter-ashigaru',
    name: 'Deserter Ashigaru',
    modelKey: 'enemy-ashigaru',
    level: 7,
    maxHealth: 265,
    damagePerHit: 19,
    experience: 40,
    moveSpeed: 3.4,
    aggroRangeMeters: 10.5,
    leashRangeMeters: 24,
    radiusMeters: 0.45,
    scale: 1,
    behavior: 'strafer',
    poise: 70,
    knockbackResistance: 0.4,
    moves: [
      {
        id: 'ashigaru-yari-thrust', name: 'Yari Thrust', kind: 'melee-arc', weaponKind: 'blunt',
        telegraphSeconds: 0.45, activeSeconds: 0.25, recoverySeconds: 0.65,
        cooldownSeconds: 2.4, damageMultiplier: 1.15, rangeMeters: 2.7,
        arcDegrees: 45,
        description: 'Long spear thrust down a narrow line — step off it.',
      },
      {
        id: 'ashigaru-wakizashi-draw', name: 'Wakizashi Draw', kind: 'melee-arc', weaponKind: 'metal-blade',
        telegraphSeconds: 0.3, activeSeconds: 0.45, recoverySeconds: 0.7,
        cooldownSeconds: 3.4, damageMultiplier: 0.8, rangeMeters: 1.9,
        arcDegrees: 105, projectileCount: 2,
        description: 'Cornered, he drops the spear grip and draws his short sword.',
      },
      {
        id: 'ashigaru-shoulder-charge', name: 'Shoulder Charge', kind: 'charge', weaponKind: 'blunt',
        telegraphSeconds: 0.5, activeSeconds: 0.35, recoverySeconds: 0.8,
        cooldownSeconds: 5, damageMultiplier: 0.9, rangeMeters: 4.5,
        minRangeMeters: 2, radiusMeters: 0.7,
        description: 'Armored shoulder first, to make room for the spear again.',
      },
    ],
  },
  {
    id: 'tower-archer',
    name: 'Tower Archer',
    modelKey: 'enemy-tower-archer',
    level: 7,
    maxHealth: 195,
    damagePerHit: 20,
    experience: 46,
    moveSpeed: 3.7,
    aggroRangeMeters: 13,
    leashRangeMeters: 26,
    radiusMeters: 0.42,
    scale: 1,
    behavior: 'strafer',
    poise: 45,
    knockbackResistance: 0.25,
    moves: [
      {
        id: 'archer-aimed-shot', name: 'Aimed Shot', kind: 'projectile', weaponKind: 'projectile',
        telegraphSeconds: 0.65, activeSeconds: 0.2, recoverySeconds: 0.6,
        cooldownSeconds: 2.6, damageMultiplier: 1.15, rangeMeters: 12,
        minRangeMeters: 3.5, projectileCount: 1, projectileSpeed: 16,
        description: 'Draws, holds, looses. Break the line during the hold.',
      },
      {
        id: 'archer-triple-loose', name: 'Triple Loose', kind: 'projectile', weaponKind: 'projectile',
        telegraphSeconds: 0.8, activeSeconds: 0.5, recoverySeconds: 0.9,
        cooldownSeconds: 6, damageMultiplier: 0.7, rangeMeters: 11,
        minRangeMeters: 4, projectileCount: 3, projectileSpeed: 14,
        description: 'Three arrows fanned across the hero\'s dodge lane.',
      },
      {
        id: 'archer-desperate-kick', name: 'Desperate Kick', kind: 'melee-arc', weaponKind: 'blunt',
        telegraphSeconds: 0.35, activeSeconds: 0.2, recoverySeconds: 0.55,
        cooldownSeconds: 2.2, damageMultiplier: 0.75, rangeMeters: 1.7,
        arcDegrees: 75,
        description: 'A boot to buy back bow range.',
      },
    ],
  },
  {
    id: 'lantern-wisp',
    name: 'Lantern Wisp',
    modelKey: 'enemy-lantern-wisp',
    level: 8,
    maxHealth: 155,
    damagePerHit: 20,
    experience: 44,
    moveSpeed: 3.1,
    aggroRangeMeters: 11,
    leashRangeMeters: 24,
    radiusMeters: 0.42,
    scale: 1,
    behavior: 'strafer',
    poise: 35,
    knockbackResistance: 0.15,
    moves: [
      {
        id: 'wisp-spirit-bolt', name: 'Spirit Bolt', kind: 'projectile', weaponKind: 'magic',
        telegraphSeconds: 0.5, activeSeconds: 0.25, recoverySeconds: 0.6,
        cooldownSeconds: 2.7, damageMultiplier: 1, rangeMeters: 10,
        minRangeMeters: 3, projectileCount: 1, projectileSpeed: 10,
        description: 'A stolen flame spat from the lantern\'s mouth.',
      },
      {
        id: 'wisp-flame-burst', name: 'Flame Burst', kind: 'aoe-slam', weaponKind: 'magic',
        telegraphSeconds: 0.7, activeSeconds: 0.3, recoverySeconds: 0.9,
        cooldownSeconds: 5, damageMultiplier: 1.25, rangeMeters: 3.2,
        radiusMeters: 1.9,
        description: 'The lantern cracks open and the flame inside lunges out.',
      },
      {
        id: 'wisp-drifting-burn', name: 'Drifting Burn', kind: 'charge', weaponKind: 'magic',
        telegraphSeconds: 0.45, activeSeconds: 0.45, recoverySeconds: 0.7,
        cooldownSeconds: 4.2, damageMultiplier: 0.9, rangeMeters: 5,
        minRangeMeters: 1.8, radiusMeters: 0.65,
        description: 'It drifts straight through where the hero is standing.',
      },
    ],
  },
  {
    id: 'shrine-acolyte',
    name: 'Shrine Acolyte',
    modelKey: 'enemy-shrine-acolyte',
    level: 8,
    maxHealth: 285,
    damagePerHit: 21,
    experience: 50,
    moveSpeed: 3,
    aggroRangeMeters: 11,
    leashRangeMeters: 24,
    radiusMeters: 0.45,
    scale: 1,
    behavior: 'strafer',
    poise: 65,
    knockbackResistance: 0.35,
    moves: [
      {
        id: 'acolyte-talisman-bolts', name: 'Talisman Bolts', kind: 'projectile', weaponKind: 'magic',
        telegraphSeconds: 0.6, activeSeconds: 0.5, recoverySeconds: 0.75,
        cooldownSeconds: 3.6, damageMultiplier: 0.8, rangeMeters: 11,
        minRangeMeters: 3, projectileCount: 3, projectileSpeed: 11,
        description: 'Paper talismans stiffen and fly like knives of light.',
      },
      {
        id: 'acolyte-staff-sweep', name: 'Staff Sweep', kind: 'melee-arc', weaponKind: 'blunt',
        telegraphSeconds: 0.45, activeSeconds: 0.3, recoverySeconds: 0.65,
        cooldownSeconds: 2.4, damageMultiplier: 1, rangeMeters: 2.3,
        arcDegrees: 140,
        description: 'A wide sweep of the gohei staff, streamers snapping.',
      },
      {
        id: 'acolyte-call-wisp', name: 'Call the Fallen Flame', kind: 'summon', weaponKind: 'magic',
        telegraphSeconds: 1, activeSeconds: 0.4, recoverySeconds: 0.9,
        cooldownSeconds: 16, damageMultiplier: 0, rangeMeters: 30,
        summonEnemyId: 'lantern-wisp', summonCount: 1,
        description: 'Chants a dead villager\'s name; a lantern answers. Interrupt him.',
      },
    ],
  },
  {
    id: 'oni-brute',
    name: 'Oni Brute',
    modelKey: 'enemy-oni-brute',
    level: 10,
    maxHealth: 540,
    damagePerHit: 30,
    experience: 72,
    moveSpeed: 2.3,
    aggroRangeMeters: 9,
    leashRangeMeters: 22,
    radiusMeters: 0.65,
    scale: 1.28,
    behavior: 'brute',
    poise: 140,
    knockbackResistance: 0.75,
    moves: [
      {
        id: 'brute-crater-slam', name: 'Crater Slam', kind: 'aoe-slam', weaponKind: 'blunt',
        telegraphSeconds: 0.95, activeSeconds: 0.3, recoverySeconds: 1.1,
        cooldownSeconds: 4, damageMultiplier: 1.6, rangeMeters: 3,
        radiusMeters: 2.1,
        description: 'Both hands on the club, straight down. Leave the ring.',
      },
      {
        id: 'brute-club-arc', name: 'Brute Club Arc', kind: 'melee-arc', weaponKind: 'blunt',
        telegraphSeconds: 0.55, activeSeconds: 0.3, recoverySeconds: 0.75,
        cooldownSeconds: 2.6, damageMultiplier: 1.15, rangeMeters: 2.6,
        arcDegrees: 150,
        description: 'The whole front is club. Behind him is the only address.',
      },
      {
        id: 'brute-bull-charge', name: 'Bull Charge', kind: 'charge', weaponKind: 'blunt',
        telegraphSeconds: 0.65, activeSeconds: 0.55, recoverySeconds: 1,
        cooldownSeconds: 6, damageMultiplier: 1.3, rangeMeters: 7,
        minRangeMeters: 3, radiusMeters: 0.95,
        description: 'Head down, horns first, through the hero\'s position.',
      },
    ],
  },
  {
    id: 'thorn-hound',
    name: 'Thorn Hound',
    modelKey: 'enemy-thorn-hound',
    level: 10,
    maxHealth: 310,
    damagePerHit: 24,
    experience: 54,
    moveSpeed: 4.8,
    aggroRangeMeters: 10,
    leashRangeMeters: 24,
    radiusMeters: 0.5,
    scale: 1.12,
    behavior: 'pack-circle',
    circleRadiusMeters: 2.8,
    poise: 70,
    knockbackResistance: 0.35,
    moves: [
      {
        id: 'thorn-hound-lunge', name: 'Thorn Lunge', kind: 'charge',
        telegraphSeconds: 0.45, activeSeconds: 0.35, recoverySeconds: 0.65,
        cooldownSeconds: 2.8, damageMultiplier: 1.2, rangeMeters: 4.2,
        minRangeMeters: 1.5, radiusMeters: 0.8,
        description: 'A wolf grown through a briar, lunging teeth-first.',
      },
      {
        id: 'thorn-hound-maul', name: 'Briar Maul', kind: 'melee-arc',
        telegraphSeconds: 0.35, activeSeconds: 0.25, recoverySeconds: 0.55,
        cooldownSeconds: 1.8, damageMultiplier: 1, rangeMeters: 1.9,
        arcDegrees: 95,
        description: 'Jaws and thorns together at close range.',
      },
      {
        id: 'thorn-hound-shake', name: 'Thorn Shake', kind: 'projectile', weaponKind: 'projectile',
        telegraphSeconds: 0.6, activeSeconds: 0.35, recoverySeconds: 0.8,
        cooldownSeconds: 6, damageMultiplier: 0.65, rangeMeters: 7,
        minRangeMeters: 2.5, projectileCount: 4, projectileSpeed: 12,
        description: 'Shakes loose a spray of bone thorns from its hide.',
      },
    ],
  },
  {
    id: 'root-spawn',
    name: 'Root Spawn',
    modelKey: 'enemy-root-spawn',
    level: 12,
    maxHealth: 350,
    damagePerHit: 26,
    experience: 48,
    moveSpeed: 2.7,
    aggroRangeMeters: 9.5,
    leashRangeMeters: 22,
    radiusMeters: 0.5,
    scale: 1,
    behavior: 'shambler',
    poise: 85,
    knockbackResistance: 0.55,
    moves: [
      {
        id: 'root-spawn-claw-rake', name: 'Branch Claw Rake', kind: 'melee-arc',
        telegraphSeconds: 0.45, activeSeconds: 0.3, recoverySeconds: 0.65,
        cooldownSeconds: 2.2, damageMultiplier: 1.05, rangeMeters: 2.2,
        arcDegrees: 120,
        description: 'Branch fingers rake a wide arc.',
      },
      {
        id: 'root-spawn-root-line', name: 'Root Spike Line', kind: 'root-line', weaponKind: 'environment',
        telegraphSeconds: 0.75, activeSeconds: 0.7, recoverySeconds: 0.9,
        cooldownSeconds: 6, damageMultiplier: 1.25, rangeMeters: 9,
        minRangeMeters: 2.5, radiusMeters: 0.85,
        description: 'It stamps and roots erupt in a line toward the hero.',
      },
      {
        id: 'root-spawn-spore-burst', name: 'Spore Burst', kind: 'spore-cloud', weaponKind: 'magic',
        telegraphSeconds: 0.7, activeSeconds: 0.4, recoverySeconds: 0.9,
        cooldownSeconds: 8, damageMultiplier: 0.55, rangeMeters: 8,
        radiusMeters: 2, projectileCount: 2, deflectable: false,
        description: 'Rot spores puff from its back and linger.',
      },
    ],
  },
  {
    id: 'cellar-spiderling',
    name: 'Cellar Spiderling',
    modelKey: 'enemy-cellar-spiderling',
    level: 5,
    maxHealth: 85,
    damagePerHit: 10,
    experience: 22,
    moveSpeed: 4.4,
    aggroRangeMeters: 9,
    leashRangeMeters: 20,
    radiusMeters: 0.42,
    scale: 0.72,
    behavior: 'pack-circle',
    circleRadiusMeters: 2.2,
    poise: 22,
    knockbackResistance: 0.1,
    moves: [
      {
        id: 'spiderling-leap', name: 'Leaping Bite', kind: 'charge',
        telegraphSeconds: 0.4, activeSeconds: 0.32, recoverySeconds: 0.55,
        cooldownSeconds: 2.4, damageMultiplier: 1.1, rangeMeters: 3.8,
        minRangeMeters: 1.3, radiusMeters: 0.65,
        description: 'Crouches on all eight, then leaps fangs-first.',
      },
      {
        id: 'spiderling-fang-bite', name: 'Fang Bite', kind: 'melee-arc',
        telegraphSeconds: 0.3, activeSeconds: 0.2, recoverySeconds: 0.5,
        cooldownSeconds: 1.6, damageMultiplier: 0.9, rangeMeters: 1.5,
        arcDegrees: 85,
        description: 'Quick paired-fang bite.',
      },
      {
        id: 'spiderling-web-spit', name: 'Web Spit', kind: 'projectile', weaponKind: 'projectile',
        telegraphSeconds: 0.5, activeSeconds: 0.25, recoverySeconds: 0.65,
        cooldownSeconds: 5, damageMultiplier: 0.6, rangeMeters: 8,
        minRangeMeters: 3, projectileCount: 1, projectileSpeed: 11,
        description: 'A gob of silk to slow the hero for its siblings.',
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
