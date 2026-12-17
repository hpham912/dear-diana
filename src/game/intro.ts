import * as THREE from 'three';
import {
  box,
  createBannerPole,
  createGlowSprite,
  createKatanaPlain,
  createNpcFigure,
  createWolf,
  cylinder,
  PALETTE,
} from '../models';

// Intro cinematic (skippable): visual story scenes with wife narration
// subtitles (copy in ui/translations.ts, overlay in ui/IntroOverlay.tsx).
//   0 Legendary warrior — Renjiro, best blade of the army, banners fallen
//   1 Lays the sword down — wedding, mountain home Emberfall, Diana
//   2 Diana captured — captains + wolves drag her north, she reaches
//      back calling "Father!", wife holds the door, lanterns burn green
//   3 Wife in coma — bed inside the house, Elder Matsu tending,
//      Renjiro kneels holding her hand, her spirit faint beside the bed
//   4 Renjiro sets off — digs up the buried sword in worn armor, walks
//      out the village torii into fog, DEAR DIANA title, gameplay begins
// Camera pans + fade transitions are driven here; the engine freezes
// gameplay while active and renders this instead.

export interface IntroCinematic {
  readonly active: boolean;
  readonly sceneIndex: number;
  readonly fadeOpacity: number;
  readonly titleOpacity: number;
  readonly heroMoving: boolean;
  start(startScene?: number, freezeAtProgress?: number): void;
  update(deltaSeconds: number, camera: THREE.PerspectiveCamera): void;
  skip(): void;
}

interface IntroOptions {
  scene: THREE.Scene;
  worldGroup: THREE.Group;
  heroGroup: THREE.Group;
  onSwordDrawn: () => void;
  onFinished: () => void;
}

const SCENE_DURATIONS = [5, 5.5, 6, 6, 7];
const FADE_SECONDS = 0.6;

interface CameraShot {
  fromPosition: THREE.Vector3;
  toPosition: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
}

const CAMERA_SHOTS: CameraShot[] = [
  {
    fromPosition: new THREE.Vector3(8.5, 5.2, 28.5),
    toPosition: new THREE.Vector3(5.5, 3.8, 25.5),
    fromTarget: new THREE.Vector3(0, 1.2, 18.5),
    toTarget: new THREE.Vector3(0, 1.3, 18.5),
  },
  {
    fromPosition: new THREE.Vector3(7.5, 4.6, 27),
    toPosition: new THREE.Vector3(4.8, 3.2, 24.8),
    fromTarget: new THREE.Vector3(0, 1.1, 19),
    toTarget: new THREE.Vector3(0, 1.15, 19),
  },
  {
    fromPosition: new THREE.Vector3(6.5, 6.4, 28.5),
    toPosition: new THREE.Vector3(4.6, 5.4, 25.5),
    fromTarget: new THREE.Vector3(0, 1.1, 18),
    toTarget: new THREE.Vector3(0, 1.1, 15.5),
  },
  {
    fromPosition: new THREE.Vector3(4.6, 3.4, 24.6),
    toPosition: new THREE.Vector3(3.4, 2.7, 23.4),
    fromTarget: new THREE.Vector3(-0.4, 0.9, 18.2),
    toTarget: new THREE.Vector3(-0.4, 0.85, 18.2),
  },
  {
    fromPosition: new THREE.Vector3(7.5, 4.8, 27.5),
    toPosition: new THREE.Vector3(9.5, 7.5, 24),
    fromTarget: new THREE.Vector3(0.8, 1.1, 19),
    toTarget: new THREE.Vector3(0, 1.2, 10),
  },
];

function smoothstep(value: number): number {
  const clamped = Math.min(1, Math.max(0, value));
  return clamped * clamped * (3 - 2 * clamped);
}

function makeSpiritFigure(): THREE.Group {
  const figure = createNpcFigure({
    robePalette: 'plaster',
    accentPalette: 'emeraldPale',
    hatStyle: 'bun',
  });
  figure.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const ghostMaterial = (child.material as THREE.MeshStandardMaterial).clone();
      ghostMaterial.transparent = true;
      ghostMaterial.opacity = 0.52;
      ghostMaterial.emissive = new THREE.Color(0x9fd8bb);
      ghostMaterial.emissiveIntensity = 0.55;
      ghostMaterial.depthWrite = false;
      child.material = ghostMaterial;
      child.castShadow = false;
    }
  });
  const aura = createGlowSprite(0x9fd8bb, 2.4, 0.34);
  aura.position.y = 1.1;
  figure.add(aura);
  return figure;
}

function buildInterior(): THREE.Group {
  const interior = new THREE.Group();
  interior.position.set(0, 0, 18.2);
  // Floor, back + side walls (open toward camera), timber beams.
  interior.add(box(9.5, 0.12, 7.5, 'woodDark', [0, 0.06, 0], 'cloth'));
  interior.add(box(9.5, 3.6, 0.18, 'plasterDark', [0, 1.8, -3.6], 'cloth'));
  interior.add(box(0.18, 3.6, 7.5, 'plasterDark', [-4.7, 1.8, 0], 'cloth'));
  interior.add(box(0.18, 3.6, 7.5, 'plasterDark', [4.7, 1.8, 0], 'cloth'));
  [-3.2, 0, 3.2].forEach((beamX) => {
    interior.add(box(0.18, 3.6, 0.1, 'woodDark', [beamX, 1.8, -3.48], 'cloth'));
  });
  interior.add(box(9.5, 0.2, 0.12, 'woodDark', [0, 3.1, -3.48], 'cloth'));
  // Warm window glow on the back wall.
  const windowPane = box(1.15, 1.15, 0.06, 'windowGlow', [2.9, 2.05, -3.48], 'matte');
  interior.add(windowPane);
  const windowGlow = createGlowSprite(PALETTE.firelightAmber, 2.3, 0.4);
  windowGlow.position.set(2.9, 2.05, -3.2);
  interior.add(windowGlow);
  // Bed: frame, mattress, pillow, blanket.
  const bed = new THREE.Group();
  bed.position.set(-1.15, 0, -0.7);
  bed.add(box(1.25, 0.32, 2.65, 'woodDark', [0, 0.3, 0], 'cloth'));
  bed.add(box(1.12, 0.2, 2.5, 'plaster', [0, 0.55, 0], 'cloth'));
  bed.add(box(0.72, 0.16, 0.5, 'clothFaded', [0, 0.7, -1.0], 'cloth')); // pillow
  bed.add(box(1.16, 0.14, 1.05, 'clothGreenDark', [0, 0.66, 0.72], 'cloth')); // blanket over legs
  bed.add(box(1.25, 0.85, 0.12, 'woodDark', [0, 0.62, -1.36], 'cloth')); // headboard
  interior.add(bed);
  // Side table + candle lantern (warm), herb bowl, stool.
  interior.add(box(0.62, 0.62, 0.62, 'wood', [-2.75, 0.31, -1.7], 'cloth'));
  const candle = box(0.2, 0.26, 0.2, 'firelightAmber', [-2.75, 0.78, -1.7], 'matte');
  candle.name = 'torch-flame';
  interior.add(candle);
  const candleGlow = createGlowSprite(PALETTE.firelightAmber, 1.5, 0.5);
  candleGlow.position.set(-2.75, 0.82, -1.7);
  interior.add(candleGlow);
  interior.add(cylinder(0.17, 0.12, 0.1, 8, 'stoneDark', [-2.5, 0.68, -1.35]));
  interior.add(cylinder(0.24, 0.28, 0.42, 8, 'wood', [0.55, 0.21, -2.1], 'cloth'));
  return interior;
}

export function createIntroCinematic(options: IntroOptions): IntroCinematic {
  const { scene, worldGroup, heroGroup } = options;
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // --- Cast (shared model library figures) ---
  const wife = createNpcFigure({ robePalette: 'capeRedDark', accentPalette: 'goldDull', hatStyle: 'bun' });
  const diana = createNpcFigure({
    robePalette: 'bloodRed',
    accentPalette: 'plaster',
    hatStyle: 'bun',
    scaleFactor: 0.58,
  });
  // Diana's red ribbon.
  const ribbon = box(0.2, 0.05, 0.05, 'bloodRed', [0, 1.98, -0.08], 'cloth');
  diana.add(ribbon);
  // Reaching arm toward father (scene 2), angled back/south.
  const reachingArm = cylinder(0.035, 0.045, 0.62, 6, 'bloodRed', [0.24, 1.35, 0.3], 'cloth');
  reachingArm.rotation.x = 1.15;
  reachingArm.name = 'diana-reaching-arm';
  diana.add(reachingArm);

  const captainOptions = {
    robePalette: 'clothDark' as const,
    accentPalette: 'steelBlack' as const,
    hatStyle: 'hood' as const,
    scaleFactor: 1.1,
  };
  const captainLeft = createNpcFigure(captainOptions);
  const captainRight = createNpcFigure(captainOptions);
  const wolfLeft = createWolf();
  const wolfRight = createWolf();
  const elder = createNpcFigure({
    robePalette: 'clothGreenDark',
    accentPalette: 'goldDull',
    hatStyle: 'none',
    staff: true,
    scaleFactor: 0.96,
  });
  const wifeInBed = createNpcFigure({
    robePalette: 'capeRedDark',
    accentPalette: 'plaster',
    hatStyle: 'bun',
  });
  const wifeSpirit = makeSpiritFigure();
  const interior = buildInterior();
  const buriedSword = createKatanaPlain();
  const banners = [createBannerPole(), createBannerPole(), createBannerPole()];
  const fallenSoldiers = [0, 1, 2].map(() =>
    createNpcFigure({ robePalette: 'clothGrey', accentPalette: 'ironDark', hatStyle: 'hood' }),
  );

  group.add(
    wife, diana, captainLeft, captainRight, wolfLeft.group, wolfRight.group,
    elder, wifeInBed, wifeSpirit, interior, buriedSword,
    ...banners, ...fallenSoldiers,
  );

  // Lantern parts recolored warm -> corruption green in scene 2.
  interface LanternPart {
    material: THREE.MeshStandardMaterial | THREE.SpriteMaterial | THREE.MeshBasicMaterial;
    warmColor: THREE.Color;
    warmEmissive: THREE.Color | null;
  }
  const lanternParts: LanternPart[] = [];
  function collectLanternParts(): void {
    lanternParts.length = 0;
    worldGroup.traverse((child) => {
      if (
        child.name !== 'lantern-flame' &&
        child.name !== 'lantern-glow' &&
        child.name !== 'lantern-pool'
      ) {
        return;
      }
      const mesh = child as THREE.Mesh | THREE.Sprite;
      const partMaterial = mesh.material as LanternPart['material'];
      lanternParts.push({
        material: partMaterial,
        warmColor: partMaterial.color.clone(),
        warmEmissive:
          partMaterial instanceof THREE.MeshStandardMaterial
            ? partMaterial.emissive.clone()
            : null,
      });
    });
  }
  const corruptionColor = new THREE.Color(PALETTE.corruptionGreen);
  const corruptionDeepColor = new THREE.Color(PALETTE.corruptionGreenDeep);
  function setLanternCorruption(blend: number): void {
    lanternParts.forEach((part) => {
      const target = part.warmColor.getHex() === PALETTE.firelightDeep
        ? corruptionDeepColor
        : corruptionColor;
      part.material.color.copy(part.warmColor).lerp(target, blend);
      if (part.warmEmissive && part.material instanceof THREE.MeshStandardMaterial) {
        part.material.emissive.copy(part.warmEmissive).lerp(corruptionColor, blend);
      }
    });
  }

  let active = false;
  let sceneIndex = 0;
  let sceneElapsed = 0;
  let freezeAtProgress: number | null = null;
  let swordDrawn = false;
  let heroMoving = false;

  function placeHero(positionX: number, positionZ: number, rotationY: number, scaleY = 1): void {
    heroGroup.position.set(positionX, 0, positionZ);
    heroGroup.rotation.set(0, rotationY, 0);
    heroGroup.scale.set(1, scaleY, 1);
  }

  function layoutScene(index: number, progress: number, elapsedSeconds: number): void {
    heroMoving = false;
    // Interior coma scene: hide the village so lanterns/NPCs/houses
    // do not overlap the room. Other scenes play in the village.
    worldGroup.visible = index !== 3;
    // Default visibility; each scene turns on its cast.
    [wife, diana, captainLeft, captainRight, wolfLeft.group, wolfRight.group,
     elder, wifeInBed, wifeSpirit, interior, buriedSword,
     ...banners, ...fallenSoldiers].forEach((castMember) => {
      castMember.visible = false;
    });

    if (index === 0) {
      // Legendary warrior: banners, fallen soldiers, sword raised.
      banners.forEach((banner, bannerIndex) => {
        banner.visible = true;
        banner.position.set(-3.4 + bannerIndex * 3.4, 0, 15.6);
        banner.rotation.y = bannerIndex * 0.4 - 0.4;
      });
      fallenSoldiers.forEach((soldier, soldierIndex) => {
        soldier.visible = true;
        soldier.position.set(-2.6 + soldierIndex * 2.7, 0.18, 20.6 - soldierIndex * 0.7);
        soldier.rotation.set(-Math.PI / 2 + 0.12, soldierIndex * 1.1, 0);
      });
      placeHero(0, 18.5, 0.35);
      buriedSword.visible = true;
      buriedSword.position.set(0.62, 1.55, 18.7);
      buriedSword.rotation.set(0, 0.35, -0.5);
    } else if (index === 1) {
      // Lays sword down, wedding/home, Diana between them.
      wife.visible = true;
      diana.visible = true;
      wife.position.set(0.85, 0, 19);
      wife.rotation.y = -Math.PI / 2 + 0.25;
      diana.position.set(0.05, 0, 19.75);
      diana.rotation.y = 0.2;
      diana.position.y = Math.abs(Math.sin(elapsedSeconds * 2.4)) * 0.05; // child bounce
      placeHero(-0.85, 19, Math.PI / 2 - 0.25);
      buriedSword.visible = true;
      // Sword laid on the ground between them, then planted by the home.
      const layProgress = smoothstep(progress * 1.6);
      buriedSword.position.set(
        -0.3 + layProgress * 1.9,
        0.55 - layProgress * 0.25,
        19.9 + layProgress * 0.9,
      );
      buriedSword.rotation.set(Math.PI / 2.4 * (1 - layProgress), 0.4, -0.25 * (1 - layProgress));
    } else if (index === 2) {
      // Diana captured: dragged north, reaching back; wife at the door.
      const dragZ = 19.2 - smoothstep(progress) * 4.6;
      diana.visible = true;
      captainLeft.visible = true;
      captainRight.visible = true;
      wolfLeft.group.visible = true;
      wolfRight.group.visible = true;
      wife.visible = true;
      diana.position.set(0, 0.06, dragZ);
      diana.rotation.set(-0.38, 0.15, 0.08); // leaning back toward father
      captainLeft.position.set(-0.75, 0, dragZ - 0.35);
      captainLeft.rotation.y = Math.PI;
      captainRight.position.set(0.75, 0, dragZ - 0.35);
      captainRight.rotation.y = Math.PI;
      wolfLeft.group.position.set(-1.7, 0, dragZ - 1.1);
      wolfLeft.group.rotation.y = Math.PI;
      wolfRight.group.position.set(1.7, 0, dragZ - 1.1);
      wolfRight.group.rotation.y = Math.PI;
      wolfLeft.group.position.y = Math.abs(Math.sin(elapsedSeconds * 7)) * 0.06;
      wolfRight.group.position.y = Math.abs(Math.cos(elapsedSeconds * 7)) * 0.06;
      captainLeft.position.y = Math.abs(Math.sin(elapsedSeconds * 5)) * 0.04;
      captainRight.position.y = Math.abs(Math.cos(elapsedSeconds * 5)) * 0.04;
      // Wife holding the west house door, leaning into it.
      wife.position.set(-5.05, 0, 17.5);
      wife.rotation.set(0.22, -Math.PI / 2, 0);
      // Renjiro reaching/running after them from the south.
      placeHero(-1.1, 22.1 - smoothstep(progress) * 1.7, Math.PI - 0.25);
      heroMoving = progress > 0.12 && progress < 0.92;
      setLanternCorruption(smoothstep((progress - 0.12) / 0.55));
    } else if (index === 3) {
      // Wife in coma: interior bed scene.
      interior.visible = true;
      wifeInBed.visible = true;
      wifeSpirit.visible = true;
      elder.visible = true;
      // Figure origin is at the feet; rotated flat, her head rests
      // on the pillow (north end) and the blanket covers her legs.
      wifeInBed.position.set(-1.15, 1.0, 18.55);
      wifeInBed.rotation.set(-Math.PI / 2, 0, 0);
      wifeInBed.scale.setScalar(0.94);
      wifeSpirit.position.set(-2.65, 0.14 + Math.sin(elapsedSeconds * 0.9) * 0.05, 16.9);
      wifeSpirit.rotation.y = 0.7;
      elder.position.set(0.85, 0, 16.75);
      elder.rotation.y = -Math.PI / 2 + 0.35;
      // Renjiro kneels at the bedside holding her hand.
      placeHero(0.5, 18.8, -Math.PI / 2 + 0.15, 0.72);
      heroGroup.rotation.x = 0.14;
    } else {
      // Sets off: digs/takes sword, walks out the torii into fog.
      buriedSword.visible = !swordDrawn;
      const digProgress = smoothstep(progress / 0.32);
      if (progress < 0.34) {
        placeHero(1.05, 20.9, Math.PI + 0.5, 1 - digProgress * 0.22);
        heroGroup.rotation.x = digProgress * 0.32;
        buriedSword.position.set(1.6, 0.32 + digProgress * 0.75, 20.8);
        buriedSword.rotation.set(0.35 - digProgress * 0.3, 0.5, 0.22);
        if (progress > 0.3 && !swordDrawn) {
          swordDrawn = true;
          options.onSwordDrawn();
        }
      } else {
        if (!swordDrawn) {
          swordDrawn = true;
          options.onSwordDrawn();
        }
        const walkProgress = smoothstep((progress - 0.34) / 0.66);
        placeHero(0.8 - walkProgress * 0.8, 20.2 - walkProgress * 13.4, Math.PI);
        heroMoving = walkProgress < 0.98;
      }
      setLanternCorruption(Math.max(0, 1 - progress * 2.2));
    }
  }

  function finish(): void {
    if (!active) return;
    active = false;
    group.visible = false;
    worldGroup.visible = true;
    setLanternCorruption(0);
    if (!swordDrawn) {
      swordDrawn = true;
      options.onSwordDrawn();
    }
    placeHero(0.8, 20.2, Math.PI);
    heroMoving = false;
    options.onFinished();
  }

  return {
    get active() {
      return active;
    },
    get sceneIndex() {
      return sceneIndex;
    },
    get fadeOpacity() {
      if (!active) return 0;
      const duration = SCENE_DURATIONS[sceneIndex];
      const fadeIn = Math.min(1, sceneElapsed / FADE_SECONDS);
      const fadeOut = Math.min(1, Math.max(0, duration - sceneElapsed) / FADE_SECONDS);
      return 1 - Math.min(fadeIn, fadeOut);
    },
    get titleOpacity() {
      if (!active || sceneIndex !== SCENE_DURATIONS.length - 1) return 0;
      const progress = sceneElapsed / SCENE_DURATIONS[sceneIndex];
      return smoothstep((progress - 0.52) / 0.3);
    },
    get heroMoving() {
      return heroMoving;
    },
    start(startScene = 0, freezeProgress?: number): void {
      collectLanternParts();
      setLanternCorruption(0);
      active = true;
      group.visible = true;
      sceneIndex = Math.min(SCENE_DURATIONS.length - 1, Math.max(0, startScene));
      freezeAtProgress = freezeProgress ?? null;
      sceneElapsed = freezeAtProgress !== null
        ? freezeAtProgress * SCENE_DURATIONS[sceneIndex]
        : 0;
      swordDrawn = sceneIndex >= 4 && (freezeAtProgress ?? 0) > 0.34;
      layoutScene(sceneIndex, sceneElapsed / SCENE_DURATIONS[sceneIndex], sceneElapsed);
    },
    update(deltaSeconds: number, camera: THREE.PerspectiveCamera): void {
      if (!active) return;
      if (freezeAtProgress === null) {
        sceneElapsed += deltaSeconds;
      }
      const duration = SCENE_DURATIONS[sceneIndex];
      if (sceneElapsed >= duration) {
        if (sceneIndex >= SCENE_DURATIONS.length - 1) {
          finish();
          return;
        }
        sceneIndex += 1;
        sceneElapsed = 0;
      }
      const progress = Math.min(1, sceneElapsed / SCENE_DURATIONS[sceneIndex]);
      layoutScene(sceneIndex, progress, sceneElapsed);
      const shot = CAMERA_SHOTS[sceneIndex];
      const panProgress = smoothstep(progress);
      camera.position.lerpVectors(shot.fromPosition, shot.toPosition, panProgress);
      const target = new THREE.Vector3().lerpVectors(shot.fromTarget, shot.toTarget, panProgress);
      camera.lookAt(target);
    },
    skip(): void {
      finish();
    },
  };
}
