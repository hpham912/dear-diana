// Shared game types. Equipment slots are the attach points on the hero rig.
// Modular standard: base body first, every armor piece separate —
// helmet/hat, chest, pants, boots, gloves, shield, sword, cape.
export type EquipmentSlot =
  | 'rightHand' | 'leftHand' | 'head' | 'chest'
  | 'legs' | 'boots' | 'gloves' | 'back';

export const EQUIPMENT_SLOTS: EquipmentSlot[] = [
  'rightHand', 'leftHand', 'head', 'chest', 'legs', 'boots', 'gloves', 'back',
];

export type HeroAnimationState = 'idle' | 'walk' | 'run' | 'attack';

export type ActId = 'act1-forest' | 'act2-crypt';

// Per-act look + set dressing. The engine applies palette/fog/lighting and
// calls buildProps to fill the world from the shared model library.
export interface ActSceneConfig {
  id: ActId;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  groundColor: number;
  hemisphereSkyColor: number;
  hemisphereGroundColor: number;
  hemisphereIntensity: number;
  moonlightColor: number;
  moonlightIntensity: number;
  buildProps: (world: import('three').Group) => void;
}

// Skills the hero rig can animate; definitions/cooldowns live in
// src/data/skills.ts, the engine triggers them by id.
export type HeroSkillId = 'slash-combo' | 'whirlwind' | 'dash-strike' | 'ember-slam';

// Branching combo animations: every sequence has its OWN animation.
export type ComboAnimId =
  | 'diag-cut'
  | 'backhand'
  | 'overhead-finisher'
  | 'rising-launcher'
  | 'cross-slash'
  | 'spin-slash'
  | 'overhead-crush'
  | 'heavy-cleave'
  | 'piercing-thrust'
  | 'sweep-knockdown'
  | 'cyclone-slash'
  | 'twin-crush'
  | 'sky-launcher'
  | 'ember-executioner';
