import * as THREE from 'three';

// Common lightweight verlet cloth (Hoang 2026-12-17: "cloth doesn't
// need super smooth, just moves — simple sway/flow, visible movement
// + performance"). One system reused by cape, cloak ribbons, robe
// panels, sleeves, sash tails, hakama hems and ponytail.
//
// A cloth is a small grid (cols x rows). The top row is pinned;
// pin positions are supplied each frame (bone anchors for hero
// pieces, fixed points for the cape). Everything else is verlet
// particles + distance constraints: 1 substep, 2 iterations, no
// allocations in the update loop. Total hero cloth is ~250
// particles, trivial for a phone.

export interface ClothMotion {
  // Hero velocity in hero-local space (forward = +Z), meters/second.
  velocityX: number;
  velocityZ: number;
  // Facing turn rate, radians/second.
  turnRate: number;
  // 0 idle .. 1 full sprint, for lift/flutter amount.
  speedFraction: number;
  // Spin rate (whirlwind / spin combos), radians/second signed.
  spinRate?: number;
  // Extra wind gust 0..1 (attack swings, slam shockwave).
  gust?: number;
}

export type ClothUpdate = (deltaSeconds: number, motion: ClothMotion) => void;

export interface ClothOptions {
  columns: number;
  rows: number;
  material: THREE.Material;
  // Initial particle positions, row-major, length columns*rows.
  initialPositions: THREE.Vector3[];
  // Per-column length scale for torn hems (default all 1). Columns
  // shorter than 1 end early: triangles below their length are cut.
  columnLengths?: number[];
  // Gravity scale (hair/sash lighter than cape).
  gravityScale?: number;
  // How strongly airflow/wind pushes this piece.
  windScale?: number;
  // Velocity damping 0..1 kept per step (lower = heavier settle).
  damping?: number;
  // Optional sphere colliders in cloth-parent space: [x,y,z,radius].
  colliders?: Array<[number, number, number, number]>;
  // Vertex colors, row-major RGB per particle (optional).
  colors?: Float32Array;
  // Cut diagonal slits toward the hem at these columns (torn look).
  tearColumns?: number[];
}

interface Particle {
  position: THREE.Vector3;
  previous: THREE.Vector3;
  pinned: boolean;
}

interface Constraint {
  first: number;
  second: number;
  restLength: number;
}

export class VerletCloth {
  readonly mesh: THREE.Mesh;
  private readonly columns: number;
  private readonly rows: number;
  private readonly particles: Particle[] = [];
  private readonly constraints: Constraint[] = [];
  private readonly gravityScale: number;
  private readonly windScale: number;
  private readonly damping: number;
  private readonly colliders: Array<[number, number, number, number]>;
  private readonly pinTargets: THREE.Vector3[] = [];
  private windTime = Math.random() * 20;
  private initialized = false;
  private readonly acceleration = new THREE.Vector3();
  private readonly delta = new THREE.Vector3();

  constructor(options: ClothOptions) {
    this.columns = options.columns;
    this.rows = options.rows;
    this.gravityScale = options.gravityScale ?? 1;
    this.windScale = options.windScale ?? 1;
    this.damping = options.damping ?? 0.972;
    this.colliders = options.colliders ?? [];

    for (let row = 0; row < this.rows; row += 1) {
      for (let column = 0; column < this.columns; column += 1) {
        const position = options.initialPositions[row * this.columns + column].clone();
        this.particles.push({
          position,
          previous: position.clone(),
          pinned: row === 0,
        });
        if (row === 0) this.pinTargets.push(position.clone());
      }
    }
    const addConstraint = (first: number, second: number): void => {
      this.constraints.push({
        first,
        second,
        restLength: this.particles[first].position.distanceTo(this.particles[second].position),
      });
    };
    for (let row = 0; row < this.rows; row += 1) {
      for (let column = 0; column < this.columns; column += 1) {
        const index = row * this.columns + column;
        if (column + 1 < this.columns) addConstraint(index, index + 1);
        if (row + 1 < this.rows) addConstraint(index, index + this.columns);
        // One shear diagonal keeps strips from collapsing sideways.
        if (column + 1 < this.columns && row + 1 < this.rows) {
          addConstraint(index, index + this.columns + 1);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(this.columns * this.rows * 3);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    if (options.colors) {
      geometry.setAttribute('color', new THREE.BufferAttribute(options.colors, 3));
    }
    const indices: number[] = [];
    const lengths = options.columnLengths ?? [];
    const tears = new Set(options.tearColumns ?? []);
    for (let row = 0; row + 1 < this.rows; row += 1) {
      for (let column = 0; column + 1 < this.columns; column += 1) {
        const rowFraction = (row + 1) / (this.rows - 1);
        const columnLength = Math.min(
          lengths[column] ?? 1,
          lengths[column + 1] ?? 1,
        );
        if (rowFraction > columnLength + 0.001) continue;
        if (tears.has(column) && row >= this.rows - 4) continue;
        const topLeft = row * this.columns + column;
        const topRight = topLeft + 1;
        const bottomLeft = topLeft + this.columns;
        const bottomRight = bottomLeft + 1;
        indices.push(topLeft, topRight, bottomLeft, topRight, bottomRight, bottomLeft);
      }
    }
    geometry.setIndex(indices);
    this.mesh = new THREE.Mesh(geometry, options.material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.syncGeometry();
  }

  // Snap the whole cloth to a shape (spawn/teleport/first frame):
  // positions row-major, same layout as initialPositions.
  reset(positions: THREE.Vector3[]): void {
    this.particles.forEach((particle, index) => {
      particle.position.copy(positions[index]);
      particle.previous.copy(positions[index]);
    });
    this.initialized = true;
    this.syncGeometry();
  }

  get isInitialized(): boolean {
    return this.initialized;
  }

  // pinPositions: top-row targets in cloth-parent space, one per
  // column. Called every frame before update().
  setPins(pinPositions: THREE.Vector3[]): void {
    pinPositions.forEach((position, column) => {
      this.pinTargets[column].copy(position);
    });
  }

  update(deltaSeconds: number, motion: ClothMotion): void {
    const step = Math.min(Math.max(deltaSeconds, 0), 1 / 30);
    if (step <= 0) return;
    this.windTime += step;
    const gust =
      0.6 +
      Math.sin(this.windTime * 0.8) * 0.35 +
      Math.sin(this.windTime * 2.1) * 0.2 +
      (motion.gust ?? 0) * 1.6;
    const airflow = motion.speedFraction;
    const spin = motion.spinRate ?? 0;

    this.particles.forEach((particle, index) => {
      const column = index % this.columns;
      if (particle.pinned) {
        particle.position.copy(this.pinTargets[column]);
        particle.previous.copy(this.pinTargets[column]);
        return;
      }
      const row = Math.floor(index / this.columns);
      const rowFraction = row / (this.rows - 1);
      const swayPhase = this.windTime * 2.2 + column * 0.9 + row * 0.55;
      // Tangential fling when spinning (whirlwind): push outward +
      // sideways proportional to distance from the body axis.
      const radiusX = particle.position.x;
      const radiusZ = particle.position.z;
      this.acceleration.set(
        Math.sin(swayPhase) * 0.45 * gust * rowFraction * this.windScale -
          motion.velocityX * 1.4 -
          motion.turnRate * 1.6 * rowFraction -
          spin * radiusZ * 2.2 * rowFraction,
        -8.2 * this.gravityScale +
          airflow * airflow * 1.6 * rowFraction +
          Math.abs(spin) * 0.55 * rowFraction,
        -motion.velocityZ * 0.55 -
          (0.55 * gust + airflow * 0.7) * rowFraction * this.windScale +
          Math.cos(swayPhase * 0.9) * 0.4 * rowFraction * (0.35 + airflow) * this.windScale +
          spin * radiusX * 2.2 * rowFraction,
      );
      this.delta
        .copy(particle.position)
        .sub(particle.previous)
        .multiplyScalar(this.damping);
      particle.previous.copy(particle.position);
      particle.position
        .add(this.delta)
        .addScaledVector(this.acceleration, step * step);
    });

    for (let iteration = 0; iteration < 2; iteration += 1) {
      this.constraints.forEach((constraint) => {
        const first = this.particles[constraint.first];
        const second = this.particles[constraint.second];
        this.delta.copy(second.position).sub(first.position);
        const distance = Math.max(this.delta.length(), 0.0001);
        const correction = ((distance - constraint.restLength) / distance) * 0.5;
        if (!first.pinned && !second.pinned) {
          first.position.addScaledVector(this.delta, correction);
          second.position.addScaledVector(this.delta, -correction);
        } else if (first.pinned && !second.pinned) {
          second.position.addScaledVector(this.delta, -correction * 2);
        } else if (!first.pinned && second.pinned) {
          first.position.addScaledVector(this.delta, correction * 2);
        }
      });
      // Cheap sphere colliders keep cloth out of the torso/legs.
      if (this.colliders.length > 0) {
        this.particles.forEach((particle) => {
          if (particle.pinned) return;
          for (const [centerX, centerY, centerZ, radius] of this.colliders) {
            this.delta.set(
              particle.position.x - centerX,
              0,
              particle.position.z - centerZ,
            );
            const verticalGap = Math.abs(particle.position.y - centerY);
            const horizontalRadius = Math.sqrt(
              Math.max(0.0001, radius * radius - verticalGap * verticalGap),
            );
            const distance = this.delta.length();
            if (verticalGap < radius && distance < horizontalRadius && distance > 0.0001) {
              const push = (horizontalRadius - distance) * 0.25;
              particle.position.addScaledVector(this.delta, push / distance);
            }
          }
        });
      }
    }
    this.syncGeometry();
  }

  private syncGeometry(): void {
    const attribute = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.particles.forEach((particle, index) => {
      attribute.setXYZ(index, particle.position.x, particle.position.y, particle.position.z);
    });
    attribute.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

// Helper: grid positions for a hanging strip. Origin at pin row
// center; width across X, length down -Y, optional back bow (-Z)
// and side drift (+X) so pieces start in their flowing silhouette.
export function stripPositions(
  columns: number,
  rows: number,
  widthTop: number,
  widthBottom: number,
  length: number,
  bowBack = 0.06,
  driftX = 0,
): THREE.Vector3[] {
  const positions: THREE.Vector3[] = [];
  for (let row = 0; row < rows; row += 1) {
    const rowFraction = row / (rows - 1);
    const width = THREE.MathUtils.lerp(widthTop, widthBottom, rowFraction);
    for (let column = 0; column < columns; column += 1) {
      const columnFraction = columns === 1 ? 0 : column / (columns - 1) * 2 - 1;
      positions.push(new THREE.Vector3(
        columnFraction * width * 0.5 + driftX * rowFraction,
        -length * rowFraction,
        -Math.sin(rowFraction * Math.PI) * bowBack,
      ));
    }
  }
  return positions;
}
