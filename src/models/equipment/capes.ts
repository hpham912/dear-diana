import * as THREE from 'three';
import { ball, cylinder, plate, torus } from '../helpers';

// Capes: origin at upper back, hangs down -Y (see hero.ts conventions).
// The concept cloak drapes over the LEFT shoulder (+X), sweeps behind
// the body, and ends in a jagged tattered hem; emerald lining shows
// when it flaps. The main sheet is a verlet cloth grid (pinned along
// the shoulders) driven by hero motion + wind from hero.ts — a stiff
// static sheet read as cardboard, so it now drapes, trails when
// running, swings on turns, and settles with fold waves.

export interface CapeMotion {
  // Hero velocity in hero-local space (forward = +Z), meters/second.
  velocityX: number;
  velocityZ: number;
  // Facing turn rate, radians/second (positive = turning left).
  turnRate: number;
  // 0 idle .. 1 full run, for lift/flutter amount.
  speedFraction: number;
}

export type CapeUpdate = (deltaSeconds: number, motion: CapeMotion) => void;

const CLOTH_COLUMNS = 10;
const CLOTH_ROWS = 12;
// Torn hem: each column ends at a different length.
const COLUMN_LENGTHS = [0.94, 1.08, 0.87, 1.14, 0.97, 1.1, 0.89, 1.04, 0.95, 0.85];

interface ClothParticle {
  position: THREE.Vector3;
  previous: THREE.Vector3;
  pinned: boolean;
  pinPosition: THREE.Vector3;
}

interface ClothConstraint {
  first: number;
  second: number;
  restLength: number;
}

function buildClothCape(): { group: THREE.Group; update: CapeUpdate } {
  const group = new THREE.Group();
  const particles: ClothParticle[] = [];
  const constraints: ClothConstraint[] = [];

  const particleIndex = (column: number, row: number): number =>
    row * CLOTH_COLUMNS + column;

  for (let row = 0; row < CLOTH_ROWS; row += 1) {
    const rowFraction = row / (CLOTH_ROWS - 1);
    for (let column = 0; column < CLOTH_COLUMNS; column += 1) {
      const columnFraction = column / (CLOTH_COLUMNS - 1);
      // Width flares from shoulders to hem; whole sheet biased toward
      // the left shoulder (+X) where the concept cloak pours over.
      const halfWidth = 0.27 + rowFraction * 0.11;
      const x = (columnFraction * 2 - 1) * halfWidth + 0.03;
      // Pin row curves over the shoulders: left side wraps forward
      // (+Z, toward chest), right side sits behind the back.
      const shoulderWrap = Math.max(0, (columnFraction - 0.55) / 0.45);
      const pinY = 0.15 - Math.abs(columnFraction - 0.45) * 0.09;
      const pinZ = -0.045 + shoulderWrap * shoulderWrap * 0.17;
      const length = 1.16 * COLUMN_LENGTHS[column];
      const y = pinY - length * Math.pow(rowFraction, 0.92);
      // Initial drape: belly out behind the back, fold waves across.
      const z =
        pinZ -
        Math.sin(rowFraction * Math.PI) * 0.17 -
        rowFraction * 0.07 +
        Math.sin(column * 2.15) * 0.022 * rowFraction;
      const position = new THREE.Vector3(x, y, z);
      particles.push({
        position: position.clone(),
        previous: position.clone(),
        pinned: row === 0,
        pinPosition: new THREE.Vector3(x, pinY, pinZ),
      });
    }
  }

  const addConstraint = (first: number, second: number): void => {
    constraints.push({
      first,
      second,
      restLength: particles[first].position.distanceTo(particles[second].position),
    });
  };
  for (let row = 0; row < CLOTH_ROWS; row += 1) {
    for (let column = 0; column < CLOTH_COLUMNS; column += 1) {
      if (column + 1 < CLOTH_COLUMNS) {
        addConstraint(particleIndex(column, row), particleIndex(column + 1, row));
      }
      if (row + 1 < CLOTH_ROWS) {
        addConstraint(particleIndex(column, row), particleIndex(column, row + 1));
      }
      if (column + 1 < CLOTH_COLUMNS && row + 1 < CLOTH_ROWS) {
        addConstraint(particleIndex(column, row), particleIndex(column + 1, row + 1));
        addConstraint(particleIndex(column + 1, row), particleIndex(column, row + 1));
      }
    }
  }

  // Two skins sharing the particles: dark outer, emerald lining offset
  // toward the body so green flashes whenever the cloth flaps or folds.
  function buildSkin(isLining: boolean): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(CLOTH_COLUMNS * CLOTH_ROWS * 3);
    const colors = new Float32Array(CLOTH_COLUMNS * CLOTH_ROWS * 3);
    const baseColor = new THREE.Color(isLining ? 0x0f4426 : 0x1d2822);
    const accentColor = new THREE.Color(isLining ? 0x17663a : 0x2c3a31);
    const hemColor = new THREE.Color(isLining ? 0x0b3520 : 0x1c2620);
    const vertexColor = new THREE.Color();
    for (let row = 0; row < CLOTH_ROWS; row += 1) {
      const rowFraction = row / (CLOTH_ROWS - 1);
      for (let column = 0; column < CLOTH_COLUMNS; column += 1) {
        const index = particleIndex(column, row);
        // Fold shading baked per column + worn patches + darker hem.
        const foldShade = 0.82 + Math.abs(Math.sin(column * 2.15)) * 0.3;
        vertexColor.copy(baseColor).lerp(accentColor, Math.max(0, Math.sin(column * 1.3 + row * 0.7)) * 0.35);
        vertexColor.lerp(hemColor, rowFraction * rowFraction * 0.65);
        vertexColor.multiplyScalar(foldShade);
        colors[index * 3] = vertexColor.r;
        colors[index * 3 + 1] = vertexColor.g;
        colors[index * 3 + 2] = vertexColor.b;
      }
    }
    const indices: number[] = [];
    for (let row = 0; row + 1 < CLOTH_ROWS; row += 1) {
      for (let column = 0; column + 1 < CLOTH_COLUMNS; column += 1) {
        const topLeft = particleIndex(column, row);
        const topRight = particleIndex(column + 1, row);
        const bottomLeft = particleIndex(column, row + 1);
        const bottomRight = particleIndex(column + 1, row + 1);
        if (isLining) {
          indices.push(topLeft, bottomLeft, topRight, topRight, bottomLeft, bottomRight);
        } else {
          indices.push(topLeft, topRight, bottomLeft, topRight, bottomRight, bottomLeft);
        }
      }
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  const outerSkin = buildSkin(false);
  const liningSkin = buildSkin(true);
  group.add(outerSkin, liningSkin);

  function syncGeometry(): void {
    const outerPositions = outerSkin.geometry.getAttribute('position') as THREE.BufferAttribute;
    const liningPositions = liningSkin.geometry.getAttribute('position') as THREE.BufferAttribute;
    particles.forEach((particle, index) => {
      outerPositions.setXYZ(index, particle.position.x, particle.position.y, particle.position.z);
      // Lining sits a breath toward the body and slightly inset.
      liningPositions.setXYZ(
        index,
        particle.position.x * 0.985,
        particle.position.y + 0.004,
        particle.position.z + 0.009,
      );
    });
    outerPositions.needsUpdate = true;
    liningPositions.needsUpdate = true;
    outerSkin.geometry.computeVertexNormals();
    liningSkin.geometry.computeVertexNormals();
  }
  syncGeometry();

  let windTime = Math.random() * 20;
  const acceleration = new THREE.Vector3();
  const delta = new THREE.Vector3();

  function simulateStep(stepSeconds: number, motion: CapeMotion): void {
    windTime += stepSeconds;
    // Wind: slow gusts + flutter, stronger when running (airflow).
    const gust = 0.55 + Math.sin(windTime * 0.7) * 0.35 + Math.sin(windTime * 1.9) * 0.18;
    const airflow = motion.speedFraction;
    particles.forEach((particle, index) => {
      if (particle.pinned) {
        particle.position.copy(particle.pinPosition);
        particle.previous.copy(particle.pinPosition);
        return;
      }
      const row = Math.floor(index / CLOTH_COLUMNS);
      const rowFraction = row / (CLOTH_ROWS - 1);
      const column = index % CLOTH_COLUMNS;
      acceleration.set(
        // Lateral: wind sway + turn swing (cape lags behind a turn).
        Math.sin(windTime * 1.6 + column * 0.8) * 0.35 * gust * rowFraction -
          motion.velocityX * 2.4 -
          motion.turnRate * 1.5 * rowFraction,
        // Gravity, partly cancelled by lift when running fast.
        -7.6 + airflow * airflow * 1.15 * rowFraction,
        // Trail behind movement + wind pushing the hem out/back.
        -motion.velocityZ * 1.05 -
          (0.35 * gust + airflow * 0.85) * rowFraction +
          Math.sin(windTime * 2.6 + column * 1.4 + row * 0.5) * 0.5 * rowFraction * (0.4 + airflow),
      );
      delta.copy(particle.position).sub(particle.previous).multiplyScalar(0.982);
      particle.previous.copy(particle.position);
      particle.position.add(delta).addScaledVector(acceleration, stepSeconds * stepSeconds);
    });

    for (let iteration = 0; iteration < 3; iteration += 1) {
      constraints.forEach((constraint) => {
        const first = particles[constraint.first];
        const second = particles[constraint.second];
        delta.copy(second.position).sub(first.position);
        const distance = Math.max(delta.length(), 0.0001);
        const correction = ((distance - constraint.restLength) / distance) * 0.5;
        if (!first.pinned && !second.pinned) {
          first.position.addScaledVector(delta, correction);
          second.position.addScaledVector(delta, -correction);
        } else if (first.pinned && !second.pinned) {
          second.position.addScaledVector(delta, -correction * 2);
        } else if (!first.pinned && second.pinned) {
          first.position.addScaledVector(delta, correction * 2);
        }
      });
      // Body collision: cloth stays behind the torso/legs (front is
      // +Z), except the shoulder-wrap columns near the pin row.
      particles.forEach((particle, index) => {
        if (particle.pinned) {
          return;
        }
        const row = Math.floor(index / CLOTH_COLUMNS);
        const column = index % CLOTH_COLUMNS;
        const { position } = particle;
        const wrapsShoulder = column >= 7 && row <= 2;
        if (!wrapsShoulder && Math.abs(position.x) < 0.37 && position.y < 0.08 && position.y > -1.3) {
          const backLimit = position.y > -0.45 ? -0.035 : -0.075;
          if (position.z > backLimit) {
            position.z = backLimit;
          }
        }
        if (position.y < -1.46) {
          position.y = -1.46;
        }
      });
    }
  }

  function update(deltaSeconds: number, motion: CapeMotion): void {
    const clamped = Math.min(Math.max(deltaSeconds, 0), 1 / 30);
    if (clamped <= 0) {
      return;
    }
    const subSteps = 2;
    for (let step = 0; step < subSteps; step += 1) {
      simulateStep(clamped / subSteps, motion);
    }
    syncGeometry();
  }

  return { group, update };
}

export function createCapeTattered(): THREE.Group {
  const cape = new THREE.Group();

  const cloth = buildClothCape();
  cape.add(cloth.group);
  cape.userData.updateCloth = cloth.update;

  // Shoulder mantle draped over the left shoulder, wrapping to the
  // chest — the cloth pin row tucks under it so the join reads natural.
  const mantle = plate(
    [
      [-0.05, 0.16],
      [0.24, 0.13],
      [0.3, -0.05],
      [0.22, -0.34],
      [0.1, -0.2],
      [0.02, -0.38],
      [-0.06, -0.1],
    ],
    0.025,
    'capeDark',
    [0.14, 0.06, 0.1],
    'cloth',
  );
  mantle.rotation.set(0.35, -0.55, -0.15);
  cape.add(mantle);
  const mantleLining = plate(
    [
      [0, 0.1],
      [0.18, 0.08],
      [0.2, -0.12],
      [0.08, -0.26],
      [0, -0.08],
    ],
    0.02,
    'emerald',
    [0.2, 0.02, 0.16],
    'cloth',
  );
  mantleLining.rotation.set(0.35, -0.55, -0.15);
  cape.add(mantleLining);

  // Clasp: chain across the chest + emerald brooch on the left shoulder.
  const chain = torus(0.2, 0.011, 'goldDull', [0.02, 0.1, 0.13], 'metal', Math.PI * 0.9);
  chain.rotation.set(0.5, 0, Math.PI * 1.05);
  cape.add(chain);
  cape.add(ball(0.038, 0.038, 0.025, 'emeraldBright', [0.24, 0.12, 0.17], 'polished', 7, 5));
  const broochBack = cylinder(0.05, 0.05, 0.018, 9, 'goldDull', [0.24, 0.12, 0.155], 'metal');
  broochBack.rotation.x = Math.PI / 2;
  cape.add(broochBack);

  return cape;
}
