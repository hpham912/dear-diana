// Act 1 route tests: zone order, gate-boss unlock chain, secret
// zones, and cross-data references (bosses / enemies / event
// variants / quests). Pure logic only — no engine, no DOM.
// Run: npx esbuild tests/act1-route.test.ts --bundle --platform=node
//        --format=esm --outfile=/tmp/act1-route-test.mjs && node /tmp/act1-route-test.mjs
import { ACT1_BOSSES } from '../src/data/bosses';
import { ACT1_ENEMIES } from '../src/data/enemies';
import { EVENT_TEMPLATES, EVENT_VARIANTS } from '../src/data/events';
import { SIDE_QUESTS, questById } from '../src/data/quests';
import {
  ACT1_ROUTE,
  ACT1_SECRET_ZONES,
  ACT1_ZONES,
  isZoneUnlocked,
  zoneById,
} from '../src/data/zones';

let passed = 0;
function check(name: string, condition: boolean): void {
  if (!condition) {
    throw new Error(`FAIL: ${name}`);
  }
  passed += 1;
  console.log(`ok - ${name}`);
}

// --- Route shape: exactly 10 zones, orders 1..10, chained by nextZoneId
check('route has 10 zones', ACT1_ROUTE.length === 10);
check(
  'route orders are 1..10 in sequence',
  ACT1_ROUTE.every((zone, index) => zone.routeOrder === index + 1),
);
check(
  'zone ids are unique across route + secrets',
  new Set(ACT1_ZONES.map((zone) => zone.id)).size === ACT1_ZONES.length,
);
check('route starts at the village hub', ACT1_ROUTE[0].id === 'emberfall-village' && ACT1_ROUTE[0].kind === 'hub');
check('route ends at the final arena', ACT1_ROUTE[9].id === 'treant-arena' && ACT1_ROUTE[9].kind === 'arena');
check(
  'nextZoneId chain follows route order',
  ACT1_ROUTE.every((zone, index) =>
    index === ACT1_ROUTE.length - 1
      ? zone.nextZoneId === undefined
      : zone.nextZoneId === ACT1_ROUTE[index + 1].id),
);
check(
  'every nextZoneId resolves via zoneById',
  ACT1_ZONES.every((zone) => !zone.nextZoneId || zoneById(zone.nextZoneId).id === zone.nextZoneId),
);
check(
  'monster level never decreases along the route',
  ACT1_ROUTE.every((zone, index) => index === 0 || zone.monsterLevel >= ACT1_ROUTE[index - 1].monsterLevel),
);

// --- Gates: every gate boss exists in bosses data, in its gate zone
const gateZones = ACT1_ROUTE.filter((zone) => zone.gateBossId);
const bossIds = new Set(ACT1_BOSSES.map((boss) => boss.id));
check('route has gate bosses', gateZones.length > 0);
check(
  'every gate boss exists in bosses data',
  gateZones.every((zone) => bossIds.has(zone.gateBossId as string)),
);
check(
  'gate boss is the boss fought in its zone',
  gateZones.every((zone) => zone.bossId === zone.gateBossId),
);
check(
  'gate bosses are mini-bosses homed in their gate zone',
  gateZones.every((zone) => {
    const boss = ACT1_BOSSES.find((candidate) => candidate.id === zone.gateBossId);
    return boss?.kind === 'mini' && boss.zoneId === zone.id;
  }),
);
check(
  'gate boss ids are unique',
  new Set(gateZones.map((zone) => zone.gateBossId)).size === gateZones.length,
);

// --- Unlock chain: gates must fall in route order to advance
const noProgress = { defeatedBossIds: [] as string[] };
check('hub unlocked at start', isZoneUnlocked('emberfall-village', noProgress));
check('first route zone unlocked at start', isZoneUnlocked('village-outskirts', noProgress));
check(
  'zone past the first gate is locked at start',
  !isZoneUnlocked(ACT1_ROUTE[2].id, noProgress),
);
check('final arena locked at start', !isZoneUnlocked('treant-arena', noProgress));

// Walking the route and killing each gate as reached unlocks the next zone.
{
  const defeatedBossIds: string[] = [];
  let walkOk = true;
  for (const zone of ACT1_ROUTE) {
    if (!isZoneUnlocked(zone.id, { defeatedBossIds })) walkOk = false;
    if (zone.gateBossId) defeatedBossIds.push(zone.gateBossId);
  }
  check('killing gates in order unlocks the whole route', walkOk);
  check(
    'all gates dead unlocks every route zone',
    ACT1_ROUTE.every((zone) => isZoneUnlocked(zone.id, { defeatedBossIds })),
  );
}

// Every single gate is necessary: missing any one keeps the arena locked.
check(
  'each gate is necessary for the final arena',
  gateZones.every((gateZone) => {
    const defeatedBossIds = gateZones
      .map((zone) => zone.gateBossId as string)
      .filter((bossId) => bossId !== gateZone.gateBossId);
    return !isZoneUnlocked('treant-arena', { defeatedBossIds });
  }),
);
// Killing a later gate early does not skip an earlier gate.
check(
  'later gate kill does not skip the first gate',
  !isZoneUnlocked(ACT1_ROUTE[2].id, {
    defeatedBossIds: [gateZones[gateZones.length - 1].gateBossId as string],
  }),
);

// --- Secret zones: off-route, puzzle-gated, secret boss exists
check('three secret zones', ACT1_SECRET_ZONES.length === 3);
check(
  'secret zones are off-route (routeOrder 0, kind secret)',
  ACT1_SECRET_ZONES.every((zone) => zone.routeOrder === 0 && zone.kind === 'secret'),
);
check(
  'secret zones are not on the main route',
  ACT1_SECRET_ZONES.every((zone) => !ACT1_ROUTE.some((routeZone) => routeZone.id === zone.id)),
);
check(
  'every secret zone has a puzzle',
  ACT1_SECRET_ZONES.every((zone) => Boolean(zone.puzzle && zone.puzzle.length > 0)),
);
check(
  'every secret boss exists in bosses data as kind secret',
  ACT1_SECRET_ZONES.every((zone) => {
    const boss = ACT1_BOSSES.find((candidate) => candidate.id === zone.bossId);
    return boss?.kind === 'secret' && boss.zoneId === zone.id;
  }),
);
check(
  'secret zones reachable without gate progress (puzzle is the gate)',
  ACT1_SECRET_ZONES.every((zone) => isZoneUnlocked(zone.id, noProgress)),
);

// --- Event variants: Act 1 content exists and references resolve
const act1Variants = EVENT_VARIANTS.filter((variant) => variant.act === 'act1');
const templateIds = new Set(EVENT_TEMPLATES.map((template) => template.id));
const zoneIds = new Set<string>(ACT1_ZONES.map((zone) => zone.id));
check('act1 event variants exist', act1Variants.length > 0);
check(
  'event variant ids are unique',
  new Set(EVENT_VARIANTS.map((variant) => variant.id)).size === EVENT_VARIANTS.length,
);
check(
  'every act1 variant uses a known template',
  act1Variants.every((variant) => templateIds.has(variant.templateId)),
);
check(
  'every act1 variant zoneId is a known Act 1 zone',
  act1Variants.every((variant) => variant.zoneIds.every((zoneId) => zoneIds.has(zoneId))),
);
check(
  'every act1 variant has choices',
  act1Variants.every((variant) => variant.choices.length > 0),
);

// --- Quests: Act 1 side quests exist and are well-formed
const act1Quests = SIDE_QUESTS.filter((quest) => quest.actId === 'act1');
check('act1 quests exist', act1Quests.length > 0);
check(
  'quest ids are unique',
  new Set(SIDE_QUESTS.map((quest) => quest.id)).size === SIDE_QUESTS.length,
);
check(
  'every act1 quest has steps and resolves via questById',
  act1Quests.every((quest) => quest.steps.length > 0 && questById(quest.id).id === quest.id),
);

// --- Enemy references (last, so a gap here cannot mask the checks
// above): every enemyId spawned by any zone must exist in enemies data.
const enemyIds = new Set(ACT1_ENEMIES.map((enemy) => enemy.id));
const missingEnemyIds = [
  ...new Set(
    ACT1_ZONES.flatMap((zone) => zone.enemies.map((entry) => entry.enemyId)),
  ),
].filter((enemyId) => !enemyIds.has(enemyId));
check(
  `every zone enemyId exists in enemies data (missing: ${missingEnemyIds.join(', ') || 'none'})`,
  missingEnemyIds.length === 0,
);

console.log(`\nAll ${passed} act1-route checks passed.`);
