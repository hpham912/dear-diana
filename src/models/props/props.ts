import * as THREE from 'three';
import { box, cone, cylinder } from '../helpers';
import { emissiveMaterial, material } from '../materials';

// Reusable environment props. Acts place these; they never build their own.

export function createTorch(): THREE.Group {
  const torch = new THREE.Group();
  torch.add(cylinder(0.035, 0.05, 1.1, 6, 'woodDark', [0, 0.55, 0])); // stake
  torch.add(cylinder(0.09, 0.06, 0.18, 6, 'ironDark', [0, 1.16, 0])); // cup
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 6), emissiveMaterial('emberGlow'));
  flame.position.set(0, 1.42, 0);
  flame.name = 'torch-flame'; // engine flickers flames by name
  torch.add(flame);
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 6), emissiveMaterial('emberOrange', 2.2));
  core.position.set(0, 1.36, 0);
  core.name = 'torch-flame';
  torch.add(core);
  return torch;
}

export function createDeadTree(): THREE.Group {
  const tree = new THREE.Group();
  const trunk = cylinder(0.09, 0.22, 2.6, 6, 'woodDark', [0, 1.3, 0]);
  trunk.rotation.z = 0.06;
  tree.add(trunk);
  // Gnarled bare branches.
  const branchSpecs: Array<{ height: number; angle: number; tilt: number; length: number }> = [
    { height: 1.7, angle: 0.4, tilt: 0.9, length: 1.1 },
    { height: 2.0, angle: 2.6, tilt: 1.0, length: 0.95 },
    { height: 2.3, angle: 4.4, tilt: 0.8, length: 0.8 },
    { height: 2.55, angle: 1.4, tilt: 0.55, length: 0.7 },
  ];
  branchSpecs.forEach((branchSpec) => {
    const branch = cylinder(0.02, 0.06, branchSpec.length, 5, 'woodDark', [0, branchSpec.length / 2, 0]);
    const branchPivot = new THREE.Group();
    branchPivot.position.set(0, branchSpec.height, 0);
    branchPivot.rotation.y = branchSpec.angle;
    branchPivot.rotation.z = branchSpec.tilt;
    branchPivot.add(branch);
    tree.add(branchPivot);
  });
  // Roots.
  for (let rootIndex = 0; rootIndex < 4; rootIndex += 1) {
    const root = cone(0.09, 0.55, 5, 'woodDark', [0, 0.08, 0]);
    const rootPivot = new THREE.Group();
    rootPivot.rotation.y = (rootIndex / 4) * Math.PI * 2 + 0.4;
    root.position.set(0.28, 0.06, 0);
    root.rotation.z = Math.PI / 2.3;
    rootPivot.add(root);
    tree.add(rootPivot);
  }
  return tree;
}

export function createStonePillar(): THREE.Group {
  const pillar = new THREE.Group();
  pillar.add(box(0.85, 0.3, 0.85, 'stoneDark', [0, 0.15, 0])); // base
  pillar.add(cylinder(0.3, 0.36, 2.4, 8, 'stone', [0, 1.5, 0])); // shaft
  pillar.add(box(0.8, 0.28, 0.8, 'stoneDark', [0, 2.84, 0])); // capital
  // Cracked band.
  pillar.add(cylinder(0.34, 0.34, 0.16, 8, 'stoneLight', [0, 1.9, 0]));
  return pillar;
}

export function createBrokenPillar(): THREE.Group {
  const pillar = new THREE.Group();
  pillar.add(box(0.85, 0.3, 0.85, 'stoneDark', [0, 0.15, 0]));
  const shaft = cylinder(0.3, 0.36, 1.1, 8, 'stone', [0, 0.85, 0]);
  pillar.add(shaft);
  // Jagged break + fallen chunk beside it.
  pillar.add(cone(0.3, 0.35, 7, 'stoneLight', [0, 1.55, 0]));
  const fallen = cylinder(0.28, 0.3, 0.9, 8, 'stone', [0.85, 0.3, 0.3]);
  fallen.rotation.z = Math.PI / 2;
  fallen.rotation.y = 0.5;
  pillar.add(fallen);
  return pillar;
}

export function createRock(): THREE.Group {
  const rock = new THREE.Group();
  const main = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), material('stone'));
  main.scale.set(1, 0.7, 0.85);
  main.position.y = 0.26;
  main.rotation.y = 0.7;
  main.castShadow = true;
  rock.add(main);
  return rock;
}
