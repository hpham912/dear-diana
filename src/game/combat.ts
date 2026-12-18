import * as THREE from 'three';
import { bossById } from '../data/bosses';
import { EXECUTION_RULES, finisherForBoss } from '../data/finishers';
import { movesetForBoss } from '../data/boss-moves';
import {
  enemyById,
  type CombatMoveDefinition,
  type WeaponKind,
  type EnemyDefinition,
} from '../data/enemies';
import {
  aggroPack,
  applyDamageToAgent,
  createBossAgent,
  createEnemyAgent,
  updateAgent,
  type Agent,
  type AiEvent,
} from './ai';
import { createCreatureModel, createThornCage, type CreatureRig } from '../models';
import type { DefenseResolution, IncomingHit } from './defense';

// Combat system: renders + resolves everything the AI decides.
// AI (game/ai.ts) owns decisions; this owns telegraphs, projectiles,
// damage zones, cages, particles, damage numbers, creature animation,
// and hit resolution both ways. Common across acts — new acts add
// enemy/boss data and models, not combat code.

export type JuiceKind =
  | 'hit'
  | 'heavy-hit'
  | 'ground-slam'
  | 'kill'
  | 'stagger'
  | 'guard-break'
  | 'hero-hurt'
  | 'boss-phase'
  | 'perilous-warning';

export interface CombatHooks {
  // Returns the defense resolution so combat can apply deflect
  // rewards (enemy poise chunk, recoil) and spark effects.
  damageHero(
    amount: number,
    sourceName: string,
    knockbackX: number,
    knockbackZ: number,
    hit: Omit<IncomingHit, 'amount' | 'sourceName'>,
  ): DefenseResolution;
  onEnemyKilled(agent: Agent, definition: EnemyDefinition | null): void;
  onBossDefeated(bossId: string): void;
  onBossIntro(bossId: string): void;
  onFinisherReady(bossId: string): void;
  onJuice(kind: JuiceKind, intensity?: number): void;
}

export interface HeroCombatState {
  x: number;
  z: number;
  facingRadians: number;
  alive: boolean;
}

export interface HeroStrikeOptions {
  x: number;
  z: number;
  facingRadians: number;
  radiusMeters: number;
  arcDegrees: number;
  damage: number;
  poiseDamage: number;
  knockbackForce: number;
  heavy?: boolean;
  // Combo-tree finisher / skill capstone: explosion ring + bigger juice.
  finisher?: boolean;
  fxColorHex?: number;
  critChance: number;
  critDamageMultiplier: number;
}

export interface HeroStrikeResult {
  hits: number;
  kills: number;
  crits?: number;
  guardBroken: boolean;
  staggered: boolean;
}

interface Entity {
  agent: Agent;
  rig: CreatureRig;
  definition: EnemyDefinition | null;
  walkPhase: number;
  smoothedSpeed: number;
  flashSeconds: number;
  flashColorHex: number;
  baseScale: number;
  deathSeconds: number;
  baseBodyY: number;
  baseBodyRotationX: number;
  summon: boolean;
}

interface Telegraph {
  mesh: THREE.Mesh;
  agentId: number;
  move: CombatMoveDefinition;
  kind: 'ring' | 'line' | 'arc';
}

interface Projectile {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  velocityX: number;
  velocityZ: number;
  damage: number;
  sourceName: string;
  lifeSeconds: number;
  perilous: boolean;
  attackerAgentId: number | null;
  attackerIsBoss: boolean;
  weaponKind: WeaponKind;
}

interface DamageZone {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  radiusMeters: number;
  damagePerSecond: number;
  sourceName: string;
  secondsLeft: number;
  tickAccumulator: number;
}

interface PendingStrike {
  x: number;
  z: number;
  radiusMeters: number;
  damage: number;
  sourceName: string;
  delaySeconds: number;
  mesh: THREE.Mesh;
  perilous?: boolean;
  attackerAgentId?: number | null;
  attackerIsBoss?: boolean;
  weaponKind?: WeaponKind;
}

interface Particle {
  mesh: THREE.Mesh;
  velocityX: number;
  velocityY: number;
  velocityZ: number;
  lifeSeconds: number;
  maxLifeSeconds: number;
}

interface DamageNumber {
  sprite: THREE.Sprite;
  lifeSeconds: number;
  baseScaleX: number;
  baseScaleY: number;
}

const TELEGRAPH_COLOR = 0xc0392b;

export interface CombatSystem {
  spawnPack(
    pack: Array<{ enemyId: string; count: number }>,
    centerX: number,
    centerZ: number,
    options?: { eliteCount?: number },
  ): void;
  spawnBoss(bossId: string, x: number, z: number, lieutenantBuffs: string[]): void;
  spawnAmbush(enemyId: string, count: number, heroX: number, heroZ: number): void;
  clear(): void;
  despawnFar(x: number, z: number, radiusMeters: number): void;
  update(deltaSeconds: number, hero: HeroCombatState): void;
  heroStrike(options: HeroStrikeOptions): HeroStrikeResult;
  getAgents(): Agent[];
  getBossAgent(): Agent | null;
  heroRooted(): boolean;
  // Boss kneeling at finisher threshold, waiting for the cinematic.
  getFinisherReadyBoss(): Agent | null;
  // Kill the finisher-ready boss (engine calls at the strike beat).
  finishBoss(): boolean;
  // Nearest executable enemy (staggered or low HP) for the prompt.
  getExecutable(hero: HeroCombatState): Agent | null;
  // Execute an enemy outright (engine handles anim/XP/loot/invuln).
  executeAgent(agentId: number): EnemyDefinition | null;
  // Spectacle FX for hero skills/combo finishers (rings, discs, bursts).
  spawnSkillFx(
    kind: 'whirlwind' | 'dash' | 'slam' | 'slash' | 'finisher',
    x: number,
    z: number,
    facingRadians: number,
    radiusMeters: number,
    colorHex: number,
  ): void;
}

export function createCombatSystem(scene: THREE.Scene, hooks: CombatHooks): CombatSystem {
  const entities = new Map<number, Entity>();
  const telegraphs = new Map<number, Telegraph>();
  const projectiles: Projectile[] = [];
  const zones: DamageZone[] = [];
  const pendingStrikes: PendingStrike[] = [];
  const particles: Particle[] = [];
  const damageNumbers: DamageNumber[] = [];
  let packCounter = 0;
  let cage: { group: THREE.Group; x: number; z: number; radiusMeters: number; health: number; secondsLeft: number } | null =
    null;
  let beamMesh: THREE.Mesh | null = null;
  let beamAgentId: number | null = null;
  let beamTickAccumulator = 0;
  let finisherReadyAgentId: number | null = null;
  const perilousMarkers = new Map<number, THREE.Sprite>();

  // --- Visual helpers -------------------------------------------------

  function ringMesh(radiusMeters: number, colorHex: number, opacity: number): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(radiusMeters * 0.82, radiusMeters, 28),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.04;
    return mesh;
  }

  function discMesh(radiusMeters: number, colorHex: number, opacity: number): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(radiusMeters, 24),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.03;
    return mesh;
  }

  function burstParticles(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
  ): void {
    for (let particleIndex = 0; particleIndex < count; particleIndex += 1) {
      const mesh = new THREE.Mesh(
        new THREE.TetrahedronGeometry(0.07 + Math.random() * 0.08),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true }),
      );
      mesh.position.set(x, y, z);
      const angle = Math.random() * Math.PI * 2;
      const upward = 1.5 + Math.random() * speed;
      particles.push({
        mesh,
        velocityX: Math.cos(angle) * speed * (0.3 + Math.random() * 0.7),
        velocityY: upward,
        velocityZ: Math.sin(angle) * speed * (0.3 + Math.random() * 0.7),
        lifeSeconds: 0,
        maxLifeSeconds: 0.45 + Math.random() * 0.4,
      });
      scene.add(mesh);
    }
  }

  function spawnDamageNumber(
    x: number,
    y: number,
    z: number,
    amount: number,
    color: string,
    scale: number,
  ): void {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }
    context.font = 'bold 40px sans-serif';
    context.textAlign = 'center';
    context.strokeStyle = 'rgba(0,0,0,0.85)';
    context.lineWidth = 7;
    const text = `${Math.round(amount)}`;
    context.strokeText(text, 64, 44);
    context.fillStyle = color;
    context.fillText(text, 64, 44);
    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }),
    );
    sprite.position.set(x + (Math.random() - 0.5) * 0.5, y, z);
    sprite.scale.set(1.1 * scale, 0.55 * scale, 1);
    scene.add(sprite);
    damageNumbers.push({ sprite, lifeSeconds: 0, baseScaleX: sprite.scale.x, baseScaleY: sprite.scale.y });
  }

  function spawnTextSprite(
    x: number, y: number, z: number, text: string, color: string, scale: number,
  ): void {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.font = 'black 72px sans-serif';
    context.textAlign = 'center';
    context.strokeStyle = 'rgba(0,0,0,0.9)';
    context.lineWidth = 10;
    context.strokeText(text, 128, 84);
    context.fillStyle = color;
    context.fillText(text, 128, 84);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }),
    );
    sprite.position.set(x, y, z);
    sprite.scale.set(1.6 * scale, 0.8 * scale, 1);
    scene.add(sprite);
    damageNumbers.push({ sprite, lifeSeconds: 0, baseScaleX: sprite.scale.x, baseScaleY: sprite.scale.y });
  }

  function shockwaveRing(x: number, z: number, radiusMeters: number, colorHex: number): void {
    const mesh = ringMesh(radiusMeters, colorHex, 0.9);
    (mesh.material as THREE.MeshBasicMaterial).blending = THREE.AdditiveBlending;
    mesh.position.set(x, 0.05, z);
    mesh.scale.setScalar(0.25);
    scene.add(mesh);
    // Reuse pending-strike visuals list via a harmless zero-damage entry
    // is confusing; animate through particles-style fade instead.
    particles.push({
      mesh,
      velocityX: 0,
      velocityY: 0,
      velocityZ: 0,
      lifeSeconds: 0,
      maxLifeSeconds: 0.4,
    });
    mesh.userData.expandTo = 1.25;
  }

  // Directional spray: blood/corruption flies away from the blade.
  function burstDirectional(
    x: number, y: number, z: number, colorHex: number, count: number,
    dirX: number, dirZ: number, speed: number,
  ): void {
    for (let i = 0; i < count; i += 1) {
      const mesh = new THREE.Mesh(
        new THREE.TetrahedronGeometry(0.06 + Math.random() * 0.09),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true }),
      );
      mesh.position.set(x, y, z);
      const spread = (Math.random() - 0.5) * 1.5;
      const cos = Math.cos(spread); const sin = Math.sin(spread);
      const vx = dirX * cos - dirZ * sin; const vz = dirX * sin + dirZ * cos;
      const power = speed * (0.55 + Math.random() * 0.9);
      particles.push({
        mesh, velocityX: vx * power, velocityY: 1.2 + Math.random() * speed * 0.8,
        velocityZ: vz * power, lifeSeconds: 0, maxLifeSeconds: 0.5 + Math.random() * 0.45,
      });
      scene.add(mesh);
    }
  }

  // Orbiting wind debris for whirlwind: streaks, leaves and dust
  // circling the hero and rising — swirling wind, no flat ring.
  function spawnWindOrbiters(x: number, z: number, radiusMeters: number): void {
    const leafColors = [0x4d7c3a, 0x6d9c46, 0x8a6b35];
    for (let index = 0; index < 34; index += 1) {
      const kind = index % 3;
      const mesh = kind === 0
        ? new THREE.Mesh(
          new THREE.BoxGeometry(0.44, 0.014, 0.04),
          new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 0.9,
            depthWrite: false, blending: THREE.AdditiveBlending,
          }),
        )
        : kind === 1
          ? new THREE.Mesh(
            new THREE.PlaneGeometry(0.14, 0.09),
            new THREE.MeshBasicMaterial({
              color: leafColors[index % leafColors.length],
              side: THREE.DoubleSide, transparent: true,
            }),
          )
          : new THREE.Mesh(
            new THREE.SphereGeometry(0.05, 6, 5),
            new THREE.MeshBasicMaterial({
              color: 0xcbb98f, transparent: true, opacity: 0.45, depthWrite: false,
            }),
          );
      const angle = Math.random() * Math.PI * 2;
      const radius = radiusMeters * (0.35 + Math.random() * 0.6);
      mesh.position.set(x + Math.cos(angle) * radius, 0.2 + Math.random() * 1.5, z + Math.sin(angle) * radius);
      mesh.userData.orbit = {
        centerX: x, centerZ: z, radius, angle,
        speed: 7 + Math.random() * 5, rise: 0.7 + Math.random() * 0.9,
        tumble: Math.random() * Math.PI * 2,
      };
      scene.add(mesh);
      particles.push({
        mesh, velocityX: 0, velocityY: 0, velocityZ: 0,
        lifeSeconds: 0, maxLifeSeconds: 0.55 + Math.random() * 0.35,
      });
    }
  }

  function spawnSkillFx(
    kind: 'whirlwind' | 'dash' | 'slam' | 'slash' | 'finisher',
    x: number, z: number, facingRadians: number, radiusMeters: number, colorHex: number,
  ): void {
    const facingX = Math.sin(facingRadians); const facingZ = Math.cos(facingRadians);
    if (kind === 'whirlwind') {
      // Swirling wind only: orbiting streaks/leaves/dust + a low
      // dust burst at the feet. No flat circle/ring.
      spawnWindOrbiters(x, z, radiusMeters);
      burstParticles(x, 0.25, z, 0x8a7a5a, 14, 2.2);
    } else if (kind === 'slam' || kind === 'finisher') {
      shockwaveRing(x, z, radiusMeters, colorHex);
      shockwaveRing(x, z, radiusMeters * 1.35, 0xffd76a);
      const disc = discMesh(radiusMeters * 0.9, colorHex, 0.4);
      (disc.material as THREE.MeshBasicMaterial).blending = THREE.AdditiveBlending;
      disc.position.set(x, 0.06, z); scene.add(disc);
      particles.push({ mesh: disc, velocityX: 0, velocityY: 0, velocityZ: 0, lifeSeconds: 0, maxLifeSeconds: 0.35 });
      burstParticles(x, 0.5, z, 0xff8a3c, 34, 4.2);
      burstParticles(x, 0.3, z, 0x5a4230, 26, 3.2);
      burstDirectional(x, 0.8, z, 0xffd76a, 18, facingX, facingZ, 4.5);
    } else if (kind === 'dash') {
      // Streak behind the lunge path.
      for (let step = 0; step < 5; step += 1) {
        burstParticles(x - facingX * step * 0.55, 1, z - facingZ * step * 0.55, colorHex, 7, 1.1);
      }
      shockwaveRing(x, z, radiusMeters * 0.8, colorHex);
    } else {
      burstDirectional(x, 1.1, z, colorHex, 16, facingX, facingZ, 3.4);
      shockwaveRing(x + facingX * 0.8, z + facingZ * 0.8, radiusMeters * 0.75, colorHex);
    }
  }

  // --- Spawning -------------------------------------------------------

  function addEntity(
    agent: Agent,
    modelKey: string,
    scale: number,
    definition: EnemyDefinition | null,
    summon: boolean,
  ): Entity {
    const rig = createCreatureModel(modelKey);
    rig.group.position.set(agent.x, 0, agent.z);
    rig.group.scale.setScalar(scale);
    scene.add(rig.group);
    const entity: Entity = {
      agent,
      rig,
      definition,
      walkPhase: Math.random() * Math.PI * 2,
      smoothedSpeed: 0,
      flashSeconds: 0,
      flashColorHex: 0xffffff,
      baseScale: scale,
      deathSeconds: 0,
      baseBodyY: rig.body.position.y,
      baseBodyRotationX: rig.body.rotation.x,
      summon,
    };
    entities.set(agent.agentId, entity);
    return entity;
  }

  function spawnEnemy(
    enemyId: string,
    x: number,
    z: number,
    packId: number,
    slotAngle: number,
    options: { elite?: boolean; summon?: boolean } = {},
  ): Entity {
    const definition = enemyById(enemyId);
    const agent = createEnemyAgent(definition, x, z, packId, slotAngle, {
      elite: options.elite,
    });
    return addEntity(
      agent,
      definition.modelKey,
      definition.scale * (options.elite ? 1.3 : 1),
      definition,
      options.summon ?? false,
    );
  }

  function spawnPack(
    pack: Array<{ enemyId: string; count: number }>,
    centerX: number,
    centerZ: number,
    options: { eliteCount?: number } = {},
  ): void {
    packCounter += 1;
    const packId = packCounter;
    let spawned = 0;
    const total = pack.reduce((sum, entry) => sum + entry.count, 0);
    pack.forEach((entry) => {
      for (let index = 0; index < entry.count; index += 1) {
        const angle = (spawned / Math.max(total, 1)) * Math.PI * 2;
        const ringRadius = 1.2 + (spawned % 3) * 0.9;
        spawnEnemy(
          entry.enemyId,
          centerX + Math.sin(angle) * ringRadius,
          centerZ + Math.cos(angle) * ringRadius,
          packId,
          angle,
          { elite: spawned < (options.eliteCount ?? 0) },
        );
        spawned += 1;
      }
    });
  }

  function spawnAmbush(enemyId: string, count: number, heroX: number, heroZ: number): void {
    packCounter += 1;
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + Math.random() * 0.5;
      const entity = spawnEnemy(
        enemyId,
        heroX + Math.sin(angle) * 5.5,
        heroZ + Math.cos(angle) * 5.5,
        packCounter,
        angle,
      );
      entity.agent.state = 'aggro';
      burstParticles(entity.agent.x, 0.8, entity.agent.z, 0x3d5638, 8, 1.6);
    }
  }

  function spawnBoss(
    bossId: string,
    x: number,
    z: number,
    lieutenantBuffs: string[],
  ): void {
    const boss = bossById(bossId);
    const moveset = movesetForBoss(bossId);
    const extraMoves = (moveset.lieutenantBuffMoves ?? [])
      .filter((buffMove) => lieutenantBuffs.includes(buffMove.buffName))
      .map((buffMove) => buffMove.move);
    const agent = createBossAgent(
      boss.id,
      boss.name,
      boss.maxHealth,
      boss.damagePerHit,
      moveset,
      x,
      z,
      extraMoves,
    );
    addEntity(agent, boss.modelKey, boss.scale, null, false);
    hooks.onBossIntro(bossId);
  }

  function clear(): void {
    entities.forEach((entity) => scene.remove(entity.rig.group));
    entities.clear();
    telegraphs.forEach((telegraph) => scene.remove(telegraph.mesh));
    telegraphs.clear();
    perilousMarkers.forEach((marker) => scene.remove(marker));
    perilousMarkers.clear();
    projectiles.forEach((projectile) => scene.remove(projectile.mesh));
    projectiles.length = 0;
    zones.forEach((zone) => scene.remove(zone.mesh));
    zones.length = 0;
    pendingStrikes.forEach((strike) => scene.remove(strike.mesh));
    pendingStrikes.length = 0;
    particles.forEach((particle) => scene.remove(particle.mesh));
    particles.length = 0;
    damageNumbers.forEach((number) => scene.remove(number.sprite));
    damageNumbers.length = 0;
    if (cage) {
      scene.remove(cage.group);
      cage = null;
    }
    if (beamMesh) {
      scene.remove(beamMesh);
      beamMesh = null;
      beamAgentId = null;
    }
    finisherReadyAgentId = null;
  }

  // Remove non-boss agents far from the hero (full Act 1 streams packs
  // in/out by distance so 84 packs never all live at once on a phone).
  function despawnFar(x: number, z: number, radiusMeters: number): void {
    entities.forEach((entity, agentId) => {
      if (entity.agent.isBoss) return;
      if (Math.hypot(entity.agent.x - x, entity.agent.z - z) > radiusMeters) {
        scene.remove(entity.rig.group);
        removeTelegraph(agentId);
        entities.delete(agentId);
      }
    });
  }

  // --- Telegraphs -----------------------------------------------------

  function showTelegraph(entity: Entity, move: CombatMoveDefinition): void {
    removeTelegraph(entity.agent.agentId);
    const agent = entity.agent;
    let mesh: THREE.Mesh;
    let kind: Telegraph['kind'];
    if (move.kind === 'charge' || move.kind === 'root-line') {
      kind = 'line';
      const length = move.kind === 'charge' ? move.rangeMeters + 1.5 : move.rangeMeters;
      mesh = new THREE.Mesh(
        new THREE.PlaneGeometry((move.radiusMeters ?? 0.8) * 2, length),
        new THREE.MeshBasicMaterial({
          color: TELEGRAPH_COLOR,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -agent.strikeFacingRadians;
      mesh.position.set(
        agent.x + Math.sin(agent.strikeFacingRadians) * (length / 2),
        0.04,
        agent.z + Math.cos(agent.strikeFacingRadians) * (length / 2),
      );
    } else if (move.kind === 'melee-arc' || move.kind === 'spin') {
      kind = 'arc';
      const radius = move.radiusMeters ?? move.rangeMeters;
      const arcRadians = ((move.arcDegrees ?? 360) * Math.PI) / 180;
      mesh = new THREE.Mesh(
        new THREE.CircleGeometry(radius, 20, -arcRadians / 2, arcRadians),
        new THREE.MeshBasicMaterial({
          color: TELEGRAPH_COLOR,
          transparent: true,
          opacity: 0.25,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -agent.strikeFacingRadians + Math.PI / 2;
      mesh.position.set(agent.x, 0.04, agent.z);
    } else {
      kind = 'ring';
      const radius = move.radiusMeters ?? 1.6;
      mesh = discMesh(radius, TELEGRAPH_COLOR, 0.3);
      const targeted =
        move.kind === 'aoe-slam' ||
        move.kind === 'cage' ||
        move.kind === 'spore-cloud' ||
        move.kind === 'volley';
      mesh.position.set(
        targeted ? agent.strikeTargetX : agent.x,
        0.04,
        targeted ? agent.strikeTargetZ : agent.z,
      );
      const outline = ringMesh(radius, TELEGRAPH_COLOR, 0.85);
      outline.position.y = 0.01;
      mesh.add(outline);
    }
    if (move.perilous) {
      // Perilous: brighter telegraph + red kanji over the attacker +
      // warning sound. Unblockable — the player must dodge.
      (mesh.material as THREE.MeshBasicMaterial).opacity = 0.48;
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const context = canvas.getContext('2d');
      if (context) {
        context.font = 'black 96px sans-serif';
        context.textAlign = 'center';
        context.strokeStyle = 'rgba(0,0,0,0.9)';
        context.lineWidth = 12;
        context.strokeText('危', 64, 98);
        context.fillStyle = '#ff2a1a';
        context.fillText('危', 64, 98);
        const marker = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }),
        );
        marker.position.set(agent.x, entity.rig.heightMeters + 0.85, agent.z);
        marker.scale.set(0.95, 0.95, 1);
        scene.add(marker);
        perilousMarkers.set(agent.agentId, marker);
      }
      hooks.onJuice('perilous-warning');
    }
    scene.add(mesh);
    telegraphs.set(agent.agentId, { mesh, agentId: agent.agentId, move, kind });
  }

  function removeTelegraph(agentId: number): void {
    const telegraph = telegraphs.get(agentId);
    if (telegraph) {
      scene.remove(telegraph.mesh);
      telegraphs.delete(agentId);
    }
    const marker = perilousMarkers.get(agentId);
    if (marker) {
      scene.remove(marker);
      perilousMarkers.delete(agentId);
    }
  }

  // --- Strike resolution ----------------------------------------------

  function heroInArc(
    agent: Agent,
    hero: HeroCombatState,
    rangeMeters: number,
    arcDegrees: number,
  ): boolean {
    const offsetX = hero.x - agent.x;
    const offsetZ = hero.z - agent.z;
    const distance = Math.hypot(offsetX, offsetZ);
    if (distance > rangeMeters + 0.45) {
      return false;
    }
    if (arcDegrees >= 360) {
      return true;
    }
    const facingX = Math.sin(agent.strikeFacingRadians);
    const facingZ = Math.cos(agent.strikeFacingRadians);
    const dot =
      distance < 0.001 ? 1 : (offsetX * facingX + offsetZ * facingZ) / distance;
    return dot >= Math.cos(((arcDegrees / 2) * Math.PI) / 180);
  }

  // Default physical source when a move does not declare one.
  // Only explicitly declared melee blades are metal-blade; clubs,
  // claws, roots, spirit and thrown things never ring as steel.
  function weaponKindForMove(move: CombatMoveDefinition): WeaponKind {
    if (move.weaponKind) return move.weaponKind;
    if (move.kind === 'projectile' || move.kind === 'volley') return 'projectile';
    if (move.kind === 'beam' || move.kind === 'spore-cloud') return 'magic';
    if (move.kind === 'aoe-slam' || move.kind === 'root-line' || move.kind === 'cage') {
      return 'environment';
    }
    if (move.kind === 'spin') return 'blunt';
    return 'natural';
  }

  // Every hero hit flows through here: engine resolves dodge/block/
  // deflect/perilous, combat shows the result unmistakably and pays
  // the deflect reward (enemy poise chunk + recoil).
  function applyHeroHit(
    amount: number,
    sourceName: string,
    knockbackX: number,
    knockbackZ: number,
    hit: Omit<IncomingHit, 'amount' | 'sourceName'>,
    hero: HeroCombatState,
  ): DefenseResolution {
    const resolution = hooks.damageHero(amount, sourceName, knockbackX, knockbackZ, hit);
    if (resolution.kind === 'deflected') {
      const chainScale = 1 + Math.min(resolution.chain - 1, 6) * 0.22;
      // Sparks are steel-on-steel only. Deflecting claws/club/root/
      // spirit throws dull motes instead, matching the thud audio.
      if (hit.weaponKind === 'metal-blade') {
        burstParticles(hero.x, 1.3, hero.z, 0xffd76a, Math.round(30 * chainScale), 4.6);
        burstParticles(hero.x, 1.3, hero.z, 0xffffff, Math.round(18 * chainScale), 3.4);
        shockwaveRing(hero.x, hero.z, 1.7 * chainScale, 0xffd76a);
      } else {
        burstParticles(hero.x, 1.3, hero.z, 0x9aa08f, Math.round(14 * chainScale), 2.6);
        shockwaveRing(hero.x, hero.z, 1.25 * chainScale, 0x9aa08f);
      }
      spawnTextSprite(
        hero.x, 2.15, hero.z,
        resolution.chain > 1 ? `DEFLECT x${resolution.chain}` : 'DEFLECT',
        '#ffe9a8', 0.9 * chainScale,
      );
      if (hit.attackerAgentId !== null) {
        const entity = entities.get(hit.attackerAgentId);
        if (entity && entity.agent.state !== 'dead') {
          const events: AiEvent[] = [];
          const awayX = entity.agent.x - hero.x;
          const awayZ = entity.agent.z - hero.z;
          const awayDistance = Math.max(Math.hypot(awayX, awayZ), 0.001);
          const recoil = hit.attackerIsBoss ? 1.2 : 3.2;
          applyDamageToAgent(
            entity.agent, 0, resolution.enemyPoiseDamage,
            (awayX / awayDistance) * recoil, (awayZ / awayDistance) * recoil,
            { events },
          );
          flashEntity(entity, 0xffe9a8);
          processAgentEvents(events, hero);
        }
      }
    } else if (resolution.kind === 'blocked') {
      // Few sparks only when an enemy blade met the guard; otherwise
      // dull dust/motes, no ring, no text.
      burstParticles(
        hero.x, 1.2, hero.z,
        hit.weaponKind === 'metal-blade' ? 0xd8c58a : 0x8a8f94,
        hit.weaponKind === 'metal-blade' ? 10 : 6,
        1.6,
      );
    } else if (resolution.kind === 'perilous-guard-break') {
      burstParticles(hero.x, 1.3, hero.z, 0xff2a1a, 26, 3.6);
      spawnTextSprite(hero.x, 2.15, hero.z, 'GUARD BREAK', '#ff6a5a', 1);
      hooks.onJuice('hero-hurt');
    } else if (resolution.kind === 'hit') {
      hooks.onJuice('hero-hurt');
    }
    return resolution;
  }

  function damageHeroFrom(
    agent: Agent,
    move: CombatMoveDefinition,
    hero: HeroCombatState,
    multiplier = 1,
  ): void {
    const phaseDamage =
      agent.isBoss && agent.moveset
        ? agent.moveset.phases[agent.phase - 1].damageMultiplier
        : 1;
    const amount =
      agent.damagePerHit * move.damageMultiplier * phaseDamage * multiplier;
    const offsetX = hero.x - agent.x;
    const offsetZ = hero.z - agent.z;
    const distance = Math.max(Math.hypot(offsetX, offsetZ), 0.001);
    applyHeroHit(
      amount,
      `${agent.name} — ${move.name}`,
      (offsetX / distance) * 3,
      (offsetZ / distance) * 3,
      {
        perilous: move.perilous ?? false,
        deflectable:
          move.deflectable ?? (move.kind !== 'beam' && move.kind !== 'spore-cloud'),
        attackerAgentId: agent.agentId,
        attackerIsBoss: agent.isBoss,
        weaponKind: weaponKindForMove(move),
      },
      hero,
    );
  }

  function spawnProjectile(
    fromX: number,
    fromZ: number,
    targetX: number,
    targetZ: number,
    speed: number,
    damage: number,
    sourceName: string,
    colorHex: number,
    perilous = false,
    attackerAgentId: number | null = null,
    attackerIsBoss = false,
    weaponKind: WeaponKind = 'projectile',
  ): void {
    const angle = Math.atan2(targetX - fromX, targetZ - fromZ);
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14),
      new THREE.MeshBasicMaterial({ color: colorHex }),
    );
    mesh.position.set(fromX, 1.1, fromZ);
    scene.add(mesh);
    projectiles.push({
      mesh,
      x: fromX,
      z: fromZ,
      velocityX: Math.sin(angle) * speed,
      velocityZ: Math.cos(angle) * speed,
      damage,
      sourceName,
      lifeSeconds: 0,
      perilous,
      attackerAgentId,
      attackerIsBoss,
      weaponKind,
    });
  }

  function resolveStrike(entity: Entity, move: CombatMoveDefinition, hero: HeroCombatState): void {
    const agent = entity.agent;
    removeTelegraph(agent.agentId);
    switch (move.kind) {
      case 'melee-arc': {
        const hitCount = move.projectileCount ?? 1;
        for (let hitIndex = 0; hitIndex < hitCount; hitIndex += 1) {
          if (hitIndex === 0) {
            if (heroInArc(agent, hero, move.rangeMeters, move.arcDegrees ?? 100)) {
              damageHeroFrom(agent, move, hero);
            }
          } else {
            // Combo follow-up hits land during the active window.
            pendingStrikes.push({
              x: agent.x,
              z: agent.z,
              radiusMeters: move.rangeMeters,
              damage: -1, // marker: arc re-check handled below via sourceName
              sourceName: `arc:${agent.agentId}:${move.id}`,
              delaySeconds: hitIndex * (move.activeSeconds / hitCount),
              mesh: new THREE.Mesh(new THREE.BufferGeometry()),
            });
          }
        }
        break;
      }
      case 'aoe-slam': {
        const radius = move.radiusMeters ?? 2;
        shockwaveRing(agent.strikeTargetX, agent.strikeTargetZ, radius, 0xd96a26);
        burstParticles(agent.strikeTargetX, 0.3, agent.strikeTargetZ, 0x5a4230, 16, 2.6);
        const distance = Math.hypot(hero.x - agent.strikeTargetX, hero.z - agent.strikeTargetZ);
        if (distance <= radius + 0.3) {
          damageHeroFrom(agent, move, hero);
        }
        hooks.onJuice('ground-slam');
        break;
      }
      case 'projectile': {
        const count = move.projectileCount ?? 1;
        const speed = move.projectileSpeed ?? 10;
        const baseAngle = Math.atan2(hero.x - agent.x, hero.z - agent.z);
        for (let index = 0; index < count; index += 1) {
          const spread = count > 1 ? (index - (count - 1) / 2) * 0.22 : 0;
          const targetX = agent.x + Math.sin(baseAngle + spread) * 12;
          const targetZ = agent.z + Math.cos(baseAngle + spread) * 12;
          spawnProjectile(
            agent.x,
            agent.z,
            targetX,
            targetZ,
            speed,
            agent.damagePerHit * move.damageMultiplier,
            `${agent.name} — ${move.name}`,
            agent.definitionId.includes('hina') ? 0x3f9a6b : 0xb8b0a0,
            move.perilous ?? false,
            agent.agentId,
            agent.isBoss,
            weaponKindForMove(move),
          );
        }
        break;
      }
      case 'volley': {
        const count = move.projectileCount ?? 5;
        for (let index = 0; index < count; index += 1) {
          const targetX = index === 0 ? hero.x : hero.x + (Math.random() - 0.5) * 7;
          const targetZ = index === 0 ? hero.z : hero.z + (Math.random() - 0.5) * 7;
          const marker = discMesh(move.radiusMeters ?? 1.3, TELEGRAPH_COLOR, 0.35);
          marker.position.set(targetX, 0.04, targetZ);
          scene.add(marker);
          pendingStrikes.push({
            x: targetX,
            z: targetZ,
            radiusMeters: move.radiusMeters ?? 1.3,
            damage: agent.damagePerHit * move.damageMultiplier,
            sourceName: `${agent.name} — ${move.name}`,
            delaySeconds: 0.55 + index * 0.12,
            mesh: marker,
            perilous: move.perilous ?? false,
            attackerAgentId: agent.agentId,
            attackerIsBoss: agent.isBoss,
            weaponKind: weaponKindForMove(move),
          });
        }
        break;
      }
      case 'summon': {
        const aliveSummons = [...entities.values()].filter(
          (candidate) => candidate.summon && candidate.agent.state !== 'dead',
        ).length;
        const count = Math.min(move.summonCount ?? 2, Math.max(0, 6 - aliveSummons));
        packCounter += 1;
        for (let index = 0; index < count; index += 1) {
          const angle = Math.random() * Math.PI * 2;
          const summoned = spawnEnemy(
            move.summonEnemyId ?? 'gaunt-wolf',
            agent.x + Math.sin(angle) * 2.4,
            agent.z + Math.cos(angle) * 2.4,
            packCounter,
            angle,
            { summon: true },
          );
          summoned.agent.state = 'aggro';
          burstParticles(summoned.agent.x, 0.7, summoned.agent.z, 0x1a6b42, 10, 1.8);
        }
        shockwaveRing(agent.x, agent.z, 2.6, 0x1a6b42);
        break;
      }
      case 'howl': {
        agent.speedBuffUntil = agent.elapsedSeconds + 6;
        entities.forEach((candidate) => {
          if (candidate.agent.state !== 'dead' && candidate.agent.agentId !== agent.agentId) {
            candidate.agent.speedBuffUntil = candidate.agent.elapsedSeconds + 6;
          }
        });
        shockwaveRing(agent.x, agent.z, 3.4, 0xd96a26);
        break;
      }
      case 'teleport': {
        burstParticles(agent.x, 1, agent.z, 0x45423d, 18, 2);
        if (agent.definitionId === 'captain-daigo') {
          // Reappear behind the hero.
          agent.x = hero.x - Math.sin(hero.facingRadians) * 1.6;
          agent.z = hero.z - Math.cos(hero.facingRadians) * 1.6;
        } else {
          // Hina: lantern point on a ring, far side from the hero.
          const angle = Math.atan2(agent.x - hero.x, agent.z - hero.z) + Math.PI * 0.8;
          agent.x = hero.x + Math.sin(angle) * 6;
          agent.z = hero.z + Math.cos(angle) * 6;
        }
        agent.facingRadians = Math.atan2(hero.x - agent.x, hero.z - agent.z);
        burstParticles(agent.x, 1, agent.z, 0x3f9a6b, 14, 1.6);
        break;
      }
      case 'cage': {
        if (cage) {
          scene.remove(cage.group);
        }
        const radius = move.radiusMeters ?? 1.4;
        const group = createThornCage(radius);
        group.position.set(agent.strikeTargetX, 0, agent.strikeTargetZ);
        scene.add(group);
        cage = {
          group,
          x: agent.strikeTargetX,
          z: agent.strikeTargetZ,
          radiusMeters: radius,
          health: 120,
          secondsLeft: 3.2,
        };
        burstParticles(agent.strikeTargetX, 0.4, agent.strikeTargetZ, 0x3d5638, 14, 2);
        break;
      }
      case 'root-line': {
        const directionX = Math.sin(agent.strikeFacingRadians);
        const directionZ = Math.cos(agent.strikeFacingRadians);
        const segments = 6;
        for (let index = 0; index < segments; index += 1) {
          const segmentX = agent.x + directionX * (1.2 + index * 1.5);
          const segmentZ = agent.z + directionZ * (1.2 + index * 1.5);
          const marker = discMesh(move.radiusMeters ?? 0.9, TELEGRAPH_COLOR, 0.3);
          marker.position.set(segmentX, 0.04, segmentZ);
          scene.add(marker);
          pendingStrikes.push({
            x: segmentX,
            z: segmentZ,
            radiusMeters: move.radiusMeters ?? 0.9,
            damage: agent.damagePerHit * move.damageMultiplier,
            sourceName: `${agent.name} — ${move.name}`,
            delaySeconds: index * 0.13,
            mesh: marker,
            perilous: move.perilous ?? false,
            attackerAgentId: agent.agentId,
            attackerIsBoss: agent.isBoss,
            weaponKind: weaponKindForMove(move),
          });
        }
        break;
      }
      case 'spore-cloud': {
        const count = move.projectileCount ?? 1;
        for (let index = 0; index < count; index += 1) {
          const zoneX = index === 0 ? agent.strikeTargetX : agent.strikeTargetX + (Math.random() - 0.5) * 6;
          const zoneZ = index === 0 ? agent.strikeTargetZ : agent.strikeTargetZ + (Math.random() - 0.5) * 6;
          const radius = move.radiusMeters ?? 2.2;
          const mesh = discMesh(radius, 0x1a6b42, 0.4);
          mesh.position.set(zoneX, 0.05, zoneZ);
          scene.add(mesh);
          zones.push({
            mesh,
            x: zoneX,
            z: zoneZ,
            radiusMeters: radius,
            damagePerSecond: agent.damagePerHit * move.damageMultiplier,
            sourceName: `${agent.name} — ${move.name}`,
            secondsLeft: 4.5,
            tickAccumulator: 0,
          });
          burstParticles(zoneX, 0.5, zoneZ, 0x3f9a6b, 12, 1.2);
        }
        break;
      }
      case 'armor': {
        agent.armorUntil = agent.elapsedSeconds + move.activeSeconds;
        burstParticles(agent.x, 1.2, agent.z, 0x3d5638, 16, 1.6);
        break;
      }
      case 'beam': {
        beamAgentId = agent.agentId;
        beamTickAccumulator = 0;
        if (!beamMesh) {
          beamMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.1, 1, 6),
            new THREE.MeshBasicMaterial({ color: 0x3f9a6b, transparent: true, opacity: 0.8 }),
          );
          scene.add(beamMesh);
        }
        beamMesh.visible = true;
        break;
      }
      case 'charge':
      case 'spin':
        // Contact damage resolved per-frame during the active window.
        agent.strikeApplied = false;
        break;
    }
  }

  // --- Hero strikes ---------------------------------------------------

  function flashEntity(entity: Entity, colorHex: number): void {
    entity.flashSeconds = 0.14;
    entity.flashColorHex = colorHex;
  }

  function processAgentEvents(events: AiEvent[], hero: HeroCombatState): void {
    events.forEach((event) => {
      const entity = entities.get(event.agentId);
      if (!entity) {
        return;
      }
      const agent = entity.agent;
      switch (event.type) {
        case 'aggro': {
          if (agent.packId > 0) {
            const packEvents: AiEvent[] = [];
            aggroPack(
              [...entities.values()].map((candidate) => candidate.agent),
              agent.packId,
              packEvents,
            );
          }
          break;
        }
        case 'telegraph':
          if (event.move) {
            showTelegraph(entity, event.move);
          }
          break;
        case 'strike':
          if (event.move) {
            resolveStrike(entity, event.move, hero);
          }
          break;
        case 'move-end':
          removeTelegraph(agent.agentId);
          if (beamAgentId === agent.agentId && beamMesh) {
            beamMesh.visible = false;
            beamAgentId = null;
          }
          break;
        case 'stagger':
          removeTelegraph(agent.agentId);
          flashEntity(entity, 0xffd60a);
          spawnDamageNumber(agent.x, entity.rig.heightMeters + 0.5, agent.z, 0, '#ffd60a', 0.9);
          burstParticles(agent.x, 1.1, agent.z, 0xffd60a, 14, 2.2);
          hooks.onJuice('stagger');
          break;
        case 'phase-change':
          flashEntity(entity, 0xd96a26);
          shockwaveRing(agent.x, agent.z, 3.2, 0xd96a26);
          burstParticles(agent.x, 1.4, agent.z, 0xd96a26, 24, 3);
          hooks.onJuice('boss-phase');
          break;
        case 'death': {
          removeTelegraph(agent.agentId);
          entity.deathSeconds = 0;
          burstParticles(agent.x, 0.9, agent.z, 0x8a1f1f, agent.isBoss ? 64 : 32, 3.8);
          shockwaveRing(agent.x, agent.z, agent.isBoss ? 3 : 1.6, 0x2aff7a);
          burstParticles(agent.x, 0.9, agent.z, 0x1a6b42, 12, 2);
          hooks.onJuice('kill');
          hooks.onEnemyKilled(agent, entity.definition);
          if (agent.isBoss) {
            hooks.onBossDefeated(agent.definitionId);
          }
          break;
        }
        case 'intro':
          break;
      }
    });
  }

  function heroStrike(options: HeroStrikeOptions): HeroStrikeResult {
    const result: HeroStrikeResult = { hits: 0, kills: 0, guardBroken: false, staggered: false };
    const facingX = Math.sin(options.facingRadians);
    const facingZ = Math.cos(options.facingRadians);

    // Thorn cage can be smashed open.
    if (cage) {
      const cageDistance = Math.hypot(cage.x - options.x, cage.z - options.z);
      if (cageDistance <= options.radiusMeters + cage.radiusMeters) {
        cage.health -= options.damage * (options.heavy ? 2 : 1);
        burstParticles(cage.x, 0.8, cage.z, 0x3d5638, 8, 1.8);
        if (cage.health <= 0) {
          scene.remove(cage.group);
          cage = null;
        }
      }
    }

    const events: AiEvent[] = [];
    entities.forEach((entity) => {
      const agent = entity.agent;
      if (agent.state === 'dead') {
        return;
      }
      const offsetX = agent.x - options.x;
      const offsetZ = agent.z - options.z;
      const distance = Math.hypot(offsetX, offsetZ);
      if (distance > options.radiusMeters + agent.radiusMeters) {
        return;
      }
      if (options.arcDegrees < 360 && distance > 0.4) {
        const dot = (offsetX * facingX + offsetZ * facingZ) / distance;
        if (dot < Math.cos(((options.arcDegrees / 2) * Math.PI) / 180)) {
          return;
        }
      }
      const critical = Math.random() < options.critChance;
      const damage = options.damage * (critical ? options.critDamageMultiplier : 1);
      const knockbackDirectionX = distance > 0.001 ? offsetX / distance : facingX;
      const knockbackDirectionZ = distance > 0.001 ? offsetZ / distance : facingZ;
      const damageResult = applyDamageToAgent(
        agent,
        damage,
        options.poiseDamage,
        knockbackDirectionX * options.knockbackForce,
        knockbackDirectionZ * options.knockbackForce,
        { heavy: options.heavy, events },
      );
      result.hits += 1;
      if (damageResult.died) {
        result.kills += 1;
      }
      if (damageResult.guardBroken) {
        result.guardBroken = true;
        hooks.onJuice('guard-break');
        spawnDamageNumber(agent.x, entity.rig.heightMeters + 0.4, agent.z, 0, '#ff9a3c', 1.1);
      }
      if (damageResult.staggered) {
        result.staggered = true;
      }
      // Boss finisher threshold: kneel instead of dying, prompt shows.
      if (agent.isBoss && !damageResult.died && finisherReadyAgentId === null) {
        const finisher = finisherForBoss(agent.definitionId);
        if (finisher && agent.health / agent.maxHealth <= finisher.healthThreshold) {
          agent.health = Math.max(1, agent.health);
          agent.activeMove = null;
          agent.state = 'stagger';
          agent.staggerSecondsLeft = 999;
          agent.poiseImmuneUntil = agent.elapsedSeconds + 999;
          finisherReadyAgentId = agent.agentId;
          removeTelegraph(agent.agentId);
          hooks.onFinisherReady(agent.definitionId);
        }
      }
      flashEntity(entity, critical ? 0xff9a3c : 0xffffff);
      if (critical) result.crits = (result.crits ?? 0) + 1;
      spawnDamageNumber(
        agent.x,
        entity.rig.heightMeters * 0.9,
        agent.z,
        damageResult.appliedDamage,
        critical ? '#ff7a1a' : options.heavy ? '#ffd60a' : '#ffffff',
        critical ? 2 : options.heavy || options.finisher ? 1.55 : 1.15,
      );
      const hitY = entity.rig.heightMeters * 0.62;
      const power = options.finisher ? 1.7 : options.heavy ? 1.35 : 1;
      burstDirectional(agent.x, hitY, agent.z, 0x8a1f1f,
        Math.round((options.heavy ? 20 : 12) * power),
        knockbackDirectionX, knockbackDirectionZ, 3.4 * power);
      burstDirectional(agent.x, hitY, agent.z, 0x2aff7a,
        Math.round(7 * power), knockbackDirectionX, knockbackDirectionZ, 2.8 * power);
      burstParticles(agent.x, hitY, agent.z, 0xffffff, critical ? 12 : 5, 2.6);
      if (critical) shockwaveRing(agent.x, agent.z, 1.1, 0xff9a3c);
    });
    if (result.hits > 0) {
      const intensity = result.hits + (result.crits ?? 0) * 1.5 + (options.finisher ? 2 : 0);
      hooks.onJuice(options.heavy || options.finisher ? 'heavy-hit' : 'hit', intensity);
      if (options.finisher) {
        spawnSkillFx('finisher', options.x, options.z, options.facingRadians,
          options.radiusMeters, options.fxColorHex ?? 0xff8a3c);
      }
    }
    processAgentEvents(events, { x: options.x, z: options.z, facingRadians: options.facingRadians, alive: true });
    return result;
  }

  // --- Creature animation ---------------------------------------------

  function animateEntity(entity: Entity, deltaSeconds: number): void {
    const agent = entity.agent;
    const rig = entity.rig;
    rig.group.position.x = agent.x;
    rig.group.position.z = agent.z;
    rig.group.rotation.y = agent.facingRadians;

    // Hit flash / telegraph pulse.
    entity.flashSeconds = Math.max(0, entity.flashSeconds - deltaSeconds);
    // Hit recoil punch: quick squash-pop so impacts read on the body.
    const recoil = entity.flashSeconds > 0 ? Math.sin((entity.flashSeconds / 0.14) * Math.PI) : 0;
    rig.group.scale.set(
      entity.baseScale * (1 + recoil * 0.1),
      entity.baseScale * (1 - recoil * 0.07),
      entity.baseScale * (1 + recoil * 0.1),
    );
    const telegraphPulse =
      agent.state === 'windup'
        ? 0.35 + Math.sin(agent.elapsedSeconds * 22) * 0.25
        : 0;
    rig.flashMaterials.forEach((flash) => {
      if (entity.flashSeconds > 0) {
        flash.material.emissive.setHex(entity.flashColorHex);
        flash.material.emissiveIntensity = 2.4;
      } else if (telegraphPulse > 0) {
        flash.material.emissive.setHex(TELEGRAPH_COLOR);
        flash.material.emissiveIntensity = telegraphPulse;
      } else {
        flash.material.emissive.setHex(flash.emissiveHex);
        flash.material.emissiveIntensity = flash.emissiveIntensity;
      }
    });

    // Speed-blended locomotion: smoothed speed (acceleration /
    // deceleration) drives stride, cadence, lean, arm pump, knee
    // lift and bob continuously from idle through chase to charge.
    const targetSpeed = agent.state === 'dead' ? 0 : agent.currentSpeed;
    if (deltaSeconds > 0) {
      const speedDelta = targetSpeed - entity.smoothedSpeed;
      const maxChange = (speedDelta > 0 ? 11 : 15) * deltaSeconds;
      entity.smoothedSpeed += Math.max(-maxChange, Math.min(maxChange, speedDelta));
    }
    const speed = entity.smoothedSpeed;
    const speedFraction = Math.max(0, Math.min(1, speed / 5));
    const gaitWeightRaw = Math.max(0, Math.min(1, (speed - 0.15) / 1.4));
    const gaitWeight = gaitWeightRaw * gaitWeightRaw * (3 - 2 * gaitWeightRaw);
    const cadence = 4.5 + speed * 1.65;
    entity.walkPhase += deltaSeconds * cadence * gaitWeight;
    const phase = entity.walkPhase;
    const stride = (0.28 + speedFraction * 0.5) * gaitWeight;
    const bob = (0.02 + speedFraction * 0.055) * gaitWeight;
    const lean = (0.03 + speedFraction * 0.16) * gaitWeight;
    const armSwing = (0.22 + speedFraction * 0.5) * gaitWeight;
    const kneeLift = (0.45 + speedFraction * 0.85) * gaitWeight;

    // Pose targets each frame, then smooth toward them (crossfade
    // instead of snapping between states). Previous pose is captured
    // and blended after the target pose is computed below.
    const previousBodyY = rig.body.position.y;
    const previousBodyRotationX = rig.body.rotation.x;
    const previousBodyRotationY = rig.body.rotation.y;
    const previousBodyRotationZ = rig.body.rotation.z;
    const previousHeadRotationX = rig.head.rotation.x;
    const previousHeadRotationY = rig.head.rotation.y;
    const previousArmLeftX = rig.armLeft.rotation.x;
    const previousArmRightX = rig.armRight.rotation.x;
    const previousArmLeftZ = rig.armLeft.rotation.z;
    const previousArmRightZ = rig.armRight.rotation.z;
    const previousLegRotations = rig.legs.map((leg) => leg.rotation.x);
    const previousKneeRotations = rig.knees.map((knee) => knee.rotation.x);
    const previousElbowRotations = rig.elbows.map((elbow) => elbow.rotation.x);
    rig.body.position.y = entity.baseBodyY;
    rig.body.position.z = 0;
    rig.body.rotation.x = entity.baseBodyRotationX;
    rig.body.rotation.y = 0;
    rig.body.rotation.z = 0;
    rig.head.rotation.x = 0;
    rig.head.rotation.y = 0;

    if (agent.state === 'dead') {
      entity.deathSeconds += deltaSeconds;
      const fall = Math.min(1, entity.deathSeconds * 3);
      const easedFall = fall * fall * (3 - 2 * fall);
      rig.body.rotation.x = entity.baseBodyRotationX - easedFall * 1.35;
      rig.body.position.y = entity.baseBodyY * (1 - easedFall * 0.75);
      if (entity.deathSeconds > 1.2) {
        rig.group.position.y = -(entity.deathSeconds - 1.2) * 0.55;
      }
      return;
    }

    const breath = Math.sin(agent.elapsedSeconds * 1.8 + agent.agentId);
    rig.body.position.y += breath * 0.015 * (1 - gaitWeight);
    if (gaitWeight > 0.02) {
      rig.body.position.y += Math.abs(Math.sin(phase)) * bob - bob * 0.35;
      rig.body.rotation.x += lean;
      rig.body.rotation.y = Math.sin(phase) * 0.07 * gaitWeight;
      rig.body.rotation.z = Math.sin(phase) * 0.035 * gaitWeight;
      rig.head.rotation.x = -lean * 0.55 + Math.sin(phase * 2) * 0.02 * gaitWeight;
      rig.head.rotation.y = -Math.sin(phase) * 0.05 * gaitWeight;
      rig.legs.forEach((leg, legIndex) => {
        // Quadrupeds: diagonal pairs. Bipeds: legs half a cycle apart.
        const legPhase =
          rig.legs.length > 2
            ? phase + (legIndex === 0 || legIndex === 3 ? 0 : Math.PI) +
              Math.floor(legIndex / 2) * 0.35
            : phase + legIndex * Math.PI;
        leg.rotation.x = Math.sin(legPhase) * stride;
        const knee = rig.knees[legIndex];
        if (knee) {
          const recovery = Math.max(0, Math.sin(legPhase - 0.9));
          knee.rotation.x =
            0.08 * gaitWeight + Math.pow(recovery, 1.35) * kneeLift;
        }
      });
      if (rig.legs.length <= 2) {
        rig.armLeft.rotation.x = Math.sin(phase) * armSwing;
        rig.armRight.rotation.x = -Math.sin(phase) * armSwing;
        rig.elbows.forEach((elbow, elbowIndex) => {
          const armPhase = elbowIndex === 0 ? phase : phase + Math.PI;
          elbow.rotation.x =
            -(0.25 + speedFraction * 0.55) * gaitWeight -
            Math.max(0, Math.sin(armPhase)) * 0.3 * gaitWeight;
        });
      }
    } else {
      rig.legs.forEach((leg) => {
        leg.rotation.x = 0;
      });
      rig.knees.forEach((knee) => {
        knee.rotation.x = 0.05;
      });
      if (rig.legs.length <= 2) {
        rig.armLeft.rotation.x = breath * 0.06;
        rig.armRight.rotation.x = -breath * 0.06;
        rig.elbows.forEach((elbow) => {
          elbow.rotation.x = -0.18 + breath * 0.04;
        });
      }
    }

    // Attack phasing: anticipation coils slowly with torso twist,
    // strike snaps through with follow-through overshoot, recovery
    // settles back — no linear arm swing, no state snap.
    const easeInOut = (value: number): number => {
      const clamped = Math.max(0, Math.min(1, value));
      return clamped * clamped * (3 - 2 * clamped);
    };
    const easeOut = (value: number): number => {
      const clamped = Math.max(0, Math.min(1, value));
      return 1 - Math.pow(1 - clamped, 3);
    };
    switch (agent.state) {
      case 'aggro': {
        const alert = easeOut(agent.stateSeconds / 0.35);
        rig.head.rotation.x = -0.25 * alert;
        rig.body.position.y += 0.04 * alert;
        rig.body.rotation.y += 0.12 * alert;
        break;
      }
      case 'windup': {
        const move = agent.activeMove;
        const rawProgress = move
          ? Math.min(1, agent.stateSeconds / move.telegraphSeconds)
          : 0;
        // Anticipation: ease into the coil, hold the last beat.
        const progress = easeInOut(Math.min(1, rawProgress * 1.12));
        const perilousScale = move?.perilous ? 1.7 : 1;
        rig.body.position.y -= progress * 0.16 * perilousScale;
        rig.body.rotation.x += progress * -0.18 * perilousScale;
        rig.body.rotation.y += progress * 0.38 * perilousScale;
        rig.head.rotation.y = -progress * 0.22 * perilousScale;
        if (rig.legs.length <= 2) {
          rig.armRight.rotation.x = -2.4 * progress * (move?.perilous ? 1.25 : 1);
          rig.armLeft.rotation.x = -0.8 * progress;
          rig.elbows.forEach((elbow, elbowIndex) => {
            elbow.rotation.x = -(elbowIndex === 1 ? 1.05 : 0.65) * progress;
          });
          rig.legs.forEach((leg, legIndex) => {
            leg.rotation.x = (legIndex === 0 ? -0.32 : 0.28) * progress;
          });
          rig.knees.forEach((knee, kneeIndex) => {
            knee.rotation.x = (kneeIndex === 0 ? 0.55 : 0.3) * progress;
          });
        } else {
          rig.head.rotation.x = 0.3 * progress;
          rig.body.position.z = -progress * 0.08;
        }
        break;
      }
      case 'attack': {
        const move = agent.activeMove;
        const rawProgress = move
          ? Math.min(1, agent.stateSeconds / move.activeSeconds)
          : 0;
        // Strike lands in the first ~55%, follow-through overshoots
        // to ~78%, then the tail settles toward recovery.
        const strike = easeOut(Math.min(1, rawProgress / 0.55));
        const followThrough =
          rawProgress < 0.55
            ? strike
            : 1 + Math.sin(Math.min(1, (rawProgress - 0.55) / 0.23) * Math.PI) * 0.12 -
              easeInOut(Math.max(0, (rawProgress - 0.78) / 0.22)) * 0.18;
        if (move?.kind === 'spin') {
          rig.body.rotation.y = agent.elapsedSeconds * 16;
          rig.body.rotation.x += 0.18 * strike;
          if (rig.legs.length <= 2) {
            rig.armRight.rotation.x = -0.4;
            rig.armLeft.rotation.x = -0.4;
            rig.armRight.rotation.z = 1.2;
            rig.armLeft.rotation.z = -1.2;
          }
        } else {
          rig.body.rotation.y = 0.38 - followThrough * 0.72;
          rig.body.rotation.x += 0.34 * Math.sin(Math.min(rawProgress * 1.15, 1) * Math.PI);
          rig.body.position.y -= Math.sin(Math.min(rawProgress * 1.2, 1) * Math.PI) * 0.05;
          rig.head.rotation.y = -rig.body.rotation.y * 0.45;
          if (rig.legs.length <= 2) {
            rig.armRight.rotation.x = -2.4 + followThrough * 3.35;
            rig.armLeft.rotation.x = -0.8 + followThrough * 1.5;
            rig.elbows.forEach((elbow, elbowIndex) => {
              const anticipationBend = elbowIndex === 1 ? -1.05 : -0.65;
              elbow.rotation.x = anticipationBend * (1 - strike) - 0.08 * strike;
            });
            rig.legs.forEach((leg, legIndex) => {
              leg.rotation.x =
                (legIndex === 0 ? -0.32 - followThrough * 0.18 : 0.28 + followThrough * 0.22);
            });
            rig.knees.forEach((knee, kneeIndex) => {
              knee.rotation.x = kneeIndex === 0 ? 0.55 + followThrough * 0.25 : 0.3;
            });
          } else {
            rig.head.rotation.x = -0.38 * Math.sin(Math.min(rawProgress * 1.15, 1) * Math.PI);
            rig.body.position.z = followThrough * 0.1;
          }
        }
        break;
      }
      case 'stagger': {
        const settle = easeOut(agent.stateSeconds / 0.3);
        rig.body.position.y -= 0.34 * settle;
        rig.body.rotation.x += 0.42 * settle;
        rig.body.rotation.z += Math.sin(agent.stateSeconds * 9) * 0.05 * settle;
        rig.head.rotation.x = 0.5 * settle;
        if (rig.legs.length <= 2) {
          rig.armLeft.rotation.x = 0.7 * settle;
          rig.armRight.rotation.x = 0.9 * settle;
          rig.elbows.forEach((elbow) => {
            elbow.rotation.x = -0.25 * settle;
          });
          rig.knees.forEach((knee) => {
            knee.rotation.x = 0.65 * settle;
          });
        }
        break;
      }
      case 'recover': {
        const move = agent.activeMove;
        const rawProgress = move
          ? Math.min(1, agent.stateSeconds / Math.max(move.recoverySeconds, 0.01))
          : 1;
        const settle = easeInOut(rawProgress);
        // Unwind the follow-through twist/lean back to neutral.
        rig.body.rotation.y = -0.34 * (1 - settle);
        rig.body.rotation.x += 0.16 * (1 - settle);
        rig.body.position.y -= 0.05 * (1 - settle);
        if (rig.legs.length <= 2) {
          rig.armRight.rotation.x = 0.75 * (1 - settle);
          rig.armLeft.rotation.x = 0.55 * (1 - settle);
          rig.elbows.forEach((elbow) => {
            elbow.rotation.x = -0.35 * (1 - settle) - 0.18 * settle;
          });
        } else {
          rig.head.rotation.x = 0.18 * (1 - settle);
        }
        break;
      }
      default:
        break;
    }
    if (agent.state !== 'attack' || agent.activeMove?.kind !== 'spin') {
      // body.rotation.y already posed above (gait/twist/recover).
    }
    // Frame-rate independent smoothing over every posed joint;
    // strike stays responsive, anticipation/recovery settle soft.
    const smoothingRate =
      agent.state === 'attack' ? 24 : agent.state === 'windup' ? 16 : 12;
    const blend = 1 - Math.exp(-deltaSeconds * smoothingRate);
    const blendValue = (previous: number, target: number): number =>
      previous + (target - previous) * blend;
    rig.body.position.y = blendValue(previousBodyY, rig.body.position.y);
    rig.body.rotation.x = blendValue(previousBodyRotationX, rig.body.rotation.x);
    if (!(agent.state === 'attack' && agent.activeMove?.kind === 'spin')) {
      rig.body.rotation.y = blendValue(previousBodyRotationY, rig.body.rotation.y);
    }
    rig.body.rotation.z = blendValue(previousBodyRotationZ, rig.body.rotation.z);
    rig.head.rotation.x = blendValue(previousHeadRotationX, rig.head.rotation.x);
    rig.head.rotation.y = blendValue(previousHeadRotationY, rig.head.rotation.y);
    if (rig.legs.length <= 2) {
      rig.armLeft.rotation.x = blendValue(previousArmLeftX, rig.armLeft.rotation.x);
      rig.armRight.rotation.x = blendValue(previousArmRightX, rig.armRight.rotation.x);
      rig.armLeft.rotation.z = blendValue(previousArmLeftZ, rig.armLeft.rotation.z);
      rig.armRight.rotation.z = blendValue(previousArmRightZ, rig.armRight.rotation.z);
    }
    rig.legs.forEach((leg, legIndex) => {
      leg.rotation.x = blendValue(previousLegRotations[legIndex] ?? 0, leg.rotation.x);
    });
    rig.knees.forEach((knee, kneeIndex) => {
      knee.rotation.x = blendValue(previousKneeRotations[kneeIndex] ?? 0, knee.rotation.x);
    });
    rig.elbows.forEach((elbow, elbowIndex) => {
      elbow.rotation.x = blendValue(previousElbowRotations[elbowIndex] ?? 0, elbow.rotation.x);
    });
  }

  // --- Main update ------------------------------------------------------

  function update(deltaSeconds: number, hero: HeroCombatState): void {
    const events: AiEvent[] = [];
    const agents = [...entities.values()].map((entity) => entity.agent);

    entities.forEach((entity) => {
      updateAgent(
        entity.agent,
        deltaSeconds,
        { hero, neighbors: agents, definition: entity.definition },
        events,
      );
    });
    processAgentEvents(events, hero);

    // Contact damage: charges + spins during their active window.
    entities.forEach((entity) => {
      const agent = entity.agent;
      if (agent.state !== 'attack' || !agent.activeMove || !hero.alive) {
        return;
      }
      const move = agent.activeMove;
      if (move.kind === 'charge' && !agent.strikeApplied) {
        const distance = Math.hypot(hero.x - agent.x, hero.z - agent.z);
        if (distance <= agent.radiusMeters + (move.radiusMeters ?? 0.8)) {
          agent.strikeApplied = true;
          damageHeroFrom(agent, move, hero);
        }
      } else if (move.kind === 'spin') {
        const distance = Math.hypot(hero.x - agent.x, hero.z - agent.z);
        const tickDue = Math.floor(agent.stateSeconds / 0.45) !== Math.floor((agent.stateSeconds - deltaSeconds) / 0.45);
        if (tickDue && distance <= (move.radiusMeters ?? 2.5) + 0.3) {
          damageHeroFrom(agent, move, hero, 0.7);
        }
      } else if (move.kind === 'beam' && beamAgentId === agent.agentId && beamMesh) {
        const distance = Math.hypot(hero.x - agent.x, hero.z - agent.z);
        if (distance > move.rangeMeters + 3) {
          beamMesh.visible = false;
        } else {
          beamMesh.visible = true;
          const fromY = entity.rig.heightMeters * 0.75;
          beamMesh.position.set((agent.x + hero.x) / 2, fromY * 0.75, (agent.z + hero.z) / 2);
          beamMesh.scale.set(1, Math.max(distance, 0.1), 1);
          beamMesh.rotation.z = Math.PI / 2;
          beamMesh.rotation.y = -Math.atan2(hero.x - agent.x, hero.z - agent.z) + Math.PI / 2;
          beamTickAccumulator += deltaSeconds;
          if (beamTickAccumulator >= 0.25) {
            beamTickAccumulator = 0;
            damageHeroFrom(agent, move, hero, 0.25);
            agent.health = Math.min(agent.maxHealth, agent.health + agent.maxHealth * 0.004);
          }
        }
      }
    });

    // Projectiles.
    for (let index = projectiles.length - 1; index >= 0; index -= 1) {
      const projectile = projectiles[index];
      projectile.lifeSeconds += deltaSeconds;
      projectile.x += projectile.velocityX * deltaSeconds;
      projectile.z += projectile.velocityZ * deltaSeconds;
      projectile.mesh.position.set(projectile.x, 1.1, projectile.z);
      projectile.mesh.rotation.y += deltaSeconds * 9;
      const heroDistance = Math.hypot(hero.x - projectile.x, hero.z - projectile.z);
      if (hero.alive && heroDistance <= 0.55) {
        applyHeroHit(
          projectile.damage, projectile.sourceName,
          projectile.velocityX * 0.2, projectile.velocityZ * 0.2,
          {
            perilous: projectile.perilous,
            deflectable: true,
            attackerAgentId: projectile.attackerAgentId,
            attackerIsBoss: projectile.attackerIsBoss,
            weaponKind: projectile.weaponKind,
          },
          hero,
        );
        scene.remove(projectile.mesh);
        projectiles.splice(index, 1);
      } else if (projectile.lifeSeconds > 2.2) {
        scene.remove(projectile.mesh);
        projectiles.splice(index, 1);
      }
    }

    // Pending strikes (volley circles, root lines, combo follow-ups).
    for (let index = pendingStrikes.length - 1; index >= 0; index -= 1) {
      const strike = pendingStrikes[index];
      strike.delaySeconds -= deltaSeconds;
      if (strike.delaySeconds > 0) {
        continue;
      }
      scene.remove(strike.mesh);
      pendingStrikes.splice(index, 1);
      if (!hero.alive) {
        continue;
      }
      if (strike.sourceName.startsWith('arc:')) {
        const [, agentIdText, moveId] = strike.sourceName.split(':');
        const entity = entities.get(Number(agentIdText));
        const move = entity?.agent.activeMove;
        if (entity && move && move.id === moveId && entity.agent.state === 'attack') {
          entity.agent.strikeFacingRadians = Math.atan2(
            hero.x - entity.agent.x,
            hero.z - entity.agent.z,
          );
          if (heroInArc(entity.agent, hero, move.rangeMeters, move.arcDegrees ?? 100)) {
            damageHeroFrom(entity.agent, move, hero);
          }
        }
        continue;
      }
      burstParticles(strike.x, 0.35, strike.z, 0x5a4230, 10, 2.2);
      const distance = Math.hypot(hero.x - strike.x, hero.z - strike.z);
      if (distance <= strike.radiusMeters + 0.3) {
        applyHeroHit(strike.damage, strike.sourceName, 0, 0, {
          perilous: strike.perilous ?? false,
          deflectable: true,
          attackerAgentId: strike.attackerAgentId ?? null,
          attackerIsBoss: strike.attackerIsBoss ?? false,
          weaponKind: strike.weaponKind ?? 'environment',
        }, hero);
      }
    }

    // Damage zones (spore clouds / flood).
    for (let index = zones.length - 1; index >= 0; index -= 1) {
      const zone = zones[index];
      zone.secondsLeft -= deltaSeconds;
      zone.tickAccumulator += deltaSeconds;
      const material = zone.mesh.material as THREE.MeshBasicMaterial;
      material.opacity = Math.min(0.4, zone.secondsLeft * 0.3);
      if (hero.alive && zone.tickAccumulator >= 0.5) {
        zone.tickAccumulator = 0;
        const distance = Math.hypot(hero.x - zone.x, hero.z - zone.z);
        if (distance <= zone.radiusMeters) {
          applyHeroHit(zone.damagePerSecond * 0.5, zone.sourceName, 0, 0, {
            perilous: false,
            deflectable: false,
            attackerAgentId: null,
            attackerIsBoss: false,
            weaponKind: 'magic',
          }, hero);
        }
      }
      if (zone.secondsLeft <= 0) {
        scene.remove(zone.mesh);
        zones.splice(index, 1);
      }
    }

    // Thorn cage lifetime.
    if (cage) {
      cage.secondsLeft -= deltaSeconds;
      if (cage.secondsLeft <= 0) {
        scene.remove(cage.group);
        cage = null;
      }
    }

    // Telegraph pulse.
    telegraphs.forEach((telegraph) => {
      const material = telegraph.mesh.material as THREE.MeshBasicMaterial;
      material.opacity = telegraph.move.perilous
        ? 0.42 + Math.sin(performance.now() * 0.03) * 0.16
        : 0.24 + Math.sin(performance.now() * 0.02) * 0.1;
    });
    perilousMarkers.forEach((marker, agentId) => {
      const entity = entities.get(agentId);
      if (entity) {
        marker.position.set(
          entity.agent.x,
          entity.rig.heightMeters + 0.85 + Math.sin(performance.now() * 0.012) * 0.07,
          entity.agent.z,
        );
        const pulse = 0.95 + Math.sin(performance.now() * 0.03) * 0.13;
        marker.scale.set(pulse, pulse, 1);
      }
    });

    // Particles + damage numbers.
    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index];
      particle.lifeSeconds += deltaSeconds;
      const orbit = particle.mesh.userData.orbit as
        | { centerX: number; centerZ: number; radius: number; angle: number; speed: number; rise: number; tumble: number }
        | undefined;
      if (orbit) {
        orbit.angle += orbit.speed * deltaSeconds;
        orbit.radius += deltaSeconds * 0.55;
        particle.mesh.position.set(
          orbit.centerX + Math.cos(orbit.angle) * orbit.radius,
          particle.mesh.position.y + orbit.rise * deltaSeconds,
          orbit.centerZ + Math.sin(orbit.angle) * orbit.radius,
        );
        particle.mesh.rotation.set(
          orbit.tumble + particle.lifeSeconds * 6,
          -orbit.angle,
          particle.lifeSeconds * 4,
        );
      } else {
        particle.velocityY -= 9 * deltaSeconds;
        particle.mesh.position.x += particle.velocityX * deltaSeconds;
        particle.mesh.position.y = Math.max(
          0.04,
          particle.mesh.position.y + particle.velocityY * deltaSeconds,
        );
        particle.mesh.position.z += particle.velocityZ * deltaSeconds;
      }
      if (particle.mesh.userData.expandTo) {
        const expandProgress = particle.lifeSeconds / particle.maxLifeSeconds;
        particle.mesh.scale.setScalar(0.2 + expandProgress * ((particle.mesh.userData.expandTo as number) - 0.2));
        particle.mesh.position.y = 0.05;
      }
      const material = particle.mesh.material as THREE.MeshBasicMaterial;
      material.opacity = Math.max(0, 1 - particle.lifeSeconds / particle.maxLifeSeconds);
      if (particle.lifeSeconds >= particle.maxLifeSeconds) {
        scene.remove(particle.mesh);
        particles.splice(index, 1);
      }
    }
    for (let index = damageNumbers.length - 1; index >= 0; index -= 1) {
      const number = damageNumbers[index];
      number.lifeSeconds += deltaSeconds;
      number.sprite.position.y += deltaSeconds * 1.35;
      const pop = 1 + Math.max(0, 0.55 - number.lifeSeconds * 2.4);
      number.sprite.scale.set(number.baseScaleX * pop, number.baseScaleY * pop, 1);
      const material = number.sprite.material as THREE.SpriteMaterial;
      material.opacity = Math.max(0, 1 - Math.max(0, number.lifeSeconds - 0.45) / 0.55);
      if (number.lifeSeconds > 1) {
        scene.remove(number.sprite);
        damageNumbers.splice(index, 1);
      }
    }

    // Animate + clean up long-dead entities.
    const deadToRemove: number[] = [];
    entities.forEach((entity) => {
      animateEntity(entity, deltaSeconds);
      if (entity.agent.state === 'dead' && entity.deathSeconds > 2.4) {
        deadToRemove.push(entity.agent.agentId);
      }
    });
    deadToRemove.forEach((agentId) => {
      const entity = entities.get(agentId);
      if (entity) {
        scene.remove(entity.rig.group);
        entities.delete(agentId);
      }
    });
  }

  function getFinisherReadyBoss(): Agent | null {
    if (finisherReadyAgentId === null) {
      return null;
    }
    return entities.get(finisherReadyAgentId)?.agent ?? null;
  }

  function finishBoss(): boolean {
    const boss = getFinisherReadyBoss();
    if (!boss) {
      return false;
    }
    finisherReadyAgentId = null;
    const events: AiEvent[] = [];
    applyDamageToAgent(boss, boss.maxHealth * 10, 0, 0, 0, { heavy: true, events });
    processAgentEvents(events, { x: boss.x, z: boss.z, facingRadians: 0, alive: true });
    return true;
  }

  function getExecutable(hero: HeroCombatState): Agent | null {
    let nearest: Agent | null = null;
    let nearestDistance: number = EXECUTION_RULES.promptRangeMeters;
    entities.forEach((entity) => {
      const agent = entity.agent;
      if (agent.isBoss || agent.state === 'dead') {
        return;
      }
      const executable =
        agent.state === 'stagger' ||
        agent.health / agent.maxHealth <= EXECUTION_RULES.healthThreshold;
      if (!executable) {
        return;
      }
      const distance = Math.hypot(hero.x - agent.x, hero.z - agent.z);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = agent;
      }
    });
    return nearest;
  }

  function executeAgent(agentId: number): EnemyDefinition | null {
    const entity = entities.get(agentId);
    if (!entity || entity.agent.state === 'dead') {
      return null;
    }
    const events: AiEvent[] = [];
    applyDamageToAgent(entity.agent, entity.agent.maxHealth * 10, 0, 0, 0, {
      heavy: true,
      events,
    });
    burstParticles(entity.agent.x, 1, entity.agent.z, 0x6e1f1f, 26, 3.2);
    processAgentEvents(events, {
      x: entity.agent.x,
      z: entity.agent.z,
      facingRadians: 0,
      alive: true,
    });
    return entity.definition;
  }

  return {
    spawnSkillFx,
    spawnPack,
    spawnBoss,
    spawnAmbush,
    clear,
    despawnFar,
    update,
    heroStrike,
    getAgents: () => [...entities.values()].map((entity) => entity.agent),
    getBossAgent: () =>
      [...entities.values()].find((entity) => entity.agent.isBoss)?.agent ?? null,
    heroRooted: () => cage !== null,
    getFinisherReadyBoss,
    finishBoss,
    getExecutable,
    executeAgent,
  };
}
