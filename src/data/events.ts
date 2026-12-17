// Common random-event system — reusable across acts, like a shared
// component: ONE framework (templates + consequence types + state store),
// MANY content variants. An event is never hard-coded per act; acts only
// supply variant content (actors, dialogue, rewards, skins).
//
// Template  = trigger + choice archetypes + allowed consequence types.
// Variant   = concrete content for a template in an act/zone:
//             bear cub (Act 1) vs puppy (village) for rescue-animal,
//             lost child vs lost elder for lost-person, merchant cart vs
//             tax collector for ambush, deliver-katana vs carry-ashes
//             for dying-warrior, etc.
// Consequences persist in the consequence store (game/consequences.ts):
// reputation, NPC alive/dead, shop prices, allies, secret-boss unlocks.

export type EventTemplateId =
  | 'rescue-animal'
  | 'lost-person'
  | 'ambush'
  | 'dying-warrior'
  | 'shrine-offering'
  | 'stranded-merchant'
  | 'possessed-villager'
  | 'cursed-treasure';

export type EventTriggerKind = 'zone-enter' | 'proximity' | 'random-encounter' | 'interact';

export interface EventTrigger {
  kind: EventTriggerKind;
  // Chance to fire when the trigger condition is met (0-1).
  chance: number;
  // Zones that must pass before this template can fire again.
  cooldownZones: number;
  minLevel: number;
}

// Choice archetypes every variant maps its concrete choices onto.
// The UI/logic only ever sees archetypes + consequences; flavor text
// is variant content.
export type ChoiceArchetype = 'help' | 'ignore' | 'exploit' | 'fight' | 'mercy' | 'greed';

export type FactionId = 'emberfall-village' | 'shrine-keepers' | 'deserters' | 'merchants' | 'spirits';

export type NpcState = 'alive' | 'dead' | 'rescued' | 'hostile' | 'allied' | 'missing';

// --- Consequences: the only ways an event may change the world. ---
export type Consequence =
  | { type: 'reputation'; faction: FactionId; delta: number }
  | { type: 'npc-state'; npcId: string; state: NpcState }
  | { type: 'price-modifier'; faction: FactionId; percentDelta: number }
  | { type: 'ally'; allyId: string; name: string }
  | { type: 'secret-boss-unlock'; bossId: string }
  | { type: 'flag'; flag: string; value: boolean | number | string }
  | { type: 'gold'; amount: number }
  | { type: 'experience'; amount: number }
  | { type: 'potions'; amount: number }
  | { type: 'loot'; source: 'trash' | 'elite' | 'destructible'; itemLevelBonus: number }
  | { type: 'spawn-ambush'; enemyId: string; count: number }
  | { type: 'heal-percent'; percent: number }
  | { type: 'damage-percent'; percent: number };

export interface EventChoice {
  id: string;
  archetype: ChoiceArchetype;
  label: string;
  description: string;
  // Optional gate: flag must equal value for the choice to be offered.
  requiresFlag?: { flag: string; value: boolean | number | string };
  consequences: Consequence[];
  outcomeText: string;
}

export interface EventActor {
  role: string;
  name: string;
  // Model key in the shared library (built later per actor type).
  modelKey: string;
}

export interface EventVariant {
  id: string;
  templateId: EventTemplateId;
  // Act skin: 'act1' | 'act2' | 'any'. Same template, different content.
  act: string;
  zoneIds: string[];
  weight: number;
  title: string;
  actors: EventActor[];
  // Opening dialogue / narration lines shown when the event spawns.
  dialogue: string[];
  choices: EventChoice[];
  // One-shot story events set a flag and never repeat; repeatable
  // variants can fire again after the template cooldown.
  repeatable: boolean;
}

export interface EventTemplate {
  id: EventTemplateId;
  name: string;
  description: string;
  trigger: EventTrigger;
  choiceArchetypes: ChoiceArchetype[];
}

export const EVENT_TEMPLATES: EventTemplate[] = [
  {
    id: 'rescue-animal',
    name: 'Rescue the Animal',
    description: 'A trapped or wounded animal; free it, leave it, or exploit it.',
    trigger: { kind: 'proximity', chance: 0.5, cooldownZones: 2, minLevel: 1 },
    choiceArchetypes: ['help', 'ignore', 'exploit'],
  },
  {
    id: 'lost-person',
    name: 'Lost Person',
    description: 'Someone lost in the dark; guide them home or leave them to it.',
    trigger: { kind: 'random-encounter', chance: 0.4, cooldownZones: 2, minLevel: 1 },
    choiceArchetypes: ['help', 'ignore', 'exploit'],
  },
  {
    id: 'ambush',
    name: 'Ambush on the Road',
    description: 'Travelers under attack; defend them, join the attackers, or walk away.',
    trigger: { kind: 'zone-enter', chance: 0.45, cooldownZones: 2, minLevel: 2 },
    choiceArchetypes: ['fight', 'exploit', 'ignore'],
  },
  {
    id: 'dying-warrior',
    name: 'The Dying Warrior',
    description: 'A mortally wounded warrior begs a last request; honor it or take his gear.',
    trigger: { kind: 'proximity', chance: 0.35, cooldownZones: 3, minLevel: 2 },
    choiceArchetypes: ['help', 'greed', 'mercy'],
  },
  {
    id: 'shrine-offering',
    name: 'Shrine Offering',
    description: 'A roadside shrine with offerings; pray, offer gold, or steal.',
    trigger: { kind: 'interact', chance: 1, cooldownZones: 1, minLevel: 1 },
    choiceArchetypes: ['help', 'greed', 'ignore'],
  },
  {
    id: 'stranded-merchant',
    name: 'Stranded Merchant',
    description: 'A merchant stuck on the road; help, trade at a premium, or rob him.',
    trigger: { kind: 'random-encounter', chance: 0.4, cooldownZones: 2, minLevel: 2 },
    choiceArchetypes: ['help', 'exploit', 'ignore'],
  },
  {
    id: 'possessed-villager',
    name: 'Possessed Villager',
    description: 'Corruption wears a villager\'s face; exorcise, kill, or flee.',
    trigger: { kind: 'zone-enter', chance: 0.3, cooldownZones: 3, minLevel: 4 },
    choiceArchetypes: ['mercy', 'fight', 'ignore'],
  },
  {
    id: 'cursed-treasure',
    name: 'Cursed Treasure',
    description: 'A tempting cache that may be trapped or cursed; open, disarm, or leave.',
    trigger: { kind: 'interact', chance: 0.6, cooldownZones: 2, minLevel: 3 },
    choiceArchetypes: ['greed', 'help', 'ignore'],
  },
];

export function templateById(templateId: EventTemplateId): EventTemplate {
  const found = EVENT_TEMPLATES.find((template) => template.id === templateId);
  if (!found) {
    throw new Error(`Unknown event template: ${templateId}`);
  }
  return found;
}

// --- Variants: content skins per template/act. Add rows, not logic. ---
export const EVENT_VARIANTS: EventVariant[] = [
  // 1. Rescue animal -------------------------------------------------
  {
    id: 'rescue-bear-cub',
    templateId: 'rescue-animal',
    act: 'act1',
    zoneIds: ['bamboo-thicket', 'village-outskirts', 'howling-hollow'],
    weight: 10,
    title: 'The Trapped Cub',
    actors: [{ role: 'animal', name: 'Bear Cub', modelKey: 'animal-bear-cub' }],
    dialogue: [
      'A bear cub whimpers in a rusted hunter\'s trap, paw bloodied.',
      'Somewhere in the fog, its mother is calling.',
    ],
    choices: [
      {
        id: 'free-cub',
        archetype: 'help',
        label: 'Pry the trap open',
        description: 'Free the cub and bandage its paw.',
        consequences: [
          { type: 'flag', flag: 'cub-rescued', value: true },
          { type: 'reputation', faction: 'spirits', delta: 10 },
          { type: 'experience', amount: 120 },
          { type: 'ally', allyId: 'mother-bear', name: 'Mother Bear (grove ally)' },
        ],
        outcomeText: 'The cub limps into the fog. A huge shadow watches you — then turns away. The grove remembers.',
      },
      {
        id: 'leave-cub',
        archetype: 'ignore',
        label: 'Leave it',
        description: 'Not your problem. The fog takes the sound.',
        consequences: [{ type: 'flag', flag: 'cub-abandoned', value: true }],
        outcomeText: 'The whimpering fades behind you.',
      },
      {
        id: 'kill-cub',
        archetype: 'exploit',
        label: 'Kill it for its pelt',
        description: 'A cub pelt fetches good gold in the village.',
        consequences: [
          { type: 'gold', amount: 90 },
          { type: 'reputation', faction: 'spirits', delta: -20 },
          { type: 'flag', flag: 'cub-killed', value: true },
          { type: 'spawn-ambush', enemyId: 'mother-bear', count: 1 },
        ],
        outcomeText: 'The mother arrives before the pelt is even off. Fight!',
      },
    ],
    repeatable: false,
  },
  {
    id: 'rescue-puppy',
    templateId: 'rescue-animal',
    act: 'act1',
    zoneIds: ['emberfall-village', 'village-outskirts'],
    weight: 8,
    title: 'Puppy in the Well',
    actors: [{ role: 'animal', name: 'Village Puppy', modelKey: 'animal-puppy' }],
    dialogue: ['A puppy yips from the bottom of the old well, paddling in black water.'],
    choices: [
      {
        id: 'save-puppy',
        archetype: 'help',
        label: 'Climb down and save it',
        description: 'Cold water, sharp stones, one very grateful puppy.',
        consequences: [
          { type: 'reputation', faction: 'emberfall-village', delta: 12 },
          { type: 'experience', amount: 80 },
          { type: 'ally', allyId: 'village-puppy', name: 'Mochi the Puppy (village mascot)' },
          { type: 'flag', flag: 'puppy-rescued', value: true },
        ],
        outcomeText: 'The village children name him Mochi. He follows you whenever you return.',
      },
      {
        id: 'leave-puppy',
        archetype: 'ignore',
        label: 'Someone else will come',
        description: 'Walk away from the well.',
        consequences: [
          { type: 'reputation', faction: 'emberfall-village', delta: -8 },
          { type: 'npc-state', npcId: 'village-puppy', state: 'dead' },
        ],
        outcomeText: 'By morning the well is silent. The village knows.',
      },
    ],
    repeatable: false,
  },
  {
    id: 'rescue-fox-spirit',
    templateId: 'rescue-animal',
    act: 'act2',
    zoneIds: ['act2-crypt'],
    weight: 6,
    title: 'The Bound Fox',
    actors: [{ role: 'animal', name: 'Fox Spirit', modelKey: 'animal-fox-spirit' }],
    dialogue: ['A white fox is chained to a tomb pillar with prayer ropes, eyes too intelligent.'],
    choices: [
      {
        id: 'free-fox',
        archetype: 'help',
        label: 'Cut the prayer ropes',
        description: 'Whatever bound it had reasons. Free it anyway.',
        consequences: [
          { type: 'reputation', faction: 'spirits', delta: 15 },
          { type: 'secret-boss-unlock', bossId: 'white-stag-revenant' },
          { type: 'experience', amount: 200 },
        ],
        outcomeText: 'The fox bows — actually bows — and vanishes toward the moonlit clearing.',
      },
      {
        id: 'leave-fox',
        archetype: 'ignore',
        label: 'Leave the seal intact',
        description: 'Some doors stay shut.',
        consequences: [{ type: 'flag', flag: 'fox-left-bound', value: true }],
        outcomeText: 'Its eyes follow you into the dark.',
      },
    ],
    repeatable: false,
  },

  // 2. Lost person ---------------------------------------------------
  {
    id: 'lost-child',
    templateId: 'lost-person',
    act: 'act1',
    zoneIds: ['bamboo-thicket', 'village-outskirts', 'howling-hollow'],
    weight: 10,
    title: 'Lost Child',
    actors: [{ role: 'lost', name: 'Diana, age 7', modelKey: 'npc-child' }],
    dialogue: [
      '"I was chasing fireflies. Now the trees all look the same."',
      'Diana clutches a wooden horse and tries not to cry.',
    ],
    choices: [
      {
        id: 'guide-child-home',
        archetype: 'help',
        label: 'Guide her home',
        description: 'Escort Diana back to Emberfall Village (wolves may follow).',
        consequences: [
          { type: 'npc-state', npcId: 'mei', state: 'rescued' },
          { type: 'reputation', faction: 'emberfall-village', delta: 15 },
          { type: 'price-modifier', faction: 'emberfall-village', percentDelta: -10 },
          { type: 'experience', amount: 150 },
          { type: 'flag', flag: 'mei-rescued', value: true },
        ],
        outcomeText: 'Her mother presses a charm into your hand. Village prices drop for you.',
      },
      {
        id: 'point-child-home',
        archetype: 'ignore',
        label: 'Point toward the village',
        description: '"That way. Run."',
        consequences: [
          { type: 'flag', flag: 'mei-sent-alone', value: true },
          { type: 'reputation', faction: 'emberfall-village', delta: -5 },
        ],
        outcomeText: 'Small footsteps, running. You never learn if they arrived.',
      },
    ],
    repeatable: false,
  },
  {
    id: 'lost-elder',
    templateId: 'lost-person',
    act: 'act1',
    zoneIds: ['drowned-terraces', 'shrine-of-fallen-lanterns'],
    weight: 8,
    title: 'The Wandering Elder',
    actors: [{ role: 'lost', name: 'Old Man Jiro', modelKey: 'npc-elder' }],
    dialogue: [
      '"The terraces were dry when I was young. Which way is the shrine, warrior?"',
      'Jiro\'s eyes are milk-white. He has been walking in circles for days.',
    ],
    choices: [
      {
        id: 'guide-elder',
        archetype: 'help',
        label: 'Walk him to the shrine',
        description: 'Slow going, but he knows old stories — and old secrets.',
        consequences: [
          { type: 'npc-state', npcId: 'jiro', state: 'rescued' },
          { type: 'reputation', faction: 'shrine-keepers', delta: 12 },
          { type: 'experience', amount: 180 },
          { type: 'flag', flag: 'jiro-knows-bell-order', value: true },
          { type: 'secret-boss-unlock', bossId: 'bell-warden' },
        ],
        outcomeText: 'On the walk he hums the bell order: small, large, medium. The sunken shrine makes sense now.',
      },
      {
        id: 'rob-elder',
        archetype: 'exploit',
        label: 'Take his offering pouch',
        description: 'He cannot see you do it. Probably.',
        consequences: [
          { type: 'gold', amount: 140 },
          { type: 'reputation', faction: 'shrine-keepers', delta: -15 },
          { type: 'reputation', faction: 'spirits', delta: -10 },
          { type: 'flag', flag: 'robbed-jiro', value: true },
        ],
        outcomeText: '"Ah," he says to the empty air. "So that is the kind of warrior you are."',
      },
      {
        id: 'leave-elder',
        archetype: 'ignore',
        label: 'Leave him to his circles',
        description: 'The fog closes behind you.',
        consequences: [{ type: 'npc-state', npcId: 'jiro', state: 'missing' }],
        outcomeText: 'His humming fades into the mist.',
      },
    ],
    repeatable: false,
  },
  {
    id: 'lost-pilgrim',
    templateId: 'lost-person',
    act: 'act2',
    zoneIds: ['act2-crypt'],
    weight: 6,
    title: 'Pilgrim in the Tomb',
    actors: [{ role: 'lost', name: 'Sister Aoi', modelKey: 'npc-pilgrim' }],
    dialogue: ['"I came to pray for my brother. The stairs down were easy. There are no stairs up."'],
    choices: [
      {
        id: 'guide-pilgrim',
        archetype: 'help',
        label: 'Lead her out',
        description: 'Back through the dark, together.',
        consequences: [
          { type: 'npc-state', npcId: 'aoi', state: 'rescued' },
          { type: 'reputation', faction: 'shrine-keepers', delta: 15 },
          { type: 'heal-percent', percent: 50 },
          { type: 'experience', amount: 220 },
        ],
        outcomeText: 'At the entrance she blesses your blade. Wounds close like petals.',
      },
      {
        id: 'leave-pilgrim',
        archetype: 'ignore',
        label: 'The tomb keeps its own',
        description: 'Walk deeper alone.',
        consequences: [{ type: 'npc-state', npcId: 'aoi', state: 'dead' }],
        outcomeText: 'Her prayer continues behind you, thinner and thinner.',
      },
    ],
    repeatable: false,
  },

  // 3. Ambush --------------------------------------------------------
  {
    id: 'ambush-merchant-cart',
    templateId: 'ambush',
    act: 'act1',
    zoneIds: ['bamboo-thicket', 'village-outskirts', 'howling-hollow'],
    weight: 10,
    title: 'Ambush: Merchant Cart',
    actors: [
      { role: 'victim', name: 'Merchant Daichi', modelKey: 'npc-merchant' },
      { role: 'attacker', name: 'Hooded Bandits', modelKey: 'enemy-bandit' },
    ],
    dialogue: [
      'A cart wheel in the mud, crates split open, bandits circling.',
      '"Warrior! My whole stock — please!"',
    ],
    choices: [
      {
        id: 'defend-cart',
        archetype: 'fight',
        label: 'Defend the cart',
        description: 'Drive off the bandits (combat).',
        consequences: [
          { type: 'spawn-ambush', enemyId: 'hooded-bandit', count: 3 },
          { type: 'npc-state', npcId: 'daichi', state: 'alive' },
          { type: 'reputation', faction: 'merchants', delta: 15 },
          { type: 'price-modifier', faction: 'merchants', percentDelta: -15 },
          { type: 'gold', amount: 120 },
          { type: 'experience', amount: 200 },
        ],
        outcomeText: 'Daichi bows until his forehead touches mud. "For you, friend prices. Forever."',
      },
      {
        id: 'join-bandits',
        archetype: 'exploit',
        label: 'Take a cut instead',
        description: 'Help yourself to the stock while they work.',
        consequences: [
          { type: 'gold', amount: 300 },
          { type: 'loot', source: 'elite', itemLevelBonus: 1 },
          { type: 'npc-state', npcId: 'daichi', state: 'dead' },
          { type: 'reputation', faction: 'merchants', delta: -25 },
          { type: 'price-modifier', faction: 'merchants', percentDelta: 20 },
        ],
        outcomeText: 'Rich, and remembered. Merchants will charge you for it.',
      },
      {
        id: 'walk-past-cart',
        archetype: 'ignore',
        label: 'Walk past',
        description: 'Not your cart, not your fight.',
        consequences: [
          { type: 'npc-state', npcId: 'daichi', state: 'dead' },
          { type: 'reputation', faction: 'merchants', delta: -10 },
        ],
        outcomeText: 'The shouting stops eventually.',
      },
    ],
    repeatable: true,
  },
  {
    id: 'ambush-pilgrim-family',
    templateId: 'ambush',
    act: 'act1',
    zoneIds: ['shrine-of-fallen-lanterns', 'drowned-terraces'],
    weight: 8,
    title: 'Ambush: Pilgrim Family',
    actors: [
      { role: 'victim', name: 'Pilgrim Family', modelKey: 'npc-pilgrim-family' },
      { role: 'attacker', name: 'Oni Imps', modelKey: 'enemy-oni-imp' },
    ],
    dialogue: ['A family shields their lanterns as oni imps dart between the stones.'],
    choices: [
      {
        id: 'defend-pilgrims',
        archetype: 'fight',
        label: 'Stand between them',
        description: 'Fight the imps off.',
        consequences: [
          { type: 'spawn-ambush', enemyId: 'oni-imp', count: 4 },
          { type: 'reputation', faction: 'shrine-keepers', delta: 15 },
          { type: 'potions', amount: 2 },
          { type: 'experience', amount: 220 },
          { type: 'flag', flag: 'pilgrims-saved', value: true },
        ],
        outcomeText: 'They relight the shrine lanterns for you. The path feels warmer.',
      },
      {
        id: 'leave-pilgrims',
        archetype: 'ignore',
        label: 'The shrine will provide',
        description: 'Or it won\'t.',
        consequences: [
          { type: 'reputation', faction: 'shrine-keepers', delta: -12 },
          { type: 'flag', flag: 'pilgrims-abandoned', value: true },
        ],
        outcomeText: 'Lanterns go out behind you, one by one.',
      },
    ],
    repeatable: true,
  },
  {
    id: 'ambush-tax-collector',
    templateId: 'ambush',
    act: 'act1',
    zoneIds: ['ashigaru-watchtower', 'bramble-gate'],
    weight: 7,
    title: 'Ambush: Tax Collector',
    actors: [
      { role: 'victim', name: 'Tax Collector Mori', modelKey: 'npc-tax-collector' },
      { role: 'attacker', name: 'Deserter Ashigaru', modelKey: 'enemy-ashigaru' },
    ],
    dialogue: [
      'Deserters have the warlord\'s tax collector at spearpoint over his strongbox.',
      '"You! You look like law. Help me and the warlord will hear of it!"',
    ],
    choices: [
      {
        id: 'defend-collector',
        archetype: 'fight',
        label: 'Defend the collector',
        description: 'The warlord\'s gratitude is worth something. Probably.',
        consequences: [
          { type: 'spawn-ambush', enemyId: 'deserter-ashigaru', count: 3 },
          { type: 'gold', amount: 200 },
          { type: 'reputation', faction: 'deserters', delta: -15 },
          { type: 'flag', flag: 'collector-saved', value: true },
          { type: 'experience', amount: 240 },
        ],
        outcomeText: 'Mori counts his coins twice, then pays you once.',
      },
      {
        id: 'help-deserters',
        archetype: 'exploit',
        label: 'Help the deserters',
        description: 'The valley\'s taxes built the tomb. Take your share back.',
        consequences: [
          { type: 'gold', amount: 420 },
          { type: 'npc-state', npcId: 'mori', state: 'dead' },
          { type: 'reputation', faction: 'deserters', delta: 15 },
          { type: 'reputation', faction: 'emberfall-village', delta: 10 },
          { type: 'ally', allyId: 'deserter-band', name: 'Deserter Band (pass allies)' },
        ],
        outcomeText: 'The deserters salute you with stolen sake. The pass is yours now.',
      },
      {
        id: 'watch-collector',
        archetype: 'ignore',
        label: 'Watch',
        description: 'Let the valley settle its own accounts.',
        consequences: [{ type: 'npc-state', npcId: 'mori', state: 'dead' }],
        outcomeText: 'It settles quickly.',
      },
    ],
    repeatable: false,
  },
  {
    id: 'ambush-wounded-patrol',
    templateId: 'ambush',
    act: 'act2',
    zoneIds: ['act2-crypt'],
    weight: 6,
    title: 'Ambush: Wounded Patrol',
    actors: [
      { role: 'victim', name: 'Village Patrol', modelKey: 'npc-patrol' },
      { role: 'attacker', name: 'Skeleton Samurai', modelKey: 'enemy-skeleton' },
    ],
    dialogue: ['A village patrol, already bleeding, backs against a tomb door as skeletons advance.'],
    choices: [
      {
        id: 'defend-patrol',
        archetype: 'fight',
        label: 'Join the shield line',
        description: 'Fight beside them.',
        consequences: [
          { type: 'spawn-ambush', enemyId: 'skeleton-samurai', count: 4 },
          { type: 'reputation', faction: 'emberfall-village', delta: 15 },
          { type: 'ally', allyId: 'village-patrol', name: 'Village Patrol (tomb allies)' },
          { type: 'experience', amount: 300 },
        ],
        outcomeText: 'The patrol captain clasps your arm. "Call, and we come."',
      },
      {
        id: 'leave-patrol',
        archetype: 'ignore',
        label: 'They knew the risk',
        description: 'Deeper into the tomb.',
        consequences: [
          { type: 'reputation', faction: 'emberfall-village', delta: -15 },
          { type: 'flag', flag: 'patrol-abandoned', value: true },
        ],
        outcomeText: 'Steel on bone echoes a long time.',
      },
    ],
    repeatable: true,
  },

  // 4. Dying warrior -------------------------------------------------
  {
    id: 'dying-deliver-katana',
    templateId: 'dying-warrior',
    act: 'act1',
    zoneIds: ['bamboo-thicket', 'ashigaru-watchtower'],
    weight: 10,
    title: 'The Dying Warrior',
    actors: [{ role: 'warrior', name: 'Old Swordsman Gen', modelKey: 'npc-dying-warrior' }],
    dialogue: [
      '"My son... in Emberfall. He thinks I ran from the war."',
      'Gen presses his katana into your hands with the last of his strength.',
      '"Give him this. Tell him his father died facing the dark."',
    ],
    choices: [
      {
        id: 'accept-katana',
        archetype: 'help',
        label: 'Accept the katana',
        description: 'Deliver it to his son in Emberfall Village.',
        consequences: [
          { type: 'flag', flag: 'gen-katana-quest', value: 'active' },
          { type: 'npc-state', npcId: 'gen', state: 'dead' },
          { type: 'experience', amount: 100 },
        ],
        outcomeText: 'He dies smiling at something past your shoulder. The katana is heavier than steel.',
      },
      {
        id: 'keep-katana',
        archetype: 'greed',
        label: 'Keep the katana',
        description: 'It is a fine blade. The son will never know.',
        consequences: [
          { type: 'loot', source: 'elite', itemLevelBonus: 2 },
          { type: 'flag', flag: 'gen-katana-stolen', value: true },
          { type: 'reputation', faction: 'spirits', delta: -15 },
        ],
        outcomeText: 'The blade feels cold in your hand, and stays cold.',
      },
      {
        id: 'mercy-gen',
        archetype: 'mercy',
        label: 'End his suffering',
        description: 'A clean death, warrior to warrior.',
        consequences: [
          { type: 'npc-state', npcId: 'gen', state: 'dead' },
          { type: 'flag', flag: 'gen-mercy', value: true },
          { type: 'experience', amount: 80 },
        ],
        outcomeText: '"Thank you," he whispers. The fog takes him gently.',
      },
    ],
    repeatable: false,
  },
  {
    id: 'dying-deliver-letter',
    templateId: 'dying-warrior',
    act: 'act1',
    zoneIds: ['drowned-terraces', 'village-outskirts'],
    weight: 8,
    title: 'A Letter Home',
    actors: [{ role: 'warrior', name: 'Ashigaru Taro', modelKey: 'npc-dying-warrior' }],
    dialogue: [
      '"My wife... the letter. I wrote it every night and never sent it."',
      'The paper is spotted with rain and worse.',
    ],
    choices: [
      {
        id: 'accept-letter',
        archetype: 'help',
        label: 'Deliver the letter',
        description: 'Find his wife in Emberfall Village.',
        consequences: [
          { type: 'flag', flag: 'taro-letter-quest', value: 'active' },
          { type: 'npc-state', npcId: 'taro', state: 'dead' },
          { type: 'experience', amount: 100 },
        ],
        outcomeText: 'He dies holding your sleeve, as if it were hers.',
      },
      {
        id: 'read-letter',
        archetype: 'greed',
        label: 'Read it, then decide',
        description: 'Private words. Yours now.',
        consequences: [
          { type: 'flag', flag: 'taro-letter-read', value: true },
          { type: 'flag', flag: 'taro-letter-quest', value: 'active' },
          { type: 'reputation', faction: 'spirits', delta: -5 },
        ],
        outcomeText: 'It is mostly about their garden. You deliver it anyway, heavier.',
      },
    ],
    repeatable: false,
  },
  {
    id: 'dying-carry-ashes',
    templateId: 'dying-warrior',
    act: 'act1',
    zoneIds: ['shrine-of-fallen-lanterns', 'bramble-gate'],
    weight: 7,
    title: 'Ashes for the Shrine',
    actors: [{ role: 'warrior', name: 'Shrine Guard Yae', modelKey: 'npc-dying-warrior' }],
    dialogue: [
      '"Burn me. Carry my ashes to the shrine lanterns."',
      '"Do not let the grove have my bones. It makes things from bones."',
    ],
    choices: [
      {
        id: 'carry-ashes',
        archetype: 'help',
        label: 'Burn and carry her ashes',
        description: 'To the Shrine of Fallen Lanterns.',
        consequences: [
          { type: 'flag', flag: 'yae-ashes-quest', value: 'active' },
          { type: 'reputation', faction: 'shrine-keepers', delta: 10 },
          { type: 'experience', amount: 140 },
        ],
        outcomeText: 'The pyre burns emerald at the edges. Something in the grove is disappointed.',
      },
      {
        id: 'leave-yae',
        archetype: 'ignore',
        label: 'Leave her',
        description: 'The grove will do what it does.',
        consequences: [
          { type: 'flag', flag: 'yae-left-for-grove', value: true },
          { type: 'spawn-ambush', enemyId: 'root-spawn', count: 3 },
        ],
        outcomeText: 'Roots are already reaching for her as you leave. They reach for you too.',
      },
    ],
    repeatable: false,
  },
  {
    id: 'dying-avenge-me',
    templateId: 'dying-warrior',
    act: 'act2',
    zoneIds: ['act2-crypt'],
    weight: 6,
    title: 'Avenge Me',
    actors: [{ role: 'warrior', name: 'Knight Ser Aldric', modelKey: 'npc-dying-knight' }],
    dialogue: [
      '"The warlord\'s champion did this. Promise me his head, and my shield is yours."',
    ],
    choices: [
      {
        id: 'accept-vengeance',
        archetype: 'help',
        label: 'Swear vengeance',
        description: 'Hunt the champion in the tomb (secret boss unlock).',
        consequences: [
          { type: 'flag', flag: 'aldric-vengeance-quest', value: 'active' },
          { type: 'secret-boss-unlock', bossId: 'bell-warden' },
          { type: 'experience', amount: 160 },
        ],
        outcomeText: 'His grip loosens. The oath settles on you like armor.',
      },
      {
        id: 'take-shield',
        archetype: 'greed',
        label: 'Take the shield, skip the oath',
        description: 'Dead men make no claims.',
        consequences: [
          { type: 'loot', source: 'elite', itemLevelBonus: 2 },
          { type: 'reputation', faction: 'spirits', delta: -12 },
          { type: 'flag', flag: 'aldric-shield-stolen', value: true },
        ],
        outcomeText: 'The shield is excellent. The dreams are not.',
      },
    ],
    repeatable: false,
  },

  // 5. Shrine offering ----------------------------------------------
  {
    id: 'shrine-roadside',
    templateId: 'shrine-offering',
    act: 'act1',
    zoneIds: ['bamboo-thicket', 'shrine-of-fallen-lanterns', 'village-outskirts'],
    weight: 10,
    title: 'Roadside Shrine',
    actors: [{ role: 'shrine', name: 'Moss Shrine', modelKey: 'prop-shrine' }],
    dialogue: ['A moss-covered shrine. Coins, a rice ball, and a child\'s wooden horse sit as offerings.'],
    choices: [
      {
        id: 'pray-shrine',
        archetype: 'help',
        label: 'Pray',
        description: 'A moment of quiet in the dark.',
        consequences: [
          { type: 'heal-percent', percent: 30 },
          { type: 'reputation', faction: 'spirits', delta: 5 },
        ],
        outcomeText: 'Warmth spreads from the stones. The fog thins, briefly.',
      },
      {
        id: 'offer-gold',
        archetype: 'help',
        label: 'Offer 50 gold',
        description: 'Leave more than you take.',
        consequences: [
          { type: 'gold', amount: -50 },
          { type: 'heal-percent', percent: 60 },
          { type: 'reputation', faction: 'shrine-keepers', delta: 8 },
          { type: 'flag', flag: 'shrine-blessed', value: true },
        ],
        outcomeText: 'A lantern you did not light is burning when you open your eyes.',
      },
      {
        id: 'steal-offerings',
        archetype: 'greed',
        label: 'Steal the offerings',
        description: 'Coins are coins.',
        consequences: [
          { type: 'gold', amount: 75 },
          { type: 'reputation', faction: 'spirits', delta: -18 },
          { type: 'flag', flag: 'shrine-robbed', value: true },
        ],
        outcomeText: 'The wooden horse\'s painted eyes seem to follow you.',
      },
    ],
    repeatable: true,
  },
  {
    id: 'shrine-tomb-altar',
    templateId: 'shrine-offering',
    act: 'act2',
    zoneIds: ['act2-crypt'],
    weight: 6,
    title: 'Tomb Altar',
    actors: [{ role: 'shrine', name: 'Warlord\'s Altar', modelKey: 'prop-altar' }],
    dialogue: ['An altar to the dead warlord, heaped with grave gold.'],
    choices: [
      {
        id: 'pray-altar',
        archetype: 'help',
        label: 'Pray for the dead',
        description: 'Even him.',
        consequences: [
          { type: 'heal-percent', percent: 40 },
          { type: 'reputation', faction: 'spirits', delta: 8 },
        ],
        outcomeText: 'Somewhere, something ancient approves of mercy.',
      },
      {
        id: 'loot-altar',
        archetype: 'greed',
        label: 'Take the grave gold',
        description: 'He has no use for it.',
        consequences: [
          { type: 'gold', amount: 350 },
          { type: 'spawn-ambush', enemyId: 'skeleton-samurai', count: 3 },
          { type: 'flag', flag: 'altar-robbed', value: true },
        ],
        outcomeText: 'The tomb objects. Loudly, with swords.',
      },
    ],
    repeatable: true,
  },

  // 6. Stranded merchant --------------------------------------------
  {
    id: 'merchant-broken-wheel',
    templateId: 'stranded-merchant',
    act: 'act1',
    zoneIds: ['village-outskirts', 'bamboo-thicket'],
    weight: 10,
    title: 'Broken Wheel',
    actors: [{ role: 'merchant', name: 'Peddler Sumi', modelKey: 'npc-merchant' }],
    dialogue: ['"Wheel\'s split, axle\'s cracked, and wolves can smell my dried fish. Help a peddler?"'],
    choices: [
      {
        id: 'fix-wheel',
        archetype: 'help',
        label: 'Help fix the cart',
        description: 'An hour of work, a friend for life.',
        consequences: [
          { type: 'reputation', faction: 'merchants', delta: 12 },
          { type: 'price-modifier', faction: 'merchants', percentDelta: -10 },
          { type: 'potions', amount: 2 },
          { type: 'experience', amount: 120 },
        ],
        outcomeText: 'Sumi pays in potions and gossip. Both valuable.',
      },
      {
        id: 'buy-premium',
        archetype: 'exploit',
        label: 'Buy her stock cheap',
        description: 'She cannot carry it. You can.',
        consequences: [
          { type: 'gold', amount: -80 },
          { type: 'loot', source: 'elite', itemLevelBonus: 0 },
          { type: 'reputation', faction: 'merchants', delta: -6 },
        ],
        outcomeText: 'A fair price, by the standards of a dark road.',
      },
      {
        id: 'leave-merchant',
        archetype: 'ignore',
        label: 'Leave her',
        description: 'The wolves will decide.',
        consequences: [{ type: 'npc-state', npcId: 'sumi', state: 'missing' }],
        outcomeText: 'Her cursing follows you a long way.',
      },
    ],
    repeatable: true,
  },
  {
    id: 'merchant-tomb-smuggler',
    templateId: 'stranded-merchant',
    act: 'act2',
    zoneIds: ['act2-crypt'],
    weight: 6,
    title: 'Tomb Smuggler',
    actors: [{ role: 'merchant', name: 'Smuggler Vex', modelKey: 'npc-smuggler' }],
    dialogue: ['"Lost my torch, found a customer. Grave goods, half price, no questions."'],
    choices: [
      {
        id: 'trade-smuggler',
        archetype: 'exploit',
        label: 'Trade',
        description: 'Buy something that was buried with someone.',
        consequences: [
          { type: 'gold', amount: -150 },
          { type: 'loot', source: 'elite', itemLevelBonus: 2 },
        ],
        outcomeText: 'Vex vanishes before you can ask about the smell.',
      },
      {
        id: 'report-smuggler',
        archetype: 'help',
        label: 'Drive him off',
        description: 'The dead keep their things.',
        consequences: [
          { type: 'reputation', faction: 'spirits', delta: 10 },
          { type: 'experience', amount: 150 },
        ],
        outcomeText: 'He flees, dropping a potion. The tomb feels quieter.',
      },
    ],
    repeatable: true,
  },

  // 7. Possessed villager -------------------------------------------
  {
    id: 'possessed-farmer',
    templateId: 'possessed-villager',
    act: 'act1',
    zoneIds: ['drowned-terraces', 'village-outskirts'],
    weight: 10,
    title: 'The Smiling Farmer',
    actors: [{ role: 'possessed', name: 'Farmer Den', modelKey: 'npc-farmer' }],
    dialogue: [
      'Den stands in the flooded terrace, smiling at nothing, roots growing from his sleeves.',
      '"The grove is kind," he says, in two voices. "Join the grove."',
    ],
    choices: [
      {
        id: 'exorcise-den',
        archetype: 'mercy',
        label: 'Exorcise him',
        description: 'Burn the roots out with ember and prayer (hard fight, he lives).',
        consequences: [
          { type: 'spawn-ambush', enemyId: 'root-spawn', count: 2 },
          { type: 'npc-state', npcId: 'den', state: 'rescued' },
          { type: 'reputation', faction: 'emberfall-village', delta: 15 },
          { type: 'experience', amount: 260 },
          { type: 'flag', flag: 'den-exorcised', value: true },
        ],
        outcomeText: 'Den collapses, himself again, weeping with relief.',
      },
      {
        id: 'kill-den',
        archetype: 'fight',
        label: 'Kill the vessel',
        description: 'Fast. Final. The village will hear of it.',
        consequences: [
          { type: 'npc-state', npcId: 'den', state: 'dead' },
          { type: 'reputation', faction: 'emberfall-village', delta: -12 },
          { type: 'loot', source: 'elite', itemLevelBonus: 1 },
          { type: 'experience', amount: 200 },
        ],
        outcomeText: 'The roots die with him. So does something in the village\'s trust.',
      },
      {
        id: 'flee-den',
        archetype: 'ignore',
        label: 'Back away slowly',
        description: 'Not today.',
        consequences: [{ type: 'flag', flag: 'den-left-possessed', value: true }],
        outcomeText: '"Join us," both voices call, long after he is out of sight.',
      },
    ],
    repeatable: false,
  },
  {
    id: 'possessed-acolyte',
    templateId: 'possessed-villager',
    act: 'act1',
    zoneIds: ['shrine-of-fallen-lanterns'],
    weight: 7,
    title: 'The Hollow Acolyte',
    actors: [{ role: 'possessed', name: 'Acolyte Rin', modelKey: 'npc-acolyte' }],
    dialogue: ['Rin tends lanterns that are already lit, humming a song with no words, eyes ember-bright.'],
    choices: [
      {
        id: 'exorcise-rin',
        archetype: 'mercy',
        label: 'Ring her back to herself',
        description: 'Use the shrine bell and her true name.',
        consequences: [
          { type: 'npc-state', npcId: 'rin', state: 'rescued' },
          { type: 'reputation', faction: 'shrine-keepers', delta: 18 },
          { type: 'ally', allyId: 'rin-acolyte', name: 'Rin the Acolyte (shrine ally)' },
          { type: 'experience', amount: 280 },
        ],
        outcomeText: 'Rin gasps awake. "Hina wears my face at night," she whispers. "Be ready."',
      },
      {
        id: 'kill-rin',
        archetype: 'fight',
        label: 'End it',
        description: 'Whatever wears her will not stop.',
        consequences: [
          { type: 'npc-state', npcId: 'rin', state: 'dead' },
          { type: 'reputation', faction: 'shrine-keepers', delta: -18 },
          { type: 'experience', amount: 220 },
        ],
        outcomeText: 'The lanterns all go out at once.',
      },
    ],
    repeatable: false,
  },

  // 8. Cursed treasure ----------------------------------------------
  {
    id: 'treasure-root-chest',
    templateId: 'cursed-treasure',
    act: 'act1',
    zoneIds: ['bramble-gate', 'bamboo-thicket'],
    weight: 10,
    title: 'Chest in the Roots',
    actors: [{ role: 'treasure', name: 'Root-Wrapped Chest', modelKey: 'prop-chest' }],
    dialogue: ['A chest grown over with black roots. Something inside shifts when you approach.'],
    choices: [
      {
        id: 'open-chest',
        archetype: 'greed',
        label: 'Rip it open',
        description: 'Roots, lid, consequences — all at once.',
        consequences: [
          { type: 'loot', source: 'elite', itemLevelBonus: 2 },
          { type: 'gold', amount: 180 },
          { type: 'damage-percent', percent: 15 },
          { type: 'spawn-ambush', enemyId: 'thorn-hound', count: 2 },
        ],
        outcomeText: 'Treasure, thorns, and teeth. A fair trade, barely.',
      },
      {
        id: 'burn-roots',
        archetype: 'help',
        label: 'Burn the roots first',
        description: 'Slow, careful, ember-lit work.',
        consequences: [
          { type: 'loot', source: 'elite', itemLevelBonus: 1 },
          { type: 'gold', amount: 120 },
          { type: 'experience', amount: 150 },
        ],
        outcomeText: 'The roots scream quietly and let go. Inside: clean loot.',
      },
      {
        id: 'leave-chest',
        archetype: 'ignore',
        label: 'Leave it growing',
        description: 'Some fruit is poison.',
        consequences: [{ type: 'flag', flag: 'root-chest-left', value: true }],
        outcomeText: 'The shifting inside settles, disappointed.',
      },
    ],
    repeatable: true,
  },
  {
    id: 'treasure-grave-cache',
    templateId: 'cursed-treasure',
    act: 'act2',
    zoneIds: ['act2-crypt'],
    weight: 6,
    title: 'Grave Cache',
    actors: [{ role: 'treasure', name: 'Sealed Sarcophagus', modelKey: 'prop-sarcophagus' }],
    dialogue: ['A sarcophagus sealed with prayer ropes and a warning in two languages.'],
    choices: [
      {
        id: 'open-sarcophagus',
        archetype: 'greed',
        label: 'Break the seal',
        description: 'Warnings are for other people.',
        consequences: [
          { type: 'loot', source: 'elite', itemLevelBonus: 3 },
          { type: 'gold', amount: 300 },
          { type: 'spawn-ambush', enemyId: 'skeleton-samurai', count: 3 },
          { type: 'flag', flag: 'sarcophagus-opened', value: true },
        ],
        outcomeText: 'Riches, and the previous owner\'s honor guard.',
      },
      {
        id: 'pray-sarcophagus',
        archetype: 'help',
        label: 'Pray and pass',
        description: 'Respect the seal.',
        consequences: [
          { type: 'heal-percent', percent: 40 },
          { type: 'reputation', faction: 'spirits', delta: 10 },
        ],
        outcomeText: 'The ropes relax. Something lets you pass.',
      },
    ],
    repeatable: true,
  },
];

export function variantById(variantId: string): EventVariant {
  const found = EVENT_VARIANTS.find((variant) => variant.id === variantId);
  if (!found) {
    throw new Error(`Unknown event variant: ${variantId}`);
  }
  return found;
}

export function variantsForTemplate(templateId: EventTemplateId): EventVariant[] {
  return EVENT_VARIANTS.filter((variant) => variant.templateId === templateId);
}

// --- Cross-act payoffs -------------------------------------------------
// Consequences are global save data: a choice in Act 1 can pay off in
// Act 3. Each payoff names the persistent condition that arms it and the
// act where it fires. The engine asks pendingCrossActPayoffs(state, act)
// on act entry and spawns the scripted beat; firing sets flag
// `payoff-fired:<id>` so it happens once. Adding a cross-act thread =
// adding a row here plus the flag that arms it. No act-specific logic.
export interface CrossActPayoff {
  id: string;
  // Act where the payoff fires ('act2'..'act5').
  firesInAct: string;
  title: string;
  description: string;
  // Armed when this flag equals this value in the consequence store.
  requiresFlag?: { flag: string; value: boolean | number | string };
  // Armed when this ally was recruited in an earlier act.
  requiresAllyId?: string;
  // Armed when this NPC is in this state.
  requiresNpcState?: { npcId: string; state: NpcState };
}

export const CROSS_ACT_PAYOFFS: CrossActPayoff[] = [
  {
    id: 'mother-bear-returns',
    firesInAct: 'act3',
    title: 'The Bear Remembers',
    description:
      'The cub you freed in Act 1 is grown; on the drowned coast its mother ' +
      'tears into a cult ambush at your side. Ally fight + spirits reputation.',
    requiresFlag: { flag: 'cub-rescued', value: true },
  },
  {
    id: 'merchant-shop-everywhere',
    firesInAct: 'act2',
    title: 'A Familiar Cart',
    description:
      'The merchant whose cart you defended sets up shop in every act hub ' +
      'from now on; his prices stay low because the price modifier is global.',
    requiresNpcState: { npcId: 'daichi', state: 'alive' },
  },
  {
    id: 'merchant-dead-prices-up',
    firesInAct: 'act2',
    title: 'Word Travels',
    description:
      'The merchant died on the road. Every trader in every act has heard; ' +
      'merchant prices rise everywhere until reputation is rebuilt.',
    requiresNpcState: { npcId: 'daichi', state: 'dead' },
  },
  {
    id: 'gen-son-secret-boss',
    firesInAct: 'act3',
    title: "The Son's Challenge",
    description:
      "You carried Gen's katana to his son (or stole it). In Act 3 the son, " +
      'now a ronin, demands a duel — a secret boss if you stole the blade, ' +
      'an ally trial with legendary loot if you delivered it.',
    requiresFlag: { flag: 'gen-katana-quest', value: true },
  },
  {
    id: 'shrine-blessing-persists',
    firesInAct: 'act4',
    title: 'The Blessing Holds',
    description:
      'The roadside shrine you honored in Act 1 still watches: at the ' +
      'fortress gate a spirit lantern relights, opening the side passage.',
    requiresFlag: { flag: 'shrine-blessed', value: true },
  },
  {
    id: 'shrine-curse-persists',
    firesInAct: 'act2',
    title: 'The Shrine Remembers Too',
    description:
      'You robbed the offerings. In the tomb, the robbed shrine\'s guardian ' +
      'spirit hunts you as a recurring elite until you make amends.',
    requiresFlag: { flag: 'shrine-robbed', value: true },
  },
  {
    id: 'ronin-duel-rematch',
    firesInAct: 'act4',
    title: 'Rematch at the Fortress',
    description:
      'The ronin you dueled and spared returns as a fortress general\'s ' +
      'champion — he fights for honor, and yields the gate key if beaten fairly.',
    requiresFlag: { flag: 'gen-mercy', value: true },
  },
  {
    id: 'deserter-band-at-fortress',
    firesInAct: 'act4',
    title: 'Old Debts',
    description:
      'The deserter band you sided with against the tax collector now ' +
      'garrisons the outer fortress — and opens a postern gate for you.',
    requiresAllyId: 'deserter-band',
  },
];
