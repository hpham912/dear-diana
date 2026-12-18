import * as THREE from 'three';
import { ball, box, cone, contactShadow, cylinder, limb, spike, taperedBox, torus } from '../helpers';
import { emissiveMaterial, PALETTE } from '../materials';
import { createGlowSprite } from '../props/environment';
import {
  createBellWarden,
  createElderroot,
  createSpiderParts,
  createWhiteStag,
  createWidowOfTheCellar,
  type BossRigParts,
} from './bosses';

// Enemy + boss creature models, shared library style: low-poly,
// flat-shaded, dark palette, glowing eyes, readable silhouettes.
// Builders are parameterized (wolf -> Kiba, oni -> Goro/Gantetsu,
// bandit -> Daigo) so bosses reuse the common model, never duplicate.
//
// Every rig exposes the same joints so the combat system animates all
// creatures with one procedural animator: body bob/tilt, head, arms
// (shoulder pivots), legs (hip pivots; 4 for quadrupeds).

export interface FlashMaterial {
  material: THREE.MeshStandardMaterial;
  emissiveHex: number;
  emissiveIntensity: number;
}

export interface CreatureRig {
  group: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armLeft: THREE.Group;
  armRight: THREE.Group;
  legs: THREE.Group[];
  // Jointed limbs where the model has them (empty for Elderroot /
  // robe-hidden legs): animator bends knees in swing-through and
  // elbows on arm pump / attack anticipation.
  knees: THREE.Group[];
  elbows: THREE.Group[];
  flashMaterials: FlashMaterial[];
  heightMeters: number;
}

function finalizeRig(
  rig: Omit<CreatureRig, 'flashMaterials' | 'knees' | 'elbows'> &
    Partial<Pick<CreatureRig, 'knees' | 'elbows'>>,
): CreatureRig {
  // Clone materials per instance so hit-flash emissive doesn't leak
  // into every other creature sharing the palette cache.
  const flashMaterials: FlashMaterial[] = [];
  rig.group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const source = child.material as THREE.MeshStandardMaterial;
      if (!source || Array.isArray(source) || !source.emissive) return;
      const cloned = source.clone();
      child.material = cloned;
      flashMaterials.push({
        material: cloned,
        emissiveHex: cloned.emissive.getHex(),
        emissiveIntensity: cloned.emissiveIntensity,
      });
    }
  });
  // Contact blob added after material cloning so hit-flash never tints it.
  rig.group.add(contactShadow(Math.min(1.15, Math.max(0.38, rig.heightMeters * 0.34)), 0.42));
  return { knees: [], elbows: [], ...rig, flashMaterials };
}

function glowingEyes(
  parent: THREE.Group,
  spacing: number,
  heightY: number,
  forwardZ: number,
  paletteKey: 'emberOrange' | 'emeraldBright' = 'emberOrange',
  size = 0.035,
): void {
  [-1, 1].forEach((sideSign) => {
    const eye = new THREE.Mesh(
      new THREE.OctahedronGeometry(size * 0.72),
      emissiveMaterial(paletteKey, 2.2),
    );
    eye.position.set(spacing * sideSign, heightY, forwardZ);
    parent.add(eye);
  });
}

// --- Wolf (gaunt wolf / Kiba) ---------------------------------------

export function createWolf(
  options: { alpha?: boolean; mother?: boolean; thorn?: boolean } = {},
): CreatureRig {
  const alpha = options.alpha ?? false;
  const mother = options.mother ?? false;
  const thorn = options.thorn ?? false;
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.72;
  group.add(body);

  const fur = mother ? 'furDark' : thorn ? 'barkDark' : alpha ? 'clothDark' : 'clothGrey';
  // Tapered torso, chest deep, hips narrow — gaunt, not cartoon dog.
  const torso = taperedBox(0.52, 0.34, 1.15, 0.8, 0.55, fur, [0, 0, -0.05], 'cloth');
  torso.rotation.x = Math.PI / 2;
  body.add(torso);
  body.add(ball(0.3, 0.34, 0.42, fur, [0, 0.02, 0.38], 'cloth', 7, 5));
  // Rib ridges + spine spikes (corruption).
  for (let ribIndex = 0; ribIndex < 3; ribIndex += 1) {
    body.add(torus(0.27 - ribIndex * 0.02, 0.013, 'bone', [0, 0, 0.18 - ribIndex * 0.24], 'matte'));
  }
  const spikeCount = thorn ? 9 : alpha ? 7 : mother ? 6 : 4;
  for (let spikeIndex = 0; spikeIndex < spikeCount; spikeIndex += 1) {
    const spineSpike = spike(
      alpha ? 0.09 : 0.06,
      alpha ? 0.42 : 0.26,
      alpha || thorn ? 'bone' : 'forestGreenSickly',
      [0, 0.34, 0.42 - spikeIndex * 0.17],
      'matte',
    );
    spineSpike.rotation.x = -0.35;
    body.add(spineSpike);
  }
  // Glowing green corruption cracks across the flanks (concept
  // signature: black wolves veined with emerald light).
  [-1, 1].forEach((sideSign) => {
    for (let crackIndex = 0; crackIndex < (alpha || mother ? 5 : 3); crackIndex += 1) {
      const crack = box(
        0.02,
        0.035,
        0.3 - crackIndex * 0.03,
        'corruptionGreen',
        [sideSign * 0.27, 0.12 - crackIndex * 0.11, 0.34 - crackIndex * 0.21],
      );
      crack.material = emissiveMaterial('corruptionGreen', alpha ? 1.9 : 1.45);
      crack.rotation.x = 0.5 - crackIndex * 0.28;
      crack.rotation.y = sideSign * 0.15;
      body.add(crack);
    }
    const shoulderGlow = createGlowSprite(PALETTE.corruptionGreen, alpha ? 0.85 : 0.55, 0.32);
    shoulderGlow.position.set(sideSign * 0.3, 0.05, 0.3);
    body.add(shoulderGlow);
  });
  if (alpha) {
    // Bone collar + mane plates: the alpha reads bigger from any angle.
    body.add(torus(0.34, 0.07, 'bone', [0, 0.08, 0.55], 'matte'));
    [-1, 1].forEach((sideSign) => {
      body.add(ball(0.13, 0.24, 0.34, 'clothDark', [0.28 * sideSign, 0.1, 0.38], 'cloth', 6, 5));
    });
    // Thorn vines woven through the fur — the grove owns him.
    for (let vineIndex = 0; vineIndex < 5; vineIndex += 1) {
      const vineAngle = vineIndex * 1.25;
      const vine = torus(
        0.3 - vineIndex * 0.015, 0.018,
        vineIndex % 2 === 0 ? 'forestGreenSickly' : 'leatherDark',
        [0, 0.02, 0.3 - vineIndex * 0.2], 'cloth',
      );
      vine.rotation.z = vineAngle * 0.14;
      body.add(vine);
      const thorn = spike(
        0.035, 0.18, 'bone',
        [Math.sin(vineAngle) * 0.3, 0.3, 0.3 - vineIndex * 0.2], 'matte',
      );
      thorn.rotation.z = -Math.sin(vineAngle) * 0.8;
      body.add(thorn);
    }
  }

  const head = new THREE.Group();
  head.position.set(0, 0.16, 0.78);
  body.add(head);
  head.add(taperedBox(0.3, 0.42, 0.42, 0.5, 0.4, fur, [0, 0, 0], 'cloth'));
  const snout = taperedBox(0.16, 0.26, 0.42, 0.3, 0.24, fur, [0, -0.06, 0.36], 'cloth');
  snout.rotation.x = Math.PI / 2;
  head.add(snout);
  head.add(box(0.14, 0.08, 0.1, 'hairBlack', [0, -0.02, 0.58], 'matte'));
  // Fangs.
  [-1, 1].forEach((sideSign) => {
    const fang = cone(0.025, 0.14, 4, 'bone', [0.07 * sideSign, -0.18, 0.48], 'matte');
    fang.rotation.x = Math.PI;
    head.add(fang);
    const ear = cone(0.09, 0.26, 4, fur, [0.14 * sideSign, 0.3, -0.05], 'cloth');
    ear.rotation.z = -0.25 * sideSign;
    head.add(ear);
  });
  glowingEyes(head, 0.11, 0.08, 0.24, 'emberOrange', alpha ? 0.045 : 0.035);
  if (alpha) {
    // Scarred muzzle: pale slash lines across the snout.
    for (let scarIndex = 0; scarIndex < 3; scarIndex += 1) {
      const muzzleScar = box(
        0.012, 0.09, 0.01, 'bone',
        [-0.05 + scarIndex * 0.05, -0.02, 0.52], 'matte',
      );
      muzzleScar.rotation.z = 0.5;
      head.add(muzzleScar);
    }
  }

  if (mother) {
    // Den mother: heavy sagging belly, longer fangs, one milky eye,
    // torn ear, pup-skull trophies braided into the mane.
    body.add(ball(0.3, 0.3, 0.52, 'furDark', [0, -0.2, -0.12], 'cloth', 7, 5));
    body.add(ball(0.34, 0.36, 0.4, 'furDark', [0, 0.04, 0.4], 'cloth', 7, 5));
    [-1, 1].forEach((sideSign) => {
      const longFang = cone(0.03, 0.24, 4, 'bone', [0.09 * sideSign, -0.26, 0.5], 'matte');
      longFang.rotation.x = Math.PI;
      head.add(longFang);
      body.add(ball(0.07, 0.08, 0.07, 'bonePale', [0.3 * sideSign, 0.22, 0.5], 'matte', 6, 5));
      body.add(box(0.02, 0.16, 0.02, 'cordRed', [0.3 * sideSign, 0.08, 0.5], 'cloth'));
    });
    const milkyEye = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), emissiveMaterial('bonePale', 0.7));
    milkyEye.position.set(-0.11, 0.08, 0.26);
    head.add(milkyEye);
    const tornEar = cone(0.07, 0.13, 4, 'furDark', [0.16, 0.26, -0.05], 'cloth');
    tornEar.rotation.z = -0.7;
    head.add(tornEar);
  }
  if (thorn) {
    // Thorn hound: bark plates grown through the hide, briar vines
    // wound round the torso, bone thorns at the shoulders.
    for (let plateIndex = 0; plateIndex < 5; plateIndex += 1) {
      const plateMesh = taperedBox(0.34 - plateIndex * 0.02, 0.42 - plateIndex * 0.02, 0.3, 0.36, 0.16,
        plateIndex % 2 ? 'barkMid' : 'barkDark', [0, 0.3, 0.42 - plateIndex * 0.24], 'cloth');
      plateMesh.rotation.x = 0.35;
      body.add(plateMesh);
    }
    for (let vineIndex = 0; vineIndex < 5; vineIndex += 1) {
      const vine = torus(0.31 - vineIndex * 0.012, 0.02, vineIndex % 2 ? 'mossDark' : 'forestGreenSickly',
        [0, 0.02, 0.36 - vineIndex * 0.2], 'cloth');
      vine.rotation.set(0.3, 0.4 * (vineIndex % 2 ? 1 : -1), vineIndex * 0.25);
      body.add(vine);
    }
    [-1, 1].forEach((sideSign) => {
      for (let thornIndex = 0; thornIndex < 4; thornIndex += 1) {
        const shoulderThorn = spike(0.04, 0.3, 'bone',
          [0.3 * sideSign, 0.26 - thornIndex * 0.11, 0.5 - thornIndex * 0.08], 'matte');
        shoulderThorn.rotation.z = -0.95 * sideSign;
        body.add(shoulderThorn);
      }
    });
  }

  // Tail.
  const tail = limb(0.09, 0.03, 0.7, fur, [0, 0.12, -0.78], 'cloth');
  tail.rotation.x = 1.15;
  body.add(tail);

  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  const legPositions: Array<[number, number]> = [
    [-0.2, 0.42],
    [0.2, 0.42],
    [-0.18, -0.45],
    [0.18, -0.45],
  ];
  legPositions.forEach(([legX, legZ]) => {
    const hip = new THREE.Group();
    hip.position.set(legX, -0.18, legZ);
    hip.add(limb(0.11, 0.06, 0.42, fur, [0, -0.2, 0], 'cloth'));
    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    knee.add(limb(0.055, 0.04, 0.34, fur, [0, -0.12, 0.02], 'cloth'));
    knee.add(box(0.11, 0.07, 0.2, 'hairBlack', [0, -0.3, 0.05], 'matte'));
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
    knees.push(knee);
  });


  // Detail pass 2: fur clumps, jaw + teeth rows, brow ridges, ear
  // inners, paw claws, segmented tail, pale chest ruff. Kiba gets
  // denser thorns + bigger clumps (concept: grove-owned alpha).
  const clumpRows = alpha ? 16 : 9;
  for (let clumpIndex = 0; clumpIndex < clumpRows; clumpIndex += 1) {
    const clumpZ = 0.55 - clumpIndex * (1.25 / clumpRows);
    const sideOffset = (clumpIndex % 3 - 1) * 0.17;
    const clump = cone(alpha ? 0.085 : 0.06, alpha ? 0.34 : 0.24, 4,
      clumpIndex % 4 === 3 ? 'furMid' : (alpha ? 'furDark' : 'furMid'),
      [sideOffset, 0.3 - Math.abs(sideOffset) * 0.55, clumpZ], 'cloth');
    clump.rotation.x = -0.85;
    clump.rotation.z = -sideOffset * 1.6;
    body.add(clump);
  }
  [-1, 1].forEach((sideSign) => {
    // Cheek ruff clumps + brow ridge over the glowing eye.
    for (let ruffIndex = 0; ruffIndex < 3; ruffIndex += 1) {
      const ruff = cone(0.07, 0.3, 4, alpha ? 'furDark' : 'furMid',
        [0.24 * sideSign, -0.02 - ruffIndex * 0.09, 0.62 - ruffIndex * 0.05], 'cloth');
      ruff.rotation.z = 1.9 * sideSign;
      ruff.rotation.x = -0.4;
      body.add(ruff);
    }
    const brow = box(0.13, 0.045, 0.09, alpha ? 'furDark' : 'furMid', [0.11 * sideSign, 0.17, 0.24], 'cloth');
    brow.rotation.z = -0.3 * sideSign;
    head.add(brow);
    head.add(cone(0.045, 0.16, 4, 'capeRedDark', [0.14 * sideSign, 0.28, 0.0], 'cloth')); // ear inner
    // Upper tooth row beside the main fang.
    [0.3, 0.4].forEach((toothZ) => {
      const tooth = cone(0.016, 0.09, 4, 'bone', [0.085 * sideSign, -0.17, toothZ], 'matte');
      tooth.rotation.x = Math.PI;
      head.add(tooth);
    });
  });
  // Lower jaw + lower fangs + dark mouth interior.
  const jaw = taperedBox(0.17, 0.22, 0.34, 0.24, 0.11, alpha ? 'furDark' : 'furMid', [0, -0.24, 0.34], 'cloth');
  jaw.rotation.x = 0.16;
  head.add(jaw);
  head.add(box(0.1, 0.035, 0.26, 'capeRedDark', [0, -0.19, 0.34], 'matte'));
  [-1, 1].forEach((sideSign) => {
    const lowerFang = cone(0.02, 0.11, 4, 'bone', [0.06 * sideSign, -0.16, 0.46], 'matte');
    head.add(lowerFang);
  });
  head.add(ball(0.055, 0.04, 0.05, 'hairBlack', [0, 0.0, 0.62], 'matte', 6, 5)); // wet nose
  // Pale chest ruff + belly fur fringe.
  body.add(ball(0.19, 0.22, 0.22, 'furMid', [0, -0.16, 0.38], 'cloth', 7, 5));
  for (let fringeIndex = 0; fringeIndex < 5; fringeIndex += 1) {
    const fringe = cone(0.05, 0.22, 4, alpha ? 'furDark' : 'furMid', [0, -0.38, 0.3 - fringeIndex * 0.2], 'cloth');
    fringe.rotation.x = Math.PI - 0.3;
    body.add(fringe);
  }
  if (alpha) {
    // Denser thorn weave: crossing vines + thorn clusters on shoulders.
    for (let vineIndex = 0; vineIndex < 6; vineIndex += 1) {
      const vine = torus(0.32 - vineIndex * 0.012, 0.016, 'mossDark', [0, 0.03, 0.42 - vineIndex * 0.19], 'cloth');
      vine.rotation.set(0.25, 0.35 * (vineIndex % 2 ? 1 : -1), vineIndex * 0.22);
      body.add(vine);
    }
    [-1, 1].forEach((sideSign) => {
      for (let thornIndex = 0; thornIndex < 4; thornIndex += 1) {
        const thorn = spike(0.04, 0.26, 'bone',
          [0.3 * sideSign, 0.28 - thornIndex * 0.1, 0.48 - thornIndex * 0.07], 'matte');
        thorn.rotation.z = -0.9 * sideSign;
        body.add(thorn);
      }
    });
  }
  // Paw claws on all four feet + tail segment clumps.
  knees.forEach((knee) => {
    [-0.035, 0, 0.035].forEach((clawX) => {
      const claw = cone(0.014, 0.09, 4, 'bone', [clawX, -0.32, 0.17], 'matte');
      claw.rotation.x = 1.35;
      knee.add(claw);
    });
  });
  for (let tailIndex = 0; tailIndex < 4; tailIndex += 1) {
    const tailClump = cone(0.075 - tailIndex * 0.012, 0.3, 4, alpha ? 'furDark' : 'furMid',
      [0, 0.2 - tailIndex * 0.13, -0.82 - tailIndex * 0.13], 'cloth');
    tailClump.rotation.x = -2.2;
    body.add(tailClump);
  }
  // Wolves have no arms; arm pivots alias the front legs' shoulders so
  // the shared animator's windup pose (crouch) still works via body.
  return finalizeRig({
    group,
    body,
    head,
    armLeft: legs[0],
    armRight: legs[1],
    legs,
    knees,
    heightMeters: mother ? 1.32 : thorn ? 1.22 : 1.15,
  });
}

// --- Oni (imp / Goro / Gantetsu) ------------------------------------

export function createOni(
  options: { bell?: boolean; bramble?: boolean; chief?: boolean; brute?: boolean } = {},
): CreatureRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.95;
  group.add(body);
  const skin = options.chief ? 'forestGreen' : options.brute ? 'forestGreenDark' : 'clothGreenDark';

  // Hunched barrel torso with a belly.
  body.add(taperedBox(0.78, 0.55, 0.6, 0.45, 0.95, skin, [0, 0.1, 0], 'cloth'));
  body.add(ball(0.42, 0.44, 0.4, skin, [0, -0.12, 0.16], 'cloth', 8, 6));
  // Rope belt + loincloth.
  const oniBelt = torus(0.46, 0.06, 'cordRed', [0, -0.38, 0.05], 'cloth');
  oniBelt.rotation.x = Math.PI / 2;
  oniBelt.scale.set(1, 0.85, 1);
  body.add(oniBelt);
  body.add(taperedBox(0.34, 0.44, 0.08, 0.08, 0.5, 'leatherBrown', [0, -0.68, 0.34], 'cloth'));

  if (options.bell) {
    // Goro's drowned bell, strapped to his back.
    const bell = cylinder(0.3, 0.44, 0.62, 9, 'goldDull', [0, 0.42, -0.52], 'metal');
    body.add(bell);
    body.add(torus(0.44, 0.05, 'goldBright', [0, 0.12, -0.52], 'metal'));
    body.add(ball(0.09, 0.09, 0.09, 'ironDark', [0, 0.02, -0.52], 'metal', 6, 5));
    // Bell ropes + drowned moss + rivet ring.
    [-1, 1].forEach((sideSign) => {
      const rope = cylinder(0.025, 0.025, 0.7, 5, 'cordRed', [0.3 * sideSign, 0.35, -0.3], 'cloth');
      rope.rotation.z = 0.5 * sideSign;
      body.add(rope);
      body.add(ball(0.14, 0.08, 0.1, 'forestGreenSickly', [0.34 * sideSign, -0.05, 0.3], 'cloth', 6, 5));
    });
    for (let rivetIndex = 0; rivetIndex < 8; rivetIndex += 1) {
      const angle = (rivetIndex / 8) * Math.PI * 2;
      body.add(ball(0.03, 0.03, 0.03, 'goldBright',
        [Math.sin(angle) * 0.42, 0.14, -0.52 + Math.cos(angle) * 0.42], 'metal', 5, 4));
    }
  }
  if (options.bramble) {
    // Gantetsu's thorn plates.
    for (let plateIndex = 0; plateIndex < 5; plateIndex += 1) {
      const angle = (plateIndex / 5) * Math.PI * 2;
      const thorn = spike(
        0.11,
        0.55,
        'forestGreenSickly',
        [Math.sin(angle) * 0.48, 0.45, Math.cos(angle) * 0.42 - 0.1],
        'matte',
      );
      thorn.rotation.z = -Math.sin(angle) * 0.7;
      thorn.rotation.x = Math.cos(angle) * 0.7;
      body.add(thorn);
    }
    body.add(taperedBox(0.9, 0.7, 0.7, 0.55, 0.5, 'leatherDark', [0, 0.42, -0.05], 'cloth'));
    // Ember cracks glowing through the bramble armor.
    for (let crackIndex = 0; crackIndex < 4; crackIndex += 1) {
      const crack = new THREE.Mesh(
        new THREE.BoxGeometry(0.014, 0.2, 0.016),
        emissiveMaterial('emberOrange', 0.9),
      );
      crack.position.set(-0.27 + crackIndex * 0.18, 0.3, 0.34);
      crack.rotation.z = (crackIndex - 1.5) * 0.3;
      body.add(crack);
    }
  }

  if (options.brute) {
    // Bramble-gate brute: iron shoulder plate, chain belt, scarred
    // belly, heavier brow shelf than the imps he bullies.
    body.add(ball(0.34, 0.2, 0.36, 'ironDark', [-0.48, 0.52, 0], 'metal', 7, 5));
    body.add(ball(0.3, 0.16, 0.32, 'rustBrown', [0.5, 0.5, 0], 'metal', 7, 5));
    const chainBelt = torus(0.48, 0.035, 'iron', [0, -0.36, 0.05], 'metal');
    chainBelt.rotation.x = Math.PI / 2;
    chainBelt.scale.set(1, 0.85, 1);
    body.add(chainBelt);
    for (let scarIndex = 0; scarIndex < 3; scarIndex += 1) {
      const bellyScar = box(0.015, 0.22, 0.015, 'bonePale', [-0.14 + scarIndex * 0.14, -0.1, 0.55], 'matte');
      bellyScar.rotation.z = 0.4 - scarIndex * 0.35;
      body.add(bellyScar);
    }
  }

  const head = new THREE.Group();
  head.position.set(0, 0.78, 0.08);
  body.add(head);
  head.add(ball(0.34, 0.36, 0.34, skin, [0, 0, 0], 'cloth', 8, 6));
  head.add(taperedBox(0.4, 0.3, 0.3, 0.22, 0.26, skin, [0, -0.24, 0.14], 'cloth'));
  // Horns + fangs + brow.
  [-1, 1].forEach((sideSign) => {
    const horn = cone(0.07, options.chief ? 0.5 : 0.34, 5, 'bone', [0.2 * sideSign, 0.38, 0], 'matte');
    horn.rotation.z = -0.35 * sideSign;
    head.add(horn);
    const fang = cone(0.035, 0.2, 4, 'bone', [0.14 * sideSign, -0.3, 0.3], 'matte');
    head.add(fang);
  });
  head.add(box(0.5, 0.09, 0.12, 'hairBlack', [0, 0.14, 0.3], 'matte'));
  glowingEyes(head, 0.13, 0.02, 0.32, 'emberOrange', 0.045);

  // Huge arms, club in the right hand.
  const makeArm = (sideSign: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.52 * sideSign, 0.42, 0);
    shoulder.add(limb(0.2, 0.14, 0.62, skin, [0.1 * sideSign, -0.3, 0], 'cloth'));
    const forearm = new THREE.Group();
    forearm.position.set(0.16 * sideSign, -0.6, 0);
    forearm.add(limb(0.15, 0.11, 0.55, skin, [0, -0.26, 0], 'cloth'));
    forearm.add(ball(0.15, 0.15, 0.15, skin, [0, -0.56, 0], 'cloth', 6, 5));
    shoulder.add(forearm);
    shoulder.rotation.z = 0.35 * sideSign;
    body.add(shoulder);
    return shoulder;
  };
  const armLeft = makeArm(-1);
  const armRight = makeArm(1);
  const elbows = [armLeft.children[1] as THREE.Group, armRight.children[1] as THREE.Group];
  const club = new THREE.Group();
  club.position.set(0.16, -0.62, 0.05);
  club.add(cylinder(0.05, 0.07, 0.7, 6, 'woodDark', [0, 0.2, 0], 'matte'));
  club.add(cylinder(0.13, 0.2, 0.55, 7, 'wood', [0, 0.72, 0], 'matte'));
  for (let studIndex = 0; studIndex < 4; studIndex += 1) {
    const angle = (studIndex / 4) * Math.PI * 2;
    club.add(
      spike(0.045, 0.16, 'iron', [Math.sin(angle) * 0.18, 0.78, Math.cos(angle) * 0.18], 'metal'),
    );
  }
  club.rotation.x = 0.5;
  if (options.brute) club.scale.setScalar(1.22);
  armRight.children[1].add(club);

  // Detail pass 2: belly/skin folds, warts, nose, teeth row, ears,
  // finger + toe claws, club bands/spikes. Goro: bell engraving +
  // rope tassels. Gantetsu: bramble weave + branching ember cracks.
  [0.02, -0.16, -0.32].forEach((foldY, foldIndex) => {
    const fold = torus(0.4 - foldIndex * 0.03, 0.035, skin, [0, foldY, 0.14], 'cloth');
    fold.rotation.x = Math.PI / 2 - 0.18;
    fold.scale.set(1, 0.82, 1);
    body.add(fold);
  });
  body.add(ball(0.05, 0.04, 0.03, 'skinDeep', [0, -0.2, 0.54], 'matte', 6, 5)); // navel shadow
  [[-0.3, 0.34, 0.3], [0.34, 0.1, 0.32], [-0.42, -0.05, 0.18], [0.28, 0.48, 0.22]].forEach(([wartX, wartY, wartZ]) => {
    body.add(ball(0.045, 0.04, 0.04, 'forestGreenSickly', [wartX, wartY, wartZ], 'cloth', 6, 5));
  });
  // Pectoral masses + shoulder muscle caps.
  [-1, 1].forEach((sideSign) => {
    body.add(ball(0.26, 0.16, 0.12, skin, [0.26 * sideSign, 0.4, 0.22], 'cloth', 7, 5));
    body.add(ball(0.2, 0.22, 0.2, skin, [0.52 * sideSign, 0.46, 0], 'cloth', 7, 5));
    // Ear + horn base ring.
    const ear = cone(0.07, 0.24, 4, skin, [0.36 * sideSign, 0.05, 0], 'cloth');
    ear.rotation.z = -1.35 * sideSign;
    head.add(ear);
    const hornRing = torus(0.075, 0.02, 'leatherDark', [0.2 * sideSign, 0.3, 0], 'cloth');
    hornRing.rotation.z = -0.35 * sideSign;
    head.add(hornRing);
    // Lower tooth row + upper teeth between fangs.
    [0.05, 0.1].forEach((toothX) => {
      const tooth = cone(0.022, 0.1, 4, 'bone', [toothX * sideSign, -0.36, 0.32], 'matte');
      head.add(tooth);
    });
  });
  head.add(ball(0.07, 0.06, 0.07, skin, [0, -0.06, 0.32], 'cloth', 7, 5)); // broad nose
  [-1, 1].forEach((sideSign) => {
    head.add(ball(0.028, 0.024, 0.028, 'skinDeep', [0.04 * sideSign, -0.13, 0.4], 'matte', 5, 4));
  });
  head.add(box(0.26, 0.04, 0.05, 'capeRedDark', [0, -0.3, 0.32], 'matte')); // mouth interior
  // Club: iron bands, denser spikes, grip wrap.
  [0.45, 0.72, 0.95].forEach((bandY) => {
    const band = torus(0.13 + bandY * 0.045, 0.016, 'ironDark', [0, bandY, 0], 'metal');
    band.rotation.x = Math.PI / 2;
    club.add(band);
  });
  for (let spikeIndex = 0; spikeIndex < 8; spikeIndex += 1) {
    const angle = (spikeIndex / 8) * Math.PI * 2 + 0.4;
    const clubSpike = spike(0.04, 0.18, 'iron',
      [Math.sin(angle) * 0.19, 0.58 + (spikeIndex % 2) * 0.34, Math.cos(angle) * 0.19], 'metal');
    clubSpike.rotation.z = -Math.sin(angle) * 1.2;
    clubSpike.rotation.x = Math.cos(angle) * 1.2;
    club.add(clubSpike);
  }
  [0.02, 0.14].forEach((wrapY) => {
    const wrap = torus(0.062, 0.014, 'cordRed', [0, wrapY, 0], 'cloth');
    wrap.rotation.x = Math.PI / 2;
    club.add(wrap);
  });
  if (options.bell) {
    // Bell engraving rings + hanging rope tassels + moss skirt.
    [0.55, 0.38, 0.2].forEach((ringY, ringIndex) => {
      const ring = torus(0.34 + ringIndex * 0.045, 0.016, 'goldBright', [0, ringY, -0.52], 'metal');
      ring.rotation.x = Math.PI / 2;
      body.add(ring);
    });
    [-0.3, 0, 0.3].forEach((tasselX) => {
      body.add(cylinder(0.016, 0.016, 0.34, 4, 'cordRed', [tasselX, -0.12, -0.52], 'cloth'));
      body.add(cone(0.045, 0.14, 5, 'cordRed', [tasselX, -0.34, -0.52], 'cloth'));
    });
    for (let mossIndex = 0; mossIndex < 6; mossIndex += 1) {
      const angle = (mossIndex / 6) * Math.PI * 2;
      body.add(ball(0.09, 0.06, 0.08, 'mossDark',
        [Math.sin(angle) * 0.4, 0.06, -0.52 + Math.cos(angle) * 0.4], 'cloth', 6, 4));
    }
  }
  if (options.bramble) {
    // Bramble weave: crossing vine arcs over torso + thorn clusters.
    for (let weaveIndex = 0; weaveIndex < 5; weaveIndex += 1) {
      const weave = torus(0.52 - weaveIndex * 0.02, 0.035, weaveIndex % 2 ? 'barkMid' : 'mossDark',
        [0, 0.42 - weaveIndex * 0.17, 0.02], 'cloth');
      weave.rotation.set(Math.PI / 2 - 0.35 + weaveIndex * 0.16, weaveIndex * 0.5, weaveIndex * 0.3);
      weave.scale.set(1, 0.8, 1);
      body.add(weave);
    }
    for (let thornIndex = 0; thornIndex < 14; thornIndex += 1) {
      const angle = (thornIndex / 14) * Math.PI * 2;
      const thorn = spike(0.045, 0.3, 'bone',
        [Math.sin(angle) * 0.55, 0.35 - (thornIndex % 3) * 0.22, Math.cos(angle) * 0.45], 'matte');
      thorn.rotation.z = -Math.sin(angle) * 1.15;
      thorn.rotation.x = Math.cos(angle) * 1.15;
      body.add(thorn);
    }
    // Branching ember cracks (main fissure + side branches).
    for (let crackIndex = 0; crackIndex < 5; crackIndex += 1) {
      const crack = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.22, 0.014), emissiveMaterial('emberOrange', 0.95));
      crack.position.set(-0.3 + crackIndex * 0.15, -0.02, 0.52);
      crack.rotation.z = (crackIndex - 2) * 0.28;
      body.add(crack);
      const branchCrack = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.14, 0.018), emissiveMaterial('emberGlow', 1.2));
      branchCrack.position.set(-0.25 + crackIndex * 0.15, 0.06, 0.53);
      branchCrack.rotation.z = 0.9;
      body.add(branchCrack);
    }
  }


  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  [-1, 1].forEach((sideSign) => {
    const hip = new THREE.Group();
    hip.position.set(0.28 * sideSign, -0.48, 0);
    hip.add(limb(0.19, 0.13, 0.34, skin, [0, -0.16, 0], 'cloth'));
    const knee = new THREE.Group();
    knee.position.set(0, -0.32, 0);
    knee.add(limb(0.13, 0.1, 0.26, skin, [0, -0.1, 0], 'cloth'));
    knee.add(box(0.2, 0.1, 0.34, skin, [0, -0.2, 0.07], 'cloth'));
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
    knees.push(knee);
  });

  // Finger claws on both fists + toe claws.
  [armLeft, armRight].forEach((arm) => {
    [-0.08, 0, 0.08].forEach((clawX) => {
      const claw = cone(0.028, 0.16, 4, 'bone', [clawX, -0.72, 0.1], 'matte');
      claw.rotation.x = 2.4;
      (arm.children[1] as THREE.Group).add(claw);
    });
  });
  knees.forEach((knee) => {
    [-0.06, 0, 0.06].forEach((clawX) => {
      const toeClaw = cone(0.026, 0.14, 4, 'bone', [clawX, -0.22, 0.28], 'matte');
      toeClaw.rotation.x = 1.4;
      knee.add(toeClaw);
    });
  });
  return finalizeRig({ group, body, head, armLeft, armRight, legs, knees, elbows, heightMeters: 2.1 });
}

// --- Bandit (hooded bandit / Captain Daigo) --------------------------

export function createBandit(options: { lord?: boolean } = {}): CreatureRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.92;
  group.add(body);
  const cloth = options.lord ? 'capeRedDark' : 'clothDark';

  body.add(taperedBox(0.52, 0.36, 0.36, 0.28, 0.72, cloth, [0, 0.12, 0], 'cloth'));
  body.add(taperedBox(0.58, 0.72, 0.42, 0.5, 0.42, cloth, [0, -0.42, 0], 'cloth'));
  const banditBelt = torus(0.3, 0.045, 'leatherBrown', [0, -0.22, 0], 'cloth');
  banditBelt.rotation.x = Math.PI / 2;
  banditBelt.scale.set(1, 0.8, 1);
  body.add(banditBelt);
  if (options.lord) {
    // Daigo: stolen ashigaru shoulder plates + sashimono banner stub.
    [-1, 1].forEach((sideSign) => {
      body.add(ball(0.2, 0.14, 0.22, 'steelDark', [0.36 * sideSign, 0.44, 0], 'metal', 7, 5));
    });
    body.add(cylinder(0.025, 0.025, 0.9, 5, 'woodDark', [0, 0.75, -0.24], 'matte'));
    body.add(box(0.34, 0.5, 0.03, 'bloodRed', [0, 0.85, -0.26], 'cloth'));
    body.add(taperedBox(0.56, 0.4, 0.4, 0.3, 0.4, 'steelDark', [0, 0.28, 0.02], 'metal'));
    // Daigo detail: red scarf tails, chest strap rivets, knee guards.
    [-1, 1].forEach((sideSign) => {
      const scarfTail = box(0.09, 0.42, 0.02, 'bloodRed', [0.12 * sideSign, 0.42, -0.24], 'cloth');
      scarfTail.rotation.z = 0.18 * sideSign;
      scarfTail.rotation.x = 0.15;
      body.add(scarfTail);
    });
    const daigoStrap = box(0.06, 0.55, 0.02, 'leatherDark', [0, 0.25, 0.23], 'cloth');
    daigoStrap.rotation.z = -0.5;
    body.add(daigoStrap);
  }

  const head = new THREE.Group();
  head.position.set(0, 0.72, 0);
  body.add(head);
  head.add(ball(0.21, 0.24, 0.22, 'skinShadow', [0, 0, 0], 'cloth', 8, 6));
  // Hood + face mask: eyes are the only readable feature.
  const hood = cone(0.3, 0.44, 8, cloth, [0, 0.14, -0.05], 'cloth');
  head.add(hood);
  head.add(box(0.3, 0.16, 0.1, 'hairBlack', [0, -0.1, 0.16], 'cloth'));
  glowingEyes(head, 0.08, 0.04, 0.2, 'emberOrange', 0.03);

  const elbows: THREE.Group[] = [];
  const makeArm = (sideSign: number, withBlade: boolean): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.34 * sideSign, 0.4, 0);
    shoulder.add(limb(0.11, 0.08, 0.5, cloth, [0.05 * sideSign, -0.24, 0], 'cloth'));
    const elbow = new THREE.Group();
    elbow.position.set(0.06 * sideSign, -0.46, 0.02);
    elbow.add(limb(0.08, 0.06, 0.44, cloth, [0.02 * sideSign, -0.18, 0.02], 'cloth'));
    elbow.add(ball(0.055, 0.07, 0.06, 'skinShadow', [0.02 * sideSign, -0.42, 0.03], 'matte', 6, 5));
    if (withBlade) {
      const blade = new THREE.Group();
      blade.position.set(0.02 * sideSign, -0.4, 0.04);
      blade.add(cylinder(0.03, 0.03, 0.24, 5, 'leatherDark', [0, 0, 0], 'matte'));
      const edge = spike(0.07, 0.95, 'steelLight', [0, 0.56, 0], 'polished');
      blade.add(edge);
      blade.rotation.x = 0.85;
      elbow.add(blade);
    }
    shoulder.add(elbow);
    elbows.push(elbow);
    shoulder.rotation.z = 0.22 * sideSign;
    body.add(shoulder);
    return shoulder;
  };
  const armLeft = makeArm(-1, options.lord ?? false);
  const armRight = makeArm(1, true);

  // Detail pass 2: hood folds, mask stitching, coat tails, layered
  // shoulder plates, curved dual blades with guards (lord), knee
  // guards, boot wraps, belt pouches.
  for (let foldIndex = 0; foldIndex < 4; foldIndex += 1) {
    const hoodFold = box(0.03, 0.3, 0.02, 'clothDark',
      [-0.14 + foldIndex * 0.09, 0.08, 0.14 - Math.abs(foldIndex - 1.5) * 0.05], 'cloth');
    hoodFold.rotation.z = (foldIndex - 1.5) * 0.22;
    head.add(hoodFold);
  }
  [-0.08, 0, 0.08].forEach((stitchX) => {
    head.add(box(0.012, 0.1, 0.012, 'cordRed', [stitchX, -0.1, 0.215], 'cloth'));
  });
  head.add(ball(0.035, 0.05, 0.03, 'skinShadow', [0, -0.02, 0.2], 'matte', 6, 5)); // nose over mask
  if (options.lord) {
    // Scar through the left eye + brow.
    const eyeScar = box(0.012, 0.14, 0.01, 'skinPale', [-0.08, 0.06, 0.21], 'matte');
    eyeScar.rotation.z = 0.25;
    head.add(eyeScar);
    // Layered sode plates over the shoulder domes.
    [-1, 1].forEach((sideSign) => {
      for (let layerIndex = 0; layerIndex < 3; layerIndex += 1) {
        const layer = taperedBox(0.05, 0.06, 0.34 - layerIndex * 0.03, 0.36 - layerIndex * 0.03, 0.09,
          layerIndex % 2 ? 'steelDark' : 'steel', [(0.4 + layerIndex * 0.015) * sideSign, 0.34 - layerIndex * 0.1, 0], 'metal');
        body.add(layer);
      }
      body.add(box(0.012, 0.3, 0.012, 'cordRed', [0.43 * sideSign, 0.24, 0.12], 'cloth'));
    });
    // Banner emblem + torn banner hem.
    body.add(ball(0.07, 0.07, 0.02, 'bone', [0, 0.92, -0.245], 'matte', 7, 5));
    [-0.1, 0.02, 0.12].forEach((hemX) => {
      body.add(taperedBox(0.07, 0.02, 0.02, 0.02, 0.16, 'bloodRed', [hemX, 0.52, -0.26], 'cloth'));
    });
  }
  // Split coat tails behind the legs.
  [-1, 1].forEach((sideSign) => {
    const coatTail = taperedBox(0.2, 0.26, 0.03, 0.03, 0.72, cloth, [0.14 * sideSign, -0.72, -0.24], 'cloth');
    coatTail.rotation.x = 0.16;
    coatTail.rotation.z = 0.08 * sideSign;
    body.add(coatTail);
    body.add(box(0.16, 0.03, 0.015, options.lord ? 'bloodRed' : 'leatherBrown', [0.14 * sideSign, -1.02, -0.3], 'cloth'));
  });
  // Belt pouches + rope knot.
  body.add(ball(0.07, 0.09, 0.06, 'leatherBrown', [0.24, -0.28, 0.16], 'cloth', 6, 5));
  body.add(ball(0.06, 0.08, 0.05, 'leatherDark', [-0.25, -0.3, 0.12], 'cloth', 6, 5));
  body.add(ball(0.045, 0.045, 0.045, 'cordRed', [0, -0.24, 0.26], 'cloth', 6, 5));


  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  [-1, 1].forEach((sideSign) => {
    const hip = new THREE.Group();
    hip.position.set(0.17 * sideSign, -0.55, 0);
    hip.add(limb(0.13, 0.09, 0.5, 'clothGrey', [0, -0.24, 0], 'cloth'));
    const knee = new THREE.Group();
    knee.position.set(0, -0.47, 0);
    knee.add(limb(0.09, 0.07, 0.44, 'clothGrey', [0, -0.19, 0], 'cloth'));
    knee.add(box(0.13, 0.08, 0.26, 'leatherDark', [0, -0.43, 0.05], 'matte'));
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
    knees.push(knee);
  });

  legs.forEach((leg, legIndex) => {
    leg.add(ball(0.09, 0.09, 0.06, options.lord ? 'steelDark' : 'leatherBrown', [0, -0.48, 0.08], 'metal', 7, 5));
    [-0.25, -0.33].forEach((wrapY) => {
      knees[legIndex].add(box(0.16, 0.035, 0.18, 'leatherDark', [0, wrapY, 0.01], 'cloth'));
    });
  });
  return finalizeRig({ group, body, head, armLeft, armRight, legs, knees, elbows, heightMeters: 1.85 });
}

// --- Ghoul (drowned farmer / corrupted villager) ---------------------

export function createGhoul(): CreatureRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.88;
  body.rotation.x = 0.32; // permanent hunch
  group.add(body);
  const skin = 'skinPale';

  body.add(taperedBox(0.46, 0.32, 0.34, 0.26, 0.7, 'clothGrey', [0, 0.1, 0], 'cloth'));
  // Tattered skirt of a drowned farmer's clothes.
  for (let stripIndex = 0; stripIndex < 5; stripIndex += 1) {
    const angle = (stripIndex / 5) * Math.PI * 2;
    body.add(
      taperedBox(
        0.16, 0.1, 0.04, 0.04, 0.45,
        stripIndex % 2 === 0 ? 'clothGrey' : 'clothGreenDark',
        [Math.sin(angle) * 0.26, -0.48, Math.cos(angle) * 0.22],
        'cloth',
      ),
    );
  }
  const ghoulBelt = torus(0.27, 0.04, 'leatherDark', [0, -0.24, 0], 'cloth');
  ghoulBelt.rotation.x = Math.PI / 2;
  body.add(ghoulBelt);

  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.14);
  body.add(head);
  head.add(ball(0.2, 0.26, 0.22, skin, [0, 0, 0], 'cloth', 8, 6));
  head.add(taperedBox(0.24, 0.16, 0.2, 0.14, 0.22, skin, [0, -0.22, 0.08], 'cloth'));
  // Stringy hair strands.
  for (let strandIndex = 0; strandIndex < 4; strandIndex += 1) {
    head.add(
      cylinder(
        0.02, 0.035, 0.42, 4, 'hairBlack',
        [-0.12 + strandIndex * 0.08, 0.05, -0.16],
        'cloth',
      ),
    );
  }
  glowingEyes(head, 0.075, 0.05, 0.2, 'emeraldBright', 0.032);

  // Over-long arms ending in claws — the grab silhouette.
  const elbows: THREE.Group[] = [];
  const makeArm = (sideSign: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.3 * sideSign, 0.36, 0);
    shoulder.add(limb(0.09, 0.065, 0.58, skin, [0.06 * sideSign, -0.28, 0], 'cloth'));
    const elbow = new THREE.Group();
    elbow.position.set(0.08 * sideSign, -0.54, 0.03);
    elbow.add(limb(0.065, 0.05, 0.56, skin, [0.02 * sideSign, -0.26, 0.02], 'cloth'));
    for (let clawIndex = 0; clawIndex < 3; clawIndex += 1) {
      const claw = cone(
        0.022, 0.2, 4, 'bone',
        [(0.02 + (clawIndex - 1) * 0.06) * sideSign, -0.58, 0.07],
        'matte',
      );
      claw.rotation.x = Math.PI * 0.85;
      elbow.add(claw);
    }
    shoulder.add(elbow);
    elbows.push(elbow);
    shoulder.rotation.z = 0.3 * sideSign;
    body.add(shoulder);
    return shoulder;
  };
  const armLeft = makeArm(-1);
  const armRight = makeArm(1);

  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  [-1, 1].forEach((sideSign) => {
    const hip = new THREE.Group();
    hip.position.set(0.16 * sideSign, -0.5, 0);
    hip.add(limb(0.12, 0.08, 0.46, 'clothGrey', [0, -0.22, 0], 'cloth'));
    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    knee.add(limb(0.08, 0.06, 0.42, skin, [0, -0.18, 0], 'cloth'));
    knee.add(box(0.12, 0.07, 0.24, skin, [0, -0.42, 0.05], 'cloth'));
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
    knees.push(knee);
  });

  return finalizeRig({ group, body, head, armLeft, armRight, legs, knees, elbows, heightMeters: 1.8 });
}

// --- Hina, the Lantern Witch -----------------------------------------

export function createHina(): CreatureRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.95;
  group.add(body);

  // Layered robe cone — she glides more than walks.
  body.add(taperedBox(0.44, 0.85, 0.4, 0.8, 1.15, 'emeraldDeep', [0, -0.28, 0], 'cloth'));
  body.add(taperedBox(0.5, 0.36, 0.38, 0.3, 0.6, 'clothDark', [0, 0.32, 0], 'cloth'));
  const hinaObi = torus(0.3, 0.05, 'goldDull', [0, 0.02, 0], 'cloth');
  hinaObi.rotation.x = Math.PI / 2;
  hinaObi.scale.set(1, 0.82, 1);
  body.add(hinaObi);
  // Hanging lantern charms on the robe hem.
  for (let charmIndex = 0; charmIndex < 4; charmIndex += 1) {
    const angle = (charmIndex / 4) * Math.PI * 2 + 0.4;
    const charm = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.06),
      emissiveMaterial('emberGlow', 1.8),
    );
    charm.position.set(Math.sin(angle) * 0.42, -0.72, Math.cos(angle) * 0.4);
    body.add(charm);
  }

  const head = new THREE.Group();
  head.position.set(0, 0.85, 0);
  body.add(head);
  head.add(ball(0.2, 0.24, 0.21, 'skinPale', [0, 0, 0], 'cloth', 8, 6));
  // Wide shrine hat + long black hair sheet.
  head.add(cylinder(0.05, 0.46, 0.16, 9, 'leatherBrown', [0, 0.22, 0], 'cloth'));
  head.add(taperedBox(0.3, 0.4, 0.09, 0.12, 0.85, 'hairBlack', [0, -0.32, -0.2], 'cloth'));
  glowingEyes(head, 0.075, 0.02, 0.19, 'emeraldBright', 0.03);

  const elbows: THREE.Group[] = [];
  const makeArm = (sideSign: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.3 * sideSign, 0.52, 0);
    // Wide sleeve.
    shoulder.add(taperedBox(0.2, 0.34, 0.22, 0.36, 0.62, 'emeraldDeep', [0.08 * sideSign, -0.3, 0], 'cloth'));
    const elbow = new THREE.Group();
    elbow.position.set(0.09 * sideSign, -0.56, 0.02);
    elbow.add(limb(0.06, 0.045, 0.4, 'skinPale', [0.01 * sideSign, -0.14, 0.01], 'cloth'));
    shoulder.add(elbow);
    elbows.push(elbow);
    shoulder.rotation.z = 0.4 * sideSign;
    body.add(shoulder);
    return shoulder;
  };
  const armLeft = makeArm(-1);
  const armRight = makeArm(1);
  // Lantern staff in the right hand: the drain/bolt source.
  const staff = new THREE.Group();
  staff.position.set(0.01, -0.26, 0.03);
  staff.add(cylinder(0.028, 0.028, 1.5, 5, 'woodDark', [0, 0.45, 0], 'matte'));
  const lanternFrame = box(0.3, 0.38, 0.3, 'ironDark', [0, 1.28, 0], 'metal');
  staff.add(lanternFrame);
  const lanternCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.13),
    emissiveMaterial('corruptionGreen', 2.4),
  );
  lanternCore.position.set(0, 1.28, 0);
  staff.add(lanternCore);
  staff.add(cone(0.26, 0.16, 4, 'ironDark', [0, 1.55, 0], 'metal'));
  elbows[1].add(staff);

  // Floating pose: robe hem lifted, spirit flames orbit her, a ring
  // of small lanterns hangs behind her like a halo array.
  body.position.y = 1.08;
  for (let flameIndex = 0; flameIndex < 5; flameIndex += 1) {
    const angle = (flameIndex / 5) * Math.PI * 2;
    const flame = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.07),
      emissiveMaterial('corruptionGreen', 2.2),
    );
    flame.position.set(Math.sin(angle) * 0.62, 0.25 + (flameIndex % 2) * 0.22, Math.cos(angle) * 0.62);
    body.add(flame);
    const flameCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.035),
      emissiveMaterial('emberGlow', 2),
    );
    flameCore.position.copy(flame.position);
    body.add(flameCore);
  }
  for (let lanternIndex = 0; lanternIndex < 5; lanternIndex += 1) {
    const angle = -1.1 + lanternIndex * 0.55;
    const lanternX = Math.sin(angle) * 0.78;
    const lanternY = 0.95 + Math.cos(angle) * 0.35;
    body.add(box(0.13, 0.17, 0.13, 'ironDark', [lanternX, lanternY, -0.42], 'metal'));
    const lanternGlow = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.055),
      emissiveMaterial('emberGlow', 2),
    );
    lanternGlow.position.set(lanternX, lanternY, -0.42);
    body.add(lanternGlow);
  }

  // Detail pass 2: face features, front hair strands + ornaments,
  // kimono collar layers, obi bow, sleeve trim, tattered robe hem,
  // framed lantern array with caps, teardrop spirit flames.
  head.add(ball(0.11, 0.13, 0.05, 'skinPale', [0, -0.03, 0.16], 'matte', 8, 6)); // face plane
  [-1, 1].forEach((sideSign) => {
    const lashLine = box(0.045, 0.009, 0.01, 'hairBlack', [0.075 * sideSign, 0.045, 0.2], 'cloth');
    lashLine.rotation.z = 0.22 * sideSign;
    head.add(lashLine);
    const browLine = box(0.04, 0.007, 0.008, 'hairBlack', [0.075 * sideSign, 0.085, 0.195], 'cloth');
    browLine.rotation.z = -0.15 * sideSign;
    head.add(browLine);
    // Front hair strands framing the face.
    for (let strandIndex = 0; strandIndex < 3; strandIndex += 1) {
      const strand = taperedBox(0.035, 0.02, 0.03, 0.02, 0.42 - strandIndex * 0.07, 'hairBlack',
        [(0.15 + strandIndex * 0.035) * sideSign, -0.12 - strandIndex * 0.03, 0.1 - strandIndex * 0.04], 'cloth');
      strand.rotation.z = 0.06 * sideSign;
      head.add(strand);
    }
    // Hair ornament: gold pin + emerald bead + red cord tassel.
    const pin = cylinder(0.008, 0.008, 0.24, 4, 'goldBright', [0.16 * sideSign, 0.2, 0.02], 'metal');
    pin.rotation.z = 1.25 * sideSign;
    head.add(pin);
    head.add(ball(0.028, 0.028, 0.028, 'emeraldBright', [0.24 * sideSign, 0.24, 0.02], 'polished', 6, 5));
    head.add(cone(0.03, 0.12, 5, 'cordRed', [0.25 * sideSign, 0.12, 0.02], 'cloth'));
  });
  head.add(ball(0.028, 0.014, 0.014, 'bloodRed', [0, -0.1, 0.2], 'matte', 6, 4)); // lips
  head.add(ball(0.018, 0.03, 0.02, 'skinShadow', [0, -0.04, 0.205], 'matte', 5, 4)); // nose
  // Kimono collar V layers (cream inner, emerald outer).
  [-1, 1].forEach((sideSign) => {
    const innerCollar = box(0.055, 0.34, 0.02, 'bone', [0.07 * sideSign, 0.42, 0.2], 'cloth');
    innerCollar.rotation.z = 0.42 * sideSign;
    body.add(innerCollar);
    const outerCollar = box(0.07, 0.38, 0.02, 'emerald', [0.11 * sideSign, 0.4, 0.195], 'cloth');
    outerCollar.rotation.z = 0.42 * sideSign;
    body.add(outerCollar);
  });
  // Obi bow at the back + front knot jewel.
  [-1, 1].forEach((sideSign) => {
    const bowLoop = ball(0.14, 0.09, 0.05, 'goldDull', [0.16 * sideSign, 0.08, -0.3], 'cloth', 7, 5);
    bowLoop.rotation.z = 0.5 * sideSign;
    body.add(bowLoop);
    const bowTail = taperedBox(0.09, 0.06, 0.025, 0.025, 0.4, 'goldDull', [0.12 * sideSign, -0.22, -0.32], 'cloth');
    bowTail.rotation.z = 0.14 * sideSign;
    body.add(bowTail);
  });
  body.add(ball(0.045, 0.045, 0.03, 'emeraldBright', [0, 0.02, 0.31], 'polished', 6, 5));
  // Sleeve trim + hanging sleeve cords.
  [armLeft, armRight].forEach((arm, armIndex) => {
    const sideSign = armIndex === 0 ? -1 : 1;
    arm.add(box(0.3, 0.035, 0.32, 'goldDull', [0.08 * sideSign, -0.58, 0], 'cloth'));
    arm.add(cylinder(0.01, 0.01, 0.3, 4, 'cordRed', [0.2 * sideSign, -0.72, 0.12], 'cloth'));
    arm.add(ball(0.03, 0.03, 0.03, 'emeraldBright', [0.2 * sideSign, -0.9, 0.12], 'polished', 5, 4));
  });
  // Tattered robe hem strips + layered under-robe.
  for (let hemIndex = 0; hemIndex < 9; hemIndex += 1) {
    const angle = (hemIndex / 9) * Math.PI * 2;
    const hemStrip = taperedBox(0.16, 0.05, 0.03, 0.03, 0.34 + (hemIndex % 3) * 0.1,
      hemIndex % 2 ? 'emeraldDeep' : 'clothDark',
      [Math.sin(angle) * 0.42, -0.98 - (hemIndex % 3) * 0.04, Math.cos(angle) * 0.4], 'cloth');
    hemStrip.rotation.y = angle;
    hemStrip.rotation.x = Math.cos(angle) * 0.14;
    body.add(hemStrip);
  }
  body.add(taperedBox(0.52, 0.68, 0.48, 0.62, 0.42, 'emeraldDeep', [0, -0.78, 0], 'cloth'));
  // Teardrop flames (cone over core) replacing plain diamonds.
  for (let flameIndex = 0; flameIndex < 5; flameIndex += 1) {
    const angle = (flameIndex / 5) * Math.PI * 2 + 0.63;
    const flameTip = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.15, 6), emissiveMaterial('corruptionGreen', 1.9));
    flameTip.position.set(Math.sin(angle) * 0.62, 0.48 + (flameIndex % 2) * 0.22, Math.cos(angle) * 0.62);
    flameTip.rotation.z = Math.sin(angle) * 0.35;
    body.add(flameTip);
  }
  // Lantern array frames: caps, bases, hanging cords.
  for (let lanternIndex = 0; lanternIndex < 5; lanternIndex += 1) {
    const angle = -1.1 + lanternIndex * 0.55;
    const lanternX = Math.sin(angle) * 0.78;
    const lanternY = 0.95 + Math.cos(angle) * 0.35;
    body.add(cone(0.11, 0.09, 4, 'ironDark', [lanternX, lanternY + 0.13, -0.42], 'metal'));
    body.add(box(0.15, 0.03, 0.15, 'ironDark', [lanternX, lanternY - 0.1, -0.42], 'metal'));
    body.add(cylinder(0.008, 0.008, 0.3, 4, 'leatherDark', [lanternX, lanternY + 0.3, -0.42], 'cloth'));
  }
  // Robe hides legs; two stub pivots keep the shared animator happy.
  const legs: THREE.Group[] = [];
  [-1, 1].forEach((sideSign) => {
    const hip = new THREE.Group();
    hip.position.set(0.16 * sideSign, -0.7, 0);
    body.add(hip);
    legs.push(hip);
  });

  return finalizeRig({ group, body, head, armLeft, armRight, legs, elbows, heightMeters: 2 });
}

// --- Wolf pup swarm (three pups, one rig) ----------------------------

export function createWolfPupSwarm(): CreatureRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const pupSpecs: Array<{ x: number; z: number; scale: number; turn: number }> = [
    { x: 0, z: 0.18, scale: 0.56, turn: 0 },
    { x: -0.42, z: -0.28, scale: 0.47, turn: 0.35 },
    { x: 0.44, z: -0.34, scale: 0.5, turn: -0.3 },
  ];
  const pups = pupSpecs.map((spec) => {
    const pup = createWolf();
    pup.group.position.set(spec.x, 0, spec.z);
    pup.group.scale.setScalar(spec.scale);
    pup.group.rotation.y = spec.turn;
    body.add(pup.group);
    return pup;
  });
  // Starved, not cute: rib rings and green cracks come with the wolf
  // builder; the swarm reads as one snapping knot at game distance.
  return finalizeRig({
    group,
    body,
    head: pups[0].head,
    armLeft: pups[0].armLeft,
    armRight: pups[0].armRight,
    legs: pups[0].legs,
    knees: pups[0].knees,
    heightMeters: 0.72,
  });
}

// --- Marsh spitter (drowned-terrace toad) ----------------------------

export function createMarshSpitter(): CreatureRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.6;
  group.add(body);
  const hide = 'clothGreenDark';

  // Bloated low body, wide hips, reed fins along the spine.
  body.add(ball(0.48, 0.4, 0.62, hide, [0, 0, -0.08], 'cloth', 8, 6));
  body.add(ball(0.4, 0.32, 0.36, 'forestGreenSickly', [0, -0.14, 0.3], 'cloth', 7, 5));
  for (let finIndex = 0; finIndex < 5; finIndex += 1) {
    const fin = cone(0.09, 0.34 - finIndex * 0.03, 4, 'forestGreenSickly',
      [0, 0.42 - finIndex * 0.03, 0.28 - finIndex * 0.2], 'cloth');
    fin.rotation.x = -0.5;
    fin.scale.z = 0.4;
    body.add(fin);
  }
  // Back warts + glowing acid blisters.
  [[-0.3, 0.3, -0.3], [0.32, 0.26, -0.12], [-0.36, 0.12, 0.12], [0.28, 0.34, -0.48]].forEach(
    ([wartX, wartY, wartZ]) => {
      body.add(ball(0.09, 0.08, 0.09, 'mossDark', [wartX, wartY, wartZ], 'cloth', 6, 5));
      const blister = new THREE.Mesh(new THREE.OctahedronGeometry(0.04), emissiveMaterial('corruptionGreen', 1.6));
      blister.position.set(wartX * 0.9, wartY + 0.09, wartZ);
      body.add(blister);
    },
  );

  const head = new THREE.Group();
  head.position.set(0, 0.16, 0.62);
  body.add(head);
  head.add(ball(0.36, 0.24, 0.3, hide, [0, 0, 0], 'cloth', 8, 6));
  // Wide jaw + throat sac that swells before it spits.
  head.add(taperedBox(0.5, 0.38, 0.34, 0.24, 0.14, 'forestGreenSickly', [0, -0.18, 0.1], 'cloth'));
  const throatSac = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), emissiveMaterial('corruptionGreen', 0.85));
  throatSac.scale.set(0.24, 0.2, 0.24);
  throatSac.position.set(0, -0.34, 0.12);
  head.add(throatSac);
  head.add(box(0.44, 0.035, 0.05, 'capeRedDark', [0, -0.1, 0.3], 'matte'));
  [-1, 1].forEach((sideSign) => {
    // Eye stalks with ember eyes, nostril bumps, jaw fangs.
    head.add(cylinder(0.045, 0.06, 0.2, 5, hide, [0.2 * sideSign, 0.24, 0.02], 'cloth'));
    const stalkEye = new THREE.Mesh(new THREE.OctahedronGeometry(0.045), emissiveMaterial('emberOrange', 2.2));
    stalkEye.position.set(0.2 * sideSign, 0.38, 0.04);
    head.add(stalkEye);
    head.add(ball(0.045, 0.035, 0.045, 'mossDark', [0.1 * sideSign, 0.06, 0.3], 'cloth', 5, 4));
    const jawFang = cone(0.025, 0.14, 4, 'bone', [0.2 * sideSign, -0.2, 0.26], 'matte');
    head.add(jawFang);
  });

  // Four legs: slim forelimbs, folded muscular hind legs.
  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  const elbows: THREE.Group[] = [];
  const makeLeg = (sideSign: number, hind: boolean): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set((hind ? 0.42 : 0.34) * sideSign, -0.22, hind ? -0.42 : 0.38);
    hip.add(limb(hind ? 0.17 : 0.09, hind ? 0.1 : 0.06, hind ? 0.5 : 0.4, hide,
      [0.08 * sideSign, -0.18, 0], 'cloth'));
    const knee = new THREE.Group();
    knee.position.set(0.12 * sideSign, -0.38, hind ? 0.1 : 0);
    knee.add(limb(hind ? 0.09 : 0.055, 0.04, 0.34, hide, [0, -0.1, 0.04], 'cloth'));
    // Webbed foot: flat fan + toe claws.
    knee.add(ball(0.14, 0.035, 0.18, 'forestGreenSickly', [0.02 * sideSign, -0.26, 0.12], 'cloth', 6, 4));
    [-0.07, 0, 0.07].forEach((clawX) => {
      const claw = cone(0.016, 0.1, 4, 'bone', [clawX + 0.02 * sideSign, -0.27, 0.3], 'matte');
      claw.rotation.x = 1.4;
      knee.add(claw);
    });
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
    knees.push(knee);
    if (!hind) elbows.push(knee);
    return hip;
  };
  const armLeft = makeLeg(-1, false);
  const armRight = makeLeg(1, false);
  makeLeg(-1, true);
  makeLeg(1, true);
  // Flat tail fin dragging in the mud.
  const tailFin = cone(0.2, 0.6, 4, 'forestGreenSickly', [0, -0.22, -0.82], 'cloth');
  tailFin.rotation.x = -1.85;
  tailFin.scale.x = 0.45;
  body.add(tailFin);

  return finalizeRig({ group, body, head, armLeft, armRight, legs, knees, elbows, heightMeters: 1.15 });
}

// --- Deserter ashigaru / tower archer --------------------------------

export function createAshigaru(options: { archer?: boolean } = {}): CreatureRig {
  const archer = options.archer ?? false;
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.94;
  group.add(body);
  const cloth = archer ? 'clothGrey' : 'bannerGreen';

  // Lamellar cuirass: tapered shell + horizontal plate rows.
  body.add(taperedBox(0.54, 0.4, 0.38, 0.3, 0.72, 'steelDark', [0, 0.14, 0], 'metal'));
  for (let rowIndex = 0; rowIndex < 4; rowIndex += 1) {
    body.add(box(0.56 - rowIndex * 0.03, 0.09, 0.4 - rowIndex * 0.02,
      rowIndex % 2 ? 'steel' : 'steelDark', [0, 0.38 - rowIndex * 0.16, 0], 'metal'));
    body.add(box(0.5 - rowIndex * 0.03, 0.025, 0.41 - rowIndex * 0.02,
      'cordRed', [0, 0.31 - rowIndex * 0.16, 0], 'cloth'));
  }
  // Hakama skirt + belt + wakizashi at the hip.
  body.add(taperedBox(0.44, 0.68, 0.36, 0.52, 0.52, cloth, [0, -0.48, 0], 'cloth'));
  const belt = torus(0.29, 0.045, 'leatherBrown', [0, -0.24, 0], 'cloth');
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1, 0.8, 1);
  body.add(belt);
  const wakizashi = new THREE.Group();
  wakizashi.position.set(-0.3, -0.26, 0.1);
  wakizashi.rotation.z = 1.15;
  wakizashi.add(cylinder(0.028, 0.028, 0.2, 5, 'leatherDark', [0, 0.32, 0], 'matte'));
  wakizashi.add(cylinder(0.035, 0.04, 0.5, 6, 'ironDark', [0, 0, 0], 'metal'));
  body.add(wakizashi);
  // Layered sode shoulder plates.
  [-1, 1].forEach((sideSign) => {
    for (let layerIndex = 0; layerIndex < 3; layerIndex += 1) {
      body.add(taperedBox(0.06, 0.07, 0.36 - layerIndex * 0.03, 0.38 - layerIndex * 0.03, 0.1,
        layerIndex % 2 ? 'steelDark' : 'steel',
        [(0.38 + layerIndex * 0.02) * sideSign, 0.38 - layerIndex * 0.11, 0], 'metal'));
    }
  });
  if (archer) {
    // Quiver on the back with fletched arrows.
    const quiver = cylinder(0.09, 0.11, 0.62, 7, 'leatherBrown', [0.16, 0.32, -0.3], 'cloth');
    quiver.rotation.z = 0.35;
    body.add(quiver);
    for (let arrowIndex = 0; arrowIndex < 4; arrowIndex += 1) {
      const shaft = cylinder(0.01, 0.01, 0.5, 4, 'wood', [0.02 + arrowIndex * 0.05, 0.78, -0.3], 'matte');
      shaft.rotation.z = 0.35;
      body.add(shaft);
      body.add(box(0.015, 0.12, 0.07, 'bone', [-0.06 + arrowIndex * 0.05, 0.98, -0.3], 'cloth'));
    }
  }

  const head = new THREE.Group();
  head.position.set(0, 0.74, 0);
  body.add(head);
  head.add(ball(0.2, 0.24, 0.21, 'skinShadow', [0, 0, 0], 'cloth', 8, 6));
  head.add(box(0.26, 0.12, 0.08, 'hairBlack', [0, -0.13, 0.16], 'cloth')); // beard shadow
  glowingEyes(head, 0.075, 0.03, 0.2, 'emberOrange', 0.03);
  if (archer) {
    // Headband + topknot: he needs to see to shoot.
    const headband = torus(0.21, 0.035, 'cordRed', [0, 0.12, 0], 'cloth');
    headband.rotation.x = Math.PI / 2 - 0.15;
    head.add(headband);
    head.add(ball(0.07, 0.09, 0.07, 'hairBlack', [0, 0.3, -0.04], 'cloth', 6, 5));
    [-1, 1].forEach((sideSign) => {
      const bandTail = box(0.05, 0.3, 0.015, 'cordRed', [0.1 * sideSign, -0.05, -0.22], 'cloth');
      bandTail.rotation.x = 0.2;
      head.add(bandTail);
    });
  } else {
    // Jingasa war hat, dented, with a chin cord.
    head.add(cylinder(0.06, 0.42, 0.2, 9, 'ironDark', [0, 0.24, 0], 'metal'));
    head.add(ball(0.09, 0.07, 0.09, 'steelDark', [0, 0.36, 0], 'metal', 6, 5));
    head.add(box(0.02, 0.24, 0.02, 'cordRed', [0.14, 0.02, 0.12], 'cloth'));
  }

  const elbows: THREE.Group[] = [];
  const makeArm = (sideSign: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.34 * sideSign, 0.42, 0);
    shoulder.add(limb(0.11, 0.08, 0.5, cloth, [0.05 * sideSign, -0.24, 0], 'cloth'));
    const elbow = new THREE.Group();
    elbow.position.set(0.07 * sideSign, -0.46, 0.03);
    elbow.add(limb(0.08, 0.06, 0.44, 'steelDark', [0.02 * sideSign, -0.18, 0.02], 'metal'));
    elbow.add(ball(0.055, 0.07, 0.06, 'skinShadow', [0.02 * sideSign, -0.42, 0.03], 'matte', 6, 5));
    shoulder.add(elbow);
    elbows.push(elbow);
    shoulder.rotation.z = 0.24 * sideSign;
    body.add(shoulder);
    return shoulder;
  };
  const armLeft = makeArm(-1);
  const armRight = makeArm(1);
  if (archer) {
    // Tall asymmetric yumi in the left hand, arrow nocked.
    const bow = new THREE.Group();
    bow.position.set(-0.02, -0.42, 0.06);
    const bowArc = torus(0.62, 0.024, 'woodDark', [0, 0.18, 0], 'matte', Math.PI * 1.05);
    bowArc.rotation.z = Math.PI * 0.98;
    bow.add(bowArc);
    bow.add(cylinder(0.006, 0.006, 1.24, 3, 'bonePale', [0.1, 0.18, 0], 'cloth'));
    const arrow = cylinder(0.009, 0.009, 0.72, 4, 'wood', [0.1, 0.18, 0.2], 'matte');
    arrow.rotation.x = Math.PI / 2;
    bow.add(arrow);
    const arrowHead = spike(0.03, 0.12, 'steelLight', [0.1, 0.18, 0.6], 'polished');
    arrowHead.rotation.x = Math.PI / 2;
    bow.add(arrowHead);
    bow.rotation.x = 0.25;
    elbows[0].add(bow);
  } else {
    // Long yari held across both hands, leaf blade forward.
    const yari = new THREE.Group();
    yari.position.set(0.02, -0.4, 0.08);
    yari.add(cylinder(0.026, 0.03, 2.1, 6, 'woodDark', [0, 0.55, 0], 'matte'));
    const yariBlade = spike(0.055, 0.5, 'steelLight', [0, 1.82, 0], 'polished');
    yari.add(yariBlade);
    yari.add(torus(0.045, 0.014, 'cordRed', [0, 1.52, 0], 'cloth'));
    yari.rotation.x = 1.25;
    yari.rotation.z = -0.18;
    elbows[1].add(yari);
  }

  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  [-1, 1].forEach((sideSign) => {
    const hip = new THREE.Group();
    hip.position.set(0.17 * sideSign, -0.62, 0);
    hip.add(limb(0.13, 0.09, 0.46, cloth, [0, -0.22, 0], 'cloth'));
    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    knee.add(limb(0.09, 0.07, 0.42, 'clothGrey', [0, -0.18, 0], 'cloth'));
    knee.add(box(0.13, 0.08, 0.26, 'leatherDark', [0, -0.4, 0.05], 'matte'));
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
    knees.push(knee);
  });

  return finalizeRig({ group, body, head, armLeft, armRight, legs, knees, elbows, heightMeters: 1.88 });
}

// --- Lantern wisp (possessed shrine lantern) -------------------------

export function createLanternWisp(): CreatureRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.02;
  group.add(body);

  // Stone lantern body: base, fire box with corner posts, glowing core.
  body.add(cylinder(0.3, 0.38, 0.16, 8, 'stoneDark', [0, -0.42, 0], 'matte'));
  body.add(cylinder(0.16, 0.2, 0.3, 7, 'stone', [0, -0.22, 0], 'matte'));
  body.add(box(0.52, 0.08, 0.52, 'stoneDark', [0, -0.04, 0], 'matte'));
  [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].forEach(([postX, postZ]) => {
    body.add(box(0.09, 0.44, 0.09, 'stone', [postX, 0.22, postZ], 'matte'));
  });
  const flameCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.19), emissiveMaterial('corruptionGreen', 2.4));
  flameCore.position.set(0, 0.22, 0);
  body.add(flameCore);
  const flameInner = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), emissiveMaterial('emberGlow', 2.2));
  flameInner.position.set(0, 0.22, 0);
  body.add(flameInner);
  // Eyes in the fire box front — the flame is looking at you.
  glowingEyes(body, 0.09, 0.28, 0.24, 'emberOrange', 0.04);
  // Cracked stone + moss + hanging talisman papers.
  body.add(box(0.03, 0.3, 0.03, 'hairBlack', [0.2, -0.2, 0.16], 'matte'));
  body.add(ball(0.16, 0.09, 0.13, 'mossDark', [-0.24, -0.36, 0.18], 'cloth', 6, 4));
  [-1, 1].forEach((sideSign) => {
    const talisman = box(0.11, 0.34, 0.015, 'bone', [0.3 * sideSign, -0.18, 0.1], 'cloth');
    talisman.rotation.z = 0.14 * sideSign;
    body.add(talisman);
    body.add(box(0.05, 0.14, 0.02, 'bloodRed', [0.3 * sideSign, -0.14, 0.11], 'cloth'));
  });
  // Spirit flame tail instead of legs.
  for (let flameIndex = 0; flameIndex < 3; flameIndex += 1) {
    const tailFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.13 - flameIndex * 0.03, 0.42, 6),
      emissiveMaterial(flameIndex % 2 ? 'emberGlow' : 'corruptionGreen', 1.8),
    );
    tailFlame.position.set((flameIndex - 1) * 0.12, -0.72 - flameIndex * 0.06, 0);
    tailFlame.rotation.x = Math.PI;
    body.add(tailFlame);
  }

  const head = new THREE.Group();
  head.position.set(0, 0.46, 0);
  body.add(head);
  head.add(box(0.56, 0.08, 0.56, 'stoneDark', [0, 0, 0], 'matte'));
  const roof = cone(0.52, 0.34, 4, 'stone', [0, 0.22, 0], 'matte');
  roof.rotation.y = Math.PI / 4;
  head.add(roof);
  head.add(ball(0.09, 0.11, 0.09, 'stoneDark', [0, 0.46, 0], 'matte', 6, 5));
  const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), emissiveMaterial('corruptionGreen', 2));
  jewel.position.set(0, 0.6, 0);
  head.add(jewel);

  // Stubby stone arms with flame hands.
  const elbows: THREE.Group[] = [];
  const makeArm = (sideSign: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.3 * sideSign, 0.3, 0);
    shoulder.add(limb(0.07, 0.05, 0.36, 'stone', [0.08 * sideSign, -0.16, 0], 'matte'));
    const elbow = new THREE.Group();
    elbow.position.set(0.12 * sideSign, -0.32, 0.02);
    const flameHand = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), emissiveMaterial('corruptionGreen', 2.1));
    flameHand.position.set(0.03 * sideSign, -0.12, 0.02);
    elbow.add(flameHand);
    shoulder.add(elbow);
    elbows.push(elbow);
    shoulder.rotation.z = 0.5 * sideSign;
    body.add(shoulder);
    return shoulder;
  };
  const armLeft = makeArm(-1);
  const armRight = makeArm(1);
  const legs: THREE.Group[] = [];
  [-1, 1].forEach((sideSign) => {
    const hip = new THREE.Group();
    hip.position.set(0.14 * sideSign, -0.5, 0);
    body.add(hip);
    legs.push(hip);
  });

  return finalizeRig({ group, body, head, armLeft, armRight, legs, elbows, heightMeters: 1.75 });
}

// --- Shrine acolyte ---------------------------------------------------

export function createShrineAcolyte(): CreatureRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.96;
  group.add(body);

  // Layered robe: grey outer, bone inner collar, red cord belt.
  body.add(taperedBox(0.46, 0.82, 0.4, 0.74, 1.2, 'clothGrey', [0, -0.3, 0], 'cloth'));
  body.add(taperedBox(0.5, 0.36, 0.38, 0.3, 0.62, 'clothDark', [0, 0.3, 0], 'cloth'));
  [-1, 1].forEach((sideSign) => {
    const collar = box(0.06, 0.36, 0.02, 'bone', [0.08 * sideSign, 0.42, 0.2], 'cloth');
    collar.rotation.z = 0.42 * sideSign;
    body.add(collar);
  });
  const cordBelt = torus(0.3, 0.04, 'cordRed', [0, 0.02, 0], 'cloth');
  cordBelt.rotation.x = Math.PI / 2;
  cordBelt.scale.set(1, 0.82, 1);
  body.add(cordBelt);
  // Talisman papers pinned down the robe front.
  for (let paperIndex = 0; paperIndex < 3; paperIndex += 1) {
    const paper = box(0.12, 0.3, 0.015, 'bone', [-0.14 + paperIndex * 0.14, -0.34 - (paperIndex % 2) * 0.1, 0.34], 'cloth');
    paper.rotation.z = (paperIndex - 1) * 0.12;
    body.add(paper);
    body.add(box(0.05, 0.16, 0.02, 'bloodRed', [-0.14 + paperIndex * 0.14, -0.3 - (paperIndex % 2) * 0.1, 0.35], 'cloth'));
  }
  // Prayer beads looped at the chest.
  for (let beadIndex = 0; beadIndex < 9; beadIndex += 1) {
    const angle = (beadIndex / 8 - 0.5) * 1.9;
    body.add(ball(0.032, 0.032, 0.032, 'leatherDark',
      [Math.sin(angle) * 0.24, 0.34 - Math.cos(angle) * 0.16, 0.22], 'matte', 5, 4));
  }

  const head = new THREE.Group();
  head.position.set(0, 0.82, 0);
  body.add(head);
  head.add(ball(0.2, 0.24, 0.21, 'skinPale', [0, 0, 0], 'cloth', 8, 6));
  // Pale ritual mask with dark eye slits over glowing eyes.
  head.add(ball(0.17, 0.21, 0.08, 'bone', [0, 0.01, 0.15], 'matte', 8, 6));
  glowingEyes(head, 0.07, 0.05, 0.23, 'emeraldBright', 0.032);
  head.add(box(0.05, 0.015, 0.02, 'bloodRed', [0, -0.1, 0.23], 'matte'));
  // Tall eboshi hat, slightly bent, with a gold crest pin.
  const eboshi = cone(0.16, 0.62, 7, 'hairBlack', [0, 0.48, -0.04], 'cloth');
  eboshi.rotation.x = -0.18;
  head.add(eboshi);
  head.add(cylinder(0.2, 0.22, 0.1, 8, 'hairBlack', [0, 0.2, 0], 'cloth'));
  head.add(ball(0.035, 0.035, 0.035, 'goldBright', [0, 0.26, 0.2], 'metal', 6, 5));
  // Long hair sheet behind.
  head.add(taperedBox(0.28, 0.38, 0.08, 0.1, 0.8, 'hairBlack', [0, -0.34, -0.19], 'cloth'));

  const elbows: THREE.Group[] = [];
  const makeArm = (sideSign: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.3 * sideSign, 0.5, 0);
    shoulder.add(taperedBox(0.2, 0.32, 0.22, 0.34, 0.6, 'clothGrey', [0.08 * sideSign, -0.28, 0], 'cloth'));
    const elbow = new THREE.Group();
    elbow.position.set(0.09 * sideSign, -0.54, 0.02);
    elbow.add(limb(0.06, 0.045, 0.4, 'skinPale', [0.01 * sideSign, -0.14, 0.01], 'cloth'));
    shoulder.add(elbow);
    elbows.push(elbow);
    shoulder.rotation.z = 0.38 * sideSign;
    body.add(shoulder);
    return shoulder;
  };
  const armLeft = makeArm(-1);
  const armRight = makeArm(1);
  // Gohei staff: wooden wand with zigzag paper streamers.
  const gohei = new THREE.Group();
  gohei.position.set(0.01, -0.28, 0.03);
  gohei.add(cylinder(0.026, 0.026, 1.45, 5, 'woodDark', [0, 0.42, 0], 'matte'));
  for (let streamerIndex = 0; streamerIndex < 4; streamerIndex += 1) {
    [-1, 1].forEach((sideSign) => {
      const streamer = box(0.16, 0.09, 0.015, 'bone',
        [0.1 * sideSign, 1.02 - streamerIndex * 0.16, 0], 'cloth');
      streamer.rotation.z = (streamerIndex % 2 ? -0.5 : 0.5) * sideSign;
      gohei.add(streamer);
    });
  }
  const goheiGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), emissiveMaterial('corruptionGreen', 2));
  goheiGlow.position.set(0, 1.22, 0);
  gohei.add(goheiGlow);
  elbows[1].add(gohei);
  const legs: THREE.Group[] = [];
  [-1, 1].forEach((sideSign) => {
    const hip = new THREE.Group();
    hip.position.set(0.16 * sideSign, -0.72, 0);
    body.add(hip);
    legs.push(hip);
  });

  return finalizeRig({ group, body, head, armLeft, armRight, legs, elbows, heightMeters: 2.05 });
}

// --- Root spawn (Elderroot's shed children) --------------------------

export function createRootSpawn(): CreatureRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.92;
  body.rotation.x = 0.14;
  group.add(body);

  // Gnarled trunk torso with bark ridges and a glowing seed core.
  body.add(cylinder(0.26, 0.42, 0.95, 8, 'barkDark', [0, 0, 0], 'cloth'));
  for (let ridgeIndex = 0; ridgeIndex < 8; ridgeIndex += 1) {
    const angle = (ridgeIndex / 8) * Math.PI * 2;
    const ridge = taperedBox(0.06, 0.1, 0.05, 0.07, 0.85, ridgeIndex % 2 ? 'barkMid' : 'barkDark',
      [Math.sin(angle) * 0.34, 0, Math.cos(angle) * 0.34], 'cloth');
    ridge.rotation.y = angle;
    body.add(ridge);
  }
  const seedCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), emissiveMaterial('corruptionGreen', 1.9));
  seedCore.position.set(0, 0.05, 0.36);
  body.add(seedCore);
  // Back branch spikes + moss clumps + hanging moss.
  for (let spikeIndex = 0; spikeIndex < 4; spikeIndex += 1) {
    const backSpike = spike(0.06, 0.5 - spikeIndex * 0.06, 'barkMid',
      [(spikeIndex % 2 ? 0.14 : -0.14), 0.42 - spikeIndex * 0.16, -0.3], 'cloth');
    backSpike.rotation.x = -0.8;
    body.add(backSpike);
  }
  [[-0.3, 0.36, 0.18], [0.32, -0.05, 0.2], [-0.26, -0.34, 0.24]].forEach(([mossX, mossY, mossZ]) => {
    body.add(ball(0.15, 0.1, 0.12, 'mossDark', [mossX, mossY, mossZ], 'cloth', 6, 4));
    body.add(cylinder(0.018, 0.035, 0.4, 4, 'forestGreenSickly', [mossX, mossY - 0.26, mossZ], 'cloth'));
  });

  const head = new THREE.Group();
  head.position.set(0, 0.68, 0.06);
  body.add(head);
  head.add(cylinder(0.2, 0.27, 0.42, 7, 'barkDark', [0, 0, 0], 'cloth'));
  head.add(ball(0.15, 0.18, 0.08, 'clothDark', [0, -0.02, 0.2], 'cloth', 7, 5));
  glowingEyes(head, 0.09, 0.1, 0.26, 'emeraldBright', 0.04);
  [-0.09, -0.03, 0.03, 0.09].forEach((toothX) => {
    const rootTooth = cone(0.025, 0.15, 4, 'bone', [toothX, -0.14, 0.27], 'matte');
    rootTooth.rotation.x = Math.PI;
    head.add(rootTooth);
  });
  // Twig crown.
  for (let twigIndex = 0; twigIndex < 5; twigIndex += 1) {
    const angle = (twigIndex / 5) * Math.PI * 2;
    const twig = cylinder(0.012, 0.035, 0.55, 4, 'barkMid',
      [Math.sin(angle) * 0.16, 0.42, Math.cos(angle) * 0.16], 'cloth');
    twig.rotation.z = Math.sin(angle) * 0.65;
    twig.rotation.x = -Math.cos(angle) * 0.65;
    head.add(twig);
  }

  // Over-long branch arms with root-claw fingers.
  const elbows: THREE.Group[] = [];
  const makeArm = (sideSign: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.34 * sideSign, 0.38, 0);
    shoulder.add(limb(0.1, 0.07, 0.62, 'barkDark', [0.08 * sideSign, -0.3, 0], 'cloth'));
    const elbow = new THREE.Group();
    elbow.position.set(0.12 * sideSign, -0.6, 0.02);
    elbow.add(limb(0.065, 0.045, 0.58, 'barkMid', [0.02 * sideSign, -0.26, 0.02], 'cloth'));
    for (let fingerIndex = 0; fingerIndex < 3; fingerIndex += 1) {
      const finger = cone(0.028, 0.3, 4, 'barkDark',
        [(0.02 + (fingerIndex - 1) * 0.07) * sideSign, -0.66, 0.06], 'cloth');
      finger.rotation.x = Math.PI - 0.3;
      elbow.add(finger);
    }
    shoulder.add(elbow);
    elbows.push(elbow);
    shoulder.rotation.z = 0.34 * sideSign;
    body.add(shoulder);
    return shoulder;
  };
  const armLeft = makeArm(-1);
  const armRight = makeArm(1);

  // Root legs ending in splayed root toes.
  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  [-1, 1].forEach((sideSign) => {
    const hip = new THREE.Group();
    hip.position.set(0.2 * sideSign, -0.46, 0);
    hip.add(limb(0.13, 0.09, 0.44, 'barkDark', [0, -0.2, 0], 'cloth'));
    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    knee.add(limb(0.085, 0.06, 0.4, 'barkMid', [0, -0.16, 0], 'cloth'));
    [-0.09, 0, 0.09].forEach((toeX) => {
      const toe = cone(0.035, 0.3, 4, 'barkDark', [toeX, -0.4, 0.12], 'cloth');
      toe.rotation.x = 1.25;
      knee.add(toe);
    });
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
    knees.push(knee);
  });

  return finalizeRig({ group, body, head, armLeft, armRight, legs, knees, elbows, heightMeters: 1.95 });
}

// Boss rig parts (bosses.ts) -> full creature rig with hit-flash.
function wrapBossParts(parts: BossRigParts): CreatureRig {
  return finalizeRig({ ...parts });
}

// --- Factories by model key (data/enemies.ts + data/bosses.ts) -------

export function createCreatureModel(modelKey: string): CreatureRig {
  switch (modelKey) {
    case 'enemy-wolf':
      return createWolf();
    case 'boss-kiba':
      return createWolf({ alpha: true });
    case 'enemy-oni-imp':
      return createOni();
    case 'boss-goro':
      return createOni({ bell: true });
    case 'boss-gantetsu':
      return createOni({ bramble: true, chief: true });
    case 'enemy-bandit':
      return createBandit();
    case 'boss-daigo':
      return createBandit({ lord: true });
    case 'enemy-ghoul':
      return createGhoul();
    case 'boss-hina':
      return createHina();
    case 'enemy-wolf-pup-swarm':
      return createWolfPupSwarm();
    case 'boss-mother-of-fangs':
      return createWolf({ mother: true });
    case 'enemy-thorn-hound':
      return createWolf({ thorn: true });
    case 'enemy-marsh-spitter':
      return createMarshSpitter();
    case 'enemy-ashigaru':
      return createAshigaru();
    case 'enemy-tower-archer':
      return createAshigaru({ archer: true });
    case 'enemy-lantern-wisp':
      return createLanternWisp();
    case 'enemy-shrine-acolyte':
      return createShrineAcolyte();
    case 'enemy-oni-brute':
      return createOni({ brute: true });
    case 'enemy-root-spawn':
      return createRootSpawn();
    case 'enemy-cellar-spiderling':
      return wrapBossParts(createSpiderParts());
    case 'boss-bell-warden':
      return wrapBossParts(createBellWarden());
    case 'boss-white-stag':
      return wrapBossParts(createWhiteStag());
    case 'boss-widow':
      return wrapBossParts(createWidowOfTheCellar());
    case 'boss-elderroot': {
      const elderrootGroup = createElderroot();
      const body = new THREE.Group();
      body.add(elderrootGroup);
      const group = new THREE.Group();
      group.add(body);
      const emptyPivot = new THREE.Group();
      return finalizeRig({
        group,
        body,
        head: emptyPivot,
        armLeft: emptyPivot,
        armRight: emptyPivot,
        legs: [],
        heightMeters: 3.6,
      });
    }
    default:
      return createGhoul();
  }
}

// Thorn cage visual (Gantetsu / Elderroot buff): ring of root spikes.
export function createThornCage(radiusMeters: number): THREE.Group {
  const cage = new THREE.Group();
  const spikeCount = 9;
  for (let spikeIndex = 0; spikeIndex < spikeCount; spikeIndex += 1) {
    const angle = (spikeIndex / spikeCount) * Math.PI * 2;
    const thorn = spike(
      0.09,
      1.7,
      spikeIndex % 2 === 0 ? 'forestGreenSickly' : 'leatherDark',
      [Math.sin(angle) * radiusMeters, 0.8, Math.cos(angle) * radiusMeters],
      'matte',
    );
    thorn.rotation.z = -Math.sin(angle) * 0.32;
    thorn.rotation.x = Math.cos(angle) * 0.32;
    cage.add(thorn);
  }
  cage.add(torus(radiusMeters, 0.05, 'leatherDark', [0, 1.15, 0], 'cloth'));
  cage.children[cage.children.length - 1].rotation.x = Math.PI / 2;
  return cage;
}

