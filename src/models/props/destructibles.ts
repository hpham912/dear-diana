import * as THREE from 'three';
import { ball, box, cone, cylinder, torus } from '../helpers';
import { emissiveMaterial, material, type PaletteKey } from '../materials';

// Destructible props: barrels, crates, pots, shrine lanterns.
// Diablo-style: attack/skills break them, they burst into shards and
// sometimes drop gold/potions/loot (drop tables in data/loot.ts,
// break handling in the engine).

export type DestructibleKind = 'barrel' | 'crate' | 'pot' | 'shrine-lantern';

export interface DestructibleShard {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
}

export interface DestructibleProp {
  kind: DestructibleKind;
  group: THREE.Group;
  intactGroup: THREE.Group;
  shardGroup: THREE.Group;
  shards: DestructibleShard[];
  radiusMeters: number;
  maxHealth: number;
  health: number;
  broken: boolean;
  // Hide the intact model, reveal shards with burst velocities.
  // Returns false if already broken.
  breakProp(random?: () => number): boolean;
}

const DESTRUCTIBLE_HEALTH: Record<DestructibleKind, number> = {
  barrel: 10,
  crate: 14,
  pot: 6,
  'shrine-lantern': 22,
};

const DESTRUCTIBLE_RADIUS: Record<DestructibleKind, number> = {
  barrel: 0.42,
  crate: 0.48,
  pot: 0.36,
  'shrine-lantern': 0.45,
};

const SHARD_COLORS: Record<DestructibleKind, PaletteKey[]> = {
  barrel: ['wood', 'woodDark', 'ironDark'],
  crate: ['wood', 'woodDark'],
  pot: ['emeraldDeep', 'stone', 'emerald'],
  'shrine-lantern': ['stone', 'stoneDark', 'stoneLight'],
};

function buildBarrel(): THREE.Group {
  const barrel = new THREE.Group();
  // Staved body: slightly bulged cylinder + vertical stave seams.
  barrel.add(cylinder(0.3, 0.3, 0.78, 10, 'wood', [0, 0.39, 0], 'cloth'));
  const bulge = cylinder(0.345, 0.345, 0.34, 10, 'wood', [0, 0.39, 0], 'cloth');
  barrel.add(bulge);
  for (let staveIndex = 0; staveIndex < 8; staveIndex += 1) {
    const angle = (staveIndex / 8) * Math.PI * 2;
    barrel.add(
      box(0.025, 0.76, 0.025, 'woodDark', [
        Math.cos(angle) * 0.325,
        0.39,
        Math.sin(angle) * 0.325,
      ], 'cloth'),
    );
  }
  [0.14, 0.64].forEach((bandY) => {
    const band = torus(0.335, 0.022, 'ironDark', [0, bandY, 0], 'metal');
    band.rotation.x = Math.PI / 2;
    barrel.add(band);
  });
  barrel.add(cylinder(0.29, 0.29, 0.04, 10, 'woodDark', [0, 0.8, 0], 'cloth')); // lid
  return barrel;
}

function buildCrate(): THREE.Group {
  const crate = new THREE.Group();
  crate.add(box(0.72, 0.72, 0.72, 'wood', [0, 0.36, 0], 'cloth'));
  // Edge frame on all vertical corners + top/bottom rims.
  [-1, 1].forEach((sideX) => {
    [-1, 1].forEach((sideZ) => {
      crate.add(box(0.09, 0.76, 0.09, 'woodDark', [0.345 * sideX, 0.38, 0.345 * sideZ], 'cloth'));
    });
  });
  [0.04, 0.72].forEach((rimY) => {
    crate.add(box(0.78, 0.09, 0.78, 'woodDark', [0, rimY, 0], 'cloth'));
  });
  // Diagonal brace on the front face.
  const brace = box(0.1, 0.92, 0.04, 'woodDark', [0, 0.38, 0.375], 'cloth');
  brace.rotation.z = 0.72;
  crate.add(brace);
  const braceBack = box(0.1, 0.92, 0.04, 'woodDark', [0, 0.38, -0.375], 'cloth');
  braceBack.rotation.z = -0.72;
  crate.add(braceBack);
  return crate;
}

function buildPot(): THREE.Group {
  const pot = new THREE.Group();
  // Lathe-ish body from stacked tapered cylinders, emerald glaze band.
  pot.add(cylinder(0.2, 0.13, 0.16, 9, 'stone', [0, 0.08, 0]));
  pot.add(cylinder(0.3, 0.2, 0.3, 9, 'stone', [0, 0.3, 0]));
  pot.add(cylinder(0.24, 0.3, 0.16, 9, 'emeraldDeep', [0, 0.52, 0]));
  pot.add(cylinder(0.17, 0.2, 0.14, 9, 'stone', [0, 0.66, 0]));
  const rim = torus(0.175, 0.028, 'emerald', [0, 0.74, 0]);
  rim.rotation.x = Math.PI / 2;
  pot.add(rim);
  // Dark opening.
  pot.add(cylinder(0.15, 0.15, 0.02, 9, 'clothDark', [0, 0.735, 0], 'cloth'));
  return pot;
}

function buildShrineLantern(): THREE.Group {
  const lantern = new THREE.Group();
  lantern.add(box(0.52, 0.14, 0.52, 'stoneDark', [0, 0.07, 0])); // base
  lantern.add(cylinder(0.11, 0.14, 0.55, 7, 'stone', [0, 0.41, 0])); // pillar
  lantern.add(box(0.44, 0.1, 0.44, 'stoneDark', [0, 0.73, 0])); // platform
  // Light box: stone frame with ember-glow windows.
  lantern.add(box(0.36, 0.34, 0.36, 'stone', [0, 0.95, 0]));
  const glowWindow = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.22, 0.38),
    emissiveMaterial('emberGlow', 2),
  );
  glowWindow.position.set(0, 0.95, 0);
  glowWindow.name = 'torch-flame'; // engine flickers it like torches
  lantern.add(glowWindow);
  const glowWindowSide = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.22, 0.24),
    emissiveMaterial('emberOrange', 1.7),
  );
  glowWindowSide.position.set(0, 0.95, 0);
  glowWindowSide.name = 'torch-flame';
  lantern.add(glowWindowSide);
  // Curved-look roof: 4-sided cone + jewel.
  const roof = cone(0.42, 0.3, 4, 'stoneDark', [0, 1.27, 0]);
  roof.rotation.y = Math.PI / 4;
  lantern.add(roof);
  lantern.add(ball(0.07, 0.09, 0.07, 'stoneLight', [0, 1.48, 0], 'matte', 7, 5));
  return lantern;
}

const BUILDERS: Record<DestructibleKind, () => THREE.Group> = {
  barrel: buildBarrel,
  crate: buildCrate,
  pot: buildPot,
  'shrine-lantern': buildShrineLantern,
};

function buildShards(kind: DestructibleKind): { shardGroup: THREE.Group; shards: DestructibleShard[] } {
  const shardGroup = new THREE.Group();
  shardGroup.visible = false;
  const shards: DestructibleShard[] = [];
  const colors = SHARD_COLORS[kind];
  const shardCount = kind === 'pot' ? 12 : 10;
  for (let shardIndex = 0; shardIndex < shardCount; shardIndex += 1) {
    const colorKey = colors[shardIndex % colors.length];
    const shardSize = 0.09 + (shardIndex % 4) * 0.035;
    const geometry =
      shardIndex % 3 === 0
        ? new THREE.TetrahedronGeometry(shardSize)
        : new THREE.BoxGeometry(shardSize * 1.6, shardSize * 0.5, shardSize);
    const mesh = new THREE.Mesh(geometry, material(colorKey));
    mesh.castShadow = true;
    const angle = (shardIndex / shardCount) * Math.PI * 2;
    mesh.position.set(Math.cos(angle) * 0.14, 0.32 + (shardIndex % 3) * 0.16, Math.sin(angle) * 0.14);
    mesh.rotation.set(shardIndex * 0.7, shardIndex * 1.1, shardIndex * 0.4);
    shardGroup.add(mesh);
    shards.push({
      mesh,
      velocity: new THREE.Vector3(),
      angularVelocity: new THREE.Vector3(),
    });
  }
  return { shardGroup, shards };
}

export function createDestructible(kind: DestructibleKind): DestructibleProp {
  const group = new THREE.Group();
  const intactGroup = BUILDERS[kind]();
  group.add(intactGroup);
  const { shardGroup, shards } = buildShards(kind);
  group.add(shardGroup);

  const prop: DestructibleProp = {
    kind,
    group,
    intactGroup,
    shardGroup,
    shards,
    radiusMeters: DESTRUCTIBLE_RADIUS[kind],
    maxHealth: DESTRUCTIBLE_HEALTH[kind],
    health: DESTRUCTIBLE_HEALTH[kind],
    broken: false,
    breakProp(random: () => number = Math.random): boolean {
      if (prop.broken) {
        return false;
      }
      prop.broken = true;
      prop.health = 0;
      intactGroup.visible = false;
      shardGroup.visible = true;
      shards.forEach((shard) => {
        const angle = random() * Math.PI * 2;
        const speed = 1.1 + random() * 1.8;
        shard.velocity.set(
          Math.cos(angle) * speed,
          2.2 + random() * 2.2,
          Math.sin(angle) * speed,
        );
        shard.angularVelocity.set(
          (random() - 0.5) * 14,
          (random() - 0.5) * 14,
          (random() - 0.5) * 14,
        );
      });
      return true;
    },
  };
  return prop;
}

// Advance shard physics; returns true while shards are still moving.
export function updateDestructibleShards(
  prop: DestructibleProp,
  deltaSeconds: number,
  elapsedSinceBreakSeconds: number,
): boolean {
  if (!prop.broken) {
    return false;
  }
  let stillMoving = false;
  prop.shards.forEach((shard) => {
    if (shard.mesh.position.y > 0.04 || shard.velocity.y > 0) {
      stillMoving = true;
      shard.velocity.y -= 9.8 * deltaSeconds;
      shard.mesh.position.addScaledVector(shard.velocity, deltaSeconds);
      if (shard.mesh.position.y < 0.04) {
        shard.mesh.position.y = 0.04;
        shard.velocity.set(0, 0, 0);
      }
      shard.mesh.rotation.x += shard.angularVelocity.x * deltaSeconds;
      shard.mesh.rotation.y += shard.angularVelocity.y * deltaSeconds;
      shard.mesh.rotation.z += shard.angularVelocity.z * deltaSeconds;
    }
  });
  // Debris lingers briefly, then the engine removes the prop.
  return stillMoving || elapsedSinceBreakSeconds < 2.5;
}
