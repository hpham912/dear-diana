import * as THREE from 'three';
import { VerletCloth, type ClothMotion, type ClothUpdate } from '../cloth';

// Capes: origin at upper back, hangs down -Y. Main sheet is the
// common verlet cloth (models/cloth.ts) pinned along the shoulders,
// torn hem via per-column lengths + tear slits. Driven by hero
// motion + wind; drapes, trails running, swings on turns/whirlwind.

export type CapeMotion = ClothMotion;
export type CapeUpdate = ClothUpdate;

const CLOTH_COLUMNS = 10;
const CLOTH_ROWS = 10;
const COLUMN_LENGTHS = [1.0, 0.74, 1.04, 0.7, 0.97, 0.78, 1.06, 0.72, 0.95, 0.8];

function buildClothCape(): { group: THREE.Group; update: CapeUpdate } {
  const group = new THREE.Group();
  const initialPositions: THREE.Vector3[] = [];
  const colors = new Float32Array(CLOTH_COLUMNS * CLOTH_ROWS * 3);
  const baseColor = new THREE.Color(0x1b1e24);
  const accentColor = new THREE.Color(0x2e333c);
  const hemColor = new THREE.Color(0x121419);
  const vertexColor = new THREE.Color();

  for (let row = 0; row < CLOTH_ROWS; row += 1) {
    const rowFraction = row / (CLOTH_ROWS - 1);
    for (let column = 0; column < CLOTH_COLUMNS; column += 1) {
      const columnFraction = column / (CLOTH_COLUMNS - 1);
      const halfWidth = 0.235 + rowFraction * 0.21;
      const x = (columnFraction * 2 - 1) * halfWidth + 0.055;
      const shoulderWrap = Math.max(0, (columnFraction - 0.68) / 0.32);
      const pinY = 0.15 - Math.abs(columnFraction - 0.45) * 0.09;
      const pinZ = -0.055 + shoulderWrap * shoulderWrap * 0.1;
      const length = 1.52 * COLUMN_LENGTHS[column];
      const y = pinY - length * rowFraction;
      const z =
        pinZ -
        Math.sin(rowFraction * Math.PI) * 0.2 -
        rowFraction * 0.07 +
        Math.sin(column * 2.15) * 0.022 * rowFraction;
      initialPositions.push(new THREE.Vector3(x, y, z));
      const index = row * CLOTH_COLUMNS + column;
      const foldShade = 0.82 + Math.abs(Math.sin(column * 2.15)) * 0.3;
      vertexColor
        .copy(baseColor)
        .lerp(accentColor, Math.max(0, Math.sin(column * 1.3 + row * 0.7)) * 0.35)
        .lerp(hemColor, rowFraction * rowFraction * 0.65)
        .multiplyScalar(foldShade);
      colors[index * 3] = vertexColor.r;
      colors[index * 3 + 1] = vertexColor.g;
      colors[index * 3 + 2] = vertexColor.b;
    }
  }

  const cloth = new VerletCloth({
    columns: CLOTH_COLUMNS,
    rows: CLOTH_ROWS,
    material: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
    initialPositions,
    columnLengths: COLUMN_LENGTHS.map((length) => Math.min(1, length)),
    tearColumns: [1, 4, 7],
    colors,
    // Torso/leg spheres keep the sheet behind the body.
    colliders: [
      [0, -0.15, 0.16, 0.36],
      [0, -0.65, 0.14, 0.34],
      [0, -1.15, 0.12, 0.32],
    ],
  });
  cloth.mesh.receiveShadow = true;
  group.add(cloth.mesh);
  // Pins are fixed in cape-local space (shoulder line).
  cloth.setPins(initialPositions.slice(0, CLOTH_COLUMNS));
  cloth.reset(initialPositions);

  return {
    group,
    update: (deltaSeconds, motion) => cloth.update(deltaSeconds, motion),
  };
}

export function createCapeTattered(): THREE.Group {
  const cape = new THREE.Group();
  const cloth = buildClothCape();
  cape.add(cloth.group);
  cape.userData.updateCloth = cloth.update;
  return cape;
}
