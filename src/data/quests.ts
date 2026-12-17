// Side quest lines: multi-step story arcs with choices, NOT fetch
// quests. No "bring me 10 wolf pelts" — every line is a small story
// about a town NPC, with a decision that changes the town, an ally, a
// technique, or a later act. Common framework: quest state lives in
// the consequence store (game/consequences.ts questStates), rewards
// flow through the same consequence vocabulary as random events.

export type QuestReward =
  | { type: 'gear'; itemId: string; description: string }
  | { type: 'technique'; techniqueId: string; description: string }
  | { type: 'ally'; allyId: string; name: string; description: string }
  | { type: 'reputation'; factionId: string; amount: number; description: string }
  | { type: 'flag'; flag: string; description: string }
  | { type: 'secret-boss'; bossId: string; description: string }
  | { type: 'price-modifier'; factionId: string; percent: number; description: string }
  | { type: 'experience'; amount: number; description: string };

export interface QuestChoice {
  id: string;
  label: string;
  outcome: string;
  // Next step id, or 'complete' / 'failed'.
  nextStepId: string;
  rewards?: QuestReward[];
}

export interface QuestStep {
  id: string;
  title: string;
  // Story objective — investigate, decide, confront, protect, duel.
  objective: string;
  location: string;
  choices?: QuestChoice[];
  // Linear next step when there is no choice.
  nextStepId?: string;
}

export interface QuestDefinition {
  id: string;
  actId: string;
  townId: string;
  title: string;
  giverNpcId: string;
  summary: string;
  // Consequence flag required before this quest appears (optional).
  requiresFlag?: string;
  steps: QuestStep[];
  completionRewards: QuestReward[];
}

export interface QuestProgress {
  questId: string;
  currentStepId: string;
  status: 'active' | 'complete' | 'failed';
  choicesMade: string[];
}

export const SIDE_QUESTS: QuestDefinition[] = [
  // --- Act 1: Emberfall Village ---
  {
    id: 'blacksmiths-apprentice',
    actId: 'act1',
    townId: 'emberfall-village',
    title: 'The Blacksmith\'s Apprentice',
    giverNpcId: 'blacksmith-genji',
    summary:
      'Genji\'s apprentice ran off to join Daigo\'s deserters for pay. Genji wants him back — or wants to know he chose it.',
    steps: [
      {
        id: 'find-trail',
        title: 'Follow the trail',
        objective: 'Track the apprentice\'s cart ruts to the Bamboo Thicket ambush site; read what happened there.',
        location: 'Bamboo Thicket',
        nextStepId: 'confront',
      },
      {
        id: 'confront',
        title: 'The deserter camp',
        objective: 'The apprentice is alive, forging for deserters, and terrified of Daigo. Talk, duel his guard, or walk away.',
        location: 'Village Outskirts',
        choices: [
          {
            id: 'free-him',
            label: 'Fight his guard and free him',
            outcome: 'He comes home. Genji\'s forge runs hot again — and the boy remembers who saved him.',
            nextStepId: 'complete',
            rewards: [
              { type: 'ally', allyId: 'apprentice-tetsu', name: 'Tetsu the Apprentice', description: 'Tetsu later opens a side path at the Bramble Gate.' },
              { type: 'price-modifier', factionId: 'emberfall-village', percent: -10, description: 'Genji\'s prices drop.' },
            ],
          },
          {
            id: 'let-him-stay',
            label: 'Let him stay; carry his letter home',
            outcome: 'Genji reads it twice, then melts the boy\'s tools into a blade for Renjiro.',
            nextStepId: 'complete',
            rewards: [
              { type: 'gear', itemId: 'katana-chipped', description: 'A blade forged from an apprentice\'s tools.' },
            ],
          },
          {
            id: 'report-to-daigo',
            label: 'Tell Daigo his smith tried to run',
            outcome: 'Gold now. The forge goes cold, and the village knows whose word did it.',
            nextStepId: 'complete',
            rewards: [
              { type: 'reputation', factionId: 'emberfall-village', amount: -3, description: 'Village reputation falls.' },
              { type: 'flag', flag: 'apprentice-betrayed', description: 'Genji will not upgrade weapons.' },
            ],
          },
        ],
      },
    ],
    completionRewards: [
      { type: 'experience', amount: 220, description: 'Quest complete.' },
    ],
  },
  {
    id: 'innkeepers-cellar',
    actId: 'act1',
    townId: 'emberfall-village',
    title: 'What the Cellar Keeps',
    giverNpcId: 'innkeeper-sayo',
    summary:
      'Sayo\'s sake keeps vanishing and something scratches under the inn at night. She wants it gone — quietly, before guests hear.',
    steps: [
      {
        id: 'investigate',
        title: 'Listen at the cellar door',
        objective: 'Diana used to talk to whatever is down there. Renjiro hears it too, now — it is asking for her by name.',
        location: 'Emberfall Village inn',
        nextStepId: 'descend',
      },
      {
        id: 'descend',
        title: 'Descend',
        objective: 'Break the webbed barrels blocking the root cellar and face what nests below (unlocks the Widow of the Cellar).',
        location: 'Root Cellar',
        choices: [
          {
            id: 'kill-widow',
            label: 'Kill the Widow',
            outcome: 'The inn sleeps quiet. Sayo never charges Renjiro for a bed again.',
            nextStepId: 'complete',
            rewards: [
              { type: 'secret-boss', bossId: 'widow-of-the-cellar', description: 'Secret boss unlocked.' },
              { type: 'flag', flag: 'inn-safe', description: 'Free rest at the inn, all acts.' },
            ],
          },
          {
            id: 'bargain',
            label: 'Bargain: sake for silence',
            outcome: 'It keeps the cellar, the village keeps its secret, and something below owes Renjiro a favor.',
            nextStepId: 'complete',
            rewards: [
              { type: 'ally', allyId: 'widow-of-the-cellar', name: 'The Widow Below', description: 'Her brood harasses cultists in Act 3.' },
              { type: 'reputation', factionId: 'spirits', amount: 2, description: 'Spirits notice mercy.' },
            ],
          },
        ],
      },
    ],
    completionRewards: [{ type: 'experience', amount: 260, description: 'Quest complete.' }],
  },
  {
    id: 'feuding-families',
    actId: 'act1',
    townId: 'emberfall-village',
    title: 'Two Families, One Shrine',
    giverNpcId: 'shrine-keeper-aoi',
    summary:
      'The mill family and the shrine family both claim the fallen lanterns. Their feud is why the shrine bell stopped ringing.',
    steps: [
      {
        id: 'hear-both',
        title: 'Hear both sides',
        objective: 'Each family tells a different story about the night the lanterns went out. One of them is lying about Diana.',
        location: 'Emberfall Village',
        nextStepId: 'night-watch',
      },
      {
        id: 'night-watch',
        title: 'Watch the shrine at night',
        objective: 'Stake out the shrine: the miller\'s son has been snuffing lanterns to sell the oil — and saw who took Diana.',
        location: 'Shrine of Fallen Lanterns road',
        choices: [
          {
            id: 'expose',
            label: 'Expose him to both families',
            outcome: 'Shame, then a shared lantern-lighting. The bell rings again; the son tells Renjiro about green eyes in the fog.',
            nextStepId: 'complete',
            rewards: [
              { type: 'reputation', factionId: 'emberfall-village', amount: 3, description: 'Village united.' },
              { type: 'flag', flag: 'shrine-bell-ringing', description: 'Shrine blessing available in town.' },
            ],
          },
          {
            id: 'cover',
            label: 'Cover for him; take the clue quietly',
            outcome: 'The feud simmers on, but the son owes Renjiro — and deserters fear a man who keeps secrets.',
            nextStepId: 'complete',
            rewards: [
              { type: 'ally', allyId: 'millers-son', name: 'The Miller\'s Son', description: 'Warns Renjiro of one ambush per act.' },
            ],
          },
        ],
      },
    ],
    completionRewards: [{ type: 'experience', amount: 240, description: 'Quest complete.' }],
  },
  {
    id: 'deserter-in-hiding',
    actId: 'act1',
    townId: 'emberfall-village',
    title: 'The Man in the Storehouse',
    giverNpcId: 'elder-matsu',
    summary:
      'A wounded deserter is hiding in the village storehouse. Daigo will burn the village to get him back. Elder Matsu asks Renjiro to decide.',
    steps: [
      {
        id: 'meet',
        title: 'Meet the deserter',
        objective: 'He carried Diana\'s ribbon as a trophy — and knows the captains\' patrol routes.',
        location: 'Emberfall Village storehouse',
        choices: [
          {
            id: 'protect',
            label: 'Protect him; fight Daigo\'s search party',
            outcome: 'The village stands behind Renjiro. The deserter marks a captain-free path through the terraces.',
            nextStepId: 'complete',
            rewards: [
              { type: 'ally', allyId: 'deserter-scout', name: 'Deserter Scout', description: 'Reveals secret areas on the minimap.' },
              { type: 'reputation', factionId: 'deserters', amount: 2, description: 'Deserters remember.' },
            ],
          },
          {
            id: 'hand-over',
            label: 'Hand him to Daigo',
            outcome: 'Daigo pays and leaves the village alone — this time. Nobody meets Renjiro\'s eyes at the inn.',
            nextStepId: 'complete',
            rewards: [
              { type: 'reputation', factionId: 'emberfall-village', amount: -2, description: 'Village reputation falls.' },
              { type: 'flag', flag: 'daigo-owes-favor', description: 'Daigo starts his boss fight at reduced health.' },
            ],
          },
          {
            id: 'send-away',
            label: 'Smuggle him out at night',
            outcome: 'No fight, no payment. Months later, a deserter camp in Act 4 opens its gate for Renjiro.',
            nextStepId: 'complete',
            rewards: [
              { type: 'flag', flag: 'deserters-helped', description: 'Ashen Camp postern gate opens in Act 4.' },
            ],
          },
        ],
      },
    ],
    completionRewards: [{ type: 'experience', amount: 280, description: 'Quest complete.' }],
  },
  // --- Act 2: Lantern Rest ---
  {
    id: 'unmarked-grave',
    actId: 'act2',
    townId: 'lantern-rest',
    title: 'The Unmarked Grave',
    giverNpcId: 'gravekeeper-ichiro',
    summary:
      'One grave in Lantern Rest has no name and fresh flowers every morning. Ichiro wants to know who tends it — and why the dead avoid it.',
    steps: [
      {
        id: 'watch',
        title: 'Watch the grave at dawn',
        objective: 'A skeleton samurai kneels there, remembering a wife. He will duel anyone who interrupts — or talk to a man who lost someone too.',
        location: 'Lantern Rest graveyard',
        choices: [
          {
            id: 'duel',
            label: 'Duel him',
            outcome: 'A clean death, finally. His katana style lives on in Renjiro\'s hands.',
            nextStepId: 'complete',
            rewards: [
              { type: 'technique', techniqueId: 'grave-stance', description: 'Dash Strike leaves a spirit cut behind.' },
            ],
          },
          {
            id: 'talk',
            label: 'Kneel beside him and talk',
            outcome: 'Two widowers, one grave. He opens the tomb\'s mourning gate for Renjiro.',
            nextStepId: 'complete',
            rewards: [
              { type: 'ally', allyId: 'mourning-samurai', name: 'The Mourning Samurai', description: 'Fights beside Renjiro in the tomb.' },
              { type: 'reputation', factionId: 'spirits', amount: 3, description: 'The dead approve.' },
            ],
          },
        ],
      },
    ],
    completionRewards: [{ type: 'experience', amount: 420, description: 'Quest complete.' }],
  },
  {
    id: 'mediums-brother',
    actId: 'act2',
    townId: 'lantern-rest',
    title: 'Yuki\'s Brother',
    giverNpcId: 'medium-yuki',
    summary:
      'Yuki channels the dead for Lantern Rest. Lately something channels back — wearing her brother\'s voice.',
    steps: [
      {
        id: 'seance',
        title: 'Sit the seance',
        objective: 'Renjiro holds the lantern while Yuki calls her brother. The thing that answers knows Diana\'s name.',
        location: 'Lantern Rest',
        nextStepId: 'confront-spirit',
      },
      {
        id: 'confront-spirit',
        title: 'Name the thing',
        objective: 'Drive it out by force, or let it speak and learn what the Warlord fears.',
        location: 'Tomb of the First Seal',
        choices: [
          {
            id: 'drive-out',
            label: 'Drive it out',
            outcome: 'Yuki is herself again, and her cleansing is free for Renjiro forever.',
            nextStepId: 'complete',
            rewards: [{ type: 'flag', flag: 'free-cleansing', description: 'Curse cleansing is free.' }],
          },
          {
            id: 'let-it-speak',
            label: 'Let it speak',
            outcome: 'It tells Renjiro the Warlord cannot force Diana — she must choose, and he is tempting her: open the Gate and her mother wakes. Then it leaves, laughing, wearing Yuki\'s smile for one extra second.',
            nextStepId: 'complete',
            rewards: [
              { type: 'flag', flag: 'warlord-secret', description: 'Story knowledge: Diana must choose — and the Warlord tempts her with waking her mother from the coma.' },
              { type: 'reputation', factionId: 'spirits', amount: -2, description: 'Spirits are unsettled.' },
            ],
          },
        ],
      },
    ],
    completionRewards: [{ type: 'experience', amount: 460, description: 'Quest complete.' }],
  },
  // --- Act 3: Saltmere ---
  {
    id: 'plague-cure',
    actId: 'act3',
    townId: 'saltmere',
    title: 'One Cure, Two Houses',
    giverNpcId: 'apothecary-ume',
    summary:
      'Ume has ingredients for one plague cure. The dock family and the cult family both have a dying child. She refuses to choose; Renjiro must.',
    steps: [
      {
        id: 'visit-houses',
        title: 'Visit both houses',
        objective: 'One house hid cultists, one house hid Renjiro\'s allies. Both children are innocent.',
        location: 'Saltmere',
        choices: [
          {
            id: 'dock-child',
            label: 'Cure the dock child',
            outcome: 'The docks rally behind Renjiro. The cult house burns its own door shut.',
            nextStepId: 'complete',
            rewards: [
              { type: 'ally', allyId: 'dock-family', name: 'Saltmere Dockhands', description: 'Dockhands fight in the Act 3 gate battle.' },
            ],
          },
          {
            id: 'cult-child',
            label: 'Cure the cult child',
            outcome: 'A cult mother defects, bringing the ritual site map with her.',
            nextStepId: 'complete',
            rewards: [
              { type: 'flag', flag: 'ritual-map', description: 'Ritual sites marked on the minimap.' },
            ],
          },
          {
            id: 'split-cure',
            label: 'Split the cure; gamble both live',
            outcome: 'Both children live, weakened. Saltmere calls Renjiro reckless — and kind.',
            nextStepId: 'complete',
            rewards: [
              { type: 'reputation', factionId: 'emberfall-village', amount: 2, description: 'Word of mercy travels.' },
              { type: 'technique', techniqueId: 'mercy-stance', description: 'Executions also heal Renjiro slightly.' },
            ],
          },
        ],
      },
    ],
    completionRewards: [{ type: 'experience', amount: 640, description: 'Quest complete.' }],
  },
  // --- Act 4: The Ashen Camp ---
  {
    id: 'captains-brother',
    actId: 'act4',
    townId: 'ashen-camp',
    title: 'Captain Ryo\'s Brother',
    giverNpcId: 'deserter-captain',
    summary:
      'Ryo\'s brother still serves in the fortress as a general\'s guard. Ryo wants him out alive — or avenged.',
    steps: [
      {
        id: 'infiltrate',
        title: 'Reach the guard post',
        objective: 'Fight or sneak to the brother\'s post during the fortress assault.',
        location: 'Outer Fortress',
        choices: [
          {
            id: 'convince',
            label: 'Convince him to desert',
            outcome: 'He opens the inner gate from inside. The Ashen Camp charges with Renjiro.',
            nextStepId: 'complete',
            rewards: [
              { type: 'ally', allyId: 'ashen-camp', name: 'The Ashen Camp', description: 'Camp volunteers join the gate fight.' },
            ],
          },
          {
            id: 'duel-brother',
            label: 'He refuses: duel him',
            outcome: 'Ryo buries him with honors and gives Renjiro his brother\'s technique scroll.',
            nextStepId: 'complete',
            rewards: [
              { type: 'technique', techniqueId: 'fortress-stance', description: 'Heavy attacks break guard faster.' },
            ],
          },
        ],
      },
    ],
    completionRewards: [{ type: 'experience', amount: 850, description: 'Quest complete.' }],
  },
  // --- Act 5: Gatewatch ---
  {
    id: 'lantern-vigil',
    actId: 'act5',
    townId: 'gatewatch',
    title: 'The Lantern Vigil',
    giverNpcId: 'shrine-keeper-aoi',
    summary:
      'Everyone Renjiro saved keeps a lantern lit at Gatewatch. Aoi asks him to walk the ring and hear each of them before the gate.',
    steps: [
      {
        id: 'walk-ring',
        title: 'Walk the lantern ring',
        objective: 'Each lit lantern is a person; each dark one is a choice. Their words become Renjiro\'s resolve.',
        location: 'Gatewatch',
        nextStepId: 'complete',
      },
    ],
    completionRewards: [
      { type: 'technique', techniqueId: 'fathers-resolve', description: 'Finisher threshold rises; poise damage up.' },
      { type: 'experience', amount: 500, description: 'Quest complete.' },
    ],
  },
];

export function questById(questId: string): QuestDefinition {
  const found = SIDE_QUESTS.find((quest) => quest.id === questId);
  if (!found) {
    throw new Error(`Unknown quest: ${questId}`);
  }
  return found;
}

export function questsForTown(townId: string): QuestDefinition[] {
  return SIDE_QUESTS.filter((quest) => quest.townId === townId);
}

// Advance a quest in the consequence store's questStates record.
// Returns rewards the engine must grant (gear/technique/ally/etc. are
// recorded by the engine through the consequence vocabulary).
export function advanceQuest(
  questStates: Record<string, QuestProgress>,
  questId: string,
  choiceId?: string,
): { progress: QuestProgress; rewards: QuestReward[] } {
  const quest = questById(questId);
  let progress = questStates[questId];
  if (!progress) {
    progress = {
      questId,
      currentStepId: quest.steps[0].id,
      status: 'active',
      choicesMade: [],
    };
    questStates[questId] = progress;
    return { progress, rewards: [] };
  }
  if (progress.status !== 'active') {
    return { progress, rewards: [] };
  }
  const step = quest.steps.find((candidate) => candidate.id === progress.currentStepId);
  if (!step) {
    progress.status = 'failed';
    return { progress, rewards: [] };
  }
  const rewards: QuestReward[] = [];
  let nextStepId = step.nextStepId;
  if (step.choices && choiceId) {
    const choice = step.choices.find((candidate) => candidate.id === choiceId);
    if (!choice) {
      return { progress, rewards: [] };
    }
    progress.choicesMade.push(choiceId);
    rewards.push(...(choice.rewards ?? []));
    nextStepId = choice.nextStepId;
  }
  if (!nextStepId || nextStepId === 'complete') {
    progress.status = 'complete';
    progress.currentStepId = 'complete';
    rewards.push(...quest.completionRewards);
  } else if (nextStepId === 'failed') {
    progress.status = 'failed';
    progress.currentStepId = 'failed';
  } else {
    progress.currentStepId = nextStepId;
  }
  return { progress, rewards };
}
