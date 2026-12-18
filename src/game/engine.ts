import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { act1Forest } from '../acts/act1-forest/scene';
import {
  buildAct1Slice,
  resolveCircleColliders,
  sliceStageForState,
  KIBA_ARENA_GATE_Z,
  KIBA_SPAWN,
  KIBA_TRIGGER_Z,
  RIVER_BAND,
  SLICE_ARENA_SPAWN,
  SLICE_BOUNDS,
  SLICE_BRIDGE_SPAWN,
  SLICE_COLLIDERS,
  SLICE_DESTRUCTIBLES,
  SLICE_NPCS,
  SLICE_PACKS,
  SLICE_SPAWN,
  VILLAGE_GATE_Z,
  type SliceHandles,
  type SliceStage,
} from '../acts/act1-forest/slice';
import { TOWNS, VENDOR_STOCK } from '../data/towns';
import { advanceQuest } from '../data/quests';
import { COPY } from '../ui/translations';
import { act2Crypt } from '../acts/act2-crypt/scene';
import {
  buildAct1World,
  type Act1NpcPlacement,
  type Act1World,
} from '../acts/act1-forest/act1-world';
import { ACT1_ROUTE, zoneById, type ZoneId } from '../data/zones';
import { createAtmosphere, type Atmosphere } from './atmosphere';
import { createIntroCinematic, type IntroCinematic } from './intro';
import {
  allocateAttribute as allocateAttributePoint,
  createProgression,
  deriveStats,
  gainExperience,
  xpToNextLevel,
  type AttributeAllocation,
  type AttributeId,
  type CharacterProgression,
  type DerivedStats,
  type GainXpResult,
} from '../data/attributes';
import { bossById, bossIntroCard, lieutenantBuffsRemaining } from '../data/bosses';
import { ARENA_PACKS } from '../data/enemies';
import {
  HEAVY_ATTACK,
  LIGHT_ATTACK,
  chargeFractionForHold,
  heavyDamageMultiplier,
  heavyPoiseDamage,
} from '../data/attacks';
import {
  EXECUTION_RULES,
  executionForEnemy,
  finisherForBoss,
} from '../data/finishers';
import { createCombatSystem, type CombatSystem, type JuiceKind } from './combat';
import {
  DEFENSE,
  applyDefenseResolution,
  createDefenseState,
  resolveIncomingHit,
  type DefenseResolution,
  type IncomingHit,
} from './defense';
import {
  COMBO_BUFFER_SECONDS,
  resolveComboInput,
  type ComboInput,
} from '../data/combos';
import { createAudioManager } from './audio';
import { combatContactSfx, type AudioSettings } from '../data/audio';
import { healthFraction, poiseFraction, type Agent } from './ai';
import { itemById, STARTING_GEAR, type ItemDefinition } from '../data/items';
import {
  gearTotalsFromItems,
  rollLoot,
  type LootDrop,
  type RolledItem,
} from '../data/loot';
import {
  variantById,
  type EventTemplateId,
  type EventVariant,
  type FactionId,
} from '../data/events';
import { DEMO_MINIMAP_DEFINITIONS } from '../data/minimap';
import { skillById } from '../data/skills';
import {
  applyConsequences,
  priceFor,
  availableChoices,
  createConsequenceState,
  markVariantCompleted,
  pickVariant,
  rollEventSpawn,
  type ConsequenceState,
} from './consequences';
import {
  createExploredGrid,
  revealExplored,
  type ExploredGrid,
  type MinimapMarker,
  type MinimapState,
} from './minimap';
import type { RouteProgress } from '../data/zones';
import {
  createCc0HeroRig,
  createDestructible,
  createEquipmentModel,
  updateDestructibleShards,
  type DestructibleKind,
  type DestructibleProp,
  type HeroRig,
} from '../models';
import { EQUIPMENT_SLOTS, type ActId, type ActSceneConfig, type EquipmentSlot, type HeroSkillId } from './types';
import type { QualityLevel, SaveStateData } from './save';

// Minimal but real engine: isometric follow camera, keyboard movement,
// procedural hero animation, equipment swaps by item id, act switching.
// Performance light: pixel ratio capped, 3 lights total, fog hides distance.

const ACT_SCENES: Record<ActId, ActSceneConfig> = {
  'act1-forest': act1Forest,
  'act2-crypt': act2Crypt,
};

// Landscape-first Diablo framing (Hoang phone feedback, 2026-12-17):
// the old (8, 9.5, 8) offset made the hero huge and hid the village.
// This offset is ~60% farther away at the same isometric angle, so the
// hero reads smaller and the road, houses, packs and boss arena fit.
const CAMERA_OFFSET = new THREE.Vector3(12.8, 15.2, 12.8);
const CAMERA_FOV_LANDSCAPE = 44;
const CAMERA_FOV_PORTRAIT = 52;

// Narrow/portrait frames get extra distance + FOV so surroundings are
// not cropped away before the rotate-device prompt is obeyed. Wide
// landscape phones use the tuned base framing unchanged.
function cameraDistanceScaleForAspect(aspect: number): number {
  if (aspect >= 1.6) return 1;
  if (aspect <= 0.6) return 1.3;
  const blend = (aspect - 0.6) / 1.0;
  return 1.3 - blend * 0.3;
}

function cameraFovForAspect(aspect: number): number {
  if (aspect >= 1.35) return CAMERA_FOV_LANDSCAPE;
  if (aspect <= 0.75) return CAMERA_FOV_PORTRAIT;
  const blend = (aspect - 0.75) / 0.6;
  return CAMERA_FOV_PORTRAIT + blend * (CAMERA_FOV_LANDSCAPE - CAMERA_FOV_PORTRAIT);
}
const HERO_SPEED = 4.2;
const WORLD_BOUND = 13;

// Snapshot the React HUD renders (level, points, gold, derived stats).
export interface EngineStateSnapshot {
  level: number;
  experience: number;
  experienceToNextLevel: number;
  unspentPoints: number;
  allocated: AttributeAllocation;
  gold: number;
  potions: number;
  inventoryCount: number;
  inventory: RolledItem[];
  equippedRolledItems: Partial<Record<EquipmentSlot, RolledItem>>;
  equippedBaseItemIds: Partial<Record<EquipmentSlot, string>>;
  actId: ActId;
  zoneId: string;
  derivedStats: DerivedStats;
  defeatedBossIds: string[];
  lastDropSummary: string | null;
  heroHealthPercent: number;
  activeEvent: {
    variantId: string;
    title: string;
    dialogue: string[];
    choices: Array<{ id: string; label: string; description: string }>;
  } | null;
  lastEventOutcome: string | null;
  reputation: Record<FactionId, number>;
  allies: Array<{ allyId: string; name: string }>;
  unlockedSecretBossIds: string[];
  // Combat state for HUD: hero HP, boss bar + poise bar, prompts.
  heroHealth: number;
  heroMaxHealth: number;
  heroDead: boolean;
  chargeFraction: number;
  // Seconds remaining per skill id, for minimal HUD cooldown sweeps.
  skillCooldowns: Partial<Record<HeroSkillId, number>>;
  // Defense (game/defense.ts): stamina + posture slim bars, deflect
  // flash/chain for HUD pulse, combo sequence hint.
  staminaFraction: number;
  postureFraction: number;
  blocking: boolean;
  deflectFlashAt: number;
  deflectChain: number;
  comboSequence: string;
  comboMoveName: string | null;
  boss: {
    bossId: string;
    name: string;
    rankTitle: string;
    title: string;
    healthFraction: number;
    poiseFraction: number;
    phase: number;
    finisherReady: boolean;
    finisherName: string | null;
  } | null;
  bossIntro: { name: string; rankTitle: string; title: string } | null;
  executable: { enemyName: string; executionName: string } | null;
  lastCombatEvent: string | null;
  audioMuted: boolean;
  // Act 1 slice: objective stage, NPC dialogue, interact prompt.
  sliceStage: SliceStage;
  zoneName: string;
  objective: string;
  interactNpcName: string | null;
  // Intro cinematic overlay state (null when gameplay is running).
  intro: {
    sceneIndex: number;
    fadeOpacity: number;
    titleOpacity: number;
  } | null;
  dialogue: {
    npcId: string;
    npcName: string;
    npcRole: string;
    lines: string[];
    actions: Array<{ id: string; label: string }>;
  } | null;
}

export interface GameEngineCallbacks {
  onStateChange?: (snapshot: EngineStateSnapshot) => void;
  onMinimapUpdate?: (state: MinimapState) => void;
}

export interface GameEngine {
  equipItem(itemId: string): boolean;
  unequipSlot(slot: EquipmentSlot): void;
  setAct(actId: ActId): void;
  // Progression (data/attributes.ts): XP in, 6 points per level out.
  gainXp(experienceAmount: number): GainXpResult;
  allocateAttribute(attributeId: AttributeId): boolean;
  getProgression(): CharacterProgression;
  getDerivedStats(): DerivedStats;
  // Loot (data/loot.ts): roll + collect a boss drop; defeatBoss also
  // grants boss XP and records route progress (data/zones.ts gates).
  rollBossLoot(bossId: string): LootDrop;
  defeatBoss(bossId: string): LootDrop;
  getInventory(): RolledItem[];
  equipRolledItem(itemUid: string): boolean;
  getRouteProgress(): RouteProgress;
  getStateSnapshot(): EngineStateSnapshot;
  // Common random events (data/events.ts templates + variants,
  // game/consequences.ts store). spawnEvent forces a template/variant;
  // rollRandomEvent uses trigger chances for the current zone.
  spawnEvent(templateId: EventTemplateId): EventVariant | null;
  spawnEventVariant(variantId: string): EventVariant | null;
  rollRandomEvent(): EventVariant | null;
  resolveEventChoice(choiceId: string): boolean;
  getActiveEvent(): EventVariant | null;
  getConsequenceState(): ConsequenceState;
  // Common minimap (game/minimap.ts): external systems (enemies, loot)
  // push markers; engine adds hero/exits/destructibles/event itself.
  setMinimapMarkers(markers: MinimapMarker[]): void;
  getMinimapState(): MinimapState;
  // Trigger a skill if its cooldown (data/skills.ts) is ready and the
  // hero is not mid-animation. Returns whether it fired.
  useSkill(skillId: HeroSkillId): boolean;
  skillCooldownRemaining(skillId: HeroSkillId): number;
  // Combat arena demo: spawn enemy packs / a boss (data/enemies.ts
  // ARENA_PACKS, data/bosses.ts). Boss arena is the Act 1 clearing.
  spawnArenaPack(packId: string): void;
  spawnBossArena(bossId: string): void;
  // Act 1 slice interaction + touch controls (Hud joystick/buttons).
  interact(): boolean;
  resolveDialogueAction(actionId: string): void;
  closeDialogue(): void;
  setTouchMove(screenX: number, screenY: number): void;
  touchAttackStart(): void;
  touchAttackEnd(): void;
  // Sekiro defense: dodge step (i-frames) + block/deflect hold.
  dodge(): boolean;
  setBlocking(held: boolean): void;
  startSliceAt(stage: 'village' | 'bridge' | 'kiba'): void;
  startAtZone(zoneId: string): void;
  usePotion(): boolean;
  respawn(): void;
  // Menu/pause: freezes simulation, keeps rendering the scene behind.
  setPaused(paused: boolean): void;
  // Intro cinematic (skippable): wife narration over visual scenes.
  startIntro(startScene?: number): void;
  skipIntro(): void;
  setAudioSettings(settings: Partial<AudioSettings>): void;
  setQuality(quality: QualityLevel): void;
  // Save system (game/save.ts): export/import the whole run.
  exportSaveState(): SaveStateData;
  importSaveState(state: SaveStateData): void;
  newGame(withIntro: boolean): void;
  toggleMute(): boolean;
  dispose(): void;
}

export interface GameEngineOptions {
  // Main menu owns the first screen: no auto-intro, world paused behind it.
  startInMenu?: boolean;
}

export function createGameEngine(
  container: HTMLElement,
  callbacks: GameEngineCallbacks = {},
  options: GameEngineOptions = {},
): GameEngine {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  container.appendChild(renderer.domElement);
  // Vignette overlay: darkens frame edges like the concept grade.
  const vignette = document.createElement('div');
  vignette.style.position = 'absolute';
  vignette.style.inset = '0';
  vignette.style.pointerEvents = 'none';
  vignette.style.background =
    'radial-gradient(ellipse at center, transparent 52%, rgba(4,10,7,0.42) 88%, rgba(2,6,4,0.72) 100%)';
  vignette.style.zIndex = '1';
  if (getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }
  container.appendChild(vignette);

  const scene = new THREE.Scene();
  // Low-intensity environment so steel facets read as metal, not plastic.
  const environmentGenerator = new THREE.PMREMGenerator(renderer);
  scene.environment = environmentGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.26;
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV_LANDSCAPE, 16 / 9, 0.1, 130);

  const hemisphereLight = new THREE.HemisphereLight(0x8fa58c, 0x141a14, 0.62);
  scene.add(hemisphereLight);

  // Cool moonlight is the key light; torch is only a warm side accent.
  const moonlight = new THREE.DirectionalLight(0xaec6e8, 2.9);
  moonlight.position.set(7, 15, 8);
  moonlight.castShadow = true;
  // Performance-capped soft shadows: one 2048 map, frustum tight around
  // the hero-following view so shadows stay readable, not washed out.
  moonlight.shadow.mapSize.set(2048, 2048);
  moonlight.shadow.camera.left = -16;
  moonlight.shadow.camera.right = 16;
  moonlight.shadow.camera.top = 16;
  moonlight.shadow.camera.bottom = -16;
  moonlight.shadow.camera.near = 2;
  moonlight.shadow.camera.far = 55;
  moonlight.shadow.bias = -0.0004;
  moonlight.shadow.normalBias = 0.03;
  moonlight.shadow.radius = 3;
  scene.add(moonlight);
  scene.add(moonlight.target);

  // Warm torch glow that travels with the hero, offset to his side so
  // it accents the steel instead of tinting it copper.
  const heroLight = new THREE.PointLight(0xffb066, 13, 11, 1.9);
  scene.add(heroLight);

  // Pale moonlight rim from behind-left: separates the dark silhouette
  // from the fog. (Green light = corruption only, never ambient.)
  const rimLight = new THREE.DirectionalLight(0xb9d2e2, 1.85);
  rimLight.position.set(-9, 7, -10);
  scene.add(rimLight);
  scene.add(rimLight.target);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(360, 48),
    new THREE.MeshStandardMaterial({ color: 0x2c2e33, flatShading: true, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -248; // full Act 1 route: village (+Z) to Elderroot (-518)
  ground.receiveShadow = true;
  scene.add(ground);

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // CC0 human base Renjiro (Hoang approved body + outfit match).
  const hero: HeroRig = createCc0HeroRig();
  scene.add(hero.group);

  // --- Progression / loot state ---
  const progression = createProgression();
  const routeProgress: RouteProgress = { defeatedBossIds: [] };
  let gold = 60; // enough for Toma's potions before the bridge
  let potions = 1;
  const inventory: RolledItem[] = [];
  const equippedRolledItems = new Map<EquipmentSlot, RolledItem>();
  const equippedBaseItems = new Map<EquipmentSlot, ItemDefinition>();
  let lastDropSummary: string | null = null;
  let heroHealthPercent = 100;
  const consequenceState = createConsequenceState();
  let activeEvent: EventVariant | null = null;
  let lastEventOutcome: string | null = null;
  let zoneCounter = 0;
  let currentZoneId = 'village-outskirts';
  const exploredGrids = new Map<string, ExploredGrid>();
  let externalMinimapMarkers: MinimapMarker[] = [];
  let lastMinimapNotifySeconds = -1;

  // --- Combat state (game/combat.ts + game/ai.ts) ---
  let heroHealth = 120;
  let heroDead = false;
  let heroInvulnerableUntil = 0;
  let heroKnockbackX = 0;
  let heroKnockbackZ = 0;
  // Smoothed locomotion velocity: acceleration/deceleration instead
  // of instant full-speed starts and dead stops.
  let heroVelocityX = 0;
  let heroVelocityZ = 0;
  let lastCombatEvent: string | null = null;
  let bossIntroUntil = 0;
  let bossIntroCardData: { name: string; rankTitle: string; title: string } | null = null;
  // Juice: hit-stop freezes time briefly; shake decays.
  let hitStopSeconds = 0;
  let shakeMagnitude = 0;
  // Tap/hold attack input.
  let attackPressStartedAt: number | null = null;
  let chargeFraction = 0;
  let heavyRecoveryUntil = 0;
  let paused = options.startInMenu === true;
  // Defense state (game/defense.ts): dodge/block/deflect/posture.
  const defense = createDefenseState();
  let stamina: number = DEFENSE.staminaMax;
  let lastStaminaUseAt = -999;
  let lastPostureDamageAt = -999;
  let dodgeDirectionX = 0;
  let dodgeDirectionZ = -1;
  let dodgeEndsAt = 0;
  let deflectFlashAt = -999;
  let cameraPush = 0;
  let slowMotionUntil = 0;
  // Branching combo state (data/combos.ts).
  let comboSequence = '';
  let comboMoveName: string | null = null;
  let lastComboMoveAt = -999;
  let bufferedComboInput: { input: ComboInput; charge: number; bufferedAt: number } | null = null;
  // Dodge afterimages: fading hero-silhouette ghosts.
  const dodgeGhosts: Array<{ mesh: THREE.Mesh; lifeSeconds: number }> = [];
  let lastGhostAt = 0;
  // Boss finisher cinematic.
  let finisherCinematic: {
    bossId: string;
    elapsedSeconds: number;
    durationSeconds: number;
    struck: boolean;
  } | null = null;

  const AMBUSH_ENEMY_FALLBACKS: Record<string, string> = {
    'mother-bear': 'oni-imp',
    'deserter-ashigaru': 'hooded-bandit',
    'skeleton-samurai': 'drowned-farmer',
    'root-spawn': 'drowned-farmer',
    'thorn-hound': 'gaunt-wolf',
  };

  const audio = createAudioManager();

  // --- Act 1 slice state ---
  let sliceHandles: SliceHandles | null = null;
  let act1World: Act1World | null = null;
  const spawnedPackIds = new Set<string>();
  const spawnedBossIds = new Set<string>();
  const visitedZoneIds = new Set<string>();
  const discoveredWaypointZoneIds = new Set<string>(['emberfall-village']);
  const solvedPuzzleBossIds = new Set<string>();
  let bellOrderProgress = 0;
  let litLanternUntil = new Map<string, number>();
  let brokenBarrelCount = 0;
  let lastStreamCheckSeconds = -1;
  let introCinematic: IntroCinematic | null = null;
  let atmosphere: Atmosphere | null = null;
  let kibaSpawned = false;
  let dialogueNpcId: string | null = null;
  const talkedNpcIds = new Set<string>();
  const touchMove = { screenX: 0, screenY: 0 };
  let lastSliceStage: SliceStage = 'village';
  let lastAmbientZoneId = '';

  function kibaDefeated(): boolean {
    return routeProgress.defeatedBossIds.includes('kiba-alpha');
  }

  function currentSliceStage(): SliceStage {
    if (routeProgress.defeatedBossIds.includes('elderroot')) return 'complete';
    if (kibaDefeated()) return 'bridge';
    if (kibaSpawned) return 'kiba';
    return currentZoneId === 'emberfall-village' ? 'village' : 'bridge';
  }

  function zoneAtHero(): ZoneId | null {
    if (!act1World) return null;
    const hx = hero.group.position.x;
    const hz = hero.group.position.z;
    // Secrets first (they overlap parent latitude bands).
    const ordered = [...act1World.zones].sort((a, b) =>
      a.kind === 'secret' ? -1 : b.kind === 'secret' ? 1 : 0,
    );
    for (const zone of ordered) {
      const b = zone.bounds;
      if (hx >= b.minX && hx <= b.maxX && hz >= b.minZ && hz <= b.maxZ) return zone.id;
    }
    return null;
  }

  function currentObjective(): string {
    if (routeProgress.defeatedBossIds.includes('elderroot')) {
      return 'Elderroot is dead. Diana was taken below — the tomb door stands open. (Act 2)';
    }
    const zoneId = (currentZoneId || 'emberfall-village') as ZoneId;
    let definition;
    try { definition = zoneById(zoneId); } catch { return 'Follow Diana\'s trail north.'; }
    if (definition.kind === 'secret' && definition.bossId && !routeProgress.defeatedBossIds.includes(definition.bossId)) {
      return definition.puzzle ?? `Face ${bossById(definition.bossId).name}`;
    }
    if (definition.gateBossId && !routeProgress.defeatedBossIds.includes(definition.gateBossId)) {
      return `Defeat ${bossById(definition.gateBossId).name} to open the way north`;
    }
    if (definition.bossId && !routeProgress.defeatedBossIds.includes(definition.bossId)) {
      return `Face ${bossById(definition.bossId).name}`;
    }
    const next = definition.nextZoneId ? zoneById(definition.nextZoneId).name : null;
    return next ? `Head north to ${next} — follow Diana\'s trail` : 'Follow Diana\'s trail';
  }

  function npcDefinition(npcId: string) {
    return TOWNS[0].npcs.find((npc) => npc.npcId === npcId);
  }

  function nearestSliceNpc(): Act1NpcPlacement | null {
    if (currentAct?.id !== 'act1-forest' || heroDead || !act1World) {
      return null;
    }
    let nearest: Act1NpcPlacement | null = null;
    let nearestDistance = 2.9;
    act1World.npcs.forEach((placement) => {
      const distance = Math.hypot(
        hero.group.position.x - placement.x,
        hero.group.position.z - placement.z,
      );
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = placement;
      }
    });
    return nearest;
  }

  function applyJuice(kind: JuiceKind, intensity = 1): void {
    const scale = Math.min(2.2, 0.75 + intensity * 0.35);
    // Impact audio rides the same juice events as hit-stop/shake.
    // Hero blade into monster flesh = slash/tear, never metal.
    // Ground slam is earth/stone thump even when it misses the hero.
    if (kind === 'hit') audio.play(combatContactSfx('flesh-light'));
    if (kind === 'heavy-hit') audio.play(combatContactSfx('flesh-heavy'));
    if (kind === 'ground-slam') audio.play('break-stone', 0.9);
    if (kind === 'kill') audio.play('enemy-death');
    if (kind === 'stagger') audio.play('poise-break');
    if (kind === 'guard-break') audio.play('guard-break');
    if (kind === 'hero-hurt') audio.play('hero-hurt');
    if (kind === 'boss-phase') audio.play('boss-roar', 0.8);
    if (kind === 'perilous-warning') audio.play('perilous-warning');
    switch (kind) {
      case 'hit':
        hitStopSeconds = Math.max(hitStopSeconds, 0.05 * scale);
        shakeMagnitude = Math.max(shakeMagnitude, 0.075 * scale);
        break;
      case 'heavy-hit':
        hitStopSeconds = Math.max(hitStopSeconds, 0.115 * scale);
        shakeMagnitude = Math.max(shakeMagnitude, 0.21 * scale);
        break;
      case 'ground-slam':
        shakeMagnitude = Math.max(shakeMagnitude, 0.14);
        break;
      case 'kill':
        hitStopSeconds = Math.max(hitStopSeconds, 0.095);
        shakeMagnitude = Math.max(shakeMagnitude, 0.15);
        break;
      case 'stagger':
        hitStopSeconds = Math.max(hitStopSeconds, 0.085);
        shakeMagnitude = Math.max(shakeMagnitude, 0.12);
        break;
      case 'guard-break':
        hitStopSeconds = Math.max(hitStopSeconds, 0.14);
        shakeMagnitude = Math.max(shakeMagnitude, 0.27);
        lastCombatEvent = 'Guard broken!';
        break;
      case 'hero-hurt':
        shakeMagnitude = Math.max(shakeMagnitude, 0.12);
        break;
      case 'boss-phase':
        shakeMagnitude = Math.max(shakeMagnitude, 0.22);
        lastCombatEvent = 'The boss enrages!';
        break;
    }
  }

  function damageHero(
    amount: number,
    sourceName: string,
    knockbackX: number,
    knockbackZ: number,
    hit: Omit<IncomingHit, 'amount' | 'sourceName'>,
  ): DefenseResolution {
    const ignored: DefenseResolution = {
      kind: 'ignored', heroDamage: 0, heroPostureDelta: 0,
      enemyPoiseDamage: 0, chain: 0, guardBroken: false, knockbackScale: 0,
    };
    if (heroDead || finisherCinematic) {
      return ignored;
    }
    // Brief post-hit invulnerability still applies, except it must not
    // eat a deflect/block read — defense resolves first when guarding
    // or dodging.
    const guarding = defense.blocking || engineElapsedSeconds < defense.dodgeIFramesUntil;
    if (!guarding && engineElapsedSeconds < heroInvulnerableUntil) {
      return ignored;
    }
    const resolution = resolveIncomingHit(
      defense,
      { amount, sourceName, ...hit },
      engineElapsedSeconds,
    );
    applyDefenseResolution(defense, resolution, engineElapsedSeconds);
    const derived = getDerivedStats();

    if (resolution.kind === 'deflected') {
      // LOUD metallic CLANG — loudest combat sound, ducks music and
      // ambience, pitch rises with the chain. Plus slow-mo, hit-stop,
      // screen pulse (HUD flash), camera push, blade snap pose.
      const chainPitch = 1 + Math.min(resolution.chain - 1, 6) * 0.09;
      const metalOnMetal = hit.weaponKind === 'metal-blade';
      audio.duckMusicAmbient(metalOnMetal ? 0.32 : 0.18, metalOnMetal ? 0.72 : 0.4);
      audio.play(
        combatContactSfx('deflect', hit.weaponKind),
        metalOnMetal ? 1.35 : 1,
        chainPitch,
      );
      hitStopSeconds = Math.max(hitStopSeconds, hit.attackerIsBoss ? 0.11 : 0.075);
      slowMotionUntil = engineElapsedSeconds + 0.22;
      shakeMagnitude = Math.max(shakeMagnitude, 0.05 + resolution.chain * 0.012);
      cameraPush = Math.min(1, 0.55 + resolution.chain * 0.12);
      deflectFlashAt = engineElapsedSeconds;
      hero.playDeflect(resolution.chain);
      lastCombatEvent =
        resolution.chain > 1
          ? `Deflected ${sourceName} x${resolution.chain}!`
          : `Deflected ${sourceName}!`;
      notifyStateChange();
      return resolution;
    }
    if (resolution.kind === 'dodged') {
      lastCombatEvent = `Dodged ${sourceName}`;
      return resolution;
    }
    if (resolution.kind === 'blocked') {
      // Enemy blade on guard = short clank; claws/club/root/spirit
      // on guard = dull thud. Chip damage + posture either way.
      audio.play(combatContactSfx('block', hit.weaponKind));
      lastPostureDamageAt = engineElapsedSeconds;
      shakeMagnitude = Math.max(shakeMagnitude, 0.045);
      const chip = Math.max(1, resolution.heroDamage - derived.defense * 0.2);
      heroHealth -= chip;
      heroKnockbackX += knockbackX * resolution.knockbackScale;
      heroKnockbackZ += knockbackZ * resolution.knockbackScale;
      lastCombatEvent = `Blocked ${sourceName} (chip ${Math.round(chip)})`;
      if (resolution.guardBroken) {
        audio.play('posture-break');
        hero.playStagger();
        lastCombatEvent = 'Posture broken — staggered!';
      }
      if (heroHealth <= 0) killHero();
      notifyStateChange();
      return resolution;
    }
    // Plain hit or perilous guard break.
    if (resolution.kind === 'perilous-guard-break') {
      if (hit.weaponKind === 'metal-blade') {
        audio.play(combatContactSfx('block', hit.weaponKind), 1.15);
      }
      audio.play('posture-break');
      hero.playStagger();
      hero.playKnockdown();
      lastCombatEvent = `${sourceName} — perilous! Dodge it, don't block!`;
    } else {
      // An enemy blade that lands cuts flesh (tear); bites/clubs/
      // roots/spirit land as the dull hero-hurt thump via juice.
      if (hit.weaponKind === 'metal-blade') {
        audio.play(combatContactSfx(amount >= 26 ? 'flesh-heavy' : 'flesh-light'), 0.85);
      }
      hero.playHit(amount >= 26);
    }
    const reduced = Math.max(1, resolution.heroDamage - derived.defense * 0.35);
    heroHealth -= reduced;
    heroKnockbackX += knockbackX * resolution.knockbackScale;
    heroKnockbackZ += knockbackZ * resolution.knockbackScale;
    heroInvulnerableUntil = engineElapsedSeconds + 0.45;
    if (resolution.kind === 'hit') {
      lastCombatEvent = `${sourceName} hits for ${Math.round(reduced)}`;
    }
    if (heroHealth <= 0) killHero();
    notifyStateChange();
    return resolution;
  }

  function killHero(): void {
    heroHealth = 0;
    heroDead = true;
    hero.cancelCharge();
    hero.playDeath();
    defense.blocking = false;
    hero.setBlocking(false);
    lastCombatEvent = 'You died. Press R to rise again.';
  }

  function currentMoveVector(): { worldX: number; worldZ: number; magnitude: number } {
    const keyboardX =
      (pressedKeys.has('d') || pressedKeys.has('arrowright') ? 1 : 0) -
      (pressedKeys.has('a') || pressedKeys.has('arrowleft') ? 1 : 0);
    const keyboardZ =
      (pressedKeys.has('s') || pressedKeys.has('arrowdown') ? 1 : 0) -
      (pressedKeys.has('w') || pressedKeys.has('arrowup') ? 1 : 0);
    const inputX = keyboardX !== 0 ? keyboardX : touchMove.screenX;
    const inputZ = keyboardZ !== 0 ? keyboardZ : touchMove.screenY;
    const magnitude = Math.min(1, Math.hypot(inputX, inputZ));
    // Same isometric transform as animate movement.
    return { worldX: inputX + inputZ, worldZ: inputZ - inputX, magnitude };
  }

  // Dodge step: direction from movement input (or facing), i-frames,
  // stamina cost, afterimage ghosts.
  function dodge(): boolean {
    if (heroDead || finisherCinematic || dialogueNpcId || paused) return false;
    if (engineElapsedSeconds < dodgeEndsAt) return false;
    if (stamina < DEFENSE.dodgeStaminaCost) return false;
    if (!hero.playDodge()) return false;
    stamina -= DEFENSE.dodgeStaminaCost;
    lastStaminaUseAt = engineElapsedSeconds;
    const move = currentMoveVector();
    if (move.magnitude > 0.15) {
      dodgeDirectionX = move.worldX / move.magnitude;
      dodgeDirectionZ = move.worldZ / move.magnitude;
      hero.group.rotation.y = Math.atan2(dodgeDirectionX, dodgeDirectionZ);
    } else {
      dodgeDirectionX = Math.sin(hero.group.rotation.y);
      dodgeDirectionZ = Math.cos(hero.group.rotation.y);
    }
    dodgeEndsAt = engineElapsedSeconds + DEFENSE.dodgeDurationSeconds;
    defense.dodgeIFramesUntil = engineElapsedSeconds + DEFENSE.dodgeIFrameSeconds;
    audio.play('dodge-whoosh');
    notifyStateChange();
    return true;
  }

  function setBlocking(held: boolean): void {
    if (heroDead || paused) held = false;
    if (held && !defense.blocking) {
      // Press time is the deflect read: tap just before impact.
      defense.blockPressedAt = engineElapsedSeconds;
      hero.cancelCharge();
      chargeFraction = 0;
    }
    if (!held) defense.blockPressedAt = null;
    defense.blocking = held;
    hero.setBlocking(held);
    notifyStateChange();
  }

  const combat: CombatSystem = createCombatSystem(scene, {
    damageHero,
    onEnemyKilled: (agent, definition) => {
      if (agent.isBoss || !definition) {
        return; // boss rewards flow through defeatBoss
      }
      const experience = Math.round(definition.experience * (agent.isElite ? 3 : 1));
      gainXp(experience);
      if (agent.isElite || Math.random() < 0.35) {
        collectDrop(
          rollLoot(agent.isElite ? 'elite' : 'trash', definition.level),
          agent.name,
        );
      }
      lastCombatEvent = `${agent.name} slain (+${experience} XP)`;
      notifyStateChange();
    },
    onBossDefeated: (bossId) => {
      audio.setMusicMode('exploration');
      defeatBoss(bossId);
      lastCombatEvent = `${bossById(bossId).name} defeated!`;
      notifyStateChange();
    },
    onBossIntro: (bossId) => {
      audio.play('boss-roar');
      audio.setMusicMode('boss');
      const card = bossIntroCard(bossById(bossId));
      bossIntroCardData = { name: card.name, rankTitle: card.rankTitle, title: card.title };
      bossIntroUntil = engineElapsedSeconds + 2.4;
      lastCombatEvent = `${card.name} — ${card.rankTitle}`;
      notifyStateChange();
    },
    onFinisherReady: (bossId) => {
      const finisher = finisherForBoss(bossId);
      lastCombatEvent = finisher
        ? `${bossById(bossId).name} kneels — TAP ATTACK: ${finisher.name}!`
        : 'Finish him!';
      notifyStateChange();
    },
    onJuice: applyJuice,
  });

  function heroCombatState(): { x: number; z: number; facingRadians: number; alive: boolean } {
    return {
      x: hero.group.position.x,
      z: hero.group.position.z,
      facingRadians: hero.group.rotation.y,
      alive: !heroDead,
    };
  }

  function spawnArenaPack(packId: string): void {
    if (introCinematic?.active) introCinematic.skip();
    activeEvent = null;
    const pack = ARENA_PACKS[packId] ?? ARENA_PACKS.mixed;
    combat.spawnPack(pack, hero.group.position.x, hero.group.position.z - 7, {
      eliteCount: packId === 'mixed' ? 1 : 0,
    });
    lastCombatEvent = 'Enemies approach!';
    notifyStateChange();
  }

  function spawnBossArena(bossId: string): void {
    if (introCinematic?.active) introCinematic.skip();
    if (currentAct?.id !== 'act1-forest') setAct('act1-forest');
    combat.clear();
    spawnedPackIds.clear();
    activeEvent = null;
    const arena = act1World?.bossArenas.find((entry) => entry.bossId === bossId);
    if (arena) {
      hero.group.position.set(arena.triggerX, 0, arena.triggerZ);
      currentZoneId = arena.zoneId;
    }
    hero.group.rotation.y = Math.PI;
    const buffs =
      bossId === 'elderroot'
        ? lieutenantBuffsRemaining('elderroot', routeProgress.defeatedBossIds)
        : [];
    combat.spawnBoss(bossId, arena?.spawnX ?? KIBA_SPAWN.x, arena?.spawnZ ?? KIBA_SPAWN.z, buffs);
    spawnedBossIds.add(bossId);
    if (bossId === 'kiba-alpha') kibaSpawned = true;
    notifyStateChange();
  }

  function triggerBoss(bossId: string, spawnX: number, spawnZ: number): void {
    if (spawnedBossIds.has(bossId) || routeProgress.defeatedBossIds.includes(bossId)) return;
    spawnedBossIds.add(bossId);
    if (bossId === 'kiba-alpha') kibaSpawned = true;
    const buffs =
      bossId === 'elderroot'
        ? lieutenantBuffsRemaining('elderroot', routeProgress.defeatedBossIds)
        : [];
    combat.spawnBoss(bossId, spawnX, spawnZ, buffs);
    lastCombatEvent = bossById(bossId).name;
    notifyStateChange();
  }

  function usePotion(): boolean {
    if (potions <= 0 || heroDead) {
      return false;
    }
    const derived = getDerivedStats();
    if (heroHealth >= derived.maxHealth) {
      return false;
    }
    potions -= 1;
    hero.playPotion();
    audio.play('potion');
    heroHealth = Math.min(derived.maxHealth, heroHealth + derived.maxHealth * 0.45);
    lastCombatEvent = 'Potion used';
    notifyStateChange();
    return true;
  }

  function respawn(): void {
    heroDead = false;
    heroHealth = getDerivedStats().maxHealth;
    // Rise at the arena gate mid-boss-fight, else back in the village.
    // Reset any live boss so re-entering its arena re-triggers it.
    const liveBoss = combat.getBossAgent();
    if (liveBoss && liveBoss.state !== 'dead') {
      spawnedBossIds.delete(liveBoss.definitionId);
      if (liveBoss.definitionId === 'kiba-alpha') kibaSpawned = false;
      combat.clear();
      spawnedPackIds.clear();
    }
    const respawnZone = [...discoveredWaypointZoneIds].pop() ?? 'emberfall-village';
    const respawnLayout = act1World?.zoneById.get(respawnZone as ZoneId);
    const respawnPoint = respawnLayout ? respawnLayout.spawn : SLICE_SPAWN;
    hero.group.position.set(respawnPoint.x, 0, respawnPoint.z);
    hero.group.rotation.y = Math.PI;
    heroInvulnerableUntil = engineElapsedSeconds + 1.5;
    hero.revive();
    defense.heroPosture = 0;
    defense.heroStaggeredUntil = 0;
    stamina = DEFENSE.staminaMax;
    comboSequence = '';
    lastCombatEvent = 'You rise again.';
    notifyStateChange();
  }

  // Boss finisher cinematic: slow-mo + camera push (animate loop),
  // hero finisher pose, boss dies at the strike beat.
  function startFinisherCinematic(): boolean {
    const boss = combat.getFinisherReadyBoss();
    if (!boss || finisherCinematic) {
      return false;
    }
    const finisher = finisherForBoss(boss.definitionId);
    if (!finisher) {
      return false;
    }
    // Step in beside the kneeling boss, facing it.
    const angle = Math.atan2(hero.group.position.x - boss.x, hero.group.position.z - boss.z);
    hero.group.position.set(
      boss.x + Math.sin(angle) * (boss.radiusMeters + 0.9),
      0,
      boss.z + Math.cos(angle) * (boss.radiusMeters + 0.9),
    );
    hero.group.rotation.y = Math.atan2(boss.x - hero.group.position.x, boss.z - hero.group.position.z);
    hero.playFinisher(finisher.animStyle, finisher.durationSeconds);
    audio.play('finisher-sting');
    finisherCinematic = {
      bossId: boss.definitionId,
      elapsedSeconds: 0,
      durationSeconds: finisher.durationSeconds,
      struck: false,
    };
    lastCombatEvent = finisher.name;
    notifyStateChange();
    return true;
  }

  // Quick execution on a staggered / low-HP enemy.
  function tryExecute(): boolean {
    const target = combat.getExecutable(heroCombatState());
    if (!target || hero.isBusy()) {
      return false;
    }
    const execution = executionForEnemy(target.definitionId);
    const angle = Math.atan2(hero.group.position.x - target.x, hero.group.position.z - target.z);
    hero.group.position.set(
      target.x + Math.sin(angle) * (target.radiusMeters + 0.7),
      0,
      target.z + Math.cos(angle) * (target.radiusMeters + 0.7),
    );
    hero.group.rotation.y = Math.atan2(target.x - hero.group.position.x, target.z - hero.group.position.z);
    hero.playFinisher(execution.animStyle, EXECUTION_RULES.durationSeconds);
    audio.play('execution');
    heroInvulnerableUntil = engineElapsedSeconds + execution.invulnerabilitySeconds;
    const definition = combat.executeAgent(target.agentId);
    if (definition) {
      const bonusExperience = Math.round(
        definition.experience * execution.bonusExperienceMultiplier,
      );
      gainXp(bonusExperience);
      if (Math.random() < execution.bonusLootChance) {
        collectDrop(rollLoot('elite', definition.level), `${execution.name} loot`);
      }
      lastCombatEvent = `${execution.name}! (+${bonusExperience} XP)`;
    }
    hitStopSeconds = Math.max(hitStopSeconds, 0.08);
    shakeMagnitude = Math.max(shakeMagnitude, 0.14);
    notifyStateChange();
    return true;
  }

  function getDerivedStats(): DerivedStats {
    const totals = gearTotalsFromItems([...equippedRolledItems.values()]);
    // Base (non-rolled) gear counts too, for slots without a rolled item.
    equippedBaseItems.forEach((baseItem, slot) => {
      if (equippedRolledItems.has(slot)) {
        return;
      }
      if (slot === 'rightHand') {
        totals.weaponDamage += baseItem.stats.damage ?? 0;
      }
      totals.defense += baseItem.stats.defense ?? 0;
      totals.blockChance += baseItem.stats.blockChance ?? 0;
    });
    return deriveStats(progression, totals);
  }

  function getStateSnapshot(): EngineStateSnapshot {
    return {
      level: progression.level,
      experience: progression.experience,
      experienceToNextLevel: xpToNextLevel(progression.level),
      unspentPoints: progression.unspentPoints,
      allocated: { ...progression.allocated },
      gold,
      potions,
      inventoryCount: inventory.length,
      inventory: [...inventory],
      equippedRolledItems: Object.fromEntries(equippedRolledItems),
      equippedBaseItemIds: Object.fromEntries(
        [...equippedBaseItems.entries()].map(([slot, item]) => [slot, item.id]),
      ),
      actId: currentAct?.id ?? 'act1-forest',
      zoneId: currentZoneId,
      derivedStats: getDerivedStats(),
      defeatedBossIds: [...routeProgress.defeatedBossIds],
      lastDropSummary,
      heroHealthPercent,
      activeEvent: activeEvent
        ? {
            variantId: activeEvent.id,
            title: activeEvent.title,
            dialogue: activeEvent.dialogue,
            choices: availableChoices(activeEvent, consequenceState).map((choice) => ({
              id: choice.id,
              label: choice.label,
              description: choice.description,
            })),
          }
        : null,
      lastEventOutcome,
      reputation: { ...consequenceState.reputation },
      allies: [...consequenceState.allies],
      unlockedSecretBossIds: [...consequenceState.unlockedSecretBossIds],
      heroHealth: Math.ceil(heroHealth),
      heroMaxHealth: getDerivedStats().maxHealth,
      heroDead,
      chargeFraction,
      staminaFraction: stamina / DEFENSE.staminaMax,
      postureFraction: defense.heroPosture / DEFENSE.heroPostureMax,
      blocking: defense.blocking,
      deflectFlashAt,
      deflectChain: defense.deflectChain,
      comboSequence,
      comboMoveName,
      skillCooldowns: {
        whirlwind: skillCooldownRemaining('whirlwind'),
        'dash-strike': skillCooldownRemaining('dash-strike'),
        'ember-slam': skillCooldownRemaining('ember-slam'),
      },
      boss: bossSnapshot(),
      bossIntro:
        bossIntroCardData && engineElapsedSeconds < bossIntroUntil ? bossIntroCardData : null,
      executable: executableSnapshot(),
      lastCombatEvent,
      audioMuted: audio.getSettings().muted,
      sliceStage: currentSliceStage(),
      zoneName: (() => { try { return zoneById(currentZoneId as ZoneId).name; } catch { return currentZoneId; } })(),
      objective: currentObjective(),
      interactNpcName: dialogueNpcId
        ? null
        : (nearestSliceNpc()?.name ?? null),
      intro: introCinematic?.active
        ? {
            sceneIndex: introCinematic.sceneIndex,
            fadeOpacity: introCinematic.fadeOpacity,
            titleOpacity: introCinematic.titleOpacity,
          }
        : null,
      dialogue: dialogueSnapshot(),
    };
  }

  function dialogueSnapshot(): EngineStateSnapshot['dialogue'] {
    if (!dialogueNpcId) {
      return null;
    }
    const placement = act1World?.npcs.find((npc) => npc.npcId === dialogueNpcId);
    const definition = npcDefinition(dialogueNpcId) ?? {
      name: placement?.name ?? dialogueNpcId,
      role: placement?.kind ?? '',
    };
    if (!placement) {
      return null;
    }
    const alreadyTalked = talkedNpcIds.has(dialogueNpcId);
    const actions: Array<{ id: string; label: string }> = [];
    if (placement.kind === 'vendor') {
      const potionPrice = priceFor(consequenceState, 'merchants', 25);
      actions.push({
        id: 'buy-potion',
        label: `${COPY.buyPotionLabel} — ${potionPrice} ${COPY.goldLabel}`,
      });
      const helmetStock = VENDOR_STOCK.find((stock) => stock.npcId === 'merchant-toma')?.stock.find(
        (entry) => entry.itemId === 'helmet-cap',
      );
      if (helmetStock) {
        const helmetPrice = priceFor(consequenceState, 'merchants', helmetStock.priceGold);
        actions.push({
          id: 'buy-helmet',
          label: `${COPY.buyItemLabel} ${itemById('helmet-cap')?.name ?? 'helmet-cap'} — ${helmetPrice} ${COPY.goldLabel}`,
        });
      }
    }
    if (placement.kind === 'quest' && !consequenceState.questStates['blacksmiths-apprentice']) {
      actions.push({ id: 'accept-quest', label: COPY.acceptQuestLabel });
    }
    if (placement.kind === 'elder') {
      actions.push({ id: 'heal', label: COPY.healLabel });
    }
    actions.push({ id: 'close', label: COPY.closeLabel });
    return {
      npcId: placement.npcId,
      npcName: definition.name,
      npcRole: definition.role,
      lines: alreadyTalked && placement.linesAfter.length > 0 ? placement.linesAfter : placement.lines,
      actions,
    };
  }

  function interactPuzzleOrWaypoint(): boolean {
    if (!act1World) return false;
    const hx = hero.group.position.x;
    const hz = hero.group.position.z;
    for (const prop of act1World.puzzleProps) {
      if (Math.hypot(prop.x - hx, prop.z - hz) > 3) continue;
      if (prop.kind === 'bell') {
        prop.ring?.();
        audio.play('ui-click');
        if (prop.orderIndex === bellOrderProgress) {
          bellOrderProgress += 1;
          lastCombatEvent = `Bell ${prop.sizeLabel ?? ''} rings true (${bellOrderProgress}/3)`;
          if (bellOrderProgress >= 3) {
            solvedPuzzleBossIds.add('bell-warden');
            lastCombatEvent = 'The shrine floor rises — the Bell Warden wakes!';
            const arena = act1World.bossArenas.find((a) => a.bossId === 'bell-warden');
            if (arena) triggerBoss('bell-warden', arena.spawnX, arena.spawnZ);
          }
        } else {
          bellOrderProgress = 0;
          lastCombatEvent = 'Wrong order — wisps stir. Small, large, medium.';
          combat.spawnAmbush('lantern-wisp', 2, hx, hz);
        }
        notifyStateChange();
        return true;
      }
      if (prop.kind === 'lantern') {
        prop.setLit?.(true);
        litLanternUntil.set(prop.id, engineElapsedSeconds + 20);
        audio.play('ui-click');
        const litCount = [...litLanternUntil.values()].filter((until) => until > engineElapsedSeconds).length;
        lastCombatEvent = `Lantern lit (${litCount}/4) — hurry!`;
        if (litCount >= 4) {
          solvedPuzzleBossIds.add('white-stag-revenant');
          lastCombatEvent = 'Moonlight pools — the White Stag Revenant appears!';
          const arena = act1World.bossArenas.find((a) => a.bossId === 'white-stag-revenant');
          if (arena) triggerBoss('white-stag-revenant', arena.spawnX, arena.spawnZ);
        }
        notifyStateChange();
        return true;
      }
    }
    for (const waypoint of act1World.waypoints) {
      if (Math.hypot(waypoint.x - hx, waypoint.z - hz) > 3) continue;
      discoveredWaypointZoneIds.add(waypoint.zoneId);
      // Travel: village <-> farthest discovered waypoint.
      const targetZoneId =
        waypoint.zoneId === 'emberfall-village'
          ? ([...discoveredWaypointZoneIds].filter((id) => id !== 'emberfall-village').pop() ?? 'emberfall-village')
          : 'emberfall-village';
      const target = act1World.waypoints.find((w) => w.zoneId === targetZoneId);
      if (target && target.zoneId !== waypoint.zoneId) {
        hero.group.position.set(target.x + 1.5, 0, target.z);
        currentZoneId = target.zoneId;
        combat.despawnFar(hero.group.position.x, hero.group.position.z, 40);
        spawnedPackIds.clear();
        lastCombatEvent = `Waypoint: ${zoneById(target.zoneId).name}`;
      } else {
        lastCombatEvent = 'Waypoint discovered. Find another to travel.';
      }
      audio.play('quest-complete');
      notifyStateChange();
      return true;
    }
    return false;
  }

  function interact(): boolean {
    audio.unlock();
    if (dialogueNpcId) {
      closeDialogue();
      return true;
    }
    // Secret puzzles + waypoints share the interact button.
    if (act1World && interactPuzzleOrWaypoint()) return true;
    const placement = nearestSliceNpc();
    if (!placement) {
      return false;
    }
    dialogueNpcId = placement.npcId;
    hero.playInteract();
    audio.play('ui-click');
    // Face the NPC.
    hero.group.rotation.y = Math.atan2(
      placement.x - hero.group.position.x,
      placement.z - hero.group.position.z,
    );
    notifyStateChange();
    return true;
  }

  function closeDialogue(): void {
    if (dialogueNpcId) {
      talkedNpcIds.add(dialogueNpcId);
    }
    dialogueNpcId = null;
    notifyStateChange();
  }

  function resolveDialogueAction(actionId: string): void {
    audio.unlock();
    if (actionId === 'close' || !dialogueNpcId) {
      closeDialogue();
      return;
    }
    if (actionId === 'buy-potion') {
      const potionPrice = priceFor(consequenceState, 'merchants', 25);
      if (gold < potionPrice) {
        lastCombatEvent = COPY.notEnoughGoldLabel;
      } else {
        gold -= potionPrice;
        potions += 1;
        audio.play('loot-common');
        lastCombatEvent = COPY.boughtPotionLabel;
      }
    } else if (actionId === 'buy-helmet') {
      const helmetStock = VENDOR_STOCK.find((stock) => stock.npcId === 'merchant-toma')?.stock.find(
        (entry) => entry.itemId === 'helmet-cap',
      );
      const helmetPrice = helmetStock
        ? priceFor(consequenceState, 'merchants', helmetStock.priceGold)
        : Number.POSITIVE_INFINITY;
      if (gold < helmetPrice) {
        lastCombatEvent = COPY.notEnoughGoldLabel;
      } else if (itemById('helmet-cap')) {
        const helmet = rolledFromBaseItem(itemById('helmet-cap') as ItemDefinition);
        inventory.push(helmet);
        equipRolledItem(helmet.uid);
        gold -= helmetPrice;
        audio.play('loot-magic');
        lastCombatEvent = `${COPY.equippedLabel}: ${itemById('helmet-cap')?.name ?? ''}`;
      }
    } else if (actionId === 'accept-quest') {
      const wasNew = !consequenceState.questStates['blacksmiths-apprentice'];
      advanceQuest(consequenceState.questStates, 'blacksmiths-apprentice');
      if (wasNew) {
        potions += 1; // Genji presses a potion into Renjiro's hand.
        audio.play('quest-complete');
        lastCombatEvent = COPY.questAcceptedLabel;
      }
      talkedNpcIds.add(dialogueNpcId);
    } else if (actionId === 'heal') {
      heroHealth = getDerivedStats().maxHealth;
      audio.play('potion');
      lastCombatEvent = COPY.healedLabel;
      talkedNpcIds.add(dialogueNpcId);
    }
    notifyStateChange();
  }

  function startSliceAt(stage: 'village' | 'bridge' | 'kiba'): void {
    if (stage === 'bridge') startAtZone('village-outskirts');
    else if (stage === 'kiba') spawnBossArena('kiba-alpha');
    else startAtZone('emberfall-village');
  }

  function startAtZone(zoneId: string): void {
    setAct('act1-forest');
    const zone = act1World?.zoneById.get(zoneId as ZoneId);
    if (zone) {
      hero.group.position.set(zone.spawn.x, 0, zone.spawn.z);
      hero.group.rotation.y = Math.PI;
      currentZoneId = zone.id;
      visitedZoneIds.add(zone.id);
      lastCombatEvent = zone.name;
    }
    notifyStateChange();
  }

  function triggerKibaFight(): void {
    const arena = act1World?.bossArenas.find((a) => a.bossId === 'kiba-alpha');
    triggerBoss('kiba-alpha', arena?.spawnX ?? KIBA_SPAWN.x, arena?.spawnZ ?? KIBA_SPAWN.z);
  }

  function bossSnapshot(): EngineStateSnapshot['boss'] {
    const boss = combat.getBossAgent();
    if (!boss || boss.state === 'dead') {
      return null;
    }
    const definition = bossById(boss.definitionId);
    const finisher = finisherForBoss(boss.definitionId);
    return {
      bossId: boss.definitionId,
      name: definition.name,
      rankTitle: definition.rankInfo.rankTitle,
      title: definition.title,
      healthFraction: healthFraction(boss),
      poiseFraction: poiseFraction(boss),
      phase: boss.phase,
      finisherReady: combat.getFinisherReadyBoss()?.agentId === boss.agentId,
      finisherName: finisher?.name ?? null,
    };
  }

  function executableSnapshot(): EngineStateSnapshot['executable'] {
    const target = combat.getExecutable(heroCombatState());
    if (!target) {
      return null;
    }
    return {
      enemyName: target.name,
      executionName: executionForEnemy(target.definitionId).name,
    };
  }

  function notifyStateChange(): void {
    callbacks.onStateChange?.(getStateSnapshot());
  }

  function collectDrop(drop: LootDrop, sourceLabel: string): void {
    gold += drop.gold;
    potions += drop.potions;
    inventory.push(...drop.items);
    const itemNames = drop.items.map((item) => item.name).join(', ');
    const bestRarity = drop.items.some((item) => item.rarity === 'legendary')
      ? 'loot-legendary'
      : drop.items.some((item) => item.rarity === 'rare')
        ? 'loot-rare'
        : drop.items.some((item) => item.rarity === 'magic')
          ? 'loot-magic'
          : drop.items.length > 0
            ? 'loot-common'
            : null;
    if (bestRarity) {
      audio.play(bestRarity);
    }
    lastDropSummary =
      `${sourceLabel}: +${drop.gold} gold` +
      (drop.potions > 0 ? `, +${drop.potions} potion` : '') +
      (itemNames ? ` — ${itemNames}` : '');
    notifyStateChange();
  }

  // --- Destructibles + drop markers ---
  interface ActiveDestructible {
    prop: DestructibleProp;
    brokenAtSeconds: number | null;
  }
  let activeDestructibles: ActiveDestructible[] = [];
  interface DropMarker {
    mesh: THREE.Mesh;
    spawnedAtSeconds: number;
  }
  const dropMarkers: DropMarker[] = [];

  function spawnDestructibles(actId: ActId): void {
    activeDestructibles = [];
    if (actId === 'act1-forest' && act1World) {
      // World builder already placed props in zone groups; just register.
      act1World.destructibles.forEach((placement) => {
        activeDestructibles.push({ prop: placement.prop, brokenAtSeconds: null });
      });
      act1World.puzzleProps.forEach((placement) => {
        if (placement.prop) {
          activeDestructibles.push({ prop: placement.prop, brokenAtSeconds: null });
        }
      });
      return;
    }
    const placements: Array<[DestructibleKind, number, number]> = [
      ['pot', -2.4, 1.6],
      ['barrel', 2.6, 2],
      ['crate', 3.2, -2.2],
    ];
    placements.forEach(([kind, positionX, positionZ]) => {
      const prop = createDestructible(kind);
      prop.group.position.set(positionX, 0, positionZ);
      prop.group.rotation.y = positionX * 1.7 + positionZ;
      worldGroup.add(prop.group);
      activeDestructibles.push({ prop, brokenAtSeconds: null });
    });
  }

  function spawnDropMarker(position: THREE.Vector3, colorHex: number): void {
    const marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14),
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 1.8,
        flatShading: true,
      }),
    );
    marker.position.set(position.x, 0.55, position.z);
    scene.add(marker);
    dropMarkers.push({ mesh: marker, spawnedAtSeconds: engineElapsedSeconds });
  }

  // Attacks/skills smash destructibles in radius in front of the hero.
  function damageDestructibles(radiusMeters: number, damage: number): void {
    const heroPosition = hero.group.position;
    const facing = new THREE.Vector3(
      Math.sin(hero.group.rotation.y),
      0,
      Math.cos(hero.group.rotation.y),
    );
    activeDestructibles.forEach((active) => {
      if (active.prop.broken) {
        return;
      }
      const propPosition = active.prop.group.position;
      const offset = new THREE.Vector3(
        propPosition.x - heroPosition.x,
        0,
        propPosition.z - heroPosition.z,
      );
      const distance = offset.length();
      if (distance > radiusMeters + active.prop.radiusMeters) {
        return;
      }
      if (distance > 0.4 && offset.normalize().dot(facing) < -0.25) {
        return; // behind the hero: not hit
      }
      active.prop.health -= damage;
      if (active.prop.health <= 0 && active.prop.breakProp()) {
        active.brokenAtSeconds = engineElapsedSeconds;
        audio.play(
          active.prop.kind === 'pot' || active.prop.kind === 'shrine-lantern'
            ? 'break-pot'
            : 'break-wood',
        );
        if (act1World?.puzzleProps.some((prop) => prop.prop === active.prop)) {
          brokenBarrelCount += 1;
          lastCombatEvent = `Web-sealed barrel smashed (${brokenBarrelCount}/3)`;
          if (brokenBarrelCount >= 3 && !solvedPuzzleBossIds.has('widow-of-the-cellar')) {
            solvedPuzzleBossIds.add('widow-of-the-cellar');
            lastCombatEvent = 'Something huge unfolds in the dark — the Widow wakes!';
            const arena = act1World.bossArenas.find((a) => a.bossId === 'widow-of-the-cellar');
            if (arena) triggerBoss('widow-of-the-cellar', arena.spawnX, arena.spawnZ);
          }
        }
        const drop = rollLoot('destructible', progression.level);
        collectDrop(drop, `Smashed ${active.prop.kind}`);
        spawnDropMarker(
          propPosition,
          drop.items.some((item) => item.rarity === 'rare' || item.rarity === 'legendary')
            ? 0xe07f2e
            : drop.potions > 0
              ? 0xb03a4a
              : 0xd9a441,
        );
      }
    });
  }

  let currentAct: ActSceneConfig | null = null;

  function setAct(actId: ActId): void {
    if (introCinematic?.active) introCinematic.skip();
    const actScene = ACT_SCENES[actId];
    currentAct = actScene;
    scene.fog = new THREE.Fog(actScene.fogColor, actScene.fogNear, actScene.fogFar);
    scene.background = new THREE.Color(actScene.fogColor);
    (ground.material as THREE.MeshStandardMaterial).color.setHex(actScene.groundColor);
    hemisphereLight.color.setHex(actScene.hemisphereSkyColor);
    hemisphereLight.groundColor.setHex(actScene.hemisphereGroundColor);
    hemisphereLight.intensity = actScene.hemisphereIntensity;
    moonlight.color.setHex(actScene.moonlightColor);
    moonlight.intensity = actScene.moonlightIntensity;
    worldGroup.clear();
    combat.clear();
    finisherCinematic = null;
    dialogueNpcId = null;
    if (actId === 'act1-forest') {
      // Full Act 1: one connected world, 10 route zones + 3 secrets.
      // Packs/bosses stream in by distance; gates open per defeated
      // gate boss (route progress persists across re-entry/saves).
      act1World = buildAct1World(worldGroup);
      sliceHandles = null;
      atmosphere?.dispose();
      atmosphere = createAtmosphere({
        bounds: act1World.bounds,
        lightAnchors: act1World.lightAnchors,
        shaftAreas: act1World.shaftAreas,
      });
      worldGroup.add(atmosphere.group);
      spawnedPackIds.clear();
      spawnedBossIds.clear();
      visitedZoneIds.clear();
      kibaSpawned = false;
      hero.group.position.set(act1World.spawn.x, 0, act1World.spawn.z);
      hero.group.rotation.y = Math.PI;
      heroDead = false;
      heroHealth = getDerivedStats().maxHealth;
      spawnDestructibles(actId);
      currentZoneId = 'emberfall-village';
      visitedZoneIds.add(currentZoneId);
      lastAmbientZoneId = 'emberfall-village';
      audio.setAmbientZone('emberfall-village');
      audio.setMusicMode('town');
      lastCombatEvent = null;
    } else {
      sliceHandles = null;
      act1World = null;
      atmosphere?.dispose();
      atmosphere = null;
      actScene.buildProps(worldGroup);
      spawnDestructibles(actId);
      combat.spawnPack(
        [
          { enemyId: 'drowned-farmer', count: 3 },
          { enemyId: 'hooded-bandit', count: 2 },
        ],
        0,
        -7.5,
      );
      currentZoneId = 'act2-crypt';
      lastAmbientZoneId = 'act2-crypt';
      audio.setAmbientZone('act2-crypt');
      audio.setMusicMode('exploration');
      rollRandomEvent();
    }
    zoneCounter += 1;
    lastSliceStage = currentSliceStage();
    notifyStateChange();
  }

  function equipItem(itemId: string): boolean {
    const item = itemById(itemId);
    if (!item) {
      return false;
    }
    const model = createEquipmentModel(item.modelKey);
    if (!model) {
      return false;
    }
    hero.equip(item.slot, model);
    const previousRolled = equippedRolledItems.get(item.slot);
    if (previousRolled && !inventory.some((bagItem) => bagItem.uid === previousRolled.uid)) {
      inventory.push(previousRolled);
    }
    equippedBaseItems.set(item.slot, item);
    equippedRolledItems.delete(item.slot);
    notifyStateChange();
    return true;
  }

  function unequipSlot(slot: EquipmentSlot): void {
    const rolled = equippedRolledItems.get(slot);
    const base = equippedBaseItems.get(slot);
    if (rolled && !inventory.some((bagItem) => bagItem.uid === rolled.uid)) {
      inventory.push(rolled);
    } else if (!rolled && base) {
      inventory.push(rolledFromBaseItem(base));
    }
    hero.equip(slot, null);
    equippedRolledItems.delete(slot);
    equippedBaseItems.delete(slot);
    notifyStateChange();
  }

  let nextBagUid = 1;
  function rolledFromBaseItem(base: ItemDefinition): RolledItem {
    return {
      uid: `bag-${base.id}-${nextBagUid++}`,
      baseItemId: base.id,
      name: base.name,
      rarity: 'common',
      itemLevel: 1,
      slot: base.slot,
      modelKey: base.modelKey,
      damage: base.stats.damage ?? 0,
      defense: base.stats.defense ?? 0,
      blockChance: base.stats.blockChance ?? 0,
      affixes: [],
    };
  }

  function equipRolledItem(itemUid: string): boolean {
    const rolledItem = inventory.find((item) => item.uid === itemUid);
    if (!rolledItem) {
      return false;
    }
    const model = createEquipmentModel(rolledItem.modelKey);
    if (!model) {
      return false;
    }
    const previousRolled = equippedRolledItems.get(rolledItem.slot);
    const previousBase = equippedBaseItems.get(rolledItem.slot);
    const bagIndex = inventory.findIndex((bagItem) => bagItem.uid === itemUid);
    if (bagIndex >= 0) inventory.splice(bagIndex, 1);
    if (previousRolled && previousRolled.uid !== itemUid) inventory.push(previousRolled);
    else if (!previousRolled && previousBase) inventory.push(rolledFromBaseItem(previousBase));
    hero.equip(rolledItem.slot, model);
    equippedRolledItems.set(rolledItem.slot, rolledItem);
    equippedBaseItems.delete(rolledItem.slot);
    notifyStateChange();
    return true;
  }

  function gainXp(experienceAmount: number): GainXpResult {
    const result = gainExperience(progression, experienceAmount);
    if (result.levelsGained > 0) {
      audio.play('level-up');
      lastCombatEvent = `Level ${progression.level}! +${result.pointsGranted} attribute points`;
    }
    notifyStateChange();
    return result;
  }

  function allocateAttribute(attributeId: AttributeId): boolean {
    const allocated = allocateAttributePoint(progression, attributeId);
    if (allocated) {
      notifyStateChange();
    }
    return allocated;
  }

  function rollBossLoot(bossId: string): LootDrop {
    const boss = bossById(bossId);
    const drop = rollLoot(
      boss.kind === 'final' ? 'finalBoss' : boss.kind === 'secret' ? 'secretBoss' : 'miniBoss',
      boss.level,
      Math.random,
      boss.lootTable,
    );
    collectDrop(drop, boss.name);
    spawnDropMarker(hero.group.position, 0xe07f2e);
    return drop;
  }

  function defeatBoss(bossId: string): LootDrop {
    hero.playVictory();
    const boss = bossById(bossId);
    if (!routeProgress.defeatedBossIds.includes(bossId)) {
      routeProgress.defeatedBossIds.push(bossId);
    }
    gainXp(boss.experience);
    if (bossId === 'elderroot') {
      lastCombatEvent = 'Elderroot falls. "He takes her below, where the dead samurai keep the Gate." Act 1 complete!';
      audio.play('quest-complete');
    } else if (boss.kind === 'mini') {
      lastCombatEvent = `${boss.name} defeated — the way north opens.`;
    }
    return rollBossLoot(bossId);
  }

  // --- Common random events ---
  function eventContext(): {
    act: string;
    zoneId: string;
    zoneCounter: number;
    playerLevel: number;
  } {
    return {
      act: currentZoneId === 'act2-crypt' ? 'act2' : 'act1',
      zoneId: currentZoneId,
      zoneCounter,
      playerLevel: progression.level,
    };
  }

  function activateEvent(variant: EventVariant | null): EventVariant | null {
    activeEvent = variant;
    if (variant) {
      spawnDropMarker(hero.group.position, 0xffd60a);
    }
    notifyStateChange();
    return variant;
  }

  function spawnEvent(templateId: EventTemplateId): EventVariant | null {
    return activateEvent(pickVariant(templateId, eventContext(), consequenceState));
  }

  function spawnEventVariant(variantId: string): EventVariant | null {
    return activateEvent(variantById(variantId));
  }

  function rollRandomEvent(): EventVariant | null {
    if (activeEvent) {
      return activeEvent;
    }
    return activateEvent(rollEventSpawn(eventContext(), consequenceState));
  }

  function resolveEventChoice(choiceId: string): boolean {
    if (!activeEvent) {
      return false;
    }
    const event = activeEvent;
    const choice = availableChoices(event, consequenceState).find(
      (candidate) => candidate.id === choiceId,
    );
    if (!choice) {
      return false;
    }
    const applied = applyConsequences(consequenceState, choice.consequences);
    gold = Math.max(0, gold + applied.goldDelta);
    potions += applied.potions;
    heroHealthPercent = Math.min(
      100,
      Math.max(1, heroHealthPercent + applied.healPercent - applied.damagePercent),
    );
    if (applied.experience > 0) {
      gainXp(applied.experience);
    }
    applied.lootRolls.forEach((lootRoll) => {
      collectDrop(
        rollLoot(lootRoll.source, progression.level + lootRoll.itemLevelBonus),
        event.title,
      );
    });
    applied.ambushes.forEach((ambush) => {
      const enemyId = AMBUSH_ENEMY_FALLBACKS[ambush.enemyId] ?? ambush.enemyId;
      combat.spawnAmbush(
        enemyId,
        ambush.count,
        hero.group.position.x,
        hero.group.position.z,
      );
      lastCombatEvent = `Ambush: ${ambush.count} enemies!`;
    });
    markVariantCompleted(consequenceState, event);
    lastEventOutcome =
      choice.outcomeText +
      (applied.summaryLines.length > 0 ? ` (${applied.summaryLines.join('; ')})` : '');
    activeEvent = null;
    notifyStateChange();
    return true;
  }

  // --- Common minimap ---
  function minimapDefinition() {
    return DEMO_MINIMAP_DEFINITIONS[currentAct?.id ?? 'act1-forest'];
  }

  function exploredGrid(): ExploredGrid {
    const definition = minimapDefinition();
    let grid = exploredGrids.get(definition.zoneId);
    if (!grid) {
      grid = createExploredGrid(definition);
      exploredGrids.set(definition.zoneId, grid);
    }
    return grid;
  }

  function getMinimapState(): MinimapState {
    const definition = minimapDefinition();
    const markers: MinimapMarker[] = [...externalMinimapMarkers];
    activeDestructibles.forEach((active, destructibleIndex) => {
      if (!active.prop.broken) {
        markers.push({
          id: `destructible-${destructibleIndex}`,
          kind: 'destructible',
          worldX: active.prop.group.position.x,
          worldZ: active.prop.group.position.z,
          label: active.prop.kind,
        });
      }
    });
    combat.getAgents().forEach((agent) => {
      if (agent.state === 'dead') {
        return;
      }
      markers.push({
        id: `agent-${agent.agentId}`,
        kind: agent.isBoss ? 'boss' : agent.isElite ? 'elite' : 'enemy',
        worldX: agent.x,
        worldZ: agent.z,
        label: agent.name,
      });
    });
    if (currentAct?.id === 'act1-forest') {
      SLICE_NPCS.forEach((placement) => {
        markers.push({
          id: `npc-${placement.npcId}`,
          kind: 'ally',
          worldX: placement.x,
          worldZ: placement.z,
          label: npcDefinition(placement.npcId)?.name ?? placement.npcId,
        });
      });
    }
    if (activeEvent) {
      markers.push({
        id: 'active-event',
        kind: 'event',
        worldX: hero.group.position.x + 2,
        worldZ: hero.group.position.z - 2,
        label: activeEvent.title,
      });
    }
    return {
      definition,
      grid: exploredGrid(),
      heroWorldX: hero.group.position.x,
      heroWorldZ: hero.group.position.z,
      heroRotationY: hero.group.rotation.y,
      markers,
      defeatedBossIds: [...routeProgress.defeatedBossIds],
    };
  }

  const skillReadyAtSeconds = new Map<HeroSkillId, number>();
  let engineElapsedSeconds = 0;
  // Delayed/multi-tick skill impacts so strikes land with the
  // animation beats instead of instantly on button press.
  interface ScheduledStrike { atSeconds: number; run: () => void }
  const scheduledStrikes: ScheduledStrike[] = [];
  function scheduleStrike(delaySeconds: number, run: () => void): void {
    scheduledStrikes.push({ atSeconds: engineElapsedSeconds + delaySeconds, run });
  }

  function useSkill(skillId: HeroSkillId): boolean {
    const skill = skillById(skillId);
    if (!skill || hero.isBusy()) {
      return false;
    }
    if (engineElapsedSeconds < (skillReadyAtSeconds.get(skillId) ?? 0)) {
      return false;
    }
    if (!hero.playSkill(skillId)) {
      return false;
    }
    const derived = getDerivedStats();
    skillReadyAtSeconds.set(
      skillId,
      engineElapsedSeconds + skill.cooldownSeconds * derived.cooldownMultiplier,
    );
    const skillDamage =
      derived.baseDamage * skill.damageMultiplier * derived.skillDamageMultiplier;
    const strikeAt = (damageScale: number, heavy: boolean, finisher = false) => {
      damageDestructibles(skill.radiusMeters, skillDamage * damageScale);
      combat.heroStrike({
        x: hero.group.position.x,
        z: hero.group.position.z,
        facingRadians: hero.group.rotation.y,
        radiusMeters: skill.radiusMeters,
        arcDegrees: skillId === 'whirlwind' || skillId === 'ember-slam' ? 360 : 165,
        damage: skillDamage * damageScale,
        poiseDamage: skill.poiseDamage * damageScale,
        knockbackForce: skillId === 'ember-slam' ? 8.5 : skillId === 'whirlwind' ? 7.5 : skillId === 'dash-strike' ? 6 : 4.5,
        heavy,
        finisher,
        fxColorHex: skillId === 'ember-slam' ? 0xff6a26 : 0x9fe8ff,
        critChance: derived.critChance,
        critDamageMultiplier: derived.critDamageMultiplier,
      });
    };
    if (skillId === 'whirlwind') {
      // Three spinning ticks with rings — a blender, not one tap.
      audio.play('wind-whirl', 1, 1.1);
      audio.play('sword-heavy', 1.05, 1.25);
      [0.12, 0.42, 0.72].forEach((delay, tick) => {
        scheduleStrike(delay, () => {
          audio.play('wind-whirl', 0.9 + tick * 0.18, 0.85);
          audio.play('sword-light', 0.95, 1.3 - tick * 0.12);
          combat.spawnSkillFx('whirlwind', hero.group.position.x, hero.group.position.z,
            hero.group.rotation.y, skill.radiusMeters, 0x9fe8ff);
          strikeAt(0.72, tick === 2, tick === 2);
        });
      });
    } else if (skillId === 'dash-strike') {
      audio.play('sword-heavy', 1, 1.35);
      const startX = hero.group.position.x;
      const startZ = hero.group.position.z;
      hero.group.position.x += Math.sin(hero.group.rotation.y) * 2.6;
      hero.group.position.z += Math.cos(hero.group.rotation.y) * 2.6;
      combat.spawnSkillFx('dash', hero.group.position.x, hero.group.position.z,
        hero.group.rotation.y, skill.radiusMeters, 0xcfe8ff);
      // Cut everything along the lunge path, not just the landing spot.
      [0, 0.5, 1].forEach((fraction) => {
        combat.heroStrike({
          x: startX + (hero.group.position.x - startX) * fraction,
          z: startZ + (hero.group.position.z - startZ) * fraction,
          facingRadians: hero.group.rotation.y,
          radiusMeters: skill.radiusMeters * 0.85,
          arcDegrees: 200,
          damage: skillDamage * (fraction === 1 ? 0.7 : 0.45),
          poiseDamage: skill.poiseDamage * 0.6,
          knockbackForce: 6,
          heavy: fraction === 1,
          finisher: fraction === 1,
          fxColorHex: 0xcfe8ff,
          critChance: derived.critChance,
          critDamageMultiplier: derived.critDamageMultiplier,
        });
      });
      shakeMagnitude = Math.max(shakeMagnitude, 0.14);
    } else if (skillId === 'ember-slam') {
      audio.play('sword-heavy', 0.9, 0.8);
      // Impact lands on the slam beat with ring, shake and hit-stop.
      scheduleStrike(0.48, () => {
        audio.play('break-stone', 1.1);
        audio.play(combatContactSfx('flesh-heavy'), 1.15);
        combat.spawnSkillFx('slam', hero.group.position.x, hero.group.position.z,
          hero.group.rotation.y, skill.radiusMeters, 0xff6a26);
        strikeAt(1, true, true);
        shakeMagnitude = Math.max(shakeMagnitude, 0.34);
        hitStopSeconds = Math.max(hitStopSeconds, 0.13);
      });
    } else {
      // Threefold Slash: three timed cuts matching the animation.
      [0.1, 0.45, 0.85].forEach((delay, tick) => {
        scheduleStrike(delay, () => {
          audio.play(tick === 2 ? 'sword-heavy' : 'sword-light', 1, 1.05);
          combat.spawnSkillFx('slash', hero.group.position.x, hero.group.position.z,
            hero.group.rotation.y, skill.radiusMeters, tick === 2 ? 0xffd76a : 0xdfe8dd);
          strikeAt(tick === 2 ? 0.85 : 0.6, tick === 2, tick === 2);
        });
      });
    }
    return true;
  }

  function skillCooldownRemaining(skillId: HeroSkillId): number {
    return Math.max(0, (skillReadyAtSeconds.get(skillId) ?? 0) - engineElapsedSeconds);
  }

  // Starting gear: lowest tier, poor ronin (data/items.ts STARTING_GEAR).
  Object.values(STARTING_GEAR).forEach((itemId) => {
    if (itemId) equipItem(itemId);
  });
  setAct('act1-forest');

  // --- Intro cinematic (skippable) ---
  // Auto-plays on a fresh load; test deep-links (?slice=, ?boss=,
  // ?pack=, ?intro=skip) go straight to gameplay. ?introScene=N
  // freezes scene N for screenshots.
  introCinematic = createIntroCinematic({
    scene,
    worldGroup,
    heroGroup: hero.group,
    onSwordDrawn: () => {
      const startingSword = STARTING_GEAR.rightHand;
      if (startingSword) equipItem(startingSword);
    },
    onFinished: () => {
      act1World?.npcs.forEach((npc) => { npc.group.visible = true; if (npc.marker) npc.marker.visible = true; });
      notifyStateChange();
    },
  });
  function startIntro(startScene = 0, freezeAtProgress?: number): void {
    hero.equip('rightHand', null); // sword is buried until scene 5
    act1World?.npcs.forEach((npc) => { npc.group.visible = false; if (npc.marker) npc.marker.visible = false; });
    introCinematic?.start(startScene, freezeAtProgress);
    notifyStateChange();
  }
  function skipIntro(): void {
    introCinematic?.skip();
    notifyStateChange();
  }
  {
    const introParams = new URLSearchParams(window.location.search);
    const isDeepLink =
      introParams.has('slice') || introParams.has('boss') || introParams.has('pack')
      || introParams.has('fx');
    const introSceneParam = introParams.get('introScene');
    if (introSceneParam !== null) {
      startIntro(Number(introSceneParam) || 0, 0.55);
    } else if (!options.startInMenu && !isDeepLink && introParams.get('intro') !== 'skip') {
      startIntro();
    }
    // ?fx=whirlwind|dash-strike|ember-slam|slash-combo — impact-FX
    // test: spawns a pack on the hero and casts on a loop.
    const fxSkill = introParams.get('fx') as HeroSkillId | null;
    if (fxSkill && skillById(fxSkill)) {
      spawnArenaPack('mixed');
      const castLoop = (): void => {
        useSkill(fxSkill);
        scheduleStrike(2.6, castLoop);
      };
      scheduleStrike(0.7, castLoop);
    }
  }

  // --- Input ---
  // TAP attack = light combo chain. HOLD attack = charge heavy,
  // release to unleash (data/attacks.ts). Same for Space, mouse, touch.
  const pressedKeys = new Set<string>();

  // Branching combo (data/combos.ts): tap = L, hold = H, sequences
  // resolve through the tree; every branch plays its own animation.
  function executeComboInput(input: ComboInput, charge: number): void {
    if (heroDead || finisherCinematic) return;
    if (combat.getFinisherReadyBoss()) {
      startFinisherCinematic();
      return;
    }
    if (hero.isBusy() || engineElapsedSeconds < heavyRecoveryUntil) {
      bufferedComboInput = { input, charge, bufferedAt: engineElapsedSeconds };
      return;
    }
    const resolution = resolveComboInput(
      comboSequence,
      input,
      engineElapsedSeconds - lastComboMoveAt,
    );
    const move = resolution.move;
    hero.cancelCharge();
    if (!hero.playComboMove(move.animId, move.trailColorHex)) return;
    comboSequence = resolution.finisher ? '' : resolution.sequence;
    comboMoveName = `${resolution.sequence} ${move.name}`;
    lastComboMoveAt = engineElapsedSeconds + move.durationSeconds;
    // Swing whoosh only until contact: heroStrike plays the flesh
    // tear on a hit, and guard-break thump only if poise actually
    // breaks. A miss therefore stays a pure whoosh.
    audio.play(input === 'H' ? 'sword-heavy' : 'sword-light');
    const derived = getDerivedStats();
    const chargeScale =
      input === 'H'
        ? resolution.sequence === 'H'
          ? heavyDamageMultiplier(charge) / 1.7
          : 1 + charge * 0.45
        : 1;
    const damage = derived.baseDamage * move.damageMultiplier * chargeScale;
    damageDestructibles(move.radiusMeters, damage);
    combat.heroStrike({
      x: hero.group.position.x,
      z: hero.group.position.z,
      facingRadians: hero.group.rotation.y,
      radiusMeters: move.radiusMeters,
      arcDegrees: move.arcDegrees,
      damage,
      poiseDamage: move.poiseDamage,
      knockbackForce: move.knockbackForce,
      heavy: input === 'H' || move.effect === 'crush' || move.effect === 'launch',
      finisher: resolution.finisher && resolution.sequence.length >= 3,
      fxColorHex: move.trailColorHex,
      critChance: derived.critChance,
      critDamageMultiplier: derived.critDamageMultiplier,
    });
    if (input === 'H') {
      heavyRecoveryUntil = engineElapsedSeconds + move.durationSeconds * 0.55;
      shakeMagnitude = Math.max(shakeMagnitude, 0.11 + charge * 0.16);
    }
    if (resolution.finisher && resolution.sequence.length >= 3) {
      shakeMagnitude = Math.max(shakeMagnitude, 0.2);
    }
    notifyStateChange();
  }

  function lightAttack(): void {
    executeComboInput('L', 0);
  }

  function heavyAttack(charge: number): void {
    executeComboInput('H', charge);
  }

  function attackPressStart(): void {
    if (heroDead || finisherCinematic || dialogueNpcId || attackPressStartedAt !== null) {
      return;
    }
    if (combat.getFinisherReadyBoss()) {
      startFinisherCinematic();
      return;
    }
    attackPressStartedAt = engineElapsedSeconds;
    if (!hero.isBusy() && engineElapsedSeconds >= heavyRecoveryUntil && hero.beginCharge()) {
      audio.play('sword-charge', 0.7);
    }
  }

  function attackPressEnd(): void {
    if (attackPressStartedAt === null) {
      return;
    }
    const holdSeconds = engineElapsedSeconds - attackPressStartedAt;
    attackPressStartedAt = null;
    if (holdSeconds < LIGHT_ATTACK.tapThresholdSeconds) {
      hero.cancelCharge();
      chargeFraction = 0;
      lightAttack();
    } else {
      const charge = chargeFractionForHold(holdSeconds);
      chargeFraction = 0;
      heavyAttack(charge);
    }
    notifyStateChange();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (introCinematic?.active) {
      if (event.key === 'Escape' || event.key === 'Enter') skipIntro();
      return;
    }
    audio.unlock();
    pressedKeys.add(event.key.toLowerCase());
    if (event.key === ' ' && !event.repeat) {
      event.preventDefault();
      attackPressStart();
    }
    // Skill keys: 1 combo, 2 whirlwind, 3 dash strike, 4 ember slam.
    const skillKeys: Record<string, HeroSkillId> = {
      '1': 'slash-combo',
      '2': 'whirlwind',
      '3': 'dash-strike',
      '4': 'ember-slam',
    };
    const skillId = skillKeys[event.key];
    if (skillId) {
      useSkill(skillId);
    }
    // Boss arena select: 5 Kiba, 6 Goro, 7 Daigo, 8 Hina, 9 Gantetsu, 0 Elderroot.
    const bossKeys: Record<string, string> = {
      '5': 'kiba-alpha',
      '6': 'goro-bellkeeper',
      '7': 'captain-daigo',
      '8': 'hina-lantern-witch',
      '9': 'gantetsu-oni-chief',
      '0': 'elderroot',
    };
    const bossId = bossKeys[event.key];
    if (bossId) {
      spawnBossArena(bossId);
    }
    const key = event.key.toLowerCase();
    if (key === 'f') spawnArenaPack('mixed');
    if (key === 'g') spawnArenaPack('wolves');
    if (key === 'e') {
      if (!interact()) {
        tryExecute();
      }
    }
    if (key === 'escape') closeDialogue();
    if (key === 'q') usePotion();
    if ((key === 'k' || key === 'c') && !event.repeat) dodge();
    if (key === 'l' || key === 'v') setBlocking(true);
    if (key === 'r' && heroDead) respawn();
    if (key === 'm') {
      audio.setSettings({ muted: !audio.getSettings().muted });
      notifyStateChange();
    }
  }
  function handleKeyUp(event: KeyboardEvent): void {
    pressedKeys.delete(event.key.toLowerCase());
    if (event.key === ' ') {
      attackPressEnd();
    }
    const upKey = event.key.toLowerCase();
    if (upKey === 'l' || upKey === 'v') setBlocking(false);
  }
  function handlePointerDown(event: PointerEvent): void {
    if (introCinematic?.active) return;
    audio.unlock();
    if ((event.target as HTMLElement).closest('button, [data-hud-control]')) {
      return;
    }
    attackPressStart();
  }
  function handlePointerUp(): void {
    attackPressEnd();
  }
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  container.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('pointerup', handlePointerUp);

  let cameraAspect = 16 / 9;
  function handleResize(): void {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height);
    cameraAspect = width / height;
    camera.aspect = cameraAspect;
    camera.fov = cameraFovForAspect(cameraAspect);
    camera.updateProjectionMatrix();
  }
  handleResize();
  window.addEventListener('resize', handleResize);

  const clock = new THREE.Clock();
  let animationFrameId = 0;
  let flickerTime = 0;

  let lastCombatNotifySeconds = -1;
  let lastIntroNotifySeconds = -1;
  let footstepAccumulator = 0;

  function animate(): void {
    animationFrameId = requestAnimationFrame(animate);
    const rawDeltaSeconds = Math.min(clock.getDelta(), 0.05);
    if (paused) {
      // Menu/pause backdrop: keep the Diablo framing on the hero
      // (camera may never have been positioned before first pause).
      flickerTime += rawDeltaSeconds;
      atmosphere?.update(rawDeltaSeconds, flickerTime, hero.group.position);
      const pausedOffset = CAMERA_OFFSET.clone().multiplyScalar(
        cameraDistanceScaleForAspect(cameraAspect),
      );
      camera.position.copy(hero.group.position).add(pausedOffset);
      camera.lookAt(hero.group.position.x, 0.65, hero.group.position.z);
      heroLight.position.set(hero.group.position.x + 2.4, 2.1, hero.group.position.z + 1.2);
      moonlight.position.set(hero.group.position.x + 11, 23, hero.group.position.z + 13);
      moonlight.target.position.copy(hero.group.position);
      rimLight.position.set(hero.group.position.x - 14, 10, hero.group.position.z - 16);
      rimLight.target.position.copy(hero.group.position);
      renderer.render(scene, camera);
      return;
    }
    if (introCinematic?.active) {
      flickerTime += rawDeltaSeconds;
      atmosphere?.update(rawDeltaSeconds, flickerTime, hero.group.position);
      introCinematic.update(rawDeltaSeconds, camera);
      hero.setMoving(introCinematic.heroMoving, false, false);
      hero.update(rawDeltaSeconds);
      worldGroup.traverse((child) => {
        if (child.name === 'torch-flame' || child.name === 'lantern-flame') {
          const flickerScale = 1 + Math.sin(flickerTime * 13 + child.id) * 0.14;
          child.scale.set(flickerScale, 1 + Math.sin(flickerTime * 17 + child.id) * 0.2, flickerScale);
        }
      });
      heroLight.position.set(hero.group.position.x + 2.4, 2.1, hero.group.position.z + 1.2);
      moonlight.position.set(hero.group.position.x + 11, 23, hero.group.position.z + 13);
      moonlight.target.position.copy(hero.group.position);
      rimLight.position.set(hero.group.position.x - 14, 10, hero.group.position.z - 16);
      rimLight.target.position.copy(hero.group.position);
      if (flickerTime - lastIntroNotifySeconds > 0.08) {
        lastIntroNotifySeconds = flickerTime;
        notifyStateChange();
      }
      renderer.render(scene, camera);
      return;
    }
    // Time scale: hit-stop freeze frames + finisher slow-mo.
    let timeScale = 1;
    if (hitStopSeconds > 0) {
      hitStopSeconds -= rawDeltaSeconds;
      timeScale = 0.06;
    }
    if (finisherCinematic) {
      const finisher = finisherForBoss(finisherCinematic.bossId);
      timeScale = Math.min(timeScale, finisher?.slowMoScale ?? 0.3);
    }
    // Deflect slow-mo beat.
    if (engineElapsedSeconds < slowMotionUntil) {
      timeScale = Math.min(timeScale, 0.32);
    }
    const deltaSeconds = rawDeltaSeconds * timeScale;
    engineElapsedSeconds += deltaSeconds;
    flickerTime += deltaSeconds;
    atmosphere?.update(deltaSeconds, flickerTime, hero.group.position);
    shakeMagnitude = Math.max(0, shakeMagnitude - rawDeltaSeconds * 0.55);

    // Charge feedback fraction for HUD.
    if (attackPressStartedAt !== null) {
      chargeFraction = chargeFractionForHold(engineElapsedSeconds - attackPressStartedAt);
    }

    // Finisher cinematic progress; boss dies at the strike beat.
    if (finisherCinematic) {
      finisherCinematic.elapsedSeconds += rawDeltaSeconds;
      const progress =
        finisherCinematic.elapsedSeconds / finisherCinematic.durationSeconds;
      if (!finisherCinematic.struck && progress >= 0.52) {
        finisherCinematic.struck = true;
        combat.finishBoss();
        hitStopSeconds = Math.max(hitStopSeconds, 0.12);
        shakeMagnitude = Math.max(shakeMagnitude, 0.24);
      }
      if (progress >= 1) {
        finisherCinematic = null;
        notifyStateChange();
      }
    }

    // Hero health regen (derived) — slow, potions are the real heal.
    if (!heroDead && heroHealth > 0) {
      const derived = getDerivedStats();
      heroHealth = Math.min(
        derived.maxHealth,
        heroHealth + derived.healthRegenPerSecond * deltaSeconds,
      );
    }

    // Stamina + posture regen (delayed after use/damage).
    if (engineElapsedSeconds - lastStaminaUseAt > DEFENSE.staminaRegenDelaySeconds) {
      stamina = Math.min(
        DEFENSE.staminaMax,
        stamina + DEFENSE.staminaRegenPerSecond * deltaSeconds,
      );
    }
    if (
      defense.heroPosture > 0 &&
      engineElapsedSeconds - lastPostureDamageAt > DEFENSE.postureRegenDelaySeconds &&
      engineElapsedSeconds >= defense.heroStaggeredUntil
    ) {
      defense.heroPosture = Math.max(
        0,
        defense.heroPosture - DEFENSE.postureRegenPerSecond * deltaSeconds,
      );
    }
    // Buffered combo input fires as soon as the hero is free.
    if (bufferedComboInput) {
      if (engineElapsedSeconds - bufferedComboInput.bufferedAt > COMBO_BUFFER_SECONDS) {
        bufferedComboInput = null;
      } else if (!hero.isBusy() && engineElapsedSeconds >= heavyRecoveryUntil) {
        const buffered = bufferedComboInput;
        bufferedComboInput = null;
        executeComboInput(buffered.input, buffered.charge);
      }
    }
    // Scheduled skill impacts land on their animation beats.
    for (let i = scheduledStrikes.length - 1; i >= 0; i -= 1) {
      if (engineElapsedSeconds >= scheduledStrikes[i].atSeconds) {
        const due = scheduledStrikes[i];
        scheduledStrikes.splice(i, 1);
        if (!heroDead) due.run();
      }
    }
    // Dodge afterimage ghosts fade out.
    for (let ghostIndex = dodgeGhosts.length - 1; ghostIndex >= 0; ghostIndex -= 1) {
      const ghost = dodgeGhosts[ghostIndex];
      ghost.lifeSeconds += deltaSeconds;
      const ghostMaterial = ghost.mesh.material as THREE.MeshBasicMaterial;
      ghostMaterial.opacity = Math.max(0, 0.34 * (1 - ghost.lifeSeconds / 0.32));
      if (ghost.lifeSeconds >= 0.32) {
        scene.remove(ghost.mesh);
        dodgeGhosts.splice(ghostIndex, 1);
      }
    }

    // Movement, rotated to match the isometric camera axes.
    // Keyboard (WASD/arrows) and the touch joystick share one vector:
    // screen-right = +inputX, screen-down = +inputZ.
    const keyboardX =
      (pressedKeys.has('d') || pressedKeys.has('arrowright') ? 1 : 0) -
      (pressedKeys.has('a') || pressedKeys.has('arrowleft') ? 1 : 0);
    const keyboardZ =
      (pressedKeys.has('s') || pressedKeys.has('arrowdown') ? 1 : 0) -
      (pressedKeys.has('w') || pressedKeys.has('arrowup') ? 1 : 0);
    const inputX = keyboardX !== 0 ? keyboardX : touchMove.screenX;
    const inputZ = keyboardZ !== 0 ? keyboardZ : touchMove.screenY;
    const inputMagnitude = Math.min(1, Math.hypot(inputX, inputZ));
    const canMove =
      !heroDead && !finisherCinematic && !dialogueNpcId && !combat.heroRooted();
    const moving = canMove && inputMagnitude > 0.12;
    const sprinting =
      moving && pressedKeys.has('shift') && !hero.isCharging() && stamina > 1;
    if (sprinting) {
      stamina = Math.max(0, stamina - 13 * deltaSeconds);
      lastStaminaUseAt = engineElapsedSeconds;
    }
    const dodging = engineElapsedSeconds < dodgeEndsAt;

    // Hero knockback from enemy hits.
    hero.group.position.x += heroKnockbackX * deltaSeconds;
    hero.group.position.z += heroKnockbackZ * deltaSeconds;
    const knockbackDecay = Math.pow(0.0018, deltaSeconds);
    heroKnockbackX *= knockbackDecay;
    heroKnockbackZ *= knockbackDecay;

    if (dodging) {
      const dodgeSpeed = DEFENSE.dodgeDistanceMeters / DEFENSE.dodgeDurationSeconds;
      heroVelocityX = dodgeDirectionX * dodgeSpeed;
      heroVelocityZ = dodgeDirectionZ * dodgeSpeed;
      hero.group.position.x += heroVelocityX * deltaSeconds;
      hero.group.position.z += heroVelocityZ * deltaSeconds;
      if (engineElapsedSeconds - lastGhostAt > 0.045) {
        lastGhostAt = engineElapsedSeconds;
        const ghost = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.34, 1.05, 3, 8),
          new THREE.MeshBasicMaterial({
            color: 0x7ae0a8, transparent: true, opacity: 0.34, depthWrite: false,
          }),
        );
        ghost.position.set(hero.group.position.x, 0.95, hero.group.position.z);
        scene.add(ghost);
        dodgeGhosts.push({ mesh: ghost, lifeSeconds: 0 });
      }
    } else {
      // Desired velocity from input; actual velocity accelerates
      // toward it (and decelerates to rest on release), so starts,
      // stops and direction changes carry weight. Partial joystick
      // magnitude therefore walks, full tilt runs, shift sprints —
      // the rig blends its gait from the actual speed below.
      const chargeSlow = hero.isCharging() ? 0.35 : defense.blocking ? 0.45 : 1;
      const desiredSpeed = moving
        ? (sprinting ? HERO_SPEED * 1.72 : HERO_SPEED) *
          getDerivedStats().moveSpeedMultiplier *
          chargeSlow *
          inputMagnitude
        : 0;
      let desiredVelocityX = 0;
      let desiredVelocityZ = 0;
      if (moving) {
        const directionLength = Math.max(Math.hypot(inputX + inputZ, inputZ - inputX), 0.0001);
        desiredVelocityX = ((inputX + inputZ) / directionLength) * desiredSpeed;
        desiredVelocityZ = ((inputZ - inputX) / directionLength) * desiredSpeed;
      }
      const velocityDeltaX = desiredVelocityX - heroVelocityX;
      const velocityDeltaZ = desiredVelocityZ - heroVelocityZ;
      const velocityDeltaLength = Math.hypot(velocityDeltaX, velocityDeltaZ);
      const acceleration = moving ? 17 : 24;
      const maxVelocityChange = acceleration * deltaSeconds;
      if (velocityDeltaLength > 0.0001) {
        const changeScale = Math.min(1, maxVelocityChange / velocityDeltaLength);
        heroVelocityX += velocityDeltaX * changeScale;
        heroVelocityZ += velocityDeltaZ * changeScale;
      }
      hero.group.position.x += heroVelocityX * deltaSeconds;
      hero.group.position.z += heroVelocityZ * deltaSeconds;
      if (moving) {
        const targetRotation = Math.atan2(desiredVelocityX, desiredVelocityZ);
        let rotationDelta = targetRotation - hero.group.rotation.y;
        while (rotationDelta > Math.PI) rotationDelta -= Math.PI * 2;
        while (rotationDelta < -Math.PI) rotationDelta += Math.PI * 2;
        const turnRate = sprinting ? 8.5 : 11;
        hero.group.rotation.y +=
          rotationDelta * (1 - Math.exp(-deltaSeconds * turnRate));
      }
    }
    hero.setMoveSpeed(
      dodging ? 0 : Math.hypot(heroVelocityX, heroVelocityZ),
      sprinting,
    );

    if (currentAct?.id === 'act1-forest' && act1World) {
      const resolved = resolveCircleColliders(
        hero.group.position.x,
        hero.group.position.z,
        0.42,
        act1World.colliders,
      );
      hero.group.position.x = THREE.MathUtils.clamp(resolved.x, act1World.bounds.minX, act1World.bounds.maxX);
      hero.group.position.z = THREE.MathUtils.clamp(resolved.z, act1World.bounds.minZ, act1World.bounds.maxZ);
      act1World.update(engineElapsedSeconds, routeProgress.defeatedBossIds);
      // Lantern puzzle flames expire.
      litLanternUntil.forEach((until, propId) => {
        if (until <= engineElapsedSeconds) {
          litLanternUntil.delete(propId);
          act1World?.puzzleProps.find((prop) => prop.id === propId)?.setLit?.(false);
        }
      });
      // Streaming + zone tracking, throttled.
      if (engineElapsedSeconds - lastStreamCheckSeconds > 0.4) {
        lastStreamCheckSeconds = engineElapsedSeconds;
        const hx = hero.group.position.x;
        const hz = hero.group.position.z;
        act1World.zones.forEach((zone) => {
          zone.group.visible =
            Math.hypot(zone.center.x - hx, zone.center.z - hz) < 105;
        });
        act1World.packs.forEach((pack) => {
          if (spawnedPackIds.has(pack.id) || pack.composition.length === 0) return;
          if (Math.hypot(pack.centerX - hx, pack.centerZ - hz) < 30) {
            spawnedPackIds.add(pack.id);
            combat.spawnPack(pack.composition, pack.centerX, pack.centerZ, {
              eliteCount: Math.random() < 0.18 ? 1 : 0,
            });
          }
        });
        combat.despawnFar(hx, hz, 55);
        act1World.bossArenas.forEach((arena) => {
          const definition = zoneById(arena.zoneId);
          const isSecret = definition.kind === 'secret';
          if (isSecret && !solvedPuzzleBossIds.has(arena.bossId)) return;
          if (Math.hypot(arena.centerX - hx, arena.centerZ - hz) < arena.radiusMeters) {
            triggerBoss(arena.bossId, arena.spawnX, arena.spawnZ);
          }
        });
        const zoneNow = zoneAtHero();
        if (zoneNow && zoneNow !== currentZoneId) {
          currentZoneId = zoneNow;
          lastCombatEvent = zoneById(zoneNow).name;
          if (!visitedZoneIds.has(zoneNow)) {
            visitedZoneIds.add(zoneNow);
            const slots = zoneById(zoneNow).randomEventSlots;
            for (let slot = 0; slot < slots; slot += 1) {
              if (rollRandomEvent()) break;
            }
          }
          notifyStateChange();
        }
        act1World.waypoints.forEach((waypoint) => {
          if (Math.hypot(waypoint.x - hx, waypoint.z - hz) < 4) {
            discoveredWaypointZoneIds.add(waypoint.zoneId);
          }
        });
      }
    } else {
      hero.group.position.x = THREE.MathUtils.clamp(hero.group.position.x, -WORLD_BOUND, WORLD_BOUND);
      hero.group.position.z = THREE.MathUtils.clamp(hero.group.position.z, -WORLD_BOUND, WORLD_BOUND);
    }

    hero.update(deltaSeconds);
    combat.update(deltaSeconds, heroCombatState());

    // NPC idle sway, marker bob/spin, face the hero when he is near.
    if (act1World) {
      act1World.npcs.forEach((placement, npcIndex) => {
        const figure = placement.group;
        if (figure) {
          const body = figure.getObjectByName('npc-body');
          if (body) {
            body.position.y = Math.sin(flickerTime * 1.6 + npcIndex * 1.7) * 0.02;
            body.rotation.z = Math.sin(flickerTime * 0.9 + npcIndex) * 0.015;
          }
          const distanceToHero = Math.hypot(
            hero.group.position.x - placement.x,
            hero.group.position.z - placement.z,
          );
          if (distanceToHero < 4.5) {
            const targetRotation = Math.atan2(
              hero.group.position.x - placement.x,
              hero.group.position.z - placement.z,
            );
            let rotationDelta = targetRotation - figure.rotation.y;
            while (rotationDelta > Math.PI) rotationDelta -= Math.PI * 2;
            while (rotationDelta < -Math.PI) rotationDelta += Math.PI * 2;
            figure.rotation.y += rotationDelta * Math.min(1, deltaSeconds * 5);
          }
        }
        const marker = placement.marker;
        if (marker) {
          marker.position.y = 2.35 + Math.sin(flickerTime * 2.4 + npcIndex) * 0.09;
          marker.rotation.y += deltaSeconds * 2.2;
          marker.visible = !talkedNpcIds.has(placement.npcId) || placement.kind === 'vendor';
        }
      });
    }
    if (moving) {
      footstepAccumulator +=
        deltaSeconds * Math.max(0.55, Math.hypot(heroVelocityX, heroVelocityZ) / HERO_SPEED);
      if (footstepAccumulator > 0.34) {
        footstepAccumulator = 0;
        const onBridge =
          hero.group.position.z > RIVER_BAND.minZ &&
          hero.group.position.z < RIVER_BAND.maxZ &&
          Math.abs(hero.group.position.x) < 2.2;
        audio.play(
          currentAct?.id === 'act2-crypt' || onBridge ? 'footstep-stone' : 'footstep-grass',
        );
      }
    }

    // Throttled HUD stream while combat UI is live (boss/poise bars,
    // execute prompt, charge meter, hero HP).
    if (engineElapsedSeconds - lastCombatNotifySeconds > 0.15) {
      lastCombatNotifySeconds = engineElapsedSeconds;
      // Adaptive music: boss theme, combat intensity from aggro count.
      const bossAgent = combat.getBossAgent();
      const aggroCount = combat
        .getAgents()
        .filter((agent) => agent.state !== 'idle' && agent.state !== 'dead').length;
      audio.setCombatIntensity(bossAgent ? 1 : Math.min(1, aggroCount / 5));
      if (!bossAgent) {
        const inVillage =
          currentAct?.id === 'act1-forest' && currentZoneId === 'emberfall-village';
        audio.setMusicMode(aggroCount > 0 ? 'combat' : inVillage ? 'town' : 'exploration');
        const ambientZoneId =
          currentAct?.id === 'act2-crypt' ? 'act2-crypt' : currentZoneId;
        if (ambientZoneId !== lastAmbientZoneId) {
          lastAmbientZoneId = ambientZoneId;
          audio.setAmbientZone(ambientZoneId);
        }
      }
      if (comboMoveName && engineElapsedSeconds - lastComboMoveAt > 2.2) {
        comboMoveName = null;
        comboSequence = '';
      }
      const stageNow = currentSliceStage();
      if (stageNow !== lastSliceStage) {
        lastSliceStage = stageNow;
        if (stageNow === 'complete') {
          audio.play('quest-complete');
        }
      }
      // ~6/sec HUD stream: HP/objective/dialogue prompt stay live.
      notifyStateChange();
    }

    // Camera + lights follow the hero. Finisher pushes in; shake adds
    // a decaying offset.
    const cameraOffset = CAMERA_OFFSET.clone().multiplyScalar(
      cameraDistanceScaleForAspect(cameraAspect),
    );
    if (finisherCinematic) {
      const finisher = finisherForBoss(finisherCinematic.bossId);
      const push = finisher?.cameraPushMeters ?? 3.5;
      cameraOffset.multiplyScalar(Math.max(0.35, 1 - push / cameraOffset.length()));
    }
    if (cameraPush > 0.01) {
      cameraOffset.multiplyScalar(1 - cameraPush * 0.09);
      cameraPush = Math.max(0, cameraPush - rawDeltaSeconds * 3.2);
    }
    camera.position.copy(hero.group.position).add(cameraOffset);
    if (shakeMagnitude > 0.001) {
      camera.position.x += (Math.random() - 0.5) * shakeMagnitude;
      camera.position.y += (Math.random() - 0.5) * shakeMagnitude * 0.7;
      camera.position.z += (Math.random() - 0.5) * shakeMagnitude;
    }
    camera.lookAt(hero.group.position.x, 0.65, hero.group.position.z);
    heroLight.position.set(hero.group.position.x + 2.4, 2.1, hero.group.position.z + 1.2);
    heroLight.intensity = 12.5 + Math.sin(flickerTime * 11) * 1.2 + Math.sin(flickerTime * 23) * 0.8;
    moonlight.position.set(hero.group.position.x + 11, 23, hero.group.position.z + 13);
    rimLight.position.set(hero.group.position.x - 14, 10, hero.group.position.z - 16);
    rimLight.target.position.copy(hero.group.position);
    moonlight.target.position.copy(hero.group.position);

    // Torch flame flicker (flames are named in the prop model).
    worldGroup.traverse((child) => {
      if (child.name === 'torch-flame' || child.name === 'lantern-flame') {
        const flickerScale = 1 + Math.sin(flickerTime * 13 + child.id) * 0.14;
        child.scale.set(flickerScale, 1 + Math.sin(flickerTime * 17 + child.id) * 0.2, flickerScale);
      }
    });

    // Destructible shards + drop markers.
    activeDestructibles = activeDestructibles.filter((active) => {
      if (active.brokenAtSeconds === null) {
        return true;
      }
      const elapsed = engineElapsedSeconds - active.brokenAtSeconds;
      const stillActive = updateDestructibleShards(active.prop, deltaSeconds, elapsed);
      if (!stillActive) {
        worldGroup.remove(active.prop.group);
      }
      return stillActive;
    });
    for (let markerIndex = dropMarkers.length - 1; markerIndex >= 0; markerIndex -= 1) {
      const marker = dropMarkers[markerIndex];
      const markerAge = engineElapsedSeconds - marker.spawnedAtSeconds;
      marker.mesh.position.y = 0.55 + Math.sin(markerAge * 6) * 0.08 + markerAge * 0.35;
      marker.mesh.rotation.y += deltaSeconds * 4;
      if (markerAge > 1.4) {
        scene.remove(marker.mesh);
        dropMarkers.splice(markerIndex, 1);
      }
    }

    // Minimap explored reveal + throttled UI stream.
    revealExplored(
      minimapDefinition(),
      exploredGrid(),
      hero.group.position.x,
      hero.group.position.z,
    );
    if (engineElapsedSeconds - lastMinimapNotifySeconds > 0.12) {
      lastMinimapNotifySeconds = engineElapsedSeconds;
      callbacks.onMinimapUpdate?.(getMinimapState());
    }

    renderer.render(scene, camera);
  }
  animate();


  // --- Save system + quality (game/save.ts, Options) ---
  function setQuality(quality: QualityLevel): void {
    const pixelRatioCap = quality === 'low' ? 1 : quality === 'medium' ? 1.25 : 1.5;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatioCap));
    const shadowSize = quality === 'low' ? 1024 : quality === 'medium' ? 1536 : 2048;
    if (moonlight.shadow.mapSize.x !== shadowSize) {
      moonlight.shadow.mapSize.set(shadowSize, shadowSize);
      if (moonlight.shadow.map) {
        moonlight.shadow.map.dispose();
        moonlight.shadow.map = null;
      }
    }
    handleResize();
  }

  function exportSaveState(): SaveStateData {
    return {
      actId: currentAct?.id ?? 'act1-forest',
      zoneId: currentZoneId,
      sliceStage: currentSliceStage(),
      heroPosition: {
        x: hero.group.position.x,
        z: hero.group.position.z,
        rotationY: hero.group.rotation.y,
      },
      heroHealth,
      heroHealthPercent,
      progression: {
        ...progression,
        allocated: { ...progression.allocated },
      },
      gold,
      potions,
      inventory: inventory.map((item) => ({ ...item, affixes: [...item.affixes] })),
      equippedRolledItems: Object.fromEntries(
        [...equippedRolledItems.entries()].map(([slot, item]) => [
          slot,
          { ...item, affixes: [...item.affixes] },
        ]),
      ),
      equippedBaseItemIds: Object.fromEntries(
        [...equippedBaseItems.entries()].map(([slot, item]) => [slot, item.id]),
      ),
      defeatedBossIds: [...routeProgress.defeatedBossIds],
      talkedNpcIds: [...talkedNpcIds],
      consequences: JSON.parse(JSON.stringify(consequenceState)) as ConsequenceState,
    };
  }

  function clearEquippedGear(): void {
    EQUIPMENT_SLOTS.forEach((slot) => {
      hero.equip(slot, null);
    });
    equippedRolledItems.clear();
    equippedBaseItems.clear();
  }

  function importSaveState(state: SaveStateData): void {
    if (introCinematic?.active) introCinematic.skip();
    progression.level = state.progression.level;
    progression.experience = state.progression.experience;
    progression.unspentPoints = state.progression.unspentPoints;
    progression.allocated = { ...state.progression.allocated };
    gold = state.gold;
    potions = state.potions;
    heroHealthPercent = state.heroHealthPercent;
    inventory.splice(0, inventory.length, ...state.inventory);
    Object.assign(consequenceState, JSON.parse(JSON.stringify(state.consequences)));
    talkedNpcIds.clear();
    state.talkedNpcIds.forEach((npcId) => talkedNpcIds.add(npcId));
    activeEvent = null;
    dialogueNpcId = null;
    heroDead = false;
    // Rebuild the act first (resets packs/boss gate), then restore
    // route progress so a defeated Kiba stays defeated.
    setAct(state.actId);
    routeProgress.defeatedBossIds = [...state.defeatedBossIds];
    currentZoneId = state.zoneId;
    clearEquippedGear();
    Object.entries(state.equippedBaseItemIds).forEach(([slot, itemId]) => {
      if (itemId) equipItem(itemId);
      void slot;
    });
    Object.values(state.equippedRolledItems).forEach((item) => {
      if (!item) return;
      const model = createEquipmentModel(item.modelKey);
      if (model) {
        hero.equip(item.slot, model);
        equippedRolledItems.set(item.slot, item);
        equippedBaseItems.delete(item.slot);
      }
    });
    hero.group.position.set(state.heroPosition.x, 0, state.heroPosition.z);
    hero.group.rotation.y = state.heroPosition.rotationY;
    heroHealth = Math.max(1, Math.min(getDerivedStats().maxHealth, state.heroHealth));
    if (state.actId === 'act1-forest' && state.sliceStage === 'kiba' && !kibaDefeated()) {
      triggerKibaFight();
    }
    lastSliceStage = currentSliceStage();
    notifyStateChange();
  }

  function newGame(withIntro: boolean): void {
    const freshProgression = createProgression();
    progression.level = freshProgression.level;
    progression.experience = freshProgression.experience;
    progression.unspentPoints = freshProgression.unspentPoints;
    progression.allocated = { ...freshProgression.allocated };
    gold = 60;
    potions = 1;
    heroHealthPercent = 100;
    inventory.splice(0, inventory.length);
    Object.assign(consequenceState, createConsequenceState());
    routeProgress.defeatedBossIds = [];
    talkedNpcIds.clear();
    activeEvent = null;
    dialogueNpcId = null;
    lastDropSummary = null;
    lastEventOutcome = null;
    heroDead = false;
    clearEquippedGear();
    Object.values(STARTING_GEAR).forEach((itemId) => {
      if (itemId) equipItem(itemId);
    });
    setAct('act1-forest');
    heroHealth = getDerivedStats().maxHealth;
    if (withIntro) {
      startIntro();
    }
    notifyStateChange();
  }

  function dispose(): void {
    audio.dispose();
    cancelAnimationFrame(animationFrameId);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    container.removeEventListener('pointerdown', handlePointerDown);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('resize', handleResize);
    renderer.dispose();
    container.removeChild(renderer.domElement);
  }

  // currentAct is tracked for future systems (spawning, quests per act).
  void currentAct;

  notifyStateChange();
  return {
    equipItem,
    unequipSlot,
    setAct,
    useSkill,
    skillCooldownRemaining,
    gainXp,
    allocateAttribute,
    getProgression: () => progression,
    getDerivedStats,
    rollBossLoot,
    defeatBoss,
    getInventory: () => [...inventory],
    equipRolledItem,
    getRouteProgress: () => ({ defeatedBossIds: [...routeProgress.defeatedBossIds] }),
    getStateSnapshot,
    spawnEvent,
    spawnEventVariant,
    rollRandomEvent,
    resolveEventChoice,
    getActiveEvent: () => activeEvent,
    getConsequenceState: () => consequenceState,
    setMinimapMarkers: (markers: MinimapMarker[]) => {
      externalMinimapMarkers = markers;
    },
    getMinimapState,
    spawnArenaPack,
    spawnBossArena,
    interact,
    resolveDialogueAction,
    closeDialogue,
    setTouchMove: (screenX: number, screenY: number) => {
      touchMove.screenX = screenX;
      touchMove.screenY = screenY;
    },
    touchAttackStart: () => {
      audio.unlock();
      attackPressStart();
    },
    touchAttackEnd: () => {
      attackPressEnd();
    },
    dodge: () => {
      audio.unlock();
      return dodge();
    },
    setBlocking: (held: boolean) => {
      audio.unlock();
      setBlocking(held);
    },
    startSliceAt,
    startAtZone,
    usePotion,
    respawn,
    setPaused: (nextPaused: boolean) => {
      paused = nextPaused;
    },
    startIntro: (startScene?: number) => startIntro(startScene ?? 0),
    skipIntro,
    setQuality,
    exportSaveState,
    importSaveState,
    newGame,
    setAudioSettings: (settings: Partial<AudioSettings>) => {
      audio.setSettings(settings);
      notifyStateChange();
    },
    toggleMute: () => {
      const muted = !audio.getSettings().muted;
      audio.setSettings({ muted });
      notifyStateChange();
      return muted;
    },
    dispose,
  };
}
