import { LOOT_TABLES, type LootTable } from './loot';
import type { ZoneId } from './zones';

// Act 1 bosses: 5 gate mini-bosses + the Howling Hollow den mother,
// 1 final boss, 3 secret bosses.
// Each mini-boss gates the next part of the route (data/zones.ts).
// Stats are tuned for a hero leveling 1 -> ~12 across Act 1 with
// 6 attribute points per level (data/attributes.ts).

export type BossKind = 'mini' | 'final' | 'secret';

// Rank hierarchy under the Pale Warlord (Act 5). Every boss holds a
// rank and reports to the rank above; intro cards show name + rank +
// title. Killing captains strips buffs from their lieutenant.
export type BossRank =
  | 'pale-warlord' // Act 5 final boss, top of the hierarchy
  | 'lieutenant' // act final boss, one per act, ranked I-V
  | 'captain' // mini-boss serving the act lieutenant
  | 'rogue' // secret boss: deserter / hidden rank, serves no one
  | 'hidden'; // secret boss: rank concealed even from the Warlord

export interface BossRankInfo {
  rank: BossRank;
  // Display rank for intro cards, e.g. 'Captain of the Hollow Fang'.
  rankTitle: string;
  // Boss id this boss reports to (null = rogue/hidden/Warlord himself).
  servesBossId: string | null;
  // Buff the lieutenant loses when this captain dies (captains only).
  lieutenantBuffRemoved?: string;
}

export interface BossMechanic {
  name: string;
  description: string;
  // Health fraction (0-1) at which the mechanic activates; 1 = from start.
  activatesAtHealthFraction: number;
}

export interface BossDefinition {
  id: string;
  name: string;
  title: string;
  kind: BossKind;
  zoneId: ZoneId;
  level: number;
  maxHealth: number;
  damagePerHit: number;
  experience: number;
  mechanics: BossMechanic[];
  // What killing it opens / grants.
  gateReward: string;
  lootTable: LootTable;
  // Model key for when boss models are built in the library.
  modelKey: string;
  scale: number;
  rankInfo: BossRankInfo;
}

function bossLootTable(
  kind: BossKind,
  legendaryChance: number,
  legendaryPool?: string[],
): LootTable {
  const base =
    kind === 'final'
      ? LOOT_TABLES.finalBoss
      : kind === 'secret'
        ? LOOT_TABLES.secretBoss
        : LOOT_TABLES.miniBoss;
  return { ...base, legendaryChance, legendaryPool: legendaryPool ?? base.legendaryPool };
}

export const ACT1_BOSSES: BossDefinition[] = [
  {
    id: 'kiba-alpha',
    name: 'Kiba',
    title: 'Alpha of the Hollow Fang',
    kind: 'mini',
    zoneId: 'village-outskirts',
    level: 3,
    maxHealth: 650,
    damagePerHit: 14,
    experience: 420,
    mechanics: [
      {
        name: 'Pack Howl',
        description: 'Howls and calls 2 gaunt wolves; kill them or be surrounded.',
        activatesAtHealthFraction: 1,
      },
      {
        name: 'Bridge Charge',
        description: 'Telegraphed straight-line charge across the bridge; sidestep or dash through.',
        activatesAtHealthFraction: 0.65,
      },
      {
        name: 'Cornered Frenzy',
        description: 'Below 30% HP: faster bites, no more howls — burn him down.',
        activatesAtHealthFraction: 0.3,
      },
    ],
    gateReward: 'The old bridge opens — road to the Bamboo Thicket.',
    lootTable: bossLootTable('mini', 0.05),
    modelKey: 'boss-kiba',
    scale: 1.5,
    rankInfo: {
      rank: 'captain',
      rankTitle: 'Captain of the Hollow Fang',
      servesBossId: 'elderroot',
      lieutenantBuffRemoved: 'Pack Howl adds in the grove',
    },
  },
  {
    id: 'mother-of-fangs',
    name: 'Mother of Fangs',
    title: 'Den Mother of the Howling Hollow',
    kind: 'mini',
    zoneId: 'howling-hollow',
    level: 5,
    maxHealth: 980,
    damagePerHit: 18,
    experience: 560,
    mechanics: [
      {
        name: 'Call the Litter',
        description: 'Howls her pups out of the den bones in swarms; thin them or be nipped apart.',
        activatesAtHealthFraction: 1,
      },
      {
        name: 'Den Charge',
        description: 'A full-body charge down the hollow, pups scattering ahead of her.',
        activatesAtHealthFraction: 0.65,
      },
      {
        name: 'Cornered Mother',
        description: 'Below 30% HP she stops calling pups and mauls in a frenzy — end it fast.',
        activatesAtHealthFraction: 0.3,
      },
    ],
    gateReward: 'The hollow is quiet. In the den bones: a child\'s red ribbon, and the trail picks up toward the terraces.',
    lootTable: bossLootTable('mini', 0.07, ['cape-widow', 'katana-rootfang', 'shield-stag']),
    modelKey: 'boss-mother-of-fangs',
    scale: 1.65,
    rankInfo: {
      rank: 'captain',
      rankTitle: 'Captain of the Hollow Den',
      servesBossId: 'elderroot',
      lieutenantBuffRemoved: 'Wolf-pup swarms in the grove',
    },
  },
  {
    id: 'goro-bellkeeper',
    name: 'Goro',
    title: 'the Drowned Bellkeeper',
    kind: 'mini',
    zoneId: 'drowned-terraces',
    level: 6,
    maxHealth: 1250,
    damagePerHit: 20,
    experience: 520,
    mechanics: [
      {
        name: 'Bell Toll',
        description: 'Rings his drowned bell: expanding shockwave ring — jump the timing or dash through.',
        activatesAtHealthFraction: 1,
      },
      {
        name: 'Raise the Drowned',
        description: 'Summons drowned farmers from the terrace water.',
        activatesAtHealthFraction: 0.7,
      },
      {
        name: 'Floodgate',
        description: 'Below 40% HP the arena floods in patches that slow movement.',
        activatesAtHealthFraction: 0.4,
      },
    ],
    gateReward: 'The sluice gate opens — the terraces drain, path to the watchtower ridge.',
    lootTable: bossLootTable('mini', 0.08, ['helmet-bellwarden', 'shield-stag', 'katana-rootfang']),
    modelKey: 'boss-goro',
    scale: 1.35,
    rankInfo: {
      rank: 'captain',
      rankTitle: 'Captain of the Drowned Bell',
      servesBossId: 'elderroot',
      lieutenantBuffRemoved: 'Flood patches in the arena',
    },
  },
  {
    id: 'captain-daigo',
    name: 'Captain Daigo',
    title: 'the Deserter',
    kind: 'mini',
    zoneId: 'ashigaru-watchtower',
    level: 8,
    maxHealth: 1700,
    damagePerHit: 26,
    experience: 640,
    mechanics: [
      {
        name: 'Spear Phalanx',
        description: 'Fights behind two deserter ashigaru; he buffs them while they live.',
        activatesAtHealthFraction: 1,
      },
      {
        name: 'Tower Volley',
        description: 'Retreats to the tower and calls archer volleys on marked circles.',
        activatesAtHealthFraction: 0.6,
      },
      {
        name: 'Last Toll',
        description: 'Below 25% HP: duelist stance, parries frontal basic attacks — hit him with skills.',
        activatesAtHealthFraction: 0.25,
      },
    ],
    gateReward: 'The pass key — mountain road to the Shrine of Fallen Lanterns.',
    lootTable: bossLootTable('mini', 0.1, ['sword-lantern-oath', 'armor-grovewarden', 'helmet-bellwarden']),
    modelKey: 'boss-daigo',
    scale: 1.15,
    rankInfo: {
      rank: 'captain',
      rankTitle: 'Captain of the Pass Toll',
      servesBossId: 'elderroot',
      lieutenantBuffRemoved: 'Archer volleys from the roots',
    },
  },
  {
    id: 'hina-lantern-witch',
    name: 'Hina',
    title: 'the Lantern Witch',
    kind: 'mini',
    zoneId: 'shrine-of-fallen-lanterns',
    level: 9,
    maxHealth: 1950,
    damagePerHit: 30,
    experience: 760,
    mechanics: [
      {
        name: 'Stolen Flames',
        description: 'Drains lit shrine lanterns to heal; break lanterns (destructibles) to starve her.',
        activatesAtHealthFraction: 1,
      },
      {
        name: 'Wisp Lanterns',
        description: 'Summons lantern wisps that drift toward the hero and burst.',
        activatesAtHealthFraction: 0.75,
      },
      {
        name: 'Darkness',
        description: 'Below 35% HP she snuffs the arena lights: fog closes in, her eyes are the tell.',
        activatesAtHealthFraction: 0.35,
      },
    ],
    gateReward: 'The shrine seal breaks — path down to the Bramble Gate.',
    lootTable: bossLootTable('mini', 0.12, ['sword-lantern-oath', 'cape-widow', 'katana-rootfang']),
    modelKey: 'boss-hina',
    scale: 1.1,
    rankInfo: {
      rank: 'captain',
      rankTitle: 'Captain of the Fallen Lanterns',
      servesBossId: 'elderroot',
      lieutenantBuffRemoved: 'Darkness phase drains lanterns to heal',
    },
  },
  {
    id: 'gantetsu-oni-chief',
    name: 'Gantetsu',
    title: 'Oni Chief of the Bramble Gate',
    kind: 'mini',
    zoneId: 'bramble-gate',
    level: 11,
    maxHealth: 2600,
    damagePerHit: 38,
    experience: 920,
    mechanics: [
      {
        name: 'Club Sweep',
        description: 'Huge telegraphed club arcs; the safe spot is behind him.',
        activatesAtHealthFraction: 1,
      },
      {
        name: 'Thorn Cages',
        description: 'Slams cages down that root the hero unless broken (destructibles) or dashed out of.',
        activatesAtHealthFraction: 0.7,
      },
      {
        name: 'Chief\'s Rage',
        description: 'Below 30% HP: club catches ember fire, sweeps leave burning ground.',
        activatesAtHealthFraction: 0.3,
      },
    ],
    gateReward: 'The Bramble Gate burns open — the Corrupted Grove.',
    lootTable: bossLootTable('mini', 0.15, ['armor-grovewarden', 'katana-rootfang', 'shield-stag']),
    modelKey: 'boss-gantetsu',
    scale: 1.7,
    rankInfo: {
      rank: 'captain',
      rankTitle: 'Captain of the Bramble Gate',
      servesBossId: 'elderroot',
      lieutenantBuffRemoved: 'Thorn cages',
    },
  },
  {
    id: 'elderroot',
    name: 'Elderroot',
    title: 'Heart of Rot',
    kind: 'final',
    zoneId: 'corrupted-grove',
    level: 13,
    maxHealth: 4200,
    damagePerHit: 44,
    experience: 1400,
    mechanics: [
      {
        name: 'Root Spears',
        description: 'Roots erupt under marked circles across the arena.',
        activatesAtHealthFraction: 1,
      },
      {
        name: 'Spawn the Rot',
        description: 'Sheds root spawn and thorn hounds in waves.',
        activatesAtHealthFraction: 0.75,
      },
      {
        name: 'Heart Exposed',
        description:
          'At 50% the bark splits: glowing heart core takes double damage, but root spears come twice as fast.',
        activatesAtHealthFraction: 0.5,
      },
      {
        name: 'Last Bloom',
        description: 'Below 15% HP: spore bursts and a final root-spear barrage — finish him.',
        activatesAtHealthFraction: 0.15,
      },
    ],
    gateReward: 'Act 1 complete. The rot dies, the valley breathes, and the tomb below the grove opens (Act 2).',
    lootTable: bossLootTable('final', 0.6, ['katana-rootfang', 'armor-grovewarden', 'sword-lantern-oath']),
    modelKey: 'boss-elderroot',
    scale: 2.6,
    rankInfo: {
      rank: 'lieutenant',
      rankTitle: 'Lieutenant V — Warden of the Valley',
      servesBossId: 'pale-warlord',
    },
  },
  // --- Secret bosses: puzzle-unlocked, better loot ---
  {
    id: 'bell-warden',
    name: 'The Bell Warden',
    title: 'Keeper of the Sunken Shrine',
    kind: 'secret',
    zoneId: 'sunken-bell-shrine',
    level: 8,
    maxHealth: 1800,
    damagePerHit: 30,
    experience: 800,
    mechanics: [
      {
        name: 'Tolling Armor',
        description: 'Bronze bell armor: immune while bells ring; break his poise with heavy skills to silence him.',
        activatesAtHealthFraction: 1,
      },
      {
        name: 'Drowning Peal',
        description: 'Triple shockwave rings, each faster than the last.',
        activatesAtHealthFraction: 0.5,
      },
    ],
    gateReward: 'Secret loot: high legendary chance, Bellwarden Kabuto pool.',
    lootTable: bossLootTable('secret', 0.4, ['helmet-bellwarden', 'sword-lantern-oath']),
    modelKey: 'boss-bell-warden',
    scale: 1.45,
    rankInfo: {
      rank: 'hidden',
      rankTitle: 'Hidden Rank — Keeper of the Sunken Bell',
      servesBossId: null,
    },
  },
  {
    id: 'white-stag-revenant',
    name: 'White Stag Revenant',
    title: 'Spirit of the Moonlit Clearing',
    kind: 'secret',
    zoneId: 'moonlit-bamboo-clearing',
    level: 7,
    maxHealth: 1500,
    damagePerHit: 28,
    experience: 720,
    mechanics: [
      {
        name: 'Moonlit Charge',
        description: 'Vanishes into bamboo, charges from a random edge — listen for the hoofbeats.',
        activatesAtHealthFraction: 1,
      },
      {
        name: 'Antler Moon',
        description: 'Summons falling moon-shards on marked circles.',
        activatesAtHealthFraction: 0.55,
      },
    ],
    gateReward: 'Secret loot: high legendary chance, Aegis of the White Stag pool.',
    lootTable: bossLootTable('secret', 0.4, ['shield-stag', 'cape-widow']),
    modelKey: 'boss-white-stag',
    scale: 1.6,
    rankInfo: {
      rank: 'rogue',
      rankTitle: 'Rogue — Deserter of the Spirit Court',
      servesBossId: null,
    },
  },
  {
    id: 'widow-of-the-cellar',
    name: 'Widow of the Cellar',
    title: 'Queen Under Emberfall',
    kind: 'secret',
    zoneId: 'root-cellar',
    level: 6,
    maxHealth: 1350,
    damagePerHit: 24,
    experience: 680,
    mechanics: [
      {
        name: 'Web Snare',
        description: 'Spits webs that root; break free by attacking or dashing.',
        activatesAtHealthFraction: 1,
      },
      {
        name: 'Brood Mother',
        description: 'Egg sacs hatch spiderlings unless broken first (destructibles).',
        activatesAtHealthFraction: 0.65,
      },
      {
        name: 'Ceiling Drop',
        description: 'Climbs out of sight, drops on the hero\'s position — keep moving.',
        activatesAtHealthFraction: 0.35,
      },
    ],
    gateReward: 'Secret loot: high legendary chance, Widow\'s Veil pool.',
    lootTable: bossLootTable('secret', 0.4, ['cape-widow', 'katana-rootfang']),
    modelKey: 'boss-widow',
    scale: 1.8,
    rankInfo: {
      rank: 'rogue',
      rankTitle: 'Rogue — Unranked, Unreported',
      servesBossId: null,
    },
  },
];

export function bossById(bossId: string): BossDefinition {
  const found = ACT1_BOSSES.find((boss) => boss.id === bossId);
  if (!found) {
    throw new Error(`Unknown boss: ${bossId}`);
  }
  return found;
}

export const ACT1_MINI_BOSSES = ACT1_BOSSES.filter((boss) => boss.kind === 'mini');
export const ACT1_SECRET_BOSSES = ACT1_BOSSES.filter((boss) => boss.kind === 'secret');
export const ACT1_FINAL_BOSS = ACT1_BOSSES.find((boss) => boss.kind === 'final') as BossDefinition;

// Boss intro card data: name + rank + title, shown when the fight starts.
export function bossIntroCard(boss: BossDefinition): {
  name: string;
  rankTitle: string;
  title: string;
  servesName: string | null;
} {
  const serves = boss.rankInfo.servesBossId
    ? ACT1_BOSSES.find((candidate) => candidate.id === boss.rankInfo.servesBossId)
    : undefined;
  return {
    name: boss.name,
    rankTitle: boss.rankInfo.rankTitle,
    title: boss.title,
    servesName:
      boss.rankInfo.servesBossId === 'pale-warlord'
        ? 'the Pale Warlord'
        : (serves?.name ?? null),
  };
}

// Buffs Elderroot still has, given which captains are dead. Each dead
// captain removes one arena mechanic — clearing the route weakens the
// lieutenant, rushing past (where possible) makes him harder.
export function lieutenantBuffsRemaining(
  lieutenantId: string,
  defeatedBossIds: string[],
): string[] {
  return ACT1_BOSSES.filter(
    (boss) =>
      boss.rankInfo.servesBossId === lieutenantId &&
      boss.rankInfo.lieutenantBuffRemoved &&
      !defeatedBossIds.includes(boss.id),
  ).map((boss) => boss.rankInfo.lieutenantBuffRemoved as string);
}
