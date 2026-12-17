import * as THREE from 'three';
import { ball, box, cone, cylinder, groupAt, torus } from '../helpers';
import { emissiveMaterial } from '../materials';
import { createArmorPlate } from './armors';
import { createCapeTattered } from './capes';
import { createHelmetHorned } from './helmets';
import { createShieldRound } from './shields';

// Legendary equipment models: built on the shared base models with
// signature accents, so they read as special at game camera distance
// without duplicating whole models. Same attach-point conventions.

export function createArmorGrovewarden(): THREE.Group {
  const armor = createArmorPlate();
  // Living bark plates growing over the breastplate + emerald moss trim.
  [-0.14, 0.02, 0.16].forEach((barkX, barkIndex) => {
    const barkPlate = box(0.13, 0.34 - barkIndex * 0.05, 0.03, 'woodDark', [
      barkX,
      0.05 - barkIndex * 0.03,
      0.185,
    ], 'cloth');
    barkPlate.rotation.z = (barkIndex - 1) * 0.14;
    armor.add(barkPlate);
    armor.add(
      box(0.13, 0.035, 0.034, 'forestGreenSickly', [barkX, 0.2 - barkIndex * 0.05, 0.19], 'cloth'),
    );
  });
  // Glowing heartwood core at the sternum.
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.045),
    emissiveMaterial('emberGlow', 2.4),
  );
  core.position.set(0, 0.12, 0.21);
  armor.add(core);
  // Root tendrils over the shoulders.
  [-1, 1].forEach((sideSign) => {
    const tendril = cylinder(0.012, 0.02, 0.4, 5, 'forestGreenSickly', [
      0.34 * sideSign,
      0.28,
      0.05,
    ], 'cloth');
    tendril.rotation.z = 0.9 * sideSign;
    armor.add(tendril);
  });
  return armor;
}

export function createHelmetBellwarden(): THREE.Group {
  const helmet = createHelmetHorned();
  // Bronze shrine bell mounted above the crescent.
  const bell = groupAt([0, 0.42, 0.02]);
  bell.add(cylinder(0.045, 0.085, 0.13, 9, 'goldDull', [0, 0, 0], 'metal'));
  bell.add(torus(0.085, 0.012, 'goldBright', [0, -0.065, 0], 'polished'));
  bell.children[1].rotation.x = Math.PI / 2;
  const clapper = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.028),
    emissiveMaterial('emberGlow', 2.2),
  );
  clapper.position.set(0, -0.09, 0);
  bell.add(clapper);
  helmet.add(bell);
  helmet.add(cylinder(0.014, 0.018, 0.12, 6, 'goldDull', [0, 0.33, 0.02], 'metal'));
  return helmet;
}

export function createShieldStag(): THREE.Group {
  const shield = createShieldRound();
  // Moon-pale antlers sweeping up from the rim.
  [-1, 1].forEach((sideSign) => {
    const antler = groupAt([0.2 * sideSign, 0.3, 0.05]);
    const mainBeam = cone(0.028, 0.42, 6, 'bone', [0.07 * sideSign, 0.18, 0], 'matte');
    mainBeam.rotation.z = -0.45 * sideSign;
    antler.add(mainBeam);
    [0.1, 0.22].forEach((tineHeight, tineIndex) => {
      const tine = cone(0.016, 0.2 - tineIndex * 0.04, 5, 'bone', [
        (0.05 + tineIndex * 0.06) * sideSign,
        tineHeight + 0.08,
        0,
      ], 'matte');
      tine.rotation.z = -0.15 * sideSign;
      antler.add(tine);
    });
    shield.add(antler);
  });
  // Pale moon disc over the boss.
  const moonDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.02, 12),
    emissiveMaterial('silver', 0.9),
  );
  moonDisc.rotation.x = Math.PI / 2;
  moonDisc.position.set(0, 0, 0.16);
  shield.add(moonDisc);
  return shield;
}

export function createCapeWidow(): THREE.Group {
  const cape = createCapeTattered();
  // Pale silk web strands across the back + spider brooch.
  for (let strandIndex = 0; strandIndex < 5; strandIndex += 1) {
    const strand = cylinder(0.004, 0.004, 0.62, 4, 'bone', [
      -0.24 + strandIndex * 0.12,
      -0.55,
      -0.175,
    ], 'cloth');
    strand.rotation.z = (strandIndex - 2) * 0.32;
    cape.add(strand);
  }
  [0.25, 0.5, 0.75].forEach((ringY) => {
    const ring = torus(ringY * 0.42, 0.0035, 'bone', [0, -0.18 - ringY * 0.5, -0.175], 'cloth', Math.PI);
    ring.rotation.z = Math.PI;
    cape.add(ring);
  });
  const spiderBody = ball(0.035, 0.03, 0.025, 'steelBlack', [0.24, 0.12, 0.2], 'polished', 7, 5);
  cape.add(spiderBody);
  const spiderMark = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.014),
    emissiveMaterial('bloodRed', 1.8),
  );
  spiderMark.position.set(0.24, 0.12, 0.228);
  cape.add(spiderMark);
  return cape;
}
