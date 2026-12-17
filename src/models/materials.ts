import * as THREE from 'three';

// Shared palette + materials for the whole game. One material per
// color/finish, reused by every model — never create one-off materials
// in a model file.
//
// Dark and grim: dark worn steel, desaturated browns/greys, deep emerald
// accents (lamellar lacing, obi sash, cloak lining, shield face), warm
// torchlight as the only warm accent. Steel is a blue-grey, never brown —
// if it reads copper in a screenshot the lighting is wrong, not the palette.
export const PALETTE = {
  // Steel / iron (cool greys only)
  steelBlack: 0x23272c,
  steelDark: 0x333a41,
  steel: 0x4d565f,
  steelLight: 0x79838c,
  silver: 0xaeb6bd,
  ironDark: 0x2c3136,
  iron: 0x4a5158,
  ironLight: 0x7d868f,
  steelBlue: 0x3d4a55,
  // Emerald accents
  emeraldDeep: 0x0d3527,
  emerald: 0x12452c,
  emeraldBright: 0x1a6b42,
  emeraldPale: 0x3f9a6b,
  // Cloth / leather / skin / hair
  leatherBrown: 0x4a3524,
  leatherDark: 0x2e2016,
  clothGrey: 0x45423d,
  clothDark: 0x27251f,
  clothGreenDark: 0x243028,
  skinPale: 0x9c7a5a,
  skinShadow: 0x7a5c42,
  skinDeep: 0x5a4130,
  hairGrey: 0x707478,
  furDark: 0x1c1e21,
  furMid: 0x35393e,
  furPale: 0x6e7168,
  barkDark: 0x2a1d13,
  barkMid: 0x4a3421,
  mossDark: 0x24351f,
  hairBlack: 0x15171b,
  bone: 0xb8b0a0,
  // World
  woodDark: 0x3d2c1e,
  wood: 0x5a4230,
  stoneDark: 0x35373b,
  stone: 0x4c4f54,
  stoneLight: 0x676b70,
  forestGreenDark: 0x1a2a1c,
  forestGreen: 0x29402a,
  forestGreenSickly: 0x3d5638,
  pineGreen: 0x1e3a26,
  pineGreenLight: 0x24452b,
  // Village / slice world
  thatchDark: 0x3a2d1e,
  thatch: 0x4c3b26,
  plaster: 0x8a7f6d,
  plasterDark: 0x6e6355,
  toriiRed: 0x54241e,
  toriiRedDark: 0x3e1a15,
  dirtPath: 0x443829,
  plazaStone: 0x2d353d,
  waterDark: 0x14262b,
  waterPale: 0x1d3a40,
  mossStone: 0x46523f,
  windowGlow: 0xffb45e,
  // Village firelight: hearths, lanterns, windows, torches. Warm only.
  firelightAmber: 0xffa63d,
  firelightDeep: 0xd96a26,
  firelightPale: 0xffd9a0,
  // Accents
  emberOrange: 0xd96a26,
  emberGlow: 0xff9a3c,
  bloodRed: 0x6e1f1f,
  cordRed: 0x5e2a20,
  capeDark: 0x33423a,
  capeRedDark: 0x3d1a1e,
  goldDull: 0x8a6f35,
  goldBright: 0xb08d3e,
  // Atmosphere / environment detail. GREEN GLOW = CORRUPTION ONLY
  // (wolves/Kiba cracks, spirits, the night the lanterns burned green).
  // Village light is warm firelight above — never use these for lanterns,
  // windows or torches in a living place.
  corruptionGreen: 0x3fe08a,
  corruptionGreenDeep: 0x1d9e5f,
  bambooGreen: 0x245434,
  bambooPale: 0x2e5c38,
  bambooDark: 0x1c4529,
  grassGreen: 0x244226,
  grassPale: 0x2f4f2c,
  fernGreen: 0x1a3d24,
  mossBright: 0x3d6631,
  wetStone: 0x2a323b,
  wetStoneDark: 0x22282e,
  bannerGreen: 0x1e4632,
  crowBlack: 0x101216,
  mountainFar: 0x1c2a30,
  mountainNear: 0x16241f,
  pagodaSilhouette: 0x14201c,
  mushroomGlow: 0x53e6a8, // corruption flora
  rustBrown: 0x54301d,
  rustOrange: 0x6e3d20,
  clothFaded: 0x5a5348,
  bonePale: 0x9a927e,
} as const;

export type PaletteKey = keyof typeof PALETTE;

// Finish controls how a color responds to light. Steel needs metalness +
// lower roughness or it reads as flat grey plastic; cloth/leather stay matte.
export type MaterialFinish = 'matte' | 'metal' | 'polished' | 'cloth';

const FINISH_SETTINGS: Record<MaterialFinish, { roughness: number; metalness: number }> = {
  matte: { roughness: 0.92, metalness: 0.04 },
  cloth: { roughness: 1, metalness: 0 },
  metal: { roughness: 0.46, metalness: 0.62 },
  polished: { roughness: 0.28, metalness: 0.78 },
};

const materialCache = new Map<string, THREE.MeshStandardMaterial>();

// Flat-shaded, untextured, shared. The whole game renders with these.
export function material(
  paletteKey: PaletteKey,
  finish: MaterialFinish = 'matte',
): THREE.MeshStandardMaterial {
  const cacheKey = `${paletteKey}:${finish}`;
  const cached = materialCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const settings = FINISH_SETTINGS[finish];
  const created = new THREE.MeshStandardMaterial({
    color: PALETTE[paletteKey],
    flatShading: true,
    roughness: settings.roughness,
    metalness: settings.metalness,
  });
  materialCache.set(cacheKey, created);
  return created;
}

// Double-sided variant for cloak sheets and other thin cloth.
export function clothSheetMaterial(paletteKey: PaletteKey): THREE.MeshStandardMaterial {
  const cacheKey = `${paletteKey}:sheet`;
  const cached = materialCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const created = new THREE.MeshStandardMaterial({
    color: PALETTE[paletteKey],
    flatShading: true,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  materialCache.set(cacheKey, created);
  return created;
}

// Emissive material for torch flames, glowing runes, ember eyes.
export function emissiveMaterial(paletteKey: PaletteKey, intensity = 1.6): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: PALETTE[paletteKey],
    emissive: PALETTE[paletteKey],
    emissiveIntensity: intensity,
    flatShading: true,
    roughness: 1,
  });
}
