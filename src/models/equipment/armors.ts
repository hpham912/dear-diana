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
  // One clean panel per slot (readability pass: no per-plate lacing
  // cords/dots — they read as a cage at gameplay distance).
  const row = new THREE.Group();
  const panelCount = 9;
  for (let panelIndex = 0; panelIndex < panelCount; panelIndex += 1) {
    const angle = (panelIndex / panelCount) * Math.PI * 2;
    const normalizedAngle = Math.atan2(Math.sin(angle), Math.cos(angle));
    if (Math.abs(normalizedAngle) < 0.34) {
      continue; // front split for the legs
    }
    const panel = groupAt([Math.sin(angle) * radiusX, rowY, Math.cos(angle) * radiusZ]);
    panel.rotation.y = angle;
    panel.rotation.x = 0.14;
    panel.add(taperedBox(0.13, 0.14, 0.026, 0.03, 0.115,
      panelIndex % 2 === 0 ? style.plateKey : style.plateAltKey, [0, 0, 0], 'metal'));
    panel.add(box(0.13, 0.014, 0.01, style.lacingKey, [0, -0.048, 0.014], 'cloth'));
    row.add(panel);
  }
  return row;
}

function lamellarSkirt(style: LamellarStyle, rowCount = 4): THREE.Group {
  const skirt = new THREE.Group();
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    skirt.add(
      lamellarSkirtRow(
        -0.335 - rowIndex * 0.098,
        0.208 + rowIndex * 0.012,
        0.152 + rowIndex * 0.01,
        style,
      ),
    );
  }
  // Dark mail/cloth underlayer showing through the front split.
  skirt.add(taperedBox(0.3, 0.36, 0.22, 0.26, 0.32, 'clothDark', [0, -0.45, -0.01], 'cloth'));
  return skirt;
}

// Sode: three clean lamellar rows over the upper arm.
function sode(sideSign: number, style: LamellarStyle, scale = 1): THREE.Group {
  const guard = groupAt([0.362 * sideSign, 0.15, 0]);
  guard.rotation.z = -0.1 * sideSign; // cap sits ON the shoulder ball, not floating
  guard.add(taperedBox(0.2 * scale, 0.24 * scale, 0.24 * scale, 0.27 * scale, 0.08 * scale, style.plateKey, [0.02 * sideSign, 0.05, 0], 'metal'));
  for (let rowIndex = 0; rowIndex < 3; rowIndex += 1) {
    const rowWidth = (0.21 + rowIndex * 0.018) * scale;
    const row = groupAt([(0.01 + rowIndex * 0.014) * sideSign, -0.045 - rowIndex * 0.088 * scale, 0]);
    row.rotation.z = -0.08 * sideSign;
    row.add(taperedBox(0.028, 0.034, rowWidth, rowWidth + 0.016, 0.09 * scale,
      rowIndex % 2 === 0 ? style.plateKey : style.plateAltKey, [0, 0, 0], 'metal'));
    row.add(box(0.012, 0.014, rowWidth, style.lacingKey, [0.018 * sideSign, -0.04 * scale, 0], 'cloth'));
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
  const ridgeKey: PaletteKey = worn ? 'steelLight' : 'silver';
  const crestKey: PaletteKey = worn ? 'ironDark' : 'silver';
  const featherKey: PaletteKey = worn ? 'iron' : 'steelLight';
  const chest = new THREE.Group();
  chest.add(
    taperedBox(0.43 * bulk, 0.34 * bulk, 0.27, 0.22, 0.46, shellKey, [0, 0.02, 0], 'metal'),
  );
  // Front plate silhouette: wide chest, pointed lower plackart.
  const front = plate(
    [
      [-0.185 * bulk, 0.24],
      [-0.1 * bulk, 0.285],
      [0.1 * bulk, 0.285],
      [0.185 * bulk, 0.24],
      [0.175 * bulk, 0.02],
      [0.15 * bulk, -0.18],
      [0, -0.27],
      [-0.15 * bulk, -0.18],
      [-0.175 * bulk, 0.02],
    ],
    0.03,
    frontKey,
    [0, 0.02, 0.132],
    'metal',
  );
  chest.add(front);
  // Central ridge running down the sternum.
  const ridge = taperedBox(0.044, 0.026, 0.04, 0.028, 0.44, ridgeKey, [0, 0.03, 0.15], worn ? 'metal' : 'polished');
  chest.add(ridge);
  // Angled pec plates either side of the ridge.
  if (!worn) [-1, 1].forEach((sideSign) => {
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
  if (!worn) [-0.08, -0.16].forEach((lameY) => {
    chest.add(box(0.34 * bulk, 0.014, 0.012, shellKey, [0, lameY, 0.168], 'metal'));
  });
  // Gorget: steel collar ring at the neck.
  const gorget = cylinder(0.095, 0.13, 0.055, 9, frontKey, [0, 0.27, 0], 'metal');
  chest.add(gorget);
  const gorgetTrim = torus(0.098, 0.01, trimKey, [0, 0.3, 0], 'metal');
  gorgetTrim.rotation.x = Math.PI / 2;
  chest.add(gorgetTrim);
  // Trim lines + rivets down the front edges.
  if (!worn) [-1, 1].forEach((sideSign) => {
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
  if (!worn) {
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
  }
  // Back plate (simple, cloak covers most of it).
  chest.add(taperedBox(0.38 * bulk, 0.32 * bulk, 0.045, 0.04, 0.42, shellKey, [0, 0.03, -0.125], 'metal'));
  if (worn) {
    // Worn, not noisy: two muted rust blooms + one repair strap.
    [[-0.12, 0.13, 0.08, 0.06], [0.13, -0.14, 0.09, 0.07]].forEach(([patchX, patchY, patchW, patchH], patchIndex) => {
      const patch = box(patchW, patchH, 0.01, 'rustBrown', [patchX * bulk, patchY, 0.162], 'matte');
      patch.rotation.z = patchIndex === 0 ? -0.3 : 0.25;
      chest.add(patch);
    });
    const repairStrap = box(0.04, 0.28, 0.014, 'leatherDark', [-0.16 * bulk, -0.02, 0.145], 'cloth');
    repairStrap.rotation.z = 0.15;
    chest.add(repairStrap);
  }
  return chest;
}


// Blackened lamellar cuirass (approved dark sheet): fitted shell with
// horizontal lame rows wrapping chest/abdomen, cross strap, edge wear
// rows in alternating steel tones. No slab breastplate front.
function lamellarChest(style: LamellarStyle, worn = false): THREE.Group {
  const chest = new THREE.Group();
  // Sized over the base5 broad chest + robe shell (half-width 0.222).
  const shell = cylinder(0.232, 0.188, 0.5, 22, 'clothBlack', [0, 0.02, 0], 'cloth', true);
  shell.scale.set(1, 1, 0.68);
  chest.add(shell);
  for (let rowIndex = 0; rowIndex < 7; rowIndex += 1) {
    const rowY = 0.235 - rowIndex * 0.072;
    const radiusX = 0.24 - rowIndex * 0.007;
    const radiusZ = 0.164 - rowIndex * 0.005;
    const panelCount = 11;
    for (let panelIndex = 0; panelIndex < panelCount; panelIndex += 1) {
      const angle = (panelIndex / panelCount) * Math.PI * 2;
      const panel = groupAt([Math.sin(angle) * radiusX, rowY, Math.cos(angle) * radiusZ]);
      panel.rotation.y = angle;
      panel.rotation.x = 0.1;
      panel.add(taperedBox(0.132, 0.14, 0.024, 0.028, 0.078,
        (rowIndex + panelIndex) % 2 === 0 ? style.plateKey : style.plateAltKey, [0, 0, 0], 'metal'));
      if (rowIndex % 2 === 0) panel.add(box(0.132, 0.007, 0.008, style.lacingKey, [0, -0.034, 0.014], 'cloth'));
      chest.add(panel);
    }
  }
  // Cross strap over the chest (sheet detail) + shoulder straps.
  [-1, 1].forEach((sideSign) => {
    const strap = box(0.026, 0.48, 0.014, 'leatherDark', [0.02 * sideSign, 0.05, 0.178], 'cloth');
    strap.rotation.z = 0.62 * sideSign;
    chest.add(strap);
  });
  const gorget = cylinder(0.105, 0.152, 0.06, 18, style.plateAltKey, [0, 0.29, 0], 'metal', true);
  chest.add(gorget);
  if (worn) {
    [[-0.13, 0.12], [0.14, -0.16]].forEach(([patchX, patchY], patchIndex) => {
      const patch = box(0.07, 0.05, 0.01, 'rustBrown', [patchX, patchY, 0.174], 'matte');
      patch.rotation.z = patchIndex === 0 ? -0.3 : 0.25;
      chest.add(patch);
    });
  }
  return chest;
}

// The concept armor: dark-steel breastplate, emerald-laced lamellar
// sode + skirt, green obi. Default chest piece.
export function createArmorDarksteel(): THREE.Group {
  const armor = new THREE.Group();
  const style: LamellarStyle = {
    plateKey: 'steelBlack',
    plateAltKey: 'steelDark',
    lacingKey: 'clothBlack',
  };
  armor.add(lamellarChest(style));
  armor.add(sode(-1, style, 1.05));
  armor.add(sode(1, style, 1.05));
  armor.add(lamellarSkirt(style));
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
  armor.add(lamellarChest(style));
  armor.add(sode(-1, style, 1.18));
  armor.add(sode(1, style, 1.18));
  armor.add(lamellarSkirt(style));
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
    plateKey: 'steelBlack',
    plateAltKey: 'ironDark',
    lacingKey: 'clothBlack',
  };
  armor.add(lamellarChest(style, true)); // blackened, dull, rust blooms
  armor.add(sode(-1, style, 0.95));
  armor.add(sode(1, style, 0.95));
  armor.add(lamellarSkirt(style, 4));
  return armor;
}
