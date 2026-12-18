import * as THREE from 'three';
import { ball, box, cone, cylinder, limb, plate, taperedBox, torus } from '../helpers';
import type { PaletteKey } from '../materials';

// Modular armor pieces beyond chest/head/back: pants, boots, gloves,
// hat. Standard ARPG structure (Hoang): base Renjiro first, every
// armor piece separate and equipable; unequip reveals the base body.
//
// Limb pieces cannot hang off one attach point — each leg/arm moves
// on its own joint. They declare `userData.attachParts` mapping hero
// joint names to sub-models; HeroRig.equip distributes them onto the
// joints (and removes them on unequip), so pieces animate with the
// limbs instead of floating at the hips.

export type HeroJointName =
  | 'hipRight' | 'hipLeft' | 'kneeRight' | 'kneeLeft'
  | 'ankleRight' | 'ankleLeft' | 'elbowRight' | 'elbowLeft';

function limbPiece(parts: Partial<Record<HeroJointName, THREE.Object3D>>): THREE.Group {
  const group = new THREE.Group();
  group.userData.attachParts = parts;
  return group;
}

// --- Hat (head slot): wide straw kasa, worn over the ponytail. ---
export function createHatKasa(): THREE.Group {
  const hat = new THREE.Group();
  const brim = cone(0.34, 0.13, 18, 'thatch', [0, 0.16, 0], 'cloth');
  hat.add(brim);
  const brimEdge = torus(0.335, 0.012, 'thatchDark', [0, 0.098, 0], 'cloth');
  brimEdge.rotation.x = Math.PI / 2;
  hat.add(brimEdge);
  hat.add(ball(0.11, 0.07, 0.115, 'thatchDark', [0, 0.17, 0], 'cloth', 12, 8));
  // Chin cord.
  [-1, 1].forEach((sideSign) => {
    const cord = cylinder(0.006, 0.006, 0.24, 5, 'cordRed', [0.1 * sideSign, -0.02, 0.05], 'cloth');
    cord.rotation.z = 0.18 * sideSign;
    hat.add(cord);
  });
  return hat;
}

// --- Pants (legs slot) ---
// Thigh piece rides the hip joint, shin piece rides the knee joint,
// both slightly wider than the base baggy pants so they layer clean.
function pantsLeg(
  clothKey: PaletteKey,
  panelKey: PaletteKey | null,
  lacingKey: PaletteKey,
): { thigh: THREE.Group; shin: THREE.Group } {
  const thigh = new THREE.Group();
  // Wider than the base5 hakama (half-width 0.19) so pants layer over
  // it cleanly; elliptical to match the hakama cross-section.
  const thighCloth = limb(0.198, 0.178, 0.62, clothKey, [0, -0.27, 0], 'cloth', 0.22, true);
  thighCloth.scale.z = 0.66;
  thigh.add(thighCloth);
  if (panelKey) {
    // Lamellar thigh guards (haidate): three rows down the front.
    for (let rowIndex = 0; rowIndex < 3; rowIndex += 1) {
      const row = plate(
        [[-0.1, 0.055], [0.1, 0.055], [0.09, -0.055], [-0.09, -0.055]],
        0.024, rowIndex % 2 ? panelKey : 'steelDark',
        [0, -0.14 - rowIndex * 0.13, 0.138 - rowIndex * 0.012], 'metal',
      );
      row.rotation.x = 0.1;
      thigh.add(row);
      thigh.add(box(0.19, 0.01, 0.01, lacingKey, [0, -0.19 - rowIndex * 0.13, 0.15 - rowIndex * 0.012], 'cloth'));
    }
  }
  const shin = new THREE.Group();
  const shinCloth = limb(0.196, 0.186, 0.54, clothKey, [0, -0.22, 0], 'cloth', 0.18, true);
  shinCloth.scale.z = 0.66;
  shin.add(shinCloth);
  const cuff = cylinder(0.19, 0.196, 0.1, 20, clothKey === 'clothBlack' ? 'heroClothDark' : 'clothDark', [0, -0.42, 0], 'cloth', true);
  cuff.scale.z = 0.66;
  shin.add(cuff);
  return { thigh, shin };
}

function createPants(clothKey: PaletteKey, panelKey: PaletteKey | null, lacingKey: PaletteKey): THREE.Group {
  const right = pantsLeg(clothKey, panelKey, lacingKey);
  const left = pantsLeg(clothKey, panelKey, lacingKey);
  return limbPiece({
    hipRight: right.thigh, kneeRight: right.shin,
    hipLeft: left.thigh, kneeLeft: left.shin,
  });
}

export function createPantsHakamaWorn(): THREE.Group {
  return createPants('clothBlack', null, 'cordRed');
}

export function createPantsHakama(): THREE.Group {
  return createPants('heroCloth', null, 'cordRed');
}

export function createPantsLamellar(): THREE.Group {
  return createPants('clothBlack', 'steelBlack', 'cordRed');
}

// --- Boots (boots slot): shin guard rides the knee, boot the ankle. ---
function bootLeg(plateKey: PaletteKey, bootKey: PaletteKey, worn: boolean): { shin: THREE.Group; foot: THREE.Group } {
  const shin = new THREE.Group();
  // Greave: shaped plate down the front of the shin + side wings.
  shin.add(plate(
    [[-0.052, 0.2], [0.052, 0.2], [0.044, -0.16], [0.024, -0.25], [-0.024, -0.25], [-0.044, -0.16]],
    0.028, plateKey, [0, -0.22, 0.128], worn ? 'matte' : 'metal',
  ));
  shin.add(box(0.34, 0.038, 0.23, 'leatherDark', [0, -0.4, 0], 'cloth'));
  shin.add(box(0.33, 0.032, 0.22, 'leatherBrown', [0, -0.45, 0], 'cloth'));
  if (!worn) {
    shin.add(ball(0.075, 0.068, 0.06, plateKey, [0, 0.0, 0.1], 'metal')); // knee cop
  }
  const foot = new THREE.Group();
  const toe = plate(
    [[-0.13, 0], [0.1, 0], [0.18, 0.035], [0.05, 0.095], [-0.08, 0.115], [-0.13, 0.07]],
    0.11, bootKey, [0, -0.075, 0.02], 'cloth',
  );
  toe.rotation.y = Math.PI / 2;
  foot.add(toe);
  foot.add(taperedBox(0.115, 0.125, 0.14, 0.15, 0.11, bootKey, [0, -0.03, -0.01], 'cloth'));
  if (!worn) {
    foot.add(plate(
      [[-0.05, 0.05], [0.05, 0.05], [0.035, -0.04], [-0.035, -0.04]],
      0.02, plateKey, [0, -0.045, 0.1], 'metal',
    ));
  }
  return { shin, foot };
}

function createBoots(plateKey: PaletteKey, bootKey: PaletteKey, worn: boolean): THREE.Group {
  const right = bootLeg(plateKey, bootKey, worn);
  const left = bootLeg(plateKey, bootKey, worn);
  return limbPiece({
    kneeRight: right.shin, ankleRight: right.foot,
    kneeLeft: left.shin, ankleLeft: left.foot,
  });
}

export function createBootsWrappedWorn(): THREE.Group {
  return createBoots('ironDark', 'leatherDark', true);
}

export function createBootsGreaves(): THREE.Group {
  return createBoots('steelBlack', 'leatherDark', false);
}

// --- Gloves (gloves slot): forearm guard rides the elbow joint. ---
function gloveArm(plateKey: PaletteKey, wrapKey: PaletteKey, worn: boolean): THREE.Group {
  const arm = new THREE.Group();
  arm.add(plate(
    [[-0.058, 0.16], [0.058, 0.16], [0.048, -0.14], [0.02, -0.18], [-0.02, -0.18], [-0.048, -0.14]],
    0.03, plateKey, [0, -0.17, 0.066], worn ? 'cloth' : 'metal',
  ));
  [-0.07, -0.16, -0.25].forEach((bandY, bandIndex) => {
    const band = cylinder(0.082 - bandIndex * 0.007, 0.086 - bandIndex * 0.007, 0.058, 18,
      worn ? wrapKey : (bandIndex % 2 ? 'steelBlack' : 'ironDark'), [0, bandY, 0], worn ? 'cloth' : 'metal', true);
    band.scale.z = 0.88;
    arm.add(band);
  });
  // Hand wrap over the palm/back of hand; fingers stay base skin.
  const handWrap = ball(0.05, 0.062, 0.052, wrapKey, [0, -0.385, -0.008], 'cloth', 9, 7);
  arm.add(handWrap);
  arm.add(box(0.1, 0.03, 0.1, wrapKey, [0, -0.33, 0], 'cloth'));
  return arm;
}

function createGloves(plateKey: PaletteKey, wrapKey: PaletteKey, worn: boolean): THREE.Group {
  return limbPiece({
    elbowRight: gloveArm(plateKey, wrapKey, worn),
    elbowLeft: gloveArm(plateKey, wrapKey, worn),
  });
}

export function createGlovesWrapsWorn(): THREE.Group {
  return createGloves('leatherBrown', 'clothFaded', true);
}

export function createGlovesKote(): THREE.Group {
  return createGloves('steelBlack', 'leatherDark', false);
}

