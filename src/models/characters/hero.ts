import * as THREE from 'three';
import type { FinisherAnimStyle } from '../../data/finishers';
import type { ComboAnimId, EquipmentSlot, HeroAnimationState, HeroSkillId } from '../../game/types';
import { ball, box, cone, cylinder, groupAt, limb, plate, taperedBox, torus } from '../helpers';
import { emissiveMaterial, material } from '../materials';
import type { CapeUpdate } from '../equipment/capes';

// The Warrior — samurai × European hybrid, modular base body with
// equipment attach points. Matches Hoang's approved concept: tall heroic
// proportions, long legs, narrow waist, topknot with emerald tie, scarred
// face + beard. Armor/gear live in equipment/ and snap onto attach points.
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
// Animation is procedural (limb swings in code), which is what makes
// swapped equipment just work — no skeletal rig to re-bind.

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

// Sculpted head: sphere deformed into a human skull — tapered jaw,
// flattened back, cheek planes, brow shelf. Not a ball on a neck.
function sculptedHead(): THREE.Mesh {
  const geometry = new THREE.SphereGeometry(1, 13, 11);
  const positions = geometry.getAttribute('position');
  for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex += 1) {
    let vertexX = positions.getX(vertexIndex);
    let vertexY = positions.getY(vertexIndex);
    let vertexZ = positions.getZ(vertexIndex);
    // Jaw taper: lower half narrows toward the chin.
    if (vertexY < -0.15) {
      const taper = 1 - (-vertexY - 0.15) * 0.42;
      vertexX *= taper;
      vertexZ *= 0.92 + taper * 0.08;
    }
    // Flatten the back of the skull, keep the face plane forward.
    if (vertexZ < -0.4) {
      vertexZ *= 0.88;
    }
    // Slight brow shelf + cheek hollow.
    if (vertexY > 0.18 && vertexY < 0.45 && vertexZ > 0.55) {
      vertexZ *= 1.05;
    }
    if (vertexY > -0.35 && vertexY < -0.05 && Math.abs(vertexX) > 0.55) {
      vertexX *= 0.94;
    }
    positions.setXYZ(vertexIndex, vertexX * 0.098, vertexY * 0.144, vertexZ * 0.11);
  }
  geometry.computeVertexNormals();
  const head = new THREE.Mesh(geometry, material('skinPale'));
  head.castShadow = true;
  return head;
}

export function createHero(): HeroRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  // --- Legs: long, tapered trousers, steel greaves, wrapped boots ---
  function buildLeg(sideSign: number): { hip: THREE.Group; knee: THREE.Group; ankle: THREE.Group } {
    const shin = groupAt([0, -0.5, 0]);
    shin.add(limb(0.066, 0.044, 0.48, 'clothDark', [0, -0.22, 0], 'cloth', 0.3)); // calf bulge
    // Greave: shaped steel plate down the front of the shin + side wings.
    const greave = plate(
      [
        [-0.048, 0.2],
        [0.048, 0.2],
        [0.04, -0.16],
        [0.022, -0.24],
        [-0.022, -0.24],
        [-0.04, -0.16],
      ],
      0.025,
      'steel',
      [0, -0.22, 0.068],
      'metal',
    );
    shin.add(greave);
    shin.add(box(0.02, 0.3, 0.1, 'steelBlack', [0.068, -0.22, 0.01], 'metal'));
    shin.add(box(0.02, 0.3, 0.1, 'steelBlack', [-0.068, -0.22, 0.01], 'metal'));
    // Wrap straps above the boot.
    shin.add(box(0.125, 0.035, 0.14, 'leatherDark', [0, -0.4, 0], 'cloth'));
    shin.add(box(0.12, 0.03, 0.135, 'leatherBrown', [0, -0.45, 0], 'cloth'));
    // Detail pass 2 greave: center ridge, rivets, ankle lame rows.
    shin.add(box(0.014, 0.36, 0.014, 'iron', [0, -0.22, 0.088], 'metal'));
    [-0.08, -0.2, -0.32].forEach((rivetY) => {
      shin.add(ball(0.009, 0.009, 0.009, 'ironDark', [0.038, rivetY, 0.082], 'metal', 5, 4));
      shin.add(ball(0.009, 0.009, 0.009, 'ironDark', [-0.038, rivetY, 0.082], 'metal', 5, 4));
    });
    [-0.42, -0.465].forEach((lameY) => {
      shin.add(box(0.115, 0.022, 0.02, 'steelDark', [0, lameY, 0.068], 'metal'));
    });
    // Boot on an ankle pivot so gait can flex toe-off / heel-strike.
    const ankle = groupAt([0, -0.47, 0]);
    shin.add(ankle);
    const bootToe = plate(
      [
        [-0.13, 0],
        [0.1, 0],
        [0.17, 0.035],
        [0.05, 0.09],
        [-0.08, 0.11],
        [-0.13, 0.07],
      ],
      0.105,
      'leatherDark',
      [0, -0.545, 0.02],
      'cloth',
    );
    bootToe.rotation.y = Math.PI / 2;
    bootToe.position.y = -0.075;
    ankle.add(bootToe);
    ankle.add(taperedBox(0.11, 0.12, 0.135, 0.145, 0.1, 'leatherDark', [0, -0.03, -0.01], 'cloth'));

    const hip = groupAt([0.115 * sideSign, 1.04, 0]);
    hip.add(limb(0.088, 0.062, 0.54, 'clothGreenDark', [0, -0.25, 0], 'cloth', 0.22)); // thigh
    // Thigh wrap + knee cop.
    hip.add(cylinder(0.082, 0.078, 0.04, 9, 'leatherDark', [0, -0.38, 0], 'cloth'));
    hip.add(ball(0.075, 0.07, 0.06, 'steelDark', [0, -0.5, 0.055], 'metal'));
    // Knee cop wings + center spike ridge.
    [-1, 1].forEach((wingSign) => {
      const kneeWing = plate([[0, 0.05], [0.07, 0.02], [0.085, -0.045], [0.01, -0.06]], 0.016, 'steel',
        [0.045 * wingSign, -0.5, 0.075], 'metal');
      kneeWing.scale.x = wingSign;
      hip.add(kneeWing);
    });
    hip.add(ball(0.02, 0.02, 0.02, 'ironDark', [0, -0.5, 0.115], 'metal', 6, 5));
    hip.add(shin);
    // Heroic stance: feet planted apart.
    hip.rotation.z = -0.07 * sideSign;
    body.add(hip);
    return { hip, knee: shin, ankle };
  }
  const legRight = buildLeg(-1);
  const legLeft = buildLeg(1);

  // --- Torso (waist pivot so attacks can twist) ---
  const torso = groupAt([0, 1.06, 0]);
  body.add(torso);
  const pelvis = cylinder(0.165, 0.155, 0.22, 11, 'clothDark', [0, 0.03, 0], 'cloth');
  pelvis.scale.set(1, 1, 0.72);
  torso.add(pelvis);
  const waist = cylinder(0.145, 0.16, 0.2, 11, 'clothGreenDark', [0, 0.17, 0], 'cloth');
  waist.scale.set(1, 1, 0.7);
  torso.add(waist); // narrow waist
  // Under-tunic chest (mostly covered by armor, shows at neck/arms).
  const chestUnder = cylinder(0.22, 0.155, 0.44, 12, 'clothGreenDark', [0, 0.42, 0], 'cloth');
  chestUnder.scale.set(1, 1, 0.62);
  torso.add(chestUnder);
  // Trapezius slope from neck to shoulders.
  const trapezius = cylinder(0.085, 0.21, 0.16, 11, 'clothGreenDark', [0, 0.6, -0.01], 'cloth');
  trapezius.scale.set(1.25, 1, 0.62);
  torso.add(trapezius);
  // Crossed collar V at the neck, cream trim — samurai under-layer.
  const collarLeft = box(0.05, 0.2, 0.02, 'clothFaded', [-0.055, 0.6, 0.125], 'cloth');
  collarLeft.rotation.z = 0.5;
  const collarRight = box(0.05, 0.2, 0.02, 'clothDark', [0.055, 0.6, 0.128], 'cloth');
  collarRight.rotation.z = -0.5;
  torso.add(collarLeft, collarRight);
  // Detail pass: layered cloth — diagonal chest strap with rivets,
  // obi wrap lines, hanging sash strips, katana scabbard at left hip.
  const chestStrap = box(0.07, 0.62, 0.018, 'leatherDark', [0.02, 0.34, 0.155], 'cloth');
  chestStrap.rotation.z = 0.55;
  torso.add(chestStrap);
  for (let rivetIndex = 0; rivetIndex < 4; rivetIndex += 1) {
    torso.add(
      ball(0.011, 0.011, 0.011, 'ironDark',
        [-0.1 + rivetIndex * 0.075, 0.52 - rivetIndex * 0.13, 0.168], 'metal', 5, 4),
    );
  }
  [0.06, 0.13].forEach((wrapY) => {
    const obiWrap = torus(0.165, 0.016, 'leatherDark', [0, wrapY, 0], 'cloth');
    obiWrap.rotation.x = Math.PI / 2;
    obiWrap.scale.set(1, 0.72, 1);
    torso.add(obiWrap);
  });
  [-0.06, 0.02].forEach((stripX, stripIndex) => {
    const sashStrip = box(0.045, 0.3, 0.012, 'clothFaded', [stripX, -0.08, 0.15], 'cloth');
    sashStrip.rotation.z = (stripIndex === 0 ? 0.1 : -0.06);
    torso.add(sashStrip);
    torso.add(cone(0.02, 0.07, 4, 'leatherDark', [stripX, -0.26, 0.15], 'cloth'));
  });
  // Scabbard (saya) angled at the left hip, cord wrap + metal tip.
  const scabbard = groupAt([-0.24, 0.02, 0.02]);
  const scabbardBody = cylinder(0.028, 0.022, 0.78, 7, 'leatherDark', [0, -0.3, 0], 'matte');
  scabbard.add(scabbardBody);
  scabbard.add(cylinder(0.036, 0.036, 0.05, 8, 'ironDark', [0, 0.1, 0], 'metal'));
  scabbard.add(cone(0.024, 0.09, 6, 'steelDark', [0, -0.72, 0], 'metal'));
  [0.02, -0.14, -0.3].forEach((wrapY) => {
    const cordWrap = torus(0.032, 0.008, 'leatherDark', [0, wrapY, 0], 'cloth');
    cordWrap.rotation.x = Math.PI / 2;
    scabbard.add(cordWrap);
  });
  scabbard.rotation.z = 0.5;
  scabbard.rotation.x = -0.18;
  torso.add(scabbard);

  const chestAttach = groupAt([0, 0.34, 0]);
  torso.add(chestAttach);
  const backAttach = groupAt([0, 0.54, -0.15]);
  torso.add(backAttach);

  // --- Head: scarred face, beard, topknot with emerald tie ---
  const headGroup = groupAt([0, 0.62, 0]);
  torso.add(headGroup);
  headGroup.add(limb(0.052, 0.068, 0.16, 'skinShadow', [0, 0.03, 0], 'matte', 0.05)); // neck
  const headCenterY = 0.18;
  const skull = sculptedHead();
  skull.position.set(0, headCenterY + 0.015, 0);
  headGroup.add(skull);
  headGroup.add(ball(0.072, 0.075, 0.08, 'skinPale', [0, headCenterY - 0.1, 0.018], 'matte', 8, 6)); // chin/jaw mass
  // Brow ridge + deep-set eyes (dark slits under the brow).
  [-1, 1].forEach((sideSign) => {
    const eye = box(0.02, 0.006, 0.006, 'hairBlack', [0.038 * sideSign, headCenterY + 0.026, 0.104]);
    headGroup.add(eye);
    headGroup.add(box(0.025, 0.055, 0.04, 'skinShadow', [0.104 * sideSign, headCenterY - 0.01, 0])); // ear
  });
  // Nose wedge.
  const nose = taperedBox(0.028, 0.04, 0.03, 0.045, 0.075, 'skinShadow', [0, headCenterY - 0.025, 0.112]);
  nose.rotation.x = 0.18;
  headGroup.add(nose);
  // Diagonal scar across the left cheek (pale raised line).
  const scar = box(0.007, 0.07, 0.006, 'skinShadow', [0.06, headCenterY - 0.04, 0.094]);
  scar.rotation.z = 0.55;
  scar.rotation.y = 0.35;
  headGroup.add(scar);
  // Beard: front plate following the jaw + sideburn panels + mustache.
  const beardFront = plate(
    [
      [-0.075, 0.05],
      [0.075, 0.05],
      [0.06, -0.06],
      [0.025, -0.115],
      [-0.025, -0.115],
      [-0.06, -0.06],
    ],
    0.03,
    'hairBlack',
    [0, headCenterY - 0.125, 0.088],
    'cloth',
  );
  beardFront.rotation.x = 0.12;
  headGroup.add(beardFront);
  [-1, 1].forEach((sideSign) => {
    const sideburn = box(0.03, 0.16, 0.1, 'hairBlack', [0.088 * sideSign, headCenterY - 0.06, 0.025], 'cloth');
    sideburn.rotation.z = 0.1 * sideSign;
    headGroup.add(sideburn);
  });
  headGroup.add(box(0.07, 0.02, 0.025, 'hairBlack', [0, headCenterY - 0.082, 0.098], 'cloth')); // mustache
  // Detail pass: angled brow bars, cheekbones, scar stitches, beard
  // strands, mustache wings, loose hair strands — geometry, no textures.
  [-1, 1].forEach((sideSign) => {
    const browBar = box(0.045, 0.011, 0.014, 'hairBlack', [0.04 * sideSign, headCenterY + 0.048, 0.106], 'cloth');
    browBar.rotation.z = -0.28 * sideSign; // stern V
    headGroup.add(browBar);
        const mustacheWing = box(0.035, 0.012, 0.018, 'hairBlack', [0.045 * sideSign, headCenterY - 0.088, 0.096], 'cloth');
    mustacheWing.rotation.z = 0.45 * sideSign;
    headGroup.add(mustacheWing);
    const hairStrand = box(0.012, 0.13, 0.01, 'hairBlack', [0.085 * sideSign, headCenterY + 0.01, 0.075], 'cloth');
    hairStrand.rotation.z = 0.12 * sideSign;
    headGroup.add(hairStrand);
  });
  // Scar stitch ticks across the cheek scar.
  for (let stitchIndex = 0; stitchIndex < 3; stitchIndex += 1) {
    const stitch = box(
      0.02, 0.005, 0.006, 'skinPale',
      [0.048 + stitchIndex * 0.013, headCenterY - 0.018 - stitchIndex * 0.022, 0.1],
      'matte',
    );
    stitch.rotation.z = -0.55;
    stitch.rotation.y = 0.35;
    headGroup.add(stitch);
  }
  // Gray streaks in the beard (mock: weathered, not jet black).
  [-0.03, 0.015, 0.045].forEach((streakX) => {
    const streak = box(0.012, 0.09, 0.008, 'steelLight', [streakX, headCenterY - 0.17, 0.098], 'cloth');
    streak.rotation.z = 0.08;
    headGroup.add(streak);
  });
  // Beard strands hanging from the jaw plate.
  for (let strandIndex = 0; strandIndex < 5; strandIndex += 1) {
    const strand = cone(
      0.014, 0.09 + (strandIndex % 2) * 0.03, 4, 'hairBlack',
      [-0.04 + strandIndex * 0.02, headCenterY - 0.245, 0.075],
      'cloth',
    );
    strand.rotation.x = Math.PI;
    headGroup.add(strand);
  }

  // Detail pass 2 — sculpted face: cheek planes, eye sockets with dark
  // eyes, nose bridge/tip, mouth line, full beard volume, ear detail.
  // The mock face is weathered and stern; flat pale was the known gap.
  [-1, 1].forEach((sideSign) => {
    // Cheekbone plane + hollow below it.
    headGroup.add(ball(0.03, 0.02, 0.012, 'skinShadow', [0.068 * sideSign, headCenterY - 0.03, 0.058], 'matte', 7, 5));
    // cheek hollow implied by sculpted skull taper
    // Eye socket (dark inset), eyeball, upper lid line, glint.
    headGroup.add(ball(0.024, 0.015, 0.01, 'skinDeep', [0.04 * sideSign, headCenterY + 0.024, 0.102], 'matte', 7, 5));
    headGroup.add(ball(0.016, 0.006, 0.005, 'hairBlack', [0.04 * sideSign, headCenterY + 0.02, 0.109], 'matte', 6, 5));
    headGroup.add(ball(0.003, 0.003, 0.002, 'silver', [0.046 * sideSign, headCenterY + 0.025, 0.115], 'polished', 4, 3));
    const lidLine = box(0.034, 0.006, 0.008, 'skinDeep', [0.04 * sideSign, headCenterY + 0.038, 0.108], 'matte');
    lidLine.rotation.z = -0.18 * sideSign;
    headGroup.add(lidLine);
    // Nasolabial fold from nose wing to mouth corner.
    const foldLine = box(0.007, 0.05, 0.007, 'skinDeep', [0.032 * sideSign, headCenterY - 0.062, 0.104], 'matte');
    foldLine.rotation.z = 0.35 * sideSign;
    headGroup.add(foldLine);
    // Ear: outer shell + dark inner hollow + lobe.
    headGroup.add(ball(0.016, 0.034, 0.026, 'skinShadow', [0.106 * sideSign, headCenterY - 0.005, 0.005], 'matte', 6, 5));
    headGroup.add(ball(0.008, 0.018, 0.014, 'skinDeep', [0.114 * sideSign, headCenterY - 0.002, 0.008], 'matte', 5, 4));
    // Temple hair sweeping back from the hairline.
    const templeHair = box(0.02, 0.1, 0.07, 'hairBlack', [0.092 * sideSign, headCenterY + 0.055, 0.045], 'cloth');
    templeHair.rotation.z = 0.22 * sideSign;
    templeHair.rotation.x = -0.25;
    headGroup.add(templeHair);
  });
  // Nose: bridge ridge, tip ball, nostril wings.
  const noseBridge = taperedBox(0.015, 0.022, 0.024, 0.034, 0.075, 'skinPale', [0, headCenterY - 0.008, 0.108], 'matte');
  noseBridge.rotation.x = 0.22;
  headGroup.add(noseBridge);
  headGroup.add(ball(0.016, 0.014, 0.016, 'skinShadow', [0, headCenterY - 0.048, 0.118], 'matte', 6, 5));
  [-1, 1].forEach((sideSign) => {
    headGroup.add(ball(0.012, 0.01, 0.012, 'skinDeep', [0.018 * sideSign, headCenterY - 0.06, 0.118], 'matte', 5, 4));
  });
  // Mouth line + lower lip, mostly framed by mustache/beard.
  headGroup.add(box(0.046, 0.007, 0.008, 'skinDeep', [0, headCenterY - 0.082, 0.11], 'matte'));
  headGroup.add(ball(0.02, 0.008, 0.01, 'skinShadow', [0, headCenterY - 0.092, 0.108], 'matte', 6, 4));
  // Full beard volume: layered front plates proud of the jaw, side jaw
  // panels, chin point, strand clumps with grey weathering.
  const beardVolume = plate(
    [[-0.082, 0.045], [0.082, 0.045], [0.072, -0.05], [0.038, -0.13], [0, -0.155], [-0.038, -0.13], [-0.072, -0.05]],
    0.04, 'hairBlack', [0, headCenterY - 0.135, 0.115], 'cloth',
  );
  beardVolume.rotation.x = 0.1;
  headGroup.add(beardVolume);
  [-1, 1].forEach((sideSign) => {
    const jawPanel = taperedBox(0.035, 0.05, 0.11, 0.09, 0.17, 'hairBlack', [0.082 * sideSign, headCenterY - 0.1, 0.045], 'cloth');
    jawPanel.rotation.z = 0.12 * sideSign;
    headGroup.add(jawPanel);
    const mustacheVolume = taperedBox(0.06, 0.04, 0.035, 0.03, 0.032, 'hairBlack', [0.04 * sideSign, headCenterY - 0.068, 0.122], 'cloth');
    mustacheVolume.rotation.z = 0.38 * sideSign;
    headGroup.add(mustacheVolume);
  });
  for (let clumpIndex = 0; clumpIndex < 9; clumpIndex += 1) {
    const clumpX = -0.056 + clumpIndex * 0.014;
    const clumpLength = 0.19 + (clumpIndex % 3) * 0.05 - Math.abs(clumpIndex - 4) * 0.01;
    const clump = cone(0.015, clumpLength, 4, clumpIndex % 2 === 1 ? 'hairGrey' : 'hairBlack',
      [clumpX, headCenterY - 0.27 - clumpLength * 0.2, 0.16 - Math.abs(clumpIndex - 4) * 0.006], 'cloth');
    clump.rotation.x = Math.PI - 0.12;
    clump.rotation.z = (clumpIndex - 4) * 0.06;
    headGroup.add(clump);
  }
  // Swept hair ridges over the cap + loose strands at the hairline.
  for (let ridgeIndex = 0; ridgeIndex < 5; ridgeIndex += 1) {
    const ridge = box(0.011, 0.007, 0.14, ridgeIndex % 2 ? 'hairBlack' : 'clothDark',
      [-0.06 + ridgeIndex * 0.03, headCenterY + 0.158 - Math.abs(ridgeIndex - 2) * 0.012, -0.05], 'cloth');
    ridge.rotation.x = -0.32;
    headGroup.add(ridge);
  }
  [-0.075, -0.062, 0.064, 0.078].forEach((strandX, strandIndex) => {
    const looseStrand = cone(0.006, 0.07 + (strandIndex % 2) * 0.03, 4, 'hairBlack',
      [strandX, headCenterY + 0.075, 0.098], 'cloth');
    looseStrand.rotation.x = Math.PI - 0.25;
    looseStrand.rotation.z = (strandIndex - 1.5) * 0.14;
    headGroup.add(looseStrand);
  });
  // Adam's apple + neck tendons.
  headGroup.add(ball(0.02, 0.024, 0.018, 'skinShadow', [0, headCenterY - 0.185, 0.055], 'matte', 6, 5));
  // Hair: swept-back cap, loose front strands, topknot.
  const hairCap = ball(0.108, 0.126, 0.116, 'hairBlack', [0, headCenterY + 0.045, -0.026], 'cloth', 9, 7);
  headGroup.add(hairCap);
  headGroup.add(taperedBox(0.19, 0.16, 0.1, 0.08, 0.22, 'hairBlack', [0, headCenterY - 0.02, -0.085], 'cloth')); // back hair
  const topknot = groupAt([0, headCenterY + 0.155, -0.045]);
  const knotStem = cylinder(0.032, 0.042, 0.1, 6, 'hairBlack', [0, 0.03, -0.01], 'cloth');
  knotStem.rotation.x = 0.5;
  topknot.add(knotStem);
  topknot.add(ball(0.055, 0.048, 0.065, 'hairBlack', [0, 0.09, -0.05], 'cloth'));
  // Hair spikes fanning from the knot, like the concept.
  [-0.7, -0.35, 0, 0.35, 0.7].forEach((spikeAngle) => {
    const hairSpike = cone(0.018, 0.13, 4, 'hairBlack', [Math.sin(spikeAngle) * 0.05, 0.13, -0.06], 'cloth');
    hairSpike.rotation.z = -spikeAngle;
    hairSpike.rotation.x = -0.45;
    topknot.add(hairSpike);
  });
  // Emerald tie + hanging ribbons.
  const tie = torus(0.042, 0.014, 'cordRed', [0, 0.045, -0.028], 'cloth');
  tie.rotation.x = Math.PI / 2 - 0.5;
  topknot.add(tie);
  [-1, 1].forEach((sideSign) => {
    const ribbon = box(0.028, 0.11, 0.008, 'clothFaded', [0.04 * sideSign, -0.01, -0.055], 'cloth');
    ribbon.rotation.z = 0.35 * sideSign;
    topknot.add(ribbon);
  });
  // Topknot strand clumps fanning back like the mock head detail.
  for (let knotIndex = 0; knotIndex < 6; knotIndex += 1) {
    const knotStrand = cone(0.011, 0.16, 4, knotIndex % 2 ? 'hairGrey' : 'hairBlack',
      [(knotIndex - 2.5) * 0.016, 0.15, -0.085], 'cloth');
    knotStrand.rotation.x = -1.05;
    knotStrand.rotation.z = (knotIndex - 2.5) * 0.16;
    topknot.add(knotStrand);
  }
  headGroup.add(topknot);

  const headAttach = groupAt([0, headCenterY, 0]);
  headGroup.add(headAttach);

  // --- Arms: cloth sleeves, steel bracers, wrapped hands ---
  function buildArm(sideSign: number): { shoulder: THREE.Group; elbow: THREE.Group; hand: THREE.Group } {
    const hand = groupAt([0, -0.36, 0]);
    const elbow = groupAt([0, -0.37, 0]);
    elbow.add(limb(0.056, 0.041, 0.38, 'clothDark', [0, -0.17, 0], 'cloth', 0.28)); // forearm
    // Bracer: steel shell on the outer forearm + leather straps.
    const bracer = plate(
      [
        [-0.055, 0.15],
        [0.055, 0.15],
        [0.045, -0.13],
        [0.02, -0.17],
        [-0.02, -0.17],
        [-0.045, -0.13],
      ],
      0.028,
      'steelDark',
      [0, -0.17, 0.062],
      'metal',
    );
    elbow.add(bracer);
    elbow.add(box(0.125, 0.035, 0.14, 'leatherDark', [0, -0.05, 0], 'cloth'));
    elbow.add(box(0.11, 0.035, 0.125, 'leatherDark', [0, -0.29, 0], 'cloth'));
    // Hand: palm + curled fingers around the grip.
    elbow.add(ball(0.038, 0.058, 0.044, 'skinPale', [0, -0.39, 0.005], 'matte', 7, 6)); // palm
    [-0.027, -0.009, 0.009, 0.027].forEach((fingerX) => {
      const finger = limb(0.0095, 0.0075, 0.085, 'skinShadow', [fingerX, -0.435, 0.038], 'matte', 0.05);
      finger.rotation.x = 1.15; // curled around the grip
      elbow.add(finger);
    });
    const thumb = limb(0.013, 0.01, 0.07, 'skinPale', [0.04 * sideSign, -0.41, 0.035], 'matte', 0.05);
    thumb.rotation.set(0.9, 0, -0.5 * sideSign);
    elbow.add(thumb);
    // Detail pass 2 gauntlet: knuckle plates, finger lames, wrist rows.
    [-0.027, -0.009, 0.009, 0.027].forEach((fingerX) => {
      elbow.add(box(0.016, 0.02, 0.014, 'steel', [fingerX, -0.425, 0.062], 'metal'));
      elbow.add(box(0.014, 0.016, 0.012, 'steelDark', [fingerX, -0.455, 0.055], 'metal'));
    });
    elbow.add(ball(0.045, 0.03, 0.05, 'steelDark', [0, -0.405, 0.028], 'metal', 7, 5));
    [-0.345, -0.37].forEach((wristY) => {
      elbow.add(box(0.1, 0.02, 0.115, 'steel', [0, wristY, 0.005], 'metal'));
    });
    elbow.add(hand);

    const shoulder = groupAt([0.27 * sideSign, 0.5, 0]);
    shoulder.add(limb(0.076, 0.055, 0.4, 'clothGreenDark', [0, -0.18, 0], 'cloth', 0.24)); // upper arm
    shoulder.add(ball(0.078, 0.076, 0.084, 'clothGreenDark', [0.01 * sideSign, -0.02, 0], 'cloth'));
    shoulder.add(cylinder(0.068, 0.064, 0.04, 9, 'leatherDark', [0, -0.3, 0], 'cloth')); // sleeve strap
    shoulder.add(elbow);
    torso.add(shoulder);
    return { shoulder, elbow, hand };
  }
  const armRight = buildArm(-1);
  const armLeft = buildArm(1);

  // Pre-rotate hand attach points per the conventions above.
  armRight.hand.rotation.x = Math.PI / 2;
  armLeft.hand.rotation.y = Math.PI / 2;

  const attachPoints: Record<EquipmentSlot, THREE.Group> = {
    rightHand: armRight.hand,
    leftHand: armLeft.hand,
    head: headAttach,
    chest: chestAttach,
    back: backAttach,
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

  // Skill effect rings (whirlwind arc / ember shockwave), hidden at rest.
  const whirlwindRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.018, 5, 28),
    emissiveMaterial('emerald', 0.9),
  );
  whirlwindRing.rotation.x = Math.PI / 2;
  whirlwindRing.position.y = 1.05;
  whirlwindRing.visible = false;
  group.add(whirlwindRing);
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
      attachPoint.remove(previous);
      delete equipped[slot];
    }
    if (model) {
      attachPoint.add(model);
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
      [0, -0.22],
      [0.38, -0.95],
      [0.58, -0.05],
      [0.74, -0.02],
      [1, -0.22],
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
      [1, -0.22],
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
      // Crouch windup, two full spins with blade extended, settle.
      const spin = track(progress, [
        [0, 0],
        [0.18, -0.5],
        [0.82, Math.PI * 4],
        [1, Math.PI * 4],
      ]);
      body.rotation.y = spin % (Math.PI * 2);
      const crouch = track(progress, [
        [0, 0],
        [0.18, 1],
        [0.45, 0.35],
        [0.82, 0.6],
        [1, 0],
      ]);
      body.position.y = -crouch * 0.16;
      body.position.z = 0;
      armRight.shoulder.rotation.z = track(progress, [
        [0, IDLE_RIGHT_SHOULDER.z],
        [0.18, 0.4],
        [0.3, 1.45],
        [0.82, 1.45],
        [1, IDLE_RIGHT_SHOULDER.z],
      ]);
      armRight.shoulder.rotation.x = track(progress, [
        [0, IDLE_RIGHT_SHOULDER.x],
        [0.3, -0.15],
        [0.82, -0.15],
        [1, IDLE_RIGHT_SHOULDER.x],
      ]);
      armRight.elbow.rotation.x = -0.08;
      armLeft.shoulder.rotation.z = -1.1;
      armLeft.elbow.rotation.x = -0.3;
      torso.rotation.x = 0.14 + crouch * 0.12;
      torso.rotation.y = 0;
      legLeft.hip.rotation.x = -0.4 - crouch * 0.3;
      legLeft.knee.rotation.x = 0.5 + crouch * 0.6;
      legRight.hip.rotation.x = 0.4 + crouch * 0.25;
      legRight.knee.rotation.x = 0.45 + crouch * 0.55;
      legLeft.ankle.rotation.x = -0.3;
      legRight.ankle.rotation.x = -0.35;
      headGroup.rotation.y = 0;
      whirlwindRing.visible = progress > 0.2 && progress < 0.85;
      const ringScale = 0.7 + Math.sin(Math.min((progress - 0.2) / 0.65, 1) * Math.PI) * 0.55;
      whirlwindRing.scale.set(ringScale, ringScale, 1);
      whirlwindRing.rotation.z = spin * 1.4;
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
        [0, -0.22],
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
      [0, -0.22],
      [0.42, -0.55],
      [0.66, -0.1],
      [1, -0.22],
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
    'diag-cut': { duration: 0.42, shoulderX: [-2.1, 0.75, 0.5], shoulderZ: [0.55, -0.45, 0.38], elbow: [-0.95, -0.05, -0.22], torsoY: [0.45, -0.42, 0.06], torsoX: [-0.06, 0.2, 0.02], bodyY: [0, -0.09, 0], bodyZ: [0, 0.14, 0], spinY: 0, trailRotationZ: -0.7, trailScale: 1, crouch: 0.4 },
    backhand: { duration: 0.42, shoulderX: [-1.7, 0.65, 0.5], shoulderZ: [-0.75, 0.65, 0.38], elbow: [-1.15, -0.1, -0.22], torsoY: [-0.52, 0.48, 0.06], torsoX: [-0.02, 0.16, 0.02], bodyY: [0.02, -0.06, 0], bodyZ: [0, 0.18, 0], spinY: 0, trailRotationZ: 0.9, trailScale: 1, crouch: 0.3 },
    'overhead-finisher': { duration: 0.55, shoulderX: [-2.85, 1.0, 0.5], shoulderZ: [0.25, -0.15, 0.38], elbow: [-0.8, -0.02, -0.22], torsoY: [0.3, -0.3, 0.06], torsoX: [-0.14, 0.38, 0.02], bodyY: [0.05, -0.16, 0], bodyZ: [-0.05, 0.42, 0.1], spinY: 0, trailRotationZ: 1.65, trailScale: 1.12, crouch: 0.7 },
    'rising-launcher': { duration: 0.58, shoulderX: [1.15, -2.6, 0.5], shoulderZ: [0.7, -0.3, 0.38], elbow: [-0.25, -0.35, -0.22], torsoY: [0.5, -0.25, 0.06], torsoX: [0.42, -0.28, 0.02], bodyY: [-0.24, 0.22, 0], bodyZ: [0, 0.3, 0.05], spinY: 0, trailRotationZ: -2.2, trailScale: 1.15, crouch: 1 },
    'cross-slash': { duration: 0.5, shoulderX: [-0.55, -0.35, 0.5], shoulderZ: [1.5, -1.35, 0.38], elbow: [-0.7, -0.08, -0.22], torsoY: [0.75, -0.8, 0.06], torsoX: [0.05, 0.12, 0.02], bodyY: [-0.05, -0.08, 0], bodyZ: [0, 0.34, 0.08], spinY: 0, trailRotationZ: 0.15, trailScale: 1.18, crouch: 0.45 },
    'spin-slash': { duration: 0.62, shoulderX: [-0.3, -0.2, 0.5], shoulderZ: [1.45, 1.45, 0.38], elbow: [-0.15, -0.08, -0.22], torsoY: [0, 0, 0.06], torsoX: [0.18, 0.22, 0.02], bodyY: [-0.14, -0.1, 0], bodyZ: [0, 0.12, 0], spinY: Math.PI * 2, trailRotationZ: 0, trailScale: 1.3, crouch: 0.65 },
    'overhead-crush': { duration: 0.72, shoulderX: [-3.05, 1.1, 0.5], shoulderZ: [0.1, -0.05, 0.38], elbow: [-0.65, -0.02, -0.22], torsoY: [0.18, -0.18, 0.06], torsoX: [-0.2, 0.48, 0.02], bodyY: [0.08, -0.24, 0], bodyZ: [-0.08, 0.4, 0.08], spinY: 0, trailRotationZ: 1.8, trailScale: 1.22, crouch: 0.9 },
    'heavy-cleave': { duration: 0.7, shoulderX: [-2.9, 1.0, 0.5], shoulderZ: [0.4, -0.25, 0.38], elbow: [-0.85, -0.02, -0.22], torsoY: [0.42, -0.38, 0.06], torsoX: [-0.12, 0.4, 0.02], bodyY: [0.04, -0.18, 0], bodyZ: [-0.05, 0.44, 0.08], spinY: 0, trailRotationZ: 1.45, trailScale: 1.15, crouch: 0.75 },
    'piercing-thrust': { duration: 0.48, shoulderX: [-0.9, -1.55, 0.5], shoulderZ: [0.55, 0.08, 0.38], elbow: [-1.5, -0.04, -0.22], torsoY: [0.55, -0.12, 0.06], torsoX: [-0.05, 0.3, 0.02], bodyY: [-0.06, -0.12, 0], bodyZ: [-0.14, 0.72, 0.15], spinY: 0, trailRotationZ: -0.25, trailScale: 0.72, crouch: 0.55 },
    'sweep-knockdown': { duration: 0.6, shoulderX: [0.85, 0.55, 0.5], shoulderZ: [1.25, -1.5, 0.38], elbow: [-0.5, -0.12, -0.22], torsoY: [0.7, -0.85, 0.06], torsoX: [0.38, 0.44, 0.02], bodyY: [-0.3, -0.34, 0], bodyZ: [0, 0.3, 0.05], spinY: 0, trailRotationZ: -1.15, trailScale: 1.25, crouch: 1.25 },
    'cyclone-slash': { duration: 0.7, shoulderX: [-1.4, -0.7, 0.5], shoulderZ: [1.3, 1.3, 0.38], elbow: [-0.4, -0.1, -0.22], torsoY: [0, 0, 0.06], torsoX: [-0.1, 0.05, 0.02], bodyY: [-0.12, 0.16, 0], bodyZ: [0, 0.18, 0], spinY: Math.PI * 3, trailRotationZ: 0.5, trailScale: 1.45, crouch: 0.5 },
    'twin-crush': { duration: 0.78, shoulderX: [-2.7, 1.05, 0.5], shoulderZ: [-0.45, 0.35, 0.38], elbow: [-0.7, -0.02, -0.22], torsoY: [-0.45, 0.4, 0.06], torsoX: [-0.16, 0.44, 0.02], bodyY: [0.06, -0.22, 0], bodyZ: [-0.06, 0.46, 0.08], spinY: 0, trailRotationZ: 2.05, trailScale: 1.2, crouch: 0.85 },
    'sky-launcher': { duration: 0.66, shoulderX: [1.3, -2.95, 0.5], shoulderZ: [0.85, -0.45, 0.38], elbow: [-0.2, -0.3, -0.22], torsoY: [0.62, -0.35, 0.06], torsoX: [0.5, -0.38, 0.02], bodyY: [-0.3, 0.34, 0], bodyZ: [0, 0.38, 0.05], spinY: 0, trailRotationZ: -2.5, trailScale: 1.28, crouch: 1.15 },
    'ember-executioner': { duration: 0.92, shoulderX: [-3.2, 1.2, 0.5], shoulderZ: [0.05, -0.02, 0.38], elbow: [-0.55, -0.02, -0.22], torsoY: [0.12, -0.12, 0.06], torsoX: [-0.28, 0.58, 0.02], bodyY: [0.16, -0.3, 0], bodyZ: [-0.1, 0.52, 0.1], spinY: 0, trailRotationZ: 1.9, trailScale: 1.4, crouch: 1.1 },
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

  // Idle hero pose from the concept: katana angled down across the body,
  // shield held out at the left side, weight planted.
  const IDLE_RIGHT_SHOULDER = { x: 0.5, z: 0.38 };
  const IDLE_LEFT_SHOULDER = { x: -0.28, z: -0.2 };

  const smoothJoints: THREE.Group[] = [];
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
    armLeft.elbow.rotation.x = -0.85;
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
      armRight.elbow.rotation.x = -0.22;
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
      armLeft.shoulder.rotation.z = blendPose(armLeft.shoulder.rotation.z, -0.16);
      armLeft.elbow.rotation.x = blendPose(
        armLeft.elbow.rotation.x,
        gait.elbowBase - Math.max(0, Math.sin(phase)) * 0.35,
      );
      if (!attacking) {
        armRight.shoulder.rotation.x = blendPose(
          armRight.shoulder.rotation.x,
          0.15 - Math.sin(phase) * gait.armSwing,
        );
        armRight.shoulder.rotation.z = blendPose(armRight.shoulder.rotation.z, 0.16);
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
    scabbard.rotation.x = -0.18 + Math.sin(elapsedSeconds * 2.1) * 0.03 -
      (locomoting ? Math.sin(walkPhase) * 0.07 : 0);
    topknot.rotation.x = Math.sin(elapsedSeconds * 1.9) * 0.025 -
      (locomoting ? Math.abs(Math.sin(walkPhase)) * 0.06 : 0);
    topknot.rotation.z = Math.sin(elapsedSeconds * 1.6) * 0.03;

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
