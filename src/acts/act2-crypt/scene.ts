import * as THREE from 'three';
import type { ActSceneConfig } from '../../game/types';
import { createBrokenPillar, createRock, createStonePillar, createTorch } from '../../models';

// Act 2 — the crypt. Cold stone grey, torchlight, fog swallowing the edges.
export const act2Crypt: ActSceneConfig = {
  id: 'act2-crypt',
  fogColor: 0x101114,
  fogNear: 21,
  fogFar: 48,
  groundColor: 0x2c2e33,
  hemisphereSkyColor: 0x4a4f58,
  hemisphereGroundColor: 0x17181c,
  hemisphereIntensity: 0.45,
  moonlightColor: 0x9fb4d8,
  moonlightIntensity: 2.0,
  buildProps(world: THREE.Group): void {
    const pillarPositions: Array<[number, number]> = [
      [-6, -6], [6, -6], [-6, 4], [6, 4], [-11, -1], [11, -1],
    ];
    pillarPositions.forEach(([pillarX, pillarZ]) => {
      const pillar = createStonePillar();
      pillar.position.set(pillarX, 0, pillarZ);
      world.add(pillar);
    });

    const brokenPositions: Array<[number, number, number]> = [[-3, -9, 0.7], [8, 8, 2.1], [-9, 8, 1.4]];
    brokenPositions.forEach(([pillarX, pillarZ, pillarRotation]) => {
      const pillar = createBrokenPillar();
      pillar.position.set(pillarX, 0, pillarZ);
      pillar.rotation.y = pillarRotation;
      world.add(pillar);
    });

    const rockPositions: Array<[number, number]> = [[-4.5, 1.5], [3.5, -4], [7, 1]];
    rockPositions.forEach(([rockX, rockZ]) => {
      const rock = createRock();
      rock.position.set(rockX, 0, rockZ);
      world.add(rock);
    });

    [[-2.4, -2.4], [2.4, -2.4], [-2.4, 3.2], [2.4, 3.2]].forEach(([torchX, torchZ]) => {
      const torch = createTorch();
      torch.position.set(torchX, 0, torchZ);
      world.add(torch);
    });
  },
};
