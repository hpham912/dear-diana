import type { MinimapZoneDefinition } from '../game/minimap';
import { ACT1_ZONES } from './zones';

// Per-zone minimap data. Every act supplies definitions like these;
// the minimap system itself (game/minimap.ts + ui/Minimap.tsx) is
// shared and act-agnostic. Exits point north (-Z) along the route,
// secret branches east/west; gate exits carry their gate boss id so
// the map can dim them until the boss dies.

const STANDARD_BOUNDS = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };

function routeExits(zoneId: string): MinimapZoneDefinition['exits'] {
  const zone = ACT1_ZONES.find((candidate) => candidate.id === zoneId);
  if (!zone) {
    return [];
  }
  const exits: MinimapZoneDefinition['exits'] = [];
  if (zone.nextZoneId) {
    const nextZone = ACT1_ZONES.find((candidate) => candidate.id === zone.nextZoneId);
    exits.push({
      toZoneId: zone.nextZoneId,
      label: nextZone ? nextZone.name : zone.nextZoneId,
      worldX: 0,
      worldZ: -zone.worldSizeMeters.depth / 2 + 1.5,
      gateBossId: zone.gateBossId,
    });
  }
  if (zone.routeOrder > 1) {
    const previousZone = ACT1_ZONES.find(
      (candidate) => candidate.routeOrder === zone.routeOrder - 1,
    );
    if (previousZone) {
      exits.push({
        toZoneId: previousZone.id,
        label: previousZone.name,
        worldX: 0,
        worldZ: zone.worldSizeMeters.depth / 2 - 1.5,
      });
    }
  }
  return exits;
}

const SECRET_EXITS: Record<string, MinimapZoneDefinition['exits']> = {
  'emberfall-village': [
    { toZoneId: 'root-cellar', label: 'Root Cellar (secret)', worldX: 13.5, worldZ: 6 },
  ],
  'bamboo-thicket': [
    {
      toZoneId: 'moonlit-bamboo-clearing',
      label: 'Moonlit Clearing (secret)',
      worldX: -13.5,
      worldZ: -4,
    },
  ],
  'drowned-terraces': [
    { toZoneId: 'sunken-bell-shrine', label: 'Sunken Bell Shrine (secret)', worldX: 13.5, worldZ: -6 },
  ],
};

export const ACT1_MINIMAP_ZONES: Record<string, MinimapZoneDefinition> = Object.fromEntries(
  ACT1_ZONES.map((zone) => [
    zone.id,
    {
      zoneId: zone.id,
      bounds: {
        minX: -zone.worldSizeMeters.width / 2,
        maxX: zone.worldSizeMeters.width / 2,
        minZ: -zone.worldSizeMeters.depth / 2,
        maxZ: zone.worldSizeMeters.depth / 2,
      },
      exits: [...routeExits(zone.id), ...(SECRET_EXITS[zone.id] ?? [])],
      pointsOfInterest: [
        ...(zone.waypoint
          ? [
              {
                id: `${zone.id}-waypoint`,
                kind: 'waypoint' as const,
                worldX: -3,
                worldZ: 10,
                label: 'Waypoint',
              },
            ]
          : []),
        ...(zone.bossId
          ? [
              {
                id: `${zone.id}-boss`,
                kind: 'boss' as const,
                worldX: 0,
                worldZ: -10,
                label: zone.kind === 'secret' ? 'Secret boss' : 'Boss',
              },
            ]
          : []),
      ],
      revealRadiusMeters: 7,
      cellSizeMeters: 1,
    },
  ]),
);

// Playable Act 1 slice: one connected map, village (south) -> bridge
// -> Kiba arena (north). Bounds match acts/act1-forest/slice.ts.
export const ACT1_SLICE_MINIMAP: MinimapZoneDefinition = {
  zoneId: 'act1-slice',
  bounds: { minX: -12, maxX: 12, minZ: -34, maxZ: 26 },
  exits: [
    {
      toZoneId: 'bamboo-thicket',
      label: 'Bamboo Thicket (past Kiba)',
      worldX: 0,
      worldZ: -32,
      gateBossId: 'kiba-alpha',
    },
  ],
  pointsOfInterest: [
    { id: 'slice-village', kind: 'waypoint', worldX: 0, worldZ: 18, label: 'Emberfall Village' },
    { id: 'slice-bridge', kind: 'exit', worldX: 0, worldZ: -10, label: 'Old Bridge' },
    { id: 'slice-kiba', kind: 'boss', worldX: 0, worldZ: -24, label: 'Kiba' },
  ],
  revealRadiusMeters: 8,
  cellSizeMeters: 1.5,
};

export const DEMO_MINIMAP_DEFINITIONS: Record<string, MinimapZoneDefinition> = {
  'act1-forest': ACT1_SLICE_MINIMAP,
  'act2-crypt': {
    zoneId: 'act2-crypt',
    bounds: STANDARD_BOUNDS,
    exits: [{ toZoneId: 'corrupted-grove', label: 'The Corrupted Grove', worldX: 0, worldZ: 14.5 }],
    pointsOfInterest: [
      { id: 'crypt-boss', kind: 'boss', worldX: 0, worldZ: -10, label: 'Boss' },
    ],
    revealRadiusMeters: 6,
    cellSizeMeters: 1,
  },
};
