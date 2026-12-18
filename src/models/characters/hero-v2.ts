import * as THREE from 'three';
import type { FinisherAnimStyle } from '../../data/finishers';
import type { ComboAnimId, EquipmentSlot, HeroAnimationState, HeroSkillId } from '../../game/types';
import {
  LocomotionClips,
  clipDuration,
  isArmJoint,
  sampleClip,
} from '../../game/animation/clip-player';
import { contactShadow, groupAt } from '../helpers';
import { emissiveMaterial } from '../materials';
import { VerletCloth, type ClothMotion } from '../cloth';
import type { CapeUpdate } from '../equipment/capes';
import type { HeroRig } from './hero';

// Renjiro v2 — faithful faceted low-poly sculpted character matching
// Hoang's reference art:
//   - Crisp flat-shaded angular anatomy with vertex-painted shading
//   - Deep ink-black shadow band across eyes & nose bridge + tight jaw beard
//   - Wild jagged parted bangs + high crimson-tied sweeping windblown ponytail
//   - Broad bare muscular chest + bare left shoulder (slipped robe sleeve)
//   - Wide flared 3/4 right haori sleeve with turned cuff
//   - Layered crimson obi sash + lower red band + 4 flowing Verlet ribbon tails
//   - Wide knife-pleated charcoal hakama + bare feet in wooden geta sandals
//   - Dramatic shredded/tattered black raven-wing back mantle (Verlet cloth)
//   - 100% procedural (zero external .glb dependencies), full HeroRig API

export type HeroV2ShowcasePose =
  | 'a-pose'
  | 'guard'
  | 'walk'
  | 'run'
  | 'attack'
  | 'whirlwind'
  | null;

interface RingStop {
  y: number;
  radiusX: number;
  radiusZ: number;
  centerX?: number;
  centerZ?: number;
}

type RingVertexModifier = (
  vertex: THREE.Vector3,
  theta: number,
  rowT: number,
  color: THREE.Color,
) => void;

type SphereVertexModifier = (
  vertex: THREE.Vector3,
  unitVertex: THREE.Vector3,
  color: THREE.Color,
) => void;

// Shared flat-shaded vertex-colored material cache (lightweight & fast).
const v2MaterialCache = new Map<string, THREE.MeshStandardMaterial>();
function v2Material(
  finish: 'skin' | 'cloth' | 'hair' | 'sash' | 'wood',
  doubleSide = false,
): THREE.MeshStandardMaterial {
  const key = `${finish}:${doubleSide ? '2' : '1'}`;
  const cached = v2MaterialCache.get(key);
  if (cached) return cached;
  const presets: Record<typeof finish, { roughness: number; metalness: number }> = {
    skin: { roughness: 0.72, metalness: 0.0 },
    cloth: { roughness: 0.94, metalness: 0.02 },
    hair: { roughness: 0.86, metalness: 0.05 },
    sash: { roughness: 0.88, metalness: 0.02 },
    wood: { roughness: 0.84, metalness: 0.03 },
  };
  const preset = presets[finish];
  const created = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    flatShading: true,
    roughness: preset.roughness,
    metalness: preset.metalness,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  v2MaterialCache.set(key, created);
  return created;
}

// Convert indexed geometry with per-vertex colors into crisp non-indexed
// flat-shaded faces while preserving vertex-painted AO and gradients.
function finalizeFaceted(
  geometry: THREE.BufferGeometry,
  material: THREE.MeshStandardMaterial,
): THREE.Mesh {
  const faceted = geometry.index ? geometry.toNonIndexed() : geometry;
  faceted.computeVertexNormals();
  const mesh = new THREE.Mesh(faceted, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Sculpted low-poly loft from stacked elliptical rings with optional
// pleats, custom anatomy modifier, and per-vertex color painting.
function facetedRingMesh(
  profile: RingStop[],
  baseHex: number,
  options: {
    finish?: 'skin' | 'cloth' | 'hair' | 'sash' | 'wood';
    doubleSide?: boolean;
    segments?: number;
    pleatCount?: number;
    pleatAmp?: number;
    pleatPhase?: number;
    pleatDarken?: number;
    capTop?: boolean;
    capBottom?: boolean;
    modifier?: RingVertexModifier;
  } = {},
): THREE.Mesh {
  const segments = options.segments ?? 14;
  const baseColor = new THREE.Color(baseHex);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const scratchColor = new THREE.Color();
  const scratchVertex = new THREE.Vector3();

  profile.forEach((ring, ringIndex) => {
    const rowT = profile.length > 1 ? ringIndex / (profile.length - 1) : 0;
    for (let segmentIndex = 0; segmentIndex <= segments; segmentIndex += 1) {
      const theta = (segmentIndex / segments) * Math.PI * 2;
      let pleat = 1;
      let pleatWave = 0;
      if (options.pleatCount) {
        pleatWave = Math.cos(theta * options.pleatCount + (options.pleatPhase ?? 0));
        pleat += pleatWave * (options.pleatAmp ?? 0.06);
      }
      scratchVertex.set(
        Math.sin(theta) * ring.radiusX * pleat + (ring.centerX ?? 0),
        ring.y,
        Math.cos(theta) * ring.radiusZ * pleat + (ring.centerZ ?? 0),
      );
      scratchColor.copy(baseColor);
      if (options.pleatCount && options.pleatDarken) {
        const valley = Math.max(0, -pleatWave);
        scratchColor.multiplyScalar(1 - valley * options.pleatDarken);
      }
      options.modifier?.(scratchVertex, theta, rowT, scratchColor);
      positions.push(scratchVertex.x, scratchVertex.y, scratchVertex.z);
      colors.push(scratchColor.r, scratchColor.g, scratchColor.b);
    }
  });

  const stride = segments + 1;
  for (let ringIndex = 0; ringIndex < profile.length - 1; ringIndex += 1) {
    for (let segmentIndex = 0; segmentIndex < segments; segmentIndex += 1) {
      const first = ringIndex * stride + segmentIndex;
      const second = first + 1;
      const third = first + stride;
      const fourth = third + 1;
      indices.push(first, second, third, second, fourth, third);
    }
  }

  const addCap = (ring: RingStop, flip: boolean): void => {
    const centerIndex = positions.length / 3;
    positions.push(ring.centerX ?? 0, ring.y, ring.centerZ ?? 0);
    const capColor = baseColor.clone().multiplyScalar(0.84);
    colors.push(capColor.r, capColor.g, capColor.b);
    const ringStart = flip ? (profile.length - 1) * stride : 0;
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
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return finalizeFaceted(geometry, v2Material(options.finish ?? 'cloth', options.doubleSide));
}

// Sculpted low-poly deformed sphere with per-vertex color painting.
function facetedSphere(
  radiusX: number,
  radiusY: number,
  radiusZ: number,
  baseHex: number,
  position: [number, number, number],
  options: {
    finish?: 'skin' | 'cloth' | 'hair' | 'sash' | 'wood';
    widthSegments?: number;
    heightSegments?: number;
    modifier?: SphereVertexModifier;
  } = {},
): THREE.Mesh {
  const geometry = new THREE.SphereGeometry(
    1,
    options.widthSegments ?? 12,
    options.heightSegments ?? 10,
  );
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const baseColor = new THREE.Color(baseHex);
  const colors = new Float32Array(posAttr.count * 3);
  const unitVertex = new THREE.Vector3();
  const scaledVertex = new THREE.Vector3();
  const vertexColor = new THREE.Color();

  for (let vertexIndex = 0; vertexIndex < posAttr.count; vertexIndex += 1) {
    unitVertex.set(
      posAttr.getX(vertexIndex),
      posAttr.getY(vertexIndex),
      posAttr.getZ(vertexIndex),
    );
    scaledVertex.set(
      unitVertex.x * radiusX,
      unitVertex.y * radiusY,
      unitVertex.z * radiusZ,
    );
    vertexColor.copy(baseColor);
    options.modifier?.(scaledVertex, unitVertex, vertexColor);
    posAttr.setXYZ(vertexIndex, scaledVertex.x, scaledVertex.y, scaledVertex.z);
    colors[vertexIndex * 3] = vertexColor.r;
    colors[vertexIndex * 3 + 1] = vertexColor.g;
    colors[vertexIndex * 3 + 2] = vertexColor.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = finalizeFaceted(geometry, v2Material(options.finish ?? 'skin'));
  mesh.position.set(position[0], position[1], position[2]);
  return mesh;
}

// Crisp 3D faceted hair/cloth blade along a curve: diamond cross-section
// tapering to a sharp razor point with subtle color variation along length.
function facetedBlade(
  points: Array<[number, number, number]>,
  widthStart: number,
  widthMid: number,
  thickness: number,
  rootHex: number,
  tipHex: number,
  options: {
    finish?: 'hair' | 'cloth' | 'sash';
    segments?: number;
    twist?: number;
    rollOffset?: number;
    notches?: Array<{ t: number; scale: number }>;
  } = {},
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([pointX, pointY, pointZ]) => new THREE.Vector3(pointX, pointY, pointZ)),
  );
  const segments = options.segments ?? 9;
  const rootColor = new THREE.Color(rootHex);
  const tipColor = new THREE.Color(tipHex);
  const ridgeColor = new THREE.Color();
  const edgeColor = new THREE.Color();
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const upHint = new THREE.Vector3(0, 0, 1);
  const sideAxis = new THREE.Vector3();
  const normalAxis = new THREE.Vector3();
  const rotatedSide = new THREE.Vector3();
  const rotatedNormal = new THREE.Vector3();

  for (let segIndex = 0; segIndex <= segments; segIndex += 1) {
    const t = segIndex / segments;
    const center = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();

    if (Math.abs(tangent.dot(upHint)) > 0.92) {
      sideAxis.set(1, 0, 0);
    } else {
      sideAxis.crossVectors(upHint, tangent).normalize();
    }
    normalAxis.crossVectors(tangent, sideAxis).normalize();

    const roll = (options.rollOffset ?? 0) + (options.twist ?? 0) * t;
    const cosRoll = Math.cos(roll);
    const sinRoll = Math.sin(roll);
    rotatedSide
      .copy(sideAxis)
      .multiplyScalar(cosRoll)
      .addScaledVector(normalAxis, sinRoll);
    rotatedNormal
      .copy(normalAxis)
      .multiplyScalar(cosRoll)
      .addScaledVector(sideAxis, -sinRoll);

    // Taper smoothly from root -> bulge -> razor tip.
    let halfWidth =
      t < 0.35
        ? THREE.MathUtils.lerp(widthStart, widthMid, t / 0.35) * 0.5
        : widthMid * 0.5 * Math.pow(1 - (t - 0.35) / 0.65, 1.15);
    if (options.notches) {
      for (const notch of options.notches) {
        const dist = Math.abs(t - notch.t);
        if (dist < 0.08) {
          halfWidth *= THREE.MathUtils.lerp(notch.scale, 1, dist / 0.08);
        }
      }
    }
    const halfThick = thickness * 0.5 * (1 - t * 0.88);
    ridgeColor.copy(rootColor).lerp(tipColor, t).multiplyScalar(1.12);
    edgeColor.copy(rootColor).lerp(tipColor, t).multiplyScalar(0.82);

    // 4-point diamond ring: left edge, front ridge, right edge, back ridge.
    const ringOffsets = [
      { vec: rotatedSide.clone().multiplyScalar(-halfWidth), col: edgeColor },
      { vec: rotatedNormal.clone().multiplyScalar(halfThick), col: ridgeColor },
      { vec: rotatedSide.clone().multiplyScalar(halfWidth), col: edgeColor },
      { vec: rotatedNormal.clone().multiplyScalar(-halfThick), col: edgeColor },
    ];
    for (const point of ringOffsets) {
      positions.push(center.x + point.vec.x, center.y + point.vec.y, center.z + point.vec.z);
      colors.push(point.col.r, point.col.g, point.col.b);
    }
  }

  for (let segIndex = 0; segIndex < segments; segIndex += 1) {
    const base = segIndex * 4;
    const next = (segIndex + 1) * 4;
    for (let side = 0; side < 4; side += 1) {
      const nextSide = (side + 1) % 4;
      indices.push(
        base + side,
        base + nextSide,
        next + side,
        base + nextSide,
        next + nextSide,
        next + side,
      );
    }
  }

  // Sharp tip vertex.
  const tipPoint = curve.getPointAt(1);
  const tipIndex = positions.length / 3;
  positions.push(tipPoint.x, tipPoint.y, tipPoint.z);
  colors.push(tipColor.r, tipColor.g, tipColor.b);
  const lastRing = segments * 4;
  for (let side = 0; side < 4; side += 1) {
    const nextSide = (side + 1) % 4;
    indices.push(lastRing + side, lastRing + nextSide, tipIndex);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return finalizeFaceted(geometry, v2Material(options.finish ?? 'hair', true));
}

// Faceted low-poly box with optional per-vertex color & taper.
function facetedBox(
  width: number,
  height: number,
  depth: number,
  hex: number,
  position: [number, number, number],
  finish: 'skin' | 'cloth' | 'hair' | 'sash' | 'wood' = 'wood',
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const baseColor = new THREE.Color(hex);
  const colors = new Float32Array(posAttr.count * 3);
  for (let vertexIndex = 0; vertexIndex < posAttr.count; vertexIndex += 1) {
    const shade = posAttr.getY(vertexIndex) > 0 ? 1.05 : 0.85;
    colors[vertexIndex * 3] = baseColor.r * shade;
    colors[vertexIndex * 3 + 1] = baseColor.g * shade;
    colors[vertexIndex * 3 + 2] = baseColor.b * shade;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = finalizeFaceted(geometry, v2Material(finish));
  mesh.position.set(position[0], position[1], position[2]);
  return mesh;
}

// Faceted folded cloth band along a 3D curve (lapels, sash folds, trims).
function facetedRibbon(
  points: Array<[number, number, number]>,
  widthStart: number,
  widthEnd: number,
  hex: number,
  options: {
    finish?: 'cloth' | 'sash' | 'hair';
    segments?: number;
    thickness?: number;
    bulgeZ?: number;
  } = {},
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([pointX, pointY, pointZ]) => new THREE.Vector3(pointX, pointY, pointZ)),
  );
  const segments = options.segments ?? 12;
  const bulgeZ = options.bulgeZ ?? 0.012;
  const baseColor = new THREE.Color(hex);
  const darkColor = baseColor.clone().multiplyScalar(0.76);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let segIndex = 0; segIndex <= segments; segIndex += 1) {
    const t = segIndex / segments;
    const center = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const perp = new THREE.Vector3(-tangent.y, tangent.x, 0);
    if (perp.lengthSq() < 0.0001) perp.set(1, 0, 0);
    perp.normalize();
    const halfWidth = THREE.MathUtils.lerp(widthStart, widthEnd, t) * 0.5;
    const leftX = center.x - perp.x * halfWidth;
    const leftY = center.y - perp.y * halfWidth;
    const rightX = center.x + perp.x * halfWidth;
    const rightY = center.y + perp.y * halfWidth;

    // 3 vertices across width: left edge, raised center crease, right edge.
    positions.push(
      leftX, leftY, center.z,
      center.x, center.y, center.z + bulgeZ,
      rightX, rightY, center.z,
    );
    colors.push(
      darkColor.r, darkColor.g, darkColor.b,
      baseColor.r, baseColor.g, baseColor.b,
      darkColor.r, darkColor.g, darkColor.b,
    );
  }
  for (let segIndex = 0; segIndex < segments; segIndex += 1) {
    const base = segIndex * 3;
    const next = base + 3;
    indices.push(base, base + 1, next, base + 1, next + 1, next);
    indices.push(base + 1, base + 2, next + 1, base + 2, next + 2, next + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return finalizeFaceted(geometry, v2Material(options.finish ?? 'cloth', true));
}

// --- Reference color palette (sampled directly from image_fd4ba4d9.jpeg) ---
const SKIN_LIGHT = 0xd6a687;
const SKIN_SHADE = 0xa87556;
const SKIN_DEEP = 0x7b4f3a;
const FACE_SHADOW = 0x0b0c10;
const HAIR_DARK = 0x15181e;
const HAIR_HIGHLIGHT = 0x242933;
const HAIR_TIP = 0x0d0f14;
const ROBE_BASE = 0x1c2028;
const ROBE_DARK = 0x12151b;
const HAKAMA_BASE = 0x181c23;
const OBI_RED = 0x992023;
const OBI_DARK = 0x621115;
const GETA_WOOD = 0x865031;
const GETA_TOOTH = 0x59321b;
const CLOAK_BASE = 0x15181f;

// --- Torso profile: broad muscular V-tapered athletic chest ---
const V2_TORSO_PROFILE: RingStop[] = [
  { y: 0.06, radiusX: 0.132, radiusZ: 0.088 },
  { y: 0.16, radiusX: 0.142, radiusZ: 0.094 },
  { y: 0.27, radiusX: 0.158, radiusZ: 0.102 },
  { y: 0.37, radiusX: 0.182, radiusZ: 0.11 },
  { y: 0.47, radiusX: 0.208, radiusZ: 0.118 },
  { y: 0.555, radiusX: 0.214, radiusZ: 0.12 },
  { y: 0.615, radiusX: 0.194, radiusZ: 0.11 },
  { y: 0.658, radiusX: 0.148, radiusZ: 0.092 },
  { y: 0.692, radiusX: 0.092, radiusZ: 0.072 },
  { y: 0.72, radiusX: 0.064, radiusZ: 0.058 },
];

function buildSculptedTorso(): THREE.Mesh {
  const shadeColor = new THREE.Color(SKIN_SHADE);
  const deepColor = new THREE.Color(SKIN_DEEP);
  return facetedRingMesh(V2_TORSO_PROFILE, SKIN_LIGHT, {
    finish: 'skin',
    segments: 16,
    capTop: true,
    capBottom: true,
    modifier: (vertex, _theta, _rowT, color) => {
      // Sculpted pectoral planes + sternum valley + under-pec shelf.
      if (vertex.z > 0.015 && vertex.y > 0.36 && vertex.y < 0.66) {
        const pecVertical = Math.sin(((vertex.y - 0.37) / 0.28) * Math.PI);
        const pecLobe = Math.exp(-Math.pow((Math.abs(vertex.x) - 0.092) / 0.08, 2));
        vertex.z += pecLobe * pecVertical * 0.028;
        // Sternum valley crease.
        const sternum = Math.exp(-Math.pow(vertex.x / 0.024, 2)) * pecVertical;
        vertex.z -= sternum * 0.01;
        color.lerp(shadeColor, sternum * 0.42);
        // Under-pec shadow shelf.
        const underPec = Math.exp(-Math.pow((vertex.y - 0.425) / 0.026, 2)) * pecLobe;
        vertex.z -= underPec * 0.016;
        color.lerp(shadeColor, underPec * 0.55);
      }
      // Subtle linea alba + ribcage shading below the chest.
      if (vertex.z > 0.02 && vertex.y > 0.16 && vertex.y <= 0.4) {
        const centerShadow = Math.exp(-Math.pow(vertex.x / 0.028, 2)) * 0.24;
        const sideShadow = Math.min(1, Math.abs(vertex.x) / 0.16) * 0.32;
        color.lerp(shadeColor, centerShadow + sideShadow);
        vertex.z *= 0.96;
      }
      // Neck pit + clavicle hollow shadow.
      if (vertex.z > 0 && vertex.y > 0.58 && vertex.y < 0.71) {
        const hollow = Math.exp(-Math.pow(vertex.x / 0.05, 2)) *
          Math.exp(-Math.pow((vertex.y - 0.635) / 0.04, 2));
        vertex.z -= hollow * 0.014;
        color.lerp(deepColor, hollow * 0.45);
      }
      // Flatten upper back slightly so the robe & tattered mantle sit cleanly.
      if (vertex.z < 0) {
        vertex.z *= 0.88;
        color.lerp(shadeColor, 0.35);
      }
    },
  });
}

// Asymmetric open black ronin haori shell:
//   - Right shoulder (-X, viewer's left) fully covered
//   - Wide sharp diagonal V open across the bare muscular chest
//   - Left shoulder (+X, viewer's right) COMPLETELY BARE; robe slips
//     diagonally below the bare left pec down to the waist sash.
function buildAsymmetricRobeShell(): THREE.Group {
  const group = new THREE.Group();
  const rows = 12;
  const columns = 24;
  const bottomY = 0.04;

  const radiusAtY = (targetY: number): { radiusX: number; radiusZ: number } => {
    for (let index = 0; index < V2_TORSO_PROFILE.length - 1; index += 1) {
      const lower = V2_TORSO_PROFILE[index];
      const upper = V2_TORSO_PROFILE[index + 1];
      if (targetY >= lower.y && targetY <= upper.y) {
        const blend = (targetY - lower.y) / (upper.y - lower.y);
        return {
          radiusX: THREE.MathUtils.lerp(lower.radiusX, upper.radiusX, blend) + 0.017,
          radiusZ: THREE.MathUtils.lerp(lower.radiusZ, upper.radiusZ, blend) + 0.015,
        };
      }
    }
    const last = V2_TORSO_PROFILE[V2_TORSO_PROFILE.length - 1];
    return { radiusX: last.radiusX + 0.017, radiusZ: last.radiusZ + 0.015 };
  };

  // theta = 0 is front (+Z), +theta is hero's left (+X), -theta is hero's right (-X).
  // Asymmetric V: right edge climbs steeply to the right shoulder (-X),
  // left edge drops low under the bare left pectoral (+X).
  const rightEdgeAngle = (targetY: number): number => {
    const t = THREE.MathUtils.clamp((targetY - 0.14) / 0.5, 0, 1);
    return -(0.04 + t * 0.92);
  };
  const leftEdgeAngle = (targetY: number): number => {
    const t = THREE.MathUtils.clamp((targetY - 0.14) / 0.32, 0, 1);
    return 0.06 + t * 1.48;
  };
  const topHeightAtTheta = (theta: number): number => {
    // Wrap theta into [-PI, PI].
    const wrapped = Math.atan2(Math.sin(theta), Math.cos(theta));
    // Hero's left shoulder (+X, wrapped around +PI/2) dips deeply so the entire
    // left shoulder, collarbone & upper chest stay completely bare.
    const leftShoulderDip =
      Math.exp(-Math.pow((wrapped - 1.32) / 0.85, 2)) * 0.34;
    const backNeckDip =
      Math.exp(-Math.pow((Math.abs(wrapped) - Math.PI) / 0.7, 2)) * 0.06;
    return 0.648 - leftShoulderDip - backNeckDip;
  };

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const baseColor = new THREE.Color(ROBE_BASE);
  const darkColor = new THREE.Color(ROBE_DARK);
  const scratchColor = new THREE.Color();

  for (let rowIndex = 0; rowIndex <= rows; rowIndex += 1) {
    const rowT = rowIndex / rows;
    for (let colIndex = 0; colIndex <= columns; colIndex += 1) {
      const colT = colIndex / columns;
      let theta = 0.4 + colT * (Math.PI * 2 - 0.8);
      let vertexY = bottomY;
      for (let pass = 0; pass < 2; pass += 1) {
        vertexY = bottomY + (topHeightAtTheta(theta) - bottomY) * rowT;
        const startTheta = leftEdgeAngle(vertexY);
        const endTheta = Math.PI * 2 + rightEdgeAngle(vertexY);
        theta = startTheta + colT * Math.max(0.4, endTheta - startTheta);
      }
      const { radiusX, radiusZ } = radiusAtY(vertexY);
      const foldWave = Math.sin(theta * 7 + rowT * 2.4);
      const foldScale = 1 + foldWave * 0.018 * (0.4 + rowT * 0.6);
      positions.push(
        Math.sin(theta) * radiusX * foldScale,
        vertexY,
        Math.cos(theta) * radiusZ * foldScale - 0.004,
      );
      scratchColor.copy(baseColor);
      if (foldWave < 0) scratchColor.lerp(darkColor, -foldWave * 0.65);
      colors.push(scratchColor.r, scratchColor.g, scratchColor.b);
    }
  }

  const stride = columns + 1;
  for (let rowIndex = 0; rowIndex < rows; rowIndex += 1) {
    for (let colIndex = 0; colIndex < columns; colIndex += 1) {
      const first = rowIndex * stride + colIndex;
      indices.push(
        first, first + 1, first + stride,
        first + 1, first + stride + 1, first + stride,
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  group.add(finalizeFaceted(geometry, v2Material('cloth', true)));

  // Crisp folded diagonal right lapel sweeping from right collarbone to waist.
  group.add(
    facetedRibbon(
      [
        [-0.145, 0.645, 0.05],
        [-0.15, 0.54, 0.095],
        [-0.105, 0.39, 0.125],
        [-0.045, 0.245, 0.122],
        [0.012, 0.15, 0.112],
      ],
      0.088,
      0.068,
      ROBE_DARK,
      { finish: 'cloth', segments: 10, bulgeZ: 0.015 },
    ),
  );
  // Slipped left diagonal fold crossing below the bare left pec from left upper arm to waist.
  group.add(
    facetedRibbon(
      [
        [0.245, 0.385, 0.045],
        [0.185, 0.315, 0.102],
        [0.102, 0.24, 0.125],
        [0.025, 0.182, 0.122],
        [-0.03, 0.145, 0.112],
      ],
      0.098,
      0.072,
      ROBE_BASE,
      { finish: 'cloth', segments: 10, bulgeZ: 0.018 },
    ),
  );
  // Secondary tucked cloth fold crease under the slipped left lapel.
  group.add(
    facetedRibbon(
      [
        [0.24, 0.335, 0.032],
        [0.175, 0.268, 0.098],
        [0.085, 0.2, 0.12],
        [-0.01, 0.145, 0.112],
      ],
      0.055,
      0.042,
      ROBE_DARK,
      { finish: 'cloth', segments: 8, bulgeZ: 0.012 },
    ),
  );
  // Collar edge hugging the right/back neck (stops cleanly before bare left shoulder).
  group.add(
    facetedRibbon(
      [
        [-0.14, 0.648, 0.048],
        [-0.135, 0.662, -0.025],
        [-0.065, 0.675, -0.078],
        [0.02, 0.668, -0.085],
        [0.115, 0.635, -0.068],
      ],
      0.052,
      0.038,
      ROBE_DARK,
      { finish: 'cloth', segments: 8, bulgeZ: 0.012 },
    ),
  );
  // Black hip skirt peeking between the upper crimson obi and lower red band.
  const hipSkirt = facetedRingMesh(
    [
      { y: -0.095, radiusX: 0.205, radiusZ: 0.132 },
      { y: -0.01, radiusX: 0.194, radiusZ: 0.125 },
      { y: 0.065, radiusX: 0.178, radiusZ: 0.116 },
    ],
    ROBE_BASE,
    { finish: 'cloth', doubleSide: true, segments: 14, pleatCount: 6, pleatAmp: 0.03, pleatDarken: 0.28 },
  );
  group.add(hipSkirt);
  return group;
}

// Layered crimson obi sash + secondary lower hip red band + sculpted knot.
function buildObiSash(): THREE.Group {
  const group = new THREE.Group();
  // Main multi-wrap obi around waist.
  const mainObi = facetedRingMesh(
    [
      { y: 0.065, radiusX: 0.184, radiusZ: 0.129 },
      { y: 0.105, radiusX: 0.192, radiusZ: 0.135 },
      { y: 0.148, radiusX: 0.189, radiusZ: 0.133 },
      { y: 0.186, radiusX: 0.178, radiusZ: 0.124 },
    ],
    OBI_RED,
    {
      finish: 'sash',
      segments: 16,
      pleatCount: 7,
      pleatAmp: 0.025,
      pleatDarken: 0.34,
      modifier: (vertex, theta, rowT, color) => {
        // Diagonal wrap slant matching the reference art.
        vertex.y += Math.sin(theta + 0.5) * 0.014;
        if (rowT < 0.25 || rowT > 0.78) color.multiplyScalar(0.82);
      },
    },
  );
  group.add(mainObi);

  // Diagonal overlapping fold straps across front of the obi.
  group.add(
    facetedRibbon(
      [
        [-0.175, 0.165, 0.062],
        [-0.085, 0.145, 0.138],
        [0.035, 0.125, 0.144],
        [0.148, 0.142, 0.108],
        [0.188, 0.155, 0.035],
      ],
      0.048,
      0.042,
      OBI_RED,
      { finish: 'sash', segments: 10, bulgeZ: 0.012 },
    ),
  );
  group.add(
    facetedRibbon(
      [
        [-0.182, 0.108, 0.052],
        [-0.085, 0.122, 0.135],
        [0.03, 0.095, 0.142],
        [0.145, 0.092, 0.105],
      ],
      0.04,
      0.036,
      OBI_DARK,
      { finish: 'sash', segments: 8, bulgeZ: 0.01 },
    ),
  );

  // Secondary crimson hip band peeking below the black hip skirt (exact ref detail!).
  const lowerObi = facetedRingMesh(
    [
      { y: -0.098, radiusX: 0.208, radiusZ: 0.134 },
      { y: -0.068, radiusX: 0.212, radiusZ: 0.138 },
      { y: -0.042, radiusX: 0.202, radiusZ: 0.131 },
    ],
    OBI_RED,
    {
      finish: 'sash',
      segments: 14,
      modifier: (vertex, theta, _rowT, color) => {
        // Slightly lower at front-center, tucked higher at sides.
        vertex.y -= Math.max(0, Math.cos(theta)) * 0.022;
        if (Math.cos(theta) < 0) color.multiplyScalar(0.75);
      },
    },
  );
  group.add(lowerObi);

  // Sculpted asymmetric sash knot at front-right (-X, viewer's left).
  const knot = facetedSphere(0.056, 0.038, 0.034, OBI_RED, [-0.098, 0.125, 0.132], {
    finish: 'sash',
    widthSegments: 8,
    heightSegments: 6,
  });
  knot.rotation.z = 0.34;
  group.add(knot);

  return group;
}

// Sculpted low-poly head, iconic ink-shadowed upper face & nose bridge,
// tight jaw beard, wild spiky bangs, crimson-tied topknot, and sweeping
// windblown jagged ponytail streaming far to his left (+X).
function buildHeadAndHair(): {
  headGroup: THREE.Group;
  headAttach: THREE.Group;
  topknot: THREE.Group;
  ponytailLayers: THREE.Group[];
} {
  const headGroup = groupAt([0, 0.675, 0]);
  const headCenterY = 0.17;
  const faceShadowColor = new THREE.Color(FACE_SHADOW);
  const skinShadeColor = new THREE.Color(SKIN_SHADE);

  // Muscular neck column with subtle shadow under jaw & collarbones.
  const neck = facetedRingMesh(
    [
      { y: -0.14, radiusX: 0.088, radiusZ: 0.072, centerZ: -0.006 },
      { y: -0.06, radiusX: 0.068, radiusZ: 0.062, centerZ: 0.002 },
      { y: 0.015, radiusX: 0.06, radiusZ: 0.058, centerZ: 0.006 },
      { y: 0.085, radiusX: 0.064, radiusZ: 0.06, centerZ: 0.004 },
    ],
    SKIN_LIGHT,
    {
      finish: 'skin',
      segments: 12,
      modifier: (_vertex, _theta, rowT, color) => {
        if (rowT > 0.62) color.lerp(skinShadeColor, (rowT - 0.62) * 1.45);
        if (rowT < 0.25) color.lerp(skinShadeColor, (0.25 - rowT) * 1.1);
      },
    },
  );
  headGroup.add(neck);

  // Angular low-poly head with vertex-painted ink-black eye & nose-bridge shadow!
  const skull = facetedSphere(0.114, 0.144, 0.122, SKIN_LIGHT, [0, headCenterY, 0], {
    finish: 'skin',
    widthSegments: 14,
    heightSegments: 12,
    modifier: (vertex, unit, color) => {
      // Sculpted angular jaw taper + crisp chin.
      if (unit.y < -0.1) {
        const jawT = (-unit.y - 0.1) / 0.9;
        vertex.x *= 1 - jawT * 0.36;
        vertex.z *= 1 - jawT * 0.12;
      }
      if (unit.y < -0.68 && unit.z > 0.15) {
        vertex.z += 0.012; // defined chin point
      }
      // Subtle cheekbone planes.
      if (unit.y > -0.25 && unit.y < 0.15 && Math.abs(unit.x) > 0.5 && unit.z > 0.15) {
        vertex.x *= 1.04;
      }
      // Slight brow shelf overhanging the shadowed eye sockets.
      if (unit.y > 0.18 && unit.y < 0.45 && unit.z > 0.55) {
        vertex.z += 0.01;
      }
      // Flatten back of skull.
      if (unit.z < -0.35) vertex.z *= 0.91;

      // Iconic reference shadow: deep ink-black band across eyes + forehead
      // and straight down the nose bridge!
      if (unit.z > 0.12) {
        const eyeBand =
          Math.exp(-Math.pow((unit.y - 0.16) / 0.28, 2)) *
          THREE.MathUtils.clamp((unit.z - 0.12) / 0.4, 0, 1);
        const noseBridgeShadow =
          Math.exp(-Math.pow(unit.x / 0.22, 2)) *
          Math.exp(-Math.pow((unit.y + 0.05) / 0.32, 2)) *
          THREE.MathUtils.clamp((unit.z - 0.5) / 0.4, 0, 1);
        const darkness = Math.min(1, eyeBand * 1.15 + noseBridgeShadow * 0.95);
        color.lerp(faceShadowColor, darkness);
        // Subtle lower-cheek warm shading.
        if (unit.y < -0.45) {
          color.lerp(skinShadeColor, (-unit.y - 0.45) * 0.7);
        }
      } else {
        color.lerp(skinShadeColor, 0.4);
      }
    },
  });
  headGroup.add(skull);

  // Sculpted angular nose with ink-black shadow down the bridge (exact ref match!).
  const nose = facetedSphere(0.018, 0.044, 0.028, SKIN_LIGHT, [0, headCenterY - 0.016, 0.114], {
    finish: 'skin',
    widthSegments: 6,
    heightSegments: 6,
    modifier: (vertex, unit, color) => {
      if (unit.y > 0.2) vertex.x *= 0.65;
      if (unit.y < -0.4) vertex.z *= 1.18;
      // Dark shadow running down the bridge, lightening only at the very tip underside.
      const shadowWeight = THREE.MathUtils.clamp((unit.y + 0.72) / 1.1, 0.18, 1);
      color.lerp(faceShadowColor, shadowWeight * 0.92);
    },
  });
  nose.rotation.x = 0.12;
  headGroup.add(nose);

  // Subtle muted mouth line on the lit lower face.
  headGroup.add(
    facetedBox(0.032, 0.006, 0.009, 0x7c5440, [0, headCenterY - 0.072, 0.114], 'skin'),
  );

  // Tight sculpted low-poly jaw beard hugging the chin & lower jaw cleanly
  // (NOT a giant round sphere — matches the sharp trimmed beard in ref!).
  const beard = facetedRingMesh(
    [
      { y: headCenterY - 0.156, radiusX: 0.032, radiusZ: 0.042, centerZ: 0.018 },
      { y: headCenterY - 0.132, radiusX: 0.072, radiusZ: 0.082, centerZ: 0.016 },
      { y: headCenterY - 0.102, radiusX: 0.098, radiusZ: 0.104, centerZ: 0.012 },
      { y: headCenterY - 0.068, radiusX: 0.112, radiusZ: 0.114, centerZ: 0.004 },
    ],
    HAIR_DARK,
    {
      finish: 'hair',
      segments: 12,
      capBottom: true,
      modifier: (vertex, theta, rowT) => {
        // Dip below the mouth in front so cheeks & mouth stay clearly visible.
        const frontness = Math.max(0, Math.cos(theta));
        if (rowT > 0.45) {
          vertex.y -= frontness * frontness * (rowT - 0.45) * 0.078;
        }
        // Keep back of jaw tight to the neck.
        if (Math.cos(theta) < -0.25) {
          vertex.z *= 0.72;
          vertex.y += 0.018 * rowT;
        }
      },
    },
  );
  headGroup.add(beard);

  // Sculpted angular hair cap over crown and back of skull.
  const hairCap = facetedSphere(0.124, 0.122, 0.13, HAIR_DARK, [0, headCenterY + 0.056, -0.022], {
    finish: 'hair',
    widthSegments: 12,
    heightSegments: 10,
    modifier: (vertex, unit, color) => {
      if (unit.z > 0.25 && unit.y < 0.05) {
        vertex.z *= 0.8;
        vertex.y += 0.02;
      }
      if (unit.y > 0.45) color.setHex(HAIR_HIGHLIGHT);
      if (unit.z < -0.35 && unit.y < 0) vertex.y *= 1.32;
    },
  });
  hairCap.rotation.x = -0.1;
  headGroup.add(hairCap);

  // Wild jagged parted bangs & spiky side locks flaring outward past cheekbones!
  const fringeSpecs: Array<{
    points: Array<[number, number, number]>;
    w0: number;
    w1: number;
    thick: number;
    roll?: number;
  }> = [
    // Center bangs hanging down over shadowed eyes & nose bridge.
    {
      points: [
        [-0.012, headCenterY + 0.142, 0.078],
        [-0.022, headCenterY + 0.085, 0.126],
        [-0.015, headCenterY + 0.012, 0.134],
      ],
      w0: 0.044, w1: 0.036, thick: 0.018,
    },
    {
      points: [
        [0.015, headCenterY + 0.144, 0.078],
        [0.032, headCenterY + 0.082, 0.125],
        [0.024, headCenterY + 0.018, 0.132],
      ],
      w0: 0.044, w1: 0.034, thick: 0.018,
    },
    // Right-side (-X) spiky flaring bangs + cheekbone framing locks.
    {
      points: [
        [-0.042, headCenterY + 0.138, 0.068],
        [-0.085, headCenterY + 0.078, 0.108],
        [-0.128, headCenterY + 0.005, 0.098],
      ],
      w0: 0.054, w1: 0.042, thick: 0.022, roll: 0.2,
    },
    {
      points: [
        [-0.072, headCenterY + 0.118, 0.045],
        [-0.128, headCenterY + 0.04, 0.072],
        [-0.195, headCenterY - 0.038, 0.045],
      ],
      w0: 0.064, w1: 0.048, thick: 0.024, roll: 0.35,
    },
    {
      points: [
        [-0.088, headCenterY + 0.092, 0.02],
        [-0.138, headCenterY - 0.015, 0.042],
        [-0.168, headCenterY - 0.115, 0.035],
      ],
      w0: 0.058, w1: 0.044, thick: 0.02, roll: 0.25,
    },
    {
      points: [
        [-0.096, headCenterY + 0.065, -0.005],
        [-0.125, headCenterY - 0.05, 0.018],
        [-0.122, headCenterY - 0.158, 0.038],
      ],
      w0: 0.048, w1: 0.036, thick: 0.018,
    },
    // Left-side (+X) spiky flaring bangs + cheekbone framing locks.
    {
      points: [
        [0.045, headCenterY + 0.138, 0.068],
        [0.09, headCenterY + 0.078, 0.106],
        [0.135, headCenterY + 0.008, 0.092],
      ],
      w0: 0.054, w1: 0.042, thick: 0.022, roll: -0.2,
    },
    {
      points: [
        [0.075, headCenterY + 0.116, 0.042],
        [0.132, headCenterY + 0.042, 0.066],
        [0.192, headCenterY - 0.028, 0.038],
      ],
      w0: 0.062, w1: 0.046, thick: 0.024, roll: -0.35,
    },
    {
      points: [
        [0.09, headCenterY + 0.09, 0.016],
        [0.135, headCenterY - 0.015, 0.035],
        [0.162, headCenterY - 0.105, 0.025],
      ],
      w0: 0.054, w1: 0.04, thick: 0.02, roll: -0.25,
    },
    {
      points: [
        [0.098, headCenterY + 0.065, -0.015],
        [0.124, headCenterY - 0.045, 0.008],
        [0.118, headCenterY - 0.142, 0.022],
      ],
      w0: 0.046, w1: 0.034, thick: 0.018,
    },
  ];
  fringeSpecs.forEach((spec, index) => {
    headGroup.add(
      facetedBlade(
        spec.points,
        spec.w0,
        spec.w1,
        spec.thick,
        index % 3 === 0 ? HAIR_HIGHLIGHT : HAIR_DARK,
        HAIR_TIP,
        { finish: 'hair', segments: 6, rollOffset: spec.roll ?? 0 },
      ),
    );
  });

  // High topknot + crimson cloth tie + MASSIVE dramatic windblown ponytail!
  // Streams boldly up from the crown and cascades diagonally far to his left (+X)
  // past shoulder, arm, and hip in layered razor-tipped blades (exact ref silhouette!).
  const topknot = groupAt([0.012, headCenterY + 0.145, -0.045]);
  const knotBase = facetedSphere(0.058, 0.072, 0.062, HAIR_DARK, [0.008, 0.052, -0.008], {
    finish: 'hair',
    widthSegments: 9,
    heightSegments: 7,
    modifier: (vertex, unit, color) => {
      vertex.x += Math.max(0, unit.y) * 0.028;
      if (unit.y > 0.3) color.setHex(HAIR_HIGHLIGHT);
    },
  });
  topknot.add(knotBase);

  // Crimson cloth hair tie wrapped firmly around the ponytail base.
  const hairTie = facetedRingMesh(
    [
      { y: -0.014, radiusX: 0.052, radiusZ: 0.052 },
      { y: 0.0, radiusX: 0.058, radiusZ: 0.058 },
      { y: 0.018, radiusX: 0.052, radiusZ: 0.052 },
    ],
    OBI_RED,
    { finish: 'sash', segments: 10 },
  );
  hairTie.position.set(0.006, 0.018, -0.008);
  hairTie.rotation.set(-0.35, 0, -0.25);
  topknot.add(hairTie);

  // 4 staggered sway groups for rich wave motion through the ponytail blades.
  const ponytailLayers: THREE.Group[] = [];
  for (let layerIndex = 0; layerIndex < 4; layerIndex += 1) {
    const layer = groupAt([0.014, 0.048, -0.016]);
    ponytailLayers.push(layer);
    topknot.add(layer);
  }

  // Sculpted jagged cascading hair blades radiating from the topknot far out to +X / -Z.
  // [layer, width0, widthMid, thickness, points]
  const ponytailBlades: Array<{
    layer: number;
    w0: number;
    wMid: number;
    thick: number;
    highlight: boolean;
    points: Array<[number, number, number]>;
  }> = [
    // Primary thick core wave sweeping wide to his left (+X) past the elbow/hip.
    {
      layer: 0, w0: 0.145, wMid: 0.21, thick: 0.072, highlight: true,
      points: [
        [0, 0.02, -0.01],
        [0.14, 0.03, -0.06],
        [0.34, -0.15, -0.11],
        [0.54, -0.45, -0.135],
        [0.72, -0.82, -0.15],
        [0.84, -1.16, -0.16],
      ],
    },
    // Upper sweeping crest plume flaring highest & furthest right (+X).
    {
      layer: 1, w0: 0.11, wMid: 0.15, thick: 0.042, highlight: true,
      points: [
        [0.01, 0.04, -0.015],
        [0.18, 0.06, -0.05],
        [0.42, -0.08, -0.09],
        [0.68, -0.32, -0.12],
        [0.9, -0.62, -0.14],
      ],
    },
    // High windblown wisp splitting off the top edge.
    {
      layer: 2, w0: 0.065, wMid: 0.09, thick: 0.026, highlight: false,
      points: [
        [0.03, 0.04, -0.02],
        [0.24, 0.04, -0.065],
        [0.52, -0.12, -0.095],
        [0.78, -0.34, -0.12],
      ],
    },
    // Mid-outer sweeping blade creating dramatic negative-space notches.
    {
      layer: 1, w0: 0.115, wMid: 0.16, thick: 0.045, highlight: false,
      points: [
        [0.0, 0.01, -0.02],
        [0.19, -0.04, -0.08],
        [0.45, -0.26, -0.125],
        [0.69, -0.58, -0.15],
        [0.89, -0.94, -0.165],
      ],
    },
    // Longest outer razor wisp streaming past his left thigh.
    {
      layer: 3, w0: 0.082, wMid: 0.115, thick: 0.032, highlight: true,
      points: [
        [0.01, 0.0, -0.025],
        [0.2, -0.09, -0.09],
        [0.46, -0.38, -0.14],
        [0.7, -0.78, -0.165],
        [0.88, -1.24, -0.18],
      ],
    },
    // Lower-inner heavy mass filling the curve behind his left shoulder.
    {
      layer: 0, w0: 0.13, wMid: 0.175, thick: 0.056, highlight: false,
      points: [
        [-0.01, -0.01, -0.02],
        [0.12, -0.08, -0.085],
        [0.28, -0.32, -0.135],
        [0.44, -0.66, -0.16],
        [0.57, -1.04, -0.17],
      ],
    },
    // Mid-lower jagged fork.
    {
      layer: 2, w0: 0.095, wMid: 0.13, thick: 0.036, highlight: false,
      points: [
        [0.0, -0.01, -0.03],
        [0.16, -0.14, -0.095],
        [0.37, -0.46, -0.145],
        [0.58, -0.86, -0.168],
        [0.72, -1.32, -0.175],
      ],
    },
    // Sharp trailing secondary fork sticking out at mid-height.
    {
      layer: 3, w0: 0.072, wMid: 0.102, thick: 0.028, highlight: true,
      points: [
        [0.02, 0.02, -0.015],
        [0.23, -0.02, -0.07],
        [0.51, -0.22, -0.115],
        [0.79, -0.5, -0.14],
        [0.95, -0.78, -0.155],
      ],
    },
    // Back depth blade so rear 3/4 & back views look full and layered.
    {
      layer: 1, w0: 0.125, wMid: 0.17, thick: 0.052, highlight: false,
      points: [
        [-0.02, 0.0, -0.035],
        [0.1, -0.12, -0.12],
        [0.26, -0.42, -0.18],
        [0.42, -0.78, -0.2],
        [0.52, -1.12, -0.21],
      ],
    },
    // Lower inner loose wisp near left waist.
    {
      layer: 2, w0: 0.068, wMid: 0.09, thick: 0.024, highlight: false,
      points: [
        [-0.015, -0.02, -0.03],
        [0.09, -0.18, -0.105],
        [0.22, -0.5, -0.155],
        [0.34, -0.84, -0.175],
      ],
    },
  ];
  ponytailBlades.forEach((blade, index) => {
    ponytailLayers[blade.layer].add(
      facetedBlade(
        blade.points,
        blade.w0,
        blade.wMid,
        blade.thick,
        blade.highlight ? HAIR_HIGHLIGHT : HAIR_DARK,
        HAIR_TIP,
        {
          finish: 'hair',
          segments: 9,
          twist: (index % 2 === 0 ? 1 : -1) * 0.35,
          rollOffset: (index - 4) * 0.12,
          notches: [
            { t: 0.58, scale: 0.78 },
            { t: 0.8, scale: 0.65 },
          ],
        },
      ),
    );
  });

  headGroup.add(topknot);
  const headAttach = groupAt([0, headCenterY, 0]);
  headGroup.add(headAttach);

  return { headGroup, headAttach, topknot, ponytailLayers };
}

// Sculpted low-poly arms & 5-fingered hands:
//   - Right arm (-X): wide flared 3/4 haori sleeve with turned cuff
//   - Left arm (+X): completely BARE shoulder & deltoid, slipped folded
//     black sleeve bunched at lower upper-arm/elbow
function buildArmV2(sideSign: number): {
  shoulder: THREE.Group;
  elbow: THREE.Group;
  hand: THREE.Group;
} {
  const skinShadeColor = new THREE.Color(SKIN_SHADE);
  const shoulder = groupAt([0.262 * sideSign, 0.505, 0]);
  const elbow = groupAt([0, -0.34, 0]);
  const hand = groupAt([0, -0.32, 0]);

  // Sculpted angular bare upper arm + deltoid cap.
  const upperArm = facetedRingMesh(
    [
      { y: -0.36, radiusX: 0.052, radiusZ: 0.05 },
      { y: -0.25, radiusX: 0.06, radiusZ: 0.058 },
      { y: -0.13, radiusX: 0.072, radiusZ: 0.068 },
      { y: -0.02, radiusX: 0.078, radiusZ: 0.072, centerX: -0.012 * sideSign },
      { y: 0.055, radiusX: 0.055, radiusZ: 0.052, centerX: -0.028 * sideSign },
    ],
    SKIN_LIGHT,
    {
      finish: 'skin',
      segments: 10,
      capTop: true,
      capBottom: true,
      modifier: (vertex, _theta, rowT, color) => {
        if (vertex.z < 0) color.lerp(skinShadeColor, 0.35);
        if (rowT < 0.25) color.lerp(skinShadeColor, 0.25);
      },
    },
  );
  shoulder.add(upperArm);

  // Sculpted angular bare forearm tapering cleanly to wrist.
  const forearm = facetedRingMesh(
    [
      { y: -0.33, radiusX: 0.036, radiusZ: 0.032 },
      { y: -0.22, radiusX: 0.044, radiusZ: 0.04 },
      { y: -0.1, radiusX: 0.055, radiusZ: 0.05 },
      { y: 0.02, radiusX: 0.052, radiusZ: 0.048 },
    ],
    SKIN_LIGHT,
    {
      finish: 'skin',
      segments: 10,
      capTop: true,
      capBottom: true,
      modifier: (vertex, _theta, _rowT, color) => {
        if (vertex.z < 0) color.lerp(skinShadeColor, 0.3);
      },
    },
  );
  elbow.add(forearm);

  // Sculpted low-poly 5-fingered hand (matches crisp open/ready fingers in ref).
  const palm = facetedSphere(0.044, 0.064, 0.028, SKIN_LIGHT, [0, -0.368, 0.004], {
    finish: 'skin',
    widthSegments: 8,
    heightSegments: 6,
    modifier: (vertex, unit) => {
      if (unit.y < -0.3) vertex.x *= 0.92;
    },
  });
  elbow.add(palm);

  const fingerOffsets: Array<[number, number, number]> = [
    [-0.027, 0.082, 0.22],
    [-0.009, 0.092, 0.26],
    [0.01, 0.088, 0.28],
    [0.028, 0.072, 0.32],
  ];
  fingerOffsets.forEach(([fingerX, length, curl]) => {
    const finger = facetedRingMesh(
      [
        { y: -length, radiusX: 0.007, radiusZ: 0.007 },
        { y: -length * 0.48, radiusX: 0.0095, radiusZ: 0.0095 },
        { y: 0, radiusX: 0.011, radiusZ: 0.01 },
      ],
      SKIN_LIGHT,
      { finish: 'skin', segments: 6, capBottom: true },
    );
    finger.position.set(fingerX, -0.405, 0.008);
    finger.rotation.x = curl;
    elbow.add(finger);
  });
  const thumb = facetedRingMesh(
    [
      { y: -0.068, radiusX: 0.009, radiusZ: 0.009 },
      { y: 0, radiusX: 0.013, radiusZ: 0.012 },
    ],
    SKIN_LIGHT,
    { finish: 'skin', segments: 6, capBottom: true },
  );
  thumb.position.set(-0.036 * sideSign, -0.365, 0.016);
  thumb.rotation.set(0.32, 0, -0.58 * sideSign);
  elbow.add(thumb);

  // Asymmetric sleeves matching image_fd4ba4d9.jpeg!
  if (sideSign < 0) {
    // Right arm (-X): wide flared 3/4 black haori sleeve with turned cuff!
    const sleeveUpper = facetedRingMesh(
      [
        { y: -0.37, radiusX: 0.145, radiusZ: 0.118, centerX: -0.028 },
        { y: -0.25, radiusX: 0.128, radiusZ: 0.106, centerX: -0.022 },
        { y: -0.1, radiusX: 0.114, radiusZ: 0.098, centerX: -0.016 },
        { y: 0.04, radiusX: 0.112, radiusZ: 0.094, centerX: -0.012 },
      ],
      ROBE_BASE,
      {
        finish: 'cloth',
        doubleSide: true,
        segments: 12,
        pleatCount: 5,
        pleatAmp: 0.055,
        pleatDarken: 0.34,
      },
    );
    shoulder.add(sleeveUpper);

    // Turned-back folded sleeve cuff on upper forearm.
    const sleeveCuff = facetedRingMesh(
      [
        { y: -0.14, radiusX: 0.156, radiusZ: 0.126, centerX: -0.012 },
        { y: -0.065, radiusX: 0.152, radiusZ: 0.122, centerX: -0.01 },
        { y: 0.02, radiusX: 0.136, radiusZ: 0.112, centerX: -0.008 },
      ],
      ROBE_DARK,
      {
        finish: 'cloth',
        doubleSide: true,
        segments: 12,
        pleatCount: 5,
        pleatAmp: 0.04,
        pleatDarken: 0.28,
      },
    );
    elbow.add(sleeveCuff);
    // Dark inner recess cap so sleeve opening never looks paper-thin.
    const cuffInterior = facetedSphere(0.132, 0.025, 0.108, 0x0b0d11, [-0.01, -0.12, 0], {
      finish: 'cloth',
      widthSegments: 10,
      heightSegments: 5,
    });
    elbow.add(cuffInterior);
  } else {
    // Left arm (+X): shoulder & upper deltoid COMPLETELY BARE!
    // Slipped dark folded sleeve cuff bunched low around lower bicep / elbow.
    const slippedCuff = facetedRingMesh(
      [
        { y: -0.355, radiusX: 0.136, radiusZ: 0.112, centerX: 0.016 },
        { y: -0.28, radiusX: 0.126, radiusZ: 0.104, centerX: 0.014 },
        { y: -0.215, radiusX: 0.106, radiusZ: 0.092, centerX: 0.01 },
        { y: -0.175, radiusX: 0.088, radiusZ: 0.082, centerX: 0.006 },
      ],
      ROBE_BASE,
      {
        finish: 'cloth',
        doubleSide: true,
        segments: 12,
        pleatCount: 6,
        pleatAmp: 0.06,
        pleatDarken: 0.36,
      },
    );
    slippedCuff.rotation.z = 0.06;
    shoulder.add(slippedCuff);

    // Rolled folded upper hem ring of the slipped sleeve.
    const slippedRoll = facetedRingMesh(
      [
        { y: -0.215, radiusX: 0.108, radiusZ: 0.094, centerX: 0.01 },
        { y: -0.188, radiusX: 0.114, radiusZ: 0.098, centerX: 0.01 },
        { y: -0.165, radiusX: 0.094, radiusZ: 0.084, centerX: 0.006 },
      ],
      ROBE_DARK,
      { finish: 'cloth', segments: 12 },
    );
    shoulder.add(slippedRoll);

    // Flared lower lip hanging slightly over the upper forearm.
    const slippedLip = facetedRingMesh(
      [
        { y: -0.09, radiusX: 0.138, radiusZ: 0.112, centerX: 0.008 },
        { y: -0.01, radiusX: 0.124, radiusZ: 0.102, centerX: 0.006 },
      ],
      ROBE_DARK,
      { finish: 'cloth', doubleSide: true, segments: 12, pleatCount: 5, pleatAmp: 0.045 },
    );
    elbow.add(slippedLip);
  }

  elbow.add(hand);
  shoulder.add(elbow);
  return { shoulder, elbow, hand };
}

// Wide knife-pleated charcoal hakama legs + bare feet + wooden geta sandals!
function buildLegV2(sideSign: number): {
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
  getaGroup: THREE.Group;
} {
  const hip = groupAt([0.138 * sideSign, 1.09, 0]);
  const knee = groupAt([0, -0.5, 0]);
  const ankle = groupAt([0, -0.47, 0]);

  // Upper billowing pleated hakama thigh.
  const thighHakama = facetedRingMesh(
    [
      { y: -0.56, radiusX: 0.215, radiusZ: 0.145 },
      { y: -0.38, radiusX: 0.202, radiusZ: 0.138 },
      { y: -0.18, radiusX: 0.188, radiusZ: 0.128 },
      { y: 0.06, radiusX: 0.166, radiusZ: 0.116 },
    ],
    HAKAMA_BASE,
    {
      finish: 'cloth',
      doubleSide: true,
      segments: 16,
      pleatCount: 6,
      pleatAmp: 0.095,
      pleatPhase: sideSign * 0.35,
      pleatDarken: 0.42,
      modifier: (vertex) => {
        // Flatten inner thigh face so a crisp center gap shows between the legs.
        const innerX = -vertex.x * sideSign;
        if (innerX > 0.095) {
          vertex.x = -sideSign * (0.095 + (innerX - 0.095) * 0.28);
        }
      },
    },
  );
  hip.add(thighHakama);

  // Lower billowing pleated hakama shin, puffing slightly then tucking cleanly at the ankle!
  const shinHakama = facetedRingMesh(
    [
      { y: -0.45, radiusX: 0.118, radiusZ: 0.095 },
      { y: -0.4, radiusX: 0.188, radiusZ: 0.132 },
      { y: -0.24, radiusX: 0.216, radiusZ: 0.148 },
      { y: -0.06, radiusX: 0.212, radiusZ: 0.144 },
      { y: 0.08, radiusX: 0.202, radiusZ: 0.138 },
    ],
    HAKAMA_BASE,
    {
      finish: 'cloth',
      doubleSide: true,
      segments: 16,
      pleatCount: 6,
      pleatAmp: 0.095,
      pleatPhase: sideSign * 0.35,
      pleatDarken: 0.42,
      modifier: (vertex, theta, rowT) => {
        const innerX = -vertex.x * sideSign;
        if (innerX > 0.095) {
          vertex.x = -sideSign * (0.095 + (innerX - 0.095) * 0.28);
        }
        if (rowT < 0.2) {
          vertex.y += Math.cos(theta * 4) * 0.012 * (0.2 - rowT) * 5;
        }
      },
    },
  );
  knee.add(shinHakama);

  // Dark inner cuff shadow cap at hakama hem.
  knee.add(
    facetedSphere(0.112, 0.025, 0.088, 0x0b0d11, [0, -0.445, 0], {
      finish: 'cloth',
      widthSegments: 10,
      heightSegments: 5,
    }),
  );

  // Bare ankle + foot + wooden geta sandal resting flush at y = 0!
  // Ankle world y = 1.09 - 0.50 - 0.47 = 0.12.
  const getaGroup = new THREE.Group();
  const foot = facetedSphere(0.048, 0.032, 0.108, SKIN_LIGHT, [0, -0.04, 0.038], {
    finish: 'skin',
    widthSegments: 8,
    heightSegments: 6,
    modifier: (vertex, unit) => {
      if (unit.y < -0.35) vertex.y = -0.014;
      if (unit.z > 0.45) vertex.x *= 0.85;
    },
  });
  getaGroup.add(foot);

  // Wooden geta deck (y = -0.068) + twin teeth extending cleanly to y = -0.12 (world y = 0).
  getaGroup.add(facetedBox(0.145, 0.026, 0.275, GETA_WOOD, [0, -0.068, 0.036], 'wood'));
  getaGroup.add(facetedBox(0.128, 0.039, 0.034, GETA_TOOTH, [0, -0.1005, 0.095], 'wood'));
  getaGroup.add(facetedBox(0.128, 0.039, 0.034, GETA_TOOTH, [0, -0.1005, -0.048], 'wood'));
  // Dark charcoal V-shaped hanao thongs with subtle crimson inner trim.
  [-1, 1].forEach((strapSide) => {
    const strap = facetedBox(
      0.024, 0.016, 0.145, ROBE_DARK,
      [0.036 * strapSide, -0.026, 0.068], 'cloth',
    );
    strap.rotation.set(0.18, 0.48 * strapSide, 0);
    getaGroup.add(strap);
    const trim = facetedBox(
      0.01, 0.017, 0.135, OBI_RED,
      [0.032 * strapSide, -0.025, 0.072], 'sash',
    );
    trim.rotation.set(0.18, 0.48 * strapSide, 0);
    getaGroup.add(trim);
  });

  ankle.add(getaGroup);
  knee.add(ankle);
  hip.add(knee);
  hip.rotation.z = -0.032 * sideSign;
  return { hip, knee, ankle, getaGroup };
}

// Helper: build initial positions for a custom flared & shredded Verlet cloth sheet
// with explicit jagged column lengths and torn vertical slits matching the
// raven-wing tattered mantle in image_fd4ba4d9.jpeg!
function flaredStripPositions(
  columns: number,
  rows: number,
  topStartX: number,
  topEndX: number,
  bottomStartX: number,
  bottomEndX: number,
  length: number,
  topZ: number,
  bottomZ: number,
  bowBack: number,
): THREE.Vector3[] {
  const positions: THREE.Vector3[] = [];
  for (let row = 0; row < rows; row += 1) {
    const rowT = row / (rows - 1);
    const leftX = THREE.MathUtils.lerp(topStartX, bottomStartX, rowT);
    const rightX = THREE.MathUtils.lerp(topEndX, bottomEndX, rowT);
    const baseZ = THREE.MathUtils.lerp(topZ, bottomZ, rowT) - Math.sin(rowT * Math.PI) * bowBack;
    for (let col = 0; col < columns; col += 1) {
      const colT = columns === 1 ? 0.5 : col / (columns - 1);
      positions.push(
        new THREE.Vector3(
          THREE.MathUtils.lerp(leftX, rightX, colT),
          -length * rowT,
          baseZ,
        ),
      );
    }
  }
  return positions;
}

const ATTACK_DURATION = 0.42;
const HEAVY_DURATION = 0.84;
const SKILL_DURATIONS: Record<HeroSkillId, number> = {
  'slash-combo': 1.26,
  whirlwind: 1.1,
  'dash-strike': 0.65,
  'ember-slam': 1.2,
};

const COMBO_POSES: Record<
  ComboAnimId,
  { swingX: number; swingZ: number; twist: number; spin: number; crouch: number; duration: number }
> = {
  'diag-cut': { swingX: -1.9, swingZ: -0.65, twist: 0.52, spin: 0, crouch: 0.08, duration: 0.44 },
  backhand: { swingX: -1.65, swingZ: 0.88, twist: -0.58, spin: 0, crouch: 0.06, duration: 0.44 },
  'overhead-finisher': { swingX: -2.65, swingZ: -0.14, twist: 0.24, spin: 0, crouch: 0.16, duration: 0.56 },
  'rising-launcher': { swingX: -2.85, swingZ: -0.28, twist: -0.35, spin: 0, crouch: -0.05, duration: 0.5 },
  'cross-slash': { swingX: -1.85, swingZ: 0.72, twist: -0.5, spin: 0, crouch: 0.06, duration: 0.46 },
  'spin-slash': { swingX: -1.55, swingZ: -1.15, twist: 0.4, spin: Math.PI * 2, crouch: 0.1, duration: 0.6 },
  'overhead-crush': { swingX: -2.72, swingZ: 0, twist: 0.15, spin: 0, crouch: 0.2, duration: 0.6 },
  'heavy-cleave': { swingX: -2.48, swingZ: -0.55, twist: 0.5, spin: 0, crouch: 0.14, duration: 0.74 },
  'piercing-thrust': { swingX: -1.6, swingZ: 0.08, twist: 0.45, spin: 0, crouch: 0.12, duration: 0.48 },
  'sweep-knockdown': { swingX: -1.25, swingZ: -1.2, twist: 0.55, spin: 0, crouch: 0.3, duration: 0.56 },
  'cyclone-slash': { swingX: -1.6, swingZ: -1.25, twist: 0.4, spin: Math.PI * 4, crouch: 0.08, duration: 0.85 },
  'twin-crush': { swingX: -2.6, swingZ: -0.32, twist: 0.3, spin: 0, crouch: 0.18, duration: 0.64 },
  'sky-launcher': { swingX: -2.95, swingZ: -0.2, twist: -0.3, spin: 0, crouch: -0.08, duration: 0.56 },
  'ember-executioner': { swingX: -2.82, swingZ: -0.45, twist: 0.45, spin: 0, crouch: 0.22, duration: 0.76 },
};

function strikeEnvelope(fraction: number): number {
  if (fraction < 0.3) return -0.45 * (fraction / 0.3);
  if (fraction < 0.58) return -0.45 + 1.45 * ((fraction - 0.3) / 0.28);
  return 1 - (fraction - 0.58) / 0.42;
}

export function createHeroV2(): HeroRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  group.add(contactShadow(0.56, 0.46));

  // --- Legs & Wooden Geta ---
  const legRight = buildLegV2(-1);
  const legLeft = buildLegV2(1);
  body.add(legRight.hip);
  body.add(legLeft.hip);

  // --- Torso (waist pivot) ---
  const torso = groupAt([0, 1.1, 0]);
  body.add(torso);

  // Hakama waist gather uniting torso and hips cleanly.
  const hakamaWaist = facetedRingMesh(
    [
      { y: -0.1, radiusX: 0.204, radiusZ: 0.132 },
      { y: 0.02, radiusX: 0.194, radiusZ: 0.125 },
      { y: 0.11, radiusX: 0.172, radiusZ: 0.112 },
    ],
    HAKAMA_BASE,
    { finish: 'cloth', doubleSide: true, segments: 14, pleatCount: 7, pleatAmp: 0.045, pleatDarken: 0.3 },
  );
  torso.add(hakamaWaist);
  torso.add(buildSculptedTorso());
  const robeShellGroup = buildAsymmetricRobeShell();
  torso.add(robeShellGroup);
  torso.add(buildObiSash());

  // --- Head, Ink-Shadowed Face, Beard & Sweeping Ponytail ---
  const { headGroup, headAttach, topknot, ponytailLayers } = buildHeadAndHair();
  torso.add(headGroup);

  // --- Arms & Asymmetric Sleeves ---
  const armRight = buildArmV2(-1);
  const armLeft = buildArmV2(1);
  torso.add(armRight.shoulder);
  torso.add(armLeft.shoulder);

  // Pre-rotate hand attach points matching HeroRig equipment conventions.
  armRight.hand.rotation.x = Math.PI / 2;
  armRight.hand.rotation.y = Math.PI / 2;
  armLeft.hand.rotation.y = Math.PI / 2;

  const chestAttach = groupAt([0, 0.34, 0]);
  torso.add(chestAttach);
  const backAttach = groupAt([0, 0.52, -0.14]);
  torso.add(backAttach);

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
    hipRight: legRight.hip,
    hipLeft: legLeft.hip,
    kneeRight: legRight.knee,
    kneeLeft: legLeft.knee,
    ankleRight: legRight.ankle,
    ankleLeft: legLeft.ankle,
    elbowRight: armRight.elbow,
    elbowLeft: armLeft.elbow,
  };
  const equipped: Partial<Record<EquipmentSlot, THREE.Object3D>> = {};

  // --- Live Verlet Cloth: Shredded Raven-Wing Mantle + 4 Crimson Sash Tails ---
  interface AnchoredCloth {
    cloth: VerletCloth;
    anchors: THREE.Object3D[];
    shape: THREE.Vector3[];
    columns: number;
    lastPinCenter: THREE.Vector3;
  }
  const clothPieces: AnchoredCloth[] = [];
  const baseMantleGroup = new THREE.Group();
  group.add(baseMantleGroup);
  const sashTailsGroup = new THREE.Group();
  group.add(sashTailsGroup);

  const clothTemp = new THREE.Vector3();
  const clothPinScratch: THREE.Vector3[] = [];
  for (let slot = 0; slot < 8; slot += 1) {
    clothPinScratch.push(new THREE.Vector3());
  }

  const BODY_COLLIDERS: Array<[number, number, number, number]> = [
    [0, 1.44, 0.0, 0.21],
    [0, 1.12, 0.0, 0.21],
    [0, 0.76, 0.0, 0.22],
  ];

  function addAnchoredCloth(
    parentBone: THREE.Object3D,
    anchorOffsets: Array<[number, number, number]>,
    shape: THREE.Vector3[],
    columns: number,
    rows: number,
    material: THREE.Material,
    options: {
      columnLengths?: number[];
      tearColumns?: number[];
      gravityScale?: number;
      windScale?: number;
      damping?: number;
      colliders?: Array<[number, number, number, number]>;
      meshParent: THREE.Group;
      colors?: Float32Array;
    },
  ): void {
    const anchors = anchorOffsets.map(([offsetX, offsetY, offsetZ]) => {
      const anchor = new THREE.Object3D();
      anchor.position.set(offsetX, offsetY, offsetZ);
      parentBone.add(anchor);
      return anchor;
    });
    const cloth = new VerletCloth({
      columns,
      rows,
      material,
      initialPositions: shape,
      columnLengths: options.columnLengths,
      tearColumns: options.tearColumns,
      gravityScale: options.gravityScale,
      windScale: options.windScale,
      damping: options.damping,
      colliders: options.colliders,
      colors: options.colors,
    });
    options.meshParent.add(cloth.mesh);
    clothPieces.push({
      cloth,
      anchors,
      shape,
      columns,
      lastPinCenter: new THREE.Vector3(999, 999, 999),
    });
  }

  function makeStripColors(columns: number, rows: number, topHex: number, bottomHex: number): Float32Array {
    const topColor = new THREE.Color(topHex);
    const bottomColor = new THREE.Color(bottomHex);
    const result = new Float32Array(columns * rows * 3);
    const blended = new THREE.Color();
    for (let row = 0; row < rows; row += 1) {
      const rowT = row / Math.max(1, rows - 1);
      for (let col = 0; col < columns; col += 1) {
        blended.copy(topColor).lerp(bottomColor, rowT);
        if (col % 2 === 1) blended.multiplyScalar(0.84);
        const offset = (row * columns + col) * 3;
        result[offset] = blended.r;
        result[offset + 1] = blended.g;
        result[offset + 2] = blended.b;
      }
    }
    return result;
  }

  const mantleMaterial = v2Material('cloth', true);
  const sashTailMaterial = v2Material('sash', true);

  // Iconic wide shredded raven-wing mantle (flares outward behind BOTH arms & legs!).
  // Right outer wing (-X, viewer's left): dramatic jagged tattered spikes.
  addAnchoredCloth(
    torso,
    [
      [-0.24, 0.44, -0.09],
      [-0.17, 0.46, -0.12],
      [-0.1, 0.48, -0.14],
      [-0.03, 0.48, -0.14],
    ],
    flaredStripPositions(4, 7, -0.24, -0.03, -0.78, -0.16, 1.38, -0.09, -0.14, 0.08),
    4, 7, mantleMaterial,
    {
      columnLengths: [0.98, 0.72, 0.92, 0.66],
      tearColumns: [1],
      gravityScale: 0.78,
      windScale: 1.05,
      damping: 0.965,
      colliders: BODY_COLLIDERS,
      meshParent: baseMantleGroup,
      colors: makeStripColors(4, 7, ROBE_BASE, 0x0b0d12),
    },
  );
  // Secondary right inner tattered shred filling behind the right knee/calf.
  addAnchoredCloth(
    torso,
    [
      [-0.2, 0.34, -0.12],
      [-0.12, 0.36, -0.14],
      [-0.04, 0.36, -0.14],
    ],
    flaredStripPositions(3, 6, -0.2, -0.04, -0.56, -0.22, 1.18, -0.12, -0.16, 0.05),
    3, 6, mantleMaterial,
    {
      columnLengths: [0.85, 1.0, 0.76],
      gravityScale: 0.85,
      windScale: 0.95,
      colliders: BODY_COLLIDERS,
      meshParent: baseMantleGroup,
      colors: makeStripColors(3, 6, CLOAK_BASE, 0x0a0c10),
    },
  );
  // Left outer wing (+X, viewer's right): wide sweeping tattered cloak flaring behind left arm/hip.
  addAnchoredCloth(
    torso,
    [
      [0.03, 0.48, -0.14],
      [0.1, 0.47, -0.14],
      [0.17, 0.44, -0.12],
      [0.24, 0.4, -0.09],
    ],
    flaredStripPositions(4, 7, 0.03, 0.24, 0.16, 0.82, 1.42, -0.09, -0.14, 0.08),
    4, 7, mantleMaterial,
    {
      columnLengths: [0.68, 0.94, 0.74, 1.0],
      tearColumns: [2],
      gravityScale: 0.76,
      windScale: 1.08,
      damping: 0.965,
      colliders: BODY_COLLIDERS,
      meshParent: baseMantleGroup,
      colors: makeStripColors(4, 7, ROBE_BASE, 0x0b0d12),
    },
  );
  // Secondary left inner shredded strip.
  addAnchoredCloth(
    torso,
    [
      [0.04, 0.36, -0.14],
      [0.12, 0.35, -0.14],
      [0.2, 0.32, -0.12],
    ],
    flaredStripPositions(3, 6, 0.04, 0.2, 0.24, 0.62, 1.2, -0.12, -0.16, 0.05),
    3, 6, mantleMaterial,
    {
      columnLengths: [0.78, 0.98, 0.82],
      gravityScale: 0.85,
      windScale: 0.95,
      colliders: BODY_COLLIDERS,
      meshParent: baseMantleGroup,
      colors: makeStripColors(3, 6, CLOAK_BASE, 0x0a0c10),
    },
  );
  // Center back tattered panel so rear views look rich and complete.
  addAnchoredCloth(
    torso,
    [
      [-0.08, 0.48, -0.14],
      [0.0, 0.48, -0.15],
      [0.08, 0.48, -0.14],
    ],
    flaredStripPositions(3, 6, -0.08, 0.08, -0.22, 0.22, 1.24, -0.14, -0.2, 0.08),
    3, 6, mantleMaterial,
    {
      columnLengths: [0.88, 1.0, 0.84],
      gravityScale: 0.88,
      windScale: 0.9,
      colliders: BODY_COLLIDERS,
      meshParent: baseMantleGroup,
      colors: makeStripColors(3, 6, ROBE_DARK, 0x0a0c10),
    },
  );

  // 4 Crimson Obi Sash Tails (exact ref layout!):
  // 1) Front-right long tail hanging straight down over right hakama leg.
  addAnchoredCloth(
    torso,
    [
      [-0.135, 0.115, 0.142],
      [-0.078, 0.115, 0.145],
    ],
    flaredStripPositions(2, 6, -0.135, -0.078, -0.07, -0.008, 0.72, 0.142, 0.155, -0.015),
    2, 6, sashTailMaterial,
    {
      gravityScale: 0.9,
      windScale: 0.95,
      colliders: BODY_COLLIDERS,
      meshParent: sashTailsGroup,
      colors: makeStripColors(2, 6, OBI_RED, OBI_DARK),
    },
  );
  // 2) Secondary shorter front-right tail angled slightly inward.
  addAnchoredCloth(
    torso,
    [
      [-0.095, 0.11, 0.148],
      [-0.048, 0.11, 0.148],
    ],
    flaredStripPositions(2, 5, -0.095, -0.048, -0.125, -0.082, 0.56, 0.148, 0.16, -0.01),
    2, 5, sashTailMaterial,
    {
      gravityScale: 0.92,
      windScale: 1.0,
      colliders: BODY_COLLIDERS,
      meshParent: sashTailsGroup,
      colors: makeStripColors(2, 5, OBI_DARK, OBI_RED),
    },
  );
  // 3) Sweeping left-hip outer crimson ribbon streaming diagonally to +X (viewer's right!).
  addAnchoredCloth(
    torso,
    [
      [0.15, 0.11, 0.105],
      [0.195, 0.105, 0.072],
    ],
    flaredStripPositions(2, 6, 0.15, 0.195, 0.43, 0.485, 0.78, 0.09, 0.05, 0.02),
    2, 6, sashTailMaterial,
    {
      gravityScale: 0.72,
      windScale: 1.15,
      colliders: BODY_COLLIDERS,
      meshParent: sashTailsGroup,
      colors: makeStripColors(2, 6, OBI_RED, OBI_DARK),
    },
  );
  // 4) Companion left-hip inner crimson ribbon streaming beside it.
  addAnchoredCloth(
    torso,
    [
      [0.132, 0.088, 0.118],
      [0.172, 0.084, 0.092],
    ],
    flaredStripPositions(2, 6, 0.132, 0.172, 0.34, 0.39, 0.66, 0.105, 0.07, 0.015),
    2, 6, sashTailMaterial,
    {
      gravityScale: 0.76,
      windScale: 1.1,
      colliders: BODY_COLLIDERS,
      meshParent: sashTailsGroup,
      colors: makeStripColors(2, 6, OBI_DARK, OBI_RED),
    },
  );

  // --- Combat VFX (whirlwind vortex + orbiting sword + slash arc + charge/slam/deflect rings) ---
  const whirlwindRing = new THREE.Group();
  const windRibbonMat = new THREE.MeshBasicMaterial({
    color: 0xa8dcc4, transparent: true, opacity: 0.18,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  for (let ringIndex = 0; ringIndex < 3; ringIndex += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.0 + ringIndex * 0.26, 0.012, 5, 48, Math.PI * 1.45),
      windRibbonMat,
    );
    ring.rotation.x = Math.PI / 2 + (ringIndex - 1) * 0.22;
    ring.position.y = 0.5 + ringIndex * 0.45;
    whirlwindRing.add(ring);
  }
  const leafMaterials = [0x4d7c3a, 0x6d9c46, 0x8a6b35].map(
    (hex) => new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
  );
  const windLeaves: THREE.Mesh[] = [];
  for (let leafIndex = 0; leafIndex < 16; leafIndex += 1) {
    const leaf = new THREE.Mesh(
      new THREE.PlaneGeometry(0.09, 0.055),
      leafMaterials[leafIndex % leafMaterials.length],
    );
    leaf.userData = {
      angle: (leafIndex / 16) * Math.PI * 2,
      radius: 0.72 + (leafIndex % 4) * 0.28,
      height: 0.25 + (leafIndex % 5) * 0.3,
      speed: 2.2 + (leafIndex % 3) * 0.45,
    };
    windLeaves.push(leaf);
    whirlwindRing.add(leaf);
  }
  whirlwindRing.visible = false;
  group.add(whirlwindRing);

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

  const slashTrailMat = new THREE.MeshBasicMaterial({
    color: 0xe6eee4, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
  });
  const slashTrail = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.022, 6, 36, Math.PI * 0.92),
    slashTrailMat,
  );
  slashTrail.position.set(0, 1.28, 0.28);
  group.add(slashTrail);

  const deflectRingMat = new THREE.MeshBasicMaterial({
    color: 0xffe9a8, transparent: true, opacity: 0, depthWrite: false,
  });
  const deflectRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 6, 32), deflectRingMat);
  deflectRing.position.set(0, 1.35, 0.56);
  group.add(deflectRing);

  const chargeRingMat = emissiveMaterial('emberOrange', 1.2);
  const chargeRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.03, 5, 28), chargeRingMat);
  chargeRing.rotation.x = Math.PI / 2;
  chargeRing.position.y = 0.05;
  chargeRing.visible = false;
  group.add(chargeRing);

  const slamRing = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.028, 5, 28),
    emissiveMaterial('emberOrange', 1.6),
  );
  slamRing.rotation.x = Math.PI / 2;
  slamRing.position.y = 0.06;
  slamRing.visible = false;
  group.add(slamRing);

  // --- Equipment attachment (full 8-slot HeroRig support) ---
  function equip(slot: EquipmentSlot, model: THREE.Object3D | null): void {
    const previous = equipped[slot];
    if (previous) {
      const detachParts = previous.userData.detachParts as (() => void) | undefined;
      detachParts?.();
      previous.removeFromParent();
      delete equipped[slot];
    }
    if (slot === 'back') {
      baseMantleGroup.visible = !model;
    }
    if (slot === 'boots') {
      legRight.getaGroup.visible = !model;
      legLeft.getaGroup.visible = !model;
    }
    if (slot === 'chest') {
      robeShellGroup.visible = true;
    }
    if (!model) return;

    const attachParts = model.userData.attachParts as
      | Partial<Record<string, THREE.Object3D>>
      | undefined;
    if (attachParts) {
      const attachedList: THREE.Object3D[] = [];
      Object.entries(attachParts).forEach(([jointName, part]) => {
        const joint = heroJoints[jointName];
        if (!joint || !part) return;
        joint.add(part);
        attachedList.push(part);
      });
      model.userData.detachParts = () => {
        attachedList.forEach((part) => part.removeFromParent());
      };
      equipped[slot] = model;
      return;
    }
    attachPoints[slot].add(model);
    equipped[slot] = model;
  }

  // --- Animation & Locomotion State ---
  const locomotionClips = new LocomotionClips();
  const smoothJoints: THREE.Group[] = [
    torso,
    headGroup,
    armRight.shoulder,
    armRight.elbow,
    armLeft.shoulder,
    armLeft.elbow,
    legRight.hip,
    legRight.knee,
    legRight.ankle,
    legLeft.hip,
    legLeft.knee,
    legLeft.ankle,
  ];
  const clipJointMap: Record<string, THREE.Group> = {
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
  const previousRotations = smoothJoints.map(() => new THREE.Euler());
  const previousBodyPos = new THREE.Vector3();
  const clipEulerScratch = new THREE.Euler();
  const clipQuatScratch = new THREE.Quaternion();
  const prevGroupPos = new THREE.Vector3();
  let prevGroupRotY = 0;
  let hasPrevTransform = false;

  let animationState: HeroAnimationState = 'idle';
  let showcasePose: HeroV2ShowcasePose = null;
  let targetMoveSpeed = 0;
  let locomotionSpeed = 0;
  let sprinting = false;
  let blocking = false;
  let elapsedTotal = 0;
  let walkPhase = 0;
  let attackElapsed = Number.POSITIVE_INFINITY;
  let attackStep = 0;
  let comboWindowExpiresAt = 0;
  let charging = false;
  let chargeElapsed = 0;
  let heavyElapsed = Number.POSITIVE_INFINITY;
  let dodgeElapsed = Number.POSITIVE_INFINITY;
  let deflectElapsed = Number.POSITIVE_INFINITY;
  let hitElapsed = Number.POSITIVE_INFINITY;
  let hitHeavy = false;
  let staggerElapsed = Number.POSITIVE_INFINITY;
  let knockdownElapsed = Number.POSITIVE_INFINITY;
  let deathElapsed = Number.POSITIVE_INFINITY;
  let potionElapsed = Number.POSITIVE_INFINITY;
  let interactElapsed = Number.POSITIVE_INFINITY;
  let victoryElapsed = Number.POSITIVE_INFINITY;
  let comboMove: { style: ComboAnimId; elapsed: number; trailColor: number } | null = null;
  let activeSkill: { id: HeroSkillId; elapsed: number; duration: number } | null = null;
  let activeFinisher: { style: FinisherAnimStyle; elapsed: number; duration: number } | null = null;

  // Expose showcase pose hook on group.userData for the interactive 360 viewer.
  group.userData.setShowcasePose = (pose: HeroV2ShowcasePose) => {
    showcasePose = pose;
    if (pose === 'a-pose' || pose === 'guard') {
      targetMoveSpeed = 0;
      locomotionSpeed = 0;
      activeSkill = null;
      comboMove = null;
      attackElapsed = Number.POSITIVE_INFINITY;
    } else if (pose === 'walk') {
      targetMoveSpeed = 1.8;
      locomotionSpeed = 1.8;
      activeSkill = null;
      comboMove = null;
    } else if (pose === 'run') {
      targetMoveSpeed = 4.6;
      locomotionSpeed = 4.6;
      activeSkill = null;
      comboMove = null;
    } else if (pose === 'attack') {
      targetMoveSpeed = 0;
      locomotionSpeed = 0;
      comboMove = { style: 'diag-cut', elapsed: 0, trailColor: 0xe6eee4 };
    } else if (pose === 'whirlwind') {
      targetMoveSpeed = 0;
      locomotionSpeed = 0;
      activeSkill = { id: 'whirlwind', elapsed: 0, duration: SKILL_DURATIONS.whirlwind };
    }
  };

  function setMoving(moving: boolean, running = true, sprint = false): void {
    sprinting = moving && sprint;
    targetMoveSpeed = !moving ? 0 : sprint ? 7.2 : running ? 4.2 : 1.8;
    animationState = moving ? (running ? 'run' : 'walk') : 'idle';
  }

  function setMoveSpeed(speedMetersPerSecond: number, sprint = false): void {
    targetMoveSpeed = Math.max(0, speedMetersPerSecond);
    sprinting = sprint && targetMoveSpeed > 4.6;
    animationState = targetMoveSpeed > 2.4 ? 'run' : targetMoveSpeed > 0.25 ? 'walk' : 'idle';
  }

  function isBusy(): boolean {
    return (
      deathElapsed < Number.POSITIVE_INFINITY ||
      knockdownElapsed < 1.1 ||
      staggerElapsed < 0.7 ||
      dodgeElapsed < 0.36 ||
      attackElapsed < ATTACK_DURATION ||
      heavyElapsed < HEAVY_DURATION ||
      comboMove !== null ||
      activeSkill !== null ||
      activeFinisher !== null
    );
  }

  function playAttack(): number {
    if (deathElapsed < Number.POSITIVE_INFINITY) return attackStep;
    if (elapsedTotal < comboWindowExpiresAt) {
      attackStep = (attackStep + 1) % 3;
    } else {
      attackStep = 0;
    }
    comboWindowExpiresAt = elapsedTotal + 1.05;
    attackElapsed = 0;
    charging = false;
    return attackStep;
  }

  function beginCharge(): boolean {
    if (deathElapsed < Number.POSITIVE_INFINITY || activeSkill || dodgeElapsed < 0.34) return false;
    charging = true;
    chargeElapsed = 0;
    return true;
  }

  function releaseHeavy(_chargeFraction: number): boolean {
    if (!charging) return false;
    charging = false;
    heavyElapsed = 0;
    return true;
  }

  function cancelCharge(): void {
    charging = false;
    chargeElapsed = 0;
  }

  function playSkill(skillId: HeroSkillId): boolean {
    if (deathElapsed < Number.POSITIVE_INFINITY || activeSkill) return false;
    charging = false;
    activeSkill = { id: skillId, elapsed: 0, duration: SKILL_DURATIONS[skillId] };
    return true;
  }

  function playFinisher(style: FinisherAnimStyle, durationSeconds: number): boolean {
    if (deathElapsed < Number.POSITIVE_INFINITY) return false;
    charging = false;
    activeSkill = null;
    comboMove = null;
    activeFinisher = { style, elapsed: 0, duration: Math.max(0.5, durationSeconds) };
    return true;
  }

  function playDodge(): boolean {
    if (deathElapsed < Number.POSITIVE_INFINITY || dodgeElapsed < 0.34) return false;
    charging = false;
    dodgeElapsed = 0;
    return true;
  }

  function setBlocking(value: boolean): void {
    blocking = value;
    if (blocking) charging = false;
  }

  function playDeflect(_chain: number): void {
    deflectElapsed = 0;
  }

  function playHit(heavy: boolean): void {
    hitElapsed = 0;
    hitHeavy = heavy;
  }

  function playStagger(): void {
    staggerElapsed = 0;
  }

  function playKnockdown(): void {
    knockdownElapsed = 0;
  }

  function playDeath(): void {
    deathElapsed = 0;
    charging = false;
    activeSkill = null;
    comboMove = null;
  }

  function playPotion(): void {
    potionElapsed = 0;
  }

  function playInteract(): void {
    interactElapsed = 0;
  }

  function playVictory(): void {
    victoryElapsed = 0;
  }

  function playComboMove(style: ComboAnimId, trailColorHex = 0xe6eee4): boolean {
    if (deathElapsed < Number.POSITIVE_INFINITY) return false;
    charging = false;
    comboMove = { style, elapsed: 0, trailColor: trailColorHex };
    return true;
  }

  function revive(): void {
    deathElapsed = Number.POSITIVE_INFINITY;
    knockdownElapsed = Number.POSITIVE_INFINITY;
    staggerElapsed = Number.POSITIVE_INFINITY;
    hitElapsed = Number.POSITIVE_INFINITY;
    activeSkill = null;
    comboMove = null;
    activeFinisher = null;
    charging = false;
  }

  function resetJointTargets(): void {
    smoothJoints.forEach((joint) => joint.rotation.set(0, 0, 0));
    body.position.set(0, 0, 0);
    body.rotation.set(0, 0, 0);
    legRight.hip.rotation.z = 0.032;
    legLeft.hip.rotation.z = -0.032;
  }

  function updateClothPieces(deltaSeconds: number, motion: ClothMotion): void {
    if (clothPieces.length === 0 || deltaSeconds <= 0) return;
    group.updateWorldMatrix(true, false);
    clothPieces.forEach((piece) => {
      for (let col = 0; col < piece.columns; col += 1) {
        piece.anchors[col].getWorldPosition(clothTemp);
        group.worldToLocal(clothTemp);
        clothPinScratch[col].copy(clothTemp);
      }
      const pinOrigin = clothPinScratch[0];
      const jumped = pinOrigin.distanceTo(piece.lastPinCenter) > 0.65;
      if (!piece.cloth.isInitialized || jumped) {
        const resetPositions = piece.shape.map((shapePoint, index) => {
          const col = index % piece.columns;
          const pin = clothPinScratch[col];
          return new THREE.Vector3(
            pin.x + shapePoint.x - piece.shape[col].x,
            pin.y + shapePoint.y,
            pin.z + shapePoint.z,
          );
        });
        piece.cloth.reset(resetPositions);
      }
      piece.lastPinCenter.copy(pinOrigin);
      piece.cloth.setPins(clothPinScratch.slice(0, piece.columns));
      piece.cloth.update(deltaSeconds, motion);
    });
  }

  function update(deltaSeconds: number): void {
    const dt = Math.min(Math.max(deltaSeconds, 0), 0.05);
    elapsedTotal += dt;

    // Cache previous joint angles for smooth exponential damping.
    smoothJoints.forEach((joint, index) => previousRotations[index].copy(joint.rotation));
    previousBodyPos.copy(body.position);

    // Smooth locomotion speed ramp.
    const speedBlend = 1 - Math.exp(-dt * 12);
    locomotionSpeed += (targetMoveSpeed - locomotionSpeed) * speedBlend;
    if (locomotionSpeed > 0.15) {
      walkPhase += dt * (2.6 + locomotionSpeed * 1.15);
    }

    // Advance timers.
    if (charging) chargeElapsed += dt;
    if (attackElapsed < Number.POSITIVE_INFINITY) attackElapsed += dt;
    if (heavyElapsed < Number.POSITIVE_INFINITY) heavyElapsed += dt;
    if (dodgeElapsed < Number.POSITIVE_INFINITY) dodgeElapsed += dt;
    if (deflectElapsed < Number.POSITIVE_INFINITY) deflectElapsed += dt;
    if (hitElapsed < Number.POSITIVE_INFINITY) hitElapsed += dt;
    if (staggerElapsed < Number.POSITIVE_INFINITY) staggerElapsed += dt;
    if (knockdownElapsed < Number.POSITIVE_INFINITY) knockdownElapsed += dt;
    if (deathElapsed < Number.POSITIVE_INFINITY) deathElapsed += dt;
    if (potionElapsed < Number.POSITIVE_INFINITY) potionElapsed += dt;
    if (interactElapsed < Number.POSITIVE_INFINITY) interactElapsed += dt;
    if (victoryElapsed < Number.POSITIVE_INFINITY) victoryElapsed += dt;

    if (comboMove) {
      comboMove.elapsed += dt;
      const duration = COMBO_POSES[comboMove.style].duration;
      if (comboMove.elapsed >= duration) {
        if (showcasePose === 'attack') {
          comboMove.elapsed = 0;
        } else {
          comboMove = null;
        }
      }
    }
    if (activeSkill) {
      activeSkill.elapsed += dt;
      if (activeSkill.elapsed >= activeSkill.duration) {
        if (showcasePose === 'whirlwind') {
          activeSkill.elapsed = 0;
        } else {
          activeSkill = null;
        }
      }
    }
    if (activeFinisher) {
      activeFinisher.elapsed += dt;
      if (activeFinisher.elapsed >= activeFinisher.duration) {
        activeFinisher = null;
      }
    }

    // Reset VFX visibility before applying active state.
    slashTrailMat.opacity = 0;
    deflectRingMat.opacity = 0;
    whirlwindRing.visible = false;
    chargeRing.visible = false;
    slamRing.visible = false;
    setOrbitSword(false);

    resetJointTargets();

    const locomoting = locomotionSpeed > 0.2;
    let spinRate = 0;
    let clothGust = 0;

    if (showcasePose === 'a-pose') {
      // Exact reference A-pose: standing tall, broad chest, arms angled out ~28°,
      // subtle living idle breath so cloth & hair feel alive!
      const breath = Math.sin(elapsedTotal * 1.8);
      torso.rotation.x = breath * 0.014;
      headGroup.rotation.y = 0.03 + Math.sin(elapsedTotal * 0.9) * 0.025;
      armRight.shoulder.rotation.set(0.04, 0, -0.44);
      armRight.elbow.rotation.set(-0.08, 0, -0.05);
      armLeft.shoulder.rotation.set(0.04, 0, 0.44);
      armLeft.elbow.rotation.set(-0.08, 0, 0.05);
      legRight.hip.rotation.z = 0.045;
      legLeft.hip.rotation.z = -0.045;
    } else if (deathElapsed < Number.POSITIVE_INFINITY) {
      const progress = Math.min(1, deathElapsed / 0.85);
      const eased = 1 - Math.pow(1 - progress, 3);
      body.rotation.x = -eased * 1.48;
      body.position.y = -eased * 0.88;
      armRight.shoulder.rotation.z = -0.45 * eased;
      armLeft.shoulder.rotation.z = 0.45 * eased;
    } else {
      // Base locomotion via baked KayKit clips blended by speed!
      locomotionClips.advance(dt, locomotionSpeed);
      const clipPose = locomotionClips.pose(locomotionSpeed);
      const gaitWeight = Math.min(1, locomotionSpeed / 1.4);

      if (locomoting) {
        clipPose.joints.forEach((quat, jointKey) => {
          const targetJoint = clipJointMap[jointKey];
          if (!targetJoint || isArmJoint(jointKey)) return;
          clipEulerScratch.setFromQuaternion(quat);
          targetJoint.rotation.set(
            clipEulerScratch.x * gaitWeight,
            clipEulerScratch.y * gaitWeight,
            clipEulerScratch.z * gaitWeight,
          );
        });
        body.position.y = clipPose.bodyPos.y * gaitWeight * 0.45;
        // Natural ronin running posture: forward lean + arm pump clearing the robe.
        const sprintLean = sprinting ? 0.24 : 0.14;
        torso.rotation.x += sprintLean * gaitWeight;
        const swingR = clipPose.armVariation.get('shoulderR');
        const swingL = clipPose.armVariation.get('shoulderL');
        armRight.shoulder.rotation.set(-0.18, 0, -0.22);
        armLeft.shoulder.rotation.set(-0.18, 0, 0.22);
        if (swingR) {
          clipQuatScratch.setFromEuler(armRight.shoulder.rotation).premultiply(swingR);
          armRight.shoulder.rotation.setFromQuaternion(clipQuatScratch);
        }
        if (swingL) {
          clipQuatScratch.setFromEuler(armLeft.shoulder.rotation).premultiply(swingL);
          armLeft.shoulder.rotation.setFromQuaternion(clipQuatScratch);
        }
        armRight.elbow.rotation.x = -(clipPose.elbowBend.get('elbowR') ?? 0.55);
        armLeft.elbow.rotation.x = -(clipPose.elbowBend.get('elbowL') ?? 0.55);
      } else {
        // Idle ronin guard: sword ready across/low on right, broad chest angled slightly,
        // left bare shoulder poised, calm breathing rhythm.
        const breath = Math.sin(elapsedTotal * 2.0);
        body.position.y = breath * 0.012;
        torso.rotation.set(0.04 + breath * 0.016, 0.14, 0);
        headGroup.rotation.set(-0.02, -0.14, 0);
        armRight.shoulder.rotation.set(-0.34, 0.12, -0.26);
        armRight.elbow.rotation.set(-0.48, 0, 0.08);
        armLeft.shoulder.rotation.set(-0.1, -0.06, 0.28);
        armLeft.elbow.rotation.set(-0.26, 0, -0.06);
        legRight.hip.rotation.set(-0.05, 0, 0.05);
        legLeft.hip.rotation.set(0.05, 0, -0.05);
      }

      // Blocking stance.
      if (blocking) {
        torso.rotation.y = 0.3;
        armLeft.shoulder.rotation.set(-1.15, 0.35, 0.2);
        armLeft.elbow.rotation.set(-0.85, 0, 0);
        armRight.shoulder.rotation.set(-0.55, -0.15, -0.35);
        armRight.elbow.rotation.set(-0.9, 0, 0);
      }

      // Charging heavy attack.
      if (charging) {
        const chargeFrac = Math.min(1, chargeElapsed / 0.85);
        const tremor = Math.sin(elapsedTotal * 52) * 0.028 * chargeFrac;
        torso.rotation.set(0.14, -0.48, 0);
        armRight.shoulder.rotation.set(-1.95 + tremor, -0.2, -0.45);
        armRight.elbow.rotation.set(-1.15, 0, 0);
        armLeft.shoulder.rotation.set(-0.55, 0.3, 0.35);
        chargeRing.visible = true;
        chargeRing.scale.setScalar(0.65 + chargeFrac * 0.65);
        chargeRingMat.emissiveIntensity = 1.0 + chargeFrac * 1.4;
      }

      // Active attack / combo / heavy / finisher.
      const isHeavy = heavyElapsed < HEAVY_DURATION;
      const isLight = attackElapsed < ATTACK_DURATION;
      if (comboMove || isHeavy || isLight || activeFinisher) {
        const style: ComboAnimId = comboMove
          ? comboMove.style
          : isHeavy
            ? 'heavy-cleave'
            : activeFinisher
              ? 'ember-executioner'
              : attackStep === 1
                ? 'backhand'
                : attackStep === 2
                  ? 'overhead-finisher'
                  : 'diag-cut';
        const pose = COMBO_POSES[style];
        const duration = comboMove
          ? pose.duration
          : isHeavy
            ? HEAVY_DURATION
            : activeFinisher
              ? activeFinisher.duration
              : ATTACK_DURATION;
        const elapsed = comboMove
          ? comboMove.elapsed
          : isHeavy
            ? heavyElapsed
            : activeFinisher
              ? activeFinisher.elapsed
              : attackElapsed;
        const fraction = Math.min(1, elapsed / duration);
        const swing = strikeEnvelope(fraction);
        const strike = Math.max(0, swing);
        const antic = Math.min(0, swing);
        const strikeGlow = Math.max(0, 1 - Math.abs(fraction - 0.56) / 0.28);

        torso.rotation.y = swing * pose.twist;
        torso.rotation.x = 0.08 + strike * pose.crouch;
        body.position.y -= strike * pose.crouch * 0.3;
        armRight.shoulder.rotation.set(
          -0.35 + antic * 1.15 + strike * pose.swingX * 0.65,
          0,
          -0.25 + strike * pose.swingZ - antic * pose.swingZ * 0.5,
        );
        armRight.elbow.rotation.set(-0.55 - antic * 0.7 + strike * 0.3, 0, 0);
        armLeft.shoulder.rotation.set(-0.45 - strike * 0.3, 0.25, 0.35);
        armLeft.elbow.rotation.set(-0.65, 0, 0);

        if (pose.spin) {
          const spinProgress = THREE.MathUtils.clamp((fraction - 0.22) / 0.58, 0, 1);
          body.rotation.y = pose.spin * spinProgress;
          spinRate = pose.spin / (duration * 0.58);
        }
        clothGust = strikeGlow * 0.9;
        slashTrailMat.color.setHex(comboMove?.trailColor ?? (isHeavy ? 0xffa63d : 0xe6eee4));
        slashTrailMat.opacity = strikeGlow * 0.72;
        slashTrail.rotation.set(0.35, 0, 2.35 - swing * 2.15);
        slashTrail.position.set(-0.12, 1.32 - pose.crouch * 0.35, 0.32);
      }

      // Active Hero Skill animations.
      if (activeSkill) {
        const fraction = Math.min(1, activeSkill.elapsed / activeSkill.duration);
        if (activeSkill.id === 'whirlwind') {
          const release = THREE.MathUtils.clamp((fraction - 0.18) / 0.1, 0, 1);
          const catchPhase = THREE.MathUtils.clamp((fraction - 0.84) / 0.12, 0, 1);
          const orbiting = release > 0 && catchPhase < 1;
          torso.rotation.y = Math.sin(fraction * Math.PI) * 0.38;
          armLeft.shoulder.rotation.set(0.1, 0, 0.85);
          armLeft.elbow.rotation.set(-1.35, 0, -0.45);
          armRight.shoulder.rotation.set(
            -0.5 - release * 0.35 + catchPhase * 0.35,
            0,
            -0.4 - Math.sin(Math.min(1, fraction / 0.24) * Math.PI) * 1.35 + catchPhase * 0.55,
          );
          armRight.elbow.rotation.set(-0.45, 0, 0);
          whirlwindRing.visible = fraction > 0.14 && fraction < 0.96;
          whirlwindRing.rotation.y = -fraction * Math.PI * 7.5;
          windLeaves.forEach((leaf) => {
            const data = leaf.userData as { angle: number; radius: number; height: number; speed: number };
            const orbitAngle = data.angle - fraction * Math.PI * 3.5 * data.speed;
            leaf.position.set(
              Math.cos(orbitAngle) * data.radius,
              data.height + Math.sin(fraction * Math.PI * 4 + data.angle) * 0.16,
              Math.sin(orbitAngle) * data.radius,
            );
            leaf.rotation.set(fraction * 8, orbitAngle, fraction * 6);
          });
          setOrbitSword(orbiting);
          if (orbiting) {
            const swordAngle = -fraction * Math.PI * 9;
            orbitSword.position.set(
              Math.cos(swordAngle) * 1.12,
              1.18 + Math.sin(fraction * Math.PI * 3) * 0.1,
              Math.sin(swordAngle) * 1.12,
            );
            orbitSword.rotation.set(Math.PI / 2, swordAngle, 0);
          }
          spinRate = 8.5;
          clothGust = 1.0;
        } else if (activeSkill.id === 'ember-slam') {
          const jumpArc = Math.sin(Math.min(1, fraction / 0.62) * Math.PI);
          body.position.y += jumpArc * 0.72;
          const slam = THREE.MathUtils.clamp((fraction - 0.5) / 0.16, 0, 1);
          armRight.shoulder.rotation.set(-2.5 + slam * 2.95, 0, -0.2);
          armLeft.shoulder.rotation.set(-2.1 + slam * 2.4, 0, 0.25);
          torso.rotation.x = -0.25 + slam * 0.72;
          if (fraction > 0.56) {
            const ringFrac = (fraction - 0.56) / 0.44;
            slamRing.visible = true;
            slamRing.scale.setScalar(0.35 + ringFrac * 2.6);
            clothGust = (1 - ringFrac) * 1.2;
          }
        } else if (activeSkill.id === 'dash-strike') {
          const lunge = Math.sin(fraction * Math.PI);
          torso.rotation.x = 0.48 * lunge;
          torso.rotation.y = 0.45 * lunge;
          armRight.shoulder.rotation.set(-1.55 * lunge, 0, -0.35);
          clothGust = lunge * 1.1;
          slashTrailMat.color.setHex(0xd6efe0);
          slashTrailMat.opacity = lunge * 0.65;
        } else {
          // slash-combo: 3 crisp escalating diagonal slashes.
          const stepPhase = (fraction * 3) % 1;
          const stepIndex = Math.min(2, Math.floor(fraction * 3));
          const swing = strikeEnvelope(stepPhase);
          const dir = stepIndex === 1 ? -1 : 1;
          torso.rotation.y = swing * 0.55 * dir;
          armRight.shoulder.rotation.set(-1.2 - swing * 1.15, 0, -0.45 * dir + swing * 0.9 * dir);
          slashTrailMat.color.setHex(0xffe0a6);
          slashTrailMat.opacity = Math.max(0, 1 - Math.abs(stepPhase - 0.55) / 0.3) * 0.7;
          slashTrail.rotation.set(0.3, 0, 2.2 - swing * 2.2 * dir);
          clothGust = 0.75;
        }
      }

      // Dodge dash/roll.
      if (dodgeElapsed < 0.36) {
        const dodgeFrac = dodgeElapsed / 0.36;
        const arc = Math.sin(dodgeFrac * Math.PI);
        torso.rotation.x = 0.65 * arc;
        body.position.y -= 0.24 * arc;
        armRight.shoulder.rotation.z = -0.55 * arc;
        armLeft.shoulder.rotation.z = 0.55 * arc;
        clothGust = 1.0;
      }

      // Deflect flash + blade snap.
      if (deflectElapsed < 0.38) {
        const frac = deflectElapsed / 0.38;
        const snap = 1 - frac;
        armRight.shoulder.rotation.set(-1.35 * snap, 0.25, -0.45);
        armRight.elbow.rotation.set(-0.65, 0, 0);
        deflectRingMat.opacity = snap * 0.92;
        deflectRing.scale.setScalar(0.55 + frac * 1.35);
        clothGust = snap * 0.8;
      }

      // Hit flinch / stagger / knockdown / potion / interact / victory.
      if (hitElapsed < 0.28) {
        const recoil = Math.sin((hitElapsed / 0.28) * Math.PI) * (hitHeavy ? 0.45 : 0.24);
        torso.rotation.x -= recoil;
        headGroup.rotation.x -= recoil * 0.6;
      }
      if (staggerElapsed < 0.7) {
        const sway = Math.sin((staggerElapsed / 0.7) * Math.PI * 2) * (1 - staggerElapsed / 0.7);
        torso.rotation.z = sway * 0.25;
        torso.rotation.x = -0.2 * (1 - staggerElapsed / 0.7);
      }
      if (knockdownElapsed < 1.1) {
        const down = Math.sin(Math.min(1, knockdownElapsed / 1.1) * Math.PI);
        body.rotation.x = -1.25 * down;
        body.position.y = -0.68 * down;
      }
      if (potionElapsed < 0.65) {
        const sip = Math.sin((potionElapsed / 0.65) * Math.PI);
        armLeft.shoulder.rotation.set(-1.3 * sip, -0.35 * sip, 0.2);
        armLeft.elbow.rotation.set(-1.45 * sip, 0, 0);
        headGroup.rotation.x = -0.22 * sip;
      }
      if (interactElapsed < 0.5) {
        const reach = Math.sin((interactElapsed / 0.5) * Math.PI);
        torso.rotation.x = 0.22 * reach;
        armLeft.shoulder.rotation.set(-0.85 * reach, 0, 0.15);
      }
      if (victoryElapsed < 1.4) {
        const raise = Math.sin(Math.min(1, victoryElapsed / 1.4) * Math.PI);
        armRight.shoulder.rotation.set(-2.55 * raise, 0, -0.22);
        torso.rotation.x = -0.1 * raise;
      }
    }

    // Secondary motion: sweeping windblown ponytail wave & dynamic streaming!
    const tailStream = Math.min(1, locomotionSpeed / 6.0);
    const tailWhip = activeSkill?.id === 'whirlwind' ? 0.65 : 0;
    topknot.rotation.x = Math.sin(elapsedTotal * 1.9) * 0.028 - tailStream * 0.06;
    topknot.rotation.z = Math.sin(elapsedTotal * 1.5) * 0.03;
    ponytailLayers.forEach((layer, layerIndex) => {
      const lag = layerIndex * 0.65;
      layer.rotation.x =
        0.04 +
        tailStream * (0.18 + layerIndex * 0.05) +
        Math.sin(elapsedTotal * 2.2 - lag + (locomoting ? walkPhase * 0.85 : 0)) *
          (0.032 + tailStream * 0.06 + tailWhip * 0.14);
      layer.rotation.z =
        0.02 +
        tailStream * 0.1 +
        Math.sin(elapsedTotal * 1.75 - lag + (locomoting ? walkPhase * 0.7 : 0)) *
          (0.04 + tailStream * 0.08 + tailWhip * 0.22);
      layer.rotation.y =
        0.04 +
        tailStream * 0.15 +
        Math.sin(elapsedTotal * 1.4 - lag) * (0.025 + tailStream * 0.05);
    });

    // Exponential joint smoothing (prevents snaps while keeping combat crisp).
    if (dt > 0 && showcasePose !== 'a-pose') {
      const rate =
        dodgeElapsed < 0.36 || deflectElapsed < 0.38
          ? 28
          : comboMove || activeSkill || attackElapsed < ATTACK_DURATION || heavyElapsed < HEAVY_DURATION
            ? 22
            : locomoting
              ? 17
              : 11;
      const blend = 1 - Math.exp(-dt * rate);
      smoothJoints.forEach((joint, index) => {
        const previous = previousRotations[index];
        (['x', 'y', 'z'] as const).forEach((axis) => {
          let delta = joint.rotation[axis] - previous[axis];
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          joint.rotation[axis] = previous[axis] + delta * blend;
        });
      });
      body.position.lerpVectors(previousBodyPos, body.position, blend);
    }

    // Compute real hero-local velocity & turn rate for Verlet mantle, sash tails & equipped cape.
    let velocityX = 0;
    let velocityZ = 0;
    let turnRate = 0;
    if (dt > 0 && hasPrevTransform) {
      const worldDx = group.position.x - prevGroupPos.x;
      const worldDz = group.position.z - prevGroupPos.z;
      const sinY = Math.sin(group.rotation.y);
      const cosY = Math.cos(group.rotation.y);
      velocityX = (worldDx * cosY - worldDz * sinY) / dt;
      velocityZ = (worldDx * sinY + worldDz * cosY) / dt;
      let rotDelta = group.rotation.y - prevGroupRotY;
      while (rotDelta > Math.PI) rotDelta -= Math.PI * 2;
      while (rotDelta < -Math.PI) rotDelta += Math.PI * 2;
      turnRate = THREE.MathUtils.clamp(rotDelta / dt, -4, 4);
    }
    const measuredSpeed = Math.hypot(velocityX, velocityZ);
    if (locomoting && measuredSpeed < 0.35) {
      velocityZ = locomotionSpeed;
      velocityX = 0;
    }
    const speedFraction = THREE.MathUtils.clamp(
      Math.max(measuredSpeed, locomotionSpeed) / 7.2,
      0,
      1,
    );
    const motion: ClothMotion = {
      velocityX: THREE.MathUtils.clamp(velocityX, -4, 4),
      velocityZ: THREE.MathUtils.clamp(velocityZ, -1.5, 4.5),
      turnRate,
      speedFraction,
      spinRate,
      gust: clothGust,
    };

    updateClothPieces(dt, motion);
    const updateEquippedCape = equipped.back?.userData.updateCloth as CapeUpdate | undefined;
    if (updateEquippedCape && dt > 0) {
      updateEquippedCape(dt, motion);
    }

    prevGroupPos.copy(group.position);
    prevGroupRotY = group.rotation.y;
    hasPrevTransform = true;
  }

  // Warm-settle cloth on creation so frame 1 already shows the flowing silhouette.
  update(0.016);
  for (let warmup = 0; warmup < 14; warmup += 1) {
    update(1 / 60);
  }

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
    isCharging: () => charging,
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
