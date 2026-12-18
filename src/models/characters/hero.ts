import * as THREE from 'three';
import type { FinisherAnimStyle } from '../../data/finishers';
import type { ComboAnimId, EquipmentSlot, HeroAnimationState, HeroSkillId } from '../../game/types';
import { ball, box, cone, contactShadow, cylinder, groupAt, limb, torus } from '../helpers';
import {
  emissiveMaterial, smoothMaterial, smoothSheetMaterial,
  type MaterialFinish, type PaletteKey,
} from '../materials';
import type { CapeUpdate } from '../equipment/capes';
import {
  LocomotionClips, clipDuration, isArmJoint, sampleClip,
} from '../../game/animation/clip-player';

// Renjiro — modular base body with equipment attach points. Base5:
// smooth-shaded sculpted body matching Hoang's target image (broad
// bare chest in a wide-V open robe, left shoulder slipped bare, thick
// arms, wide pleated hakama + geta, red sash, diagonal ponytail with
// red tie, fringe-shadowed eyes + shaped beard). Armor/gear live in
// equipment/ and snap onto attach points; unequip reveals this base.
//
// Attach-point conventions (equipment models are built in this local space):
//   rightHand  origin at the grip, blade points +Y (attach is pre-rotated so
//              the blade points forward when the arm hangs; the idle pose
//              angles it down across the body like the concept)
//   leftHand   origin at the grip, shield face points +Z (attach pre-rotated
//              so the face points outward from the left arm)
//   head       origin at head center, helmet built around it
//   chest      origin at chest center, armor built around the torso
//              (shoulders sit at y +0.16, waist at y -0.30 in this space)
//   back       origin at upper back, cape hangs down -Y
//
// Animation: baked KayKit CC0 clips (game/animation/) blended over a
// procedural pose — equipment still just works, no skeletal re-bind.

export interface HeroRig {
  group: THREE.Group;
  attachPoints: Record<EquipmentSlot, THREE.Group>;
  equipped: Partial<Record<EquipmentSlot, THREE.Object3D>>;
  equip(slot: EquipmentSlot, model: THREE.Object3D | null): void;
  setMoving(moving: boolean, running?: boolean, sprinting?: boolean): void;
  // Continuous locomotion speed (m/s): gait blends idle -> walk ->
  // run -> sprint by speed, no discrete state snap.
  setMoveSpeed(speedMetersPerSecond: number, sprinting?: boolean): void;
  // Defense + basic animation set (all blended by the smoothing layer).
  playDodge(): boolean;
  setBlocking(blocking: boolean): void;
  playDeflect(chain: number): void;
  playHit(heavy: boolean): void;
  playStagger(): void;
  playKnockdown(): void;
  playDeath(): void;
  playPotion(): void;
  playInteract(): void;
  playVictory(): void;
  playComboMove(style: ComboAnimId, trailColorHex?: number): boolean;
  revive(): void;
  // Light attack (tap): fast combo chain. Returns the combo step
  // (0/1/2) so the engine can scale damage per step.
  playAttack(): number;
  // Heavy attack (hold): beginCharge starts the windup hold with glow
  // + shake feedback scaling with charge; releaseHeavy unleashes the
  // cleave. Charge timing/damage data lives in data/attacks.ts; the
  // engine passes the charge fraction it measured from input hold.
  beginCharge(): boolean;
  releaseHeavy(chargeFraction: number): boolean;
  cancelCharge(): void;
  isCharging(): boolean;
  // Play a full skill animation. Returns false if a skill/attack is
  // already playing. Cooldowns are the engine's job (data/skills.ts).
  playSkill(skillId: HeroSkillId): boolean;
  // Boss finisher / enemy execution cinematic pose (data/finishers.ts).
  // Engine handles slow-mo + camera push; rig owns the body animation.
  playFinisher(style: FinisherAnimStyle, durationSeconds: number): boolean;
  isBusy(): boolean;
  update(deltaSeconds: number): void;
}

const ATTACK_DURATION_SECONDS = 0.42;
const HEAVY_DURATION_SECONDS = 0.85;
const SKILL_DURATIONS: Record<HeroSkillId, number> = {
  'slash-combo': 1.26,
  whirlwind: 1.1,
  'dash-strike': 0.65,
  'ember-slam': 1.2,
};

// ---------------------------------------------------------------------------
// Base5 sculpt toolkit. Hoang's verdict on base4: "Does not look like
// human" — flat-shaded faceted primitives read as a mannequin however
// the proportions are tuned. The target is SMOOTH-shaded soft low-poly,
// so the hero body is built from continuous sculpted surfaces instead:
// ring-profile trunks with elliptical cross-sections, tapered tubes
// along curves (ponytail, lapels, fringe), draped ribbons (sash tails)
// and deformed spheres (skull, deltoids, beard). All smooth materials,
// hero only — world/enemies keep the flat look. Joint positions and
// attach points are unchanged, so animation + the 8 equip slots behave
// exactly as before.
// ---------------------------------------------------------------------------

type VertexModifier = (
  vertex: THREE.Vector3,
  theta: number,
  rowT: number,
) => void;

interface RingProfilePoint {
  y: number;
  radiusX: number;
  radiusZ: number;
  centerZ?: number;
  centerX?: number;
}

// Continuous trunk from stacked elliptical rings (torso, hakama legs,
// sleeves, sash). Optional pleat modulation folds the surface radially
// so cloth shading breaks into vertical folds; optional modifier
// sculpts pecs / beard dip / etc. Indexed + computeVertexNormals =
// genuinely smooth, no facet lines.
function ringMesh(
  profile: RingProfilePoint[],
  paletteKey: PaletteKey,
  options: {
    finish?: MaterialFinish;
    sheet?: boolean;
    segments?: number;
    pleatCount?: number;
    pleatAmp?: number;
    pleatPhase?: number;
    capTop?: boolean;
    capBottom?: boolean;
    modifier?: VertexModifier;
  } = {},
): THREE.Mesh {
  const segments = options.segments ?? 28;
  const positions: number[] = [];
  const indices: number[] = [];
  profile.forEach((ring, ringIndex) => {
    const rowT = profile.length > 1 ? ringIndex / (profile.length - 1) : 0;
    for (let segmentIndex = 0; segmentIndex <= segments; segmentIndex += 1) {
      const theta = (segmentIndex / segments) * Math.PI * 2;
      // theta 0 = front (+Z), +theta toward his left (+X).
      let pleat = 1;
      if (options.pleatCount) {
        pleat +=
          Math.cos(theta * options.pleatCount + (options.pleatPhase ?? 0)) *
          (options.pleatAmp ?? 0.04);
      }
      const vertex = new THREE.Vector3(
        Math.sin(theta) * ring.radiusX * pleat + (ring.centerX ?? 0),
        ring.y,
        Math.cos(theta) * ring.radiusZ * pleat + (ring.centerZ ?? 0),
      );
      options.modifier?.(vertex, theta, rowT);
      positions.push(vertex.x, vertex.y, vertex.z);
    }
  });
  const ringStride = segments + 1;
  for (let ringIndex = 0; ringIndex < profile.length - 1; ringIndex += 1) {
    for (let segmentIndex = 0; segmentIndex < segments; segmentIndex += 1) {
      const first = ringIndex * ringStride + segmentIndex;
      const second = first + 1;
      const third = first + ringStride;
      const fourth = third + 1;
      indices.push(first, second, third, second, fourth, third);
    }
  }
  const addCap = (ring: RingProfilePoint, flip: boolean): void => {
    const centerIndex = positions.length / 3;
    positions.push(ring.centerX ?? 0, ring.y, ring.centerZ ?? 0);
    const ringStart = flip ? (profile.length - 1) * ringStride : 0;
    for (let segmentIndex = 0; segmentIndex < segments; segmentIndex += 1) {
      if (flip) {
        indices.push(centerIndex, ringStart + segmentIndex, ringStart + segmentIndex + 1);
      } else {
        indices.push(centerIndex, ringStart + segmentIndex + 1, ringStart + segmentIndex);
      }
    }
  };
  if (options.capBottom) addCap(profile[0], false);
  if (options.capTop) addCap(profile[profile.length - 1], true);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    options.sheet
      ? smoothSheetMaterial(paletteKey, options.finish ?? 'cloth')
      : smoothMaterial(paletteKey, options.finish ?? 'cloth'),
  );
  mesh.castShadow = true;
  return mesh;
}

// Tapered tube along a curve with a muscle/hair radius profile:
// thick at the root, soft bulge, pointed tip. Ponytail strands,
// fringe, side locks, lapel trim, clavicles, mustache.
function tubeAlong(
  points: Array<[number, number, number]>,
  radiusStart: number,
  radiusEnd: number,
  paletteKey: PaletteKey,
  options: {
    finish?: MaterialFinish;
    flatten?: number;
    bulge?: number;
    tubularSegments?: number;
    radialSegments?: number;
  } = {},
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([pointX, pointY, pointZ]) => new THREE.Vector3(pointX, pointY, pointZ)),
  );
  const tubularSegments = options.tubularSegments ?? 20;
  const radialSegments = options.radialSegments ?? 12;
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const indices: number[] = [];
  for (let tubeIndex = 0; tubeIndex <= tubularSegments; tubeIndex += 1) {
    const tubeT = tubeIndex / tubularSegments;
    const center = curve.getPointAt(tubeT);
    const taper = radiusStart + (radiusEnd - radiusStart) * Math.pow(tubeT, 0.8);
    const radius = taper * (1 + Math.sin(tubeT * Math.PI) * (options.bulge ?? 0.12));
    const normal = frames.normals[tubeIndex];
    const binormal = frames.binormals[tubeIndex];
    for (let radialIndex = 0; radialIndex <= radialSegments; radialIndex += 1) {
      const angle = (radialIndex / radialSegments) * Math.PI * 2;
      const offset = normal
        .clone()
        .multiplyScalar(Math.cos(angle) * radius)
        .add(binormal.clone().multiplyScalar(Math.sin(angle) * radius * (options.flatten ?? 1)));
      positions.push(center.x + offset.x, center.y + offset.y, center.z + offset.z);
    }
  }
  const ringStride = radialSegments + 1;
  for (let tubeIndex = 0; tubeIndex < tubularSegments; tubeIndex += 1) {
    for (let radialIndex = 0; radialIndex < radialSegments; radialIndex += 1) {
      const first = tubeIndex * ringStride + radialIndex;
      indices.push(first, first + 1, first + ringStride, first + 1, first + ringStride + 1, first + ringStride);
    }
  }
  // Pointed tip cap.
  const tipCenter = curve.getPointAt(1);
  const tipIndex = positions.length / 3;
  positions.push(tipCenter.x, tipCenter.y, tipCenter.z);
  const lastRing = tubularSegments * ringStride;
  for (let radialIndex = 0; radialIndex < radialSegments; radialIndex += 1) {
    indices.push(tipIndex, lastRing + radialIndex + 1, lastRing + radialIndex);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    smoothMaterial(paletteKey, options.finish ?? 'sheen'),
  );
  mesh.castShadow = true;
  return mesh;
}

// Draped cloth ribbon along a curve (sash tails, lapel bands): width
// across the curve in the XY plane, gentle z wave so it never reads
// as a flat card. Double-sided smooth cloth.
function ribbonAlong(
  points: Array<[number, number, number]>,
  widthStart: number,
  widthEnd: number,
  paletteKey: PaletteKey,
  options: { finish?: MaterialFinish; wave?: number } = {},
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([pointX, pointY, pointZ]) => new THREE.Vector3(pointX, pointY, pointZ)),
  );
  const segments = 18;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let segmentIndex = 0; segmentIndex <= segments; segmentIndex += 1) {
    const segmentT = segmentIndex / segments;
    const center = curve.getPointAt(segmentT);
    const tangent = curve.getTangentAt(segmentT);
    const perpendicular = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const halfWidth = (widthStart + (widthEnd - widthStart) * segmentT) / 2;
    const waveZ = Math.sin(segmentT * Math.PI * 2.2) * (options.wave ?? 0.008);
    [-1, 1].forEach((sideSign) => {
      positions.push(
        center.x + perpendicular.x * halfWidth * sideSign,
        center.y + perpendicular.y * halfWidth * sideSign,
        center.z + waveZ * sideSign,
      );
    });
  }
  for (let segmentIndex = 0; segmentIndex < segments; segmentIndex += 1) {
    const first = segmentIndex * 2;
    indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    smoothSheetMaterial(paletteKey, options.finish ?? 'cloth'),
  );
  mesh.castShadow = true;
  return mesh;
}

// Deformed sphere: skull, deltoid, hair cap, palm, knot. The modifier
// receives the unit-sphere vertex and reshapes it before scaling.
function deformedSphere(
  radiusX: number,
  radiusY: number,
  radiusZ: number,
  paletteKey: PaletteKey,
  position: [number, number, number],
  options: {
    finish?: MaterialFinish;
    modifier?: (vertex: THREE.Vector3) => void;
  } = {},
): THREE.Mesh {
  const geometry = new THREE.SphereGeometry(1, 26, 20);
  const positions = geometry.getAttribute('position');
  for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex += 1) {
    const vertex = new THREE.Vector3(
      positions.getX(vertexIndex),
      positions.getY(vertexIndex),
      positions.getZ(vertexIndex),
    );
    options.modifier?.(vertex);
    positions.setXYZ(vertexIndex, vertex.x * radiusX, vertex.y * radiusY, vertex.z * radiusZ);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    smoothMaterial(paletteKey, options.finish ?? 'skin'),
  );
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  return mesh;
}

// Sculpted head: sphere deformed into a human skull — tapered jaw,
// flattened back, cheek planes, brow shelf. Smooth-shaded (base5).
function sculptedHead(): THREE.Mesh {
  return deformedSphere(0.112, 0.14, 0.118, 'skinPale', [0, 0, 0], {
    modifier: (vertex) => {
      if (vertex.y < -0.12) {
        const taper = 1 - (-vertex.y - 0.12) * 0.34;
        vertex.x *= taper;
        vertex.z *= 0.9 + taper * 0.1;
      }
      if (vertex.z < -0.35) vertex.z *= 0.9;
      if (vertex.y > 0.15 && vertex.y < 0.48 && vertex.z > 0.5) vertex.z *= 1.04;
      if (vertex.y > -0.4 && vertex.y < -0.02 && Math.abs(vertex.x) > 0.55) vertex.x *= 0.93;
      // Chin comes slightly forward so the beard has a jaw to sit on.
      if (vertex.y < -0.72 && vertex.z > 0) vertex.z *= 1.12;
    },
  });
}

// Broad human trunk (base5): ONE continuous skin surface, shoulder-
// to-shoulder chest (half-width 0.205 vs shoulder joints at ±0.278),
// pec lobes + sternum groove sculpted into the front, waist tapering
// into the sash. The robe shell wraps this; it never covers the chest
// with a competing cylinder again.
const TORSO_PROFILE: RingProfilePoint[] = [
  { y: 0.08, radiusX: 0.126, radiusZ: 0.082 },
  { y: 0.18, radiusX: 0.138, radiusZ: 0.088 },
  { y: 0.28, radiusX: 0.152, radiusZ: 0.096 },
  { y: 0.38, radiusX: 0.174, radiusZ: 0.104 },
  { y: 0.48, radiusX: 0.197, radiusZ: 0.112 },
  { y: 0.56, radiusX: 0.206, radiusZ: 0.115 },
  { y: 0.625, radiusX: 0.19, radiusZ: 0.106 },
  { y: 0.67, radiusX: 0.148, radiusZ: 0.09 },
  { y: 0.7, radiusX: 0.1, radiusZ: 0.072 },
  { y: 0.72, radiusX: 0.062, radiusZ: 0.056 },
];

function sculptedTorso(): THREE.Mesh {
  return ringMesh(TORSO_PROFILE, 'skinShadow', {
    finish: 'skin',
    segments: 36,
    capBottom: true,
    capTop: true,
    modifier: (vertex) => {
      // Pec mass: two soft lobes high on the front + sternum groove.
      if (vertex.z > 0.02 && vertex.y > 0.4 && vertex.y < 0.68) {
        const pecBand = Math.sin(((vertex.y - 0.4) / 0.28) * Math.PI);
        const pecLobe = Math.exp(-Math.pow((Math.abs(vertex.x) - 0.095) / 0.075, 2));
        vertex.z += pecLobe * pecBand * 0.03;
        vertex.z -= Math.exp(-Math.pow(vertex.x / 0.02, 2)) * pecBand * 0.005;
        // Under-pec shadow line where the chest meets the ribs.
        vertex.z -= Math.exp(-Math.pow((vertex.y - 0.432) / 0.022, 2)) * pecLobe * 0.017;
      }
      // Abdomen eases in; navel-height front stays soft, not a slab.
      if (vertex.z > 0 && vertex.y < 0.34) vertex.z *= 0.94;
      // Flatten the back so the robe/cape drape over a human back.
      if (vertex.z < 0) vertex.z *= 0.88;
    },
  });
}

// Robe shell: cloth wrapping back + sides of the trunk, open at the
// front in a WIDE V (opening half-angle grows from the sash point to
// ~58° at the chest, so most of both pecs show — target). The top
// edge dips on his left (+X) where the robe has slipped off the
// shoulder to the upper arm; his right shoulder stays covered.
function robeShell(): THREE.Mesh {
  const rows = 18;
  const columns = 44;
  const bottomY = 0.05;
  const radiusAtY = (targetY: number): { radiusX: number; radiusZ: number } => {
    for (let pointIndex = 0; pointIndex < TORSO_PROFILE.length - 1; pointIndex += 1) {
      const lower = TORSO_PROFILE[pointIndex];
      const upper = TORSO_PROFILE[pointIndex + 1];
      if (targetY >= lower.y && targetY <= upper.y) {
        const blend = (targetY - lower.y) / (upper.y - lower.y);
        return {
          radiusX: lower.radiusX + (upper.radiusX - lower.radiusX) * blend + 0.016,
          radiusZ: lower.radiusZ + (upper.radiusZ - lower.radiusZ) * blend + 0.014,
        };
      }
    }
    const last = TORSO_PROFILE[TORSO_PROFILE.length - 1];
    return { radiusX: last.radiusX + 0.016, radiusZ: last.radiusZ + 0.014 };
  };
  // V opening half-angle by height: closed at the sash, wide at chest.
  const openingAtY = (targetY: number): number => {
    const stops: Array<[number, number]> = [
      [0.05, 0.06], [0.2, 0.14], [0.34, 0.46], [0.47, 0.82], [0.58, 0.98], [0.7, 1.04],
    ];
    for (let stopIndex = 0; stopIndex < stops.length - 1; stopIndex += 1) {
      const [lowerY, lowerAngle] = stops[stopIndex];
      const [upperY, upperAngle] = stops[stopIndex + 1];
      if (targetY >= lowerY && targetY <= upperY) {
        const blend = (targetY - lowerY) / (upperY - lowerY);
        return lowerAngle + (upperAngle - lowerAngle) * blend;
      }
    }
    return 1.04;
  };
  // Top edge height by angle: left shoulder slipped low, right covered.
  const topAtTheta = (theta: number): number => {
    const leftDip = Math.exp(-Math.pow((theta - Math.PI / 2) / 0.62, 2)) * 0.27;
    const backDip = Math.exp(-Math.pow((theta - Math.PI) / 0.8, 2)) * 0.05;
    return 0.648 - leftDip - backDip;
  };
  const positions: number[] = [];
  const indices: number[] = [];
  for (let rowIndex = 0; rowIndex <= rows; rowIndex += 1) {
    const rowT = rowIndex / rows;
    for (let columnIndex = 0; columnIndex <= columns; columnIndex += 1) {
      const columnT = columnIndex / columns;
      // Two passes: theta depends on opening(y), y depends on top(theta).
      let theta = columnT * Math.PI * 2;
      let vertexY = bottomY;
      for (let pass = 0; pass < 2; pass += 1) {
        vertexY = bottomY + (topAtTheta(theta) - bottomY) * rowT;
        const opening = openingAtY(vertexY);
        theta = opening + columnT * (Math.PI * 2 - opening * 2);
      }
      const { radiusX, radiusZ } = radiusAtY(vertexY);
      const fold = 1 + Math.cos(theta * 9 + 0.6) * 0.012 * rowT;
      positions.push(
        Math.sin(theta) * radiusX * fold,
        vertexY,
        Math.cos(theta) * radiusZ * fold - 0.004,
      );
    }
  }
  const ringStride = columns + 1;
  for (let rowIndex = 0; rowIndex < rows; rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < columns; columnIndex += 1) {
      const first = rowIndex * ringStride + columnIndex;
      indices.push(first, first + 1, first + ringStride, first + 1, first + ringStride + 1, first + ringStride);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, smoothSheetMaterial('heroCloth', 'cloth'));
  mesh.castShadow = true;
  return mesh;
}

export function createHero(): HeroRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  group.add(contactShadow(0.55, 0.45)); // grounded, never floating

  // --- Base legs: wide baggy hakama to the ankles + geta sandals.
  // NO greave/boot armor here — that is the boots slot, equipped
  // separately over this base (modular standard). ---
  function buildLeg(sideSign: number): { hip: THREE.Group; knee: THREE.Group; ankle: THREE.Group } {
    // Wide flowing hakama (base5): pleated elliptical skirt-legs,
    // half-width ~0.19 each so the pair reads as one flowing garment
    // with a center fold, hems at the ankles, geta clear below.
    // Elliptical (deep fold shading front-to-back stays slim) so
    // boots/pants equipment still layers over it.
    const shin = groupAt([0, -0.55, 0]);
    const shinCloth = ringMesh(
      [
        { y: 0.1, radiusX: 0.172, radiusZ: 0.108 },
        { y: -0.08, radiusX: 0.172, radiusZ: 0.108 },
        { y: -0.26, radiusX: 0.178, radiusZ: 0.112 },
        { y: -0.4, radiusX: 0.176, radiusZ: 0.11 },
        { y: -0.455, radiusX: 0.184, radiusZ: 0.112 },
      ],
      'heroCloth',
      {
        sheet: true, segments: 30, pleatCount: 6, pleatAmp: 0.075, pleatPhase: sideSign * 0.4,
        modifier: (vertex, theta, rowT) => {
          // Flatten the inner face so the two legs read as separate
          // hakama legs with a dark center gap, not one skirt cone.
          const innerX = -vertex.x * sideSign;
          if (innerX > 0.09) vertex.x = -sideSign * (0.09 + (innerX - 0.09) * 0.32);
          // Uneven draped hem, not a straight cut.
          if (rowT > 0.75) vertex.y += Math.cos(theta * 3 + sideSign) * 0.014 * (rowT - 0.75) * 4;
        },
      },
    );
    shin.add(shinCloth);
    // Dark hem lining so the open hakama bottom never shows hollow.
    const hemLining = ball(0.168, 0.03, 0.1, 'clothBlack', [0, -0.44, 0], 'cloth', 20, 8, true);
    shin.add(hemLining);
    // Geta sandal on an ankle pivot: skin foot, wood sole, two teeth.
    const ankle = groupAt([0, -0.5, 0]);
    shin.add(ankle);
    const foot = deformedSphere(0.042, 0.03, 0.1, 'skinShadow', [0, -0.042, 0.038], {
      modifier: (vertex) => {
        if (vertex.y < -0.4) vertex.y = -0.4 - (vertex.y + 0.4) * 0.25; // flat sole
        if (vertex.z > 0.5) vertex.x *= 0.82; // toe taper
      },
    });
    ankle.add(foot);
    ankle.add(box(0.135, 0.026, 0.31, 'wood', [0, -0.082, 0.042], 'matte')); // sole
    ankle.add(box(0.105, 0.038, 0.032, 'woodDark', [0, -0.11, 0.105], 'matte')); // front tooth
    ankle.add(box(0.105, 0.038, 0.032, 'woodDark', [0, -0.11, -0.062], 'matte')); // back tooth
    [-1, 1].forEach((strapSide) => {
      const strap = box(0.022, 0.016, 0.14, 'leatherDark', [0.034 * strapSide, -0.03, 0.075], 'cloth');
      strap.rotation.y = 0.5 * strapSide;
      ankle.add(strap);
    });

    const hip = groupAt([0.14 * sideSign, 1.13, 0]);
    const thighCloth = ringMesh(
      [
        { y: 0.09, radiusX: 0.162, radiusZ: 0.104 },
        { y: -0.12, radiusX: 0.178, radiusZ: 0.11 },
        { y: -0.34, radiusX: 0.176, radiusZ: 0.11 },
        { y: -0.52, radiusX: 0.193, radiusZ: 0.117 },
        { y: -0.66, radiusX: 0.188, radiusZ: 0.114 },
      ],
      'heroCloth',
      {
        sheet: true, segments: 30, pleatCount: 6, pleatAmp: 0.075, pleatPhase: sideSign * 0.4,
        modifier: (vertex) => {
          const innerX = -vertex.x * sideSign;
          if (innerX > 0.09) vertex.x = -sideSign * (0.09 + (innerX - 0.09) * 0.32);
        },
      },
    );
    hip.add(thighCloth);
    // Front pleat fold lines down each hakama leg (target folds).
    [-0.075, 0.0, 0.075].forEach((foldX) => {
      hip.add(ribbonAlong(
        [[foldX, -0.02, 0.112], [foldX * 1.08, -0.3, 0.12], [foldX * 1.12, -0.56, 0.118]],
        0.016, 0.016, 'heroClothDark', { wave: 0.002 },
      ));
      shin.add(ribbonAlong(
        [[foldX * 1.12, -0.02, 0.118], [foldX * 1.15, -0.24, 0.122], [foldX * 1.12, -0.42, 0.116]],
        0.016, 0.016, 'heroClothDark', { wave: 0.002 },
      ));
    });
    hip.add(shin);
    // Heroic stance: feet planted apart.
    hip.rotation.z = -0.045 * sideSign;
    body.add(hip);
    return { hip, knee: shin, ankle };
  }
  const legRight = buildLeg(-1);
  const legLeft = buildLeg(1);

  // --- Torso (waist pivot so attacks can twist) ---
  const torso = groupAt([0, 1.15, 0]);
  body.add(torso);
  // Hakama waist flare: cloth from under the sash over the hip
  // joints into the wide legs — one flowing garment, no pelvis tube.
  const hakamaTop = ringMesh(
    [
      { y: -0.06, radiusX: 0.196, radiusZ: 0.122 },
      { y: 0.04, radiusX: 0.19, radiusZ: 0.118 },
      { y: 0.12, radiusX: 0.174, radiusZ: 0.108 },
      { y: 0.18, radiusX: 0.158, radiusZ: 0.1 },
    ],
    'heroCloth',
    { sheet: true, segments: 32, pleatCount: 9, pleatAmp: 0.04 },
  );
  torso.add(hakamaTop);
  // BASE torso (before armor): broad bare chest inside a wide-V open
  // robe (target). One sculpted skin trunk + robe shell wrapping the
  // back/sides + draped diagonal lapels. Chest armor equips over this.
  torso.add(sculptedTorso());
  torso.add(robeShell());
  // Trapezius: smooth skin slope from neck out to both shoulders so
  // head, neck, chest and deltoids read as one connected body.
  const trapezius = deformedSphere(0.17, 0.042, 0.088, 'skinShadow', [0, 0.622, -0.038], {
    modifier: (vertex) => {
      if (vertex.y < 0) vertex.y *= 0.5;
      if (vertex.z > 0.05) vertex.y *= 0.35; // no collar band across the throat
      vertex.y -= Math.abs(vertex.x) * 0.26; // slope down to shoulders
    },
  });
  torso.add(trapezius);
  // Collarbones: slim ridges tying sternum top to the shoulders.
  [-1, 1].forEach((sideSign) => {
    torso.add(tubeAlong(
      [
        [0.02 * sideSign, 0.626, 0.07],
        [0.1 * sideSign, 0.614, 0.074],
        [0.18 * sideSign, 0.592, 0.05],
      ],
      0.008, 0.007, 'skinShadow', { finish: 'skin', bulge: 0.03 },
    ));
  });
  // Lapels: draped diagonal cloth bands along the V edges — right
  // band from his covered shoulder down to the sash point, left band
  // crossing BELOW the bare left pec from the slipped sleeve. These
  // diagonals are what make the chest read broad and open.
  const lapelRight = ribbonAlong(
    [[-0.185, 0.64, 0.038], [-0.198, 0.555, 0.062], [-0.162, 0.42, 0.096], [-0.088, 0.285, 0.108], [-0.016, 0.178, 0.098]],
    0.078, 0.058, 'heroClothDark', { wave: 0.006 },
  );
  torso.add(lapelRight);
  const lapelLeft = ribbonAlong(
    [[0.238, 0.438, 0.045], [0.198, 0.372, 0.092], [0.128, 0.285, 0.11], [0.058, 0.215, 0.106], [0.014, 0.17, 0.096]],
    0.09, 0.06, 'heroClothDark', { wave: 0.006 },
  );
  torso.add(lapelLeft);
  // Lapel inner trim: a soft rolled edge catching light along the V.
  torso.add(tubeAlong(
    [[-0.152, 0.636, 0.058], [-0.164, 0.55, 0.086], [-0.13, 0.415, 0.11], [-0.058, 0.28, 0.114], [0.0, 0.182, 0.102]],
    0.013, 0.01, 'heroCloth', { finish: 'cloth', bulge: 0.04 },
  ));
  torso.add(tubeAlong(
    [[0.212, 0.452, 0.062], [0.172, 0.388, 0.104], [0.104, 0.3, 0.118], [0.038, 0.228, 0.112], [0.004, 0.175, 0.1]],
    0.013, 0.01, 'heroCloth', { finish: 'cloth', bulge: 0.04 },
  ));
  // Robe collar: rolled cloth arc wrapping the BACK and sides of
  // the neck base, open at the throat — frames the visible neck
  // instead of the robe swallowing it.
  torso.add(tubeAlong(
    [
      [-0.158, 0.638, 0.042],
      [-0.148, 0.652, -0.028],
      [-0.082, 0.666, -0.078],
      [0, 0.67, -0.09],
      [0.082, 0.66, -0.078],
      [0.148, 0.63, -0.028],
      [0.17, 0.592, 0.032],
    ],
    0.026, 0.02, 'heroClothDark', { finish: 'cloth', bulge: 0.05 },
  ));
  // Red sash (base identity, always worn): smooth double wrap + knot
  // + long draped tails down the front of the hakama (target).
  const sashBand = ringMesh(
    [
      { y: 0.075, radiusX: 0.172, radiusZ: 0.124 },
      { y: 0.12, radiusX: 0.178, radiusZ: 0.128 },
      { y: 0.165, radiusX: 0.172, radiusZ: 0.124 },
    ],
    'obiRed',
    { segments: 32, pleatCount: 11, pleatAmp: 0.016 },
  );
  torso.add(sashBand);
  const sashWrapTop = ringMesh(
    [
      { y: 0.158, radiusX: 0.166, radiusZ: 0.12 },
      { y: 0.188, radiusX: 0.162, radiusZ: 0.117 },
      { y: 0.208, radiusX: 0.154, radiusZ: 0.11 },
    ],
    'obiRedDark',
    { segments: 32, pleatCount: 11, pleatAmp: 0.014, pleatPhase: 0.5 },
  );
  torso.add(sashWrapTop);
  const sashKnot = deformedSphere(0.056, 0.034, 0.03, 'obiRed', [-0.092, 0.128, 0.12], {
    finish: 'cloth',
  });
  sashKnot.rotation.z = 0.35;
  torso.add(sashKnot);
  torso.add(ribbonAlong(
    [[-0.108, 0.13, 0.128], [-0.128, -0.12, 0.14], [-0.118, -0.38, 0.132], [-0.124, -0.56, 0.124]],
    0.072, 0.056, 'obiRed', { wave: 0.012 },
  ));
  torso.add(ribbonAlong(
    [[-0.032, 0.125, 0.138], [-0.014, -0.16, 0.15], [-0.026, -0.42, 0.142], [-0.016, -0.62, 0.132]],
    0.06, 0.048, 'obiRedDark', { wave: 0.012 },
  ));
  torso.add(ribbonAlong(
    [[0.158, 0.115, 0.082], [0.205, -0.14, 0.062], [0.225, -0.4, 0.038], [0.232, -0.58, 0.02]],
    0.058, 0.044, 'obiRed', { wave: 0.01 },
  ));
  // Scabbard (saya) at his left hip (+X: he faces +Z), tip trailing
  // back and out — mouth forward at the belt like a worn katana.
  const scabbard = groupAt([0.265, 0.02, -0.01]);
  const scabbardBody = cylinder(0.028, 0.022, 0.78, 14, 'leatherDark', [0, -0.3, 0], 'matte', true);
  scabbard.add(scabbardBody);
  scabbard.add(cylinder(0.036, 0.036, 0.05, 14, 'ironDark', [0, 0.1, 0], 'metal', true));
  scabbard.add(cone(0.024, 0.09, 10, 'steelDark', [0, -0.72, 0], 'metal'));
  scabbard.rotation.z = 0.52;
  scabbard.rotation.x = 0.25;
  torso.add(scabbard);

  const chestAttach = groupAt([0, 0.34, 0]);
  torso.add(chestAttach);
  const backAttach = groupAt([0, 0.54, -0.15]);
  torso.add(backAttach);

  // --- Head: clean readable shapes only (Hoang: easy on the eyes,
  // not micro-detail). Warm skin, black hair/beard, one beard mass,
  // swept hair cap with a clear hairline, simple topknot. ---
  const headGroup = groupAt([0, 0.688, 0]);
  headGroup.scale.setScalar(1.07); // head reads at target proportion
  torso.add(headGroup);
  // Neck: VISIBLE column from trapezius/collar (torso y ~0.63) up
  // to the jaw/beard (torso y ~0.75) — head raised so ~0.12 of neck
  // shows. Bottom ring stays buried in the chest so head turns
  // never open a gap; throat slightly forward, narrower than jaw.
  const neck = ringMesh(
    [
      { y: -0.15, radiusX: 0.078, radiusZ: 0.068, centerZ: -0.006 },
      { y: -0.08, radiusX: 0.066, radiusZ: 0.06, centerZ: 0.0 },
      { y: -0.02, radiusX: 0.058, radiusZ: 0.055, centerZ: 0.006 },
      { y: 0.04, radiusX: 0.056, radiusZ: 0.054, centerZ: 0.008 },
      { y: 0.1, radiusX: 0.062, radiusZ: 0.058, centerZ: 0.004 },
    ],
    'skinPale',
    { finish: 'skin', segments: 24 },
  );
  headGroup.add(neck);
  const headCenterY = 0.19;
  const skull = sculptedHead();
  skull.position.set(0, headCenterY, 0);
  headGroup.add(skull);
  // Face (target): warm lit skin, shadow falls on the EYES only from
  // the fringe above — nose, mouth and beard stay readable.
  [-1, 1].forEach((sideSign) => {
    const eye = box(0.034, 0.009, 0.012, 'hairBlack', [0.042 * sideSign, headCenterY + 0.018, 0.11]);
    eye.rotation.z = -0.07 * sideSign;
    headGroup.add(eye);
    // Brow ridge shadow under the fringe.
    const brow = tubeAlong(
      [
        [0.016 * sideSign, headCenterY + 0.042, 0.112],
        [0.045 * sideSign, headCenterY + 0.048, 0.11],
        [0.072 * sideSign, headCenterY + 0.04, 0.098],
      ],
      0.009, 0.007, 'skinShadow', { finish: 'skin', bulge: 0.03 },
    );
    headGroup.add(brow);
    const ear = deformedSphere(0.016, 0.032, 0.024, 'skinShadow',
      [0.104 * sideSign, headCenterY - 0.012, -0.01]);
    headGroup.add(ear);
  });
  // Nose: smooth bridge-to-tip wedge protruding enough to read from
  // front three-quarter and in profile.
  const nose = deformedSphere(0.021, 0.042, 0.032, 'skinPale', [0, headCenterY - 0.032, 0.108], {
    modifier: (vertex) => {
      if (vertex.y > 0.3) vertex.z *= 0.55; // bridge narrows into brow
      if (vertex.y < -0.55) vertex.x *= 1.35; // nostril base widens
    },
  });
  nose.rotation.x = 0.16;
  headGroup.add(nose);
  // Mouth: one clear dark line below the mustache.
  const mouth = box(0.038, 0.009, 0.014, 'leatherDark', [0, headCenterY - 0.082, 0.114], 'matte');
  headGroup.add(mouth);
  // Beard: smooth shaped mass hugging the jaw (target) — ring profile
  // around the jaw whose top edge dips below the mouth at the front
  // and rises to the sideburns at the sides. No flat plate.
  const beard = ringMesh(
    [
      // Ascending profile (ringMesh winding): descending inverted
      // the normals and the beard was backface-culled invisible.
      { y: headCenterY - 0.175, radiusX: 0.026, radiusZ: 0.04, centerZ: 0.02 },
      { y: headCenterY - 0.158, radiusX: 0.068, radiusZ: 0.078, centerZ: 0.018 },
      { y: headCenterY - 0.13, radiusX: 0.103, radiusZ: 0.108, centerZ: 0.014 },
      { y: headCenterY - 0.09, radiusX: 0.117, radiusZ: 0.119, centerZ: 0.006 },
      { y: headCenterY - 0.042, radiusX: 0.12, radiusZ: 0.122, centerZ: -0.004 },
    ],
    'hairBlack',
    {
      finish: 'sheen',
      segments: 28,
      capBottom: true,
      modifier: (vertex, theta) => {
        // Front-center dip: top edge drops under the mouth, sides
        // stay high at the sideburns.
        const frontness = Math.max(0, Math.cos(theta));
        const topness = Math.max(0, (vertex.y - (headCenterY - 0.1)) / 0.055);
        vertex.y -= frontness * frontness * topness * 0.052;
      },
    },
  );
  headGroup.add(beard);
  // Mustache: two angled tapered halves, mouth line stays open.
  [-1, 1].forEach((sideSign) => {
    headGroup.add(tubeAlong(
      [
        [0.004 * sideSign, headCenterY - 0.066, 0.12],
        [0.028 * sideSign, headCenterY - 0.07, 0.116],
        [0.052 * sideSign, headCenterY - 0.082, 0.104],
      ],
      0.011, 0.006, 'hairBlack', { flatten: 0.7, bulge: 0.05 },
    ));
  });
  // Hair cap: smooth swept-back mass over the crown, hairline carried
  // by the fringe — no boxy band, no slab at the back.
  const hairCap = deformedSphere(0.12, 0.128, 0.126, 'hairBlack',
    [0, headCenterY + 0.052, -0.03], {
      finish: 'sheen',
      modifier: (vertex) => {
        // Front lower edge tucks in so the forehead/fringe show.
        if (vertex.z > 0.25 && vertex.y < 0.1) {
          vertex.z *= 0.82;
          vertex.y += 0.12;
        }
        // Back hair falls longer toward the nape.
        if (vertex.z < -0.4 && vertex.y < 0) vertex.y *= 1.35;
      },
    });
  hairCap.rotation.x = -0.14;
  headGroup.add(hairCap);
  // Fringe: thick tapered strands sweeping across the forehead, tips
  // at eye level — the shadow over his eyes in the target. Tubes, not
  // cards, so they shade like hair mass from every angle.
  const fringeStrands: Array<[number, number, number, number]> = [
    // [rootX, tipY offset, sweepX, radius]
    [-0.08, 0.02, 0.042, 0.027],
    [-0.05, -0.002, 0.06, 0.033],
    [-0.018, -0.012, 0.072, 0.035],
    [0.016, -0.008, 0.074, 0.033],
    [0.048, 0.008, 0.064, 0.028],
    [0.078, 0.03, 0.05, 0.022],
  ];
  fringeStrands.forEach(([rootX, tipYOffset, sweepX, strandRadius], strandIndex) => {
    headGroup.add(tubeAlong(
      [
        [rootX, headCenterY + 0.148, 0.062],
        [rootX + sweepX * 0.45, headCenterY + 0.105, 0.102],
        [rootX + sweepX, headCenterY + tipYOffset, 0.112],
      ],
      strandRadius, 0.004,
      strandIndex % 2 === 0 ? 'hairBlack' : 'heroClothDark',
      { flatten: 0.62, bulge: 0.18 },
    ));
  });
  // Side locks: tapered strands framing the face to the jaw.
  [-1, 1].forEach((sideSign) => {
    headGroup.add(tubeAlong(
      [
        [0.102 * sideSign, headCenterY + 0.085, 0.028],
        [0.114 * sideSign, headCenterY - 0.04, 0.042],
        [0.108 * sideSign, headCenterY - 0.135, 0.055],
      ],
      0.029, 0.004, 'hairBlack', { flatten: 0.72, bulge: 0.15 },
    ));
    headGroup.add(tubeAlong(
      [
        [0.108 * sideSign, headCenterY + 0.06, -0.02],
        [0.12 * sideSign, headCenterY - 0.06, -0.008],
        [0.116 * sideSign, headCenterY - 0.115, 0.004],
      ],
      0.021, 0.003, 'heroClothDark', { flatten: 0.72, bulge: 0.15 },
    ));
  });
  // High ponytail (target, base5): a THICK DIAGONAL mass flowing
  // back and over his left side — merged tapered tubes arcing out of
  // the red tie, bundle narrower than the shoulders, tips separating
  // at waist height. NOT the base4 vertical curtain: flow stays in
  // +X/-Z diagonal and sway groups keep their lag animation.
  const topknot = groupAt([0.02, headCenterY + 0.15, -0.052]);
  const knotMass = deformedSphere(0.056, 0.072, 0.06, 'hairBlack', [0, 0.028, -0.012], {
    finish: 'sheen',
    modifier: (vertex) => {
      vertex.x += Math.max(0, vertex.y) * 0.35; // mass leans into the flow
    },
  });
  topknot.add(knotMass);
  const tie = torus(0.046, 0.016, 'obiRed', [0.012, 0.052, -0.026], 'cloth', Math.PI * 2, true);
  tie.rotation.set(Math.PI / 2 - 0.55, 0, -0.35);
  topknot.add(tie);
  const ponytailStrandGroups: THREE.Group[] = [];
  for (let layerIndex = 0; layerIndex < 3; layerIndex += 1) {
    const strandGroup = groupAt([0.01, 0.05, -0.025]);
    ponytailStrandGroups.push(strandGroup);
    topknot.add(strandGroup);
  }
  // Core mass first: one thick merged body of hair; strands ride on
  // it and only separate toward the tips (target), never dreadlocks.
  const ponytailCore = tubeAlong(
    [
      [0, 0.01, -0.03],
      [0.12, 0.09, -0.1],
      [0.26, 0.06, -0.15],
      [0.36, -0.12, -0.165],
      [0.4, -0.42, -0.15],
      [0.39, -0.74, -0.12],
      [0.36, -0.92, -0.1],
    ],
    0.098, 0.006, 'hairBlack',
    { finish: 'cloth', flatten: 0.8, bulge: 0.1, tubularSegments: 28, radialSegments: 16 },
  );
  ponytailStrandGroups[0].add(ponytailCore);
  // [rootOffsetX, rootOffsetZ, reachX, dropY, radius, layer]
  const ponytailStrands: Array<[number, number, number, number, number, number]> = [
    [-0.014, -0.045, 0.33, 0.96, 0.064, 0],
    [0.024, -0.04, 0.41, 0.85, 0.06, 0],
    [0.008, -0.01, 0.37, 0.9, 0.066, 1],
    [-0.02, -0.006, 0.3, 0.92, 0.056, 1],
    [0.034, -0.014, 0.43, 0.77, 0.052, 1],
    [0.014, 0.012, 0.35, 0.83, 0.054, 2],
    [-0.005, 0.015, 0.28, 0.87, 0.047, 2],
    [0.044, 0.0, 0.45, 0.67, 0.04, 2],
  ];
  ponytailStrands.forEach(([rootX, rootZ, reachX, dropY, strandRadius, layerIndex], strandIndex) => {
    const strand = tubeAlong(
      [
        [rootX, 0, rootZ],
        [rootX + reachX * 0.22, 0.07, rootZ - 0.07],
        [rootX + reachX * 0.58, 0.03, rootZ - 0.125],
        [rootX + reachX * 0.88, -dropY * 0.34, rootZ - 0.145],
        [rootX + reachX, -dropY * 0.68, rootZ - 0.125],
        [rootX + reachX * 0.96, -dropY, rootZ - 0.095],
      ],
      strandRadius, 0.004,
      strandIndex % 2 === 1 ? 'heroClothDark' : 'hairBlack',
      { finish: 'cloth', flatten: 0.74, bulge: 0.16, tubularSegments: 26 },
    );
    ponytailStrandGroups[layerIndex].add(strand);
  });
  headGroup.add(topknot);

  const headAttach = groupAt([0, headCenterY, 0]);
  headGroup.add(headAttach);

  // --- Base arms: BOTH arms visible (target). Right arm in a wide
  // 3/4 robe sleeve, left shoulder bare with the robe slipped to the
  // upper arm, skin forearms/hands. Bracers = gloves slot. ---
  function buildArm(sideSign: number): { shoulder: THREE.Group; elbow: THREE.Group; hand: THREE.Group } {
    const hand = groupAt([0, -0.36, 0]);
    const elbow = groupAt([0, -0.37, 0]);
    // Forearm: thick smooth taper — elbow, forearm bulge just below
    // it, narrow wrist. Human proportions, not a stick (base5).
    elbow.add(limb(0.058, 0.037, 0.4, 'skinPale', [0, -0.175, 0], 'skin', 0.3, true));
    // Hand: smooth palm + thicker fingers curled around the grip.
    const palm = deformedSphere(0.047, 0.072, 0.052, 'skinPale', [0, -0.398, 0.006], {
      modifier: (vertex) => {
        if (vertex.y < -0.4) vertex.x *= 0.85;
      },
    });
    elbow.add(palm);
    [-0.029, -0.01, 0.01, 0.029].forEach((fingerX) => {
      const finger = limb(0.011, 0.0085, 0.09, 'skinPale', [fingerX, -0.442, 0.04], 'skin', 0.05, true);
      finger.rotation.x = 1.15; // curled around the grip
      elbow.add(finger);
    });
    const thumb = limb(0.0145, 0.011, 0.074, 'skinPale', [0.042 * sideSign, -0.415, 0.037], 'skin', 0.05, true);
    thumb.rotation.set(0.9, 0, -0.5 * sideSign);
    elbow.add(thumb);
    elbow.add(hand);

    const shoulder = groupAt([0.278 * sideSign, 0.515, 0]); // human shoulder line, clear of armor
    // Upper arm: deltoid mass flowing into a thick tapered arm —
    // one continuous muscle read, no ball joint (base5).
    shoulder.add(limb(0.082, 0.054, 0.42, 'skinPale', [0, -0.185, 0], 'skin', 0.26, true));
    const deltoid = deformedSphere(0.08, 0.14, 0.084, 'skinPale',
      [-0.016 * sideSign, -0.088, 0], {
        modifier: (vertex) => {
          // Teardrop: full at the shoulder cap, tapering into the arm.
          if (vertex.y < 0) {
            vertex.x *= 1 + vertex.y * 0.32;
            vertex.z *= 1 + vertex.y * 0.26;
          }
          if (vertex.y > 0.4) vertex.y *= 0.68; // flattened cap under robe/armor
        },
      });
    deltoid.rotation.z = 0.16 * sideSign;
    shoulder.add(deltoid);
    if (sideSign < 0) {
      // Right arm: wide 3/4 robe sleeve flaring to a broad hem at
      // the elbow, forearm emerging bare (target).
      const sleeve = ringMesh(
        [
          { y: 0.055, radiusX: 0.112, radiusZ: 0.096, centerX: -0.02 },
          { y: -0.1, radiusX: 0.112, radiusZ: 0.096, centerX: -0.018 },
          { y: -0.22, radiusX: 0.13, radiusZ: 0.108, centerX: -0.026 },
          { y: -0.33, radiusX: 0.152, radiusZ: 0.124, centerX: -0.036 },
          { y: -0.372, radiusX: 0.159, radiusZ: 0.129, centerX: -0.04 },
        ],
        'heroCloth',
        {
          sheet: true, segments: 28, pleatCount: 8, pleatAmp: 0.06,
          modifier: (vertex, theta, rowT) => {
            if (rowT > 0.7) vertex.y += Math.cos(theta * 2 + 0.8) * 0.016 * (rowT - 0.7) * 3.3;
          },
        },
      );
      shoulder.add(sleeve);
      const sleeveHem = torus(0.152, 0.013, 'heroClothDark', [-0.04, -0.37, 0], 'cloth', Math.PI * 2, true);
      sleeveHem.rotation.x = Math.PI / 2;
      sleeveHem.scale.set(1, 0.83, 1);
      shoulder.add(sleeveHem);
    } else {
      // Left arm: robe slipped off the bare shoulder, bunched cloth
      // around the upper arm with fold rings (target).
      const slipped = ringMesh(
        [
          { y: -0.17, radiusX: 0.102, radiusZ: 0.09, centerX: 0.016 },
          { y: -0.24, radiusX: 0.118, radiusZ: 0.102, centerX: 0.022 },
          { y: -0.31, radiusX: 0.134, radiusZ: 0.112, centerX: 0.028 },
          { y: -0.348, radiusX: 0.14, radiusZ: 0.116, centerX: 0.032 },
        ],
        'heroCloth',
        { sheet: true, segments: 28, pleatCount: 8, pleatAmp: 0.035 },
      );
      slipped.rotation.z = 0.07;
      shoulder.add(slipped);
      const bunchFold = torus(0.106, 0.014, 'heroClothDark',
        [0.02, -0.215, 0], 'cloth', Math.PI * 2, true);
      bunchFold.rotation.x = Math.PI / 2;
      bunchFold.scale.set(1, 0.87, 1);
      shoulder.add(bunchFold);
      const slippedHem = torus(0.134, 0.013, 'heroClothDark', [0.032, -0.345, 0], 'cloth', Math.PI * 2, true);
      slippedHem.rotation.x = Math.PI / 2;
      slippedHem.scale.set(1, 0.84, 1);
      shoulder.add(slippedHem);
    }
    shoulder.add(elbow);
    torso.add(shoulder);
    return { shoulder, elbow, hand };
  }
  const armRight = buildArm(-1);
  const armLeft = buildArm(1);

  // Pre-rotate hand attach points per the conventions above.
  armRight.hand.rotation.x = Math.PI / 2;
  // Spin around the blade axis so the cutting edge (+X local) faces
  // UP in guard, not across the body — edge-up chudan grip.
  armRight.hand.rotation.y = Math.PI / 2;
  armLeft.hand.rotation.y = Math.PI / 2;

  // Limb slots (legs/boots/gloves) have no single attach point:
  // their models declare userData.attachParts per joint (pieces.ts)
  // and equip() distributes them. Dummy groups keep the record full.
  const attachPoints: Record<EquipmentSlot, THREE.Group> = {
    rightHand: armRight.hand,
    leftHand: armLeft.hand,
    head: headAttach,
    chest: chestAttach,
    legs: groupAt([0, 0, 0]),
    boots: groupAt([0, 0, 0]),
    gloves: groupAt([0, 0, 0]),
    back: backAttach,
  };
  const heroJoints: Record<string, THREE.Group> = {
    hipRight: legRight.hip, hipLeft: legLeft.hip,
    kneeRight: legRight.knee, kneeLeft: legLeft.knee,
    ankleRight: legRight.ankle, ankleLeft: legLeft.ankle,
    elbowRight: armRight.elbow, elbowLeft: armLeft.elbow,
  };
  const equipped: Partial<Record<EquipmentSlot, THREE.Object3D>> = {};

  let animationState: HeroAnimationState = 'idle';
  let sprinting = false;
  let targetMoveSpeed = 0;
  let locomotionSpeed = 0;
  let locomotionAcceleration = 0;
  // Captured pose at an action's start; the first ~0.15s crossfades
  // from it into anticipation so combos never snap between poses.
  let poseBlendFrom: {
    rotations: THREE.Euler[];
    bodyPosition: THREE.Vector3;
    elapsedSeconds: number;
    durationSeconds: number;
  } | null = null;
  let blocking = false;
  let dodgeElapsedSeconds = Number.POSITIVE_INFINITY;
  let deflectElapsedSeconds = Number.POSITIVE_INFINITY;
  let deflectChainPose = 1;
  let hitElapsedSeconds = Number.POSITIVE_INFINITY;
  let hitHeavy = false;
  let staggerElapsedSeconds = Number.POSITIVE_INFINITY;
  let knockdownElapsedSeconds = Number.POSITIVE_INFINITY;
  let deathElapsedSeconds = Number.POSITIVE_INFINITY;
  let potionElapsedSeconds = Number.POSITIVE_INFINITY;
  let interactElapsedSeconds = Number.POSITIVE_INFINITY;
  let victoryElapsedSeconds = Number.POSITIVE_INFINITY;
  let comboMove: { style: ComboAnimId; elapsedSeconds: number } | null = null;
  let elapsedSeconds = 0;
  let walkPhase = 0;
  let attackElapsedSeconds = Number.POSITIVE_INFINITY;
  let comboStep = 0;
  let comboWindowExpiresAt = 0;
  let activeSkill: { id: HeroSkillId; elapsedSeconds: number; durationSeconds: number } | null =
    null;
  // Hold-to-charge heavy attack state.
  let charging = false;
  let chargeElapsedSeconds = 0;
  let heavyElapsedSeconds = Number.POSITIVE_INFINITY;
  let heavyChargeFraction = 0;
  let activeFinisher: {
    style: FinisherAnimStyle;
    elapsedSeconds: number;
    durationSeconds: number;
  } | null = null;
  // Previous transform for cape cloth motion (velocity + turn rate).
  const previousGroupPosition = new THREE.Vector3();
  let previousGroupRotationY = 0;
  let hasPreviousTransform = false;

  // Whirlwind vortex: translucent wind ribbons + orbiting speed
  // streaks, leaves and dust — no flat ring (Hoang: green circle
  // was not satisfying). Animated deterministically from spin
  // progress in poseSkill.
  const whirlwindRing = new THREE.Group();
  const windRibbonMaterial = new THREE.MeshBasicMaterial({
    color: 0xa8dcc4, transparent: true, opacity: 0.16,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  for (let ribbonIndex = 0; ribbonIndex < 3; ribbonIndex += 1) {
    const ribbon = new THREE.Mesh(
      new THREE.TorusGeometry(1.05 + ribbonIndex * 0.28, 0.011 - ribbonIndex * 0.002, 5, 56, Math.PI * 1.35),
      windRibbonMaterial,
    );
    ribbon.rotation.x = Math.PI / 2 + (ribbonIndex - 1) * 0.22;
    ribbon.position.y = 0.45 + ribbonIndex * 0.5;
    ribbon.userData.orbitPhase = ribbonIndex * 2.1;
    ribbon.userData.orbitSpeed = 1.6 - ribbonIndex * 0.25;
    whirlwindRing.add(ribbon);
  }
  const streakMaterial = new THREE.MeshBasicMaterial({
    color: 0xc4e8d4, transparent: true, opacity: 0.34,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const leafMaterials = [0x4d7c3a, 0x6d9c46, 0x8a6b35].map((colorHex) =>
    new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }));
  const dustMaterial = new THREE.MeshBasicMaterial({
    color: 0xcbb98f, transparent: true, opacity: 0.22, depthWrite: false,
  });
  const windOrbiters: THREE.Mesh[] = [];
  for (let index = 0; index < 26; index += 1) {
    const streak = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.006, 0.018), streakMaterial);
    streak.userData = {
      angle: (index / 26) * Math.PI * 2,
      radius: 0.85 + (index % 5) * 0.24,
      height: 0.25 + (index % 7) * 0.24,
      speed: 2.6 + (index % 4) * 0.35,
      bob: index * 1.7,
    };
    windOrbiters.push(streak);
    whirlwindRing.add(streak);
  }
  for (let index = 0; index < 18; index += 1) {
    const leaf = new THREE.Mesh(
      new THREE.PlaneGeometry(0.09, 0.055), leafMaterials[index % leafMaterials.length],
    );
    leaf.userData = {
      angle: (index / 18) * Math.PI * 2 + 0.4,
      radius: 0.7 + (index % 4) * 0.3,
      height: 0.2 + (index % 6) * 0.3,
      speed: 2.1 + (index % 3) * 0.4,
      bob: index * 2.3,
      leaf: true,
    };
    windOrbiters.push(leaf);
    whirlwindRing.add(leaf);
  }
  for (let index = 0; index < 24; index += 1) {
    const dust = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), dustMaterial);
    dust.userData = {
      angle: (index / 24) * Math.PI * 2 + 0.2,
      radius: 0.55 + (index % 6) * 0.22,
      height: 0.12 + (index % 5) * 0.22,
      speed: 3 + (index % 4) * 0.4,
      bob: index * 1.3,
    };
    windOrbiters.push(dust);
    whirlwindRing.add(dust);
  }
  whirlwindRing.visible = false;
  group.add(whirlwindRing);
  // Whirlwind A (Hoang's pick): sword leaves the hand and orbits the
  // hero inside the vortex, then returns to the grip.
  const orbitSword = new THREE.Group();
  orbitSword.visible = false;
  group.add(orbitSword);
  let orbitSwordBuilt = false;
  function setOrbitSword(active: boolean): void {
    const heldSword = equipped.rightHand;
    if (active && !orbitSwordBuilt && heldSword) {
      orbitSword.clear();
      orbitSword.add(heldSword.clone(true));
      orbitSwordBuilt = true;
    }
    orbitSword.visible = active && orbitSwordBuilt;
    if (heldSword) heldSword.visible = !orbitSword.visible;
    if (!active) orbitSwordBuilt = false;
  }
  const slamRing = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.028, 5, 28),
    emissiveMaterial('emberOrange', 1.6),
  );
  slamRing.rotation.x = Math.PI / 2;
  slamRing.position.y = 0.06;
  slamRing.visible = false;
  group.add(slamRing);
  // Charge glow: ember ring at the feet that grows + brightens as the
  // heavy attack charges, so hold strength reads at a glance.
  const chargeRingMaterial = emissiveMaterial('emberOrange', 1.2);
  const chargeRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.03, 5, 28),
    chargeRingMaterial,
  );
  chargeRing.rotation.x = Math.PI / 2;
  chargeRing.position.y = 0.05;
  chargeRing.visible = false;
  group.add(chargeRing);
  // Slash trail arc: shape/color/angle set per combo branch so each
  // move reads differently (data/combos.ts trailColorHex).
  const comboTrailMaterial = new THREE.MeshBasicMaterial({
    color: 0xdfe8dd,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const comboTrail = new THREE.Mesh(
    new THREE.TorusGeometry(1.18, 0.045, 5, 26, Math.PI * 1.15),
    comboTrailMaterial,
  );
  comboTrail.position.y = 1.18;
  comboTrail.visible = false;
  group.add(comboTrail);

  function equip(slot: EquipmentSlot, model: THREE.Object3D | null): void {
    const attachPoint = attachPoints[slot];
    const previous = equipped[slot];
    if (previous) {
      const previousParts = previous.userData.attachParts as
        | Record<string, THREE.Object3D> | undefined;
      if (previousParts) {
        Object.entries(previousParts).forEach(([jointName, part]) => {
          heroJoints[jointName]?.remove(part);
        });
      } else {
        attachPoint.remove(previous);
      }
      delete equipped[slot];
    }
    if (model) {
      const parts = model.userData.attachParts as
        | Record<string, THREE.Object3D> | undefined;
      if (parts) {
        Object.entries(parts).forEach(([jointName, part]) => {
          heroJoints[jointName]?.add(part);
        });
      } else {
        attachPoint.add(model);
      }
      equipped[slot] = model;
    }
  }

  function setMoving(moving: boolean, running = false, nextSprinting = false): void {
    // Compatibility for intro/screenshot harness: map the old
    // discrete states onto the continuous speed anchors.
    setMoveSpeed(moving ? (nextSprinting ? 7.2 : running ? 4.2 : 1.8) : 0, nextSprinting);
  }

  function setMoveSpeed(speedMetersPerSecond: number, nextSprinting = false): void {
    sprinting = nextSprinting;
    targetMoveSpeed = Math.max(0, speedMetersPerSecond);
    if (animationState !== 'attack') {
      animationState =
        targetMoveSpeed < 0.15 ? 'idle' : targetMoveSpeed < 3 ? 'walk' : 'run';
    }
  }

  function capturePoseBlend(durationSeconds: number): void {
    if (smoothJoints.length === 0) return;
    poseBlendFrom = {
      rotations: smoothJoints.map((joint) => joint.rotation.clone()),
      bodyPosition: body.position.clone(),
      elapsedSeconds: 0,
      durationSeconds,
    };
  }

  function playDodge(): boolean {
    if (dodgeElapsedSeconds < 0.34 || deathElapsedSeconds < 10) return false;
    dodgeElapsedSeconds = 0;
    charging = false;
    chargeRing.visible = false;
    return true;
  }
  function setBlocking(nextBlocking: boolean): void {
    blocking = nextBlocking;
  }
  function playDeflect(chain: number): void {
    deflectElapsedSeconds = 0;
    deflectChainPose = chain;
  }
  function playHit(heavy: boolean): void {
    hitElapsedSeconds = 0;
    hitHeavy = heavy;
  }
  function playStagger(): void {
    staggerElapsedSeconds = 0;
  }
  function playKnockdown(): void {
    knockdownElapsedSeconds = 0;
  }
  function playDeath(): void {
    deathElapsedSeconds = 0;
  }
  function playPotion(): void {
    potionElapsedSeconds = 0;
  }
  function playInteract(): void {
    interactElapsedSeconds = 0;
  }
  function playVictory(): void {
    victoryElapsedSeconds = 0;
  }
  function revive(): void {
    deathElapsedSeconds = Number.POSITIVE_INFINITY;
    knockdownElapsedSeconds = Number.POSITIVE_INFINITY;
    staggerElapsedSeconds = Number.POSITIVE_INFINITY;
    hitElapsedSeconds = Number.POSITIVE_INFINITY;
    blocking = false;
    comboMove = null;
    body.rotation.x = 0;
    body.position.y = 0;
  }
  function playComboMove(style: ComboAnimId, trailColorHex = 0xdfe8dd): boolean {
    if (activeSkill || charging || deathElapsedSeconds < 10) return false;
    capturePoseBlend(0.16);
    comboMove = { style, elapsedSeconds: 0 };
    comboTrailMaterial.color.setHex(trailColorHex);
    animationState = 'attack';
    return true;
  }

  function playAttack(): number {
    if (activeSkill || charging || heavyElapsedSeconds < HEAVY_DURATION_SECONDS) {
      return comboStep;
    }
    // Chain combo steps if pressed again inside the combo window.
    comboStep = elapsedSeconds < comboWindowExpiresAt ? (comboStep + 1) % 3 : 0;
    capturePoseBlend(0.14);
    attackElapsedSeconds = 0;
    animationState = 'attack';
    return comboStep;
  }

  function beginCharge(): boolean {
    if (activeSkill || charging || heavyElapsedSeconds < HEAVY_DURATION_SECONDS) {
      return false;
    }
    capturePoseBlend(0.14);
    charging = true;
    chargeElapsedSeconds = 0;
    animationState = 'attack';
    chargeRing.visible = true;
    return true;
  }

  function releaseHeavy(chargeFraction: number): boolean {
    if (!charging) {
      return false;
    }
    charging = false;
    chargeRing.visible = false;
    heavyChargeFraction = Math.max(0, Math.min(1, chargeFraction));
    capturePoseBlend(0.1);
    heavyElapsedSeconds = 0;
    animationState = 'attack';
    return true;
  }

  function cancelCharge(): void {
    charging = false;
    chargeRing.visible = false;
    if (animationState === 'attack' && !activeSkill) {
      animationState = 'idle';
    }
  }

  function isCharging(): boolean {
    return charging;
  }

  function playSkill(skillId: HeroSkillId): boolean {
    if (
      activeSkill ||
      charging ||
      attackElapsedSeconds < ATTACK_DURATION_SECONDS ||
      heavyElapsedSeconds < HEAVY_DURATION_SECONDS
    ) {
      return false;
    }
    capturePoseBlend(0.18);
    activeSkill = {
      id: skillId,
      elapsedSeconds: 0,
      durationSeconds: SKILL_DURATIONS[skillId],
    };
    animationState = 'attack';
    return true;
  }

  function playFinisher(style: FinisherAnimStyle, durationSeconds: number): boolean {
    if (activeFinisher) {
      return false;
    }
    charging = false;
    chargeRing.visible = false;
    capturePoseBlend(0.2);
    activeFinisher = { style, elapsedSeconds: 0, durationSeconds };
    animationState = 'attack';
    return true;
  }

  function isBusy(): boolean {
    return (
      comboMove !== null ||
      dodgeElapsedSeconds < 0.34 ||
      staggerElapsedSeconds < 1.5 ||
      knockdownElapsedSeconds < 1.3 ||
      deathElapsedSeconds < 10 ||
      activeSkill !== null ||
      activeFinisher !== null ||
      charging ||
      attackElapsedSeconds < ATTACK_DURATION_SECONDS ||
      heavyElapsedSeconds < HEAVY_DURATION_SECONDS
    );
  }

  // Smooth keyframe track: [[time01, value], ...] with smoothstep easing.
  function track(progress: number, keys: Array<[number, number]>): number {
    if (progress <= keys[0][0]) return keys[0][1];
    for (let keyIndex = 1; keyIndex < keys.length; keyIndex += 1) {
      if (progress <= keys[keyIndex][0]) {
        const [startTime, startValue] = keys[keyIndex - 1];
        const [endTime, endValue] = keys[keyIndex];
        const local = (progress - startTime) / Math.max(endTime - startTime, 0.0001);
        const eased = local * local * (3 - 2 * local);
        return startValue + (endValue - startValue) * eased;
      }
    }
    return keys[keys.length - 1][1];
  }

  // Speed-blended gait anchors: idle / walk / run / sprint are
  // distinct in stride, cadence, lean, arm pump, knee lift and bob,
  // and every value interpolates continuously between them.
  interface GaitParameters {
    stride: number;
    cadence: number;
    lean: number;
    armSwing: number;
    elbowBase: number;
    kneeLift: number;
    bob: number;
    torsoTwist: number;
  }
  const GAIT_ANCHORS: Array<{ speed: number; gait: GaitParameters }> = [
    { speed: 0, gait: { stride: 0, cadence: 0, lean: 0.02, armSwing: 0, elbowBase: -0.6, kneeLift: 0, bob: 0, torsoTwist: 0 } },
    { speed: 1.8, gait: { stride: 0.58, cadence: 7.6, lean: 0.08, armSwing: 0.48, elbowBase: -0.78, kneeLift: 1.0, bob: 0.035, torsoTwist: 0.1 } },
    { speed: 4.2, gait: { stride: 0.92, cadence: 11.2, lean: 0.2, armSwing: 0.84, elbowBase: -1.22, kneeLift: 1.65, bob: 0.07, torsoTwist: 0.17 } },
    { speed: 7.2, gait: { stride: 1.12, cadence: 13.8, lean: 0.32, armSwing: 1.02, elbowBase: -1.38, kneeLift: 2.0, bob: 0.095, torsoTwist: 0.21 } },
  ];
  function gaitForSpeed(speed: number): GaitParameters {
    const clamped = Math.max(0, Math.min(7.2, speed));
    for (let index = 1; index < GAIT_ANCHORS.length; index += 1) {
      const upper = GAIT_ANCHORS[index];
      if (clamped <= upper.speed) {
        const lower = GAIT_ANCHORS[index - 1];
        const local = (clamped - lower.speed) / Math.max(upper.speed - lower.speed, 0.0001);
        const eased = local * local * (3 - 2 * local);
        const mix = (from: number, to: number): number => from + (to - from) * eased;
        return {
          stride: mix(lower.gait.stride, upper.gait.stride),
          cadence: mix(lower.gait.cadence, upper.gait.cadence),
          lean: mix(lower.gait.lean, upper.gait.lean),
          armSwing: mix(lower.gait.armSwing, upper.gait.armSwing),
          elbowBase: mix(lower.gait.elbowBase, upper.gait.elbowBase),
          kneeLift: mix(lower.gait.kneeLift, upper.gait.kneeLift),
          bob: mix(lower.gait.bob, upper.gait.bob),
          torsoTwist: mix(lower.gait.torsoTwist, upper.gait.torsoTwist),
        };
      }
    }
    return GAIT_ANCHORS[GAIT_ANCHORS.length - 1].gait;
  }

  // One katana swing, full body. Step 0 diagonal cut, 1 backhand return,
  // 2 overhead finisher with a lunge. Windup -> strike -> follow-through.
  function poseSlashStep(step: number, progress: number): void {
    const windup = step === 1 ? -1 : 1;
    armRight.shoulder.rotation.x = track(progress, [
      [0, IDLE_RIGHT_SHOULDER.x],
      [0.38, step === 2 ? -2.7 : -2.1],
      [0.58, step === 2 ? 0.95 : 0.75],
      [0.74, step === 2 ? 1.02 : 0.82],
      [1, IDLE_RIGHT_SHOULDER.x],
    ]);
    armRight.shoulder.rotation.z = track(progress, [
      [0, IDLE_RIGHT_SHOULDER.z],
      [0.38, 0.55 * windup],
      [0.58, -0.45 * windup],
      [0.74, -0.52 * windup],
      [1, IDLE_RIGHT_SHOULDER.z],
    ]);
    armRight.elbow.rotation.x = track(progress, [
      [0, -0.6],
      [0.38, -0.95],
      [0.58, -0.05],
      [0.74, -0.02],
      [1, -0.6],
    ]);
    torso.rotation.y = track(progress, [
      [0, 0.06],
      [0.38, 0.48 * windup],
      [0.58, -0.46 * windup],
      [0.74, -0.52 * windup],
      [1, 0.06],
    ]);
    torso.rotation.x = track(progress, [
      [0, 0.02],
      [0.38, -0.08],
      [0.58, step === 2 ? 0.34 : 0.2],
      [0.74, step === 2 ? 0.38 : 0.24],
      [1, 0.02],
    ]);
    // Legs drive the cut: front knee bends, back leg extends, lunge on 3rd.
    const drive = track(progress, [
      [0, 0],
      [0.38, -0.18],
      [0.58, 1],
      [0.74, 1.08],
      [1, 0],
    ]);
    legLeft.hip.rotation.x = -0.25 - drive * 0.35;
    legLeft.knee.rotation.x = 0.25 + drive * 0.55;
    legLeft.ankle.rotation.x = -0.15 - drive * 0.2;
    legRight.hip.rotation.x = 0.3 + drive * 0.3;
    legRight.knee.rotation.x = 0.15 + drive * 0.1;
    legRight.ankle.rotation.x = -0.3 * drive;
    body.position.y = -drive * 0.09;
    body.position.z = step === 2 ? drive * 0.38 : drive * 0.14;
    armLeft.shoulder.rotation.x = track(progress, [
      [0, IDLE_LEFT_SHOULDER.x],
      [0.58, 0.35],
      [1, IDLE_LEFT_SHOULDER.x],
    ]);
    headGroup.rotation.y = -torso.rotation.y * 0.55;
  }

  // Hold-to-charge pose: katana raised overhead, body coiled, trembling
  // harder as charge builds. charge01 mirrors data/attacks.ts timing
  // (tap threshold + full-charge seconds) for the glow/shake feedback.
  function poseCharge(charge01: number): void {
    const raise = Math.min(1, charge01 * 1.6 + 0.25);
    const tremble = Math.sin(elapsedSeconds * 46) * 0.012 * (0.3 + charge01);
    armRight.shoulder.rotation.x = -2.85 * raise + tremble;
    armRight.shoulder.rotation.z = 0.35;
    armRight.elbow.rotation.x = -0.55 - charge01 * 0.35;
    armLeft.shoulder.rotation.x = 0.55;
    armLeft.elbow.rotation.x = -1.15;
    torso.rotation.y = 0.38 * raise;
    torso.rotation.x = -0.1 * raise;
    legLeft.hip.rotation.x = -0.42;
    legLeft.knee.rotation.x = 0.62;
    legRight.hip.rotation.x = 0.38;
    legRight.knee.rotation.x = 0.2;
    body.position.y = -0.1 * raise + tremble * 0.4;
    body.position.z = -0.06;
    headGroup.rotation.y = -0.2;
    // Glow ring grows + brightens with charge; pulses at full charge.
    const pulse = charge01 >= 1 ? 1 + Math.sin(elapsedSeconds * 14) * 0.12 : 1;
    const ringScale = (0.55 + charge01 * 0.9) * pulse;
    chargeRing.scale.set(ringScale, ringScale, 1);
    chargeRingMaterial.emissiveIntensity = 0.9 + charge01 * 2.4;
    chargeRing.rotation.z = elapsedSeconds * (1 + charge01 * 3);
  }

  // Charged heavy cleave: huge overhead chop, deep lunge, slow recovery
  // tail. Bigger charge = deeper drive.
  function poseHeavy(progress: number, charge01: number): void {
    const drive = 0.75 + charge01 * 0.45;
    armRight.shoulder.rotation.x = track(progress, [
      [0, -2.85],
      [0.16, -3.05],
      [0.42, 1.05],
      [0.72, 0.85],
      [1, IDLE_RIGHT_SHOULDER.x],
    ]);
    armRight.shoulder.rotation.z = track(progress, [
      [0, 0.35],
      [0.42, -0.1],
      [1, IDLE_RIGHT_SHOULDER.z],
    ]);
    armRight.elbow.rotation.x = track(progress, [
      [0, -0.9],
      [0.42, -0.02],
      [1, -0.6],
    ]);
    torso.rotation.y = track(progress, [
      [0, 0.38],
      [0.42, -0.3],
      [1, 0.06],
    ]);
    torso.rotation.x = track(progress, [
      [0, -0.1],
      [0.42, 0.42 * drive],
      [0.72, 0.34 * drive],
      [1, 0.02],
    ]);
    const lunge = track(progress, [
      [0, 0],
      [0.42, 1],
      [0.8, 0.85],
      [1, 0],
    ]);
    legLeft.hip.rotation.x = -0.42 - lunge * 0.3;
    legLeft.knee.rotation.x = 0.62 + lunge * 0.45;
    legRight.hip.rotation.x = 0.38 + lunge * 0.25;
    legRight.knee.rotation.x = 0.2;
    body.position.y = -0.1 - lunge * 0.12 * drive;
    body.position.z = lunge * 0.5 * drive;
    armLeft.shoulder.rotation.x = track(progress, [
      [0, 0.55],
      [0.42, -0.5],
      [1, IDLE_LEFT_SHOULDER.x],
    ]);
    headGroup.rotation.y = -torso.rotation.y * 0.5;
  }

  // Finisher / execution cinematics. Each style: approach beat, strike
  // beat (held a fraction for slow-mo), settle. Engine moves the hero
  // to the target and pushes the camera; rig owns the body.
  function poseFinisher(style: FinisherAnimStyle, progress: number): void {
    const strike = track(progress, [
      [0, 0],
      [0.35, 0.15],
      [0.52, 1],
      [0.78, 1],
      [1, 0.25],
    ]);
    const windup = track(progress, [
      [0, 0],
      [0.35, 1],
      [0.52, 0],
      [1, 0],
    ]);
    switch (style) {
      case 'throat-slash':
        // Low sidestep, horizontal draw-cut across the throat.
        body.position.y = -0.14 - strike * 0.05;
        body.position.z = strike * 0.55;
        torso.rotation.y = windup * 0.7 - strike * 0.85;
        torso.rotation.x = 0.18;
        armRight.shoulder.rotation.x = -0.4 - windup * 0.5 + strike * 0.7;
        armRight.shoulder.rotation.z = 0.9 - strike * 1.7;
        armRight.elbow.rotation.x = -0.3 - windup * 0.7 + strike * 0.55;
        armLeft.shoulder.rotation.x = -0.6 + strike * 0.8;
        legLeft.hip.rotation.x = -0.5;
        legLeft.knee.rotation.x = 0.7;
        legRight.hip.rotation.x = 0.45;
        break;
      case 'belly-split':
        // Duck low, upward ripping cut.
        body.position.y = -0.3 + strike * 0.34;
        body.position.z = strike * 0.45;
        torso.rotation.x = 0.5 - strike * 0.65;
        torso.rotation.y = -strike * 0.3;
        armRight.shoulder.rotation.x = 0.9 - strike * 3.1;
        armRight.elbow.rotation.x = -0.15;
        armLeft.shoulder.rotation.x = 0.6 - strike * 1.2;
        legLeft.hip.rotation.x = -0.75;
        legLeft.knee.rotation.x = 1.0;
        legRight.hip.rotation.x = 0.35;
        break;
      case 'disarm-execute':
        // Parry beat (blade up), then a two-handed thrust down.
        body.position.y = -strike * 0.12;
        body.position.z = strike * 0.4;
        torso.rotation.x = -windup * 0.12 + strike * 0.4;
        torso.rotation.y = windup * 0.4 - strike * 0.2;
        armRight.shoulder.rotation.x = -2.2 * windup + strike * 1.5 - 0.4;
        armRight.elbow.rotation.x = -0.9 * windup - strike * 0.1;
        armLeft.shoulder.rotation.x = -1.6 * windup + strike * 1.2;
        armLeft.elbow.rotation.x = -1.1 * windup;
        legLeft.hip.rotation.x = -0.4 - strike * 0.25;
        legLeft.knee.rotation.x = 0.55 + strike * 0.4;
        legRight.hip.rotation.x = 0.4;
        break;
      case 'lantern-shatter':
        // Leap, overhead shattering chop.
        body.position.y = Math.sin(Math.min(progress * 1.6, 1) * Math.PI) * 0.55 - strike * 0.18;
        body.position.z = strike * 0.5;
        torso.rotation.x = -windup * 0.25 + strike * 0.5;
        armRight.shoulder.rotation.x = -3.0 * windup + strike * 2.2 - 0.6;
        armRight.elbow.rotation.x = -0.6 * windup;
        armLeft.shoulder.rotation.x = -2.4 * windup + strike * 1.6;
        legLeft.hip.rotation.x = -0.6 + strike * 0.3;
        legLeft.knee.rotation.x = 0.9;
        legRight.hip.rotation.x = 0.5;
        legRight.knee.rotation.x = 0.7;
        break;
      case 'burn-bramble':
        // Ember slam variant: drive blade in, hold while it burns.
        body.position.y = -strike * 0.22;
        body.position.z = strike * 0.42;
        torso.rotation.x = -windup * 0.2 + strike * 0.55;
        armRight.shoulder.rotation.x = -2.9 * windup + strike * 2.6 - 0.5;
        armRight.elbow.rotation.x = -0.5 * windup;
        armLeft.shoulder.rotation.x = -0.9 * windup + strike * 0.9;
        slamRing.visible = strike > 0.4;
        if (slamRing.visible) {
          const ringScale = 0.6 + strike * 2.2;
          slamRing.scale.set(ringScale, ringScale, 1);
        }
        legLeft.hip.rotation.x = -0.55;
        legLeft.knee.rotation.x = 0.8;
        legRight.hip.rotation.x = 0.42;
        break;
      case 'heart-pierce':
        // Running lunge thrust, held.
        body.position.y = -0.08 - strike * 0.06;
        body.position.z = strike * 0.85;
        torso.rotation.x = 0.12 + strike * 0.3;
        torso.rotation.y = windup * 0.35 - strike * 0.15;
        armRight.shoulder.rotation.x = -1.45 * strike - windup * 0.4;
        armRight.shoulder.rotation.z = 0.12;
        armRight.elbow.rotation.x = -1.2 * windup - 0.05;
        armLeft.shoulder.rotation.x = 0.7 * strike;
        legLeft.hip.rotation.x = -0.85 * strike;
        legLeft.knee.rotation.x = 0.5 + strike * 0.6;
        legRight.hip.rotation.x = 0.75 * strike;
        legRight.knee.rotation.x = 0.15;
        break;
    }
    headGroup.rotation.y = -torso.rotation.y * 0.5;
  }

  function poseSkill(skillId: HeroSkillId, progress: number): void {
    if (skillId === 'slash-combo') {
      const step = Math.min(2, Math.floor(progress * 3));
      poseSlashStep(step, progress * 3 - step);
      return;
    }
    if (skillId === 'whirlwind') {
      // Style A (Hoang): confident stance, left hand on hip, right
      // arm swings the sword outward and releases it — the blade
      // flies/orbits around him inside a silhouette vortex (style C)
      // of wind ribbons, leaves and debris, then returns to hand.
      const spin = track(progress, [
        [0, 0],
        [0.18, -0.45],
        [0.82, Math.PI * 4],
        [1, Math.PI * 4],
      ]);
      body.rotation.y = spin % (Math.PI * 2);
      const crouch = track(progress, [
        [0, 0],
        [0.18, 0.7],
        [0.45, 0.2],
        [0.82, 0.35],
        [1, 0],
      ]);
      body.position.y = -crouch * 0.12;
      body.position.z = 0;
      // Right arm: wind back, swing outward to full extension at
      // release (0.24), then guide the orbiting blade, catch at 0.86.
      armRight.shoulder.rotation.z = track(progress, [
        [0, IDLE_RIGHT_SHOULDER.z],
        [0.14, 0.55],
        [0.24, -1.5],
        [0.82, -1.25],
        [0.9, -0.7],
        [1, IDLE_RIGHT_SHOULDER.z],
      ]);
      armRight.shoulder.rotation.x = track(progress, [
        [0, IDLE_RIGHT_SHOULDER.x],
        [0.14, 0.35],
        [0.24, -0.25],
        [0.82, -0.35],
        [1, IDLE_RIGHT_SHOULDER.x],
      ]);
      armRight.elbow.rotation.x = track(progress, [
        [0, -0.6],
        [0.14, -1.15],
        [0.24, -0.05],
        [0.82, -0.3],
        [1, -0.6],
      ]);
      // Left hand on hip: elbow flared out, forearm across waist.
      armLeft.shoulder.rotation.z = track(progress, [
        [0, IDLE_LEFT_SHOULDER.z],
        [0.2, 0.95],
        [0.82, 0.95],
        [1, IDLE_LEFT_SHOULDER.z],
      ]);
      armLeft.shoulder.rotation.x = track(progress, [
        [0, IDLE_LEFT_SHOULDER.x],
        [0.2, 0.3],
        [0.82, 0.3],
        [1, IDLE_LEFT_SHOULDER.x],
      ]);
      armLeft.elbow.rotation.x = track(progress, [
        [0, -0.85],
        [0.2, -1.85],
        [0.82, -1.85],
        [1, -0.85],
      ]);
      torso.rotation.x = 0.08 + crouch * 0.08;
      torso.rotation.y = track(progress, [
        [0, 0.06],
        [0.14, 0.55],
        [0.24, -0.35],
        [0.82, -0.2],
        [1, 0.06],
      ]);
      legLeft.hip.rotation.x = -0.35 - crouch * 0.25;
      legLeft.knee.rotation.x = 0.45 + crouch * 0.5;
      legRight.hip.rotation.x = 0.35 + crouch * 0.2;
      legRight.knee.rotation.x = 0.4 + crouch * 0.45;
      legLeft.ankle.rotation.x = -0.3;
      legRight.ankle.rotation.x = -0.35;
      headGroup.rotation.y = 0;
      // Sword released 0.24 -> 0.86: orbits at blade height, tip
      // leading tangentially, radius breathing with vortex strength.
      const swordFlying = progress > 0.24 && progress < 0.86;
      setOrbitSword(swordFlying);
      whirlwindRing.visible = progress > 0.14 && progress < 0.92;
      if (whirlwindRing.visible) {
        const vortexStrength = Math.sin(
          Math.min(Math.max((progress - 0.14) / 0.78, 0), 1) * Math.PI,
        );
        const vortexScale = 0.75 + vortexStrength * 0.55;
        whirlwindRing.scale.set(vortexScale, 0.8 + vortexStrength * 0.45, vortexScale);
        whirlwindRing.rotation.y = spin * 1.15;
        windRibbonMaterial.opacity = 0.05 + vortexStrength * 0.14;
        streakMaterial.opacity = 0.1 + vortexStrength * 0.26;
        for (const orbiter of windOrbiters) {
          const data = orbiter.userData;
          const angle = data.angle + spin * data.speed;
          const radius = data.radius * (0.8 + vortexStrength * 0.35);
          orbiter.position.set(
            Math.cos(angle) * radius,
            data.height + Math.sin(spin * 2.2 + data.bob) * 0.14 + vortexStrength * 0.25,
            Math.sin(angle) * radius,
          );
          orbiter.rotation.set(
            data.leaf ? spin * 3 + data.bob : 0,
            -angle,
            data.leaf ? spin * 2.1 : 0.12,
          );
        }
        if (swordFlying) {
          const orbitAngle = spin * 1.55 + 0.8;
          const orbitRadius = 1.45 + vortexStrength * 0.45;
          orbitSword.position.set(
            Math.cos(orbitAngle) * orbitRadius,
            1.12 + Math.sin(spin * 1.8) * 0.18,
            Math.sin(orbitAngle) * orbitRadius,
          );
          // Blade tangent to orbit, spinning around its own axis.
          orbitSword.rotation.set(Math.PI / 2, -orbitAngle, spin * 2.4);
        }
        comboTrailMaterial.color.setHex(0xdff4ff);
        comboTrail.visible = true;
        comboTrailMaterial.opacity = vortexStrength * 0.2;
        comboTrail.rotation.set(Math.PI / 2.4, 0, spin * 1.02);
        comboTrail.scale.setScalar(1.25 + vortexStrength * 0.35);
      } else {
        comboTrail.visible = false;
      }
      return;
    }
    if (skillId === 'dash-strike') {
      // Coil back, explode forward through the target, sliding recovery.
      body.position.z = track(progress, [
        [0, 0],
        [0.28, -0.22],
        [0.55, 1.7],
        [0.8, 1.95],
        [1, 1.95],
      ]);
      body.position.y = track(progress, [
        [0, 0],
        [0.28, -0.14],
        [0.45, 0.06],
        [0.65, -0.12],
        [1, 0],
      ]);
      torso.rotation.x = track(progress, [
        [0, 0.02],
        [0.28, -0.12],
        [0.5, 0.42],
        [0.8, 0.18],
        [1, 0.02],
      ]);
      torso.rotation.y = track(progress, [
        [0, 0.06],
        [0.28, 0.5],
        [0.55, -0.55],
        [1, 0.06],
      ]);
      armRight.shoulder.rotation.x = track(progress, [
        [0, IDLE_RIGHT_SHOULDER.x],
        [0.28, 0.9],
        [0.52, -1.5],
        [0.75, 0.6],
        [1, IDLE_RIGHT_SHOULDER.x],
      ]);
      armRight.shoulder.rotation.z = track(progress, [
        [0, IDLE_RIGHT_SHOULDER.z],
        [0.28, 0.7],
        [0.55, -0.6],
        [1, IDLE_RIGHT_SHOULDER.z],
      ]);
      armRight.elbow.rotation.x = track(progress, [
        [0, -0.6],
        [0.28, -1],
        [0.52, -0.05],
        [1, -0.22],
      ]);
      // Trail leg extends back, lead leg lands bent.
      legRight.hip.rotation.x = track(progress, [
        [0, 0.03],
        [0.28, -0.5],
        [0.55, 0.95],
        [1, 0.25],
      ]);
      legRight.knee.rotation.x = track(progress, [
        [0, 0.06],
        [0.28, 0.9],
        [0.55, 0.25],
        [1, 0.2],
      ]);
      legLeft.hip.rotation.x = track(progress, [
        [0, -0.03],
        [0.4, -0.95],
        [0.65, -0.55],
        [1, -0.3],
      ]);
      legLeft.knee.rotation.x = track(progress, [
        [0, 0.06],
        [0.4, 1.3],
        [0.65, 0.75],
        [1, 0.4],
      ]);
      legRight.ankle.rotation.x = -0.55;
      legLeft.ankle.rotation.x = -0.2;
      armLeft.shoulder.rotation.x = 0.5;
      headGroup.rotation.y = -torso.rotation.y * 0.5;
      return;
    }
    // ember-slam: leap, raise blade overhead with both arms, drive it
    // into the ground, deep crouch hold, recover.
    body.position.y = track(progress, [
      [0, 0],
      [0.2, -0.16],
      [0.42, 0.62],
      [0.58, 0.1],
      [0.66, -0.3],
      [0.85, -0.24],
      [1, 0],
    ]);
    body.position.z = track(progress, [
      [0, 0],
      [0.42, 0.25],
      [0.66, 0.45],
      [1, 0.45],
    ]);
    torso.rotation.x = track(progress, [
      [0, 0.02],
      [0.2, 0.18],
      [0.42, -0.22],
      [0.66, 0.4],
      [0.85, 0.42],
      [1, 0.02],
    ]);
    torso.rotation.y = 0;
    armRight.shoulder.rotation.x = track(progress, [
      [0, IDLE_RIGHT_SHOULDER.x],
      [0.2, 0.7],
      [0.42, -3],
      [0.66, 0.4],
      [0.85, 0.45],
      [1, IDLE_RIGHT_SHOULDER.x],
    ]);
    armRight.shoulder.rotation.z = track(progress, [
      [0, IDLE_RIGHT_SHOULDER.z],
      [0.42, 0.05],
      [0.66, 0.1],
      [1, IDLE_RIGHT_SHOULDER.z],
    ]);
    armRight.elbow.rotation.x = track(progress, [
      [0, -0.6],
      [0.42, -0.55],
      [0.66, -0.1],
      [1, -0.6],
    ]);
    armLeft.shoulder.rotation.x = track(progress, [
      [0, IDLE_LEFT_SHOULDER.x],
      [0.42, -2.6],
      [0.66, 0.3],
      [1, IDLE_LEFT_SHOULDER.x],
    ]);
    armLeft.elbow.rotation.x = track(progress, [
      [0, -0.85],
      [0.42, -0.7],
      [0.66, -0.25],
      [1, -0.85],
    ]);
    const tuck = track(progress, [
      [0, 0],
      [0.2, 0.7],
      [0.42, 1],
      [0.66, 0.85],
      [1, 0],
    ]);
    legLeft.hip.rotation.x = -0.3 - tuck * 0.55;
    legLeft.knee.rotation.x = 0.3 + tuck * 1.05;
    legRight.hip.rotation.x = 0.25 + tuck * 0.4;
    legRight.knee.rotation.x = 0.25 + tuck * 0.9;
    legLeft.ankle.rotation.x = -0.35 * tuck;
    legRight.ankle.rotation.x = -0.4 * tuck;
    headGroup.rotation.x = track(progress, [
      [0, 0],
      [0.42, -0.25],
      [0.66, 0.3],
      [1, 0],
    ]);
    const shockwave = progress > 0.64 && progress < 0.95;
    slamRing.visible = shockwave;
    if (shockwave) {
      const ringProgress = (progress - 0.64) / 0.31;
      const ringScale = 0.4 + ringProgress * 2.6;
      slamRing.scale.set(ringScale, ringScale, 1);
      slamRing.position.z = 0.55;
    }
  }


  // Branching combo poses: EVERY sequence has its own full-body
  // animation — distinct windup, arc, footwork, body drive and trail
  // angle. Values are [windup, strike, end] keyframes per joint.
  const COMBO_POSES: Record<
    ComboAnimId,
    {
      duration: number;
      shoulderX: [number, number, number];
      shoulderZ: [number, number, number];
      elbow: [number, number, number];
      torsoY: [number, number, number];
      torsoX: [number, number, number];
      bodyY: [number, number, number];
      bodyZ: [number, number, number];
      spinY: number;
      trailRotationZ: number;
      trailScale: number;
      crouch: number;
    }
  > = {
    'diag-cut': { duration: 0.42, shoulderX: [-2.1, 0.75, -0.42], shoulderZ: [0.55, -0.45, -0.22], elbow: [-0.95, -0.05, -0.6], torsoY: [0.45, -0.42, 0.06], torsoX: [-0.06, 0.2, 0.02], bodyY: [0, -0.09, 0], bodyZ: [0, 0.14, 0], spinY: 0, trailRotationZ: -0.7, trailScale: 1, crouch: 0.4 },
    backhand: { duration: 0.42, shoulderX: [-1.7, 0.65, -0.42], shoulderZ: [-0.75, 0.65, -0.22], elbow: [-1.15, -0.1, -0.6], torsoY: [-0.52, 0.48, 0.06], torsoX: [-0.02, 0.16, 0.02], bodyY: [0.02, -0.06, 0], bodyZ: [0, 0.18, 0], spinY: 0, trailRotationZ: 0.9, trailScale: 1, crouch: 0.3 },
    'overhead-finisher': { duration: 0.55, shoulderX: [-2.85, 1.0, -0.42], shoulderZ: [0.25, -0.15, -0.22], elbow: [-0.8, -0.02, -0.6], torsoY: [0.3, -0.3, 0.06], torsoX: [-0.14, 0.38, 0.02], bodyY: [0.05, -0.16, 0], bodyZ: [-0.05, 0.42, 0.1], spinY: 0, trailRotationZ: 1.65, trailScale: 1.12, crouch: 0.7 },
    'rising-launcher': { duration: 0.58, shoulderX: [1.15, -2.6, -0.42], shoulderZ: [0.7, -0.3, -0.22], elbow: [-0.25, -0.35, -0.6], torsoY: [0.5, -0.25, 0.06], torsoX: [0.42, -0.28, 0.02], bodyY: [-0.24, 0.22, 0], bodyZ: [0, 0.3, 0.05], spinY: 0, trailRotationZ: -2.2, trailScale: 1.15, crouch: 1 },
    'cross-slash': { duration: 0.5, shoulderX: [-0.55, -0.35, -0.42], shoulderZ: [1.5, -1.35, -0.22], elbow: [-0.7, -0.08, -0.6], torsoY: [0.75, -0.8, 0.06], torsoX: [0.05, 0.12, 0.02], bodyY: [-0.05, -0.08, 0], bodyZ: [0, 0.34, 0.08], spinY: 0, trailRotationZ: 0.15, trailScale: 1.18, crouch: 0.45 },
    'spin-slash': { duration: 0.62, shoulderX: [-0.3, -0.2, -0.42], shoulderZ: [1.45, 1.45, -0.22], elbow: [-0.15, -0.08, -0.6], torsoY: [0, 0, 0.06], torsoX: [0.18, 0.22, 0.02], bodyY: [-0.14, -0.1, 0], bodyZ: [0, 0.12, 0], spinY: Math.PI * 2, trailRotationZ: 0, trailScale: 1.3, crouch: 0.65 },
    'overhead-crush': { duration: 0.72, shoulderX: [-3.05, 1.1, -0.42], shoulderZ: [0.1, -0.05, -0.22], elbow: [-0.65, -0.02, -0.6], torsoY: [0.18, -0.18, 0.06], torsoX: [-0.2, 0.48, 0.02], bodyY: [0.08, -0.24, 0], bodyZ: [-0.08, 0.4, 0.08], spinY: 0, trailRotationZ: 1.8, trailScale: 1.22, crouch: 0.9 },
    'heavy-cleave': { duration: 0.7, shoulderX: [-2.9, 1.0, -0.42], shoulderZ: [0.4, -0.25, -0.22], elbow: [-0.85, -0.02, -0.6], torsoY: [0.42, -0.38, 0.06], torsoX: [-0.12, 0.4, 0.02], bodyY: [0.04, -0.18, 0], bodyZ: [-0.05, 0.44, 0.08], spinY: 0, trailRotationZ: 1.45, trailScale: 1.15, crouch: 0.75 },
    'piercing-thrust': { duration: 0.48, shoulderX: [-0.9, -1.55, -0.42], shoulderZ: [0.55, 0.08, -0.22], elbow: [-1.5, -0.04, -0.6], torsoY: [0.55, -0.12, 0.06], torsoX: [-0.05, 0.3, 0.02], bodyY: [-0.06, -0.12, 0], bodyZ: [-0.14, 0.72, 0.15], spinY: 0, trailRotationZ: -0.25, trailScale: 0.72, crouch: 0.55 },
    'sweep-knockdown': { duration: 0.6, shoulderX: [0.85, 0.55, -0.42], shoulderZ: [1.25, -1.5, -0.22], elbow: [-0.5, -0.12, -0.6], torsoY: [0.7, -0.85, 0.06], torsoX: [0.38, 0.44, 0.02], bodyY: [-0.3, -0.34, 0], bodyZ: [0, 0.3, 0.05], spinY: 0, trailRotationZ: -1.15, trailScale: 1.25, crouch: 1.25 },
    'cyclone-slash': { duration: 0.7, shoulderX: [-1.4, -0.7, -0.42], shoulderZ: [1.3, 1.3, -0.22], elbow: [-0.4, -0.1, -0.6], torsoY: [0, 0, 0.06], torsoX: [-0.1, 0.05, 0.02], bodyY: [-0.12, 0.16, 0], bodyZ: [0, 0.18, 0], spinY: Math.PI * 3, trailRotationZ: 0.5, trailScale: 1.45, crouch: 0.5 },
    'twin-crush': { duration: 0.78, shoulderX: [-2.7, 1.05, -0.42], shoulderZ: [-0.45, 0.35, -0.22], elbow: [-0.7, -0.02, -0.6], torsoY: [-0.45, 0.4, 0.06], torsoX: [-0.16, 0.44, 0.02], bodyY: [0.06, -0.22, 0], bodyZ: [-0.06, 0.46, 0.08], spinY: 0, trailRotationZ: 2.05, trailScale: 1.2, crouch: 0.85 },
    'sky-launcher': { duration: 0.66, shoulderX: [1.3, -2.95, -0.42], shoulderZ: [0.85, -0.45, -0.22], elbow: [-0.2, -0.3, -0.6], torsoY: [0.62, -0.35, 0.06], torsoX: [0.5, -0.38, 0.02], bodyY: [-0.3, 0.34, 0], bodyZ: [0, 0.38, 0.05], spinY: 0, trailRotationZ: -2.5, trailScale: 1.28, crouch: 1.15 },
    'ember-executioner': { duration: 0.92, shoulderX: [-3.2, 1.2, -0.42], shoulderZ: [0.05, -0.02, -0.22], elbow: [-0.55, -0.02, -0.6], torsoY: [0.12, -0.12, 0.06], torsoX: [-0.28, 0.58, 0.02], bodyY: [0.16, -0.3, 0], bodyZ: [-0.1, 0.52, 0.1], spinY: 0, trailRotationZ: 1.9, trailScale: 1.4, crouch: 1.1 },
  };

  function poseComboMove(style: ComboAnimId, progress: number): void {
    const pose = COMBO_POSES[style];
    // Anticipation (coil to the windup key) -> fast strike ->
    // follow-through overshoot past the strike key -> recovery.
    // The captured-pose crossfade covers the entry, so chained
    // combo branches flow out of the previous follow-through.
    const keys = (values: [number, number, number]): Array<[number, number]> => [
      [0, values[2]],
      [0.34, values[0]],
      [0.56, values[1]],
      [0.72, values[1] + (values[1] - values[0]) * 0.14],
      [1, values[2]],
    ];
    armRight.shoulder.rotation.x = track(progress, keys(pose.shoulderX));
    armRight.shoulder.rotation.z = track(progress, keys(pose.shoulderZ));
    armRight.elbow.rotation.x = track(progress, keys(pose.elbow));
    armLeft.shoulder.rotation.x = track(progress, [[0, IDLE_LEFT_SHOULDER.x], [0.34, -0.7], [0.56, 0.45], [0.72, 0.55], [1, IDLE_LEFT_SHOULDER.x]]);
    armLeft.elbow.rotation.x = -0.85 + Math.sin(progress * Math.PI) * 0.4;
    torso.rotation.y = track(progress, keys(pose.torsoY));
    torso.rotation.x = track(progress, keys(pose.torsoX));
    body.position.y = track(progress, keys(pose.bodyY));
    body.position.z = track(progress, keys(pose.bodyZ));
    if (pose.spinY !== 0) {
      body.rotation.y = track(progress, [[0, 0], [0.85, pose.spinY], [1, pose.spinY]]) % (Math.PI * 2);
    }
    const drive = track(progress, [[0, 0], [0.34, -0.15], [0.56, 1], [0.72, 1.08], [1, 0]]);
    legLeft.hip.rotation.x = -0.3 - drive * 0.4 * pose.crouch;
    legLeft.knee.rotation.x = 0.35 + drive * 0.65 * pose.crouch;
    legRight.hip.rotation.x = 0.32 + drive * 0.3;
    legRight.knee.rotation.x = 0.18 + drive * 0.2 * pose.crouch;
    legLeft.ankle.rotation.x = -0.2 * drive;
    legRight.ankle.rotation.x = -0.35 * drive;
    headGroup.rotation.y = -torso.rotation.y * 0.55;
    // Trail: visible through the strike, angled per branch.
    const trailProgress = Math.sin(Math.min(Math.max((progress - 0.3) / 0.48, 0), 1) * Math.PI);
    comboTrail.visible = trailProgress > 0.03;
    comboTrailMaterial.opacity = trailProgress * 0.75;
    comboTrail.rotation.set(0.35, 0.2, pose.trailRotationZ + progress * 0.9);
    comboTrail.scale.setScalar(pose.trailScale * (0.85 + trailProgress * 0.3));
  }

  // Defense / basic-animation overlays, layered over locomotion/idle.
  function poseOverlays(): void {
    if (deathElapsedSeconds < 10) {
      const fall = Math.min(1, deathElapsedSeconds / 0.9);
      const eased = fall * fall * (3 - 2 * fall);
      body.rotation.x = -eased * 1.42;
      body.position.y = -eased * 0.72;
      armRight.shoulder.rotation.z = 0.9 * eased;
      armLeft.shoulder.rotation.z = -0.9 * eased;
      return;
    }
    if (knockdownElapsedSeconds < 1.3) {
      const progress = knockdownElapsedSeconds / 1.3;
      const down = Math.sin(Math.min(progress * 1.25, 1) * Math.PI);
      body.rotation.x = -down * 1.15;
      body.position.y = -down * 0.58;
      armRight.shoulder.rotation.x = -1.6 * down;
      armLeft.shoulder.rotation.x = -1.2 * down;
      return;
    }
    if (staggerElapsedSeconds < 1.5) {
      const progress = staggerElapsedSeconds / 1.5;
      const sway = Math.sin(progress * Math.PI * 3) * (1 - progress);
      torso.rotation.x = 0.34 * Math.sin(Math.min(progress * 2, 1) * Math.PI);
      torso.rotation.z = sway * 0.16;
      headGroup.rotation.x = 0.42;
      armRight.shoulder.rotation.x = 0.85;
      armLeft.shoulder.rotation.x = 0.7;
      body.position.y = -0.14 * Math.sin(Math.min(progress * 2, 1) * Math.PI);
      return;
    }
    if (dodgeElapsedSeconds < 0.34) {
      const progress = dodgeElapsedSeconds / 0.34;
      const tuck = Math.sin(progress * Math.PI);
      body.position.y = -tuck * 0.3;
      torso.rotation.x = 0.52 * tuck;
      torso.rotation.z = 0.28 * tuck;
      legLeft.hip.rotation.x = -1.05 * tuck;
      legLeft.knee.rotation.x = 1.55 * tuck;
      legRight.hip.rotation.x = 0.85 * tuck;
      legRight.knee.rotation.x = 0.5 * tuck;
      armRight.shoulder.rotation.x = 0.9 * tuck;
      armLeft.shoulder.rotation.x = -0.7 * tuck;
      return;
    }
    if (deflectElapsedSeconds < 0.38) {
      const progress = deflectElapsedSeconds / 0.38;
      const snap = Math.sin(Math.min(progress * 1.6, 1) * Math.PI);
      // Blade snaps across the body, sparks fly — chain = bigger snap.
      const chainScale = 1 + Math.min(deflectChainPose - 1, 5) * 0.12;
      armRight.shoulder.rotation.x = -1.35 * snap * chainScale;
      armRight.shoulder.rotation.z = (0.95 - progress * 1.5) * chainScale;
      armRight.elbow.rotation.x = -0.55;
      torso.rotation.y = -0.42 * snap;
      torso.rotation.x = 0.1;
      armLeft.shoulder.rotation.x = -0.95;
      armLeft.elbow.rotation.x = -1.25;
      body.position.y = -0.07 * snap;
      // Blade glow trail on deflect: gold arc flash.
      comboTrailMaterial.color.setHex(0xffd76a);
      comboTrail.visible = snap > 0.05;
      comboTrailMaterial.opacity = snap * 0.85;
      comboTrail.rotation.set(0.3, 0.2, -0.6 + progress * 1.7);
      comboTrail.scale.setScalar(1.05 * chainScale);
      return;
    }
    if (hitElapsedSeconds < (hitHeavy ? 0.55 : 0.32)) {
      const duration = hitHeavy ? 0.55 : 0.32;
      const progress = hitElapsedSeconds / duration;
      const recoil = Math.sin(progress * Math.PI) * (hitHeavy ? 1 : 0.55);
      torso.rotation.x = -0.34 * recoil;
      torso.rotation.y = 0.3 * recoil;
      headGroup.rotation.x = -0.3 * recoil;
      armRight.shoulder.rotation.x = -0.6 * recoil;
      body.position.z = -0.22 * recoil;
      body.position.y = -0.05 * recoil;
      return;
    }
    if (blocking) {
      // Guard hold: katana + shield up across the body, braced legs.
      armRight.shoulder.rotation.x = -1.05;
      armRight.shoulder.rotation.z = 0.55;
      armRight.elbow.rotation.x = -0.95;
      armLeft.shoulder.rotation.x = -0.95;
      armLeft.shoulder.rotation.z = -0.35;
      armLeft.elbow.rotation.x = -1.3;
      torso.rotation.y = 0.28;
      torso.rotation.x = 0.12;
      legLeft.hip.rotation.x = -0.38;
      legLeft.knee.rotation.x = 0.55;
      legRight.hip.rotation.x = 0.34;
      legRight.knee.rotation.x = 0.28;
      body.position.y = -0.08;
      headGroup.rotation.y = -0.15;
      return;
    }
    if (potionElapsedSeconds < 0.9) {
      const progress = potionElapsedSeconds / 0.9;
      const lift = Math.sin(progress * Math.PI);
      armLeft.shoulder.rotation.x = -2.25 * lift;
      armLeft.elbow.rotation.x = -1.9 * lift;
      headGroup.rotation.x = -0.38 * lift;
      torso.rotation.x = -0.08 * lift;
      return;
    }
    if (interactElapsedSeconds < 1.1) {
      const progress = interactElapsedSeconds / 1.1;
      const bow = Math.sin(progress * Math.PI);
      torso.rotation.x = 0.3 * bow;
      headGroup.rotation.x = 0.22 * bow;
      armRight.shoulder.rotation.x = 0.75 * bow;
      armLeft.shoulder.rotation.x = 0.65 * bow;
      return;
    }
    if (victoryElapsedSeconds < 1.8) {
      const progress = victoryElapsedSeconds / 1.8;
      // Sheathe: blade sweeps to the left hip scabbard, then rest.
      const sheathe = Math.min(progress * 1.6, 1);
      armRight.shoulder.rotation.x = -0.4 + sheathe * 0.85;
      armRight.shoulder.rotation.z = 0.9 - sheathe * 1.15;
      armRight.elbow.rotation.x = -0.3 - sheathe * 0.75;
      torso.rotation.y = 0.32 * Math.sin(progress * Math.PI);
      headGroup.rotation.x = 0.16 * Math.sin(progress * Math.PI);
    }
  }

  // Idle ready guard: right arm forward on his own side (-X), elbow
  // bent so the katana points up-forward, edge up. (Old pose pulled
  // the arm across the body with tip down at his legs — read as the
  // sword held backward.)
  const IDLE_RIGHT_SHOULDER = { x: -0.3, z: -0.4 }; // relaxed, arm out (target image)
  const IDLE_LEFT_SHOULDER = { x: -0.28, z: 0.16 }; // +X side: outward is +z

  const smoothJoints: THREE.Group[] = [];
  // Baked KayKit CC0 clips blended over the procedural pose:
  // locomotion/idle/attack/heavy/hit/death/dodge/block come from
  // real animation data; combo branches, skills, finishers, charge,
  // deflect and cape stay procedural layers on top.
  const locomotionClips = new LocomotionClips();
  const clipJointGroups: Record<string, THREE.Group> = {
    body,
    torso,
    head: headGroup,
    shoulderR: armRight.shoulder,
    elbowR: armRight.elbow,
    shoulderL: armLeft.shoulder,
    elbowL: armLeft.elbow,
    hipR: legRight.hip,
    kneeR: legRight.knee,
    ankleR: legRight.ankle,
    hipL: legLeft.hip,
    kneeL: legLeft.knee,
    ankleL: legLeft.ankle,
  };
  const clipScratchQuaternion = new THREE.Quaternion();
  function applyClipPose(deltaSeconds: number): void {
    const proceduralOnly =
      activeFinisher || activeSkill || comboMove || charging ||
      deflectElapsedSeconds < 0.38 || potionElapsedSeconds < 0.9 ||
      interactElapsedSeconds < 1.1 || victoryElapsedSeconds < 1.8 ||
      knockdownElapsedSeconds < 1.3 || staggerElapsedSeconds < 1.5;
    locomotionClips.advance(deltaSeconds, locomotionSpeed);
    if (proceduralOnly) return;
    let pose;
    let weight: number;
    // Attacks/heavy: the downloaded arm clips retarget badly (see
    // clip-player.ts) and fought the designed sword arcs/trails, so
    // arms stay fully procedural; the clip only drives body/legs.
    let armMode: 'variation' | 'procedural' = 'variation';
    if (deathElapsedSeconds < 10) {
      pose = sampleClip('death', Math.min(1, deathElapsedSeconds / 0.9) * clipDuration('death'));
      weight = 0.9;
    } else if (dodgeElapsedSeconds < 0.34) {
      pose = sampleClip('dodge', (dodgeElapsedSeconds / 0.34) * clipDuration('dodge'));
      weight = 0.85;
    } else if (hitElapsedSeconds < (hitHeavy ? 0.55 : 0.32)) {
      const duration = hitHeavy ? 0.55 : 0.32;
      pose = sampleClip('hit', (hitElapsedSeconds / duration) * clipDuration('hit'));
      weight = 0.8;
    } else if (attackElapsedSeconds < ATTACK_DURATION_SECONDS) {
      const clipName = ['attack1', 'attack2', 'attack3'][comboStep] ?? 'attack1';
      pose = sampleClip(
        clipName,
        (attackElapsedSeconds / ATTACK_DURATION_SECONDS) * clipDuration(clipName),
      );
      weight = 0.55;
      armMode = 'procedural';
    } else if (heavyElapsedSeconds < HEAVY_DURATION_SECONDS) {
      pose = sampleClip('heavy', (heavyElapsedSeconds / HEAVY_DURATION_SECONDS) * clipDuration('heavy'));
      weight = 0.55;
      armMode = 'procedural';
    } else if (blocking) {
      pose = sampleClip('block', elapsedSeconds % clipDuration('block'));
      weight = 0.75;
    } else {
      pose = locomotionClips.pose(locomotionSpeed);
      // Idle keeps more of the procedural ready-guard (katana up);
      // moving gaits are mostly the baked clip.
      weight = locomotionSpeed < 0.15 ? 0.45 : 0.9;
    }
    pose.joints.forEach((quaternion, jointName) => {
      const jointGroup = clipJointGroups[jointName];
      if (!jointGroup || isArmJoint(jointName)) return;
      clipScratchQuaternion.setFromEuler(jointGroup.rotation);
      clipScratchQuaternion.slerp(quaternion, weight);
      jointGroup.rotation.setFromQuaternion(clipScratchQuaternion);
    });
    if (armMode === 'variation') {
      // Shoulders: corrected clip swing premultiplied over the
      // procedural base (which carries the outward roll clearing
      // torso/armor). Elbows: blend toward the clip's bend angle.
      const swingScale = blocking ? 0.25 : locomotionSpeed < 0.15 ? 0.6 : 1;
      pose.armVariation.forEach((variation, jointName) => {
        const jointGroup = clipJointGroups[jointName];
        if (!jointGroup) return;
        clipScratchQuaternion.identity().slerp(variation, swingScale);
        const base = new THREE.Quaternion().setFromEuler(jointGroup.rotation);
        jointGroup.rotation.setFromQuaternion(clipScratchQuaternion.multiply(base));
      });
      pose.elbowBend.forEach((bend, jointName) => {
        const jointGroup = clipJointGroups[jointName];
        if (!jointGroup) return;
        const blendWeight = blocking ? 0.2 : 0.5;
        jointGroup.rotation.x += (-bend - jointGroup.rotation.x) * blendWeight;
      });
    }
    body.position.x += pose.bodyPos.x * weight;
    body.position.y += pose.bodyPos.y * weight;
  }
  function update(deltaSeconds: number): void {
    if (smoothJoints.length === 0) {
      smoothJoints.push(
        body, torso, headGroup,
        armRight.shoulder, armRight.elbow, armLeft.shoulder, armLeft.elbow,
        legRight.hip, legRight.knee, legRight.ankle,
        legLeft.hip, legLeft.knee, legLeft.ankle,
      );
    }
    // Capture previous pose; the smoothing layer blends toward the
    // new target pose at the end (crossfade between states).
    const previousRotations = smoothJoints.map((joint) => joint.rotation.clone());
    const previousBodyPosition = body.position.clone();
    elapsedSeconds += deltaSeconds;
    dodgeElapsedSeconds += deltaSeconds;
    deflectElapsedSeconds += deltaSeconds;
    hitElapsedSeconds += deltaSeconds;
    staggerElapsedSeconds += deltaSeconds;
    knockdownElapsedSeconds += deltaSeconds;
    deathElapsedSeconds += deltaSeconds;
    potionElapsedSeconds += deltaSeconds;
    interactElapsedSeconds += deltaSeconds;
    victoryElapsedSeconds += deltaSeconds;
    if (comboMove) comboMove.elapsedSeconds += deltaSeconds;
    const attacking = attackElapsedSeconds < ATTACK_DURATION_SECONDS;
    if (attacking) {
      attackElapsedSeconds += deltaSeconds;
    }
    if (charging) {
      chargeElapsedSeconds += deltaSeconds;
    }
    const heavyAttacking = heavyElapsedSeconds < HEAVY_DURATION_SECONDS;
    if (heavyAttacking) {
      heavyElapsedSeconds += deltaSeconds;
    }
    if (!attacking && !charging && !heavyAttacking && !activeSkill && !comboMove && animationState === 'attack') {
      animationState = 'idle';
    }

    // Continuous locomotion: smoothed speed drives a gait that
    // blends idle -> walk -> run -> sprint (stride/cadence/lean/
    // arm/knee/bob all interpolate). Acceleration adds lean and a
    // small crouch; stopping settles back through walk into idle
    // instead of snapping to a planted pose.
    if (deltaSeconds > 0) {
      const speedDelta = targetMoveSpeed - locomotionSpeed;
      const maxChange = (speedDelta > 0 ? 13 : 16) * deltaSeconds;
      const appliedChange = Math.max(-maxChange, Math.min(maxChange, speedDelta));
      locomotionSpeed = Math.max(0, locomotionSpeed + appliedChange);
      const instantAcceleration = appliedChange / deltaSeconds;
      locomotionAcceleration +=
        (instantAcceleration - locomotionAcceleration) *
        (1 - Math.exp(-deltaSeconds * 7));
    }
    const gait = gaitForSpeed(locomotionSpeed);
    const gaitWeightRaw = Math.max(0, Math.min(1, (locomotionSpeed - 0.12) / 1.05));
    const gaitWeight = gaitWeightRaw * gaitWeightRaw * (3 - 2 * gaitWeightRaw);
    const locomoting = gaitWeight > 0.02;
    const running = locomotionSpeed > 3;
    walkPhase += deltaSeconds * gait.cadence * gaitWeight;
    const phase = walkPhase;
    const blendPose = (idleValue: number, gaitValue: number): number =>
      idleValue + (gaitValue - idleValue) * gaitWeight;

    // Idle base pose: breath, weight shift, look-around. The gait
    // pose blends over it by gaitWeight, so partial joystick input
    // reads as a walk and releasing it settles into idle.
    const breath = Math.sin(elapsedSeconds * 1.5);
    const weightShift = Math.sin(elapsedSeconds * 0.45);
    const lookAround =
      Math.sin(elapsedSeconds * 0.32) * 0.38 + Math.sin(elapsedSeconds * 0.11) * 0.18;
    legRight.hip.rotation.x = 0.03;
    legLeft.hip.rotation.x = -0.03;
    legRight.hip.rotation.z = 0;
    legLeft.hip.rotation.z = 0;
    legRight.knee.rotation.x = 0.06;
    legLeft.knee.rotation.x = 0.06;
    legRight.ankle.rotation.x = -0.02;
    legLeft.ankle.rotation.x = -0.02;
    armLeft.shoulder.rotation.x = IDLE_LEFT_SHOULDER.x + breath * 0.03;
    armLeft.shoulder.rotation.z = IDLE_LEFT_SHOULDER.z;
    armLeft.elbow.rotation.x = -0.32; // arm hangs near-straight (target)
    body.position.y = breath * 0.012;
    body.position.x = weightShift * 0.028;
    body.rotation.z = weightShift * 0.022;
    body.rotation.y = 0;
    torso.rotation.x = 0.02 + breath * 0.012;
    torso.rotation.y = attacking ? torso.rotation.y : 0.06 + lookAround * 0.22;
    torso.rotation.z = weightShift * 0.018;
    headGroup.rotation.x = breath * 0.02 + Math.sin(elapsedSeconds * 0.23) * 0.05;
    headGroup.rotation.y = 0.1 + lookAround;
    if (!attacking) {
      armRight.shoulder.rotation.x = IDLE_RIGHT_SHOULDER.x + breath * 0.03;
      armRight.shoulder.rotation.z = IDLE_RIGHT_SHOULDER.z;
      armRight.elbow.rotation.x = -0.28;
    }
    // Turn in place: feet shuffle while facing changes at idle,
    // fading out as real gait takes over.
    if (hasPreviousTransform && deltaSeconds > 0 && gaitWeight < 0.6) {
      let rotationDelta = group.rotation.y - previousGroupRotationY;
      while (rotationDelta > Math.PI) rotationDelta -= Math.PI * 2;
      while (rotationDelta < -Math.PI) rotationDelta += Math.PI * 2;
      const turnRate = rotationDelta / deltaSeconds;
      if (Math.abs(turnRate) > 0.5) {
        const shuffleWeight = 1 - gaitWeight / 0.6;
        const shuffle = Math.sin(elapsedSeconds * 13) * shuffleWeight;
        legRight.hip.rotation.x += shuffle * 0.34;
        legLeft.hip.rotation.x -= shuffle * 0.34;
        legRight.knee.rotation.x += Math.max(0, shuffle) * 0.5;
        legLeft.knee.rotation.x += Math.max(0, -shuffle) * 0.5;
        body.position.y += Math.abs(Math.cos(elapsedSeconds * 13)) * 0.025 * shuffleWeight;
        torso.rotation.y += Math.max(-0.3, Math.min(0.3, turnRate * 0.08)) * shuffleWeight;
      }
    }

    if (locomoting) {
      // Jointed gait, each leg half a cycle apart: hip swing shaped
      // flatter through stance, knee lift during swing-through,
      // ankle toe-off/heel-strike, hip sway, torso lean + counter-
      // twist, bob, stable head, arms pumping opposite the legs.
      const poseLeg = (
        leg: { hip: THREE.Group; knee: THREE.Group; ankle: THREE.Group },
        legPhase: number,
        idleHip: number,
      ): void => {
        const swing = Math.sin(legPhase) + Math.sin(legPhase * 2) * 0.08;
        leg.hip.rotation.x = blendPose(idleHip, swing * gait.stride);
        const recovery = Math.max(0, Math.sin(legPhase - 0.9));
        const stanceBend = 0.12 + Math.max(0, Math.sin(legPhase + 2.4)) * 0.18;
        leg.knee.rotation.x = blendPose(
          0.06,
          stanceBend + Math.pow(recovery, 1.4) * gait.kneeLift,
        );
        leg.ankle.rotation.x = blendPose(
          -0.02,
          -Math.max(0, Math.sin(legPhase + 1.9)) * (0.35 + gait.stride * 0.45) +
            Math.max(0, Math.sin(legPhase - 0.4)) * 0.28 -
            leg.knee.rotation.x * 0.22,
        );
      };
      poseLeg(legRight, phase, 0.03);
      poseLeg(legLeft, phase + Math.PI, -0.03);
      // Strafe: legs swing sideways when moving laterally.
      if (hasPreviousTransform && deltaSeconds > 0) {
        const worldDeltaX = group.position.x - previousGroupPosition.x;
        const worldDeltaZ = group.position.z - previousGroupPosition.z;
        const localVelocityX =
          (worldDeltaX * Math.cos(group.rotation.y) -
            worldDeltaZ * Math.sin(group.rotation.y)) / deltaSeconds;
        const strafeAmount = Math.max(-1, Math.min(1, localVelocityX / 2.6));
        if (Math.abs(strafeAmount) > 0.25) {
          legRight.hip.rotation.z =
            Math.sin(phase) * 0.42 * strafeAmount * gaitWeight;
          legLeft.hip.rotation.z =
            Math.sin(phase + Math.PI) * 0.42 * strafeAmount * gaitWeight;
          torso.rotation.z = blendPose(torso.rotation.z, -0.09 * strafeAmount);
        }
      }
      const accelerationLean =
        Math.max(-0.1, Math.min(0.16, locomotionAcceleration * 0.014)) * gaitWeight;
      body.position.y = blendPose(
        body.position.y,
        Math.abs(Math.sin(phase)) * gait.bob - gait.bob * 0.4 -
          Math.max(0, locomotionAcceleration) * 0.004,
      );
      body.position.x = blendPose(body.position.x, Math.sin(phase) * 0.032);
      body.rotation.z = blendPose(body.rotation.z, Math.sin(phase) * 0.045);
      body.rotation.y = blendPose(0, Math.sin(phase) * 0.1);
      torso.rotation.x = blendPose(torso.rotation.x, gait.lean + accelerationLean);
      torso.rotation.y = blendPose(torso.rotation.y, -Math.sin(phase) * gait.torsoTwist);
      torso.rotation.z = blendPose(torso.rotation.z, -Math.sin(phase) * 0.03);
      headGroup.rotation.x = blendPose(
        headGroup.rotation.x,
        -gait.lean * 0.65 + Math.sin(phase * 2) * 0.015,
      );
      headGroup.rotation.y = blendPose(headGroup.rotation.y, Math.sin(phase) * 0.07);
      armLeft.shoulder.rotation.x = blendPose(
        armLeft.shoulder.rotation.x,
        -0.1 + Math.sin(phase) * gait.armSwing,
      );
      armLeft.shoulder.rotation.z = blendPose(armLeft.shoulder.rotation.z, 0.2); // outward roll, clears armor
      armLeft.elbow.rotation.x = blendPose(
        armLeft.elbow.rotation.x,
        gait.elbowBase - Math.max(0, Math.sin(phase)) * 0.35,
      );
      if (!attacking) {
        armRight.shoulder.rotation.x = blendPose(
          armRight.shoulder.rotation.x,
          -0.3 - Math.sin(phase) * gait.armSwing * 0.7,
        );
        armRight.shoulder.rotation.z = blendPose(armRight.shoulder.rotation.z, -0.26); // outward roll, clears armor
        armRight.elbow.rotation.x = blendPose(
          armRight.elbow.rotation.x,
          gait.elbowBase - Math.max(0, -Math.sin(phase)) * 0.35,
        );
      }
    }

    if (activeFinisher) {
      activeFinisher.elapsedSeconds += deltaSeconds;
      const progress = Math.min(
        activeFinisher.elapsedSeconds / activeFinisher.durationSeconds,
        1,
      );
      poseFinisher(activeFinisher.style, progress);
      if (progress >= 1) {
        activeFinisher = null;
        slamRing.visible = false;
        body.position.z = 0;
        if (animationState === 'attack') {
          animationState = 'idle';
        }
      }
    } else if (activeSkill) {
      activeSkill.elapsedSeconds += deltaSeconds;
      const progress = Math.min(activeSkill.elapsedSeconds / activeSkill.durationSeconds, 1);
      poseSkill(activeSkill.id, progress);
      if (progress >= 1) {
        activeSkill = null;
        whirlwindRing.visible = false;
        setOrbitSword(false);
        slamRing.visible = false;
        body.rotation.y = 0;
        body.position.z = 0;
        if (animationState === 'attack') {
          animationState = 'idle';
        }
      }
    } else if (comboMove) {
      const duration = COMBO_POSES[comboMove.style].duration;
      const progress = Math.min(comboMove.elapsedSeconds / duration, 1);
      poseComboMove(comboMove.style, progress);
      if (progress >= 1) {
        comboMove = null;
        comboTrail.visible = false;
        body.position.z = 0;
        body.rotation.y = 0;
        if (animationState === 'attack') animationState = 'idle';
      }
    } else if (attacking) {
      const progress = Math.min(attackElapsedSeconds / ATTACK_DURATION_SECONDS, 1);
      poseSlashStep(comboStep, progress);
      if (progress >= 1) {
        comboWindowExpiresAt = elapsedSeconds + 0.55;
        body.position.z = 0;
      }
    } else if (charging) {
      // Mirror data/attacks.ts: 0.18s tap threshold, 0.85s to full.
      const charge01 = Math.max(
        0,
        Math.min(1, (chargeElapsedSeconds - 0.18) / 0.85),
      );
      poseCharge(charge01);
    } else if (heavyAttacking) {
      const progress = Math.min(heavyElapsedSeconds / HEAVY_DURATION_SECONDS, 1);
      poseHeavy(progress, heavyChargeFraction);
      if (progress >= 1) {
        body.position.z = 0;
        comboWindowExpiresAt = 0;
      }
    }

    poseOverlays();
    applyClipPose(deltaSeconds);

    // Action entry crossfade: blend from the pose captured when the
    // attack/combo/skill started into anticipation. Chained combos
    // therefore flow out of the previous follow-through, no snap.
    if (poseBlendFrom && deltaSeconds > 0) {
      poseBlendFrom.elapsedSeconds += deltaSeconds;
      const blendProgress = Math.min(
        1,
        poseBlendFrom.elapsedSeconds / poseBlendFrom.durationSeconds,
      );
      const blendWeight =
        blendProgress * blendProgress * (3 - 2 * blendProgress);
      smoothJoints.forEach((joint, jointIndex) => {
        const from = poseBlendFrom?.rotations[jointIndex];
        if (!from) return;
        (['x', 'y', 'z'] as const).forEach((axis) => {
          let delta = joint.rotation[axis] - from[axis];
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          joint.rotation[axis] = from[axis] + delta * blendWeight;
        });
      });
      body.position.lerpVectors(poseBlendFrom.bodyPosition, body.position, blendWeight);
      if (blendProgress >= 1) {
        poseBlendFrom = null;
      }
    }

    // Secondary motion: scabbard + topknot sway against body motion.
    scabbard.rotation.x = 0.38 + Math.sin(elapsedSeconds * 2.1) * 0.03 -
      (locomoting ? Math.sin(walkPhase) * 0.07 : 0);
    topknot.rotation.x = Math.sin(elapsedSeconds * 1.9) * 0.025 -
      (locomoting ? Math.abs(Math.sin(walkPhase)) * 0.06 : 0);
    topknot.rotation.z = Math.sin(elapsedSeconds * 1.6) * 0.03;
    // Ponytail sway: the three strand layers pivot at the tie with
    // phase lag between them, streaming back with speed and whipping
    // during whirlwind. Tips travel furthest, roots stay tied.
    const tailStream = Math.min(1, locomotionSpeed / 6);
    const tailWhip = activeSkill?.id === 'whirlwind' ? 0.55 : 0;
    ponytailStrandGroups.forEach((strandGroup, layerIndex) => {
      const lag = layerIndex * 0.7;
      strandGroup.rotation.x =
        -0.06 + tailStream * (0.14 + layerIndex * 0.05) +
        Math.sin(elapsedSeconds * 2.3 - lag + (locomoting ? walkPhase * 0.9 : 0)) *
          (0.03 + tailStream * 0.05 + tailWhip * 0.14);
      strandGroup.rotation.z =
        0.04 + tailStream * 0.12 +
        Math.sin(elapsedSeconds * 1.8 - lag + (locomoting ? walkPhase * 0.7 : 0)) *
        (0.035 + tailStream * 0.08 + tailWhip * 0.2);
      strandGroup.rotation.y =
        0.05 + tailStream * 0.16 +
        Math.sin(elapsedSeconds * 1.45 - lag) * (0.02 + tailStream * 0.05);
    });

    // Animation smoothing / crossfade: blend previous pose toward the
    // target pose. Attacks/deflects stay snappy, idle settles soft.
    if (deltaSeconds > 0) {
      // Strike tracks are already fast; smoothing mainly removes
      // state-entry snaps, so attacks no longer need a hard rate
      // that made anticipation/recovery look stiff.
      const smoothingRate =
        dodgeElapsedSeconds < 0.34 || deflectElapsedSeconds < 0.38
          ? 28
          : attacking || comboMove || activeSkill || heavyAttacking
            ? 21
            : locomoting
              ? 17
              : 10;
      const blend = 1 - Math.exp(-deltaSeconds * smoothingRate);
      smoothJoints.forEach((joint, jointIndex) => {
        const previous = previousRotations[jointIndex];
        (['x', 'y', 'z'] as const).forEach((axis) => {
          let delta = joint.rotation[axis] - previous[axis];
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          joint.rotation[axis] = previous[axis] + delta * blend;
        });
      });
      body.position.lerpVectors(previousBodyPosition, body.position, blend);
    }

    // Cape cloth: feed real movement (velocity in hero-local space +
    // turn rate) so it trails, swings on turns, and settles at rest.
    // Locomotion without translation (screenshot harness) synthesizes
    // forward speed from the gait so the drape still reads.
    const updateCloth = equipped.back?.userData.updateCloth as CapeUpdate | undefined;
    if (updateCloth && deltaSeconds > 0) {
      let velocityX = 0;
      let velocityZ = 0;
      let turnRate = 0;
      if (hasPreviousTransform) {
        const worldDeltaX = group.position.x - previousGroupPosition.x;
        const worldDeltaZ = group.position.z - previousGroupPosition.z;
        const facingSin = Math.sin(group.rotation.y);
        const facingCos = Math.cos(group.rotation.y);
        velocityX = (worldDeltaX * facingCos - worldDeltaZ * facingSin) / deltaSeconds;
        velocityZ = (worldDeltaX * facingSin + worldDeltaZ * facingCos) / deltaSeconds;
        let rotationDelta = group.rotation.y - previousGroupRotationY;
        while (rotationDelta > Math.PI) rotationDelta -= Math.PI * 2;
        while (rotationDelta < -Math.PI) rotationDelta += Math.PI * 2;
        turnRate = Math.max(-4, Math.min(4, rotationDelta / deltaSeconds));
      }
      const measuredSpeed = Math.hypot(velocityX, velocityZ);
      if (locomoting && measuredSpeed < 0.4) {
        velocityZ = locomotionSpeed;
        velocityX = 0;
      }
      const speedFraction = Math.max(
        0,
        Math.min(1, Math.max(measuredSpeed, locomotionSpeed) / 7.2),
      );
      updateCloth(deltaSeconds, {
        velocityX: Math.max(-4, Math.min(4, velocityX)),
        velocityZ: Math.max(-1.5, Math.min(4.5, velocityZ)),
        turnRate,
        speedFraction,
      });
    }
    previousGroupPosition.copy(group.position);
    previousGroupRotationY = group.rotation.y;
    hasPreviousTransform = true;
  }

  update(0);
  return {
    group,
    attachPoints,
    equipped,
    equip,
    setMoving,
    setMoveSpeed,
    playAttack,
    beginCharge,
    releaseHeavy,
    cancelCharge,
    isCharging,
    playSkill,
    playFinisher,
    playDodge,
    setBlocking,
    playDeflect,
    playHit,
    playStagger,
    playKnockdown,
    playDeath,
    playPotion,
    playInteract,
    playVictory,
    playComboMove,
    revive,
    isBusy,
    update,
  };
}
