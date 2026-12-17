import type * as THREE from 'three';
import type { ActSceneConfig } from '../../game/types';
import { buildAct1Slice } from './slice';

// Act 1 — the corrupted valley. The playable slice (Emberfall Village
// -> Old Bridge -> Kiba) is built by slice.ts; this config only owns
// palette/fog/lighting. Deep-green grim, but bright enough that the
// village, NPCs, and boss read clearly at Diablo camera distance.
export const act1Forest: ActSceneConfig = {
  id: 'act1-forest',
  fogColor: 0x111c15,
  fogNear: 12.5,
  fogFar: 37,
  groundColor: 0x1e2c20,
  hemisphereSkyColor: 0x52626e,
  hemisphereGroundColor: 0x14201a,
  hemisphereIntensity: 0.58,
  moonlightColor: 0xa9c2e2,
  moonlightIntensity: 2.15,
  buildProps(world: THREE.Group): void {
    buildAct1Slice(world);
  },
};
