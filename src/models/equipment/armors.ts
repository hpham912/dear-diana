import * as THREE from 'three';
import { ball, box, cylinder, groupAt, plate, taperedBox, torus } from '../helpers';
import type { PaletteKey } from '../materials';

// Armor: origin at chest center (see hero.ts). Shoulders at y +0.16,
// waist at y -0.30. Armor is layered shaped plates over the body —
// breastplate shell, lamellar sode + skirt rows, obi sash — never a
// single box torso.

interface LamellarStyle {
  plateKey: PaletteKey;
  plateAltKey: PaletteKey;
  lacingKey: PaletteKey;
}

// One lamellar row: overlapping small plates around the waist, flaring
// outward, with lacing cords down each plate. Front center stays split
// so the legs can move.
function lamellarSkirtRow(
  rowY: number,
  radiusX: number,
  radiusZ: number,
  style: LamellarStyle,
): THREE.Group {
  const row = new THREE.Group();
  const panelCount = 10;
  for (let panelIndex = 0; panelIndex < panelCount; panelIndex += 1) {
    const angle = (panelIndex / panelCount) * Math.PI * 2;
    // Skip the front-center panel (angle near +Z) for the leg split.
    const normalizedAngle = Math.atan2(Math.sin(angle), Math.cos(angle));
    if (Math.abs(normalizedAngle) < 0.32) {
      continue;
    }
    const panelX = Math.sin(angle) * radiusX;
    const panelZ = Math.cos(angle) * radiusZ;
    const panel = groupAt([panelX, rowY, panelZ]);
    panel.rotation.y = angle;
    panel.rotation.x = 0.16; // flare outward at the bottom
    const plateKey = panelIndex % 2 === 0 ? style.plateKey : style.plateAltKey;
    // Detail pass 2: three individual small plates per panel with gaps,
    // vertical lacing cords through each plate + horizontal top cord.
    [-0.052, 0, 0.052].forEach((plateX, plateIndex) => {
      panel.add(taperedBox(0.052, 0.056, 0.028, 0.032, 0.145,
        plateIndex === 1 ? style.plateAltKey : plateKey, [plateX, 0, 0], 'metal'));
      panel.add(box(0.0045, 0.13, 0.006, style.lacingKey, [plateX, 0, 0.018], 'cloth'));
      panel.add(ball(0.007, 0.007, 0.007, style.lacingKey, [plateX, 0.058, 0.022], 'cloth', 4, 3));
    });
    panel.add(box(0.15, 0.007, 0.006, style.lacingKey, [0, 0.055, 0.018], 'cloth'));
    panel.add(box(0.15, 0.006, 0.006, style.lacingKey, [0, -0.06, 0.018], 'cloth'));
    row.add(panel);
  }
  return row;
}

function lamellarSkirt(style: LamellarStyle, rowCount = 4): THREE.Group {
  const skirt = new THREE.Group();
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    skirt.add(
      lamellarSkirtRow(
        -0.34 - rowIndex * 0.125,
        0.235 + rowIndex * 0.022,
        0.185 + rowIndex * 0.02,
        style,
      ),
    );
  }
  // Dark mail/cloth underlayer showing through the front split.
  skirt.add(taperedBox(0.3, 0.38, 0.24, 0.3, 0.5, 'clothDark', [0, -0.52, -0.01], 'cloth'));
  return skirt;
}

// Sode: layered lamellar shoulder guards hanging over the upper arm.
function sode(sideSign: number, style: LamellarStyle, scale = 1): THREE.Group {
  const guard = groupAt([0.335 * sideSign, 0.2, 0]);
  // Shoulder cap dome.
  guard.add(ball(0.13 * scale, 0.085 * scale, 0.145 * scale, style.plateKey, [0, 0.03, 0], 'metal'));
  guard.add(torus(0.125 * scale, 0.014, style.lacingKey, [0, 0.005, 0], 'cloth')).children;
  const capTrim = guard.children[guard.children.length - 1] as THREE.Mesh;
  capTrim.rotation.x = Math.PI / 2;
  capTrim.scale.set(1, 1.12, 1);
  // Four hanging lamellar rows, each wider and further out.
  for (let rowIndex = 0; rowIndex < 4; rowIndex += 1) {
    const rowY = -0.05 - rowIndex * 0.105 * scale;
    const rowOut = (0.015 + rowIndex * 0.02) * sideSign;
    const rowWidth = (0.3 + rowIndex * 0.025) * scale;
    const row = groupAt([rowOut, rowY, 0]);
    row.rotation.z = -0.1 * sideSign;
    // Three plates across (front / side / back) so it wraps the arm.
    [-1, 0, 1].forEach((acrossIndex) => {
      const plateMesh = taperedBox(
        0.028,
        0.032,
        rowWidth / 3,
        rowWidth / 3 + 0.012,
        0.11 * scale,
        acrossIndex === 0 ? style.plateKey : style.plateAltKey,
        [0, 0, (acrossIndex * rowWidth) / 3],
        'metal',
      );
      row.add(plateMesh);
    });
    // Lacing cords hanging down the sode row face + bottom trim.
    [-0.09, 0, 0.09].forEach((cordZ) => {
      row.add(box(0.005, 0.1 * scale, 0.007, style.lacingKey, [0.02 * sideSign, 0, cordZ * scale], 'cloth'));
    });
    row.add(box(0.012, 0.014, rowWidth, style.lacingKey, [0.018 * sideSign, -0.052 * scale, 0], 'cloth'));
    guard.add(row);
  }
  return guard;
}

// Shaped European breastplate: tapered shell + proud front plate with
// central ridge, pec shaping, gorget, trim and rivets.
function breastplate(
  shellKey: PaletteKey,
  frontKey: PaletteKey,
  trimKey: PaletteKey,
  bulk = 1,
  worn = false,
): THREE.Group {
  // Worn starting gear: no polished silver, no crest gem — dull iron,
  // rust blooms, scratches and dents over the same shaped shell.
  const ridgeKey: PaletteKey = worn ? 'iron' : 'silver';
  const crestKey: PaletteKey = worn ? 'ironDark' : 'silver';
  const featherKey: PaletteKey = worn ? 'iron' : 'steelLight';
  const chest = new THREE.Group();
  chest.add(
    taperedBox(0.5 * bulk, 0.37 * bulk, 0.31, 0.25, 0.48, shellKey, [0, 0.02, 0], 'metal'),
  );
  // Front plate silhouette: wide chest, pointed lower plackart.
  const front = plate(
    [
      [-0.21 * bulk, 0.24],
      [-0.1 * bulk, 0.285],
      [0.1 * bulk, 0.285],
      [0.21 * bulk, 0.24],
      [0.2 * bulk, 0.02],
      [0.15 * bulk, -0.18],
      [0, -0.27],
      [-0.15 * bulk, -0.18],
      [-0.2 * bulk, 0.02],
    ],
    0.035,
    frontKey,
    [0, 0.02, 0.148],
    'metal',
  );
  chest.add(front);
  // Central ridge running down the sternum.
  const ridge = taperedBox(0.03, 0.018, 0.04, 0.028, 0.46, ridgeKey, [0, 0.03, 0.172], worn ? 'metal' : 'polished');
  chest.add(ridge);
  // Angled pec plates either side of the ridge.
  [-1, 1].forEach((sideSign) => {
    // Fauld lames below the plackart.
    chest.add(
      taperedBox(0.2 * bulk, 0.22 * bulk, 0.03, 0.035, 0.07, frontKey, [
        0.11 * sideSign,
        -0.24,
        0.125,
      ], 'metal'),
    );
  });
  // Horizontal lame lines across the lower breastplate.
  [-0.08, -0.16].forEach((lameY) => {
    chest.add(box(0.34 * bulk, 0.014, 0.012, shellKey, [0, lameY, 0.168], 'metal'));
  });
  // Gorget: steel collar ring at the neck.
  const gorget = cylinder(0.115, 0.16, 0.09, 9, frontKey, [0, 0.29, 0], 'metal');
  chest.add(gorget);
  const gorgetTrim = torus(0.118, 0.012, trimKey, [0, 0.335, 0], 'metal');
  gorgetTrim.rotation.x = Math.PI / 2;
  chest.add(gorgetTrim);
  // Trim lines + rivets down the front edges.
  [-1, 1].forEach((sideSign) => {
    const trimLine = box(0.016, 0.4, 0.012, trimKey, [0.185 * bulk * sideSign, 0.02, 0.16], 'metal');
    trimLine.rotation.z = 0.06 * sideSign;
    chest.add(trimLine);
    for (let rivetIndex = 0; rivetIndex < 4; rivetIndex += 1) {
      chest.add(
        ball(0.011, 0.011, 0.011, ridgeKey, [
          0.165 * bulk * sideSign,
          0.18 - rivetIndex * 0.12,
          0.172,
        ], 'polished', 5, 4),
      );
    }
  });
  // Wing crest engraving (mock): silver center diamond + swept feather
  // plates each side, inset dark groove lines between feathers.
  const crestDiamond = plate(
    [[0, 0.09], [0.045, 0], [0, -0.11], [-0.045, 0]],
    0.02, crestKey, [0, 0.1, 0.185], worn ? 'metal' : 'polished',
  );
  chest.add(crestDiamond);
  if (!worn) {
    chest.add(ball(0.02, 0.02, 0.016, 'emeraldBright', [0, 0.1, 0.2], 'polished', 6, 5));
  }
  [-1, 1].forEach((sideSign) => {
    for (let featherIndex = 0; featherIndex < 3; featherIndex += 1) {
      const feather = plate(
        [
          [0, 0.035],
          [0.13 - featherIndex * 0.02, 0.055 - featherIndex * 0.045],
          [0.16 - featherIndex * 0.025, 0.01 - featherIndex * 0.05],
          [0.02, -0.025],
        ],
        0.016, featherIndex === 0 ? crestKey : featherKey,
        [0.035 * sideSign, 0.13 - featherIndex * 0.02, 0.182],
        'polished',
      );
      feather.scale.x = sideSign;
      feather.rotation.z = -0.12 * sideSign;
      chest.add(feather);
    }
    // Engraved inset arcs sweeping under the pec.
    for (let arcIndex = 0; arcIndex < 2; arcIndex += 1) {
      const arc = box(0.15, 0.01, 0.008, shellKey, [0.11 * sideSign, -0.02 - arcIndex * 0.045, 0.176], 'metal');
      arc.rotation.z = 0.35 * sideSign;
      chest.add(arc);
    }
    // Angled pec plate over the front shell.
    const pec = taperedBox(0.17 * bulk, 0.19 * bulk, 0.03, 0.035, 0.2, frontKey, [0.105 * sideSign, 0.15, 0.16], 'metal');
    pec.rotation.y = -0.18 * sideSign;
    pec.rotation.z = 0.08 * sideSign;
    chest.add(pec);
  });

  // Detail pass 2 — curvature so it stops reading as a slab: domed pec
  // shells, angled side panels wrapping the ribs, curved abdominal
  // lames, deeper engraved grooves, extra wing feathers, edge trim.
  [-1, 1].forEach((sideSign) => {
    const pecDome = ball(0.15 * bulk, 0.085, 0.02, frontKey, [0.105 * bulk * sideSign, 0.15, 0.145], 'metal', 9, 7);
    pecDome.rotation.y = -0.22 * sideSign;
    chest.add(pecDome);
    const ribPanel = taperedBox(0.09, 0.11, 0.03, 0.035, 0.4, shellKey, [0.215 * bulk * sideSign, 0.02, 0.1], 'metal');
    ribPanel.rotation.y = -0.65 * sideSign;
    chest.add(ribPanel);
    // Engraved groove arcs on the pec dome (dark inset lines).
    for (let grooveIndex = 0; grooveIndex < 0; grooveIndex += 1) {
      const groove = box(0.13 - grooveIndex * 0.02, 0.009, 0.01, shellKey,
        [0.105 * bulk * sideSign, 0.19 - grooveIndex * 0.055, 0.202 - grooveIndex * 0.008], 'metal');
      groove.rotation.z = (0.28 + grooveIndex * 0.12) * sideSign;
      groove.rotation.y = -0.2 * sideSign;
      chest.add(groove);
    }
    // Two extra smaller wing feathers below the main crest feathers.
    for (let featherIndex = 0; featherIndex < 2; featherIndex += 1) {
      const feather = plate(
        [[0, 0.028], [0.1 - featherIndex * 0.018, 0.01 - featherIndex * 0.035], [0.115 - featherIndex * 0.02, -0.025 - featherIndex * 0.035], [0.015, -0.03]],
        0.014, featherKey, [0.04 * sideSign, 0.055 - featherIndex * 0.028, 0.196], worn ? 'metal' : 'polished',
      );
      feather.scale.x = sideSign;
      feather.rotation.z = -0.3 * sideSign;
      chest.add(feather);
    }
    // Gold edge trim along the armhole.
    const armholeTrim = torus(0.13, 0.011, trimKey, [0.21 * bulk * sideSign, 0.18, 0.06], 'metal', Math.PI * 1.1);
    armholeTrim.rotation.set(0.2, 0.9 * sideSign, 0.6 * sideSign);
    chest.add(armholeTrim);
  });
  // Curved abdominal lames (three angled rows under the plackart).
  for (let lameIndex = 0; lameIndex < 3; lameIndex += 1) {
    const lame = taperedBox(0.3 * bulk - lameIndex * 0.03, 0.32 * bulk - lameIndex * 0.03, 0.028, 0.032, 0.055,
      lameIndex % 2 ? shellKey : frontKey, [0, -0.14 - lameIndex * 0.062, 0.152 - lameIndex * 0.012], 'metal');
    lame.rotation.x = 0.14 + lameIndex * 0.08;
    chest.add(lame);
    chest.add(box(0.28 * bulk - lameIndex * 0.03, 0.009, 0.01, trimKey,
      [0, -0.168 - lameIndex * 0.062, 0.166 - lameIndex * 0.012], 'metal'));
  }
  // Sternum ridge rivets + collar engraving ticks.
  for (let rivetIndex = 0; rivetIndex < 5; rivetIndex += 1) {
    chest.add(ball(0.009, 0.009, 0.009, 'goldDull', [0, 0.2 - rivetIndex * 0.1, 0.198], 'metal', 5, 4));
  }
  // Back plate (simple, cloak covers most of it).
  chest.add(taperedBox(0.44 * bulk, 0.35 * bulk, 0.05, 0.045, 0.44, shellKey, [0, 0.03, -0.145], 'metal'));
  if (worn) {
    // Rust blooms, chipped edge ticks, a dented lower corner and a
    // cracked strap repair — poor ronin, not a knight.
    const rustPatches: Array<[number, number, number, number]> = [
      [-0.13, 0.16, 0.09, 0.07], [0.15, -0.05, 0.11, 0.09],
      [-0.07, -0.19, 0.13, 0.06], [0.1, 0.22, 0.07, 0.05],
      [-0.18, -0.12, 0.06, 0.1],
    ];
    rustPatches.forEach(([patchX, patchY, patchW, patchH], patchIndex) => {
      const patch = box(patchW, patchH, 0.012, patchIndex % 2 ? 'rustOrange' : 'rustBrown',
        [patchX * bulk, patchY, 0.19], 'matte');
      patch.rotation.z = patchIndex * 0.35 - 0.5;
      chest.add(patch);
    });
    [[-0.16, 0.05, 0.7], [0.12, 0.12, -0.5], [0.03, -0.13, 0.9]].forEach(([scratchX, scratchY, scratchRot]) => {
      const scratch = box(0.11, 0.008, 0.01, 'steelBlack', [scratchX * bulk, scratchY, 0.196], 'metal');
      scratch.rotation.z = scratchRot;
      chest.add(scratch);
    });
    const dent = ball(0.055, 0.045, 0.02, 'ironDark', [0.17 * bulk, -0.22, 0.17], 'metal', 7, 5);
    chest.add(dent);
    const repairStrap = box(0.05, 0.34, 0.018, 'leatherDark', [-0.19 * bulk, -0.02, 0.17], 'cloth');
    repairStrap.rotation.z = 0.18;
    chest.add(repairStrap);
  }
  return chest;
}

// Green obi sash: wrapped band, front knot, hanging strips + tassels.
function obiSash(sashKey: PaletteKey, accentKey: PaletteKey): THREE.Group {
  const sash = new THREE.Group();
  const band = cylinder(0.215, 0.225, 0.13, 10, sashKey, [0, -0.27, 0], 'cloth');
  band.scale.set(1.08, 1, 0.86);
  sash.add(band);
  const bandTop = cylinder(0.21, 0.215, 0.035, 10, accentKey, [0, -0.215, 0], 'cloth');
  bandTop.scale.set(1.08, 1, 0.86);
  sash.add(bandTop);
  // Knot at front-right + two hanging strips with tassels.
  sash.add(ball(0.055, 0.045, 0.045, sashKey, [0.1, -0.26, 0.17], 'cloth'));
  [0.07, 0.14].forEach((stripX, stripIndex) => {
    const strip = taperedBox(0.045, 0.055, 0.015, 0.015, 0.34 - stripIndex * 0.07, sashKey, [
      stripX,
      -0.46 + stripIndex * 0.035,
      0.185,
    ], 'cloth');
    strip.rotation.z = stripIndex === 0 ? 0.06 : -0.1;
    sash.add(strip);
    const tassel = groupAt([stripX + (stripIndex === 0 ? -0.01 : 0.02), -0.65 + stripIndex * 0.07, 0.19]);
    for (let strandIndex = 0; strandIndex < 5; strandIndex += 1) {
      const strand = cylinder(0.004, 0.007, 0.09, 4, accentKey, [
        (strandIndex - 2) * 0.012,
        -0.045,
        0,
      ], 'cloth');
      strand.rotation.z = (strandIndex - 2) * 0.12;
      tassel.add(strand);
    }
    sash.add(tassel);
  });
  // Short sword / tanto tucked through the sash at the left hip.
  const tanto = groupAt([-0.2, -0.24, 0.1]);
  tanto.rotation.z = 1.15;
  tanto.rotation.y = 0.3;
  tanto.add(cylinder(0.02, 0.023, 0.16, 6, 'leatherDark', [0, 0.1, 0], 'cloth'));
  tanto.add(cylinder(0.028, 0.028, 0.3, 6, 'steelBlack', [0, -0.14, 0], 'metal'));
  sash.add(tanto);
  return sash;
}

// The concept armor: dark-steel breastplate, emerald-laced lamellar
// sode + skirt, green obi. Default chest piece.
export function createArmorDarksteel(): THREE.Group {
  const armor = new THREE.Group();
  const style: LamellarStyle = {
    plateKey: 'steel',
    plateAltKey: 'steelDark',
    lacingKey: 'emeraldDeep',
  };
  armor.add(breastplate('steelDark', 'steel', 'emerald'));
  armor.add(sode(-1, style));
  armor.add(sode(1, style));
  // Emerald lacquer lamellar skirt (mock) under dark-steel sode.
  armor.add(
    lamellarSkirt({ plateKey: 'emerald', plateAltKey: 'emeraldDeep', lacingKey: 'emeraldBright' }),
  );
  armor.add(obiSash('emerald', 'emeraldBright'));
  return armor;
}

// Starting gear: worn leather lamellar, one scavenged sode, rope sash.
export function createArmorLeather(): THREE.Group {
  const armor = new THREE.Group();
  const style: LamellarStyle = {
    plateKey: 'leatherBrown',
    plateAltKey: 'leatherDark',
    lacingKey: 'cordRed',
  };
  armor.add(taperedBox(0.48, 0.36, 0.3, 0.24, 0.46, 'leatherBrown', [0, 0.02, 0], 'cloth'));
  // Horizontal leather lames across the chest.
  for (let lameIndex = 0; lameIndex < 4; lameIndex += 1) {
    armor.add(
      taperedBox(
        0.46 - lameIndex * 0.02,
        0.44 - lameIndex * 0.02,
        0.035,
        0.035,
        0.09,
        lameIndex % 2 === 0 ? 'leatherDark' : 'leatherBrown',
        [0, 0.18 - lameIndex * 0.115, 0.145],
        'cloth',
      ),
    );
  }
  const strap = box(0.07, 0.52, 0.02, 'leatherDark', [-0.08, 0.02, 0.17], 'cloth');
  strap.rotation.z = 0.4;
  armor.add(strap);
  armor.add(sode(1, style, 0.92)); // left shoulder only — scavenged
  armor.add(ball(0.11, 0.07, 0.12, 'leatherDark', [-0.32, 0.22, 0], 'cloth'));
  armor.add(lamellarSkirt(style, 3));
  armor.add(obiSash('leatherDark', 'cordRed'));
  return armor;
}

// Endgame: blackened plate, bigger sode, dark lamellar, red cord.
export function createArmorPlate(): THREE.Group {
  const armor = new THREE.Group();
  const style: LamellarStyle = {
    plateKey: 'steelBlack',
    plateAltKey: 'steelDark',
    lacingKey: 'cordRed',
  };
  armor.add(breastplate('steelBlack', 'steelDark', 'goldDull', 1.08));
  armor.add(sode(-1, style, 1.18));
  armor.add(sode(1, style, 1.18));
  armor.add(lamellarSkirt(style));
  armor.add(obiSash('clothDark', 'cordRed'));
  // Spiked shoulder accents.
  [-1, 1].forEach((sideSign) => {
    const shoulderSpike = cylinder(0.001, 0.035, 0.22, 5, 'steelDark', [
      0.42 * sideSign,
      0.34,
      0,
    ], 'metal');
    shoulderSpike.rotation.z = -0.7 * sideSign;
    armor.add(shoulderSpike);
  });
  return armor;
}

// STARTING armor (lowest tier): worn/chipped/rusty breastplate,
// frayed lamellar with faded lacing, one smaller scavenged sode,
// rope-dark obi. Better armor comes from loot/vendor later.
export function createArmorRoninWorn(): THREE.Group {
  const armor = new THREE.Group();
  const style: LamellarStyle = {
    plateKey: 'ironDark',
    plateAltKey: 'rustBrown',
    lacingKey: 'clothFaded',
  };
  armor.add(breastplate('ironDark', 'iron', 'leatherDark', 0.92, true));
  armor.add(sode(-1, style, 0.82));
  armor.add(sode(1, style, 0.72)); // scavenged, smaller, hangs crooked
  const crookedSode = armor.children[armor.children.length - 1];
  crookedSode.rotation.z = 0.09;
  armor.add(lamellarSkirt({ plateKey: 'ironDark', plateAltKey: 'leatherDark', lacingKey: 'clothFaded' }, 3));
  armor.add(obiSash('clothFaded', 'leatherDark'));
  // Frayed cord ends + a torn cloth patch at the waist.
  [-0.16, 0.19].forEach((cordX, cordIndex) => {
    const frayedCord = cylinder(0.006, 0.01, 0.22, 4, 'clothFaded', [cordX, -0.42, 0.19], 'cloth');
    frayedCord.rotation.z = cordIndex === 0 ? 0.22 : -0.3;
    armor.add(frayedCord);
  });
  const waistPatch = box(0.13, 0.16, 0.02, 'clothGrey', [0.17, -0.34, 0.16], 'cloth');
  waistPatch.rotation.z = -0.12;
  armor.add(waistPatch);
  return armor;
}
