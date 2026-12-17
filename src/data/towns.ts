// Hub towns, one per act. Towns are where services live (blacksmith,
// shop, healer, quests, respec shrine) and where random-event
// consequences become visible: prices, NPCs alive/dead, allies present,
// town mood. Consequence flags come from game/consequences.ts; town
// state is derived, never stored separately.
//
// Act 1 Emberfall Village is the template; acts 2-5 reuse the same
// service framework with new data (common-system rule).

export type TownServiceId =
  | 'blacksmith' // upgrade/repair, sells weapons
  | 'shop' // general goods, potions
  | 'healer' // restore HP, cleanse curses
  | 'shrine' // respec attributes, blessings
  | 'quest-board' // side quests / bounties
  | 'inn'; // rest point, save, rumors

export interface TownNpc {
  npcId: string;
  name: string;
  role: string;
  service?: TownServiceId;
  // Consequence flag that changes this NPC (from data/events.ts
  // outcomes); townStateNotes explain the visible change.
  consequenceFlag?: string;
}

export interface TownDefinition {
  actId: string;
  townId: string;
  name: string;
  theme: string;
  description: string;
  services: TownServiceId[];
  npcs: TownNpc[];
  // How event consequences show up here, in player-visible terms.
  consequenceNotes: string[];
}

export const TOWNS: TownDefinition[] = [
  {
    actId: 'act1',
    townId: 'emberfall-village',
    name: 'Emberfall Village',
    theme: 'Dark Japanese mountain village at dusk: torii gate, stone lanterns, thatched roofs, fog.',
    description:
      'Renjiro\'s home. Doors barred against the wolves, shrine bell silent for a month. His wife lies here in a coma, tended by Elder Matsu — alive, breathing, her spirit trapped beyond the Spirit Gate. The town the player is fighting to keep alive.',
    services: ['blacksmith', 'shop', 'healer', 'shrine', 'quest-board', 'inn'],
    npcs: [
      { npcId: 'blacksmith-genji', name: 'Genji the Blacksmith', role: 'Blacksmith', service: 'blacksmith', consequenceFlag: 'lost-child-saved' },
      { npcId: 'merchant-toma', name: 'Toma the Merchant', role: 'Traveling shop', service: 'shop', consequenceFlag: 'merchant-saved' },
      { npcId: 'elder-matsu', name: 'Elder Matsu', role: 'Healer + quest giver', service: 'healer', consequenceFlag: 'sick-elder-saved' },
      { npcId: 'shrine-keeper-aoi', name: 'Aoi, Shrine Keeper', role: 'Respec shrine', service: 'shrine' },
      { npcId: 'innkeeper-sayo', name: 'Sayo the Innkeeper', role: 'Rest + rumors', service: 'inn' },
      { npcId: 'renjiros-wife', name: 'Renjiro\'s Wife', role: 'Alive in a coma — spirit beyond the Spirit Gate (narrator)' },
    ],
    consequenceNotes: [
      'Merchant saved: Toma\'s shop is stocked, prices -15% in every act. Merchant dead: prices +20%, his widow runs a bare stall.',
      'Lost child saved: Genji upgrades one weapon free and later relocates to follow the route.',
      'Sick elder saved: Elder Matsu heals free and reveals a secret boss. Elder dead: no healer, potions cost more.',
      'Village reputation low: doors stay barred, quest board empties, inn rumors turn cold.',
      'Renjiro\'s wife: Elder Matsu tends her coma; small changes (a moved finger, Diana\'s name whispered) mark story progress between acts. She wakes only in the ending.',
    ],
  },
  {
    actId: 'act2',
    townId: 'lantern-rest',
    name: 'Lantern Rest',
    theme: 'Grave-keeper camp at the tomb mouth: paper lanterns on poles, incense smoke, rows of unmarked graves.',
    description:
      'Descendants of the tomb guards who never left. They sell grave goods back to the living and pretend not to hear the knocking from below.',
    services: ['shop', 'healer', 'shrine', 'quest-board'],
    npcs: [
      { npcId: 'gravekeeper-ichiro', name: 'Ichiro the Gravekeeper', role: 'Shop (grave goods)', service: 'shop' },
      { npcId: 'medium-yuki', name: 'Yuki the Medium', role: 'Healer + curse cleanse', service: 'healer', consequenceFlag: 'shrine-cursed' },
      { npcId: 'tomb-smith', name: 'Old Bando', role: 'Blacksmith (tomb iron)', service: 'blacksmith' },
      { npcId: 'pilgrim-mother', name: 'Pilgrim Mother', role: 'Quest giver', service: 'quest-board', consequenceFlag: 'pilgrims-saved' },
    ],
    consequenceNotes: [
      'Shrine curse from Act 1 still active: Yuki can cleanse it — for a price, or free if the fox blessing was earned.',
      'Pilgrim family saved in an ambush event: they camp here, Pilgrim Mother opens extra quests.',
      'Dying warrior\'s katana kept: his son waits here as a secret-boss duel instead of an ally.',
    ],
  },
  {
    actId: 'act3',
    townId: 'saltmere',
    name: 'Saltmere',
    theme: 'Drowned-coast plague town: stilt houses over black water, quarantine bells, cult graffiti scrubbed off walls.',
    description:
      'Half the town is sick, half is cult, and nobody says which half is which. The mother bear, if saved, is the only honest guard on the pier.',
    services: ['blacksmith', 'shop', 'healer', 'quest-board', 'inn'],
    npcs: [
      { npcId: 'dock-smith-rin', name: 'Rin of the Docks', role: 'Blacksmith', service: 'blacksmith' },
      { npcId: 'apothecary-ume', name: 'Ume the Apothecary', role: 'Healer', service: 'healer', consequenceFlag: 'sick-elder-saved' },
      { npcId: 'cult-defector', name: 'The Defector', role: 'Quest giver (ritual sites)', service: 'quest-board' },
      { npcId: 'merchant-toma', name: 'Toma the Merchant', role: 'Traveling shop', service: 'shop', consequenceFlag: 'merchant-saved' },
    ],
    consequenceNotes: [
      'Bear cub saved in Act 1: Mother Bear guards the pier and joins the Act 3 mini-boss fight.',
      'Merchant alive: Toma\'s boat-shop is the best-stocked store on the coast. Dead: cult prices, cult goods.',
      'Elder Matsu saved in Act 1: his herb recipe reached Ume — plague cure quest unlocked.',
    ],
  },
  {
    actId: 'act4',
    townId: 'ashen-camp',
    name: 'The Ashen Camp',
    theme: 'Deserter war-camp in the fortress shadow: patched tents, stolen banners, a forge that never cools.',
    description:
      'Soldiers who sold their souls and then thought better of it. They will help Renjiro storm the fortress — if his reputation says he is worth dying beside.',
    services: ['blacksmith', 'shop', 'healer', 'shrine', 'quest-board'],
    npcs: [
      { npcId: 'deserter-captain', name: 'Captain Ryo', role: 'Quest giver (fortress assault)', service: 'quest-board', consequenceFlag: 'deserters-helped' },
      { npcId: 'camp-smith', name: 'Forge-Mother Kana', role: 'Blacksmith', service: 'blacksmith' },
      { npcId: 'field-medic', name: 'Medic Sana', role: 'Healer', service: 'healer' },
      { npcId: 'ronin-duelist', name: 'The Ronin', role: 'Duel rematch / technique teacher', consequenceFlag: 'ronin-duel-won' },
    ],
    consequenceNotes: [
      'Deserter band helped earlier: they open the fortress postern gate, skipping one captain.',
      'Ronin duel refused in Act 1: he ambushes here. Duel won: he teaches the final technique upgrade.',
      'Reputation high: camp volunteers join the Act 4 gate fight as allies.',
    ],
  },
  {
    actId: 'act5',
    townId: 'gatewatch',
    name: 'Gatewatch',
    theme: 'Last camp before the Spirit Gate: a ring of lanterns on a battlefield of ten thousand dead, kept lit by the living.',
    description:
      'Not a town — a vigil. Everyone Renjiro saved who can still walk is here, keeping the lanterns lit so Diana can find her way back.',
    services: ['healer', 'shrine', 'shop'],
    npcs: [
      { npcId: 'shrine-keeper-aoi', name: 'Aoi, Shrine Keeper', role: 'Final respec + blessing', service: 'shrine' },
      { npcId: 'merchant-toma', name: 'Toma the Merchant', role: 'Last shop', service: 'shop', consequenceFlag: 'merchant-saved' },
      { npcId: 'blacksmith-genji', name: 'Genji the Blacksmith', role: 'Final upgrade', service: 'blacksmith', consequenceFlag: 'lost-child-saved' },
    ],
    consequenceNotes: [
      'Every saved ally appears at Gatewatch; every dead NPC is an unlit lantern.',
      'Town state here is the scoreboard of the player\'s choices before the Pale Warlord.',
    ],
  },
];

export function townForAct(actId: string): TownDefinition | undefined {
  return TOWNS.find((town) => town.actId === actId);
}

// --- Living town: vendor stock, NPC routines, reputation reactions ---
// Common data-driven systems; each act's town reuses the same routine
// templates and stock framework with its own roster.

export interface VendorStockEntry {
  itemId: string;
  priceGold: number;
  // Stock only appears when this consequence flag is set (or unset).
  requiresFlag?: string;
  hiddenWhenFlag?: string;
}

export interface VendorStock {
  npcId: string;
  townId: string;
  stock: VendorStockEntry[];
  // Visible change when consequences hit this vendor.
  consequenceNote: string;
}

export const VENDOR_STOCK: VendorStock[] = [
  {
    npcId: 'blacksmith-genji',
    townId: 'emberfall-village',
    stock: [
      { itemId: 'katana-chipped', priceGold: 120 },
      { itemId: 'armor-darksteel', priceGold: 260 },
      { itemId: 'shield-round', priceGold: 180 },
      { itemId: 'sword-knight', priceGold: 420, requiresFlag: 'lost-child-saved' },
    ],
    consequenceNote:
      'Apprentice gone: Genji stops taking commissions (top stock hidden). Apprentice saved: masterwork stock appears.',
  },
  {
    npcId: 'merchant-toma',
    townId: 'emberfall-village',
    stock: [
      { itemId: 'shield-wood', priceGold: 60 },
      { itemId: 'armor-leather', priceGold: 110 },
      { itemId: 'helmet-cap', priceGold: 90 },
      { itemId: 'cape-tattered', priceGold: 70 },
    ],
    consequenceNote:
      'Toma travels with the route: same shop in Saltmere and Gatewatch, prices follow the merchant consequence flags.',
  },
  {
    npcId: 'gravekeeper-ichiro',
    townId: 'lantern-rest',
    stock: [
      { itemId: 'sword-rusty', priceGold: 80 },
      { itemId: 'helmet-horned', priceGold: 380 },
      { itemId: 'armor-plate', priceGold: 640, requiresFlag: 'unmarked-grave-complete' },
    ],
    consequenceNote: 'Grave goods: stock rotates as Ichiro digs; quest completion unlocks tomb-iron plate.',
  },
  {
    npcId: 'dock-smith-rin',
    townId: 'saltmere',
    stock: [
      { itemId: 'sword-knight', priceGold: 520 },
      { itemId: 'shield-tower', priceGold: 460 },
      { itemId: 'armor-plate', priceGold: 780 },
    ],
    consequenceNote: 'Plague prices unless the dock family was cured/saved — then Rin charges friends\' rates.',
  },
  {
    npcId: 'camp-smith',
    townId: 'ashen-camp',
    stock: [
      { itemId: 'katana-ember', priceGold: 980 },
      { itemId: 'armor-plate', priceGold: 860 },
      { itemId: 'shield-tower', priceGold: 540 },
    ],
    consequenceNote: 'Forge-Mother Kana only sells to those the camp trusts (reputation gate).',
  },
];

// NPC daily routines: where an NPC is and what they are doing by time
// of day. Common templates; town NPCs reference one and override
// locations. Ambient activities make towns feel lived-in, and some
// routines create quest/event windows (night watch, seance, duel).
export type RoutineActivity =
  | 'working'
  | 'selling'
  | 'praying'
  | 'eating'
  | 'sleeping'
  | 'walking'
  | 'training'
  | 'mourning'
  | 'drinking'
  | 'hiding';

export interface RoutineBlock {
  // Hour of day 0-23 when this block starts.
  fromHour: number;
  location: string;
  activity: RoutineActivity;
  // Ambient line NPCs may say during this block.
  ambientLine?: string;
}

export interface NpcRoutine {
  npcId: string;
  blocks: RoutineBlock[];
  // How the NPC reacts to the player by reputation tier.
  reputationReactions: {
    hostile: string;
    neutral: string;
    friendly: string;
    revered: string;
  };
}

const VENDOR_REACTIONS = {
  hostile: 'Refuses to sell; calls for the guard if Renjiro lingers.',
  neutral: 'Polite, prices as marked.',
  friendly: 'Discounts, gossip about the road ahead, warns of ambushes.',
  revered: 'Best stock unlocked, gifts a potion, tells the town Renjiro is coming.',
};

export const NPC_ROUTINES: NpcRoutine[] = [
  {
    npcId: 'blacksmith-genji',
    blocks: [
      { fromHour: 6, location: 'forge', activity: 'working', ambientLine: 'Steel remembers. So do I.' },
      { fromHour: 12, location: 'inn', activity: 'eating' },
      { fromHour: 13, location: 'forge', activity: 'selling' },
      { fromHour: 19, location: 'shrine steps', activity: 'mourning', ambientLine: 'For Diana. Every evening.' },
      { fromHour: 22, location: 'home', activity: 'sleeping' },
    ],
    reputationReactions: VENDOR_REACTIONS,
  },
  {
    npcId: 'merchant-toma',
    blocks: [
      { fromHour: 7, location: 'market stall', activity: 'selling', ambientLine: 'Road prices, friend. Road prices.' },
      { fromHour: 13, location: 'village gate', activity: 'walking' },
      { fromHour: 18, location: 'inn', activity: 'drinking', ambientLine: 'Heard the bridge wolves got bold again.' },
      { fromHour: 23, location: 'inn room', activity: 'sleeping' },
    ],
    reputationReactions: VENDOR_REACTIONS,
  },
  {
    npcId: 'shrine-keeper-aoi',
    blocks: [
      { fromHour: 5, location: 'shrine', activity: 'praying', ambientLine: 'The lanterns lean toward her. She is alive.' },
      { fromHour: 10, location: 'shrine', activity: 'selling' },
      { fromHour: 16, location: 'graveyard', activity: 'mourning' },
      { fromHour: 21, location: 'shrine', activity: 'praying' },
      { fromHour: 23, location: 'shrine house', activity: 'sleeping' },
    ],
    reputationReactions: {
      hostile: 'Bars the shrine; no respec, no blessing.',
      neutral: 'Offers respec and a blessing.',
      friendly: 'Shares spirit gossip: which zones the dead avoid.',
      revered: 'Performs the full lantern rite; blessing lasts twice as long.',
    },
  },
  {
    npcId: 'innkeeper-sayo',
    blocks: [
      { fromHour: 6, location: 'inn kitchen', activity: 'working' },
      { fromHour: 12, location: 'inn hall', activity: 'selling' },
      { fromHour: 20, location: 'inn hall', activity: 'drinking', ambientLine: 'Scratching again last night. Under the floor.' },
      { fromHour: 0, location: 'inn room', activity: 'sleeping' },
    ],
    reputationReactions: {
      hostile: 'No rooms. "Full up," she says, to an empty inn.',
      neutral: 'Room and meal at marked price; rumors for a drink.',
      friendly: 'Free meals; rumors include event hints for the next zone.',
      revered: 'Renjiro\'s room is kept ready in every town she has kin in.',
    },
  },
  {
    npcId: 'elder-matsu',
    blocks: [
      { fromHour: 7, location: 'herb garden', activity: 'working' },
      { fromHour: 11, location: 'village well', activity: 'walking', ambientLine: 'You have your father\'s walk, Renjiro. And her eyes.' },
      { fromHour: 15, location: 'home', activity: 'selling' },
      { fromHour: 20, location: 'home', activity: 'sleeping' },
    ],
    reputationReactions: {
      hostile: 'Treats wounds anyway — but charges triple and says nothing.',
      neutral: 'Heals for a fee; quest board keeper.',
      friendly: 'Heals free; reveals one secret per act.',
      revered: 'Teaches the herb recipe: potions heal more.',
    },
  },
  {
    npcId: 'medium-yuki',
    blocks: [
      { fromHour: 9, location: 'lantern rows', activity: 'praying' },
      { fromHour: 15, location: 'camp', activity: 'selling' },
      { fromHour: 21, location: 'seance tent', activity: 'praying', ambientLine: 'They are louder tonight. Something is coming up.' },
      { fromHour: 1, location: 'tent', activity: 'sleeping' },
    ],
    reputationReactions: VENDOR_REACTIONS,
  },
  {
    npcId: 'deserter-captain',
    blocks: [
      { fromHour: 6, location: 'training yard', activity: 'training' },
      { fromHour: 12, location: 'war tent', activity: 'working' },
      { fromHour: 18, location: 'campfire', activity: 'drinking', ambientLine: 'We all sold something. Question is the buy-back price.' },
      { fromHour: 23, location: 'tent', activity: 'sleeping' },
    ],
    reputationReactions: {
      hostile: 'Camp guards shadow Renjiro; no quests, no shop.',
      neutral: 'Hears Renjiro out; standard prices.',
      friendly: 'Shares fortress patrol routes; camp shop discount.',
      revered: 'Camp volunteers for the gate fight without being asked.',
    },
  },
];

export function routineForNpc(npcId: string): NpcRoutine | undefined {
  return NPC_ROUTINES.find((routine) => routine.npcId === npcId);
}

// Where an NPC is at a given hour (last block that has started).
export function npcLocationAtHour(npcId: string, hour: number): RoutineBlock | null {
  const routine = routineForNpc(npcId);
  if (!routine) {
    return null;
  }
  const sorted = [...routine.blocks].sort((first, second) => first.fromHour - second.fromHour);
  let current = sorted[sorted.length - 1];
  sorted.forEach((block) => {
    if (hour >= block.fromHour) {
      current = block;
    }
  });
  return current;
}

export type ReputationTier = 'hostile' | 'neutral' | 'friendly' | 'revered';

export function reputationTier(reputation: number): ReputationTier {
  if (reputation <= -3) return 'hostile';
  if (reputation >= 6) return 'revered';
  if (reputation >= 2) return 'friendly';
  return 'neutral';
}
