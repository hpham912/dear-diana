import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { FinisherAnimStyle } from '../../data/finishers';
import type {
  ComboAnimId,
  EquipmentSlot,
  HeroSkillId,
} from '../../game/types';
import type { CapeUpdate } from '../equipment/capes';
import { VerletCloth, stripPositions, type ClothMotion } from '../cloth';
import type { HeroRig } from './hero';

// Renjiro on the CC0 human base (Hoang approved the body 2026-12-17:
// "Good now make the hair, base armor matches"). Quaternius "Animated
// Human Low Poly" (OpenGameArt, CC0 1.0 — docs/licenses/) is a real
// skinned mesh with human proportions and a Neck bone. The pack body
// is clothed (t-shirt + slim pants), so Renjiro's look is layered on:
//   - shirt palette recolored to skin = bare chest / bare left shoulder
//   - robe shell + diagonal lapels, wide right sleeve, slipped left
//     sleeve, red sash with long tails, wide pleated hakama, geta
//   - long wind-swept ponytail (side flow, sway), fringe shadowing
//     the eyes, jaw beard with mouth visible, torn cloak ribbons
// Modular equip slots attach to bones (armor fitted to this torso,
// kite shield on the left forearm, katana gripped blade-up); limb
// pieces (pants/boots/gloves) distribute onto leg/arm bones.
// Animation: pack Idle/Walk/Run/Death clips for locomotion, with
// procedural bone-pose layers for combo/heavy/skills/deflect/block/
// dodge/hit — including whirlwind hand-on-hip + orbiting sword.

const MODEL_SCALE = 0.36; // 5.52-unit bind pose -> ~1.99 m hero
const COUNTER_SCALE = 1 / MODEL_SCALE;

const PALETTE_REMAP: Array<{ from: [number, number, number]; to: string }> = [
  { from: [21, 96, 189], to: '#23262d' }, // pants -> dark hakama underlayer
  { from: [115, 167, 196], to: '#ecd2b8' }, // shirt -> skin (open robe chest)
  { from: [124, 88, 35], to: '#14161a' }, // hair
  { from: [255, 209, 159], to: '#e9c9a9' },
  { from: [41, 41, 41], to: '#14161a' }, // hair/shoes
];

function recoloredTexture(source: THREE.Texture): THREE.Texture {
  const image = source.image as HTMLImageElement;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const targets = PALETTE_REMAP.map((entry) => ({
    from: entry.from,
    to: new THREE.Color(entry.to),
  }));
  for (let index = 0; index < pixels.data.length; index += 4) {
    const red = pixels.data[index];
    const green = pixels.data[index + 1];
    const blue = pixels.data[index + 2];
    let best = targets[0];
    let bestDistance = Infinity;
    for (const target of targets) {
      const distance =
        (red - target.from[0]) ** 2 +
        (green - target.from[1]) ** 2 +
        (blue - target.from[2]) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = target;
      }
    }
    pixels.data[index] = Math.round(best.to.r * 255);
    pixels.data[index + 1] = Math.round(best.to.g * 255);
    pixels.data[index + 2] = Math.round(best.to.b * 255);
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.flipY = source.flipY;
  return texture;
}

function mat(color: number, roughness = 0.92): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
}
const HAIR = () => new THREE.MeshStandardMaterial({ color: 0x191d24, roughness: 0.95 });
const ROBE = () => mat(0x20242e, 0.94);
const ROBE_DARK = () => mat(0x14171d, 0.96);
const RED = () => mat(0x7c171d, 0.88);

function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const created = new THREE.Mesh(geometry, material);
  created.position.set(...position);
  created.castShadow = true;
  return created;
}

// Tapered tube along points (ponytail strands, lapels, cloak ribbons).
function tube(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  material: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  for (let index = 0; index + 1 < points.length; index += 1) {
    const from = points[index];
    const to = points[index + 1];
    const fraction = index / Math.max(1, points.length - 2);
    const radius = THREE.MathUtils.lerp(radiusStart, radiusEnd, fraction);
    const length = from.distanceTo(to);
    const segment = mesh(
      new THREE.CylinderGeometry(radius * 0.82, radius, length * 1.04, 8),
      material,
    );
    segment.position.copy(from).add(to).multiplyScalar(0.5);
    segment.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      to.clone().sub(from).normalize(),
    );
    group.add(segment);
  }
  return group;
}

// Flat ribbon strip along a curve (flowing hair mass, draped robe
// fronts). Width tapers per point; DoubleSide so it reads from any
// gameplay angle. This replaces tube/box slabs that read segmented.
function ribbon(
  points: THREE.Vector3[],
  widths: number[],
  material: THREE.Material,
  zBulge = 0,
): THREE.Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  points.forEach((point, index) => {
    const next = points[Math.min(index + 1, points.length - 1)];
    const previous = points[Math.max(index - 1, 0)];
    const tangent = next.clone().sub(previous).normalize();
    const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const half = widths[index] / 2;
    const left = point.clone().addScaledVector(side, half);
    const right = point.clone().addScaledVector(side, -half);
    positions.push(left.x, left.y, left.z, point.x, point.y, point.z + zBulge, right.x, right.y, right.z);
    if (index > 0) {
      const base = (index - 1) * 3;
      indices.push(base, base + 3, base + 1, base + 1, base + 3, base + 4);
      indices.push(base + 1, base + 4, base + 2, base + 2, base + 4, base + 5);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const created = new THREE.Mesh(geometry, material);
  created.castShadow = true;
  return created;
}

const RIBBON_HAIR = () => new THREE.MeshStandardMaterial({
  color: 0x14171d, roughness: 0.95, side: THREE.DoubleSide,
});
const RIBBON_ROBE = () => new THREE.MeshStandardMaterial({
  color: 0x1d2129, roughness: 0.94, side: THREE.DoubleSide,
});

// --- Hair + beard -----------------------------------------------------
// Head-bone local space: +Z face, +Y up, origin near skull base
// (wrapper raised to head center by the caller).
function buildHair(): { group: THREE.Group; ponytail: THREE.Group } {
  const group = new THREE.Group();
  const hair = HAIR();
  const hairRibbon = RIBBON_HAIR();
  // Swept cap pushed up/back; NO forehead sphere (it formed a black
  // band across the eyes = sunglasses). Face stays visible, fringe
  // strands shadow only the top of the eyes.
  const cap = mesh(new THREE.SphereGeometry(0.125, 18, 14), hair, [0, 0.055, -0.045]);
  cap.scale.set(0.96, 1.0, 1.05);
  group.add(cap);
  const crown = mesh(new THREE.SphereGeometry(0.1, 16, 12), hair, [0.02, 0.15, -0.08]);
  crown.scale.set(0.92, 0.78, 1.0);
  group.add(crown);
  // Fringe: thin tapered strands, diagonal sweep, uneven tips at or
  // just above the eye line, gaps of skin between them.
  const fringeTips: Array<[number, number]> = [
    [-0.1, 0.055], [-0.07, 0.01], [-0.04, -0.01], [-0.01, -0.03],
    [0.025, -0.02], [0.055, -0.01], [0.085, 0.03], [0.105, 0.07],
  ];
  fringeTips.forEach(([tipX, tipY]) => {
    group.add(ribbon([
      new THREE.Vector3(tipX - 0.075, 0.2, 0.09),
      new THREE.Vector3(tipX - 0.04, 0.1, 0.16),
      new THREE.Vector3(tipX, tipY, 0.175),
    ] , [0.052, 0.05, 0.004], hairRibbon, 0.012));
  });
  // Nose wedge + mouth line (face reads at distance)
  const nose = mesh(new THREE.ConeGeometry(0.022, 0.07, 8), mat(0xd9b28c,0.9), [0,-0.045,0.175]);
  nose.rotation.x = Math.PI/2 + 0.35; nose.scale.set(0.8,1,1); group.add(nose);
  const mouth = mesh(new THREE.BoxGeometry(0.045,0.008,0.01), mat(0x5a3428,0.9), [0,-0.088,0.17]);
  group.add(mouth);
  // Side locks framing the face to the jaw (flat ribbons, not tubes).
  [-1, 1].forEach((side) => {
    group.add(ribbon([
      new THREE.Vector3(0.1 * side, 0.13, 0.03),
      new THREE.Vector3(0.12 * side, -0.02, 0.05),
      new THREE.Vector3(0.105 * side, -0.2, 0.055),
      new THREE.Vector3(0.09 * side, -0.22, 0.05),
    ], [0.055, 0.06, 0.045, 0.006], hairRibbon, 0.006));
  });
  // Jaw beard: mass wrapping the jawline below the mouth, proud of
  // the chin so it reads at gameplay distance. Mouth stays visible.
  const beard = mesh(new THREE.SphereGeometry(0.105, 16, 12), hair, [0, -0.165, 0.11]);
  beard.scale.set(1.24, 0.7, 0.92);
  group.add(beard);
  [-1, 1].forEach((side) => {
    const jaw = mesh(new THREE.SphereGeometry(0.058, 12, 10), hair, [0.095 * side, -0.11, 0.075]);
    jaw.scale.set(0.8, 1.15, 0.95);
    group.add(jaw);
  });
  const beardPoint = mesh(new THREE.ConeGeometry(0.04, 0.085, 12), hair, [0, -0.23, 0.085]);
  beardPoint.scale.set(1, 1, 0.72);
  beardPoint.rotation.x = Math.PI - 0.12;
  group.add(beardPoint);

  // Long ponytail: layered flat ribbons flowing diagonal side/back
  // as one hair mass with jagged separated tips (target silhouette),
  // not segmented tubes.
  const ponytail = new THREE.Group();
  ponytail.position.set(0.09, 0.26, -0.07);
  ponytail.rotation.z = -0.28;
  const tie = mesh(new THREE.TorusGeometry(0.045, 0.018, 8, 16), RED(), [0, 0, 0]);
  tie.rotation.set(0.7, 0, -0.5);
  ponytail.add(tie);
  group.add(ponytail);
  return { group, ponytail };
}

// --- Robe torso -------------------------------------------------------
// Spine2 local: +Y up, +Z front. Shell wraps back/sides, front open
// in a deep V over the skin-recolored chest; lapels drape diagonal.
function buildRobeTorso(): THREE.Group {
  const group = new THREE.Group();
  const robe = ROBE();
  // Back/side shell: partial cylinder, opening toward +Z front.
  const shell = mesh(
    new THREE.CylinderGeometry(0.26, 0.22, 0.7, 20, 1, true, Math.PI * 0.09, Math.PI * 1.82),
    new THREE.MeshStandardMaterial({
      color: 0x1d2129, roughness: 0.94, flatShading: true, side: THREE.DoubleSide,
    }),
    [0, -0.08, -0.01],
  );
  shell.scale.set(1, 1, 0.74);
  group.add(shell);
  // Shoulder yoke across the back/shoulders (right covered, left slips).
  const yoke = mesh(new THREE.SphereGeometry(0.24, 18, 12), robe, [-0.03, 0.26, -0.09]);
  yoke.scale.set(1.0, 0.26, 0.58);
  group.add(yoke);
  [-1, 1].forEach((side) => {
    const sidePanel = mesh(new THREE.BoxGeometry(0.15, 0.68, 0.24), robe, [0.205 * side, -0.08, 0.03]);
    sidePanel.rotation.set(0, -0.42 * side, 0.05 * side);
    group.add(sidePanel);
  });
  const shoulderDrape = mesh(new THREE.SphereGeometry(0.17, 16, 12), robe, [-0.17, 0.24, -0.02]);
  shoulderDrape.scale.set(1.0, 0.5, 0.85);
  group.add(shoulderDrape);
  // Broad robe fronts forming the target deep V: right panel covers
  // the right chest/shoulder; left panel slips diagonally below the
  // bare left shoulder and crosses at the sash.
  // Draped robe fronts: curved ribbons with a center bulge, not
  // flat box slabs. Right front runs shoulder -> sash forming the
  // deep V edge; left front slips diagonal below the bare shoulder.
  const robeRibbon = RIBBON_ROBE();
  group.add(ribbon([
    new THREE.Vector3(-0.19, 0.3, 0.1),
    new THREE.Vector3(-0.16, 0.08, 0.2),
    new THREE.Vector3(-0.1, -0.18, 0.22),
    new THREE.Vector3(-0.02, -0.42, 0.21),
  ], [0.2, 0.21, 0.19, 0.15], robeRibbon, 0.025));
  group.add(ribbon([
    new THREE.Vector3(0.25, 0.06, 0.09),
    new THREE.Vector3(0.16, -0.12, 0.21),
    new THREE.Vector3(0.03, -0.3, 0.225),
    new THREE.Vector3(-0.06, -0.46, 0.21),
  ], [0.22, 0.27, 0.26, 0.18], robeRibbon, 0.03));
  // Fold shadow strips on the drape.
  const foldMat = new THREE.MeshStandardMaterial({
    color: 0x14171d, roughness: 0.96, side: THREE.DoubleSide,
  });
  group.add(ribbon([
    new THREE.Vector3(-0.2, 0.24, 0.13),
    new THREE.Vector3(-0.17, -0.02, 0.19),
    new THREE.Vector3(-0.11, -0.3, 0.2),
  ], [0.035, 0.04, 0.03], foldMat, 0.01));
  group.add(ribbon([
    new THREE.Vector3(0.18, -0.1, 0.14),
    new THREE.Vector3(0.08, -0.28, 0.2),
    new THREE.Vector3(-0.02, -0.44, 0.19),
  ], [0.035, 0.04, 0.03], foldMat, 0.01));
  const rightShoulder = mesh(new THREE.SphereGeometry(0.16, 16, 12), robe, [-0.2, 0.25, -0.02]);
  rightShoulder.scale.set(0.8, 0.28, 0.72);
  group.add(rightShoulder);
  // Robe skirt flare below the sash line.
  const skirt = mesh(
    new THREE.CylinderGeometry(0.21, 0.27, 0.3, 18, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x191d25, roughness: 0.95, flatShading: true, side: THREE.DoubleSide,
    }),
    [0, -0.48, 0],
  );
  skirt.scale.set(1, 1, 0.76);
  group.add(skirt);
  const hipWrap = mesh(
    new THREE.CylinderGeometry(0.235, 0.255, 0.26, 18, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x191d25, roughness: 0.95, flatShading: true, side: THREE.DoubleSide,
    }),
    [0, -0.46, 0],
  );
  hipWrap.scale.set(1, 1, 0.76);
  group.add(hipWrap);
  // Hakama front apron covering the pelvis between the legs.
  const apron = mesh(
    new THREE.CylinderGeometry(0.26, 0.3, 0.78, 16, 1, true, -0.75, 1.5),
    new THREE.MeshStandardMaterial({
      color: 0x161a21, roughness: 0.95, flatShading: true, side: THREE.DoubleSide,
    }),
    [0, -0.72, 0],
  );
  apron.scale.set(1, 1, 0.78);
  group.add(apron);
  return group;
}

// Sleeve along the arm bone (+Y toward forearm). Right: wide robe
// sleeve. Left: slipped down the upper arm, shoulder bare.
function buildSleeve(slipped: boolean): THREE.Group {
  const group = new THREE.Group();
  const robe = ROBE();
  if (!slipped) {
    const sleeve = mesh(
      new THREE.CylinderGeometry(0.12, 0.26, 0.48, 14, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x1d2129, roughness: 0.94, flatShading: true, side: THREE.DoubleSide,
      }),
      [0, 0.24, 0],
    );
    sleeve.scale.set(1, 1, 0.85);
    group.add(sleeve);
  } else {
    const bunch = mesh(
      new THREE.CylinderGeometry(0.095, 0.125, 0.2, 14, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x1d2129, roughness: 0.94, flatShading: true, side: THREE.DoubleSide,
      }),
      [0, 0.3, 0],
    );
    bunch.scale.set(1, 1, 0.85);
    group.add(bunch);
    const roll = mesh(new THREE.TorusGeometry(0.105, 0.032, 8, 18), ROBE_DARK(), [0, 0.21, 0]);
    roll.rotation.x = Math.PI / 2;
    roll.scale.set(1, 0.85, 1);
    group.add(roll);
  }
  return group;
}

function buildSash(): THREE.Group {
  const group = new THREE.Group();
  const red = RED();
  const band = mesh(new THREE.TorusGeometry(0.228, 0.056, 10, 26), red);
  band.scale.set(1, 0.78, 1);
  band.rotation.x = Math.PI / 2;
  group.add(band);
  const lowerBand = mesh(new THREE.TorusGeometry(0.23, 0.045, 10, 26), mat(0x8c1a20, 0.85), [0, -0.13, 0]);
  lowerBand.scale.set(1, 0.78, 1);
  lowerBand.rotation.x = Math.PI / 2;
  group.add(lowerBand);
  const knot = mesh(new THREE.SphereGeometry(0.055, 12, 10), mat(0x8c1a20, 0.85), [0.02, 0.01, 0.19]);
  knot.scale.set(1.15, 0.8, 0.7);
  group.add(knot);
  return group;
}

// Wide pleated hakama leg piece along the leg bone (+Y down the leg).
function buildHakamaPiece(topRadius: number, bottomRadius: number, length: number): THREE.Group {
  const group = new THREE.Group();
  const cloth = mat(0x1a1e26, 0.95);
  const leg = mesh(
    new THREE.CylinderGeometry(bottomRadius, topRadius, length, 16, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x1a1e26, roughness: 0.95, flatShading: true, side: THREE.DoubleSide,
    }),
    [0, length / 2, 0],
  );
  leg.scale.set(1, 1, 0.78);
  group.add(leg);
  // Pleat strips down the front/sides.
  for (let pleatIndex = 0; pleatIndex < 5; pleatIndex += 1) {
    const angle = -0.9 + pleatIndex * 0.45;
    const pleat = mesh(
      new THREE.BoxGeometry(0.018, length * 0.92, 0.012),
      mat(0x151922, 0.96),
      [
        Math.sin(angle) * bottomRadius * 0.96,
        length / 2,
        Math.cos(angle) * bottomRadius * 0.76,
      ],
    );
    pleat.rotation.y = angle;
    group.add(pleat);
  }
  void cloth;
  return group;
}

function buildGeta(mirrored: boolean): THREE.Group {
  const group = new THREE.Group();
  const wood = mat(0x8a5a34, 0.9);
  // Foot-bone local: +Y toward toes. Plank + two teeth + V straps.
  // Sized/proud enough to read on BOTH feet at gameplay distance.
  const plank = mesh(new THREE.BoxGeometry(0.17, 0.37, 0.04), wood, [0, 0.15, -0.085]);
  group.add(plank);
  [-0.03, 0.22].forEach((toothY) => {
    group.add(mesh(new THREE.BoxGeometry(0.17, 0.05, 0.075), mat(0x6e4525, 0.9), [0, toothY, -0.12]));
  });
  [-1, 1].forEach((strapSide) => {
    const strap = mesh(new THREE.BoxGeometry(0.035, 0.2, 0.022), mat(0x7c171d, 0.88), [0.045 * strapSide, 0.2, 0.035]);
    strap.rotation.set(0.45, 0, 0.5 * strapSide);
    group.add(strap);
  });
  // Foot-bone local axes (pack Idle): length +Y -> front, thickness
  // +Z -> up, in bone space. Basis-map the plank under the sole.
  // Left foot bone is mirrored, so flip the X components for it —
  // one shared basis left the left geta buried/wrong-way.
  const flip = mirrored ? -1 : 1;
  const lengthAxis = new THREE.Vector3(-0.48 * flip, 0.81, 0.34).normalize();
  const upAxis = new THREE.Vector3(0.02 * flip, -0.37, 0.93).normalize();
  const sideAxis = new THREE.Vector3().crossVectors(lengthAxis, upAxis).normalize();
  const basis = new THREE.Matrix4().makeBasis(
    sideAxis,
    lengthAxis,
    new THREE.Vector3().crossVectors(sideAxis, lengthAxis).normalize(),
  );
  group.quaternion.setFromRotationMatrix(basis);
  group.position.copy(upAxis).multiplyScalar(-0.045);
  return group;
}

// Torn cloak ribbons (base identity; hidden when a cape is equipped).
function buildCloakRibbons(): THREE.Group {
  const group = new THREE.Group();
  // Shoulder drape over the left side.
  const drape = mesh(new THREE.SphereGeometry(0.2, 16, 12), mat(0x171a20, 0.96), [0.13, 0.2, -0.08]);
  drape.scale.set(0.95, 0.45, 0.8);
  group.add(drape);
  return group;
}

const SLOT_BONES: Record<EquipmentSlot, string> = {
  rightHand: 'RightHand',
  leftHand: 'LeftHand',
  head: 'Head',
  chest: 'Spine2',
  legs: 'Hips',
  boots: 'Hips',
  gloves: 'Hips',
  back: 'Spine2',
};

// Limb-piece joint names (equipment/pieces.ts) -> CC0 bones. Pieces
// are built hanging -Y; bone +Y runs down the limb, so flip around Z
// (keeps the front plate facing +Z).
const JOINT_BONES: Record<string, string> = {
  hipRight: 'RightUpLeg',
  hipLeft: 'LeftUpLeg',
  kneeRight: 'RightLeg',
  kneeLeft: 'LeftLeg',
  ankleRight: 'RightFoot',
  ankleLeft: 'LeftFoot',
  elbowRight: 'RightForeArm',
  elbowLeft: 'LeftForeArm',
};

type ActionKind =
  | 'attack' | 'heavy' | 'combo' | 'skill' | 'dodge' | 'deflect'
  | 'hit' | 'stagger' | 'knockdown' | 'potion' | 'interact'
  | 'victory' | 'finisher';

interface ActionState {
  kind: ActionKind;
  elapsed: number;
  duration: number;
  style: string;
  trailColor: number;
}

const SKILL_DURATIONS: Record<HeroSkillId, number> = {
  'slash-combo': 1.26,
  whirlwind: 1.1,
  'dash-strike': 0.65,
  'ember-slam': 1.2,
};

function envelope(fraction: number): number {
  // Anticipation -> strike -> recovery curve.
  if (fraction < 0.32) return -0.45 * (fraction / 0.32);
  if (fraction < 0.58) return -0.45 + 1.45 * ((fraction - 0.32) / 0.26);
  return 1 - (fraction - 0.58) / 0.42;
}

export function createCc0HeroRig(): HeroRig {
  const group = new THREE.Group();
  const facingGroup = new THREE.Group();
  facingGroup.rotation.y = Math.PI; // pack rig faces -Z; hero faces +Z
  group.add(facingGroup);
  const shadow = mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false }),
    [0, 0.015, 0],
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.castShadow = false;
  group.add(shadow);

  const attachPoints = {} as Record<EquipmentSlot, THREE.Group>;
  (Object.keys(SLOT_BONES) as EquipmentSlot[]).forEach((slot) => {
    attachPoints[slot] = new THREE.Group();
  });
  const equipped: Partial<Record<EquipmentSlot, THREE.Object3D>> = {};
  const pendingEquips = new Map<EquipmentSlot, THREE.Object3D | null>();

  let bones: Record<string, THREE.Bone> = {};
  let mixer: THREE.AnimationMixer | null = null;
  const actions = new Map<string, THREE.AnimationAction>();
  let locomotionAction: THREE.AnimationAction | null = null;
  let ponytail: THREE.Group | null = null;
  let robeTorso: THREE.Group | null = null;
  let cloakRibbons: THREE.Group | null = null;
  const getaGroups: THREE.Group[] = [];
  let loaded = false;

  // --- Cloth physics (common verlet, models/cloth.ts) ---
  // Pieces live in hero-group space; top-row pins follow bone
  // anchors, so limbs/attacks/whirlwind drag the cloth naturally.
  // Simple sway/flow over smoothness (Hoang): ~270 particles total.
  interface HeroClothPiece {
    cloth: VerletCloth;
    anchors: THREE.Object3D[];
    shape: THREE.Vector3[];
    columns: number;
    lastPinCenter: THREE.Vector3;
  }
  const clothPieces: HeroClothPiece[] = [];
  const clothCloakGroup = new THREE.Group();
  group.add(clothCloakGroup);
  const clothTemp = new THREE.Vector3();
  const clothPinPositions: THREE.Vector3[] = [];
  for (let pinIndex = 0; pinIndex < 4; pinIndex += 1) {
    clothPinPositions.push(new THREE.Vector3());
  }

  function addClothPiece(
    boneName: string,
    anchorOffsets: Array<[number, number, number]>,
    shape: THREE.Vector3[],
    columns: number,
    rows: number,
    material: THREE.Material,
    options: {
      gravityScale?: number;
      windScale?: number;
      damping?: number;
      colliders?: Array<[number, number, number, number]>;
      columnLengths?: number[];
      parent?: THREE.Group;
    } = {},
  ): void {
    const anchors: THREE.Object3D[] = [];
    anchorOffsets.forEach((offset) => {
      const anchor = new THREE.Object3D();
      attachToBone(boneName, anchor, offset);
      anchors.push(anchor);
    });
    const cloth = new VerletCloth({
      columns,
      rows,
      material,
      initialPositions: shape,
      gravityScale: options.gravityScale,
      windScale: options.windScale,
      damping: options.damping,
      colliders: options.colliders,
      columnLengths: options.columnLengths,
    });
    (options.parent ?? group).add(cloth.mesh);
    clothPieces.push({
      cloth,
      anchors,
      shape,
      columns,
      lastPinCenter: new THREE.Vector3(999, 999, 999),
    });
  }

  const TORSO_COLLIDERS: Array<[number, number, number, number]> = [
    [0, 1.38, -0.02, 0.22],
    [0, 1.06, -0.02, 0.21],
    [0, 0.74, -0.02, 0.22],
  ];

  function buildHeroCloth(): void {
    const hairCloth = new THREE.MeshStandardMaterial({
      color: 0x14171d, roughness: 0.95, side: THREE.DoubleSide,
    });
    const robeCloth = new THREE.MeshStandardMaterial({
      color: 0x1d2129, roughness: 0.94, side: THREE.DoubleSide,
    });
    const cloakCloth = new THREE.MeshStandardMaterial({
      color: 0x171a20, roughness: 0.96, side: THREE.DoubleSide,
    });
    const sashCloth = new THREE.MeshStandardMaterial({
      color: 0x8c1a20, roughness: 0.88, side: THREE.DoubleSide,
    });
    const hakamaCloth = new THREE.MeshStandardMaterial({
      color: 0x1a1e26, roughness: 0.95, side: THREE.DoubleSide,
    });

    // Ponytail: one flowing mass, side drift like the target.
    addClothPiece(
      'Head',
      [[0.04, 0.43, -0.07], [0.09, 0.45, -0.09], [0.14, 0.43, -0.07]],
      stripPositions(3, 8, 0.17, 0.05, 1.05, 0.16, 0.34),
      3, 8, hairCloth,
      { gravityScale: 0.92, windScale: 1.0, colliders: [[0, 1.82, 0, 0.13], ...TORSO_COLLIDERS] },
    );
    // Torn cloak ribbons (hidden when a cape is equipped).
    const cloakLengths = [1.15, 0.9, 1.3, 1.0, 1.2];
    cloakLengths.forEach((length, index) => {
      const ribbonX = -0.2 + index * 0.1;
      addClothPiece(
        'Spine2',
        [[ribbonX - 0.035, 0.28, -0.17], [ribbonX + 0.035, 0.28, -0.17]],
        stripPositions(2, 6, 0.16, 0.07, length, 0.14, (index - 2) * 0.03),
        2, 6, cloakCloth,
        { windScale: 0.9, colliders: TORSO_COLLIDERS, parent: clothCloakGroup },
      );
    });
    // Sash tails down the front/side thigh.
    const sashTails: Array<{ x: number; z: number; length: number }> = [
      { x: -0.075, z: 0.2, length: 0.8 },
      { x: 0.01, z: 0.205, length: 0.66 },
      { x: 0.24, z: 0.1, length: 0.76 },
    ];
    sashTails.forEach((tail) => {
      addClothPiece(
        'Spine',
        [[tail.x - 0.032, 0.0, tail.z], [tail.x + 0.032, 0.0, tail.z]],
        stripPositions(2, 6, 0.07, 0.055, tail.length, -0.03, tail.x * 0.25),
        2, 6, sashCloth,
        { gravityScale: 0.92, windScale: 1.0, colliders: TORSO_COLLIDERS },
      );
    });
    // Robe skirt panels: front pair + sides, flowing over hakama.
    const robePanels: Array<{ x: number; z: number }> = [
      { x: -0.15, z: 0.17 },
      { x: 0.15, z: 0.17 },
      { x: -0.25, z: -0.02 },
      { x: 0.25, z: -0.02 },
    ];
    robePanels.forEach((panel) => {
      addClothPiece(
        'Spine2',
        [
          [panel.x - 0.11, -0.4, panel.z],
          [panel.x, -0.42, panel.z + 0.02],
          [panel.x + 0.11, -0.4, panel.z],
        ],
        stripPositions(3, 5, 0.24, 0.31, 0.56, panel.z > 0 ? -0.05 : 0.08, panel.x * 0.3),
        3, 5, robeCloth,
        { windScale: 1.1, colliders: TORSO_COLLIDERS },
      );
    });
    // Sleeve flaps hanging from the sleeve hems.
    addClothPiece(
      'RightArm',
      [[-0.13, 0.44, 0], [0, 0.47, 0.03], [0.13, 0.44, 0]],
      stripPositions(3, 5, 0.22, 0.26, 0.26, 0.05, -0.05),
      3, 5, robeCloth,
      { windScale: 1.2 },
    );
    addClothPiece(
      'LeftArm',
      [[-0.09, 0.36, 0], [0, 0.39, 0.02], [0.09, 0.36, 0]],
      stripPositions(3, 5, 0.17, 0.21, 0.24, 0.04, 0.04),
      3, 5, robeCloth,
      { windScale: 1.2 },
    );
    // Hakama hems: back strip per leg (front strip read as a fin).
    (['Right', 'Left'] as const).forEach((side) => {
      const legX = side === 'Right' ? -0.16 : 0.16;
      [-0.17].forEach((hemZ) => {
        addClothPiece(
          `${side}Leg`,
          [[-0.12, 0.5, hemZ], [0, 0.53, hemZ * 1.08], [0.12, 0.5, hemZ]],
          stripPositions(3, 4, 0.18, 0.21, 0.2, hemZ > 0 ? -0.04 : 0.06, 0),
          3, 4, hakamaCloth,
          {
            windScale: 0.8,
            colliders: [[legX, 0.42, 0, 0.12], [legX, 0.14, 0, 0.1]],
          },
        );
      });
    });
  }

  function updateHeroCloth(delta: number, motion: ClothMotion): void {
    if (clothPieces.length === 0 || delta <= 0) return;
    group.updateWorldMatrix(true, false);
    clothPieces.forEach((piece) => {
      piece.anchors.forEach((anchor, column) => {
        anchor.getWorldPosition(clothTemp);
        group.worldToLocal(clothTemp);
        clothPinPositions[column].copy(clothTemp);
      });
      const pinCenter = clothPinPositions[0];
      const jumped = pinCenter.distanceTo(piece.lastPinCenter) > 0.65;
      if (!piece.cloth.isInitialized || jumped) {
        // Snap to the flowing silhouette (spawn/teleport).
        const positions = piece.shape.map((shapePoint, index) => {
          const column = index % piece.columns;
          const pin = clothPinPositions[column];
          return new THREE.Vector3(
            pin.x + shapePoint.x - piece.shape[column].x,
            pin.y + shapePoint.y,
            pin.z + shapePoint.z,
          );
        });
        piece.cloth.reset(positions);
      }
      piece.lastPinCenter.copy(pinCenter);
      piece.cloth.setPins(clothPinPositions.slice(0, piece.columns));
      piece.cloth.update(delta, motion);
    });
  }


  let moveSpeed = 0;
  let sprinting = false;
  let blocking = false;
  let dead = false;
  let action: ActionState | null = null;
  let attackStep = 0;
  let charging = false;
  let chargeElapsed = 0;
  let elapsedTotal = 0;
  let previousGroupPosition = group.position.clone();
  let previousRotationY = group.rotation.y;
  let hasPreviousTransform = false;

  // Whirlwind orbiting sword + wind ribbons + attack trail arc.
  const orbitSword = new THREE.Group();
  orbitSword.visible = false;
  group.add(orbitSword);
  const windGroup = new THREE.Group();
  windGroup.visible = false;
  for (let ringIndex = 0; ringIndex < 3; ringIndex += 1) {
    const ring = mesh(
      new THREE.TorusGeometry(0.82 - ringIndex * 0.09, 0.014, 6, 44, Math.PI * 1.55),
      new THREE.MeshBasicMaterial({
        color: ringIndex === 1 ? 0xd8f4e2 : 0x9fd8b4,
        transparent: true,
        opacity: 0.5 - ringIndex * 0.1,
        depthWrite: false,
      }),
      [0, 0.95 + ringIndex * 0.28, 0],
    );
    ring.rotation.x = Math.PI / 2 + (ringIndex - 1) * 0.22;
    ring.castShadow = false;
    windGroup.add(ring);
  }
  const leaves: THREE.Mesh[] = [];
  for (let leafIndex = 0; leafIndex < 18; leafIndex += 1) {
    const leaf = mesh(
      new THREE.PlaneGeometry(0.09, 0.05),
      new THREE.MeshBasicMaterial({
        color: leafIndex % 3 ? 0x5d8a4a : 0xa8894a,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      }),
    );
    leaf.castShadow = false;
    leaves.push(leaf);
    windGroup.add(leaf);
  }
  group.add(windGroup);
  const trail = mesh(
    new THREE.TorusGeometry(0.88, 0.02, 6, 36, Math.PI * 0.95),
    new THREE.MeshBasicMaterial({
      color: 0xdfe8dd, transparent: true, opacity: 0, depthWrite: false,
    }),
    [0, 1.3, 0.25],
  );
  trail.castShadow = false;
  group.add(trail);
  const deflectRing = mesh(
    new THREE.TorusGeometry(0.4, 0.015, 6, 36),
    new THREE.MeshBasicMaterial({
      color: 0xffe9a8, transparent: true, opacity: 0, depthWrite: false,
    }),
    [0, 1.35, 0.55],
  );
  deflectRing.castShadow = false;
  group.add(deflectRing);

  function attachToBone(
    boneName: string,
    child: THREE.Object3D,
    offset: [number, number, number] = [0, 0, 0],
    rotation?: [number, number, number],
    scale?: [number, number, number],
    quaternion?: THREE.Quaternion,
  ): THREE.Group | null {
    const bone = bones[boneName];
    if (!bone) return null;
    const wrapper = new THREE.Group();
    wrapper.scale.setScalar(COUNTER_SCALE);
    wrapper.position.set(
      offset[0] / MODEL_SCALE,
      offset[1] / MODEL_SCALE,
      offset[2] / MODEL_SCALE,
    );
    if (rotation) wrapper.rotation.set(...rotation);
    if (quaternion) wrapper.quaternion.copy(quaternion);
    if (scale) wrapper.scale.multiply(new THREE.Vector3(...scale));
    wrapper.add(child);
    bone.add(wrapper);
    return wrapper;
  }

  function applyEquip(slot: EquipmentSlot, model: THREE.Object3D | null): void {
    const previous = equipped[slot];
    if (previous) {
      previous.removeFromParent();
      delete equipped[slot];
    }
    if (slot === 'back' && cloakRibbons) cloakRibbons.visible = !model;
    if (slot === 'back') clothCloakGroup.visible = !model;
    if (slot === 'chest' && robeTorso) robeTorso.visible = true; // robe under armor
    if (slot === 'boots') getaGroups.forEach((geta) => { geta.visible = true; });
    if (!model) return;
    if (!loaded) {
      pendingEquips.set(slot, model);
      equipped[slot] = model;
      return;
    }
    // Limb pieces distribute onto leg/arm bones.
    const attachParts = model.userData.attachParts as
      | Partial<Record<string, THREE.Object3D>>
      | undefined;
    if (attachParts) {
      const holder = new THREE.Group();
      Object.entries(attachParts).forEach(([jointName, part]) => {
        if (!part) return;
        const isFoot = jointName.startsWith('ankle');
        const wrapper = attachToBone(
          JOINT_BONES[jointName],
          part,
          [0, 0, 0],
          isFoot ? [-Math.PI / 2, 0, 0] : [0, 0, Math.PI],
          slot === 'legs' ? [0.92, 0.95, 0.92] : [0.9, 0.95, 0.9],
        );
        if (wrapper) holder.add(new THREE.Group()); // placeholder keeps holder non-empty
        if (wrapper) holder.userData[jointName] = wrapper;
      });
      // Removal: detach wrappers when the holder leaves the scene.
      holder.userData.detachParts = () => {
        Object.values(holder.userData).forEach((value) => {
          if (value instanceof THREE.Object3D) value.removeFromParent();
        });
      };
      const originalRemove = holder.removeFromParent.bind(holder);
      holder.removeFromParent = () => {
        (holder.userData.detachParts as () => void)();
        return originalRemove();
      };
      equipped[slot] = holder;
      return;
    }
    let wrapper: THREE.Group | null = null;
    if (slot === 'rightHand') {
      // Katana grip at origin, blade +Y. Flip so the blade points
      // up/forward from the fist instead of hanging to the ground.
      // Blade +Y mapped to up/forward in hand-bone local space
      // (computed from the pack Idle pose hand axes).
      wrapper = attachToBone('RightHand', model, [-0.05, 0.11, 0.03], undefined, undefined,
        new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(0.05, -0.25, -0.95).normalize(),
        ));
    } else if (slot === 'leftHand') {
      // Kite shield face +Z in equip space; face it forward/outward
      // from the left forearm, point down.
      const shieldNormal = new THREE.Vector3(-0.86, 0.51, 0.12).normalize();
      const shieldUp = new THREE.Vector3(-0.47, -0.65, -0.6).normalize();
      const shieldSide = new THREE.Vector3().crossVectors(shieldNormal, shieldUp).normalize();
      const shieldBasis = new THREE.Matrix4().makeBasis(
        shieldUp,
        shieldSide,
        shieldNormal,
      );
      wrapper = attachToBone('LeftHand', model, [0.02, 0.04, 0.07], undefined, [1, 1, 1],
        new THREE.Quaternion().setFromRotationMatrix(shieldBasis));
    } else if (slot === 'head') {
      wrapper = attachToBone('Head', model, [0, 0.17, 0], undefined, [0.96, 0.96, 0.96]);
    } else if (slot === 'chest') {
      // Armor built for the pivot hero (shoulders +0.16, waist -0.30,
      // sode at ±0.36): narrow it onto this torso and drop it so the
      // sode caps sit on the shoulder line, skirt over the sash.
      wrapper = attachToBone('Spine2', model, [0, -0.05, 0.09], undefined, [1.32, 1.12, 1.22]);
    } else if (slot === 'back') {
      wrapper = attachToBone('Spine2', model, [0, 0.14, -0.05], undefined, [0.96, 0.96, 0.96]);
    }
    if (wrapper) equipped[slot] = wrapper;
  }

  const loader = new GLTFLoader();
  // The GitHub snapshot push is text-only, so a fresh clone may lack
  // the binary GLB. A base64 text copy ships next to it in the repo
  // (public/models/quaternius-animated-human.glb.b64): try the GLB
  // first (identical behavior when present), and only on failure
  // fetch + decode the .b64 and parse the bytes directly.
  async function loadHeroGltf(): Promise<GLTF> {
    try {
      return await loader.loadAsync('/models/quaternius-animated-human.glb');
    } catch {
      const response = await fetch('/models/quaternius-animated-human.glb.b64');
      if (!response.ok) {
        throw new Error(`Hero model fallback fetch failed: ${response.status}`);
      }
      const base64Text = (await response.text()).replace(/\s+/g, '');
      const binaryText = atob(base64Text);
      const modelBytes = new Uint8Array(binaryText.length);
      for (let byteIndex = 0; byteIndex < binaryText.length; byteIndex += 1) {
        modelBytes[byteIndex] = binaryText.charCodeAt(byteIndex);
      }
      return loader.parseAsync(modelBytes.buffer, '/models/');
    }
  }
  void loadHeroGltf().then((gltf) => {
    const model = gltf.scene;
    model.scale.set(MODEL_SCALE*0.88, MODEL_SCALE*1.07, MODEL_SCALE*0.92);
    facingGroup.add(model);
    model.traverse((object) => {
      if ((object as THREE.Bone).isBone) {
        bones[object.name] = object as THREE.Bone;
      }
      const skinned = object as THREE.Mesh;
      if (skinned.isMesh) {
        skinned.castShadow = true;
        const material = skinned.material as THREE.MeshStandardMaterial;
        if (material.map) material.map = recoloredTexture(material.map);
        material.roughness = 0.92;
        material.metalness = 0;
      }
    });
    mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      actions.set(clip.name, mixer.clipAction(clip));
    }
    loaded = true;

    // Renjiro identity + base outfit overlays.
    const hair = buildHair();
    ponytail = hair.ponytail;
    attachToBone('Head', hair.group, [0, 0.17, 0]);
    robeTorso = buildRobeTorso();
    attachToBone('Spine2', robeTorso, [0, 0.02, 0]);
    attachToBone('RightArm', buildSleeve(false));
    // Fist wrap: elongated along the grip axis, centered on the grip
    // origin, enclosing grip + open pack fingers so the katana reads
    // clenched in the fist instead of floating beside an open hand.
    const handWrap = mesh(new THREE.SphereGeometry(0.075, 14, 10), mat(0x1c1f26, 0.95));
    handWrap.scale.set(1.0, 1.65, 1.0);
    const wrapHolder = new THREE.Group();
    wrapHolder.add(handWrap);
    wrapHolder.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0.05, -0.25, -0.95).normalize(),
    );
    attachToBone('RightHand', wrapHolder, [-0.05, 0.11, 0.03]);
    attachToBone('LeftArm', buildSleeve(true));
    attachToBone('Spine', buildSash(), [0, 0.04, 0]);
    cloakRibbons = buildCloakRibbons();
    attachToBone('Spine2', cloakRibbons, [0, 0.1, 0]);
    (['Right', 'Left'] as const).forEach((side) => {
      attachToBone(`${side}UpLeg`, buildHakamaPiece(0.185, 0.26, 0.86));
      attachToBone(`${side}Leg`, buildHakamaPiece(0.235, 0.22, 0.84));
      const geta = buildGeta(side === 'Left');
      getaGroups.push(geta);
      attachToBone(`${side}Foot`, geta);
    });

    buildHeroCloth();

    // Apply equipment queued before the model arrived.
    const queued = [...pendingEquips.entries()];
    pendingEquips.clear();
    queued.forEach(([slot, queuedModel]) => {
      delete equipped[slot];
      applyEquip(slot, queuedModel);
    });
    playLocomotion(true);
  }).catch(() => {
    // Model failed to load: rig stays an invisible placeholder rather
    // than crashing the engine; gameplay logic is unaffected.
  });

  function playLocomotion(force = false): void {
    if (!mixer || dead) return;
    const clipName = moveSpeed > 2.6 ? 'Run' : moveSpeed > 0.25 ? 'Walk' : 'Idle';
    const next = actions.get(clipName);
    if (!next) return;
    next.timeScale =
      clipName === 'Walk'
        ? THREE.MathUtils.clamp(moveSpeed / 1.8, 0.6, 1.6)
        : clipName === 'Run'
          ? THREE.MathUtils.clamp(moveSpeed / 4.2, 0.7, sprinting ? 1.75 : 1.35)
          : 1;
    if (next === locomotionAction && !force) return;
    next.reset().fadeIn(0.16).play();
    locomotionAction?.fadeOut(0.16);
    locomotionAction = next;
  }

  // Procedural pose layer: rotate a bone by a hero-local axis/angle
  // on top of whatever the mixer posed this frame.
  const tempQuaternion = new THREE.Quaternion();
  const tempQuaternionB = new THREE.Quaternion();
  function poseBone(boneName: string, axis: THREE.Vector3, angle: number): void {
    const bone = bones[boneName];
    if (!bone || !bone.parent || angle === 0) return;
    const facingWorld = facingGroup.getWorldQuaternion(tempQuaternion);
    const parentWorld = bone.parent.getWorldQuaternion(tempQuaternionB);
    // Parent orientation relative to hero facing, then conjugate the
    // hero-local rotation into bone-parent space.
    const relative = facingWorld.clone().invert().multiply(parentWorld);
    const local = relative.clone().invert()
      .multiply(new THREE.Quaternion().setFromAxisAngle(axis, angle))
      .multiply(relative);
    bone.quaternion.premultiply(local);
  }
  const AXIS_X = new THREE.Vector3(1, 0, 0);
  const AXIS_Y = new THREE.Vector3(0, 1, 0);
  const AXIS_Z = new THREE.Vector3(0, 0, 1);

  function startAction(kind: ActionKind, duration: number, style = '', trailColor = 0xdfe8dd): boolean {
    if (dead) return false;
    if (action && action.elapsed < action.duration * 0.55 && kind !== 'deflect') return false;
    action = { kind, elapsed: 0, duration, style, trailColor };
    return true;
  }

  const COMBO_POSES: Record<ComboAnimId, { swingX: number; swingZ: number; twist: number; spin: number; crouch: number }> = {
    'diag-cut': { swingX: -2.0, swingZ: -0.7, twist: 0.55, spin: 0, crouch: 0.08 },
    backhand: { swingX: -1.7, swingZ: 0.9, twist: -0.6, spin: 0, crouch: 0.05 },
    'overhead-finisher': { swingX: -2.7, swingZ: -0.15, twist: 0.25, spin: 0, crouch: 0.16 },
    'rising-launcher': { swingX: -2.9, swingZ: -0.3, twist: -0.35, spin: 0, crouch: -0.05 },
    'cross-slash': { swingX: -1.85, swingZ: 0.75, twist: -0.5, spin: 0, crouch: 0.06 },
    'spin-slash': { swingX: -1.55, swingZ: -1.15, twist: 0.4, spin: Math.PI * 2, crouch: 0.1 },
    'overhead-crush': { swingX: -2.75, swingZ: 0, twist: 0.15, spin: 0, crouch: 0.2 },
    'heavy-cleave': { swingX: -2.5, swingZ: -0.55, twist: 0.5, spin: 0, crouch: 0.14 },
    'piercing-thrust': { swingX: -1.62, swingZ: 0.1, twist: 0.45, spin: 0, crouch: 0.12 },
    'sweep-knockdown': { swingX: -1.25, swingZ: -1.2, twist: 0.55, spin: 0, crouch: 0.34 },
    'cyclone-slash': { swingX: -1.6, swingZ: -1.25, twist: 0.4, spin: Math.PI * 4, crouch: 0.08 },
    'twin-crush': { swingX: -2.65, swingZ: -0.35, twist: 0.3, spin: 0, crouch: 0.18 },
    'sky-launcher': { swingX: -3.0, swingZ: -0.2, twist: -0.3, spin: 0, crouch: -0.08 },
    'ember-executioner': { swingX: -2.85, swingZ: -0.45, twist: 0.45, spin: 0, crouch: 0.22 },
  };

  function applyActionPose(): void {
    trail.material = trail.material as THREE.MeshBasicMaterial;
    (trail.material as THREE.MeshBasicMaterial).opacity = 0;
    (deflectRing.material as THREE.MeshBasicMaterial).opacity = 0;
    windGroup.visible = false;
    orbitSword.visible = false;
    const swordWrapper = equipped.rightHand;
    if (swordWrapper) swordWrapper.visible = true;
    facingGroup.rotation.x = 0;
    facingGroup.position.y = 0.04; // standing on geta teeth

    // Idle guard: right arm forward, elbow bent, blade up; left arm
    // carries the shield in front. Fades out while running.
    const guardWeight = moveSpeed > 2.6 ? 0 : 1;
    if (!action && !blocking && !dead) {
      // Target guard: right arm extended holding the katana up,
      // left arm relaxed down, torso/head turned slightly.
      poseBone('RightArm', AXIS_Z, 0.62 * guardWeight);
      poseBone('RightArm', AXIS_X, 0.1 * guardWeight);
      poseBone('RightForeArm', AXIS_X, 0.3 * guardWeight);
      poseBone('RightForeArm', AXIS_Z, 0.12 * guardWeight);
      poseBone('LeftArm', AXIS_Z, 0.14 * guardWeight);
      poseBone('LeftArm', AXIS_X, -0.08 * guardWeight);
      poseBone('LeftForeArm', AXIS_X, -0.1 * guardWeight);
      poseBone('Spine2', AXIS_Y, 0.18 * guardWeight);
      poseBone('Head', AXIS_Y, -0.22 * guardWeight);
    }
    if (blocking && !action) {
      poseBone('LeftArm', AXIS_X, -1.05);
      poseBone('LeftForeArm', AXIS_X, -0.7);
      poseBone('RightArm', AXIS_X, 0.7);
      poseBone('RightForeArm', AXIS_X, 1.0);
      poseBone('Spine2', AXIS_Y, 0.28);
    }
    if (charging) {
      const shake = Math.sin(elapsedTotal * 55) * 0.03 * Math.min(1, chargeElapsed);
      poseBone('RightArm', AXIS_X, -0.75 + shake);
      poseBone('RightArm', AXIS_Z, -0.55);
      poseBone('RightForeArm', AXIS_X, 1.5);
      poseBone('Spine2', AXIS_Y, -0.4);
      poseBone('Spine2', AXIS_X, 0.12);
      return;
    }
    if (!action) return;
    const fraction = Math.min(1, action.elapsed / action.duration);
    const swing = envelope(fraction);
    const strikeGlow = Math.max(0, 1 - Math.abs(fraction - 0.58) / 0.3);

    switch (action.kind) {
      case 'attack':
      case 'heavy':
      case 'combo':
      case 'finisher': {
        const pose = action.kind === 'combo' || action.kind === 'finisher'
          ? COMBO_POSES[action.style as ComboAnimId] ?? COMBO_POSES['diag-cut']
          : action.kind === 'heavy'
            ? COMBO_POSES['heavy-cleave']
            : COMBO_POSES[attackStep === 1 ? 'backhand' : attackStep === 2 ? 'overhead-finisher' : 'diag-cut'];
        const anticipation = Math.min(0, swing);
        const strike = Math.max(0, swing);
        poseBone('RightArm', AXIS_X, -(anticipation * 0.9 + strike * pose.swingX * 0.62 - 0.35));
        poseBone('RightArm', AXIS_Z, strike * pose.swingZ - anticipation * pose.swingZ * 0.6);
        poseBone('RightForeArm', AXIS_X, 0.5 + anticipation * 0.9 - strike * 0.35);
        poseBone('LeftArm', AXIS_X, -0.4 - strike * 0.35);
        poseBone('LeftForeArm', AXIS_X, -0.7);
        poseBone('Spine2', AXIS_Y, swing * pose.twist);
        poseBone('Spine2', AXIS_X, strike * pose.crouch);
        if (pose.spin) {
          facingGroup.rotation.y = Math.PI + pose.spin * Math.min(1, Math.max(0, (fraction - 0.25) / 0.55));
        }
        const trailMaterial = trail.material as THREE.MeshBasicMaterial;
        trailMaterial.color.setHex(action.trailColor);
        trailMaterial.opacity = strikeGlow * 0.75;
        trail.rotation.set(0.4, 0, 2.4 - swing * 2.2);
        trail.position.set(-0.15, 1.32 - pose.crouch * 0.4, 0.3);
        break;
      }
      case 'skill': {
        if (action.style === 'whirlwind') {
          // Hand on hip, swing outward, sword flies around him.
          poseBone('LeftArm', AXIS_Z, 0.85);
          poseBone('LeftForeArm', AXIS_X, -1.85);
          poseBone('LeftForeArm', AXIS_Z, -0.5);
          const release = THREE.MathUtils.clamp((fraction - 0.2) / 0.1, 0, 1);
          const catchPhase = THREE.MathUtils.clamp((fraction - 0.84) / 0.12, 0, 1);
          const orbiting = release > 0 && catchPhase < 1;
          poseBone('RightArm', AXIS_Z, -0.4 - Math.sin(Math.min(1, fraction / 0.24) * Math.PI) * 1.5 + catchPhase * 0.6);
          poseBone('RightArm', AXIS_X, 0.5 + release * 0.3 - catchPhase * 0.4);
          poseBone('RightForeArm', AXIS_X, 0.6 - release * 0.45);
          poseBone('Spine2', AXIS_Y, Math.sin(fraction * Math.PI) * 0.3);
          windGroup.visible = fraction > 0.14 && fraction < 0.96;
          windGroup.rotation.y = -fraction * Math.PI * 7;
          windGroup.children.forEach((child, index) => {
            if (index < 3) child.rotation.z = fraction * 9 + index * 2.1;
          });
          leaves.forEach((leaf, index) => {
            const angle = -fraction * Math.PI * 7 + (index / leaves.length) * Math.PI * 2;
            const radius = 0.72 + (index % 4) * 0.09;
            leaf.position.set(
              Math.cos(angle) * radius,
              0.55 + ((index * 37) % 10) / 10 * 1.05 + Math.sin(fraction * 12 + index) * 0.08,
              Math.sin(angle) * radius,
            );
            leaf.rotation.set(fraction * 14 + index, angle, index * 1.7);
          });
          if (orbiting && swordWrapper) {
            swordWrapper.visible = false;
            if (orbitSword.children.length === 0) {
              const swordModel = swordWrapper.children[0];
              if (swordModel) orbitSword.add(swordModel.clone());
            }
            orbitSword.visible = true;
            const orbitAngle = -Math.PI / 2 - (fraction - 0.22) * Math.PI * 6.4;
            orbitSword.position.set(
              Math.cos(orbitAngle) * 1.0,
              1.28 + Math.sin((fraction - 0.22) * Math.PI * 4) * 0.12,
              Math.sin(orbitAngle) * 1.0,
            );
            orbitSword.rotation.set(0, -orbitAngle, Math.PI / 2.3);
          }
        } else if (action.style === 'dash-strike') {
          poseBone('RightArm', AXIS_X, 1.65);
          poseBone('RightForeArm', AXIS_X, 0.15);
          poseBone('LeftArm', AXIS_X, 0.65);
          poseBone('Spine2', AXIS_X, 0.34);
          poseBone('Spine2', AXIS_Y, 0.4);
          const trailMaterial = trail.material as THREE.MeshBasicMaterial;
          trailMaterial.color.setHex(0xcfe8ff);
          trailMaterial.opacity = strikeGlow * 0.8;
          trail.rotation.set(1.2, 0, 0.4);
        } else if (action.style === 'ember-slam') {
          const raise = fraction < 0.45 ? fraction / 0.45 : 1;
          const slam = fraction < 0.45 ? 0 : Math.min(1, (fraction - 0.45) / 0.18);
          poseBone('RightArm', AXIS_X, 2.75 * raise - slam * 1.9);
          poseBone('RightForeArm', AXIS_X, 0.4 * raise - slam * 0.25);
          poseBone('LeftArm', AXIS_X, -2.2 * raise + slam * 1.5);
          poseBone('Spine2', AXIS_X, -0.18 * raise + slam * 0.5);
          facingGroup.position.y = 0.04 + Math.sin(Math.min(1, fraction / 0.55) * Math.PI) * 0.22 * (1 - slam);
          const trailMaterial = trail.material as THREE.MeshBasicMaterial;
          trailMaterial.color.setHex(0xff6a26);
          trailMaterial.opacity = slam * (1 - fraction) * 0.9;
          trail.rotation.set(Math.PI / 2, 0, 0);
          trail.position.set(0, 0.25, 0.45);
          trail.scale.setScalar(1 + slam * 0.7);
        } else {
          // slash-combo: three timed cuts.
          const cutIndex = Math.min(2, Math.floor(fraction * 3));
          const cutFraction = fraction * 3 - cutIndex;
          const cutSwing = envelope(cutFraction);
          const cutPose = [COMBO_POSES['diag-cut'], COMBO_POSES.backhand, COMBO_POSES['overhead-finisher']][cutIndex];
          poseBone('RightArm', AXIS_X, -(Math.min(0, cutSwing) * 0.8 + Math.max(0, cutSwing) * cutPose.swingX * 0.62 - 0.35));
          poseBone('RightArm', AXIS_Z, cutSwing * cutPose.swingZ);
          poseBone('RightForeArm', AXIS_X, 0.6);
          poseBone('Spine2', AXIS_Y, cutSwing * cutPose.twist);
          const trailMaterial = trail.material as THREE.MeshBasicMaterial;
          trailMaterial.color.setHex(cutIndex === 2 ? 0xffd76a : 0xdfe8dd);
          trailMaterial.opacity = Math.max(0, 1 - Math.abs(cutFraction - 0.58) / 0.3) * 0.75;
          trail.rotation.set(0.4, 0, 2.4 - cutSwing * 2.2);
        }
        break;
      }
      case 'dodge': {
        const roll = fraction;
        facingGroup.rotation.x = roll * Math.PI * 2;
        facingGroup.position.y = 0.04 + Math.sin(roll * Math.PI) * 0.12;
        poseBone('Spine2', AXIS_X, 0.55);
        poseBone('RightArm', AXIS_X, 0.9);
        poseBone('LeftArm', AXIS_X, -0.9);
        break;
      }
      case 'deflect': {
        const snap = Math.sin(Math.min(1, fraction * 1.6) * Math.PI);
        poseBone('RightArm', AXIS_X, 1.55 * snap + 0.3);
        poseBone('RightArm', AXIS_Z, 0.75 * snap);
        poseBone('RightForeArm', AXIS_X, 0.35);
        poseBone('LeftArm', AXIS_X, -0.85);
        poseBone('Spine2', AXIS_Y, 0.5 * snap);
        const ringMaterial = deflectRing.material as THREE.MeshBasicMaterial;
        ringMaterial.opacity = (1 - fraction) * 0.9;
        deflectRing.scale.setScalar(0.7 + fraction * 0.7);
        deflectRing.rotation.z = fraction * 2;
        break;
      }
      case 'hit':
      case 'stagger': {
        const recoil = Math.sin(Math.min(1, fraction * 1.4) * Math.PI);
        poseBone('Spine2', AXIS_X, -0.32 * recoil);
        poseBone('Head', AXIS_X, -0.3 * recoil);
        poseBone('RightArm', AXIS_Z, -0.5 * recoil);
        poseBone('LeftArm', AXIS_Z, 0.5 * recoil);
        break;
      }
      case 'knockdown': {
        const fall = fraction < 0.3 ? fraction / 0.3 : fraction > 0.72 ? 1 - (fraction - 0.72) / 0.28 : 1;
        facingGroup.rotation.x = -fall * Math.PI / 2.15;
        facingGroup.position.y = 0.04 + fall * 0.12;
        break;
      }
      case 'potion': {
        const lift = Math.sin(fraction * Math.PI);
        poseBone('LeftArm', AXIS_X, -1.5 * lift);
        poseBone('LeftForeArm', AXIS_X, -1.9 * lift);
        poseBone('Head', AXIS_X, -0.35 * lift);
        break;
      }
      case 'interact': {
        const bow = Math.sin(fraction * Math.PI);
        poseBone('Spine2', AXIS_X, 0.42 * bow);
        poseBone('Head', AXIS_X, 0.25 * bow);
        poseBone('RightArm', AXIS_X, 0.5 * bow);
        break;
      }
      case 'victory': {
        const raise = Math.min(1, fraction * 2.2);
        poseBone('RightArm', AXIS_X, 2.85 * raise);
        poseBone('RightForeArm', AXIS_X, 0.25 * raise);
        poseBone('Head', AXIS_X, -0.22 * raise);
        break;
      }
    }
    if (action.kind !== 'skill' || action.style !== 'ember-slam') {
      trail.scale.setScalar(1);
    }
  }

  const rig: HeroRig = {
    group,
    attachPoints,
    equipped,
    equip(slot, model) {
      applyEquip(slot, model);
    },
    setMoving(moving, running = false, sprint = false) {
      moveSpeed = moving ? (sprint ? 7.2 : running ? 4.2 : 1.8) : 0;
      sprinting = sprint;
      playLocomotion();
    },
    setMoveSpeed(speed, sprint = false) {
      moveSpeed = speed;
      sprinting = sprint;
      playLocomotion();
    },
    playDodge() {
      return startAction('dodge', 0.52);
    },
    setBlocking(nextBlocking) {
      blocking = nextBlocking;
    },
    playDeflect(chain: number) {
      void chain;
      startAction('deflect', 0.42);
    },
    playHit(heavy) {
      startAction('hit', heavy ? 0.5 : 0.34);
    },
    playStagger() {
      startAction('stagger', 0.72);
    },
    playKnockdown() {
      startAction('knockdown', 1.35);
    },
    playDeath() {
      dead = true;
      action = null;
      const death = actions.get('Death');
      if (death) {
        death.reset().setLoop(THREE.LoopOnce, 1);
        death.clampWhenFinished = true;
        death.fadeIn(0.12).play();
        locomotionAction?.fadeOut(0.12);
        locomotionAction = null;
      }
    },
    playPotion() {
      startAction('potion', 0.95);
    },
    playInteract() {
      startAction('interact', 1.0);
    },
    playVictory() {
      startAction('victory', 1.5);
    },
    playComboMove(style, trailColorHex) {
      return startAction('combo', 0.58, style, trailColorHex ?? 0xdfe8dd);
    },
    revive() {
      dead = false;
      action = null;
      facingGroup.rotation.set(0, Math.PI, 0);
      facingGroup.position.y = 0;
      playLocomotion(true);
    },
    playAttack() {
      if (!startAction('attack', 0.44)) return attackStep;
      const step = attackStep;
      attackStep = (attackStep + 1) % 3;
      return step;
    },
    beginCharge() {
      if (dead || action) return false;
      charging = true;
      chargeElapsed = 0;
      return true;
    },
    releaseHeavy(chargeFraction: number) {
      void chargeFraction;
      if (!charging) return false;
      charging = false;
      return startAction('heavy', 0.78);
    },
    cancelCharge() {
      charging = false;
    },
    isCharging() {
      return charging;
    },
    playSkill(skillId) {
      return startAction('skill', SKILL_DURATIONS[skillId], skillId);
    },
    playFinisher(style: FinisherAnimStyle, durationSeconds) {
      const comboByStyle: Record<FinisherAnimStyle, ComboAnimId> = {
        'throat-slash': 'cross-slash',
        'belly-split': 'rising-launcher',
        'disarm-execute': 'diag-cut',
        'lantern-shatter': 'overhead-crush',
        'burn-bramble': 'spin-slash',
        'heart-pierce': 'piercing-thrust',
        'den-mother': 'cross-slash',
        'bell-silence': 'piercing-thrust',
        'stag-bow': 'diag-cut',
        'widow-pierce': 'overhead-crush',
      };
      return startAction('finisher', Math.max(0.6, durationSeconds), comboByStyle[style], 0xffd76a);
    },
    isBusy() {
      return charging || (action !== null && action.elapsed < action.duration);
    },
    update(deltaSeconds) {
      const delta = Math.min(Math.max(deltaSeconds, 0), 0.05);
      elapsedTotal += delta;
      if (charging) chargeElapsed += delta;
      if (action) {
        action.elapsed += delta;
        if (action.elapsed >= action.duration) action = null;
      }
      mixer?.update(delta);
      facingGroup.rotation.y = Math.PI;
      applyActionPose();
      // Cloth motion feed: hero velocity/turn + action spin/gust,
      // shared by every cloth piece and the equipped cape.
      let velocityX = 0;
      let velocityZ = moveSpeed;
      let turnRate = 0;
      if (hasPreviousTransform && delta > 0) {
        const worldDeltaX = group.position.x - previousGroupPosition.x;
        const worldDeltaZ = group.position.z - previousGroupPosition.z;
        const facingSin = Math.sin(group.rotation.y);
        const facingCos = Math.cos(group.rotation.y);
        velocityX = (worldDeltaX * facingCos - worldDeltaZ * facingSin) / delta;
        velocityZ = (worldDeltaX * facingSin + worldDeltaZ * facingCos) / delta;
        let rotationDelta = group.rotation.y - previousRotationY;
        while (rotationDelta > Math.PI) rotationDelta -= Math.PI * 2;
        while (rotationDelta < -Math.PI) rotationDelta += Math.PI * 2;
        turnRate = rotationDelta / delta;
        // Harness/idle-stepping: hero runs in place, so measured
        // velocity is 0 — fall back to the locomotion speed so
        // cloth still streams backward visibly.
        if (moveSpeed > 0.25 && Math.hypot(velocityX, velocityZ) < moveSpeed * 0.5) {
          velocityX = 0;
          velocityZ = moveSpeed;
        }
      }
      let spinRate = 0;
      let gust = 0;
      if (action) {
        const fraction = Math.min(1, action.elapsed / action.duration);
        if (action.kind === 'skill' && action.style === 'whirlwind') {
          spinRate = fraction > 0.16 && fraction < 0.92 ? -6.5 : 0;
          gust = 0.9;
        } else if (action.kind === 'combo' || action.kind === 'attack' || action.kind === 'heavy' || action.kind === 'finisher') {
          gust = Math.max(0, 1 - Math.abs(fraction - 0.58) / 0.35) * 0.85;
          if (action.style === 'spin-slash' || action.style === 'cyclone-slash') {
            spinRate = fraction > 0.25 && fraction < 0.8 ? -5 : 0;
          }
        } else if (action.kind === 'skill' && action.style === 'ember-slam') {
          gust = fraction > 0.45 ? 1.2 : 0.3;
        } else if (action.kind === 'dodge') {
          gust = 0.7;
        }
      }
      const clothMotion: ClothMotion = {
        velocityX: THREE.MathUtils.clamp(velocityX, -4, 4),
        velocityZ: THREE.MathUtils.clamp(velocityZ, -1.5, 5),
        turnRate: THREE.MathUtils.clamp(turnRate, -4, 4),
        speedFraction: Math.min(1, Math.max(moveSpeed, Math.hypot(velocityX, velocityZ)) / 7.2),
        spinRate,
        gust,
      };
      updateHeroCloth(delta, clothMotion);
      const updateCloth = equipped.back?.children[0]?.userData.updateCloth as CapeUpdate | undefined
        ?? (equipped.back?.userData.updateCloth as CapeUpdate | undefined);
      if (updateCloth && delta > 0) {
        updateCloth(delta, clothMotion);
      }
      previousGroupPosition.copy(group.position);
      previousRotationY = group.rotation.y;
      hasPreviousTransform = true;
    },
  };
  return rig;
}

// Back-compat for the screenshot harness trial API.
export async function createCc0BaseHero(): Promise<HeroRig> {
  return createCc0HeroRig();
}
