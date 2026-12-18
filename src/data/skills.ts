import type { HeroSkillId } from '../game/types';

// Data-driven skill definitions. The engine enforces cooldowns from
// here; the hero rig owns the animation for each skill id.
export interface SkillDefinition {
  id: HeroSkillId;
  name: string;
  cooldownSeconds: number;
  durationSeconds: number;
  damageMultiplier: number;
  radiusMeters: number;
  // Poise damage toward flinch/stagger (boss meter in game/ai.ts).
  poiseDamage: number;
  description: string;
}

export const SKILLS: SkillDefinition[] = [
  {
    id: 'slash-combo',
    name: 'Threefold Slash',
    cooldownSeconds: 0,
    durationSeconds: 1.26,
    damageMultiplier: 1.25,
    radiusMeters: 2,
    poiseDamage: 95,
    description: 'Diagonal cut, backhand return, overhead finisher.',
  },
  {
    id: 'whirlwind',
    name: 'Whirlwind',
    cooldownSeconds: 5,
    durationSeconds: 1.1,
    damageMultiplier: 1.9,
    radiusMeters: 2.8,
    poiseDamage: 120,
    description: 'Spin with blade extended, striking everything around.',
  },
  {
    id: 'dash-strike',
    name: 'Dash Strike',
    cooldownSeconds: 3,
    durationSeconds: 0.65,
    damageMultiplier: 1.8,
    radiusMeters: 2,
    poiseDamage: 140,
    description: 'Lunge through the enemy with a passing cut.',
  },
  {
    id: 'ember-slam',
    name: 'Ember Slam',
    cooldownSeconds: 8,
    durationSeconds: 1.2,
    damageMultiplier: 3.2,
    radiusMeters: 3.6,
    poiseDamage: 240,
    description: 'Leap and drive the ember blade into the ground.',
  },
];

export function skillById(skillId: HeroSkillId): SkillDefinition | undefined {
  return SKILLS.find((skill) => skill.id === skillId);
}
