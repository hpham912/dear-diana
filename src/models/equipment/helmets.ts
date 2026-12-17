import * as THREE from 'three';
import { ball, box, cone, cylinder, groupAt, plate, taperedBox, torus } from '../helpers';

// Helmets: origin at head center, built around the head (see hero.ts).
// Head is ~0.21 wide, top of skull at y +0.15, chin at y -0.16.

export function createHelmetCap(): THREE.Group {
  const helmet = new THREE.Group();
  helmet.add(ball(0.125, 0.11, 0.13, 'steel', [0, 0.07, -0.005], 'metal', 9, 6));
  const brim = cylinder(0.145, 0.155, 0.045, 10, 'steelDark', [0, 0.035, 0], 'metal');
  helmet.add(brim);
  helmet.add(box(0.04, 0.15, 0.025, 'steel', [0, -0.05, 0.125], 'metal')); // nose guard
  // Leather neck flap at the back.
  const flap = taperedBox(0.2, 0.24, 0.025, 0.025, 0.16, 'leatherDark', [0, -0.06, -0.12], 'cloth');
  flap.rotation.x = -0.2;
  helmet.add(flap);
  return helmet;
}

// Horned kabuto (endgame): blackened dome, flaring lamellar neck guard,
// menpo face mask, big curved horns, gold crescent between them.
export function createHelmetHorned(): THREE.Group {
  const helmet = new THREE.Group();
  // Dome with a central ridge.
  helmet.add(ball(0.135, 0.125, 0.145, 'steelBlack', [0, 0.075, -0.01], 'metal', 9, 6));
  const ridge = taperedBox(0.03, 0.045, 0.24, 0.26, 0.05, 'steelDark', [0, 0.185, -0.01], 'metal');
  helmet.add(ridge);
  const brim = cylinder(0.155, 0.175, 0.05, 11, 'steelDark', [0, 0.035, 0], 'metal');
  helmet.add(brim);
  const brimTrim = torus(0.168, 0.01, 'goldDull', [0, 0.012, 0], 'metal');
  brimTrim.rotation.x = Math.PI / 2;
  helmet.add(brimTrim);
  // Small front peak.
  const peak = plate(
    [
      [-0.09, 0],
      [0.09, 0],
      [0.05, 0.09],
      [-0.05, 0.09],
    ],
    0.018,
    'steelDark',
    [0, 0.045, 0.15],
    'metal',
  );
  peak.rotation.x = Math.PI / 2 - 0.25;
  helmet.add(peak);

  // Lamellar neck guard (shikoro): three flaring rows around sides/back.
  for (let rowIndex = 0; rowIndex < 3; rowIndex += 1) {
    const rowY = -0.02 - rowIndex * 0.075;
    const radiusX = 0.16 + rowIndex * 0.028;
    const radiusZ = 0.17 + rowIndex * 0.028;
    for (let panelIndex = 0; panelIndex < 7; panelIndex += 1) {
      const angle = Math.PI * 0.65 + (panelIndex / 6) * Math.PI * 1.7; // skip the face
      const panel = groupAt([Math.sin(angle) * radiusX, rowY, Math.cos(angle) * radiusZ]);
      panel.rotation.y = angle;
      panel.rotation.x = 0.28 + rowIndex * 0.1;
      panel.add(
        taperedBox(0.13, 0.145, 0.024, 0.028, 0.085, rowIndex % 2 === 0 ? 'steelBlack' : 'steelDark', [0, 0, 0], 'metal'),
      );
      helmet.add(panel);
    }
  }

  // Menpo: grim face mask over nose/mouth/chin, eyes left in shadow.
  const menpo = plate(
    [
      [-0.085, 0.02],
      [0.085, 0.02],
      [0.07, -0.1],
      [0.03, -0.16],
      [-0.03, -0.16],
      [-0.07, -0.1],
    ],
    0.03,
    'steelBlack',
    [0, -0.045, 0.095],
    'metal',
  );
  menpo.rotation.x = 0.1;
  helmet.add(menpo);
  helmet.add(box(0.09, 0.018, 0.02, 'steelDark', [0, -0.115, 0.125], 'metal')); // mouth slit bar
  [-1, 1].forEach((sideSign) => {
    const cheekWing = taperedBox(0.03, 0.05, 0.1, 0.12, 0.14, 'steelDark', [
      0.1 * sideSign,
      -0.05,
      0.045,
    ], 'metal');
    cheekWing.rotation.y = 0.4 * sideSign;
    helmet.add(cheekWing);
  });

  // Big curved horns sweeping up and out from the dome sides.
  [-1, 1].forEach((sideSign) => {
    const horn = groupAt([0.12 * sideSign, 0.1, -0.01]);
    const hornSegments: Array<[number, number, number, number]> = [
      // [x, y, length, tiltZ]
      [0.03, 0.07, 0.2, -0.55],
      [0.1, 0.2, 0.18, -0.32],
      [0.15, 0.34, 0.16, -0.1],
    ];
    hornSegments.forEach(([segmentX, segmentY, segmentLength, segmentTilt], segmentIndex) => {
      const segment = cone(
        0.04 - segmentIndex * 0.01,
        segmentLength + 0.05,
        6,
        'steelDark',
        [segmentX * sideSign, segmentY, 0],
        'matte',
      );
      segment.rotation.z = segmentTilt * sideSign;
      horn.add(segment);
    });
    helmet.add(horn);
  });

  // Gold crescent crest between the horns.
  const crescent = torus(0.085, 0.016, 'goldBright', [0, 0.24, 0.06], 'polished', Math.PI * 1.25);
  crescent.rotation.z = Math.PI * 0.87;
  helmet.add(crescent);
  helmet.add(cylinder(0.016, 0.02, 0.07, 6, 'goldDull', [0, 0.17, 0.06], 'metal'));
  return helmet;
}
