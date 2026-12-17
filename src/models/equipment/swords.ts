import * as THREE from 'three';
import { box, cylinder, groupAt, spike, taperedBox, torus } from '../helpers';
import { emissiveMaterial, type PaletteKey } from '../materials';

// Weapons: origin at the grip, blade points +Y (see hero.ts conventions).
// Katana blades curve: built from short segments along a shallow arc.

interface KatanaStyle {
  bladeKey: PaletteKey;
  edgeKey: PaletteKey;
  wrapKey: PaletteKey;
  accentKey: PaletteKey;
  emberFuller: boolean;
  chipped: boolean;
}

function createKatana(style: KatanaStyle): THREE.Group {
  const katana = new THREE.Group();
  // Long two-hand grip with diamond wrap + emerald tassel cord.
  katana.add(cylinder(0.024, 0.027, 0.3, 7, 'leatherDark', [0, 0.03, 0], 'cloth'));
  for (let wrapIndex = 0; wrapIndex < 6; wrapIndex += 1) {
    const wrap = box(0.055, 0.03, 0.055, style.wrapKey, [0, -0.09 + wrapIndex * 0.045, 0], 'cloth');
    wrap.rotation.y = wrapIndex % 2 === 0 ? Math.PI / 4 : -Math.PI / 4;
    katana.add(wrap);
  }
  katana.add(cylinder(0.03, 0.034, 0.035, 7, 'steelBlack', [0, -0.135, 0], 'metal')); // pommel cap
  const tasselCord = cylinder(0.006, 0.006, 0.16, 4, style.accentKey, [0.035, -0.2, 0], 'cloth');
  tasselCord.rotation.z = 0.25;
  katana.add(tasselCord);
  const tasselHead = cylinder(0.012, 0.02, 0.07, 6, style.accentKey, [0.055, -0.3, 0], 'cloth');
  katana.add(tasselHead);
  // Round tsuba guard with gold rim.
  const tsuba = cylinder(0.075, 0.075, 0.018, 12, 'steelBlack', [0, 0.2, 0], 'metal');
  katana.add(tsuba);
  const tsubaRim = torus(0.075, 0.008, 'goldDull', [0, 0.2, 0], 'metal');
  tsubaRim.rotation.x = Math.PI / 2;
  katana.add(tsubaRim);
  katana.add(cylinder(0.03, 0.034, 0.05, 7, 'goldDull', [0, 0.235, 0], 'metal')); // collar

  // Curved blade: segments along an arc, tapering to the point.
  const segmentCount = 7;
  const bladeLength = 0.92;
  let segmentX = 0;
  let segmentY = 0.26;
  let segmentAngle = 0;
  for (let segmentIndex = 0; segmentIndex < segmentCount; segmentIndex += 1) {
    const progress = segmentIndex / segmentCount;
    const segmentLength = bladeLength / segmentCount;
    const bladeWidth = 0.052 * (1 - progress * 0.45);
    const segment = groupAt([segmentX, segmentY, 0]);
    segment.rotation.z = segmentAngle;
    const blade = taperedBox(
      bladeWidth * 0.92,
      bladeWidth,
      0.016,
      0.019,
      segmentLength + 0.012,
      style.bladeKey,
      [0, segmentLength / 2, 0],
      'polished',
    );
    segment.add(blade);
    // Bright cutting edge along the front (+X side of the curve).
    segment.add(
      box(0.012, segmentLength + 0.01, 0.02, style.edgeKey, [
        bladeWidth / 2 - 0.004,
        segmentLength / 2,
        0,
      ], 'polished'),
    );
    if (style.emberFuller) {
      const fuller = new THREE.Mesh(
        new THREE.BoxGeometry(0.014, segmentLength + 0.01, 0.024),
        emissiveMaterial('emberGlow', 2.2),
      );
      fuller.position.set(-0.006, segmentLength / 2, 0);
      segment.add(fuller);
    }
    if (style.chipped && (segmentIndex === 2 || segmentIndex === 5)) {
      // Dark notch bites on the edge.
      segment.add(
        box(0.02, 0.035, 0.026, 'steelBlack', [bladeWidth / 2, segmentLength * 0.6, 0], 'metal'),
      );
    }
    katana.add(segment);
    // Advance along the arc (curve bends toward -X, edge stays +X).
    segmentAngle += 0.055;
    segmentX -= Math.sin(segmentAngle) * segmentLength;
    segmentY += Math.cos(segmentAngle) * segmentLength;
  }
  // Kissaki point.
  const tip = spike(0.032, 0.14, style.edgeKey, [segmentX - 0.02, segmentY + 0.05, 0], 'polished');
  tip.rotation.z = segmentAngle + 0.12;
  tip.scale.x = 0.55;
  katana.add(tip);
  return katana;
}

// STARTING weapon (lowest tier): plain katana — dull iron blade,
// chipped edge, faded cloth wrap, no tassel, no gold.
export function createKatanaPlain(): THREE.Group {
  return createKatana({
    bladeKey: 'iron',
    edgeKey: 'ironLight',
    wrapKey: 'clothFaded',
    accentKey: 'leatherDark',
    emberFuller: false,
    chipped: true,
  });
}

export function createKatanaChipped(): THREE.Group {
  return createKatana({
    bladeKey: 'steel',
    edgeKey: 'silver',
    wrapKey: 'clothDark',
    accentKey: 'emeraldBright',
    emberFuller: false,
    chipped: true,
  });
}

export function createKatanaEmber(): THREE.Group {
  return createKatana({
    bladeKey: 'steelBlack',
    edgeKey: 'steelLight',
    wrapKey: 'clothDark',
    accentKey: 'cordRed',
    emberFuller: true,
    chipped: false,
  });
}

export function createSwordRusty(): THREE.Group {
  const sword = new THREE.Group();
  sword.add(cylinder(0.026, 0.03, 0.2, 7, 'leatherDark', [0, 0.02, 0], 'cloth'));
  sword.add(box(0.2, 0.035, 0.06, 'ironDark', [0, 0.14, 0], 'metal'));
  sword.add(taperedBox(0.055, 0.08, 0.018, 0.024, 0.66, 'iron', [0, 0.49, 0], 'metal'));
  sword.add(spike(0.045, 0.16, 'iron', [0, 0.89, 0], 'metal'));
  return sword;
}

export function createSwordKnight(): THREE.Group {
  const sword = new THREE.Group();
  sword.add(cylinder(0.027, 0.031, 0.22, 7, 'leatherBrown', [0, 0.02, 0], 'cloth'));
  sword.add(cylinder(0.04, 0.04, 0.05, 8, 'goldDull', [0, -0.11, 0], 'metal'));
  const guard = taperedBox(0.05, 0.05, 0.07, 0.07, 0.28, 'goldDull', [0, 0.15, 0], 'metal');
  guard.rotation.z = Math.PI / 2;
  sword.add(guard);
  sword.add(taperedBox(0.06, 0.09, 0.02, 0.026, 0.82, 'steelLight', [0, 0.58, 0], 'polished'));
  sword.add(box(0.02, 0.78, 0.03, 'steel', [0, 0.58, 0], 'metal')); // fuller
  sword.add(spike(0.05, 0.2, 'steelLight', [0, 1.08, 0], 'polished'));
  return sword;
}

// Emberbrand is now an ember katana (endgame weapon from the concept).
export function createSwordEmber(): THREE.Group {
  return createKatanaEmber();
}

// Legendary: Rootfang — heartwood-dark blade, emerald wrap, ember fuller,
// root tendrils crawling up the grip.
export function createKatanaRootfang(): THREE.Group {
  const katana = createKatana({
    bladeKey: 'steelBlack',
    edgeKey: 'silver',
    wrapKey: 'emeraldDeep',
    accentKey: 'emeraldBright',
    emberFuller: true,
    chipped: false,
  });
  for (let tendrilIndex = 0; tendrilIndex < 4; tendrilIndex += 1) {
    const tendril = cylinder(0.008, 0.014, 0.34, 5, 'forestGreenSickly', [
      Math.sin(tendrilIndex * 1.7) * 0.035,
      0.02 + tendrilIndex * 0.05,
      Math.cos(tendrilIndex * 1.7) * 0.035,
    ], 'cloth');
    tendril.rotation.z = Math.sin(tendrilIndex * 2.3) * 0.35;
    katana.add(tendril);
  }
  const heartwoodGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.032),
    emissiveMaterial('emberGlow', 2.4),
  );
  heartwoodGem.position.set(0, 0.2, 0.055);
  katana.add(heartwoodGem);
  return katana;
}

// Legendary: Oath of the Fallen Lantern — European longsword, ember
// fuller, shrine lantern charm hanging from the pommel.
export function createSwordLanternOath(): THREE.Group {
  const sword = createSwordKnight();
  const emberFuller = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, 0.78, 0.034),
    emissiveMaterial('emberGlow', 2.2),
  );
  emberFuller.position.set(0, 0.58, 0);
  sword.add(emberFuller);
  const charmCord = cylinder(0.005, 0.005, 0.12, 4, 'cordRed', [0.03, -0.19, 0], 'cloth');
  charmCord.rotation.z = 0.2;
  sword.add(charmCord);
  const lanternCharm = box(0.055, 0.07, 0.055, 'stoneDark', [0.045, -0.28, 0], 'matte');
  sword.add(lanternCharm);
  const lanternGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.045, 0.04),
    emissiveMaterial('emberGlow', 2.6),
  );
  lanternGlow.position.set(0.045, -0.28, 0);
  sword.add(lanternGlow);
  return sword;
}
