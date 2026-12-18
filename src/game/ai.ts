import type { BossMoveset } from '../data/boss-moves';
import { bossPhaseForHealth } from '../data/boss-moves';
import type { CombatMoveDefinition, EnemyDefinition } from '../data/enemies';

// Common enemy AI + boss brain. Pure logic, no Three.js: agents live in
// plain {x,z} space so behavior is unit-testable and every act reuses
// the same framework — new acts add enemy/boss data, not new AI code.
//
// The combat system (game/combat.ts) owns rendering and hit resolution;
// this module owns decisions and emits events (telegraph/strike/death)
// for it to execute.

export type AgentState =
  | 'idle'
  | 'aggro' // noticed the hero, brief alert beat before chasing
  | 'chase'
  | 'windup' // telegraphing a move — the dodge window
  | 'attack' // strike is live
  | 'recover' // vulnerable tail after a move
  | 'stagger' // poise broken / punish window
  | 'dead';

export interface HeroTarget {
  x: number;
  z: number;
  alive: boolean;
}

export interface AiEvent {
  type:
    | 'aggro'
    | 'telegraph'
    | 'strike'
    | 'move-end'
    | 'stagger'
    | 'death'
    | 'phase-change'
    | 'intro';
  agentId: number;
  move?: CombatMoveDefinition;
  phase?: number;
}

let nextAgentId = 1;

export interface Agent {
  agentId: number;
  // Enemy definition id, or boss id for bosses.
  definitionId: string;
  name: string;
  isBoss: boolean;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  facingRadians: number;
  health: number;
  maxHealth: number;
  damagePerHit: number;
  moveSpeed: number;
  radiusMeters: number;
  poise: number;
  poiseDamageTaken: number;
  // After a flinch/stagger, poise damage is ignored until this time so
  // bosses can't be chain-locked.
  poiseImmuneUntil: number;
  isElite: boolean;
  knockbackResistance: number;
  state: AgentState;
  stateSeconds: number;
  // Current move being wound up / executed.
  activeMove: CombatMoveDefinition | null;
  // Locked strike target, captured at windup start (telegraph honesty:
  // the ring/line shown is where the hit lands).
  strikeTargetX: number;
  strikeTargetZ: number;
  strikeFacingRadians: number;
  strikeApplied: boolean;
  cooldownReadyAt: Map<string, number>;
  elapsedSeconds: number;
  lastMoveId: string | null;
  packId: number;
  // Surround slot: angle offset around the hero for pack behavior.
  slotAngleRadians: number;
  strafeDirection: number;
  strafeSecondsLeft: number;
  knockbackVelocityX: number;
  knockbackVelocityZ: number;
  // Buffs/debuffs with expiry in agent-local elapsed time.
  speedBuffUntil: number;
  armorUntil: number;
  staggerSecondsLeft: number;
  // Boss-only.
  moveset: BossMoveset | null;
  phase: number;
  introSecondsLeft: number;
  // Extra moves currently enabled (Elderroot lieutenant buffs).
  extraMoves: CombatMoveDefinition[];
  // Movement speed this frame, for animation.
  currentSpeed: number;
}

function baseAgent(partial: Partial<Agent>): Agent {
  return {
    agentId: nextAgentId++,
    definitionId: '',
    name: '',
    isBoss: false,
    x: 0,
    z: 0,
    homeX: 0,
    homeZ: 0,
    facingRadians: 0,
    health: 1,
    maxHealth: 1,
    damagePerHit: 1,
    moveSpeed: 2,
    radiusMeters: 0.45,
    poise: 50,
    poiseDamageTaken: 0,
    poiseImmuneUntil: 0,
    isElite: false,
    knockbackResistance: 0.3,
    state: 'idle',
    stateSeconds: 0,
    activeMove: null,
    strikeTargetX: 0,
    strikeTargetZ: 0,
    strikeFacingRadians: 0,
    strikeApplied: false,
    cooldownReadyAt: new Map(),
    elapsedSeconds: 0,
    lastMoveId: null,
    packId: 0,
    slotAngleRadians: 0,
    strafeDirection: 1,
    strafeSecondsLeft: 0,
    knockbackVelocityX: 0,
    knockbackVelocityZ: 0,
    speedBuffUntil: 0,
    armorUntil: 0,
    staggerSecondsLeft: 0,
    moveset: null,
    phase: 1,
    introSecondsLeft: 0,
    extraMoves: [],
    currentSpeed: 0,
    ...partial,
  };
}

export function createEnemyAgent(
  definition: EnemyDefinition,
  x: number,
  z: number,
  packId: number,
  slotAngleRadians: number,
  options: { elite?: boolean } = {},
): Agent {
  // Elites: same AI/moves, scaled body — more health, damage, and a
  // real poise meter so they flinch like mini-bosses.
  const elite = options.elite ?? false;
  return baseAgent({
    definitionId: definition.id,
    name: elite ? `Elite ${definition.name}` : definition.name,
    isElite: elite,
    x,
    z,
    homeX: x,
    homeZ: z,
    health: definition.maxHealth * (elite ? 3.2 : 1),
    maxHealth: definition.maxHealth * (elite ? 3.2 : 1),
    damagePerHit: definition.damagePerHit * (elite ? 1.45 : 1),
    moveSpeed: definition.moveSpeed * (elite ? 0.95 : 1),
    radiusMeters: definition.radiusMeters * (elite ? 1.3 : 1),
    poise: definition.poise * (elite ? 2.6 : 1),
    knockbackResistance: Math.min(0.9, definition.knockbackResistance + (elite ? 0.25 : 0)),
    packId,
    slotAngleRadians,
    strafeDirection: slotAngleRadians > 0 ? 1 : -1,
  });
}

export function createBossAgent(
  bossId: string,
  name: string,
  maxHealth: number,
  damagePerHit: number,
  moveset: BossMoveset,
  x: number,
  z: number,
  extraMoves: CombatMoveDefinition[] = [],
): Agent {
  return baseAgent({
    definitionId: bossId,
    name,
    isBoss: true,
    x,
    z,
    homeX: x,
    homeZ: z,
    health: maxHealth,
    maxHealth,
    damagePerHit,
    moveSpeed: moveset.moveSpeed,
    radiusMeters: moveset.radiusMeters,
    poise: moveset.poise,
    knockbackResistance: moveset.knockbackResistance,
    moveset,
    extraMoves,
    introSecondsLeft: 1.6,
    state: 'aggro',
  });
}

export function healthFraction(agent: Agent): number {
  return Math.max(0, agent.health / agent.maxHealth);
}

export function isArmored(agent: Agent): boolean {
  return agent.elapsedSeconds < agent.armorUntil;
}

// Poise meter fill for UI (stagger bar under boss HP). 1 = about to flinch.
export function poiseFraction(agent: Agent): number {
  return Math.max(0, Math.min(1, agent.poiseDamageTaken / agent.poise));
}

function setState(agent: Agent, state: AgentState): void {
  agent.state = state;
  agent.stateSeconds = 0;
}

function angleTo(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

function turnToward(agent: Agent, targetRadians: number, maxStepRadians: number): void {
  let delta = targetRadians - agent.facingRadians;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  agent.facingRadians += Math.max(-maxStepRadians, Math.min(maxStepRadians, delta));
}

function moveToward(
  agent: Agent,
  targetX: number,
  targetZ: number,
  speed: number,
  deltaSeconds: number,
): void {
  const offsetX = targetX - agent.x;
  const offsetZ = targetZ - agent.z;
  const distance = Math.hypot(offsetX, offsetZ);
  if (distance < 0.001) {
    return;
  }
  const step = Math.min(distance, speed * deltaSeconds);
  agent.x += (offsetX / distance) * step;
  agent.z += (offsetZ / distance) * step;
  agent.currentSpeed = speed;
}

// Separation: push apart from neighbors so packs surround instead of
// stacking into one blob.
function applySeparation(agent: Agent, neighbors: Agent[], deltaSeconds: number): void {
  neighbors.forEach((neighbor) => {
    if (neighbor === agent || neighbor.state === 'dead') {
      return;
    }
    const offsetX = agent.x - neighbor.x;
    const offsetZ = agent.z - neighbor.z;
    const distance = Math.hypot(offsetX, offsetZ);
    const minDistance = agent.radiusMeters + neighbor.radiusMeters + 0.25;
    if (distance > 0.001 && distance < minDistance) {
      const push = ((minDistance - distance) / minDistance) * 4.5 * deltaSeconds;
      agent.x += (offsetX / distance) * push;
      agent.z += (offsetZ / distance) * push;
    }
  });
}

function availableMoves(agent: Agent, definition: EnemyDefinition | null): CombatMoveDefinition[] {
  if (agent.isBoss && agent.moveset) {
    return [...agent.moveset.moves, ...agent.extraMoves];
  }
  return definition?.moves ?? [];
}

function moveReady(agent: Agent, move: CombatMoveDefinition, distanceToHero: number): boolean {
  if (agent.elapsedSeconds < (agent.cooldownReadyAt.get(move.id) ?? 0)) {
    return false;
  }
  if (distanceToHero > move.rangeMeters) {
    return false;
  }
  if (move.minRangeMeters !== undefined && distanceToHero < move.minRangeMeters) {
    return false;
  }
  if (agent.isBoss && move.phase !== undefined && agent.phase < move.phase) {
    return false;
  }
  return true;
}

// Weighted pick among ready moves; avoids repeating the last move when
// an alternative exists so bosses feel varied, not looped.
export function selectMove(
  agent: Agent,
  definition: EnemyDefinition | null,
  distanceToHero: number,
  random: () => number = Math.random,
): CombatMoveDefinition | null {
  const ready = availableMoves(agent, definition).filter((move) =>
    moveReady(agent, move, distanceToHero),
  );
  if (ready.length === 0) {
    return null;
  }
  const varied = ready.filter((move) => move.id !== agent.lastMoveId);
  const pool = varied.length > 0 ? varied : ready;
  const totalWeight = pool.reduce((sum, move) => sum + (move.weight ?? 1), 0);
  let roll = random() * totalWeight;
  for (const move of pool) {
    roll -= move.weight ?? 1;
    if (roll <= 0) {
      return move;
    }
  }
  return pool[pool.length - 1];
}

function startMove(
  agent: Agent,
  move: CombatMoveDefinition,
  hero: HeroTarget,
  events: AiEvent[],
): void {
  agent.activeMove = move;
  agent.lastMoveId = move.id;
  agent.strikeApplied = false;
  // Lock the strike target now: telegraphs never lie.
  agent.strikeTargetX = hero.x;
  agent.strikeTargetZ = hero.z;
  agent.strikeFacingRadians = angleTo(agent.x, agent.z, hero.x, hero.z);
  agent.facingRadians = agent.strikeFacingRadians;
  const cooldownScale = agent.isBoss && agent.moveset
    ? agent.moveset.phases[agent.phase - 1].cooldownMultiplier
    : 1;
  agent.cooldownReadyAt.set(
    move.id,
    agent.elapsedSeconds + move.cooldownSeconds * cooldownScale,
  );
  setState(agent, 'windup');
  events.push({ type: 'telegraph', agentId: agent.agentId, move });
}

export interface DamageResult {
  died: boolean;
  staggered: boolean;
  guardBroken: boolean;
  appliedDamage: number;
}

// Hero damage lands here. Light hits chip through armor; a charged
// heavy breaks guard/armor outright and dumps huge poise damage —
// that is how the player opens punish windows on armored bosses.
export function applyDamageToAgent(
  agent: Agent,
  rawDamage: number,
  poiseDamage: number,
  knockbackX: number,
  knockbackZ: number,
  options: { heavy?: boolean; events?: AiEvent[] } = {},
): DamageResult {
  if (agent.state === 'dead') {
    return { died: false, staggered: false, guardBroken: false, appliedDamage: 0 };
  }
  const events = options.events ?? [];
  let guardBroken = false;
  let appliedDamage = rawDamage;
  if (isArmored(agent)) {
    if (options.heavy) {
      agent.armorUntil = 0;
      guardBroken = true;
    } else {
      appliedDamage = rawDamage * 0.25; // chip damage through guard
    }
  }
  const punishBonus = agent.state === 'stagger' ? 1.5 : 1;
  appliedDamage *= punishBonus;
  agent.health -= appliedDamage;

  const knockbackScale = 1 - agent.knockbackResistance;
  agent.knockbackVelocityX += knockbackX * knockbackScale;
  agent.knockbackVelocityZ += knockbackZ * knockbackScale;

  if (agent.state === 'idle') {
    setState(agent, 'aggro');
    events.push({ type: 'aggro', agentId: agent.agentId });
  }

  if (agent.health <= 0) {
    agent.health = 0;
    setState(agent, 'dead');
    events.push({ type: 'death', agentId: agent.agentId });
    return { died: true, staggered: false, guardBroken, appliedDamage };
  }

  // Poise meter: light hits add a little, heavy/skills add a lot.
  // Crossing the threshold flinches — cancels the current move, kneel
  // pose + punish window (bonus damage while staggered) — then the
  // meter resets with brief immunity so it can't chain-lock.
  let staggered = false;
  if (agent.elapsedSeconds >= agent.poiseImmuneUntil && agent.state !== 'stagger') {
    agent.poiseDamageTaken += poiseDamage * (guardBroken ? 2 : 1);
    if (agent.poiseDamageTaken >= agent.poise) {
      agent.poiseDamageTaken = 0;
      agent.activeMove = null;
      agent.staggerSecondsLeft = agent.isBoss ? 1.8 : agent.isElite ? 1.3 : 0.9;
      agent.poiseImmuneUntil =
        agent.elapsedSeconds + agent.staggerSecondsLeft + (agent.isBoss ? 4 : 2.5);
      setState(agent, 'stagger');
      staggered = true;
      events.push({ type: 'stagger', agentId: agent.agentId });
    }
  }

  // Boss phase transitions.
  if (agent.isBoss && agent.moveset) {
    const newPhase = bossPhaseForHealth(agent.moveset, healthFraction(agent));
    if (newPhase > agent.phase) {
      agent.phase = newPhase;
      agent.activeMove = null;
      agent.staggerSecondsLeft = 1.1; // roar beat — free hits, then scarier
      setState(agent, 'stagger');
      events.push({ type: 'phase-change', agentId: agent.agentId, phase: newPhase });
    }
  }

  return { died: false, staggered, guardBroken, appliedDamage };
}

export interface AgentUpdateContext {
  hero: HeroTarget;
  neighbors: Agent[];
  definition: EnemyDefinition | null;
  random?: () => number;
}

// One AI tick. Movement integrates into agent.x/z; strike events tell
// the combat system when/where hits land.
export function updateAgent(
  agent: Agent,
  deltaSeconds: number,
  context: AgentUpdateContext,
  events: AiEvent[],
): void {
  const { hero, neighbors, definition } = context;
  agent.elapsedSeconds += deltaSeconds;
  agent.stateSeconds += deltaSeconds;
  agent.currentSpeed = 0;
  // Poise meter decays if the player backs off — pressure is rewarded.
  if (agent.state !== 'stagger' && agent.poiseDamageTaken > 0) {
    agent.poiseDamageTaken = Math.max(
      0,
      agent.poiseDamageTaken - agent.poise * 0.045 * deltaSeconds,
    );
  }

  // Knockback decay applies in every state.
  agent.x += agent.knockbackVelocityX * deltaSeconds;
  agent.z += agent.knockbackVelocityZ * deltaSeconds;
  // Gentler decay: hits visibly launch enemies (~0.26s of travel).
  const knockbackDecay = Math.pow(0.015, deltaSeconds);
  agent.knockbackVelocityX *= knockbackDecay;
  agent.knockbackVelocityZ *= knockbackDecay;

  if (agent.state === 'dead') {
    return;
  }

  const distanceToHero = Math.hypot(hero.x - agent.x, hero.z - agent.z);
  const distanceFromHome = Math.hypot(agent.x - agent.homeX, agent.z - agent.homeZ);
  const speedMultiplier =
    (agent.elapsedSeconds < agent.speedBuffUntil ? 1.35 : 1) *
    (agent.isBoss && agent.moveset
      ? agent.moveset.phases[agent.phase - 1].moveSpeedMultiplier
      : 1);
  const speed = agent.moveSpeed * speedMultiplier;

  switch (agent.state) {
    case 'idle': {
      // Slow patrol turn; aggro on proximity (pack aggro handled by
      // the combat system sharing the event to packmates).
      agent.facingRadians += Math.sin(agent.elapsedSeconds * 0.5 + agent.agentId) * deltaSeconds * 0.4;
      const aggroRange = definition?.aggroRangeMeters ?? 10;
      if (hero.alive && distanceToHero <= aggroRange) {
        setState(agent, 'aggro');
        events.push({ type: 'aggro', agentId: agent.agentId });
      }
      break;
    }
    case 'aggro': {
      turnToward(agent, angleTo(agent.x, agent.z, hero.x, hero.z), deltaSeconds * 6);
      const alertSeconds = agent.isBoss ? agent.introSecondsLeft : 0.35;
      if (agent.stateSeconds >= alertSeconds) {
        if (agent.isBoss) {
          events.push({ type: 'intro', agentId: agent.agentId });
        }
        setState(agent, 'chase');
      }
      break;
    }
    case 'chase': {
      if (!hero.alive) {
        setState(agent, 'idle');
        break;
      }
      // Leash: dragged too far from home and hero escaped — give up.
      const leashRange = definition?.leashRangeMeters ?? 40;
      if (!agent.isBoss && distanceFromHome > leashRange && distanceToHero > 10) {
        moveToward(agent, agent.homeX, agent.homeZ, speed, deltaSeconds);
        if (distanceFromHome < 0.6) {
          agent.health = agent.maxHealth;
          setState(agent, 'idle');
        }
        break;
      }

      // Try to start a move first.
      const move = selectMove(agent, definition, distanceToHero, context.random);
      // Enemies also need a short decision beat so packs don't all
      // wind up on the same frame.
      const decisionReady = agent.stateSeconds > 0.12 + (agent.agentId % 5) * 0.05;
      if (move && decisionReady) {
        startMove(agent, move, hero, events);
        break;
      }

      // Steering per behavior.
      const behavior = definition?.behavior;
      if (behavior === 'pack-circle') {
        // Hold a ring slot around the hero, circling, until a lunge
        // is ready — this is what makes wolves surround.
        const ringRadius = definition?.circleRadiusMeters ?? 2.6;
        const orbitAngle =
          Math.atan2(agent.x - hero.x, agent.z - hero.z) +
          deltaSeconds * 0.55 * agent.strafeDirection;
        const slotX = hero.x + Math.sin(orbitAngle + agent.slotAngleRadians * 0.6) * ringRadius;
        const slotZ = hero.z + Math.cos(orbitAngle + agent.slotAngleRadians * 0.6) * ringRadius;
        if (distanceToHero > ringRadius + 0.4) {
          moveToward(agent, hero.x, hero.z, speed, deltaSeconds);
        } else {
          moveToward(agent, slotX, slotZ, speed * 0.75, deltaSeconds);
        }
      } else if (behavior === 'strafer') {
        agent.strafeSecondsLeft -= deltaSeconds;
        if (agent.strafeSecondsLeft <= 0) {
          agent.strafeDirection *= -1;
          agent.strafeSecondsLeft = 1.2 + (agent.agentId % 3) * 0.5;
        }
        const preferredRange = 2.6;
        const radialX = (agent.x - hero.x) / Math.max(distanceToHero, 0.001);
        const radialZ = (agent.z - hero.z) / Math.max(distanceToHero, 0.001);
        const tangentX = -radialZ * agent.strafeDirection;
        const tangentZ = radialX * agent.strafeDirection;
        const radialPush = distanceToHero > preferredRange ? -1 : distanceToHero < 1.6 ? 0.7 : 0;
        moveToward(
          agent,
          agent.x + tangentX * 2 + radialX * radialPush * 2,
          agent.z + tangentZ * 2 + radialZ * radialPush * 2,
          speed * 0.85,
          deltaSeconds,
        );
      } else if (agent.isBoss && agent.moveset) {
        // Bosses hold their preferred range band, strafing slowly.
        const preferred = agent.moveset.preferredRangeMeters;
        if (distanceToHero > preferred + 0.6) {
          moveToward(agent, hero.x, hero.z, speed, deltaSeconds);
        } else if (distanceToHero < preferred - 1.2 && preferred > 3) {
          moveToward(
            agent,
            agent.x + (agent.x - hero.x),
            agent.z + (agent.z - hero.z),
            speed * 0.7,
            deltaSeconds,
          );
        } else {
          const orbitAngle = Math.atan2(agent.x - hero.x, agent.z - hero.z) + deltaSeconds * 0.3;
          moveToward(
            agent,
            hero.x + Math.sin(orbitAngle) * preferred,
            hero.z + Math.cos(orbitAngle) * preferred,
            speed * 0.55,
            deltaSeconds,
          );
        }
      } else {
        // Brute / shambler: straight at the hero, shambler weaves.
        const weave = behavior === 'shambler' ? Math.sin(agent.elapsedSeconds * 2.2 + agent.agentId) * 0.5 : 0;
        const targetAngle = angleTo(agent.x, agent.z, hero.x, hero.z) + weave * 0.25;
        moveToward(
          agent,
          agent.x + Math.sin(targetAngle) * 3,
          agent.z + Math.cos(targetAngle) * 3,
          speed,
          deltaSeconds,
        );
      }
      turnToward(agent, angleTo(agent.x, agent.z, hero.x, hero.z), deltaSeconds * 5);
      applySeparation(agent, neighbors, deltaSeconds);
      break;
    }
    case 'windup': {
      const move = agent.activeMove;
      if (!move) {
        setState(agent, 'chase');
        break;
      }
      // Slight tracking during early windup for melee, none for
      // committed charges/AoE — telegraphs stay honest.
      if (move.kind === 'melee-arc' && agent.stateSeconds < move.telegraphSeconds * 0.5) {
        turnToward(agent, angleTo(agent.x, agent.z, hero.x, hero.z), deltaSeconds * 2.2);
        agent.strikeFacingRadians = agent.facingRadians;
      }
      if (agent.stateSeconds >= move.telegraphSeconds) {
        setState(agent, 'attack');
        events.push({ type: 'strike', agentId: agent.agentId, move });
      }
      break;
    }
    case 'attack': {
      const move = agent.activeMove;
      if (!move) {
        setState(agent, 'chase');
        break;
      }
      if (move.kind === 'charge') {
        // Dash along the locked line, overshooting the strike target.
        const chargeSpeed = 11;
        const directionX = Math.sin(agent.strikeFacingRadians);
        const directionZ = Math.cos(agent.strikeFacingRadians);
        agent.x += directionX * chargeSpeed * deltaSeconds;
        agent.z += directionZ * chargeSpeed * deltaSeconds;
        agent.currentSpeed = chargeSpeed;
        // Dash-bite chains re-aim between bites.
        if (move.id.includes('dash-bites')) {
          const biteIndex = Math.floor(agent.stateSeconds / (move.activeSeconds / 3));
          const nextBiteAt = ((biteIndex + 1) * move.activeSeconds) / 3;
          if (agent.stateSeconds + deltaSeconds >= nextBiteAt && biteIndex < 2) {
            agent.strikeFacingRadians = angleTo(agent.x, agent.z, hero.x, hero.z);
            agent.facingRadians = agent.strikeFacingRadians;
            events.push({ type: 'strike', agentId: agent.agentId, move });
          }
        }
      }
      if (agent.stateSeconds >= move.activeSeconds) {
        events.push({ type: 'move-end', agentId: agent.agentId, move });
        agent.activeMove = null;
        if (move.punishWindowSeconds && agent.isBoss) {
          agent.staggerSecondsLeft = move.punishWindowSeconds;
          setState(agent, 'stagger');
          events.push({ type: 'stagger', agentId: agent.agentId, move });
        } else {
          setState(agent, 'recover');
        }
      }
      break;
    }
    case 'recover': {
      const recoverSeconds = agent.lastMoveId
        ? (availableMoves(agent, definition).find((move) => move.id === agent.lastMoveId)
            ?.recoverySeconds ?? 0.5)
        : 0.5;
      // Bandits hop back after their combo.
      if (definition?.behavior === 'strafer' && agent.stateSeconds < 0.25) {
        const awayX = (agent.x - hero.x) / Math.max(distanceToHero, 0.001);
        const awayZ = (agent.z - hero.z) / Math.max(distanceToHero, 0.001);
        agent.x += awayX * 3.2 * deltaSeconds;
        agent.z += awayZ * 3.2 * deltaSeconds;
      }
      if (agent.stateSeconds >= recoverSeconds) {
        setState(agent, 'chase');
      }
      break;
    }
    case 'stagger': {
      agent.staggerSecondsLeft -= deltaSeconds;
      if (agent.staggerSecondsLeft <= 0) {
        agent.poiseDamageTaken = 0;
        setState(agent, 'chase');
      }
      break;
    }
  }
}

// Pack aggro: when one pack member aggros, the pack follows.
export function aggroPack(agents: Agent[], packId: number, events: AiEvent[]): void {
  agents.forEach((agent) => {
    if (agent.packId === packId && agent.state === 'idle') {
      setState(agent, 'aggro');
      events.push({ type: 'aggro', agentId: agent.agentId });
    }
  });
}
