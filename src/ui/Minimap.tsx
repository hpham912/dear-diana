import { useEffect, useRef } from 'react';
import {
  MINIMAP_MARKER_COLORS,
  markerVisible,
  worldToMinimap,
  type MinimapState,
} from '../game/minimap';

// Common minimap component — every act/zone reuses it; only the
// definition + state change. Explored-area reveal, hero arrow,
// enemy/boss/event/exit markers (visibility rules in game/minimap.ts).

interface MinimapProps {
  state: MinimapState | null;
  sizePixels?: number;
}

export function Minimap({ state, sizePixels = 168 }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !state) {
      return;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }
    const { definition, grid } = state;
    const cellWidth = sizePixels / grid.columns;
    const cellHeight = sizePixels / grid.rows;

    // Unexplored fog.
    context.fillStyle = 'rgba(8, 12, 8, 0.92)';
    context.fillRect(0, 0, sizePixels, sizePixels);

    // Explored ground.
    context.fillStyle = 'rgba(63, 92, 58, 0.85)';
    for (let row = 0; row < grid.rows; row += 1) {
      for (let column = 0; column < grid.columns; column += 1) {
        if (grid.cells[row * grid.columns + column]) {
          context.fillRect(column * cellWidth, row * cellHeight, cellWidth + 0.5, cellHeight + 0.5);
        }
      }
    }

    const toPixels = (worldX: number, worldZ: number): [number, number] => {
      const { mapX, mapY } = worldToMinimap(definition, worldX, worldZ);
      return [mapX * sizePixels, mapY * sizePixels];
    };

    // Exits: green diamonds; locked gates dimmed.
    definition.exits.forEach((exit) => {
      const [pixelX, pixelY] = toPixels(exit.worldX, exit.worldZ);
      const locked =
        exit.gateBossId !== undefined && !state.defeatedBossIds.includes(exit.gateBossId);
      context.fillStyle = locked ? 'rgba(120,120,110,0.7)' : MINIMAP_MARKER_COLORS.exit;
      context.beginPath();
      context.moveTo(pixelX, pixelY - 6);
      context.lineTo(pixelX + 5, pixelY);
      context.lineTo(pixelX, pixelY + 6);
      context.lineTo(pixelX - 5, pixelY);
      context.closePath();
      context.fill();
    });

    // Markers (points of interest + dynamic: enemies, events, loot...).
    const allMarkers = [...definition.pointsOfInterest, ...state.markers];
    allMarkers.forEach((marker) => {
      if (!markerVisible(marker, definition, grid)) {
        return;
      }
      const [pixelX, pixelY] = toPixels(marker.worldX, marker.worldZ);
      context.fillStyle = MINIMAP_MARKER_COLORS[marker.kind];
      const radius = marker.kind === 'boss' ? 5 : marker.kind === 'event' ? 4.5 : 3;
      context.beginPath();
      context.arc(pixelX, pixelY, radius, 0, Math.PI * 2);
      context.fill();
      if (marker.kind === 'boss' || marker.kind === 'event') {
        context.strokeStyle = 'rgba(0,0,0,0.65)';
        context.lineWidth = 1.2;
        context.stroke();
      }
    });

    // Hero arrow, rotated to facing. World -Z (north) is map up;
    // hero rotationY 0 faces +Z (south/down on the map).
    const [heroX, heroY] = toPixels(state.heroWorldX, state.heroWorldZ);
    const arrowAngle = Math.atan2(
      Math.sin(state.heroRotationY),
      -Math.cos(state.heroRotationY),
    );
    context.save();
    context.translate(heroX, heroY);
    context.rotate(arrowAngle);
    context.fillStyle = MINIMAP_MARKER_COLORS.hero;
    context.strokeStyle = 'rgba(0,0,0,0.8)';
    context.lineWidth = 1.2;
    context.beginPath();
    context.moveTo(0, -7);
    context.lineTo(4.5, 5);
    context.lineTo(0, 2.5);
    context.lineTo(-4.5, 5);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();

    // Frame.
    context.strokeStyle = 'rgba(216, 212, 200, 0.35)';
    context.lineWidth = 1;
    context.strokeRect(0.5, 0.5, sizePixels - 1, sizePixels - 1);
  }, [state, sizePixels]);

  return (
    <canvas
      ref={canvasRef}
      width={sizePixels}
      height={sizePixels}
      className="rounded bg-black/60 backdrop-blur-sm"
      aria-label="Minimap"
    />
  );
}
