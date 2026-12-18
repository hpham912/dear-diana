// Audio definitions: every sound is synthesized with WebAudio — no
// asset files, light on phones. Data-driven recipes; game/audio.ts
// renders them. Ambient beds per zone + adaptive soundtrack layers
// (exploration / combat / boss / town / narration underscore).

import type { WeaponKind } from './enemies';

export type SfxId =
  | 'sword-light'
  | 'sword-heavy'
  | 'sword-charge'
  | 'impact-flesh'
  | 'impact-flesh-heavy'
  | 'poise-break'
  | 'guard-break'
  | 'execution'
  | 'finisher-sting'
  | 'loot-common'
  | 'loot-magic'
  | 'loot-rare'
  | 'loot-legendary'
  | 'level-up'
  | 'ui-click'
  | 'break-wood'
  | 'break-pot'
  | 'break-stone'
  | 'footstep-grass'
  | 'footstep-stone'
  | 'enemy-growl'
  | 'enemy-hit'
  | 'enemy-death'
  | 'boss-roar'
  | 'boss-telegraph'
  | 'hero-hurt'
  | 'potion'
  | 'quest-complete'
  | 'deflect-clang'
  | 'deflect-thud'
  | 'block-clank'
  | 'block-thud'
  | 'dodge-whoosh'
  | 'wind-whirl'
  | 'perilous-warning'
  | 'posture-break';

export interface SfxDefinition {
  id: SfxId;
  // Synth recipe family rendered by game/audio.ts.
  recipe: 'noise-sweep' | 'slash-tear' | 'tone' | 'cluster' | 'thump' | 'chime' | 'growl';
  // Base frequency / sweep start.
  frequency: number;
  frequencyEnd?: number;
  durationSeconds: number;
  gain: number;
  // Random pitch variation amount (0-1) so repeats don't sound canned.
  variation: number;
}

export const SFX: SfxDefinition[] = [
  // Misses are air only: a whoosh, no contact sound at all.
  { id: 'sword-light', recipe: 'noise-sweep', frequency: 2800, frequencyEnd: 650, durationSeconds: 0.18, gain: 0.3, variation: 0.15 },
  { id: 'sword-heavy', recipe: 'noise-sweep', frequency: 1900, frequencyEnd: 280, durationSeconds: 0.38, gain: 0.48, variation: 0.1 },
  { id: 'sword-charge', recipe: 'tone', frequency: 180, frequencyEnd: 520, durationSeconds: 0.9, gain: 0.12, variation: 0 },
  // Blade into monster flesh: wet slash/tear + body thump. NEVER
  // metallic — metal is sword-vs-sword only (Hoang's rule).
  { id: 'impact-flesh', recipe: 'slash-tear', frequency: 2600, frequencyEnd: 220, durationSeconds: 0.24, gain: 0.68, variation: 0.18 },
  { id: 'impact-flesh-heavy', recipe: 'slash-tear', frequency: 1900, frequencyEnd: 130, durationSeconds: 0.42, gain: 0.88, variation: 0.12 },
  // Poise/guard breaks are body/posture events, not blade contact:
  // dull thumps, no ring.
  { id: 'poise-break', recipe: 'thump', frequency: 210, frequencyEnd: 75, durationSeconds: 0.3, gain: 0.42, variation: 0.1 },
  { id: 'guard-break', recipe: 'thump', frequency: 160, frequencyEnd: 55, durationSeconds: 0.42, gain: 0.52, variation: 0.08 },
  { id: 'execution', recipe: 'slash-tear', frequency: 2600, frequencyEnd: 180, durationSeconds: 0.42, gain: 0.55, variation: 0.06 },
  { id: 'finisher-sting', recipe: 'chime', frequency: 196, durationSeconds: 1.6, gain: 0.45, variation: 0 },
  { id: 'loot-common', recipe: 'chime', frequency: 880, durationSeconds: 0.25, gain: 0.18, variation: 0.05 },
  { id: 'loot-magic', recipe: 'chime', frequency: 1175, durationSeconds: 0.4, gain: 0.22, variation: 0.05 },
  { id: 'loot-rare', recipe: 'chime', frequency: 1568, durationSeconds: 0.6, gain: 0.28, variation: 0.03 },
  { id: 'loot-legendary', recipe: 'chime', frequency: 784, durationSeconds: 1.4, gain: 0.42, variation: 0 },
  { id: 'level-up', recipe: 'chime', frequency: 523, durationSeconds: 1.1, gain: 0.4, variation: 0 },
  { id: 'ui-click', recipe: 'tone', frequency: 660, frequencyEnd: 520, durationSeconds: 0.07, gain: 0.15, variation: 0.05 },
  { id: 'break-wood', recipe: 'cluster', frequency: 420, durationSeconds: 0.28, gain: 0.4, variation: 0.25 },
  { id: 'break-pot', recipe: 'cluster', frequency: 1800, durationSeconds: 0.22, gain: 0.32, variation: 0.25 },
  { id: 'break-stone', recipe: 'thump', frequency: 220, frequencyEnd: 80, durationSeconds: 0.3, gain: 0.42, variation: 0.2 },
  { id: 'footstep-grass', recipe: 'noise-sweep', frequency: 500, frequencyEnd: 200, durationSeconds: 0.09, gain: 0.07, variation: 0.3 },
  { id: 'footstep-stone', recipe: 'thump', frequency: 300, frequencyEnd: 150, durationSeconds: 0.08, gain: 0.09, variation: 0.3 },
  { id: 'enemy-growl', recipe: 'growl', frequency: 110, frequencyEnd: 75, durationSeconds: 0.55, gain: 0.3, variation: 0.25 },
  { id: 'enemy-hit', recipe: 'growl', frequency: 220, frequencyEnd: 130, durationSeconds: 0.18, gain: 0.22, variation: 0.3 },
  { id: 'enemy-death', recipe: 'growl', frequency: 160, frequencyEnd: 45, durationSeconds: 0.7, gain: 0.38, variation: 0.2 },
  { id: 'boss-roar', recipe: 'growl', frequency: 85, frequencyEnd: 55, durationSeconds: 1.4, gain: 0.6, variation: 0.08 },
  { id: 'boss-telegraph', recipe: 'tone', frequency: 740, frequencyEnd: 740, durationSeconds: 0.22, gain: 0.14, variation: 0 },
  { id: 'hero-hurt', recipe: 'thump', frequency: 180, frequencyEnd: 90, durationSeconds: 0.16, gain: 0.35, variation: 0.15 },
  { id: 'potion', recipe: 'chime', frequency: 1047, durationSeconds: 0.45, gain: 0.24, variation: 0.04 },
  { id: 'quest-complete', recipe: 'chime', frequency: 659, durationSeconds: 0.9, gain: 0.32, variation: 0 },
  // Deflect CLANG: loudest combat sound by design (Hoang) — bright
  // metallic ring, long decay; engine ducks music/ambience under it
  // and raises pitch on chain deflects. Block is deliberately dull.
  { id: 'deflect-clang', recipe: 'cluster', frequency: 2650, durationSeconds: 1.15, gain: 1.0, variation: 0.02 },
  // Deflecting claws/teeth/club/root/spirit: blade meets flesh/wood,
  // so a dull scrape-thud — no metallic ring.
  { id: 'deflect-thud', recipe: 'thump', frequency: 240, frequencyEnd: 85, durationSeconds: 0.2, gain: 0.42, variation: 0.1 },
  // Blocking an actual enemy blade: short clink/clank, quieter and
  // shorter than a deflect. Blocking anything else: dull thud.
  { id: 'block-clank', recipe: 'cluster', frequency: 1900, durationSeconds: 0.28, gain: 0.34, variation: 0.08 },
  { id: 'block-thud', recipe: 'thump', frequency: 150, frequencyEnd: 70, durationSeconds: 0.13, gain: 0.22, variation: 0.12 },
  { id: 'dodge-whoosh', recipe: 'noise-sweep', frequency: 900, frequencyEnd: 260, durationSeconds: 0.22, gain: 0.2, variation: 0.15 },
  // Whirlwind wind: long rising noise sweep, layered per spin tick.
  { id: 'wind-whirl', recipe: 'noise-sweep', frequency: 420, frequencyEnd: 2100, durationSeconds: 0.85, gain: 0.42, variation: 0.08 },
  { id: 'perilous-warning', recipe: 'tone', frequency: 1180, frequencyEnd: 1180, durationSeconds: 0.34, gain: 0.34, variation: 0 },
  { id: 'posture-break', recipe: 'thump', frequency: 130, frequencyEnd: 48, durationSeconds: 0.55, gain: 0.55, variation: 0.05 },
];

export function sfxById(sfxId: SfxId): SfxDefinition {
  const found = SFX.find((sfx) => sfx.id === sfxId);
  if (!found) {
    throw new Error(`Unknown sfx: ${sfxId}`);
  }
  return found;
}

// Ambient beds per zone: filtered-noise base + scheduled one-shot
// layers (birds, bells, howls, creaks) at randomized intervals.
export interface AmbientDefinition {
  zoneId: string;
  name: string;
  // Noise bed filter frequency + gain (wind/water/room tone).
  bedFilterFrequency: number;
  bedGain: number;
  oneShots: Array<{
    sfxId: SfxId;
    minIntervalSeconds: number;
    maxIntervalSeconds: number;
    gainScale: number;
  }>;
}

export const AMBIENT_BEDS: AmbientDefinition[] = [
  {
    zoneId: 'emberfall-village',
    name: 'Village hearth, distant chatter, morning birds',
    bedFilterFrequency: 420,
    bedGain: 0.05,
    oneShots: [
      { sfxId: 'loot-common', minIntervalSeconds: 7, maxIntervalSeconds: 16, gainScale: 0.25 },
      { sfxId: 'break-wood', minIntervalSeconds: 11, maxIntervalSeconds: 24, gainScale: 0.18 },
    ],
  },
  {
    zoneId: 'bamboo-thicket',
    name: 'Wind through bamboo, stalk creaks',
    bedFilterFrequency: 900,
    bedGain: 0.07,
    oneShots: [
      { sfxId: 'break-wood', minIntervalSeconds: 5, maxIntervalSeconds: 13, gainScale: 0.22 },
      { sfxId: 'footstep-grass', minIntervalSeconds: 4, maxIntervalSeconds: 10, gainScale: 0.5 },
    ],
  },
  {
    zoneId: 'howling-hollow',
    name: 'Wolf den: distant howls, dripping water',
    bedFilterFrequency: 300,
    bedGain: 0.06,
    oneShots: [
      { sfxId: 'enemy-growl', minIntervalSeconds: 8, maxIntervalSeconds: 18, gainScale: 0.5 },
    ],
  },
  {
    zoneId: 'shrine-of-fallen-lanterns',
    name: 'Shrine bells and wind chimes',
    bedFilterFrequency: 650,
    bedGain: 0.045,
    oneShots: [
      { sfxId: 'loot-rare', minIntervalSeconds: 9, maxIntervalSeconds: 20, gainScale: 0.3 },
      { sfxId: 'quest-complete', minIntervalSeconds: 16, maxIntervalSeconds: 30, gainScale: 0.2 },
    ],
  },
  {
    zoneId: 'corrupted-grove',
    name: 'Deep drone, spore pops, wrong silence',
    bedFilterFrequency: 140,
    bedGain: 0.09,
    oneShots: [
      { sfxId: 'break-pot', minIntervalSeconds: 6, maxIntervalSeconds: 14, gainScale: 0.2 },
      { sfxId: 'enemy-growl', minIntervalSeconds: 12, maxIntervalSeconds: 24, gainScale: 0.35 },
    ],
  },
  {
    zoneId: 'act1-forest',
    name: 'Dark forest wind',
    bedFilterFrequency: 520,
    bedGain: 0.06,
    oneShots: [
      { sfxId: 'enemy-growl', minIntervalSeconds: 14, maxIntervalSeconds: 28, gainScale: 0.3 },
      { sfxId: 'break-wood', minIntervalSeconds: 9, maxIntervalSeconds: 20, gainScale: 0.18 },
    ],
  },
  {
    zoneId: 'act2-crypt',
    name: 'Crypt drips and stone settling',
    bedFilterFrequency: 240,
    bedGain: 0.055,
    oneShots: [
      { sfxId: 'break-stone', minIntervalSeconds: 10, maxIntervalSeconds: 22, gainScale: 0.2 },
      { sfxId: 'loot-common', minIntervalSeconds: 12, maxIntervalSeconds: 26, gainScale: 0.18 },
    ],
  },
];

export function ambientForZone(zoneId: string): AmbientDefinition {
  return (
    AMBIENT_BEDS.find((bed) => bed.zoneId === zoneId) ??
    AMBIENT_BEDS.find((bed) => bed.zoneId === 'act1-forest') as AmbientDefinition
  );
}

// Adaptive soundtrack: procedural layers crossfaded by game state.
// Exploration = dark strings pad + shakuhachi-style breath melody;
// combat adds taiko pulse + tremolo; boss adds low drone + faster
// drums; town warms the progression; narration underscore is sparse.
export type MusicMode = 'exploration' | 'combat' | 'boss' | 'town' | 'narration';

export interface MusicDefinition {
  mode: MusicMode;
  // Chord roots (Hz) cycled every bar; minor, dark.
  chordRootsHz: number[];
  // Pentatonic melody scale (Hz) for breathy flute synth.
  melodyScaleHz: number[];
  tempoBpm: number;
  padGain: number;
  melodyDensity: number; // 0-1 chance of a note per beat
  drumIntensity: number; // 0-1
  droneGain: number;
}

// D minor-ish dark palette; town shifts warmer (F major color).
const DARK_SCALE = [293.66, 349.23, 392, 440, 523.25, 587.33];
const WARM_SCALE = [349.23, 392, 440, 523.25, 587.33, 698.46];

export const MUSIC: MusicDefinition[] = [
  {
    mode: 'exploration',
    chordRootsHz: [73.42, 58.27, 65.41, 49],
    melodyScaleHz: DARK_SCALE,
    tempoBpm: 62,
    padGain: 0.11,
    melodyDensity: 0.32,
    drumIntensity: 0,
    droneGain: 0.03,
  },
  {
    mode: 'combat',
    chordRootsHz: [73.42, 73.42, 58.27, 65.41],
    melodyScaleHz: DARK_SCALE,
    tempoBpm: 96,
    padGain: 0.1,
    melodyDensity: 0.2,
    drumIntensity: 0.75,
    droneGain: 0.05,
  },
  {
    mode: 'boss',
    chordRootsHz: [49, 49, 46.25, 43.65],
    melodyScaleHz: DARK_SCALE,
    tempoBpm: 112,
    padGain: 0.12,
    melodyDensity: 0.14,
    drumIntensity: 1,
    droneGain: 0.11,
  },
  {
    mode: 'town',
    chordRootsHz: [87.31, 65.41, 73.42, 98],
    melodyScaleHz: WARM_SCALE,
    tempoBpm: 72,
    padGain: 0.09,
    melodyDensity: 0.42,
    drumIntensity: 0,
    droneGain: 0,
  },
  {
    mode: 'narration',
    chordRootsHz: [73.42, 65.41],
    melodyScaleHz: DARK_SCALE,
    tempoBpm: 54,
    padGain: 0.06,
    melodyDensity: 0.16,
    drumIntensity: 0,
    droneGain: 0.02,
  },
];

export function musicForMode(mode: MusicMode): MusicDefinition {
  const found = MUSIC.find((music) => music.mode === mode);
  if (!found) {
    throw new Error(`Unknown music mode: ${mode}`);
  }
  return found;
}

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  muted: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 0.9,
  musicVolume: 0.7,
  sfxVolume: 1,
  ambientVolume: 0.8,
  muted: false,
};


// --- Combat impact audio rule (Hoang) -------------------------------
// Metallic clink/clank ONLY when a metal blade meets the hero's
// katana/shield in a block/deflect/parry. A slash into monster
// flesh is a slash/tear; a miss is only the swing whoosh (the
// sword-light/sword-heavy noise sweeps above).
export type CombatContact =
  | 'miss'
  | 'flesh-light'
  | 'flesh-heavy'
  | 'deflect'
  | 'block';

export function combatContactSfx(
  contact: CombatContact,
  weaponKind: WeaponKind = 'natural',
): SfxId {
  switch (contact) {
    case 'miss':
      return 'sword-light';
    case 'flesh-light':
      return 'impact-flesh';
    case 'flesh-heavy':
      return 'impact-flesh-heavy';
    case 'deflect':
      return weaponKind === 'metal-blade' ? 'deflect-clang' : 'deflect-thud';
    case 'block':
      return weaponKind === 'metal-blade' ? 'block-clank' : 'block-thud';
  }
}

export function isMetallicSfx(sfxId: SfxId): boolean {
  return sfxId === 'deflect-clang' || sfxId === 'block-clank';
}
