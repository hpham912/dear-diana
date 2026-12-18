import * as THREE from 'three';
import { box, cylinder, plate, torus } from '../helpers';
import { emissiveMaterial, type PaletteKey } from '../materials';

// Weapons: origin at the grip, blade points +Y (see hero.ts conventions).
// Katana blade is ONE smooth extruded profile (no stepped segments —
// those read as a serrated saw edge). Local +X is the cutting edge:
// the centerline bends toward the spine (-X), so the edge is the
// CONVEX outer curve and the spine the concave inner curve (sori),
// and the kissaki tip sweeps up from the edge toward the spine line.

const KATANA_BASE_Y = 0.26;
const KATANA_LENGTH = 1.04;

function katanaCenterX(progress: number): number {
  return -0.08 * Math.pow(progress, 1.65);
}

function katanaWidth(progress: number): number {
  return 0.056 * (1 - progress * 0.34);
}

function katanaPoint(progress: number, sideOffset: number): [number, number] {
  return [
    katanaCenterX(progress) + sideOffset,
    KATANA_BASE_Y + KATANA_LENGTH * progress,
  ];
}

// Smooth katana silhouette: spine up, kissaki tip, edge back down.
function katanaBladeProfile(): Array<[number, number]> {
  const sampleCount = 28;
  const bodyEnd = 0.88;
  const points: Array<[number, number]> = [];
  for (let sampleIndex = 0; sampleIndex <= sampleCount; sampleIndex += 1) {
    const progress = (sampleIndex / sampleCount) * bodyEnd;
    points.push(katanaPoint(progress, -katanaWidth(progress) / 2));
  }
  // Kissaki: point sits just off the spine line; the edge sweeps
  // up to it in one long curve.
  points.push([katanaCenterX(1) + 0.006, KATANA_BASE_Y + KATANA_LENGTH]);
  for (let sampleIndex = sampleCount; sampleIndex >= 0; sampleIndex -= 1) {
    const progress = (sampleIndex / sampleCount) * bodyEnd;
    points.push(katanaPoint(progress, katanaWidth(progress) / 2));
  }
  return points;
}

// Bright band hugging the convex cutting edge, following the same
// smooth curve — never protruding past it.
function katanaEdgeProfile(): Array<[number, number]> {
  const sampleCount = 28;
  const bodyEnd = 0.88;
  const points: Array<[number, number]> = [];
  for (let sampleIndex = 0; sampleIndex <= sampleCount; sampleIndex += 1) {
    const progress = (sampleIndex / sampleCount) * bodyEnd;
    points.push(katanaPoint(progress, katanaWidth(progress) / 2));
  }
  points.push([katanaCenterX(1) + 0.006, KATANA_BASE_Y + KATANA_LENGTH]);
  for (let sampleIndex = sampleCount; sampleIndex >= 0; sampleIndex -= 1) {
    const progress = (sampleIndex / sampleCount) * bodyEnd;
    points.push(katanaPoint(progress, katanaWidth(progress) / 2 - 0.012));
  }
  return points;
}

// Center fuller band (ember variants), following the curve.
function katanaFullerProfile(): Array<[number, number]> {
  const sampleCount = 20;
  const points: Array<[number, number]> = [];
  for (let sampleIndex = 0; sampleIndex <= sampleCount; sampleIndex += 1) {
    const progress = 0.04 + (sampleIndex / sampleCount) * 0.76;
    points.push(katanaPoint(progress, 0.003));
  }
  for (let sampleIndex = sampleCount; sampleIndex >= 0; sampleIndex -= 1) {
    const progress = 0.04 + (sampleIndex / sampleCount) * 0.76;
    points.push(katanaPoint(progress, -0.009));
  }
  return points;
}

// Straight European blade silhouette with a clean centered point.
function straightBladeProfile(
  baseY: number,
  length: number,
  baseWidth: number,
  tipWidth: number,
): Array<[number, number]> {
  return [
    [-baseWidth / 2, baseY],
    [-tipWidth / 2, baseY + length * 0.86],
    [0, baseY + length],
    [tipWidth / 2, baseY + length * 0.86],
    [baseWidth / 2, baseY],
  ];
}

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

  // One smooth extruded blade + edge band (see profile notes above).
  katana.add(plate(katanaBladeProfile(), 0.017, style.bladeKey, [0, 0, 0], 'polished'));
  katana.add(plate(katanaEdgeProfile(), 0.021, style.edgeKey, [0, 0, 0], 'polished'));
  if (style.emberFuller) {
    const fuller = new THREE.Mesh(
      new THREE.ExtrudeGeometry(
        (() => {
          const shape = new THREE.Shape();
          katanaFullerProfile().forEach(([pointX, pointY], pointIndex) => {
            if (pointIndex === 0) shape.moveTo(pointX, pointY);
            else shape.lineTo(pointX, pointY);
          });
          shape.closePath();
          return shape;
        })(),
        { depth: 0.022, bevelEnabled: false },
      ),
      emissiveMaterial('emberGlow', 2.2),
    );
    fuller.geometry.translate(0, 0, -0.011);
    fuller.castShadow = true;
    katana.add(fuller);
  }
  if (style.chipped) {
    // Two subtle dark marks flush on the edge band — worn, not serrated.
    [0.38, 0.68].forEach((progress) => {
      const [edgeX, edgeY] = katanaPoint(progress, katanaWidth(progress) / 2 - 0.007);
      const mark = box(0.014, 0.03, 0.023, 'steelBlack', [edgeX, edgeY, 0], 'metal');
      mark.rotation.z = 0.09;
      katana.add(mark);
    });
  }
  return katana;
}

// STARTING weapon (lowest tier): plain katana — dull iron blade,
// chipped edge, faded cloth wrap, no tassel, no gold.
export function createKatanaPlain(): THREE.Group {
  return createKatana({
    bladeKey: 'steelLight',
    edgeKey: 'silver',
    wrapKey: 'leatherDark',
    accentKey: 'cordRed',
    emberFuller: false,
    chipped: false,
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
  sword.add(plate(straightBladeProfile(0.16, 0.82, 0.08, 0.052), 0.022, 'iron', [0, 0, 0], 'metal'));
  return sword;
}

export function createSwordKnight(): THREE.Group {
  const sword = new THREE.Group();
  sword.add(cylinder(0.027, 0.031, 0.22, 7, 'leatherBrown', [0, 0.02, 0], 'cloth'));
  sword.add(cylinder(0.04, 0.04, 0.05, 8, 'goldDull', [0, -0.11, 0], 'metal'));
  sword.add(box(0.28, 0.05, 0.07, 'goldDull', [0, 0.15, 0], 'metal'));
  sword.add(
    plate(straightBladeProfile(0.17, 1.0, 0.09, 0.058), 0.024, 'steelLight', [0, 0, 0], 'polished'),
  );
  sword.add(box(0.02, 0.78, 0.03, 'steel', [0, 0.58, 0], 'metal')); // fuller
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
