import * as THREE from 'three';
import { ball, box, cylinder, plate, torus } from '../helpers';

// Shields: origin at the grip, face points +Z (see hero.ts conventions).

// The concept shield: round, deep-green face, steel rim, silver wing
// crest sweeping out from a domed boss.
export function createShieldRound(): THREE.Group {
  const shield = new THREE.Group();
  // Slightly domed disc: stacked cylinders stepping outward.
  const backDisc = cylinder(0.355, 0.355, 0.03, 18, 'steelDark', [0, 0, 0.02], 'metal');
  backDisc.rotation.x = Math.PI / 2;
  shield.add(backDisc);
  const face = cylinder(0.335, 0.345, 0.035, 18, 'emeraldDeep', [0, 0, 0.045], 'matte');
  face.rotation.x = Math.PI / 2;
  shield.add(face);
  const faceInner = cylinder(0.27, 0.3, 0.03, 18, 'emerald', [0, 0, 0.06], 'matte');
  faceInner.rotation.x = Math.PI / 2;
  shield.add(faceInner);
  // Steel rim + rivets around it.
  const rim = torus(0.352, 0.022, 'steel', [0, 0, 0.045], 'metal');
  shield.add(rim);
  for (let rivetIndex = 0; rivetIndex < 12; rivetIndex += 1) {
    const angle = (rivetIndex / 12) * Math.PI * 2;
    shield.add(
      ball(0.013, 0.013, 0.013, 'silver', [
        Math.cos(angle) * 0.352,
        Math.sin(angle) * 0.352,
        0.062,
      ], 'polished', 5, 4),
    );
  }
  // Silver wing crest: two swept wing plates either side of the boss,
  // each with two feather grooves.
  [-1, 1].forEach((sideSign) => {
    const wing = plate(
      [
        [0, 0.1],
        [0.13, 0.13],
        [0.27, 0.05],
        [0.29, -0.01],
        [0.16, -0.03],
        [0.24, -0.1],
        [0.1, -0.09],
        [0.02, -0.13],
        [0, -0.05],
      ],
      0.016,
      'steelLight',
      [0.04 * sideSign, 0.02, 0.082],
      'polished',
    );
    wing.scale.set(sideSign * 0.82, 0.82, 1);
    shield.add(wing);
    [0.045, -0.015].forEach((grooveY) => {
      const groove = box(0.17, 0.012, 0.008, 'emeraldDeep', [
        0.16 * sideSign,
        grooveY,
        0.094,
      ], 'matte');
      groove.rotation.z = -0.12 * sideSign;
      shield.add(groove);
    });
  });

  // Detail pass 2: layered individual feathers over the wing plates,
  // engraved ring grooves, boss collar rings, battle dents (dark ticks).
  [-1, 1].forEach((sideSign) => {
    for (let featherIndex = 0; featherIndex < 4; featherIndex += 1) {
      const feather = plate(
        [[0, 0.026], [0.13 - featherIndex * 0.018, 0.036 - featherIndex * 0.032],
         [0.155 - featherIndex * 0.02, 0.0 - featherIndex * 0.034], [0.018, -0.024]],
        0.012, featherIndex % 2 ? 'steel' : 'steelLight',
        [0.045 * sideSign, 0.085 - featherIndex * 0.018, 0.098 + featherIndex * 0.002], 'polished',
      );
      feather.scale.x = sideSign;
      feather.rotation.z = -0.1 * sideSign;
      shield.add(feather);
      const featherGroove = box(0.13 - featherIndex * 0.018, 0.008, 0.007, 'emeraldDeep',
        [0.135 * sideSign, 0.07 - featherIndex * 0.038, 0.108], 'matte');
      featherGroove.rotation.z = -0.16 * sideSign;
      shield.add(featherGroove);
    }
  });
  [0.31, 0.24].forEach((ringRadius) => {
    shield.add(torus(ringRadius, 0.007, 'steelDark', [0, 0, 0.078], 'metal'));
  });
  shield.add(torus(0.1, 0.014, 'silver', [0, 0, 0.1], 'polished'));
  shield.add(torus(0.062, 0.01, 'goldDull', [0, 0, 0.118], 'metal'));
  [[-0.2, 0.18], [0.23, -0.14], [-0.12, -0.24]].forEach(([dentX, dentY]) => {
    const dent = box(0.05, 0.01, 0.008, 'steelBlack', [dentX, dentY, 0.082], 'metal');
    dent.rotation.z = dentX * 2.2;
    shield.add(dent);
  });
  // Central spear crest above the boss.
  const spear = plate(
    [
      [-0.02, 0],
      [0, 0.17],
      [0.02, 0],
      [0.012, -0.06],
      [-0.012, -0.06],
    ],
    0.016,
    'silver',
    [0, 0.14, 0.082],
    'polished',
  );
  shield.add(spear);
  // Domed boss + grip bar behind.
  shield.add(ball(0.085, 0.085, 0.06, 'steelDark', [0, 0, 0.085], 'metal', 9, 7));
  shield.add(ball(0.04, 0.04, 0.035, 'steelLight', [0, 0, 0.125], 'polished', 7, 5));
  shield.add(box(0.05, 0.3, 0.04, 'leatherDark', [0, 0, -0.02], 'cloth'));
  return shield;
}

export function createShieldWood(): THREE.Group {
  const shield = new THREE.Group();
  const disc = cylinder(0.34, 0.34, 0.045, 14, 'wood', [0, 0, 0.04], 'cloth');
  disc.rotation.x = Math.PI / 2;
  shield.add(disc);
  const rim = torus(0.34, 0.02, 'ironDark', [0, 0, 0.04], 'metal');
  shield.add(rim);
  shield.add(ball(0.09, 0.09, 0.055, 'iron', [0, 0, 0.07], 'metal', 8, 6));
  // Plank seams + cross brace.
  [-0.17, 0, 0.17].forEach((seamX) => {
    shield.add(box(0.025, 0.6, 0.012, 'woodDark', [seamX, 0, 0.068], 'cloth'));
  });
  shield.add(box(0.56, 0.07, 0.015, 'woodDark', [0, 0, 0.07], 'cloth'));
  return shield;
}

export function createShieldTower(): THREE.Group {
  const shield = new THREE.Group();
  const body = plate(
    [
      [-0.27, 0.48],
      [0.27, 0.48],
      [0.29, 0.1],
      [0.24, -0.42],
      [0, -0.56],
      [-0.24, -0.42],
      [-0.29, 0.1],
    ],
    0.045,
    'steelBlack',
    [0, -0.02, 0.05],
    'metal',
  );
  shield.add(body);
  const facePlate = plate(
    [
      [-0.22, 0.42],
      [0.22, 0.42],
      [0.24, 0.08],
      [0.19, -0.36],
      [0, -0.48],
      [-0.19, -0.36],
      [-0.24, 0.08],
    ],
    0.03,
    'steelDark',
    [0, -0.02, 0.08],
    'metal',
  );
  shield.add(facePlate);
  // Faded red cross emblem + boss.
  shield.add(box(0.07, 0.5, 0.015, 'bloodRed', [0, -0.02, 0.1], 'matte'));
  shield.add(box(0.26, 0.07, 0.015, 'bloodRed', [0, 0.12, 0.1], 'matte'));
  shield.add(ball(0.07, 0.07, 0.05, 'steel', [0, -0.02, 0.1], 'metal', 8, 6));
  return shield;
}

// STARTING shield (lowest tier): battered round shield — dull wood
// planks, rusted rim, dents, a crack and a rope repair. No crest.
export function createShieldBattered(): THREE.Group {
  const shield = new THREE.Group();
  const backDisc = cylinder(0.345, 0.345, 0.03, 16, 'woodDark', [0, 0, 0.02], 'cloth');
  backDisc.rotation.x = Math.PI / 2;
  shield.add(backDisc);
  const face = cylinder(0.325, 0.335, 0.035, 16, 'wood', [0, 0, 0.045], 'cloth');
  face.rotation.x = Math.PI / 2;
  shield.add(face);
  const rim = torus(0.34, 0.02, 'rustBrown', [0, 0, 0.045], 'metal');
  shield.add(rim);
  // Plank seams, one plank replaced with paler wood.
  [-0.2, -0.07, 0.07, 0.2].forEach((seamX) => {
    shield.add(box(0.02, 0.58, 0.012, 'woodDark', [seamX, 0, 0.068], 'cloth'));
  });
  shield.add(box(0.12, 0.52, 0.014, 'thatch', [0.14, -0.02, 0.066], 'cloth'));
  // Dented iron boss, off-center from a bad repair.
  shield.add(ball(0.08, 0.08, 0.055, 'ironDark', [0.015, -0.01, 0.075], 'metal', 8, 6));
  shield.add(ball(0.035, 0.03, 0.02, 'rustOrange', [0.05, 0.03, 0.105], 'matte', 6, 5));
  // Crack running from the boss to the rim + rope lashing across it.
  const crack = box(0.018, 0.3, 0.012, 'steelBlack', [-0.09, 0.16, 0.07], 'matte');
  crack.rotation.z = 0.45;
  shield.add(crack);
  [-0.05, 0.02, 0.09].forEach((lashY) => {
    const lashing = box(0.16, 0.025, 0.016, 'clothFaded', [-0.1, 0.16 + lashY, 0.074], 'cloth');
    lashing.rotation.z = -0.45;
    shield.add(lashing);
  });
  [[-0.22, -0.15], [0.24, 0.18], [0.1, -0.26]].forEach(([dentX, dentY]) => {
    shield.add(ball(0.045, 0.035, 0.014, 'woodDark', [dentX, dentY, 0.066], 'cloth', 6, 5));
  });
  shield.add(box(0.05, 0.3, 0.04, 'leatherDark', [0, 0, -0.02], 'cloth'));
  return shield;
}
