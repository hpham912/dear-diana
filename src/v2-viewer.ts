import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { itemById } from './data/items';
import {
  createEquipmentModel,
  createHero,
  createHeroV2,
  type HeroRig,
  type HeroV2ShowcasePose,
} from './models';

// Interactive 360° Studio & In-Game Viewer for Renjiro Hero v2.
// Usage: /screenshot.html?view=v2 (or ?view=v2-forest, ?view=v2-compare)

export function mountHeroV2Viewer(
  container: HTMLElement,
  initialView: string,
): void {
  const isSoftwareGl = (() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  })();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(
    32,
    window.innerWidth / window.innerHeight,
    0.1,
    60,
  );
  camera.position.set(0, 1.18, 4.35);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.08, 0);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.08;
  controls.minDistance = 1.3;
  controls.maxDistance = 8.5;
  controls.maxPolarAngle = Math.PI * 0.52;
  controls.update();

  // Studio & Forest dual-mode lighting rig.
  const hemiLight = new THREE.HemisphereLight(0xf6f6f4, 0xc8c6c2, 1.25);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff7ee, 2.0);
  keyLight.position.set(3.2, 5.8, 4.8);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.camera.left = -3;
  keyLight.shadow.camera.right = 3;
  keyLight.shadow.camera.top = 3.5;
  keyLight.shadow.camera.bottom = -1;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xdce6f5, 0.72);
  fillLight.position.set(-4.5, 3.2, 2.5);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffffff, 0.9);
  rimLight.position.set(-2.5, 4.2, -5.0);
  scene.add(rimLight);

  const torchLight = new THREE.PointLight(0xff9a3c, 0, 10, 1.9);
  torchLight.position.set(2.4, 2.0, 1.6);
  scene.add(torchLight);

  const groundMaterial = new THREE.MeshStandardMaterial({
    color: 0xe6e6e4,
    roughness: 0.96,
    metalness: 0,
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 48), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const heroV2: HeroRig = createHeroV2();
  scene.add(heroV2.group);

  let heroV1: HeroRig | null = null;
  let compareMode = initialView === 'v2-compare';
  let lightingMode: 'studio' | 'forest' =
    initialView === 'v2-forest' ? 'forest' : 'studio';
  let gearMode: 'base' | 'katana' | 'armored' = 'base';
  let currentPose: HeroV2ShowcasePose = 'a-pose';

  function setHeroPose(pose: HeroV2ShowcasePose): void {
    currentPose = pose;
    const setter = heroV2.group.userData.setShowcasePose as
      | ((nextPose: HeroV2ShowcasePose) => void)
      | undefined;
    setter?.(pose);
  }

  function applyGear(mode: 'base' | 'katana' | 'armored'): void {
    gearMode = mode;
    const slots: Array<'rightHand' | 'leftHand' | 'chest' | 'head' | 'back' | 'legs' | 'boots' | 'gloves'> = [
      'rightHand', 'leftHand', 'chest', 'head', 'back', 'legs', 'boots', 'gloves',
    ];
    slots.forEach((slot) => heroV2.equip(slot, null));
    const equipById = (itemId: string): void => {
      const item = itemById(itemId);
      if (!item) return;
      const model = createEquipmentModel(item.modelKey);
      if (model) heroV2.equip(item.slot, model);
    };
    if (mode === 'katana') {
      equipById('katana-plain');
    } else if (mode === 'armored') {
      equipById('katana-ember');
      equipById('shield-battered');
      equipById('armor-ronin-worn');
      equipById('gloves-wraps-worn');
    }
  }

  function applyLighting(mode: 'studio' | 'forest'): void {
    lightingMode = mode;
    if (mode === 'studio') {
      scene.background = new THREE.Color(0xebebea);
      scene.fog = new THREE.Fog(0xebebea, 10, 26);
      scene.environmentIntensity = 0.42;
      groundMaterial.color.setHex(0xe4e4e2);
      hemiLight.color.setHex(0xf8f8f6);
      hemiLight.groundColor.setHex(0xc8c6c2);
      hemiLight.intensity = 1.25;
      keyLight.color.setHex(0xfff7ee);
      keyLight.intensity = 1.95;
      fillLight.color.setHex(0xdce6f5);
      fillLight.intensity = 0.72;
      rimLight.color.setHex(0xffffff);
      rimLight.intensity = 0.85;
      torchLight.intensity = 0;
      renderer.toneMappingExposure = 1.06;
    } else {
      scene.background = new THREE.Color(0x141c14);
      scene.fog = new THREE.Fog(0x141c14, 7, 20);
      scene.environmentIntensity = 0.28;
      groundMaterial.color.setHex(0x24301f);
      hemiLight.color.setHex(0x5d6f5a);
      hemiLight.groundColor.setHex(0x12180f);
      hemiLight.intensity = 0.68;
      keyLight.color.setHex(0xaec6e8);
      keyLight.intensity = 2.9;
      fillLight.color.setHex(0x506254);
      fillLight.intensity = 0.45;
      rimLight.color.setHex(0x7d99a8);
      rimLight.intensity = 1.9;
      torchLight.intensity = 8.5;
      renderer.toneMappingExposure = 1.24;
    }
  }

  function applyCompare(enabled: boolean): void {
    compareMode = enabled;
    if (enabled && !heroV1) {
      heroV1 = createHero();
      scene.add(heroV1.group);
    }
    if (heroV1) {
      heroV1.group.visible = enabled;
      heroV1.group.position.x = enabled ? -0.95 : 0;
    }
    heroV2.group.position.x = enabled ? 0.95 : 0;
  }

  applyLighting(lightingMode);
  applyGear('base');
  setHeroPose('a-pose');
  applyCompare(compareMode);

  // Minimal collapsible bottom dock (no side clutter, no backdrop-filter).
  const dockWrap = document.createElement('div');
  dockWrap.style.cssText =
    'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:20;display:flex;flex-direction:column;align-items:center;gap:6px;font-family:system-ui,-apple-system,sans-serif;max-width:94vw;';

  const collapseBtn = document.createElement('button');
  collapseBtn.textContent = '▾ Hide Controls';
  collapseBtn.style.cssText =
    'background:rgba(18,21,27,0.88);color:#e5e7eb;border:1px solid rgba(255,255,255,0.16);border-radius:999px;padding:4px 12px;font-size:11px;cursor:pointer;letter-spacing:0.03em;';
  dockWrap.appendChild(collapseBtn);

  const dockBar = document.createElement('div');
  dockBar.style.cssText =
    'background:rgba(18,21,27,0.92);color:#f3f4f6;border:1px solid rgba(255,255,255,0.14);border-radius:14px;padding:8px 12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px;box-shadow:0 10px 30px rgba(0,0,0,0.28);';
  dockWrap.appendChild(dockBar);
  document.body.appendChild(dockWrap);

  let collapsed = false;
  collapseBtn.addEventListener('click', () => {
    collapsed = !collapsed;
    dockBar.style.display = collapsed ? 'none' : 'flex';
    collapseBtn.textContent = collapsed ? '▴ Show Controls' : '▾ Hide Controls';
  });

  function makeBtn(label: string, onClick: () => void, active = false): HTMLButtonElement {
    const button = document.createElement('button');
    button.textContent = label;
    button.style.cssText =
      'padding:5px 10px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer;border:1px solid rgba(255,255,255,0.14);transition:background 120ms;';
    button.dataset.active = active ? '1' : '0';
    button.style.background = active ? '#992023' : '#262b35';
    button.style.color = '#f9fafb';
    button.addEventListener('click', onClick);
    return button;
  }

  function makeDivider(): HTMLSpanElement {
    const div = document.createElement('span');
    div.style.cssText = 'width:1px;height:18px;background:rgba(255,255,255,0.16);margin:0 2px;';
    return div;
  }

  const poseButtons: Array<{ pose: HeroV2ShowcasePose; button: HTMLButtonElement }> = [];
  const poses: Array<{ label: string; pose: HeroV2ShowcasePose }> = [
    { label: 'A-Pose', pose: 'a-pose' },
    { label: 'Guard', pose: 'guard' },
    { label: 'Walk', pose: 'walk' },
    { label: 'Run', pose: 'run' },
    { label: 'Attack', pose: 'attack' },
    { label: 'Whirlwind', pose: 'whirlwind' },
  ];
  const syncPoseButtons = (): void => {
    poseButtons.forEach(({ pose, button }) => {
      button.style.background = pose === currentPose ? '#992023' : '#262b35';
    });
  };
  poses.forEach(({ label, pose }) => {
    const button = makeBtn(
      label,
      () => {
        setHeroPose(pose);
        syncPoseButtons();
      },
      pose === currentPose,
    );
    poseButtons.push({ pose, button });
    dockBar.appendChild(button);
  });

  dockBar.appendChild(makeDivider());

  const gearButtons: Array<{ mode: 'base' | 'katana' | 'armored'; button: HTMLButtonElement }> = [];
  const syncGearButtons = (): void => {
    gearButtons.forEach(({ mode, button }) => {
      button.style.background = mode === gearMode ? '#992023' : '#262b35';
    });
  };
  (['base', 'katana', 'armored'] as const).forEach((mode) => {
    const label = mode === 'base' ? 'Base' : mode === 'katana' ? 'Katana' : 'Armored';
    const button = makeBtn(
      label,
      () => {
        applyGear(mode);
        syncGearButtons();
      },
      mode === gearMode,
    );
    gearButtons.push({ mode, button });
    dockBar.appendChild(button);
  });

  dockBar.appendChild(makeDivider());

  const lightBtn = makeBtn(
    lightingMode === 'studio' ? 'Studio Light' : 'Forest Light',
    () => {
      applyLighting(lightingMode === 'studio' ? 'forest' : 'studio');
      lightBtn.textContent = lightingMode === 'studio' ? 'Studio Light' : 'Forest Light';
    },
    false,
  );
  dockBar.appendChild(lightBtn);

  const compareBtn = makeBtn(
    'Compare v1',
    () => {
      applyCompare(!compareMode);
      compareBtn.style.background = compareMode ? '#992023' : '#262b35';
    },
    compareMode,
  );
  dockBar.appendChild(compareBtn);

  const playLink = document.createElement('a');
  playLink.href = '/';
  playLink.textContent = 'Play Game →';
  playLink.style.cssText =
    'padding:5px 10px;border-radius:8px;font-size:12px;font-weight:600;background:#1f4b36;color:#ecfdf5;text-decoration:none;border:1px solid rgba(255,255,255,0.16);';
  dockBar.appendChild(playLink);

  // Resize handler.
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Main render loop with Software-WebGL fence pacing.
  let frameId = 0;
  let lastTime = performance.now();

  function afterDraw(callback: () => void): void {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = (): void => {
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(callback, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function tick(): void {
    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    controls.update();
    heroV2.update(dt);
    if (heroV1 && compareMode) heroV1.update(dt);
    renderer.render(scene, camera);
    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  void frameId;
  document.title = 'Renjiro Hero v2 — 360° Viewer';
  tick();
}
