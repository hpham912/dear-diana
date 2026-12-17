import type { ComboAnimId } from '../game/types';

// Branching combo tree: light (tap) / heavy (hold) input sequences
// resolve to distinct moves — every branch has its OWN full-body
// animation on the rig (animId), arc, footwork and trail. Common
// system: engine feeds inputs, this resolves the tree; new weapons
// later add their own tree data.

export type ComboInput = 'L' | 'H';
export type ComboEffect = 'none' | 'launch' | 'knockdown' | 'spin' | 'thrust' | 'crush';

export interface ComboMove {
  sequence: string;
  name: string;
  animId: ComboAnimId;
  damageMultiplier: number;
  poiseDamage: number;
  radiusMeters: number;
  arcDegrees: number;
  knockbackForce: number;
  effect: ComboEffect;
  durationSeconds: number;
  // Trail color for the slash arc (each branch reads differently).
  trailColorHex: number;
  description: string;
}

// Window after a move during which the next input continues the tree.
export const COMBO_WINDOW_SECONDS = 0.85;
// Inputs pressed while busy are buffered this long.
export const COMBO_BUFFER_SECONDS = 0.45;

export const COMBO_TREE: ComboMove[] = [
  { sequence: 'L', name: 'Diagonal Cut', animId: 'diag-cut', damageMultiplier: 1, poiseDamage: 34, radiusMeters: 1.9, arcDegrees: 110, knockbackForce: 2.2, effect: 'none', durationSeconds: 0.42, trailColorHex: 0xdfe8dd, description: 'Opening diagonal katana cut.' },
  { sequence: 'LL', name: 'Backhand Return', animId: 'backhand', damageMultiplier: 1.1, poiseDamage: 38, radiusMeters: 1.9, arcDegrees: 115, knockbackForce: 2.4, effect: 'none', durationSeconds: 0.42, trailColorHex: 0xcfe4d2, description: 'Reverse backhand slash.' },
  { sequence: 'LLL', name: 'Overhead Finisher', animId: 'overhead-finisher', damageMultiplier: 1.45, poiseDamage: 62, radiusMeters: 2, arcDegrees: 100, knockbackForce: 3.6, effect: 'crush', durationSeconds: 0.55, trailColorHex: 0xffe9a8, description: 'Lunging overhead finisher.' },
  { sequence: 'LLH', name: 'Rising Launcher', animId: 'rising-launcher', damageMultiplier: 1.35, poiseDamage: 78, radiusMeters: 1.8, arcDegrees: 90, knockbackForce: 5.2, effect: 'launch', durationSeconds: 0.58, trailColorHex: 0xffb84d, description: 'Low-to-high rising slash that launches enemies.' },
  { sequence: 'LH', name: 'Cross Slash', animId: 'cross-slash', damageMultiplier: 1.3, poiseDamage: 58, radiusMeters: 2, arcDegrees: 130, knockbackForce: 3, effect: 'none', durationSeconds: 0.5, trailColorHex: 0xa8d8ff, description: 'Wide horizontal cross cut, step-through.' },
  { sequence: 'LHL', name: 'Spinning Slash', animId: 'spin-slash', damageMultiplier: 1.4, poiseDamage: 70, radiusMeters: 2.4, arcDegrees: 360, knockbackForce: 3.4, effect: 'spin', durationSeconds: 0.62, trailColorHex: 0x7ae0a8, description: 'Full spin hitting everything around.' },
  { sequence: 'LHH', name: 'Overhead Crush', animId: 'overhead-crush', damageMultiplier: 1.85, poiseDamage: 115, radiusMeters: 2.1, arcDegrees: 95, knockbackForce: 4.6, effect: 'crush', durationSeconds: 0.72, trailColorHex: 0xff8a4d, description: 'Two-handed overhead crush, guard-breaks.' },
  { sequence: 'H', name: 'Heavy Cleave', animId: 'heavy-cleave', damageMultiplier: 1.7, poiseDamage: 95, radiusMeters: 2.1, arcDegrees: 105, knockbackForce: 4.2, effect: 'crush', durationSeconds: 0.7, trailColorHex: 0xffc46a, description: 'Charged heavy cleave (hold to charge more).' },
  { sequence: 'HL', name: 'Piercing Thrust', animId: 'piercing-thrust', damageMultiplier: 1.35, poiseDamage: 66, radiusMeters: 2.7, arcDegrees: 45, knockbackForce: 3, effect: 'thrust', durationSeconds: 0.48, trailColorHex: 0xe8f4ff, description: 'Long lunging thrust, narrow arc, big reach.' },
  { sequence: 'HLL', name: 'Sweep Knockdown', animId: 'sweep-knockdown', damageMultiplier: 1.3, poiseDamage: 105, radiusMeters: 2.3, arcDegrees: 170, knockbackForce: 4.8, effect: 'knockdown', durationSeconds: 0.6, trailColorHex: 0xc9a86a, description: 'Low sweeping cut that knocks enemies down.' },
  { sequence: 'HLH', name: 'Cyclone Slash', animId: 'cyclone-slash', damageMultiplier: 1.65, poiseDamage: 92, radiusMeters: 2.6, arcDegrees: 360, knockbackForce: 4, effect: 'spin', durationSeconds: 0.7, trailColorHex: 0x5ad0c8, description: 'Rising cyclone spin, wider than Spinning Slash.' },
  { sequence: 'HH', name: 'Twin Crush', animId: 'twin-crush', damageMultiplier: 1.9, poiseDamage: 125, radiusMeters: 2.2, arcDegrees: 100, knockbackForce: 5, effect: 'crush', durationSeconds: 0.78, trailColorHex: 0xff7a3c, description: 'Second crushing blow, opposite shoulder.' },
  { sequence: 'HHL', name: 'Sky Launcher', animId: 'sky-launcher', damageMultiplier: 1.7, poiseDamage: 110, radiusMeters: 2, arcDegrees: 95, knockbackForce: 6.4, effect: 'launch', durationSeconds: 0.66, trailColorHex: 0xffd76a, description: 'Explosive upward launch after twin crush.' },
  { sequence: 'HHH', name: 'Ember Executioner', animId: 'ember-executioner', damageMultiplier: 2.5, poiseDamage: 175, radiusMeters: 2.5, arcDegrees: 120, knockbackForce: 6, effect: 'crush', durationSeconds: 0.92, trailColorHex: 0xff5a26, description: 'Ember-charged executioner slam, the tree capstone.' },
];

const MOVE_BY_SEQUENCE = new Map(COMBO_TREE.map((move) => [move.sequence, move]));

export function comboMoveForSequence(sequence: string): ComboMove | null {
  return MOVE_BY_SEQUENCE.get(sequence) ?? null;
}

export function isComboFinisher(sequence: string): boolean {
  // Finisher = no longer sequence in the tree extends this one.
  return !COMBO_TREE.some(
    (move) => move.sequence.length > sequence.length && move.sequence.startsWith(sequence),
  );
}

export interface ComboResolution {
  sequence: string;
  move: ComboMove;
  finisher: boolean;
}

// Resolve the next input against the current sequence. If the window
// expired or the branch does not exist, the input starts a new tree.
export function resolveComboInput(
  currentSequence: string,
  input: ComboInput,
  secondsSinceLastMove: number,
): ComboResolution {
  const withinWindow = secondsSinceLastMove <= COMBO_WINDOW_SECONDS;
  const candidate = withinWindow ? currentSequence + input : input;
  const move = comboMoveForSequence(candidate) ?? comboMoveForSequence(input);
  if (!move) {
    throw new Error(`No combo move for input ${input}`);
  }
  return {
    sequence: move.sequence,
    move,
    finisher: isComboFinisher(move.sequence),
  };
}
