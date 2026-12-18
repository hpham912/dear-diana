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

// STARTING shield: dark kite shield (Option 2 sheet) — faceted
// blackened face, red slash mark, worn rim, tassel. Origin at grip,
// face +Z, pushed out so it clears forearm/torso.
export function createShieldBattered(): THREE.Group {
  const shield = new THREE.Group();
  shield.rotation.z = Math.PI / 2; // kite point down in grip
  const outline: Array<[number, number]> = [
    [-0.2, 0.34], [-0.07, 0.42], [0.1, 0.4], [0.22, 0.3],
    [0.24, 0.05], [0.17, -0.28], [0.02, -0.48], [-0.14, -0.3], [-0.22, -0.02],
  ];
  shield.add(plate(outline, 0.035, 'steelBlack', [0, 0, 0.09], 'metal'));
  const faceOutline = outline.map(([x, y]) => [x * 0.86, y * 0.88] as [number, number]);
  const face = plate(faceOutline, 0.025, 'ironDark', [0, 0.01, 0.115], 'metal');
  shield.add(face);
  // Facet planes: angled lighter/darker panels like hammered steel.
  const facetLeft = plate([[-0.16, 0.3], [-0.02, 0.36], [-0.03, -0.05], [-0.17, -0.12]],
    0.014, 'steelDark', [0, 0, 0.132], 'metal');
  facetLeft.rotation.y = 0.1;
  shield.add(facetLeft);
  const facetRight = plate([[0.03, 0.34], [0.18, 0.26], [0.19, -0.02], [0.04, -0.2]],
    0.014, 'steelBlack', [0, 0, 0.13], 'metal');
  facetRight.rotation.y = -0.12;
  shield.add(facetRight);
  // Red slash across the face (sheet mark).
  const slash = box(0.035, 0.52, 0.012, 'obiRed', [0.045, -0.02, 0.145], 'matte');
  slash.rotation.z = 0.62;
  shield.add(slash);
  const slashThin = box(0.014, 0.4, 0.012, 'obiRedDark', [0.1, -0.05, 0.145], 'matte');
  slashThin.rotation.z = 0.62;
  shield.add(slashThin);
  // Edge rivets + center ridge + grip + red tassel.
  outline.forEach(([x, y]) => {
    shield.add(ball(0.011, 0.011, 0.011, 'iron', [x * 0.92, y * 0.94, 0.132], 'metal', 5, 4));
  });
  shield.add(box(0.022, 0.72, 0.016, 'steelDark', [0, 0, 0.138], 'metal'));
  shield.add(box(0.05, 0.3, 0.04, 'leatherDark', [0, 0, 0.0], 'cloth'));
  shield.add(cylinder(0.012, 0.02, 0.11, 6, 'obiRed', [0.14, -0.42, 0.1], 'cloth'));
  shield.add(ball(0.02, 0.028, 0.02, 'obiRedDark', [0.14, -0.36, 0.1], 'cloth', 6, 5));
  return shield;
}
