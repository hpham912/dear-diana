// Common minimap system — shared UI/game layer, reused by every act.
// Data-driven per zone: each zone supplies bounds + exits + points of
// interest (data/minimap.ts); this file owns explored-area reveal,
// world->map transform, and marker types. Rendering lives in
// ui/Minimap.tsx; the engine feeds it hero/marker state.

export type MinimapMarkerKind =
  | 'hero'
  | 'enemy'
  | 'elite'
  | 'boss'
  | 'event'
  | 'exit'
  | 'waypoint'
  | 'ally'
  | 'destructible'
  | 'loot';

export interface MinimapMarker {
  id: string;
  kind: MinimapMarkerKind;
  worldX: number;
  worldZ: number;
  label?: string;
}

export interface MinimapExit {
  toZoneId: string;
  label: string;
  worldX: number;
  worldZ: number;
  // Locked exits (gate boss alive) render dimmed with a lock tint.
  gateBossId?: string;
}

export interface MinimapZoneDefinition {
  zoneId: string;
  // World-space rectangle the map covers (meters).
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  exits: MinimapExit[];
  pointsOfInterest: MinimapMarker[];
  // Reveal radius around the hero, in meters.
  revealRadiusMeters: number;
  // Explored-grid cell size, in meters.
  cellSizeMeters: number;
}

export interface ExploredGrid {
  zoneId: string;
  columns: number;
  rows: number;
  // Row-major explored flags.
  cells: boolean[];
}

export function createExploredGrid(definition: MinimapZoneDefinition): ExploredGrid {
  const columns = Math.ceil(
    (definition.bounds.maxX - definition.bounds.minX) / definition.cellSizeMeters,
  );
  const rows = Math.ceil(
    (definition.bounds.maxZ - definition.bounds.minZ) / definition.cellSizeMeters,
  );
  return { zoneId: definition.zoneId, columns, rows, cells: new Array(columns * rows).fill(false) };
}

// Reveal cells within radius of a world position. Returns true if the
// grid changed (so the UI only redraws when needed).
export function revealExplored(
  definition: MinimapZoneDefinition,
  grid: ExploredGrid,
  worldX: number,
  worldZ: number,
): boolean {
  let changed = false;
  const radiusCells = Math.ceil(definition.revealRadiusMeters / definition.cellSizeMeters);
  const centerColumn = Math.floor((worldX - definition.bounds.minX) / definition.cellSizeMeters);
  const centerRow = Math.floor((worldZ - definition.bounds.minZ) / definition.cellSizeMeters);
  for (let rowOffset = -radiusCells; rowOffset <= radiusCells; rowOffset += 1) {
    for (let columnOffset = -radiusCells; columnOffset <= radiusCells; columnOffset += 1) {
      const column = centerColumn + columnOffset;
      const row = centerRow + rowOffset;
      if (column < 0 || row < 0 || column >= grid.columns || row >= grid.rows) {
        continue;
      }
      const distanceMeters =
        Math.hypot(columnOffset, rowOffset) * definition.cellSizeMeters;
      if (distanceMeters > definition.revealRadiusMeters) {
        continue;
      }
      const cellIndex = row * grid.columns + column;
      if (!grid.cells[cellIndex]) {
        grid.cells[cellIndex] = true;
        changed = true;
      }
    }
  }
  return changed;
}

export function exploredFraction(grid: ExploredGrid): number {
  if (grid.cells.length === 0) {
    return 0;
  }
  return grid.cells.filter(Boolean).length / grid.cells.length;
}

// World position -> normalized map coordinates (0..1, y down like canvas).
// North (-Z) is up, matching the isometric camera's up direction.
export function worldToMinimap(
  definition: MinimapZoneDefinition,
  worldX: number,
  worldZ: number,
): { mapX: number; mapY: number } {
  const { bounds } = definition;
  return {
    mapX: (worldX - bounds.minX) / (bounds.maxX - bounds.minX),
    mapY: (worldZ - bounds.minZ) / (bounds.maxZ - bounds.minZ),
  };
}

export function isExploredAt(
  definition: MinimapZoneDefinition,
  grid: ExploredGrid,
  worldX: number,
  worldZ: number,
): boolean {
  const column = Math.floor((worldX - definition.bounds.minX) / definition.cellSizeMeters);
  const row = Math.floor((worldZ - definition.bounds.minZ) / definition.cellSizeMeters);
  if (column < 0 || row < 0 || column >= grid.columns || row >= grid.rows) {
    return false;
  }
  return grid.cells[row * grid.columns + column];
}

// Marker visibility rule (Diablo-style): bosses/exits/waypoints always
// show; enemies/events/loot only in explored area.
export function markerVisible(
  marker: MinimapMarker,
  definition: MinimapZoneDefinition,
  grid: ExploredGrid,
): boolean {
  if (marker.kind === 'hero' || marker.kind === 'boss' || marker.kind === 'exit' || marker.kind === 'waypoint') {
    return true;
  }
  return isExploredAt(definition, grid, marker.worldX, marker.worldZ);
}

export const MINIMAP_MARKER_COLORS: Record<MinimapMarkerKind, string> = {
  hero: '#f5eeda',
  enemy: '#c0392b',
  elite: '#e07f2e',
  boss: '#ff3b30',
  event: '#ffd60a',
  exit: '#3f9a6b',
  waypoint: '#6f9be0',
  ally: '#7ed491',
  destructible: '#a8876c',
  loot: '#e0c34f',
};

// Snapshot the engine streams to the Minimap component.
export interface MinimapState {
  definition: MinimapZoneDefinition;
  grid: ExploredGrid;
  heroWorldX: number;
  heroWorldZ: number;
  heroRotationY: number;
  markers: MinimapMarker[];
  defeatedBossIds: string[];
}
