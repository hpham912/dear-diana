import * as THREE from 'three';
import { ball, box, cone, contactShadow, cylinder, taperedBox, torus } from '../helpers';
import { emissiveMaterial } from '../materials';

// Boss models live in the library like every other character.
// Elderroot, Heart of Rot — Act 1 final boss (data/bosses.ts).
// First pass: gnarled trunk body, branch arms, root legs, glowing
// green cracks and hollow ember eyes. Scale comes from boss data.

export function createElderroot(): THREE.Group {
  const elderroot = new THREE.Group();
  elderroot.add(contactShadow(1.5, 0.45));

  // Massive tapered trunk with a swollen root base.
  const trunk = cylinder(0.55, 0.95, 2.6, 8, 'leatherDark', [0, 1.5, 0], 'cloth');
  trunk.rotation.z = 0.05;
  elderroot.add(trunk);
  elderroot.add(cylinder(0.85, 1.15, 0.7, 8, 'leatherDark', [0, 0.35, 0], 'cloth'));

  // Root legs splayed into the ground.
  for (let rootIndex = 0; rootIndex < 6; rootIndex += 1) {
    const angle = (rootIndex / 6) * Math.PI * 2 + 0.3;
    const root = cone(0.22, 1.5, 6, 'leatherDark', [
      Math.cos(angle) * 0.85,
      0.22,
      Math.sin(angle) * 0.85,
    ], 'cloth');
    root.rotation.z = Math.cos(angle) * 1.15;
    root.rotation.x = -Math.sin(angle) * 1.15;
    elderroot.add(root);
  }

  // Branch arms: upper branch + forearm twigs with claw fingers.
  [-1, 1].forEach((sideSign) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.62 * sideSign, 2.45, 0);
    const upperArm = cylinder(0.13, 0.22, 1.5, 7, 'leatherDark', [0.55 * sideSign, -0.35, 0], 'cloth');
    upperArm.rotation.z = 1.05 * sideSign;
    shoulder.add(upperArm);
    const forearm = cylinder(0.07, 0.13, 1.25, 7, 'leatherDark', [1.18 * sideSign, -0.95, 0.1], 'cloth');
    forearm.rotation.z = 0.35 * sideSign;
    shoulder.add(forearm);
    for (let fingerIndex = 0; fingerIndex < 3; fingerIndex += 1) {
      const finger = cone(0.045, 0.55, 5, 'leatherDark', [
        (1.32 + fingerIndex * 0.14) * sideSign,
        -1.65,
        0.1 + (fingerIndex - 1) * 0.16,
      ], 'cloth');
      finger.rotation.x = Math.PI;
      finger.rotation.z = (fingerIndex - 1) * 0.3 * sideSign;
      shoulder.add(finger);
    }
    elderroot.add(shoulder);
  });

  // Crown of dead branches.
  const crownSpecs: Array<[number, number, number]> = [
    [0, 3.35, 0.15],
    [-0.4, 3.15, 0.75],
    [0.42, 3.2, -0.7],
    [-0.2, 3.3, -0.4],
    [0.25, 3.28, 0.45],
  ];
  crownSpecs.forEach(([branchX, branchY, branchTilt]) => {
    const branch = cylinder(0.03, 0.11, 1.15, 6, 'leatherDark', [branchX, branchY, 0], 'cloth');
    branch.rotation.z = branchTilt;
    elderroot.add(branch);
  });

  // Hollow face: dark knot mouth + glowing ember eyes.
  elderroot.add(ball(0.26, 0.32, 0.14, 'clothDark', [0, 2.35, 0.5], 'cloth', 8, 6));
  [-1, 1].forEach((sideSign) => {
    const eye = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.055),
      emissiveMaterial('emberOrange', 1.7),
    );
    eye.position.set(0.2 * sideSign, 2.62, 0.58);
    elderroot.add(eye);
  });
  const mouthGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.045, 0.04),
    emissiveMaterial('emberOrange', 2),
  );
  mouthGlow.position.set(0, 2.18, 0.66);
  elderroot.add(mouthGlow);

  // Glowing rot cracks down the trunk + exposed heart core.
  [0.9, 1.45, 1.95].forEach((crackY, crackIndex) => {
    const crack = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.5, 0.04),
      emissiveMaterial('corruptionGreen', 1.5),
    );
    crack.position.set((crackIndex - 1) * 0.24, crackY, 0.72 - crackIndex * 0.08);
    crack.rotation.z = (crackIndex - 1) * 0.35;
    elderroot.add(crack);
  });
  const heartCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.21),
    emissiveMaterial('emberOrange', 1.8),
  );
  heartCore.position.set(0, 1.55, 0.78);
  elderroot.add(heartCore);

  // Hanging shrine lanterns caught in the branches — stolen flames.
  [[-0.85, 1.55, 0.25], [0.9, 1.7, 0.15], [-0.55, 2.15, -0.3]].forEach(
    ([lanternX, lanternY, lanternZ]) => {
      elderroot.add(cylinder(0.012, 0.012, 0.4, 4, 'leatherDark', [lanternX, lanternY + 0.28, lanternZ], 'cloth'));
      elderroot.add(box(0.16, 0.2, 0.16, 'ironDark', [lanternX, lanternY, lanternZ], 'metal'));
      const lanternGlow = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.07),
        emissiveMaterial('corruptionGreen', 2.1),
      );
      lanternGlow.position.set(lanternX, lanternY, lanternZ);
      elderroot.add(lanternGlow);
    },
  );
  // Moss strands hanging from branch arms.
  [-1, 1].forEach((sideSign) => {
    for (let strandIndex = 0; strandIndex < 3; strandIndex += 1) {
      elderroot.add(
        cylinder(
          0.02, 0.045, 0.55, 5, 'forestGreenSickly',
          [(1.05 + strandIndex * 0.16) * sideSign, 1.15 - strandIndex * 0.08, 0.1],
          'cloth',
        ),
      );
    }
  });
  // Moss patches.
  [[-0.5, 2.1, 0.35], [0.55, 1.2, 0.4], [-0.35, 0.8, 0.6]].forEach(([mossX, mossY, mossZ]) => {
    elderroot.add(ball(0.24, 0.14, 0.18, 'forestGreenSickly', [mossX, mossY, mossZ], 'cloth', 7, 5));
  });


  // Detail pass 2: bark ridge strips wrapping the trunk, face brow +
  // root teeth, heart cage ribs with layered glow, jointed root
  // fingers, framed hanging lanterns, moss clumps, canopy leaf masses.
  for (let ridgeIndex = 0; ridgeIndex < 14; ridgeIndex += 1) {
    const angle = (ridgeIndex / 14) * Math.PI * 2;
    const ridgeRadius = 0.78 - Math.abs(Math.sin(angle)) * 0.08;
    const ridge = taperedBox(0.09, 0.16, 0.07, 0.1, 2.3,
      ridgeIndex % 3 === 0 ? 'barkMid' : 'barkDark',
      [Math.sin(angle) * ridgeRadius, 1.45, Math.cos(angle) * ridgeRadius], 'cloth');
    ridge.rotation.y = angle;
    ridge.rotation.z = Math.sin(angle) * 0.09;
    ridge.rotation.x = -Math.cos(angle) * 0.09;
    elderroot.add(ridge);
  }
  // Horizontal bark crack rings.
  [0.75, 1.25, 1.8, 2.3].forEach((ringY, ringIndex) => {
    const ring = torus(0.86 - ringIndex * 0.09, 0.035, 'barkDark', [0, ringY, 0], 'cloth');
    ring.rotation.x = Math.PI / 2 + (ringIndex % 2 ? 0.06 : -0.05);
    elderroot.add(ring);
  });
  // Brow shelf over the hollow eyes + root teeth in the mouth cavity.
  const browShelf = taperedBox(0.72, 0.58, 0.24, 0.18, 0.2, 'barkMid', [0, 2.78, 0.52], 'cloth');
  browShelf.rotation.x = 0.25;
  elderroot.add(browShelf);
  [-0.18, -0.06, 0.06, 0.18].forEach((toothX) => {
    const rootTooth = cone(0.04, 0.24, 5, 'bone', [toothX, 2.28, 0.66], 'matte');
    rootTooth.rotation.x = Math.PI;
    elderroot.add(rootTooth);
    const lowerTooth = cone(0.032, 0.17, 5, 'bone', [toothX + 0.05, 2.08, 0.64], 'matte');
    elderroot.add(lowerTooth);
  });
  // Nose root ridge between the eyes.
  const noseRoot = taperedBox(0.1, 0.16, 0.14, 0.1, 0.42, 'barkMid', [0, 2.45, 0.62], 'cloth');
  noseRoot.rotation.x = 0.18;
  elderroot.add(noseRoot);
  // Heart cage: curved ribs around the glowing core + inner bright core.
  for (let ribIndex = 0; ribIndex < 6; ribIndex += 1) {
    const angle = (ribIndex / 6) * Math.PI * 2;
    const rib = torus(0.3, 0.035, 'barkDark', [0, 1.55, 0.72], 'cloth', Math.PI * 1.25);
    rib.rotation.set(angle, 0.4, angle * 0.6);
    elderroot.add(rib);
  }
  const heartInner = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), emissiveMaterial('emberGlow', 2.8));
  heartInner.position.set(0, 1.55, 0.84);
  elderroot.add(heartInner);
  const heartHalo = torus(0.3, 0.012, 'barkDark', [0, 1.55, 0.78], 'cloth');
  elderroot.add(heartHalo);
  // Branching glow cracks from the heart.
  [[-0.3, 1.85, 0.7], [0.32, 1.8, 0.68], [-0.26, 1.2, 0.74], [0.28, 1.25, 0.72]].forEach(([crackX, crackY, crackZ]) => {
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.26, 0.018), emissiveMaterial('emberOrange', 1.0));
    crack.position.set(crackX, crackY, crackZ);
    crack.rotation.z = crackX * 1.6;
    elderroot.add(crack);
  });
  // Framed hanging lanterns: caps + cords + tassels.
  [[-0.85, 1.55, 0.25], [0.9, 1.7, 0.15], [-0.55, 2.15, -0.3], [0.65, 2.3, -0.35]].forEach(
    ([lanternX, lanternY, lanternZ]) => {
      elderroot.add(cone(0.15, 0.12, 4, 'ironDark', [lanternX, lanternY + 0.16, lanternZ], 'metal'));
      elderroot.add(box(0.19, 0.035, 0.19, 'ironDark', [lanternX, lanternY - 0.12, lanternZ], 'metal'));
      elderroot.add(cone(0.05, 0.16, 5, 'cordRed', [lanternX, lanternY - 0.24, lanternZ], 'cloth'));
    },
  );
  // Moss clumps + hanging moss curtains on trunk and arms.
  [[-0.62, 2.5, 0.3], [0.66, 1.9, 0.34], [-0.55, 1.1, 0.5], [0.5, 0.75, 0.55], [0, 2.95, 0.3]].forEach(
    ([mossX, mossY, mossZ]) => {
      elderroot.add(ball(0.26, 0.16, 0.2, 'mossDark', [mossX, mossY, mossZ], 'cloth', 7, 5));
      elderroot.add(ball(0.17, 0.12, 0.14, 'forestGreenSickly', [mossX + 0.12, mossY + 0.08, mossZ + 0.05], 'cloth', 6, 4));
    },
  );
  [-1, 1].forEach((sideSign) => {
    for (let curtainIndex = 0; curtainIndex < 4; curtainIndex += 1) {
      elderroot.add(cylinder(0.025, 0.055, 0.8 - curtainIndex * 0.1, 5,
        curtainIndex % 2 ? 'mossDark' : 'forestGreenSickly',
        [(0.95 + curtainIndex * 0.18) * sideSign, 1.45 - curtainIndex * 0.06, 0.12], 'cloth'));
    }
    // Extra jointed root fingers with knuckle bumps.
    for (let fingerIndex = 0; fingerIndex < 3; fingerIndex += 1) {
      const fingerBase = cylinder(0.035, 0.055, 0.5, 5, 'barkMid',
        [(1.45 + fingerIndex * 0.16) * sideSign, 0.62, 0.02 + (fingerIndex - 1) * 0.18], 'cloth');
      fingerBase.rotation.z = 0.35 * sideSign;
      elderroot.add(fingerBase);
      elderroot.add(ball(0.06, 0.06, 0.06, 'barkDark',
        [(1.56 + fingerIndex * 0.16) * sideSign, 0.42, 0.02 + (fingerIndex - 1) * 0.18], 'cloth', 6, 5));
    }
  });
  // Canopy: dark leaf masses + twig fans at the crown.
  [[0, 3.75, 0], [-0.55, 3.5, 0.2], [0.58, 3.55, -0.15], [0.1, 3.45, 0.5]].forEach(([leafX, leafY, leafZ]) => {
    elderroot.add(ball(0.46, 0.2, 0.42, 'mossDark', [leafX, leafY, leafZ], 'cloth', 7, 5));
    elderroot.add(ball(0.36, 0.24, 0.34, 'forestGreenSickly', [leafX + 0.18, leafY + 0.14, leafZ + 0.1], 'cloth', 6, 4));
  });
  for (let twigIndex = 0; twigIndex < 8; twigIndex += 1) {
    const angle = (twigIndex / 8) * Math.PI * 2;
    const twig = cylinder(0.012, 0.035, 0.7, 4, 'barkDark',
      [Math.sin(angle) * 0.55, 3.55, Math.cos(angle) * 0.55], 'cloth');
    twig.rotation.z = Math.sin(angle) * 0.8;
    twig.rotation.x = -Math.cos(angle) * 0.8;
    elderroot.add(twig);
  }
  return elderroot;
}
