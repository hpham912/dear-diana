import * as THREE from 'three';
import { radialGlowTexture, seededRng } from '../models/props/environment';
import { PALETTE } from '../models/materials';

// Common atmosphere system (all acts reuse): drifting ground-fog
// sheets, firefly/spore motes, falling leaves, bamboo light shafts,
// and a small pool of real point lights assigned to the nearest
// lanterns. Everything else is additive sprites/planes — phone-cheap.
// Concept target: pale ground fog, warm lantern glow pools, motes in
// the air, shafts through bamboo.

export interface AtmosphereOptions {
  // World area the fog/motes cover (route bounds).
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  // Lantern/torch positions for pooled lights. Warm firelight by
  // default; warm:false is corruption green (spirit/corrupted sites).
  lightAnchors: Array<{ x: number; y: number; z: number; warm?: boolean }>;
  // Areas where light shafts fall (bamboo groves).
  shaftAreas?: Array<{ x: number; z: number }>;
  fogSheetCount?: number;
  seed?: number;
}

export interface Atmosphere {
  group: THREE.Group;
  update(deltaSeconds: number, elapsedSeconds: number, heroPosition: THREE.Vector3): void;
  dispose(): void;
}

const POOLED_LIGHT_COUNT = 3;

export function createAtmosphere(options: AtmosphereOptions): Atmosphere {
  const rng = seededRng(options.seed ?? 4242);
  const group = new THREE.Group();
  const { bounds } = options;
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;

  // --- Ground fog sheets: big soft radial planes hugging the ground,
  // drifting slowly. Two tints: pale grey-green + deeper emerald. ---
  interface FogSheet {
    mesh: THREE.Mesh;
    driftX: number;
    driftZ: number;
    baseOpacity: number;
    phase: number;
  }
  const fogSheets: FogSheet[] = [];
  const fogTexture = radialGlowTexture();
  const fogSheetCount = options.fogSheetCount ?? 22;
  for (let sheetIndex = 0; sheetIndex < fogSheetCount; sheetIndex += 1) {
    const isEmerald = sheetIndex % 3 === 0;
    const sheetMaterial = new THREE.MeshBasicMaterial({
      map: fogTexture,
      color: isEmerald ? 0x44584a : 0xa8b3a4,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
    });
    const sheetSize = 8 + rng() * 10;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(sheetSize, sheetSize * 0.72), sheetMaterial);
    sheet.rotation.x = -Math.PI / 2;
    sheet.rotation.z = rng() * Math.PI;
    sheet.position.set(
      bounds.minX + rng() * width,
      0.32 + rng() * 0.55,
      bounds.minZ + rng() * depth,
    );
    sheet.renderOrder = 6;
    group.add(sheet);
    fogSheets.push({
      mesh: sheet,
      driftX: (rng() - 0.5) * 0.22,
      driftZ: (rng() - 0.5) * 0.16,
      baseOpacity: isEmerald ? 0.2 + rng() * 0.1 : 0.13 + rng() * 0.09,
      phase: rng() * Math.PI * 2,
    });
  }

  // --- Fireflies / spores: additive points wandering near the ground. ---
  const moteCount = 150;
  const motePositions = new Float32Array(moteCount * 3);
  const moteSeeds: Array<{ x: number; y: number; z: number; phase: number; speed: number }> = [];
  for (let moteIndex = 0; moteIndex < moteCount; moteIndex += 1) {
    const seed = {
      x: bounds.minX + rng() * width,
      y: 0.35 + rng() * 1.9,
      z: bounds.minZ + rng() * depth,
      phase: rng() * Math.PI * 2,
      speed: 0.5 + rng() * 0.9,
    };
    moteSeeds.push(seed);
    motePositions.set([seed.x, seed.y, seed.z], moteIndex * 3);
  }
  const moteGeometry = new THREE.BufferGeometry();
  moteGeometry.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMaterial = new THREE.PointsMaterial({
    map: fogTexture,
    color: PALETTE.firelightPale,
    size: 0.14,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const motes = new THREE.Points(moteGeometry, moteMaterial);
  motes.frustumCulled = false;
  motes.renderOrder = 7;
  group.add(motes);

  // --- Falling leaves: darker green points sinking + swaying. ---
  const leafCount = 90;
  const leafPositions = new Float32Array(leafCount * 3);
  const leafSeeds: Array<{ x: number; y: number; z: number; phase: number }> = [];
  for (let leafIndex = 0; leafIndex < leafCount; leafIndex += 1) {
    const seed = {
      x: bounds.minX + rng() * width,
      y: rng() * 5,
      z: bounds.minZ + rng() * depth,
      phase: rng() * Math.PI * 2,
    };
    leafSeeds.push(seed);
    leafPositions.set([seed.x, seed.y, seed.z], leafIndex * 3);
  }
  const leafGeometry = new THREE.BufferGeometry();
  leafGeometry.setAttribute('position', new THREE.BufferAttribute(leafPositions, 3));
  const leafMaterial = new THREE.PointsMaterial({
    color: 0x4d7a44,
    size: 0.09,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const leaves = new THREE.Points(leafGeometry, leafMaterial);
  leaves.frustumCulled = false;
  group.add(leaves);

  // --- Light shafts: tall additive planes leaning with the moonlight. ---
  interface LightShaft {
    mesh: THREE.Mesh;
    baseOpacity: number;
    phase: number;
  }
  const shafts: LightShaft[] = [];
  (options.shaftAreas ?? []).forEach((shaftArea) => {
    for (let shaftIndex = 0; shaftIndex < 3; shaftIndex += 1) {
      const shaftMaterial = new THREE.MeshBasicMaterial({
        map: fogTexture,
        color: 0xe8d9b8,
        transparent: true,
        opacity: 0.07,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1.1 + rng() * 0.9, 7.5), shaftMaterial);
      shaft.position.set(
        shaftArea.x + (rng() - 0.5) * 3.4,
        3.4,
        shaftArea.z + (rng() - 0.5) * 3.4,
      );
      shaft.rotation.set(0.32, rng() * Math.PI, 0.18);
      shaft.renderOrder = 5;
      group.add(shaft);
      shafts.push({ mesh: shaft, baseOpacity: 0.05 + rng() * 0.05, phase: rng() * Math.PI * 2 });
    }
  });

  // --- Pooled lantern lights: real point lights on nearest anchors. ---
  const pooledLights: THREE.PointLight[] = [];
  for (let lightIndex = 0; lightIndex < POOLED_LIGHT_COUNT; lightIndex += 1) {
    const pooledLight = new THREE.PointLight(PALETTE.firelightAmber, 0, 9.5, 1.8);
    group.add(pooledLight);
    pooledLights.push(pooledLight);
  }
  let lightReassignAccumulator = 1; // assign on first frame

  function update(deltaSeconds: number, elapsedSeconds: number, heroPosition: THREE.Vector3): void {
    fogSheets.forEach((sheet) => {
      sheet.mesh.position.x += sheet.driftX * deltaSeconds;
      sheet.mesh.position.z += sheet.driftZ * deltaSeconds;
      // Wrap inside bounds so density stays even along the route.
      if (sheet.mesh.position.x < bounds.minX - 4) sheet.mesh.position.x = bounds.maxX + 4;
      if (sheet.mesh.position.x > bounds.maxX + 4) sheet.mesh.position.x = bounds.minX - 4;
      if (sheet.mesh.position.z < bounds.minZ - 4) sheet.mesh.position.z = bounds.maxZ + 4;
      if (sheet.mesh.position.z > bounds.maxZ + 4) sheet.mesh.position.z = bounds.minZ - 4;
      const material = sheet.mesh.material as THREE.MeshBasicMaterial;
      material.opacity = sheet.baseOpacity * (0.78 + 0.22 * Math.sin(elapsedSeconds * 0.24 + sheet.phase));
    });

    const moteAttribute = moteGeometry.getAttribute('position') as THREE.BufferAttribute;
    moteSeeds.forEach((seed, moteIndex) => {
      const wander = elapsedSeconds * seed.speed + seed.phase;
      moteAttribute.setXYZ(
        moteIndex,
        seed.x + Math.sin(wander * 0.7) * 0.85,
        seed.y + Math.sin(wander * 1.3) * 0.32,
        seed.z + Math.cos(wander * 0.55) * 0.85,
      );
    });
    moteAttribute.needsUpdate = true;
    moteMaterial.opacity = 0.58 + 0.24 * Math.sin(elapsedSeconds * 1.7);

    const leafAttribute = leafGeometry.getAttribute('position') as THREE.BufferAttribute;
    leafSeeds.forEach((seed, leafIndex) => {
      seed.y -= deltaSeconds * 0.42;
      if (seed.y < 0.05) {
        seed.y = 4.2 + rng() * 1.6;
        seed.x = bounds.minX + rng() * width;
        seed.z = bounds.minZ + rng() * depth;
      }
      leafAttribute.setXYZ(
        leafIndex,
        seed.x + Math.sin(elapsedSeconds * 1.4 + seed.phase) * 0.45,
        seed.y,
        seed.z + Math.cos(elapsedSeconds * 1.1 + seed.phase) * 0.3,
      );
    });
    leafAttribute.needsUpdate = true;

    shafts.forEach((shaft) => {
      const material = shaft.mesh.material as THREE.MeshBasicMaterial;
      material.opacity = shaft.baseOpacity * (0.72 + 0.28 * Math.sin(elapsedSeconds * 0.4 + shaft.phase));
      shaft.mesh.rotation.y += deltaSeconds * 0.02;
    });

    lightReassignAccumulator += deltaSeconds;
    if (lightReassignAccumulator > 0.45 && options.lightAnchors.length > 0) {
      lightReassignAccumulator = 0;
      const nearestAnchors = [...options.lightAnchors]
        .sort((first, second) => {
          const firstDistance = (first.x - heroPosition.x) ** 2 + (first.z - heroPosition.z) ** 2;
          const secondDistance = (second.x - heroPosition.x) ** 2 + (second.z - heroPosition.z) ** 2;
          return firstDistance - secondDistance;
        })
        .slice(0, POOLED_LIGHT_COUNT);
      pooledLights.forEach((pooledLight, lightIndex) => {
        const anchor = nearestAnchors[lightIndex];
        if (!anchor) {
          pooledLight.intensity = 0;
          return;
        }
        pooledLight.position.set(anchor.x, anchor.y, anchor.z);
        pooledLight.color.setHex(anchor.warm === false ? PALETTE.corruptionGreen : PALETTE.firelightAmber);
        pooledLight.intensity = anchor.warm ? 6 : 4.2;
      });
    }
    // Gentle lantern breathing on pooled lights.
    pooledLights.forEach((pooledLight, lightIndex) => {
      if (pooledLight.intensity > 0) {
        pooledLight.intensity += Math.sin(elapsedSeconds * 9 + lightIndex * 2.1) * deltaSeconds * 2.4;
      }
    });
  }

  function dispose(): void {
    group.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
      const meshMaterial = (mesh as THREE.Mesh).material as THREE.Material | undefined;
      if (meshMaterial && 'dispose' in meshMaterial) {
        meshMaterial.dispose();
      }
    });
  }

  return { group, update, dispose };
}
