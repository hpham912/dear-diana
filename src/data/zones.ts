// Act 1 route: connected zones in sequence, Diablo/PoE style.
// Each zone is gated by a mini-boss (data/bosses.ts); killing the gate
// boss opens the way to the next part of Act 1. Secret areas branch off
// the main route and hold puzzle-unlocked secret bosses.

export type ZoneId =
  | 'emberfall-village'
  | 'village-outskirts'
  | 'bamboo-thicket'
  | 'howling-hollow'
  | 'drowned-terraces'
  | 'ashigaru-watchtower'
  | 'shrine-of-fallen-lanterns'
  | 'bramble-gate'
  | 'corrupted-grove'
  | 'treant-arena'
  | 'sunken-bell-shrine'
  | 'moonlit-bamboo-clearing'
  | 'root-cellar';

export interface EnemySpawnEntry {
  enemyId: string;
  name: string;
  // Typical pack size on the route.
  packSize: [number, number];
  experience: number;
}

export interface ZoneDefinition {
  id: ZoneId;
  name: string;
  // Position on the main route (1-based). Secret areas use routeOrder 0.
  routeOrder: number;
  kind: 'hub' | 'route' | 'arena' | 'secret';
  theme: string;
  description: string;
  // Monster level: drives enemy stats, XP, and item level of drops.
  monsterLevel: number;
  enemies: EnemySpawnEntry[];
  // Boss that must die to leave this zone toward the next route zone.
  gateBossId?: string;
  // Boss fought inside this zone (gate, final, or secret).
  bossId?: string;
  nextZoneId?: ZoneId;
  // Destructible prop kinds scattered here (models/props/destructibles.ts).
  destructibles: string[];
  // Puzzle that unlocks the secret boss, for secret areas.
  puzzle?: string;
  waypoint: boolean;
  // Sizing: Act 1 holds 2-3 hours. First-run minutes include packs,
  // events, and the boss; world size drives minimap bounds.
  estimatedMinutesFirstRun: number;
  worldSizeMeters: { width: number; depth: number };
  enemyPackCount: number;
  randomEventSlots: number;
}

export const ACT1_ZONES: ZoneDefinition[] = [
  {
    id: 'emberfall-village',
    name: 'Emberfall Village',
    routeOrder: 1,
    kind: 'hub',
    theme: 'Dark Japanese mountain village at dusk: torii gate, stone lanterns, thatched roofs, fog.',
    description:
      'Home. The villagers bar their doors against the wolves; the shrine bell has not rung in a month. Rest, respec at the shrine, and take the old bridge road north.',
    monsterLevel: 1,
    enemies: [],
    nextZoneId: 'village-outskirts',
    destructibles: ['crate', 'pot', 'barrel'],
    waypoint: true,
    estimatedMinutesFirstRun: 10,
    worldSizeMeters: { width: 44, depth: 44 },
    enemyPackCount: 0,
    randomEventSlots: 1,
  },
  {
    id: 'village-outskirts',
    name: 'Village Outskirts & the Old Bridge',
    routeOrder: 2,
    kind: 'route',
    theme: 'Muddy fields, broken fences, a mossy stone bridge over black water.',
    description:
      'Wolves den under the bridge and take anyone who crosses. Kill the alpha and the road north opens.',
    monsterLevel: 2,
    enemies: [
      { enemyId: 'gaunt-wolf', name: 'Gaunt Wolf', packSize: [2, 4], experience: 16 },
      { enemyId: 'oni-imp', name: 'Oni Imp', packSize: [2, 3], experience: 20 },
    ],
    gateBossId: 'kiba-alpha',
    bossId: 'kiba-alpha',
    nextZoneId: 'bamboo-thicket',
    destructibles: ['barrel', 'crate', 'pot'],
    waypoint: false,
    estimatedMinutesFirstRun: 18,
    worldSizeMeters: { width: 72, depth: 52 },
    enemyPackCount: 8,
    randomEventSlots: 2,
  },
  {
    id: 'bamboo-thicket',
    name: 'Bamboo Thicket',
    routeOrder: 3,
    kind: 'route',
    theme: 'Deep-green bamboo walls, hanging moss, glowing mushrooms, fog between stalks.',
    description:
      'The path narrows to a green tunnel. Bandits who fled the warlord\'s tax now rob travelers for the corruption.',
    monsterLevel: 4,
    enemies: [
      { enemyId: 'oni-imp', name: 'Oni Imp', packSize: [3, 5], experience: 24 },
      { enemyId: 'hooded-bandit', name: 'Hooded Bandit', packSize: [2, 3], experience: 30 },
      { enemyId: 'gaunt-wolf', name: 'Gaunt Wolf', packSize: [3, 4], experience: 20 },
    ],
    nextZoneId: 'howling-hollow',
    destructibles: ['pot', 'crate', 'shrine-lantern'],
    waypoint: true,
    estimatedMinutesFirstRun: 22,
    worldSizeMeters: { width: 84, depth: 64 },
    enemyPackCount: 12,
    randomEventSlots: 2,
  },
  {
    id: 'howling-hollow',
    name: 'The Howling Hollow',
    routeOrder: 4,
    kind: 'route',
    theme: 'A wolf den in the bamboo hillside: bone piles, dragged-in armor, pups crying in the dark.',
    description:
      'The pack that took the bridge road nests here. Diana\'s trail goes cold in the bones — but the corruption herding these beasts does not.',
    monsterLevel: 5,
    enemies: [
      { enemyId: 'gaunt-wolf', name: 'Gaunt Wolf', packSize: [3, 5], experience: 26 },
      { enemyId: 'wolf-pup-swarm', name: 'Wolf Pup Swarm', packSize: [4, 6], experience: 14 },
      { enemyId: 'oni-imp', name: 'Oni Imp', packSize: [2, 4], experience: 28 },
    ],
    bossId: 'mother-of-fangs',
    nextZoneId: 'drowned-terraces',
    destructibles: ['crate', 'pot', 'barrel'],
    waypoint: false,
    estimatedMinutesFirstRun: 18,
    worldSizeMeters: { width: 64, depth: 52 },
    enemyPackCount: 10,
    randomEventSlots: 2,
  },
  {
    id: 'drowned-terraces',
    name: 'Drowned Rice Terraces',
    routeOrder: 5,
    kind: 'route',
    theme: 'Flooded mirror terraces, rotting waterwheels, drowned scarecrows, grey-green mist.',
    description:
      'The sluice gate is shut and the terraces drown a little more each day. The bellkeeper who tended the water still tends it — dead, and unwilling to stop.',
    monsterLevel: 5,
    enemies: [
      { enemyId: 'drowned-farmer', name: 'Drowned Farmer', packSize: [3, 5], experience: 30 },
      { enemyId: 'oni-imp', name: 'Oni Imp', packSize: [3, 4], experience: 26 },
      { enemyId: 'marsh-spitter', name: 'Marsh Spitter', packSize: [1, 2], experience: 38 },
    ],
    gateBossId: 'goro-bellkeeper',
    bossId: 'goro-bellkeeper',
    nextZoneId: 'ashigaru-watchtower',
    destructibles: ['barrel', 'pot', 'crate'],
    waypoint: false,
    estimatedMinutesFirstRun: 22,
    worldSizeMeters: { width: 80, depth: 60 },
    enemyPackCount: 12,
    randomEventSlots: 2,
  },
  {
    id: 'ashigaru-watchtower',
    name: 'Watchtower of the Ashigaru',
    routeOrder: 6,
    kind: 'route',
    theme: 'A leaning wooden watchtower on a pine ridge, tattered banners, European stone footings.',
    description:
      'The pass garrison deserted years ago — all but their captain, who still collects the toll in blood. He holds the pass key.',
    monsterLevel: 7,
    enemies: [
      { enemyId: 'deserter-ashigaru', name: 'Deserter Ashigaru', packSize: [2, 4], experience: 40 },
      { enemyId: 'hooded-bandit', name: 'Hooded Bandit', packSize: [3, 4], experience: 36 },
      { enemyId: 'tower-archer', name: 'Tower Archer', packSize: [1, 2], experience: 46 },
    ],
    gateBossId: 'captain-daigo',
    bossId: 'captain-daigo',
    nextZoneId: 'shrine-of-fallen-lanterns',
    destructibles: ['crate', 'barrel', 'shrine-lantern'],
    waypoint: true,
    estimatedMinutesFirstRun: 18,
    worldSizeMeters: { width: 64, depth: 56 },
    enemyPackCount: 10,
    randomEventSlots: 1,
  },
  {
    id: 'shrine-of-fallen-lanterns',
    name: 'Shrine of Fallen Lanterns',
    routeOrder: 7,
    kind: 'route',
    theme: 'Stone lanterns toppled in rows, talisman papers, a shrine drowned in emerald gloom.',
    description:
      'Every lantern here was lit for a dead villager. Something has been blowing them out — and wearing the shrine maiden\'s face.',
    monsterLevel: 8,
    enemies: [
      { enemyId: 'lantern-wisp', name: 'Lantern Wisp', packSize: [2, 4], experience: 44 },
      { enemyId: 'shrine-acolyte', name: 'Shrine Acolyte', packSize: [2, 3], experience: 50 },
      { enemyId: 'drowned-farmer', name: 'Drowned Farmer', packSize: [3, 4], experience: 38 },
    ],
    gateBossId: 'hina-lantern-witch',
    bossId: 'hina-lantern-witch',
    nextZoneId: 'bramble-gate',
    destructibles: ['shrine-lantern', 'pot', 'crate'],
    waypoint: false,
    estimatedMinutesFirstRun: 18,
    worldSizeMeters: { width: 68, depth: 56 },
    enemyPackCount: 10,
    randomEventSlots: 2,
  },
  {
    id: 'bramble-gate',
    name: 'The Bramble Gate',
    routeOrder: 8,
    kind: 'route',
    theme: 'A wall of black thorn across the valley mouth, oni totems, hanging cages.',
    description:
      'The corruption grew a gate and set an oni chief to keep it. Past him, the grove itself is waiting.',
    monsterLevel: 10,
    enemies: [
      { enemyId: 'oni-brute', name: 'Oni Brute', packSize: [1, 2], experience: 72 },
      { enemyId: 'oni-imp', name: 'Oni Imp', packSize: [4, 6], experience: 34 },
      { enemyId: 'thorn-hound', name: 'Thorn Hound', packSize: [2, 3], experience: 52 },
    ],
    gateBossId: 'gantetsu-oni-chief',
    bossId: 'gantetsu-oni-chief',
    nextZoneId: 'corrupted-grove',
    destructibles: ['barrel', 'crate', 'shrine-lantern', 'pot'],
    waypoint: true,
    estimatedMinutesFirstRun: 15,
    worldSizeMeters: { width: 60, depth: 48 },
    enemyPackCount: 8,
    randomEventSlots: 1,
  },
  {
    id: 'corrupted-grove',
    name: 'The Corrupted Grove',
    routeOrder: 9,
    kind: 'route',
    theme: 'Ancient cedars, glowing green cracks in bark and earth, roots like veins, heavy fog.',
    description:
      'Elderroot, the valley\'s guardian spirit, has rotted from the inside. Kill the heart of the rot and Act 1 ends — the tomb below opens.',
    monsterLevel: 12,
    enemies: [
      { enemyId: 'root-spawn', name: 'Root Spawn', packSize: [3, 5], experience: 48 },
      { enemyId: 'thorn-hound', name: 'Thorn Hound', packSize: [2, 3], experience: 56 },
    ],
    nextZoneId: 'treant-arena',
    destructibles: ['pot', 'shrine-lantern'],
    waypoint: false,
    estimatedMinutesFirstRun: 18,
    worldSizeMeters: { width: 76, depth: 64 },
    enemyPackCount: 12,
    randomEventSlots: 1,
  },
  {
    id: 'treant-arena',
    name: 'Heart of the Grove',
    routeOrder: 10,
    kind: 'arena',
    theme: 'A ring of petrified ancestors around one vast corrupted tree, roots pulsing with ember light.',
    description:
      'Elderroot waits here, and a child-sized red ribbon is snagged on a root. Kill the heart of the rot and Act 1 ends — the tomb below opens.',
    monsterLevel: 12,
    enemies: [
      { enemyId: 'root-spawn', name: 'Root Spawn', packSize: [3, 5], experience: 48 },
    ],
    bossId: 'elderroot',
    destructibles: ['pot', 'shrine-lantern'],
    waypoint: false,
    estimatedMinutesFirstRun: 10,
    worldSizeMeters: { width: 44, depth: 44 },
    enemyPackCount: 2,
    randomEventSlots: 0,
  },
  // --- Secret areas (optional, puzzle-unlocked, better loot) ---
  {
    id: 'sunken-bell-shrine',
    name: 'Sunken Bell Shrine',
    routeOrder: 0,
    kind: 'secret',
    theme: 'A shrine sunk into the terrace mud, three bronze bells half-buried in black water.',
    description: 'Branch off the Drowned Terraces. The bells remember the order they were rung.',
    monsterLevel: 7,
    enemies: [
      { enemyId: 'lantern-wisp', name: 'Lantern Wisp', packSize: [2, 3], experience: 48 },
    ],
    bossId: 'bell-warden',
    destructibles: ['pot', 'shrine-lantern'],
    puzzle:
      'Ring the three shrine bells in the order carved on the drowned torii (small, large, medium). Wrong order spawns wisps and resets. Correct order raises the shrine floor and wakes the Bell Warden.',
    waypoint: false,
    estimatedMinutesFirstRun: 8,
    worldSizeMeters: { width: 36, depth: 36 },
    enemyPackCount: 4,
    randomEventSlots: 0,
  },
  {
    id: 'moonlit-bamboo-clearing',
    name: 'Moonlit Bamboo Clearing',
    routeOrder: 0,
    kind: 'secret',
    theme: 'A perfect circle of pale bamboo, moonlight pooling like water, four stone lanterns.',
    description: 'Branch off the Bamboo Thicket. Something white watches from between the stalks.',
    monsterLevel: 6,
    enemies: [],
    bossId: 'white-stag-revenant',
    destructibles: ['shrine-lantern'],
    puzzle:
      'Light all four stone lanterns (attack to ignite) before the first flame dies — each burns 20 seconds. All four lit at once summons the White Stag Revenant.',
    waypoint: false,
    estimatedMinutesFirstRun: 8,
    worldSizeMeters: { width: 36, depth: 36 },
    enemyPackCount: 4,
    randomEventSlots: 0,
  },
  {
    id: 'root-cellar',
    name: 'The Root Cellar',
    routeOrder: 0,
    kind: 'secret',
    theme: 'Beneath Emberfall Village: root-choked stone, silk webs, old sake barrels.',
    description: 'Under the village storehouse. The sake went missing long before the wolves came.',
    monsterLevel: 5,
    enemies: [
      { enemyId: 'cellar-spiderling', name: 'Cellar Spiderling', packSize: [4, 6], experience: 22 },
    ],
    bossId: 'widow-of-the-cellar',
    destructibles: ['barrel', 'crate', 'pot'],
    puzzle:
      'Break the three web-sealed sake barrels (destructibles) scattered in the cellar. The third barrel\'s crash wakes the Widow of the Cellar.',
    waypoint: false,
    estimatedMinutesFirstRun: 8,
    worldSizeMeters: { width: 32, depth: 32 },
    enemyPackCount: 4,
    randomEventSlots: 0,
  },
];

export function zoneById(zoneId: ZoneId): ZoneDefinition {
  const found = ACT1_ZONES.find((zone) => zone.id === zoneId);
  if (!found) {
    throw new Error(`Unknown zone: ${zoneId}`);
  }
  return found;
}

// Main route in play order (hub -> final arena).
export const ACT1_ROUTE: ZoneDefinition[] = ACT1_ZONES.filter(
  (zone) => zone.routeOrder > 0,
).sort((first, second) => first.routeOrder - second.routeOrder);

export const ACT1_SECRET_ZONES: ZoneDefinition[] = ACT1_ZONES.filter(
  (zone) => zone.kind === 'secret',
);

// Progress state: which gate bosses are dead. A zone is reachable when
// every earlier gate on the route is dead.
export interface RouteProgress {
  defeatedBossIds: string[];
}

export function isZoneUnlocked(zoneId: ZoneId, progress: RouteProgress): boolean {
  const zone = zoneById(zoneId);
  if (zone.kind === 'secret') {
    // Secrets branch off route zones; reachable once their parent area is.
    // Parentage is by monster level proximity — simply require the route
    // to have reached a zone of equal or higher order than the secret's
    // level band. Kept simple: secrets unlock with the whole act start,
    // the puzzle is the real gate.
    return true;
  }
  return ACT1_ROUTE.filter((routeZone) => routeZone.routeOrder < zone.routeOrder).every(
    (earlierZone) =>
      !earlierZone.gateBossId || progress.defeatedBossIds.includes(earlierZone.gateBossId),
  );
}
