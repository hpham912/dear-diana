import * as THREE from 'three';
import { ball, box, cone, contactShadow, cylinder, limb, spike, taperedBox, torus } from '../helpers';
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

// --- Secret-boss rigs -------------------------------------------------
// Builders return rig parts; enemies.ts wraps them in finalizeRig so
// hit-flash cloning + contact shadow stay in one place. Same joints
// as every creature: body / head / arm pivots / leg pivots (+ knees,
// elbows where jointed). No chibi: adult proportions, dark palette,
// glowing-eye tells, readable silhouettes at phone size.

export interface BossRigParts {
  group: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armLeft: THREE.Group;
  armRight: THREE.Group;
  legs: THREE.Group[];
  knees: THREE.Group[];
  elbows: THREE.Group[];
  heightMeters: number;
}

function bossEyes(
  parent: THREE.Group,
  spacing: number,
  heightY: number,
  forwardZ: number,
  paletteKey: 'emberOrange' | 'emeraldBright' | 'emberGlow' = 'emberOrange',
  size = 0.04,
): void {
  [-1, 1].forEach((sideSign) => {
    const eye = new THREE.Mesh(
      new THREE.OctahedronGeometry(size * 0.72),
      emissiveMaterial(paletteKey, 2.2),
    );
    eye.position.set(spacing * sideSign, heightY, forwardZ);
    parent.add(eye);
  });
}

// The Bell Warden: a shrine keeper grown into his own bronze bell.
// Flared bell torso, bell-dome helm with an eye slit, bell gauntlets,
// clapper mace, moss + drowned rope, green rot cracks in the bronze.
export function createBellWarden(): BossRigParts {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.98;
  group.add(body);

  // Bell torso: narrow shoulders flaring to a heavy bronze skirt.
  body.add(cylinder(0.34, 0.58, 1.05, 10, 'goldDull', [0, 0.08, 0], 'metal'));
  body.add(cylinder(0.58, 0.66, 0.22, 10, 'goldBright', [0, -0.5, 0], 'metal'));
  [0.42, 0.12, -0.2].forEach((ringY, ringIndex) => {
    const ring = torus(0.4 + ringIndex * 0.09, 0.028, ringIndex % 2 ? 'goldBright' : 'rustBrown', [0, ringY, 0], 'metal');
    ring.rotation.x = Math.PI / 2;
    body.add(ring);
  });
  // Rivet rows + vertical casting ribs down the bell.
  for (let ribIndex = 0; ribIndex < 10; ribIndex += 1) {
    const angle = (ribIndex / 10) * Math.PI * 2;
    const rib = box(0.045, 0.9, 0.045, 'rustBrown',
      [Math.sin(angle) * 0.47, 0.05, Math.cos(angle) * 0.47], 'metal');
    rib.rotation.y = angle;
    rib.rotation.x = Math.cos(angle) * 0.16;
    rib.rotation.z = -Math.sin(angle) * 0.16;
    body.add(rib);
    body.add(ball(0.032, 0.032, 0.032, 'goldBright',
      [Math.sin(angle) * 0.6, -0.42, Math.cos(angle) * 0.6], 'metal', 5, 4));
  }
  // Shoulder bells + hanging rope tassels + moss skirt.
  [-1, 1].forEach((sideSign) => {
    body.add(cylinder(0.16, 0.26, 0.34, 8, 'goldDull', [0.52 * sideSign, 0.52, 0], 'metal'));
    body.add(ball(0.06, 0.06, 0.06, 'ironDark', [0.52 * sideSign, 0.3, 0], 'metal', 6, 5));
    body.add(cylinder(0.018, 0.018, 0.42, 4, 'cordRed', [0.58 * sideSign, 0.12, 0.14], 'cloth'));
    body.add(cone(0.055, 0.18, 5, 'cordRed', [0.58 * sideSign, -0.16, 0.14], 'cloth'));
  });
  for (let mossIndex = 0; mossIndex < 7; mossIndex += 1) {
    const angle = (mossIndex / 7) * Math.PI * 2 + 0.3;
    body.add(ball(0.13, 0.08, 0.11, mossIndex % 2 ? 'mossDark' : 'forestGreenSickly',
      [Math.sin(angle) * 0.56, -0.58, Math.cos(angle) * 0.56], 'cloth', 6, 4));
  }
  // Green rot cracks glowing through the bronze chest.
  for (let crackIndex = 0; crackIndex < 4; crackIndex += 1) {
    const crack = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.3, 0.016),
      emissiveMaterial('corruptionGreen', 1.3),
    );
    crack.position.set(-0.18 + crackIndex * 0.12, 0.12 - (crackIndex % 2) * 0.14, 0.5 - crackIndex * 0.015);
    crack.rotation.z = (crackIndex - 1.5) * 0.35;
    body.add(crack);
  }
  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), emissiveMaterial('corruptionGreen', 2));
  chestCore.position.set(0, 0.28, 0.44);
  body.add(chestCore);

  const head = new THREE.Group();
  head.position.set(0, 0.82, 0);
  body.add(head);
  // Bell-dome helm: flared bronze, dark eye slit, hanging clapper chin.
  head.add(cylinder(0.2, 0.34, 0.52, 9, 'goldDull', [0, 0.1, 0], 'metal'));
  head.add(ball(0.21, 0.16, 0.21, 'goldDull', [0, 0.38, 0], 'metal', 8, 6));
  head.add(torus(0.09, 0.025, 'goldBright', [0, 0.56, 0], 'metal'));
  head.add(box(0.34, 0.07, 0.06, 'hairBlack', [0, 0.08, 0.27], 'matte'));
  bossEyes(head, 0.09, 0.08, 0.3, 'emeraldBright', 0.042);
  head.add(ball(0.07, 0.1, 0.07, 'ironDark', [0, -0.24, 0.1], 'metal', 6, 5));
  [-1, 1].forEach((sideSign) => {
    head.add(cylinder(0.05, 0.09, 0.2, 6, 'goldBright', [0.3 * sideSign, -0.08, 0], 'metal'));
    const rope = cylinder(0.014, 0.014, 0.34, 4, 'cordRed', [0.3 * sideSign, -0.34, 0], 'cloth');
    head.add(rope);
  });

  // Massive arms ending in bell gauntlets; clapper mace in the right.
  const elbows: THREE.Group[] = [];
  const makeArm = (sideSign: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.5 * sideSign, 0.44, 0);
    shoulder.add(limb(0.19, 0.14, 0.58, 'clothDark', [0.1 * sideSign, -0.28, 0], 'cloth'));
    const elbow = new THREE.Group();
    elbow.position.set(0.16 * sideSign, -0.56, 0);
    elbow.add(limb(0.14, 0.11, 0.5, 'clothDark', [0, -0.22, 0], 'cloth'));
    elbow.add(cylinder(0.13, 0.22, 0.36, 8, 'goldDull', [0, -0.56, 0], 'metal'));
    elbow.add(torus(0.22, 0.03, 'goldBright', [0, -0.72, 0], 'metal'));
    const gauntletRing = elbow.children[elbow.children.length - 1] as THREE.Mesh;
    gauntletRing.rotation.x = Math.PI / 2;
    shoulder.add(elbow);
    elbows.push(elbow);
    shoulder.rotation.z = 0.32 * sideSign;
    body.add(shoulder);
    return shoulder;
  };
  const armLeft = makeArm(-1);
  const armRight = makeArm(1);
  const mace = new THREE.Group();
  mace.position.set(0, -0.66, 0.04);
  mace.add(cylinder(0.035, 0.045, 0.85, 6, 'woodDark', [0, 0.28, 0], 'matte'));
  mace.add(ball(0.17, 0.2, 0.17, 'ironDark', [0, 0.82, 0], 'metal', 8, 6));
  for (let studIndex = 0; studIndex < 6; studIndex += 1) {
    const angle = (studIndex / 6) * Math.PI * 2;
    const stud = spike(0.045, 0.18, 'goldBright',
      [Math.sin(angle) * 0.18, 0.82, Math.cos(angle) * 0.18], 'metal');
    stud.rotation.z = -Math.sin(angle) * 1.25;
    stud.rotation.x = Math.cos(angle) * 1.25;
    mace.add(stud);
  }
  mace.rotation.x = 0.45;
  elbows[1].add(mace);

  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  [-1, 1].forEach((sideSign) => {
    const hip = new THREE.Group();
    hip.position.set(0.27 * sideSign, -0.58, 0);
    hip.add(limb(0.17, 0.12, 0.4, 'clothDark', [0, -0.18, 0], 'cloth'));
    const knee = new THREE.Group();
    knee.position.set(0, -0.36, 0);
    knee.add(cylinder(0.1, 0.15, 0.34, 7, 'goldDull', [0, -0.14, 0], 'metal'));
    knee.add(box(0.19, 0.1, 0.32, 'ironDark', [0, -0.34, 0.06], 'metal'));
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
    knees.push(knee);
  });

  return { group, body, head, armLeft, armRight, legs, knees, elbows, heightMeters: 2.35 };
}

// White Stag Revenant: a dead spirit deer, bone-pale, ribcage showing,
// branching antlers around a small moon. Slender, tall, wrong.
export function createWhiteStag(): BossRigParts {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.12;
  group.add(body);
  const hide = 'furPale';

  const torso = taperedBox(0.44, 0.3, 1.25, 0.85, 0.5, hide, [0, 0, -0.05], 'cloth');
  torso.rotation.x = Math.PI / 2;
  body.add(torso);
  body.add(ball(0.27, 0.31, 0.4, hide, [0, 0.03, 0.42], 'cloth', 7, 5));
  // Exposed ribcage over a dark hollow belly.
  body.add(ball(0.24, 0.26, 0.42, 'clothDark', [0, -0.08, -0.05], 'cloth', 7, 5));
  for (let ribIndex = 0; ribIndex < 5; ribIndex += 1) {
    const rib = torus(0.3 - ribIndex * 0.015, 0.018, 'bone', [0, -0.02, 0.28 - ribIndex * 0.2], 'matte');
    body.add(rib);
  }
  // Spine ridge + torn hide flaps + green veins.
  for (let spineIndex = 0; spineIndex < 6; spineIndex += 1) {
    body.add(ball(0.05, 0.07, 0.06, 'bone', [0, 0.3, 0.45 - spineIndex * 0.2], 'matte', 5, 4));
  }
  [-1, 1].forEach((sideSign) => {
    const flap = taperedBox(0.03, 0.05, 0.4, 0.3, 0.42, hide, [0.27 * sideSign, -0.14, -0.3], 'cloth');
    flap.rotation.z = 0.18 * sideSign;
    body.add(flap);
    for (let veinIndex = 0; veinIndex < 3; veinIndex += 1) {
      const vein = box(0.015, 0.03, 0.34 - veinIndex * 0.05, 'corruptionGreen',
        [sideSign * 0.25, 0.14 - veinIndex * 0.12, 0.36 - veinIndex * 0.26]);
      vein.material = emissiveMaterial('corruptionGreen', 1.2);
      vein.rotation.x = 0.45 - veinIndex * 0.3;
      body.add(vein);
    }
  });
  // Long neck rising to the head.
  const neck = limb(0.13, 0.19, 0.75, hide, [0, 0.38, 0.72], 'cloth');
  neck.rotation.x = 0.55;
  body.add(neck);
  for (let maneIndex = 0; maneIndex < 4; maneIndex += 1) {
    const mane = cone(0.06, 0.3, 4, 'bonePale', [0, 0.52 - maneIndex * 0.16, 0.52 + maneIndex * 0.1], 'cloth');
    mane.rotation.x = -0.7;
    body.add(mane);
  }

  const head = new THREE.Group();
  head.position.set(0, 0.72, 0.98);
  body.add(head);
  head.add(taperedBox(0.24, 0.34, 0.36, 0.42, 0.36, hide, [0, 0, 0], 'cloth'));
  const muzzle = taperedBox(0.13, 0.2, 0.4, 0.26, 0.2, 'bonePale', [0, -0.08, 0.32], 'cloth');
  muzzle.rotation.x = Math.PI / 2;
  head.add(muzzle);
  head.add(ball(0.055, 0.045, 0.05, 'hairBlack', [0, -0.04, 0.55], 'matte', 6, 5));
  [-1, 1].forEach((sideSign) => {
    const ear = cone(0.07, 0.26, 4, hide, [0.2 * sideSign, 0.1, -0.08], 'cloth');
    ear.rotation.z = -1.1 * sideSign;
    head.add(ear);
    const fang = cone(0.02, 0.13, 4, 'bone', [0.06 * sideSign, -0.22, 0.42], 'matte');
    fang.rotation.x = Math.PI;
    head.add(fang);
  });
  bossEyes(head, 0.1, 0.06, 0.2, 'emeraldBright', 0.04);
  // Branching antlers: main beam + three tines a side, moon between.
  [-1, 1].forEach((sideSign) => {
    const beam = cylinder(0.018, 0.045, 0.95, 5, 'bone', [0.3 * sideSign, 0.52, -0.12], 'matte');
    beam.rotation.z = -0.55 * sideSign;
    beam.rotation.x = -0.25;
    head.add(beam);
    const tineSpecs: Array<[number, number, number, number]> = [
      [0.16, 0.42, 0.02, 0.5],
      [0.34, 0.68, -0.16, 0.62],
      [0.52, 0.88, -0.3, 0.5],
    ];
    tineSpecs.forEach(([tineX, tineY, tineZ, tineLength]) => {
      const tine = cylinder(0.01, 0.028, tineLength, 5, 'bone',
        [tineX * sideSign, tineY, tineZ], 'matte');
      tine.rotation.z = -0.3 * sideSign;
      tine.rotation.x = 0.35;
      head.add(tine);
    });
  });
  const moon = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), emissiveMaterial('emberGlow', 1.9));
  moon.position.set(0, 0.78, -0.05);
  head.add(moon);
  const moonRing = torus(0.16, 0.012, 'bonePale', [0, 0.78, -0.05], 'matte');
  head.add(moonRing);

  const tail = limb(0.06, 0.02, 0.5, hide, [0, 0.14, -0.78], 'cloth');
  tail.rotation.x = 1.2;
  body.add(tail);

  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  const legPositions: Array<[number, number]> = [
    [-0.18, 0.45],
    [0.18, 0.45],
    [-0.17, -0.48],
    [0.17, -0.48],
  ];
  legPositions.forEach(([legX, legZ]) => {
    const hip = new THREE.Group();
    hip.position.set(legX, -0.2, legZ);
    hip.add(limb(0.09, 0.05, 0.52, hide, [0, -0.24, 0], 'cloth'));
    const knee = new THREE.Group();
    knee.position.set(0, -0.5, 0);
    knee.add(limb(0.045, 0.032, 0.46, 'bonePale', [0, -0.2, 0.01], 'cloth'));
    knee.add(box(0.08, 0.09, 0.15, 'hairBlack', [0, -0.45, 0.04], 'matte'));
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
    knees.push(knee);
  });

  return {
    group, body, head,
    armLeft: legs[0], armRight: legs[1],
    legs, knees, elbows: [], heightMeters: 2.3,
  };
}

// Shared spider rig: Widow of the Cellar (boss) and her spiderlings
// (enemy, scaled down in data) reuse one builder, never duplicate.
// Bulbous abdomen, eight jointed legs, fang cluster, eye cluster;
// the widow adds the hourglass mark, bone crown, veil silk, egg sacs.
export function createSpiderParts(options: { widow?: boolean } = {}): BossRigParts {
  const widow = options.widow ?? false;
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = widow ? 0.78 : 0.62;
  group.add(body);
  const chitin = widow ? 'crowBlack' : 'clothDark';

  // Abdomen: big teardrop behind, cephalothorax in front.
  body.add(ball(0.52, 0.46, 0.68, chitin, [0, 0.08, -0.52], 'cloth', 8, 6));
  body.add(ball(0.34, 0.3, 0.4, chitin, [0, 0, 0.28], 'cloth', 8, 6));
  body.add(cylinder(0.16, 0.22, 0.34, 7, chitin, [0, 0.02, -0.08], 'cloth'));
  const waist = body.children[body.children.length - 1] as THREE.Mesh;
  waist.rotation.x = Math.PI / 2;
  // Abdomen banding + spinnerets + silk strands.
  for (let bandIndex = 0; bandIndex < 4; bandIndex += 1) {
    const band = torus(0.44 - bandIndex * 0.05, 0.02, widow ? 'capeRedDark' : 'clothGrey',
      [0, 0.1, -0.28 - bandIndex * 0.22], 'cloth');
    band.scale.set(1, 0.9, 1);
    body.add(band);
  }
  [-1, 1].forEach((sideSign) => {
    const spinneret = cone(0.05, 0.22, 5, 'bonePale', [0.09 * sideSign, -0.02, -1.18], 'matte');
    spinneret.rotation.x = -1.9;
    body.add(spinneret);
  });
  if (widow) {
    // Hourglass mark on the abdomen top.
    const markTop = cone(0.16, 0.3, 4, 'bloodRed', [0, 0.52, -0.42], 'matte');
    markTop.rotation.x = Math.PI / 2;
    markTop.scale.y = 0.35;
    body.add(markTop);
    const markBottom = cone(0.16, 0.3, 4, 'bloodRed', [0, 0.5, -0.74], 'matte');
    markBottom.rotation.x = -Math.PI / 2;
    markBottom.scale.y = 0.35;
    body.add(markBottom);
    // Bone crown spines + veil silk sheets off the abdomen.
    for (let crownIndex = 0; crownIndex < 5; crownIndex += 1) {
      const angle = (crownIndex / 4 - 0.5) * 1.5;
      const crownSpine = spike(0.045, 0.42 - Math.abs(crownIndex - 2) * 0.07, 'bone',
        [Math.sin(angle) * 0.3, 0.42, 0.3 - Math.abs(crownIndex - 2) * 0.05], 'matte');
      crownSpine.rotation.z = -Math.sin(angle) * 0.7;
      crownSpine.rotation.x = -0.35;
      body.add(crownSpine);
    }
    [-1, 1].forEach((sideSign) => {
      const veil = taperedBox(0.03, 0.06, 0.7, 0.5, 0.85, 'bonePale',
        [0.5 * sideSign, -0.18, -0.62], 'cloth');
      veil.rotation.z = 0.22 * sideSign;
      body.add(veil);
      // Egg sacs slung under the abdomen.
      body.add(ball(0.17, 0.2, 0.17, 'bonePale', [0.28 * sideSign, -0.42, -0.72], 'cloth', 7, 5));
      body.add(ball(0.12, 0.14, 0.12, 'clothGrey', [0.4 * sideSign, -0.34, -0.4], 'cloth', 6, 5));
    });
  }

  const head = new THREE.Group();
  head.position.set(0, 0.02, 0.62);
  body.add(head);
  head.add(ball(0.24, 0.2, 0.22, chitin, [0, 0, 0], 'cloth', 7, 5));
  // Eye cluster: two big, four small, all ember.
  bossEyes(head, 0.09, 0.08, 0.19, 'emberOrange', 0.045);
  [-0.16, -0.05, 0.05, 0.16].forEach((eyeX) => {
    const smallEye = new THREE.Mesh(new THREE.OctahedronGeometry(0.018), emissiveMaterial('emberOrange', 2));
    smallEye.position.set(eyeX, 0.16, 0.16);
    head.add(smallEye);
  });
  // Chelicerae + paired fangs + pedipalps.
  [-1, 1].forEach((sideSign) => {
    head.add(ball(0.09, 0.11, 0.13, chitin, [0.12 * sideSign, -0.08, 0.14], 'cloth', 6, 5));
    const fang = cone(0.035, widow ? 0.34 : 0.24, 5, 'bone', [0.11 * sideSign, -0.26, 0.24], 'matte');
    fang.rotation.x = Math.PI - 0.35;
    head.add(fang);
    const palp = limb(0.035, 0.02, 0.34, chitin, [0.24 * sideSign, -0.14, 0.18], 'cloth');
    palp.rotation.z = 0.7 * sideSign;
    palp.rotation.x = 0.5;
    head.add(palp);
  });

  // Eight jointed legs, splayed; knees bend up then down to the floor.
  const legs: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  [-1, 1].forEach((sideSign) => {
    for (let legIndex = 0; legIndex < 4; legIndex += 1) {
      const hip = new THREE.Group();
      hip.position.set(0.3 * sideSign, -0.05, 0.42 - legIndex * 0.3);
      const upper = limb(0.055, 0.04, 0.62, chitin, [0.26 * sideSign, 0.14, 0], 'cloth');
      upper.rotation.z = 1.15 * sideSign;
      hip.add(upper);
      const knee = new THREE.Group();
      knee.position.set(0.55 * sideSign, 0.3, 0);
      knee.add(ball(0.055, 0.055, 0.055, chitin, [0, 0, 0], 'cloth', 6, 5));
      const lower = limb(0.038, 0.018, 0.85, chitin, [0.14 * sideSign, -0.38, 0], 'cloth');
      lower.rotation.z = 0.32 * sideSign;
      knee.add(lower);
      const footClaw = cone(0.02, 0.14, 4, 'bone', [0.3 * sideSign, -0.8, 0.02], 'matte');
      footClaw.rotation.x = 1.3;
      knee.add(footClaw);
      hip.add(knee);
      hip.rotation.y = (legIndex - 1.5) * 0.34 * sideSign;
      body.add(hip);
      legs.push(hip);
      knees.push(knee);
    }
  });

  return {
    group, body, head,
    armLeft: legs[0], armRight: legs[4],
    legs, knees, elbows: [], heightMeters: widow ? 1.5 : 1.15,
  };
}

export function createWidowOfTheCellar(): BossRigParts {
  return createSpiderParts({ widow: true });
}
