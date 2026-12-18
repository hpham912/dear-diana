// Boss finishing moves + enemy executions. Data-driven: each captain /
// lieutenant has a signature finisher; the hero rig plays the matching
// animation style, the engine adds slow-mo + camera push.
//
// Flow: boss HP crosses finisherThreshold -> boss kneels, finisher
// prompt shows -> attack input triggers the cinematic -> boss dies,
// loot/XP flow through the normal defeat path.

export type FinisherAnimStyle =
  | 'throat-slash'
  | 'belly-split'
  | 'disarm-execute'
  | 'lantern-shatter'
  | 'burn-bramble'
  | 'heart-pierce'
  | 'den-mother'
  | 'bell-silence'
  | 'stag-bow'
  | 'widow-pierce';

export interface FinisherDefinition {
  bossId: string;
  name: string;
  description: string;
  animStyle: FinisherAnimStyle;
  // Health fraction at which the boss becomes finisher-ready.
  healthThreshold: number;
  durationSeconds: number;
  // Engine juice: time scale during the cinematic + camera push amount.
  slowMoScale: number;
  cameraPushMeters: number;
}

export const BOSS_FINISHERS: FinisherDefinition[] = [
  {
    bossId: 'kiba-alpha',
    name: 'Throat Slash',
    description: 'Renjiro sidesteps the last lunge and opens Kiba\'s throat mid-air.',
    animStyle: 'throat-slash',
    healthThreshold: 0.08,
    durationSeconds: 1.5,
    slowMoScale: 0.3,
    cameraPushMeters: 3.5,
  },
  {
    bossId: 'goro-bellkeeper',
    name: 'Belly Split',
    description: 'Ducking under the club, Renjiro splits Goro\'s belly; the drowned bell tolls once as he falls.',
    animStyle: 'belly-split',
    healthThreshold: 0.08,
    durationSeconds: 1.7,
    slowMoScale: 0.3,
    cameraPushMeters: 3.5,
  },
  {
    bossId: 'captain-daigo',
    name: 'Disarm & Execute',
    description: 'Blade knocked from his hand, Daigo kneels — Renjiro gives a deserter a soldier\'s death.',
    animStyle: 'disarm-execute',
    healthThreshold: 0.08,
    durationSeconds: 1.8,
    slowMoScale: 0.25,
    cameraPushMeters: 4,
  },
  {
    bossId: 'hina-lantern-witch',
    name: 'Lantern Shatter',
    description: 'Renjiro leaps and shatters her lantern staff; the stolen flames rush home to the shrine.',
    animStyle: 'lantern-shatter',
    healthThreshold: 0.08,
    durationSeconds: 1.6,
    slowMoScale: 0.3,
    cameraPushMeters: 3.5,
  },
  {
    bossId: 'gantetsu-oni-chief',
    name: 'Burn the Bramble',
    description: 'Ember blade driven into the thorn armor — the whole gate-growth catches and burns away.',
    animStyle: 'burn-bramble',
    healthThreshold: 0.08,
    durationSeconds: 1.9,
    slowMoScale: 0.28,
    cameraPushMeters: 4,
  },
  {
    bossId: 'mother-of-fangs',
    name: 'Den Mother\'s End',
    description: 'She lunges for her pups one last time; Renjiro steps inside the bite and ends it cleanly.',
    animStyle: 'den-mother',
    healthThreshold: 0.08,
    durationSeconds: 1.6,
    slowMoScale: 0.3,
    cameraPushMeters: 3.5,
  },
  {
    bossId: 'bell-warden',
    name: 'Silence the Bell',
    description: 'Katana through the crack in his chest bell — the last toll rolls across the terraces and stops.',
    animStyle: 'bell-silence',
    healthThreshold: 0.08,
    durationSeconds: 1.9,
    slowMoScale: 0.26,
    cameraPushMeters: 4,
  },
  {
    bossId: 'white-stag-revenant',
    name: 'The Stag Bows',
    description: 'He lowers the great antlers, almost bowing. Renjiro gives the old spirit a clean death.',
    animStyle: 'stag-bow',
    healthThreshold: 0.08,
    durationSeconds: 1.7,
    slowMoScale: 0.28,
    cameraPushMeters: 4,
  },
  {
    bossId: 'widow-of-the-cellar',
    name: 'Widow\'s Pierce',
    description: 'Up over the fangs, blade down through the hourglass mark. The cellar silk goes still.',
    animStyle: 'widow-pierce',
    healthThreshold: 0.08,
    durationSeconds: 1.8,
    slowMoScale: 0.28,
    cameraPushMeters: 4,
  },
  {
    bossId: 'elderroot',
    name: 'Heart Pierce',
    description: 'Up the root arm, katana through the exposed heart. The valley exhales for the first time in a month.',
    animStyle: 'heart-pierce',
    healthThreshold: 0.06,
    durationSeconds: 2.2,
    slowMoScale: 0.22,
    cameraPushMeters: 5,
  },
];

export function finisherForBoss(bossId: string): FinisherDefinition | undefined {
  return BOSS_FINISHERS.find((finisher) => finisher.bossId === bossId);
}

// Quick executions on normal enemies: poise-broken (flinching) or low
// HP enemies can be executed — fast brutal kill, bonus XP/loot chance,
// brief invulnerability so diving in feels safe and satisfying.
export interface ExecutionDefinition {
  enemyId: string;
  name: string;
  animStyle: FinisherAnimStyle;
  bonusExperienceMultiplier: number;
  bonusLootChance: number;
  invulnerabilitySeconds: number;
}

export const EXECUTION_RULES = {
  // Executable at/below this health fraction, or while staggered.
  healthThreshold: 0.25,
  promptRangeMeters: 3.2,
  durationSeconds: 0.65,
} as const;

export const ENEMY_EXECUTIONS: ExecutionDefinition[] = [
  {
    enemyId: 'gaunt-wolf',
    name: 'Throat Cut',
    animStyle: 'throat-slash',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.25,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'oni-imp',
    name: 'Gut Split',
    animStyle: 'belly-split',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.3,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'hooded-bandit',
    name: 'Silent Execute',
    animStyle: 'disarm-execute',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.3,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'drowned-farmer',
    name: 'Heart Pierce',
    animStyle: 'heart-pierce',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.25,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'wolf-pup-swarm',
    name: 'Scatter the Litter',
    animStyle: 'throat-slash',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.2,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'marsh-spitter',
    name: 'Throat Sac Pierce',
    animStyle: 'heart-pierce',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.3,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'deserter-ashigaru',
    name: 'Disarm & Execute',
    animStyle: 'disarm-execute',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.3,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'tower-archer',
    name: 'Silent Execute',
    animStyle: 'disarm-execute',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.3,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'lantern-wisp',
    name: 'Snuff the Flame',
    animStyle: 'lantern-shatter',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.3,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'shrine-acolyte',
    name: 'Talisman Cut',
    animStyle: 'disarm-execute',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.3,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'oni-brute',
    name: 'Gut Split',
    animStyle: 'belly-split',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.35,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'thorn-hound',
    name: 'Throat Cut',
    animStyle: 'throat-slash',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.3,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'root-spawn',
    name: 'Heartwood Pierce',
    animStyle: 'heart-pierce',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.3,
    invulnerabilitySeconds: 0.8,
  },
  {
    enemyId: 'cellar-spiderling',
    name: 'Pin & Pierce',
    animStyle: 'heart-pierce',
    bonusExperienceMultiplier: 1.5,
    bonusLootChance: 0.2,
    invulnerabilitySeconds: 0.8,
  },
];

export function executionForEnemy(enemyId: string): ExecutionDefinition {
  return (
    ENEMY_EXECUTIONS.find((execution) => execution.enemyId === enemyId) ?? {
      enemyId,
      name: 'Execute',
      animStyle: 'throat-slash' as FinisherAnimStyle,
      bonusExperienceMultiplier: 1.5,
      bonusLootChance: 0.25,
      invulnerabilitySeconds: 0.8,
    }
  );
}
