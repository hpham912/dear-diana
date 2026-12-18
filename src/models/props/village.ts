import * as THREE from 'three';
import { ball, box, cone, contactShadow, cylinder, limb, plate, taperedBox } from '../helpers';
import { emissiveMaterial, material, PALETTE, type PaletteKey } from '../materials';
import { createGlowSprite, createLightPool } from './environment';

// Shared village / Act 1 slice models: thatched houses, torii gates,
// stone lanterns, market stall, forge, bridge, fences, pines, and
// villager figures. Acts place these from the library (house rule:
// never build a duplicate model inside an act or the engine).
// All flat-shaded shared materials, low segment counts, no lights —
// lit windows/lanterns are emissive only, the engine's few lights do
// the rest (performance rule).

export interface VillageHouseOptions {
  widthMeters?: number;
  depthMeters?: number;
  wallHeightMeters?: number;
  roofPalette?: PaletteKey;
}

// Thatched-roof house: plaster walls, dark timber frame, glowing
// windows, stone footing. Front (+Z) has the door. Japanese village
// body with a slightly European steep roof pitch.
export function createVillageHouse(options: VillageHouseOptions = {}): THREE.Group {
  const width = options.widthMeters ?? 4.2;
  const depth = options.depthMeters ?? 3.6;
  const wallHeight = options.wallHeightMeters ?? 2.1;
  const roofPalette = options.roofPalette ?? 'thatchDark';
  const house = new THREE.Group();

  house.add(box(width + 0.3, 0.35, depth + 0.3, 'stoneDark', [0, 0.17, 0])); // footing
  house.add(box(width, wallHeight, depth, 'plasterDark', [0, 0.35 + wallHeight / 2, 0]));

  // Timber frame: corner posts + horizontal beams on the front face.
  const postOffsetX = width / 2 - 0.09;
  const postOffsetZ = depth / 2 - 0.09;
  [-postOffsetX, postOffsetX].forEach((postX) => {
    [-postOffsetZ, postOffsetZ].forEach((postZ) => {
      house.add(box(0.18, wallHeight, 0.18, 'woodDark', [postX, 0.35 + wallHeight / 2, postZ]));
    });
  });
  house.add(box(width, 0.16, 0.1, 'woodDark', [0, 0.35 + wallHeight - 0.08, depth / 2 + 0.02]));
  house.add(box(width, 0.14, 0.1, 'woodDark', [0, 0.75, depth / 2 + 0.02]));
  house.add(box(0.14, wallHeight, 0.1, 'woodDark', [-width / 4, 0.35 + wallHeight / 2, depth / 2 + 0.02]));
  house.add(box(0.14, wallHeight, 0.1, 'woodDark', [width / 4, 0.35 + wallHeight / 2, depth / 2 + 0.02]));

  // Door (dark, slightly ajar look via a lighter sliver) + step.
  house.add(box(0.85, 1.65, 0.08, 'woodDark', [0, 1.17, depth / 2 + 0.03]));
  house.add(box(0.08, 1.65, 0.09, 'wood', [0.34, 1.17, depth / 2 + 0.03]));
  house.add(box(1.1, 0.14, 0.5, 'stone', [0, 0.07, depth / 2 + 0.3]));

  // Lit windows either side of the door, with timber lattice bars.
  [-width / 3.1, width / 3.1].forEach((windowX) => {
    const windowPane = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.72, 0.05),
      emissiveMaterial('windowGlow', 1.5),
    );
    windowPane.position.set(windowX, 1.55, depth / 2 + 0.03);
    house.add(windowPane);
    house.add(box(0.06, 0.76, 0.07, 'woodDark', [windowX, 1.55, depth / 2 + 0.04]));
    house.add(box(0.76, 0.06, 0.07, 'woodDark', [windowX, 1.55, depth / 2 + 0.04]));
    const windowGlowSprite = createGlowSprite(PALETTE.firelightAmber, 1.15, 0.34);
    windowGlowSprite.position.set(windowX, 1.55, depth / 2 + 0.22);
    house.add(windowGlowSprite);
  });
  // Warm hearth-light spilling from the front of the house.
  const hearthPool = createLightPool(PALETTE.firelightDeep, 2.3, 0.2);
  hearthPool.position.set(0, 0.045, depth / 2 + 0.85);
  house.add(hearthPool);

  // Steep thatched roof: two sloped slabs + ridge beam + gable ends.
  const roofBaseY = 0.35 + wallHeight;
  const roofHeight = 1.55;
  const roofOverhang = 0.55;
  const slopeLength = Math.hypot(depth / 2 + roofOverhang, roofHeight);
  const slopeAngle = Math.atan2(roofHeight, depth / 2 + roofOverhang);
  [1, -1].forEach((sideSign) => {
    const slope = box(width + roofOverhang * 2, 0.16, slopeLength, roofPalette, [
      0,
      roofBaseY + roofHeight / 2,
      sideSign * (depth / 4 + roofOverhang / 2),
    ]);
    slope.rotation.x = sideSign * slopeAngle;
    house.add(slope);
    // Thatch layer lines.
    const layer = box(width + roofOverhang * 2 - 0.1, 0.07, slopeLength * 0.55, 'thatch', [
      0,
      roofBaseY + roofHeight * 0.32,
      sideSign * (depth / 4 + roofOverhang / 2 + 0.28),
    ]);
    layer.rotation.x = sideSign * slopeAngle;
    house.add(layer);
  });
  house.add(cylinder(0.11, 0.11, width + roofOverhang * 1.6, 6, 'woodDark', [0, roofBaseY + roofHeight + 0.05, 0]));
  const ridge = house.children[house.children.length - 1];
  ridge.rotation.z = Math.PI / 2;
  [-1, 1].forEach((sideSign) => {
    const gable = plate(
      [
        [-depth / 2, 0],
        [depth / 2, 0],
        [0, roofHeight],
      ],
      0.12,
      'plaster',
      [sideSign * (width / 2 - 0.06), roofBaseY, 0],
    );
    gable.rotation.y = Math.PI / 2;
    house.add(gable);
  });

  return house;
}

// Torii gate: two pillars, double lintel with upturned ends, center
// plaque. Weathered dark red — grim, not festival-bright.
export function createToriiGate(spanMeters = 5.2, heightMeters = 3.6): THREE.Group {
  const gate = new THREE.Group();
  const pillarOffsetX = spanMeters / 2;
  [-pillarOffsetX, pillarOffsetX].forEach((pillarX) => {
    const pillar = cylinder(0.17, 0.21, heightMeters, 8, 'toriiRedDark', [pillarX, heightMeters / 2, 0]);
    pillar.rotation.z = pillarX > 0 ? 0.035 : -0.035; // slight inward lean
    gate.add(pillar);
    gate.add(cylinder(0.3, 0.36, 0.32, 8, 'stoneDark', [pillarX, 0.16, 0])); // stone base
    gate.add(box(0.5, 0.16, 0.5, 'toriiRed', [pillarX, heightMeters - 0.55, 0])); // collar
  });
  // Top lintel (kasagi) with upturned ends.
  const topLintel = box(spanMeters + 1.5, 0.24, 0.34, 'toriiRed', [0, heightMeters + 0.12, 0]);
  gate.add(topLintel);
  [-1, 1].forEach((sideSign) => {
    const tip = box(0.55, 0.2, 0.32, 'toriiRed', [sideSign * (spanMeters / 2 + 0.85), heightMeters + 0.26, 0]);
    tip.rotation.z = sideSign * 0.38;
    gate.add(tip);
  });
  gate.add(box(spanMeters + 1.1, 0.17, 0.26, 'toriiRedDark', [0, heightMeters - 0.14, 0])); // shimaki
  gate.add(box(spanMeters + 0.4, 0.17, 0.24, 'toriiRed', [0, heightMeters - 0.85, 0])); // nuki
  gate.add(box(0.24, 0.72, 0.18, 'woodDark', [0, heightMeters - 0.5, 0])); // center plaque post
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.06), emissiveMaterial('goldDull', 0.35));
  plaque.position.set(0, heightMeters - 0.5, 0.14);
  gate.add(plaque);
  return gate;
}

// Stone lantern (toro): base, pillar, WARM firelight fire box, cap,
// jewel, glow sprite + ground light pool. Green is corruption only —
// these burn amber in a living village (intro: they turn green the
// night Diana is taken, then back). Named parts let the intro
// cinematic recolor flame/glow/pool together.
export function createStoneLantern(): THREE.Group {
  const lantern = new THREE.Group();
  lantern.add(box(0.58, 0.18, 0.58, 'wetStoneDark', [0, 0.09, 0]));
  lantern.add(cylinder(0.12, 0.16, 0.66, 6, 'mossStone', [0, 0.5, 0]));
  lantern.add(box(0.52, 0.13, 0.52, 'wetStone', [0, 0.89, 0])); // middle platform
  const fireBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.36, 0.36),
    emissiveMaterial('firelightAmber', 2.2),
  );
  fireBox.position.set(0, 1.14, 0);
  fireBox.name = 'lantern-flame'; // flicker + intro recolor
  lantern.add(fireBox);
  // Stone frame corners + lattice bars around the fire box.
  [-0.2, 0.2].forEach((cornerX) => {
    [-0.2, 0.2].forEach((cornerZ) => {
      lantern.add(box(0.08, 0.42, 0.08, 'wetStoneDark', [cornerX, 1.14, cornerZ]));
    });
  });
  lantern.add(box(0.05, 0.38, 0.44, 'wetStoneDark', [0, 1.14, 0]));
  lantern.add(box(0.44, 0.38, 0.05, 'wetStoneDark', [0, 1.14, 0]));
  const cap = cone(0.52, 0.34, 4, 'wetStoneDark', [0, 1.52, 0]);
  cap.rotation.y = Math.PI / 4;
  lantern.add(cap);
  lantern.add(ball(0.2, 0.06, 0.2, 'mossBright', [0.1, 1.62, 0.08], 'matte', 7, 5)); // moss on cap
  lantern.add(ball(0.09, 0.13, 0.09, 'mossStone', [0, 1.76, 0]));
  const glow = createGlowSprite(PALETTE.firelightAmber, 1.7, 0.46);
  glow.position.set(0, 1.14, 0);
  glow.name = 'lantern-glow';
  lantern.add(glow);
  const pool = createLightPool(PALETTE.firelightDeep, 1.9, 0.26);
  pool.name = 'lantern-pool';
  lantern.add(pool);
  return lantern;
}

// Market stall: posts, striped-look canopy (two-tone slabs), counter
// with crates and jars. Vendor stands behind the counter.
export function createMarketStall(): THREE.Group {
  const stall = new THREE.Group();
  [-1.15, 1.15].forEach((postX) => {
    stall.add(cylinder(0.06, 0.07, 2.15, 6, 'woodDark', [postX, 1.07, 0.55]));
    stall.add(cylinder(0.06, 0.07, 1.85, 6, 'woodDark', [postX, 0.92, -0.75]));
  });
  const canopy = box(2.9, 0.09, 1.9, 'capeRedDark', [0, 2.12, -0.1]);
  canopy.rotation.x = 0.16;
  stall.add(canopy);
  const canopyStripe = box(2.9, 0.1, 0.55, 'clothGrey', [0, 2.2, 0.42]);
  canopyStripe.rotation.x = 0.16;
  stall.add(canopyStripe);
  stall.add(box(2.5, 0.12, 0.85, 'wood', [0, 0.95, 0.35])); // counter top
  stall.add(box(2.3, 0.85, 0.7, 'woodDark', [0, 0.45, 0.35])); // counter body
  // Goods: jars, a crate, rolled cloth.
  stall.add(cylinder(0.14, 0.18, 0.34, 7, 'emerald', [-0.85, 1.18, 0.35]));
  stall.add(cylinder(0.11, 0.14, 0.27, 7, 'bloodRed', [-0.45, 1.15, 0.45]));
  stall.add(box(0.42, 0.3, 0.42, 'wood', [0.55, 1.16, 0.35]));
  const clothRoll = cylinder(0.09, 0.09, 0.7, 7, 'emeraldBright', [1.0, 1.1, 0.35]);
  clothRoll.rotation.z = Math.PI / 2;
  stall.add(clothRoll);
  // Hanging paper lantern.
  const hanging = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), emissiveMaterial('windowGlow', 1.3));
  hanging.scale.y = 1.25;
  hanging.position.set(-1.15, 1.72, 0.55);
  hanging.name = 'torch-flame';
  stall.add(hanging);
  const stallGlow = createGlowSprite(PALETTE.firelightAmber, 1.05, 0.38);
  stallGlow.position.copy(hanging.position);
  stall.add(stallGlow);
  return stall;
}

// Blacksmith forge lean-to: stone hearth with ember glow, anvil,
// quench barrel, sloped roof on posts.
export function createForge(): THREE.Group {
  const forge = new THREE.Group();
  [-1.3, 1.3].forEach((postX) => {
    forge.add(cylinder(0.07, 0.08, 2.3, 6, 'woodDark', [postX, 1.15, 0.7]));
    forge.add(cylinder(0.07, 0.08, 2.0, 6, 'woodDark', [postX, 1.0, -0.9]));
  });
  const roof = box(3.2, 0.12, 2.2, 'thatchDark', [0, 2.32, -0.1]);
  roof.rotation.x = 0.14;
  forge.add(roof);
  forge.add(box(1.5, 0.85, 0.9, 'stoneDark', [-0.55, 0.42, -0.55])); // hearth
  const coals = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.55), emissiveMaterial('emberOrange', 1.9));
  coals.position.set(-0.55, 0.92, -0.55);
  coals.name = 'torch-flame';
  forge.add(coals);
  forge.add(cylinder(0.2, 0.26, 1.1, 7, 'stone', [-0.55, 1.55, -0.75])); // chimney stub
  // Anvil on a stump.
  forge.add(cylinder(0.3, 0.34, 0.5, 8, 'woodDark', [0.75, 0.25, 0.15]));
  forge.add(box(0.72, 0.2, 0.3, 'iron', [0.75, 0.68, 0.15], 'metal'));
  forge.add(box(0.34, 0.22, 0.26, 'ironDark', [0.75, 0.5, 0.15], 'metal'));
  const anvilHorn = cone(0.13, 0.42, 6, 'ironLight', [1.28, 0.68, 0.15], 'metal');
  anvilHorn.rotation.z = -Math.PI / 2;
  forge.add(anvilHorn);
  // Quench barrel + sword rack.
  forge.add(cylinder(0.3, 0.26, 0.62, 9, 'wood', [1.35, 0.31, -0.7]));
  forge.add(box(0.08, 1.0, 0.5, 'woodDark', [-1.45, 0.5, 0.3]));
  [0, 1, 2].forEach((bladeIndex) => {
    const blade = box(0.045, 0.85, 0.09, 'steelLight', [-1.45, 0.75, 0.14 + bladeIndex * 0.16], 'polished');
    blade.rotation.z = 0.22;
    forge.add(blade);
  });
  return forge;
}

// Old bridge: mossy stone piers, low arched plank deck, rails, end
// posts with lanterns. Deck top stays near y=0.1 so the hero walks it
// without a height system; the arch reads from the rails/piers.
export function createOldBridge(lengthMeters = 6.4, widthMeters = 4.2): THREE.Group {
  const bridge = new THREE.Group();
  const halfLength = lengthMeters / 2;
  // Piers in the water.
  [-halfLength + 0.7, 0, halfLength - 0.7].forEach((pierZ) => {
    bridge.add(box(widthMeters - 0.5, 1.1, 0.8, 'mossStone', [0, -0.45, pierZ]));
  });
  // Deck planks, slight arch.
  const plankCount = 11;
  for (let plankIndex = 0; plankIndex < plankCount; plankIndex += 1) {
    const fraction = plankIndex / (plankCount - 1);
    const plankZ = -halfLength + fraction * lengthMeters;
    const archLift = Math.sin(fraction * Math.PI) * 0.22;
    const plank = box(widthMeters, 0.13, lengthMeters / plankCount + 0.04, plankIndex % 2 ? 'wood' : 'woodDark', [
      0,
      0.04 + archLift,
      plankZ,
    ]);
    plank.rotation.x = Math.cos(fraction * Math.PI) * 0.1;
    bridge.add(plank);
  }
  // Stone edge beams + wooden rails following the arch.
  [-1, 1].forEach((sideSign) => {
    const railX = sideSign * (widthMeters / 2 - 0.12);
    for (let segmentIndex = 0; segmentIndex < 5; segmentIndex += 1) {
      const fraction = segmentIndex / 4;
      const segmentZ = -halfLength + fraction * lengthMeters;
      const archLift = Math.sin(fraction * Math.PI) * 0.22;
      bridge.add(cylinder(0.07, 0.08, 0.85, 6, 'woodDark', [railX, 0.5 + archLift, segmentZ]));
      if (segmentIndex < 4) {
        const nextFraction = (segmentIndex + 1) / 4;
        const nextZ = -halfLength + nextFraction * lengthMeters;
        const nextLift = Math.sin(nextFraction * Math.PI) * 0.22;
        const railLength = Math.hypot(nextZ - segmentZ, nextLift - archLift);
        const rail = box(0.09, 0.09, railLength + 0.1, 'wood', [
          railX,
          0.92 + (archLift + nextLift) / 2,
          (segmentZ + nextZ) / 2,
        ]);
        rail.rotation.x = Math.atan2(archLift - nextLift, nextZ - segmentZ);
        bridge.add(rail);
      }
    }
    // End posts with hanging lanterns.
    [-halfLength - 0.15, halfLength + 0.15].forEach((postZ) => {
      bridge.add(box(0.24, 1.5, 0.24, 'stoneDark', [railX, 0.75, postZ]));
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.26), emissiveMaterial('firelightAmber', 2.0));
      lamp.position.set(railX, 1.62, postZ);
      lamp.name = 'lantern-flame';
      const lampGlow = createGlowSprite(PALETTE.firelightAmber, 1.25, 0.4);
      lampGlow.position.set(railX, 1.62, postZ);
      lampGlow.name = 'lantern-glow';
      bridge.add(lampGlow);
      bridge.add(lamp);
      const lampCap = cone(0.3, 0.2, 4, 'stoneDark', [railX, 1.86, postZ]);
      lampCap.rotation.y = Math.PI / 4;
      bridge.add(lampCap);
    });
  });
  return bridge;
}

// Split-rail fence segment along +X, length in meters.
export function createFenceSegment(lengthMeters = 3): THREE.Group {
  const fence = new THREE.Group();
  const postCount = Math.max(2, Math.round(lengthMeters / 1.5) + 1);
  for (let postIndex = 0; postIndex < postCount; postIndex += 1) {
    const postX = -lengthMeters / 2 + (postIndex / (postCount - 1)) * lengthMeters;
    const post = box(0.13, 1.05, 0.13, 'woodDark', [postX, 0.52, 0]);
    post.rotation.z = (postIndex % 2 ? 1 : -1) * 0.03;
    fence.add(post);
  }
  [0.82, 0.45].forEach((railY) => {
    const rail = box(lengthMeters, 0.09, 0.07, 'wood', [0, railY, 0.05]);
    rail.rotation.z = 0.015;
    fence.add(rail);
  });
  return fence;
}

// Dark pine: tapered trunk, layered cone canopy (deep green, grim).
export function createPineTree(scaleFactor = 1): THREE.Group {
  const pine = new THREE.Group();
  const trunk = cylinder(0.09, 0.2, 2.2, 6, 'woodDark', [0, 1.1, 0]);
  trunk.rotation.z = 0.04;
  pine.add(trunk);
  const canopyLayers: Array<[number, number, number]> = [
    [1.35, 1.7, 2.3],
    [1.05, 1.5, 3.15],
    [0.72, 1.3, 3.95],
    [0.4, 1.0, 4.65],
  ];
  canopyLayers.forEach(([radius, height, centerY], layerIndex) => {
    const canopy = cone(radius, height, 7, layerIndex % 2 ? 'pineGreenLight' : 'pineGreen', [
      (layerIndex % 2 ? 0.08 : -0.06),
      centerY,
      0,
    ]);
    canopy.rotation.y = layerIndex * 0.7;
    pine.add(canopy);
  });
  pine.scale.setScalar(scaleFactor);
  return pine;
}

export interface NpcFigureOptions {
  robePalette: PaletteKey;
  accentPalette: PaletteKey;
  hatStyle: 'straw' | 'hood' | 'topknot' | 'bun' | 'none';
  apron?: boolean;
  staff?: boolean;
  scaleFactor?: number;
}

// Villager figure: robe skirt, torso, arms, head with hat/hair.
// Returns a group whose child named 'npc-body' bobs gently (engine
// animates idle sway); facing is +Z.
export function createNpcFigure(options: NpcFigureOptions): THREE.Group {
  const figure = new THREE.Group();
  figure.add(contactShadow(0.48, 0.4));
  const body = new THREE.Group();
  body.name = 'npc-body';
  figure.add(body);

  body.add(taperedBox(0.42, 0.62, 0.34, 0.5, 0.95, options.robePalette, [0, 0.48, 0], 'cloth')); // robe skirt
  body.add(taperedBox(0.5, 0.42, 0.36, 0.34, 0.62, options.robePalette, [0, 1.24, 0], 'cloth')); // torso
  body.add(box(0.46, 0.13, 0.38, options.accentPalette, [0, 0.98, 0], 'cloth')); // sash
  if (options.apron) {
    body.add(box(0.4, 0.72, 0.05, 'leatherBrown', [0, 1.05, 0.2], 'cloth'));
  }
  // Crossed collar V.
  [-1, 1].forEach((sideSign) => {
    const collar = box(0.07, 0.3, 0.04, options.accentPalette, [sideSign * 0.07, 1.46, 0.19], 'cloth');
    collar.rotation.z = sideSign * 0.5;
    body.add(collar);
  });
  // Arms hanging, slightly bent forward (villager idle).
  [-1, 1].forEach((sideSign) => {
    const arm = limb(0.085, 0.06, 0.62, options.robePalette, [sideSign * 0.33, 1.18, 0.03], 'cloth');
    arm.rotation.z = sideSign * 0.16;
    arm.rotation.x = -0.12;
    body.add(arm);
    body.add(ball(0.065, 0.08, 0.065, 'skinPale', [sideSign * 0.38, 0.86, 0.1]));
  });
  // Head + face shadow.
  body.add(ball(0.155, 0.185, 0.16, 'skinPale', [0, 1.74, 0]));
  body.add(box(0.2, 0.05, 0.04, 'skinShadow', [0, 1.7, 0.145]));
  if (options.hatStyle === 'straw') {
    const hat = cone(0.34, 0.16, 9, 'thatch', [0, 1.9, 0]);
    body.add(hat);
  } else if (options.hatStyle === 'hood') {
    body.add(ball(0.19, 0.22, 0.19, options.accentPalette, [0, 1.78, -0.04], 'cloth'));
    body.add(ball(0.145, 0.17, 0.15, 'skinPale', [0, 1.73, 0.05]));
  } else if (options.hatStyle === 'topknot') {
    body.add(ball(0.16, 0.12, 0.16, 'hairBlack', [0, 1.86, -0.02]));
    body.add(cylinder(0.045, 0.055, 0.16, 6, 'hairBlack', [0, 1.99, -0.03]));
  } else if (options.hatStyle === 'bun') {
    body.add(ball(0.165, 0.13, 0.165, 'hairBlack', [0, 1.85, -0.03]));
    body.add(ball(0.09, 0.09, 0.09, 'hairBlack', [0, 1.95, -0.1]));
    body.add(box(0.3, 0.035, 0.035, 'goldDull', [0, 1.93, -0.1], 'metal')); // hair pin
  }
  if (options.staff) {
    const staff = cylinder(0.025, 0.03, 1.65, 6, 'woodDark', [0.44, 0.85, 0.14]);
    staff.rotation.z = 0.05;
    body.add(staff);
    body.add(ball(0.05, 0.07, 0.05, 'goldDull', [0.48, 1.72, 0.14], 'metal'));
  }
  // Feet.
  [-0.13, 0.13].forEach((footX) => {
    body.add(box(0.13, 0.07, 0.26, 'leatherDark', [footX, 0.035, 0.05], 'cloth'));
  });

  figure.scale.setScalar(options.scaleFactor ?? 1);
  // Shared material touch so unused import warnings never appear if
  // helpers change; material() is the palette entry point.
  void material;
  return figure;
}
