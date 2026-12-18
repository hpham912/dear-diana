import * as THREE from 'three';
import { material, smoothMaterial, type MaterialFinish, type PaletteKey } from './materials';

// Small shared builders so every model file reads the same way.
// Low segment counts everywhere — performance light is a house rule.
//
// Shape language for characters (learned the hard way): big boxes and
// wide cylinders read as toys. Use taperedBox (narrow waist, flared
// skirt), plate (extruded silhouette shapes), and many small overlapping
// pieces — lamellar rows, straps, rivets — so the silhouette stays
// detailed at phone size.

export function box(
  width: number,
  height: number,
  depth: number,
  paletteKey: PaletteKey,
  position: [number, number, number] = [0, 0, 0],
  finish: MaterialFinish = 'matte',
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(paletteKey, finish));
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  return mesh;
}

// A box whose top and bottom faces differ in size — tapered torso, flared
// skirt panel, jaw, boot. Centered on its position, height along Y.
export function taperedBox(
  topWidth: number,
  bottomWidth: number,
  topDepth: number,
  bottomDepth: number,
  height: number,
  paletteKey: PaletteKey,
  position: [number, number, number] = [0, 0, 0],
  finish: MaterialFinish = 'matte',
): THREE.Mesh {
  const halfHeight = height / 2;
  const top: Array<[number, number, number]> = [
    [-topWidth / 2, halfHeight, -topDepth / 2],
    [topWidth / 2, halfHeight, -topDepth / 2],
    [topWidth / 2, halfHeight, topDepth / 2],
    [-topWidth / 2, halfHeight, topDepth / 2],
  ];
  const bottom: Array<[number, number, number]> = [
    [-bottomWidth / 2, -halfHeight, -bottomDepth / 2],
    [bottomWidth / 2, -halfHeight, -bottomDepth / 2],
    [bottomWidth / 2, -halfHeight, bottomDepth / 2],
    [-bottomWidth / 2, -halfHeight, bottomDepth / 2],
  ];
  // Quad faces as index pairs into [...top, ...bottom], wound outward.
  const faces: Array<[number, number, number, number]> = [
    [3, 2, 6, 7], // front (+Z)
    [1, 0, 4, 5], // back (-Z)
    [2, 1, 5, 6], // right (+X)
    [0, 3, 7, 4], // left (-X)
    [0, 1, 2, 3], // top (+Y)
    [7, 6, 5, 4], // bottom (-Y)
  ];
  const corners = [...top, ...bottom];
  const positions: number[] = [];
  faces.forEach(([first, second, third, fourth]) => {
    [first, second, third, first, third, fourth].forEach((cornerIndex) => {
      positions.push(...corners[cornerIndex]);
    });
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material(paletteKey, finish));
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  return mesh;
}

// An extruded 2D silhouette (XY plane, extruded toward +Z, centered).
// Breastplate fronts, shield wings, cloak sheets, blade profiles.
export function plate(
  points: Array<[number, number]>,
  depth: number,
  paletteKey: PaletteKey,
  position: [number, number, number] = [0, 0, 0],
  finish: MaterialFinish = 'matte',
): THREE.Mesh {
  const shape = new THREE.Shape();
  points.forEach(([pointX, pointY], pointIndex) => {
    if (pointIndex === 0) {
      shape.moveTo(pointX, pointY);
    } else {
      shape.lineTo(pointX, pointY);
    }
  });
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
  });
  geometry.translate(0, 0, -depth / 2);
  const mesh = new THREE.Mesh(geometry, material(paletteKey, finish));
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  return mesh;
}

// Low-segment ellipsoid: skull, pauldron dome, shield boss, knee cop.
export function ball(
  radiusX: number,
  radiusY: number,
  radiusZ: number,
  paletteKey: PaletteKey,
  position: [number, number, number] = [0, 0, 0],
  finish: MaterialFinish = 'matte',
  widthSegments = 14,
  heightSegments = 10,
  smooth = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, widthSegments, heightSegments),
    smooth ? smoothMaterial(paletteKey, finish) : material(paletteKey, finish),
  );
  mesh.scale.set(radiusX, radiusY, radiusZ);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  return mesh;
}

export function cone(
  radius: number,
  height: number,
  segments: number,
  paletteKey: PaletteKey,
  position: [number, number, number] = [0, 0, 0],
  finish: MaterialFinish = 'matte',
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.ConeGeometry(radius, height, segments),
    material(paletteKey, finish),
  );
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  return mesh;
}

export function cylinder(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  segments: number,
  paletteKey: PaletteKey,
  position: [number, number, number] = [0, 0, 0],
  finish: MaterialFinish = 'matte',
  smooth = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments),
    smooth ? smoothMaterial(paletteKey, finish) : material(paletteKey, finish),
  );
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  return mesh;
}

// A torus arc: shield rim, gorget, helmet crest, topknot tie.
export function torus(
  radius: number,
  tube: number,
  paletteKey: PaletteKey,
  position: [number, number, number] = [0, 0, 0],
  finish: MaterialFinish = 'matte',
  arc = Math.PI * 2,
  smooth = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube, smooth ? 12 : 8, smooth ? 32 : 22, arc),
    smooth ? smoothMaterial(paletteKey, finish) : material(paletteKey, finish),
  );
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  return mesh;
}

// A tapered blade / spike: a stretched 4-sided cone reads as a sharp edge.
export function spike(
  width: number,
  length: number,
  paletteKey: PaletteKey,
  position: [number, number, number] = [0, 0, 0],
  finish: MaterialFinish = 'matte',
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(width, length, 4), material(paletteKey, finish));
  mesh.scale.z = 0.35;
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  return mesh;
}

export function groupAt(position: [number, number, number], ...children: THREE.Object3D[]): THREE.Group {
  const group = new THREE.Group();
  group.position.set(position[0], position[1], position[2]);
  children.forEach((child) => group.add(child));
  return group;
}

// A tapered limb segment with a muscle bulge: lathe profile, elliptical
// cross-section (deeper front-to-back than wide at the top, flattening
// toward the joint). This is what makes arms/legs read as anatomy
// instead of cylinders. Origin at segment center, length along Y,
// radiusTop at +Y end.
export function limb(
  radiusTop: number,
  radiusBottom: number,
  length: number,
  paletteKey: PaletteKey,
  position: [number, number, number] = [0, 0, 0],
  finish: MaterialFinish = 'cloth',
  bulge = 0.18,
  smooth = false,
): THREE.Mesh {
  const halfLength = length / 2;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.001, halfLength),
    new THREE.Vector2(radiusTop * 0.82, halfLength * 0.96),
    new THREE.Vector2(radiusTop, halfLength * 0.72),
    new THREE.Vector2(
      radiusTop + (radiusBottom - radiusTop) * 0.35 + radiusTop * bulge * 0.4,
      halfLength * 0.25,
    ),
    new THREE.Vector2(radiusTop + (radiusBottom - radiusTop) * 0.7, -halfLength * 0.35),
    new THREE.Vector2(radiusBottom, -halfLength * 0.85),
    new THREE.Vector2(radiusBottom * 0.78, -halfLength),
    new THREE.Vector2(0.001, -halfLength),
  ];
  const geometry = new THREE.LatheGeometry(profile, smooth ? 24 : 16);
  const mesh = new THREE.Mesh(
    geometry,
    smooth ? smoothMaterial(paletteKey, finish) : material(paletteKey, finish),
  );
  mesh.scale.z = 0.88;
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  return mesh;
}

// Soft contact shadow blob: grounds characters even where the directional
// shadow is soft/faint. Shared radial-gradient texture, one draw per actor.
let sharedContactTexture: THREE.Texture | null = null;
export function contactShadow(radiusMeters: number, opacity = 0.42): THREE.Mesh {
  if (!sharedContactTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (context) {
      const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 64);
      gradient.addColorStop(0, 'rgba(0,0,0,0.85)');
      gradient.addColorStop(0.55, 'rgba(0,0,0,0.45)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 128, 128);
    }
    sharedContactTexture = new THREE.CanvasTexture(canvas);
  }
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(radiusMeters * 2, radiusMeters * 2),
    new THREE.MeshBasicMaterial({
      map: sharedContactTexture,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.02;
  blob.renderOrder = 1;
  blob.name = 'contact-shadow';
  return blob;
}
