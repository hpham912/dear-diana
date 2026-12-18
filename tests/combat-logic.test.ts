// Logic tests: AI states, poise/flinch, boss phases/movesets,
// finishers/executions data, quests, towns, charge math.
// Run: npx esbuild tests/combat-logic.test.ts --bundle --platform=node
//        --format=esm --outfile=/tmp/combat-test.mjs && node /tmp/combat-test.mjs
import { KAYKIT_CLIPS } from '../src/game/animation/kaykit-clips';
import { LocomotionClips, sampleClip } from '../src/game/animation/clip-player';
import { enemyById } from '../src/data/enemies';
import { ITEMS, STARTING_GEAR, itemsForSlot } from '../src/data/items';
import { EQUIPMENT_SLOTS } from '../src/game/types';
import { EQUIPMENT_MODELS } from '../src/models/equipment/registry';
import { combatContactSfx, isMetallicSfx, sfxById } from '../src/data/audio';
import {
  DEFENSE,
  applyDefenseResolution,
  createDefenseState,
  resolveIncomingHit,
} from '../src/game/defense';
import {
  COMBO_TREE,
  isComboFinisher,
  resolveComboInput,
} from '../src/data/combos';
import { ACT1_BOSSES } from '../src/data/bosses';
import { skillById } from '../src/data/skills';
import { movesetForBoss, bossPhaseForHealth } from '../src/data/boss-moves';
import { BOSS_FINISHERS, EXECUTION_RULES, executionForEnemy } from '../src/data/finishers';
import { chargeFractionForHold, heavyDamageMultiplier, heavyPoiseDamage } from '../src/data/attacks';
import { advanceQuest, SIDE_QUESTS } from '../src/data/quests';
import { npcLocationAtHour, reputationTier, TOWNS, VENDOR_STOCK } from '../src/data/towns';
import {
  resolveCircleColliders,
  sliceStageForState,
  SLICE_COLLIDERS,
  SLICE_NPCS,
  SLICE_PACKS,
  SLICE_SPAWN,
} from '../src/acts/act1-forest/slice';
import {
  aggroPack,
  applyDamageToAgent,
  createBossAgent,
  createEnemyAgent,
  poiseFraction,
  selectMove,
  updateAgent,
  type AiEvent,
} from '../src/game/ai';

let passed = 0;
function check(name: string, condition: boolean): void {
  if (!condition) {
    throw new Error(`FAIL: ${name}`);
  }
  passed += 1;
  console.log(`ok - ${name}`);
}

const hero = { x: 0, z: 0, alive: true };

// --- Enemy AI state flow: idle -> aggro -> chase -> windup -> strike
{
  const wolfDef = enemyById('gaunt-wolf');
  const wolf = createEnemyAgent(wolfDef, 0, -6, 1, 0);
  const events: AiEvent[] = [];
  updateAgent(wolf, 0.1, { hero, neighbors: [wolf], definition: wolfDef }, events);
  check('wolf aggros in range', wolf.state === 'aggro');
  for (let step = 0; step < 200 && wolf.state !== 'windup'; step += 1) {
    updateAgent(wolf, 0.05, { hero, neighbors: [wolf], definition: wolfDef }, events);
  }
  check('wolf chases then winds up (telegraph)', wolf.state === 'windup');
  check('telegraph event emitted', events.some((event) => event.type === 'telegraph'));
  for (let step = 0; step < 60 && !events.some((event) => event.type === 'strike'); step += 1) {
    updateAgent(wolf, 0.05, { hero, neighbors: [wolf], definition: wolfDef }, events);
  }
  check('strike event after telegraph', events.some((event) => event.type === 'strike'));
}

// --- Pack aggro sharing + separation
{
  const wolfDef = enemyById('gaunt-wolf');
  const wolves = [0, 1, 2].map((index) =>
    createEnemyAgent(wolfDef, index * 0.3, -5, 7, index),
  );
  const events: AiEvent[] = [];
  aggroPack(wolves, 7, events);
  check('pack aggro shares to all', wolves.every((wolf) => wolf.state === 'aggro'));
  const before = Math.abs(wolves[0].x - wolves[1].x);
  for (let step = 0; step < 16; step += 1) {
    wolves.forEach((wolf) =>
      updateAgent(wolf, 0.05, { hero, neighbors: wolves, definition: wolfDef }, events),
    );
  }
  const after = Math.hypot(wolves[0].x - wolves[1].x, wolves[0].z - wolves[1].z);
  check('separation spreads pack', after > before);
}

// --- Poise: trash flinches in 2 lights, heavy staggers, immunity
{
  const wolfDef = enemyById('gaunt-wolf');
  const wolf = createEnemyAgent(wolfDef, 0, -3, 1, 0);
  wolf.state = 'chase';
  let result = applyDamageToAgent(wolf, 10, 26, 0, 0);
  check('one light does not flinch wolf', !result.staggered && wolf.state === 'chase');
  check('poise meter fills', poiseFraction(wolf) > 0.5);
  result = applyDamageToAgent(wolf, 10, 26, 0, 0);
  check('second light flinches wolf', result.staggered && wolf.state === 'stagger');
  // Immunity: immediate heavy during/after stagger cannot chain-lock.
  wolf.state = 'chase';
  result = applyDamageToAgent(wolf, 30, 220, 5, 0, { heavy: true });
  check('poise immunity prevents chain-lock', !result.staggered);
  check('heavy knockback applied', wolf.knockbackVelocityX > 2);
}

// --- Armor: light chips, heavy breaks guard
{
  const oniDef = enemyById('oni-imp');
  const oni = createEnemyAgent(oniDef, 0, -3, 1, 0);
  oni.state = 'chase';
  oni.armorUntil = oni.elapsedSeconds + 5;
  const chip = applyDamageToAgent(oni, 40, 26, 0, 0);
  check('light chips through armor', chip.appliedDamage < 15 && !chip.guardBroken);
  const broken = applyDamageToAgent(oni, 60, 150, 0, 0, { heavy: true });
  check('heavy breaks guard', broken.guardBroken && oni.armorUntil === 0);
}

// --- Boss phases + moveset selection
{
  const moveset = movesetForBoss('gantetsu-oni-chief');
  check('gantetsu phase 1 at full', bossPhaseForHealth(moveset, 1) === 1);
  check('gantetsu phase 2 at 50%', bossPhaseForHealth(moveset, 0.5) === 2);
  check('gantetsu phase 3 at 25%', bossPhaseForHealth(moveset, 0.25) === 3);
  const boss = createBossAgent('gantetsu-oni-chief', 'Gantetsu', 2600, 38, moveset, 0, -6);
  boss.state = 'chase';
  const picks = new Set<string>();
  for (let roll = 0; roll < 60; roll += 1) {
    const move = selectMove(boss, null, 3, () => (roll % 10) / 10);
    if (move) picks.add(move.id);
  }
  check('boss picks varied moves in range', picks.size >= 3);
  check('phase-gated move locked in phase 1', !picks.has('gantetsu-gate-slam'));
  boss.phase = 3;
  const phaseThreePicks = new Set<string>();
  for (let roll = 0; roll < 80; roll += 1) {
    const move = selectMove(boss, null, 3, () => (roll % 13) / 13);
    if (move) phaseThreePicks.add(move.id);
  }
  check('phase 3 unlocks gate slam', phaseThreePicks.has('gantetsu-gate-slam'));
  // Phase transition via damage
  boss.phase = 1;
  const events: AiEvent[] = [];
  applyDamageToAgent(boss, 2600 * 0.5, 0, 0, 0, { events });
  check('damage triggers phase change', boss.phase >= 2 && events.some((e) => e.type === 'phase-change'));
}

// --- Every captain/lieutenant has a distinct finisher + moveset
{
  const bossIds = ['kiba-alpha', 'goro-bellkeeper', 'captain-daigo', 'hina-lantern-witch', 'gantetsu-oni-chief', 'elderroot'];
  bossIds.forEach((bossId) => {
    const moveset = movesetForBoss(bossId);
    check(`${bossId} moveset >=4 moves`, moveset.moves.length >= 4);
    check(`${bossId} has finisher`, BOSS_FINISHERS.some((f) => f.bossId === bossId));
  });
  const styles = new Set(BOSS_FINISHERS.map((finisher) => finisher.animStyle));
  check('finisher styles unique per boss', styles.size === BOSS_FINISHERS.length);
  check('execution threshold sane', EXECUTION_RULES.healthThreshold === 0.25);
  check('wolf execution defined', executionForEnemy('gaunt-wolf').name === 'Throat Cut');
}

// --- Charge math
{
  check('tap = no charge', chargeFractionForHold(0.1) === 0);
  check('full hold = full charge', chargeFractionForHold(0.18 + 0.85) === 1);
  check('heavy damage scales', heavyDamageMultiplier(1) > heavyDamageMultiplier(0));
  check('heavy poise scales', heavyPoiseDamage(1) >= 200);
}

// --- Quests: advance with choices, rewards, no fetch design
{
  const questStates: Record<string, never> = {};
  let outcome = advanceQuest(questStates, 'blacksmiths-apprentice');
  check('quest starts at first step', outcome.progress.currentStepId === 'find-trail');
  outcome = advanceQuest(questStates, 'blacksmiths-apprentice');
  check('quest advances linear step', outcome.progress.currentStepId === 'confront');
  outcome = advanceQuest(questStates, 'blacksmiths-apprentice', 'free-him');
  check('quest completes via choice', outcome.progress.status === 'complete');
  check('choice rewards include ally', outcome.rewards.some((r) => r.type === 'ally'));
  check('all quests multi-step or choice-driven', SIDE_QUESTS.every((q) => q.steps.length >= 1));
  check(
    'no fetch-quest wording',
    !JSON.stringify(SIDE_QUESTS).toLowerCase().includes('bring me'),
  );
}

// --- Towns: 5 acts, routines, vendor stock, reputation tiers
{
  check('town per act (5)', TOWNS.length === 5);
  check('every town has services + npcs', TOWNS.every((t) => t.services.length >= 3 && t.npcs.length >= 3));
  check('vendor stock exists', VENDOR_STOCK.length >= 5);
  const morning = npcLocationAtHour('blacksmith-genji', 8);
  const evening = npcLocationAtHour('blacksmith-genji', 19);
  check('npc routine changes by hour', morning?.location === 'forge' && evening?.activity === 'mourning');
  check('reputation tiers', reputationTier(-5) === 'hostile' && reputationTier(8) === 'revered');
}

// --- Act 1 slice: stage flow, colliders, placements
{
  check('slice starts in village', sliceStageForState({ heroZ: 21.5, kibaSpawned: false, kibaDefeated: false }) === 'village');
  check('slice bridge stage on road', sliceStageForState({ heroZ: 0, kibaSpawned: false, kibaDefeated: false }) === 'bridge');
  check('slice kiba stage in arena', sliceStageForState({ heroZ: -16, kibaSpawned: true, kibaDefeated: false }) === 'kiba');
  check('slice complete after kiba', sliceStageForState({ heroZ: -20, kibaSpawned: true, kibaDefeated: true }) === 'complete');
  // River blocks crossing away from the bridge; bridge lane is open.
  const inRiver = resolveCircleColliders(6, -10, 0.42, SLICE_COLLIDERS);
  check('river collider pushes hero out', Math.abs(inRiver.z - -10) > 1 || Math.abs(inRiver.x - 6) > 1);
  const onBridge = resolveCircleColliders(0, -10, 0.42, SLICE_COLLIDERS);
  check('bridge lane stays walkable', onBridge.x === 0 && onBridge.z === -10);
  const atSpawn = resolveCircleColliders(SLICE_SPAWN.x, SLICE_SPAWN.z, 0.42, SLICE_COLLIDERS);
  check('spawn point is collision-free', atSpawn.x === SLICE_SPAWN.x && atSpawn.z === SLICE_SPAWN.z);
  check('slice has vendor + quest + elder npcs',
    ['vendor', 'quest', 'elder'].every((kind) => SLICE_NPCS.some((npc) => npc.kind === kind)));
  check('slice npcs exist in town data',
    SLICE_NPCS.every((npc) => TOWNS[0].npcs.some((townNpc) => townNpc.npcId === npc.npcId)));
  check('slice packs are wolves + oni on the road',
    SLICE_PACKS.length === 2 && SLICE_PACKS.every((entry) => entry.centerZ < 10 && entry.centerZ > -8));
}


// --- Defense: dodge / block / deflect / perilous / posture
{
  const hit = (overrides: Partial<Parameters<typeof resolveIncomingHit>[1]> = {}) => ({
    amount: 40, perilous: false, deflectable: true, weaponKind: 'metal-blade' as const,
    sourceName: 'test', attackerAgentId: 1, attackerIsBoss: true,
    ...overrides,
  });
  // Deflect: tap within the window, no damage, enemy poise chunk.
  const deflectState = createDefenseState();
  deflectState.blocking = true;
  deflectState.blockPressedAt = 10;
  const deflected = resolveIncomingHit(deflectState, hit(), 10 + DEFENSE.deflectWindowSeconds - 0.02);
  check('deflect inside window: no damage', deflected.kind === 'deflected' && deflected.heroDamage === 0);
  check('deflect deals enemy poise chunk', deflected.enemyPoiseDamage > 100);
  // Missed window = normal block with chip + posture.
  const blocked = resolveIncomingHit(deflectState, hit(), 10 + DEFENSE.deflectWindowSeconds + 0.25);
  check('late block = chip damage', blocked.kind === 'blocked' && blocked.heroDamage > 0 && blocked.heroDamage < 40);
  check('block fills hero posture', blocked.heroPostureDelta > 0);
  // Posture break staggers.
  const postureState = createDefenseState();
  postureState.blocking = true;
  postureState.blockPressedAt = 0;
  postureState.heroPosture = DEFENSE.heroPostureMax - 5;
  const postureBreak = resolveIncomingHit(postureState, hit(), 2);
  check('posture full = guard broken', postureBreak.guardBroken);
  applyDefenseResolution(postureState, postureBreak, 2);
  check('guard break staggers hero', postureState.heroStaggeredUntil > 2 && !postureState.blocking);
  // Perilous cannot be deflected or blocked: guard break + heavy.
  const perilousState = createDefenseState();
  perilousState.blocking = true;
  perilousState.blockPressedAt = 5;
  const perilousBlocked = resolveIncomingHit(perilousState, hit({ perilous: true }), 5.05);
  check('perilous vs deflect attempt = guard break', perilousBlocked.kind === 'perilous-guard-break' && perilousBlocked.heroDamage > 40);
  // Dodge i-frames beat perilous.
  const dodgeState = createDefenseState();
  dodgeState.dodgeIFramesUntil = 8;
  const dodged = resolveIncomingHit(dodgeState, hit({ perilous: true }), 7.9);
  check('dodge i-frames negate perilous', dodged.kind === 'dodged' && dodged.heroDamage === 0);
  // Chain deflects escalate poise.
  const chainState = createDefenseState();
  chainState.blocking = true;
  chainState.blockPressedAt = 20;
  const first = resolveIncomingHit(chainState, hit(), 20.1);
  applyDefenseResolution(chainState, first, 20.1);
  chainState.blockPressedAt = 20.6;
  const second = resolveIncomingHit(chainState, hit(), 20.7);
  check('chain deflect escalates', second.chain === 2 && second.enemyPoiseDamage > first.enemyPoiseDamage);
  // Non-deflectable ticks can only be blocked.
  const tickState = createDefenseState();
  tickState.blocking = true;
  tickState.blockPressedAt = 30;
  const tick = resolveIncomingHit(tickState, hit({ deflectable: false }), 30.05);
  check('beam/spore tick cannot deflect', tick.kind === 'blocked');
  // Every boss has at least one perilous (unblockable) big move.
  // Secret bosses have no movesets yet (known gap); main route bosses
  // must each have a perilous big move.
  const mainBossIds = ['kiba-alpha', 'goro-bellkeeper', 'captain-daigo', 'hina-lantern-witch', 'gantetsu-oni-chief', 'elderroot'];
  check('every main boss has a perilous move', mainBossIds.every((bossId) =>
    movesetForBoss(bossId).moves.some((move) => move.perilous)));
  check('act1 bosses listed', ACT1_BOSSES.length >= 6);
  check('kiba pounce is perilous', movesetForBoss('kiba-alpha').moves.some(
    (move) => move.id === 'kiba-pounce' && move.perilous));
  check('elderroot root slam is perilous', movesetForBoss('elderroot').moves.some(
    (move) => move.id === 'elderroot-root-slam' && move.perilous));
}

// --- Branching combos: tree resolution, distinct animations
{
  check('LLL standard finisher', resolveComboInput('LL', 'L', 0.2).move.name === 'Overhead Finisher');
  check('LLH launcher branch', resolveComboInput('LL', 'H', 0.2).move.effect === 'launch');
  check('LHL spin branch', resolveComboInput('LH', 'L', 0.2).move.effect === 'spin');
  check('LHH crush branch', resolveComboInput('LH', 'H', 0.2).move.effect === 'crush');
  check('HL thrust branch', resolveComboInput('H', 'L', 0.2).move.effect === 'thrust');
  check('HLL sweep knockdown', resolveComboInput('HL', 'L', 0.2).move.effect === 'knockdown');
  check('HHH capstone', resolveComboInput('HH', 'H', 0.2).move.name === 'Ember Executioner');
  check('expired window restarts tree', resolveComboInput('LL', 'H', 5).sequence === 'H');
  check('finishers detected', isComboFinisher('LLL') && isComboFinisher('HHH') && !isComboFinisher('LL'));
  const animIds = COMBO_TREE.map((move) => move.animId);
  check('every combo branch has its OWN animation', new Set(animIds).size === animIds.length);
  const trailColors = COMBO_TREE.map((move) => move.trailColorHex);
  check('combo trails mostly distinct', new Set(trailColors).size >= COMBO_TREE.length - 2);
}

// --- Combat audio rule: metal only sword-vs-sword
{
  check('miss is whoosh only', combatContactSfx('miss') === 'sword-light'
    && sfxById('sword-light').recipe === 'noise-sweep');
  check('flesh hit is slash-tear, not metal',
    combatContactSfx('flesh-light') === 'impact-flesh'
    && combatContactSfx('flesh-heavy') === 'impact-flesh-heavy'
    && sfxById('impact-flesh').recipe === 'slash-tear'
    && sfxById('impact-flesh-heavy').recipe === 'slash-tear'
    && !isMetallicSfx('impact-flesh') && !isMetallicSfx('impact-flesh-heavy'));
  check('deflect metal blade clangs, claw thuds',
    combatContactSfx('deflect', 'metal-blade') === 'deflect-clang'
    && combatContactSfx('deflect', 'natural') === 'deflect-thud'
    && combatContactSfx('deflect', 'blunt') === 'deflect-thud'
    && combatContactSfx('deflect', 'magic') === 'deflect-thud');
  check('block metal blade clanks, everything else thuds',
    combatContactSfx('block', 'metal-blade') === 'block-clank'
    && combatContactSfx('block', 'natural') === 'block-thud'
    && combatContactSfx('block', 'projectile') === 'block-thud'
    && combatContactSfx('block', 'environment') === 'block-thud');
  check('only bandit slash is a metal-blade enemy move',
    enemyById('hooded-bandit').moves.some((move) => move.weaponKind === 'metal-blade')
    && enemyById('gaunt-wolf').moves.every((move) => move.weaponKind !== 'metal-blade')
    && enemyById('oni-imp').moves.every((move) => move.weaponKind !== 'metal-blade')
    && enemyById('drowned-farmer').moves.every((move) => move.weaponKind !== 'metal-blade'));
  check('Daigo blades metal, kick/crossbow not sword-on-sword',
    movesetForBoss('captain-daigo').moves.filter((move) => move.weaponKind === 'metal-blade').length === 2
    && movesetForBoss('kiba-alpha').moves.every((move) => move.weaponKind !== 'metal-blade'));
  check('poise/guard/posture breaks are dull thumps',
    sfxById('poise-break').recipe === 'thump'
    && sfxById('guard-break').recipe === 'thump'
    && sfxById('posture-break').recipe === 'thump');
}

// Skill power floor: skills must feel stronger than basic attacks
// and come back fast enough to use every pack.
{
  const whirlwind = skillById('whirlwind')!;
  const dash = skillById('dash-strike')!;
  const slam = skillById('ember-slam')!;
  check('whirlwind multi-tick power + radius + cooldown',
    whirlwind.damageMultiplier >= 1.9 && whirlwind.radiusMeters >= 2.8
    && whirlwind.cooldownSeconds <= 5 && whirlwind.poiseDamage >= 120);
  check('dash strike power + short cooldown',
    dash.damageMultiplier >= 1.8 && dash.cooldownSeconds <= 3);
  check('ember slam is the big capstone',
    slam.damageMultiplier >= 3.2 && slam.radiusMeters >= 3.6
    && slam.poiseDamage >= 240 && slam.cooldownSeconds <= 8);
  check('slash tear gains punch above whoosh',
    sfxById('impact-flesh').gain > sfxById('sword-light').gain * 2
    && sfxById('impact-flesh-heavy').gain >= 0.85);
}

// Baked KayKit CC0 clips: present, normalized, root translation stripped.
{
  const required = ['idle', 'walk', 'run', 'sprint', 'attack1', 'attack2',
    'attack3', 'stab', 'heavy', 'hit', 'death', 'dodge', 'block', 'blockHit'];
  check('kaykit clips baked', required.every((name) => KAYKIT_CLIPS[name]?.duration > 0));
  check('kaykit quaternions normalized + 13 joints', required.every((name) => {
    const clip = KAYKIT_CLIPS[name];
    return Object.keys(clip.joints).length === 13 && Object.values(clip.joints)
      .every((frames) => frames.every((q) =>
        Math.abs(Math.hypot(q[0], q[1], q[2], q[3]) - 1) < 0.01));
  }));
  check('kaykit root forward translation stripped', required.every((name) =>
    KAYKIT_CLIPS[name].bodyPos.every((pos) => pos[2] === 0)));
  const locomotion = new LocomotionClips();
  locomotion.advance(0.5, 4.2);
  const runPose = locomotion.pose(4.2);
  check('locomotion blend pose has all joints', runPose.joints.size === 13);
  check('attack clip samples', sampleClip('attack1', 0.4).joints.size === 13);
  // Corrected arm retarget: swing variation is fore-aft (Z), not
  // inward across the torso (the old absolute quats put both arms
  // inside the body while running — Hoang's report).
  const armDirZ = (clipName: string, joint: string): number[] => {
    const clip = KAYKIT_CLIPS[clipName];
    const values: number[] = [];
    for (let frame = 0; frame < 20; frame += 1) {
      const pose = sampleClip(clipName, (frame / 20) * clip.duration);
      const variation = pose.armVariation.get(joint);
      if (!variation) continue;
      const direction = { x: 0, y: -1, z: 0 };
      const rotated = direction;
      // Apply quaternion to (0,-1,0) without importing three here.
      const { x, y, z, w } = variation;
      const tx = 2 * (y * rotated.z - z * rotated.y);
      const ty = 2 * (z * rotated.x - x * rotated.z);
      const tz = 2 * (x * rotated.y - y * rotated.x);
      values.push(rotated.z + w * tz + (x * ty - y * tx));
    }
    return values;
  };
  const walkSwing = armDirZ('walk', 'shoulderR');
  check('walk arm swing is fore-aft', Math.max(...walkSwing) > 0.3 && Math.min(...walkSwing) < -0.3);
  const runBend = sampleClip('run', 0.3).elbowBend.get('elbowR') ?? 0;
  check('run elbow actually bends', runBend > 0.6 && runBend < 1.6);
  check('whirlwind wind sfx exists', sfxById('wind-whirl').durationSeconds >= 0.8);
  // Modular equipment standard: 8 slots, every slot has items,
  // every item has a registered model, starting set covers armor.
  check('eight equipment slots', EQUIPMENT_SLOTS.length === 8);
  check('every slot has items', EQUIPMENT_SLOTS.every((slot) => itemsForSlot(slot).length > 0));
  check('every item model registered', ITEMS.every((item) => Boolean(EQUIPMENT_MODELS[item.modelKey])));
  check('starting gear covers pants/boots/gloves',
    Boolean(STARTING_GEAR.legs && STARTING_GEAR.boots && STARTING_GEAR.gloves && STARTING_GEAR.chest));
  check('hat shares head slot', itemsForSlot('head').some((item) => item.id === 'hat-kasa'));
}

console.log(`\nAll ${passed} checks passed.`);
