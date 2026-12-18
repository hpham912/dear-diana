# Free animation sources for Dear Diana — research notes (2026-12-17)

## Current hero rig reality
- `src/models/characters/hero.ts` is code-built modular geometry on THREE.Group pivots
  (body/torso/head/shoulders/elbows/hands/hips/knees/ankles), animated procedurally.
- No `SkinnedMesh`, `THREE.Skeleton`, `THREE.Bone`, `AnimationMixer`, or GLTF loading in `src/`.
- Equipment snaps to attach-point groups; cape is verlet cloth. Any downloaded clip must be
  retargeted onto these pivots, or the hero must be rebuilt as a skinned mesh (loses easy
  equipment swapping).

## Options

### 1. KayKit Character Animations / Adventurers — best CC0 fit
- License: CC0 1.0, personal + commercial, no attribution required (verified in pack LICENSE.txt).
- 133–161 humanoid clips (locomotion, melee, ranged, emotes), FBX + glTF, Rig_Medium/Rig_Large.
- Adventurers GLBs on GitHub embed ~76 clips each (Idle, Walking_A/B/C, Running, Hit, Death...).
- Caveat: stylized/chibi proportions; clips need retarget + timing cleanup for Renjiro.
- Download: itch.io free tier (manual click) or GitHub 1.0 packs. No account/payment for free tier.

### 2. Quaternius Universal Animation Library (UAL1/UAL2)
- Pack/itch pages state CC0 1.0; 120+/130+ clips, FBX/GLB/Blend, universal humanoid rig,
  root-motion and in-place variants, 8-dir locomotion, combat.
- GLB ~7.3 MB for full standard library — must prune to used clips before shipping on phone.
- Caveat: Quaternius site license page now shows QAL v1.0 for newer packs; keep the License.txt
  from the actual zip downloaded as provenance. itch download is manual/session-gated.

### 3. Mixamo (Adobe)
- Free, but requires a free Adobe ID (no Creative Cloud subscription). No public API; manual
  upload/download through website. Enterprise/Federated IDs excluded.
- Royalty-free personal/commercial incl. games; raw files may NOT be redistributed/sold as assets.
- Best mocap quality + sword/samurai clips, auto-rigging. FBX only (no GLB); convert via Blender.
- Blocker here: account sign-in is Hoang's step; cannot be done unattended.

## Retargeting path (recommended, keeps current hero)
1. Pick clips (KayKit/UAL first): idle, walk, run, sprint, sword slash x3, heavy, dodge, hit, death.
2. Offline bake: load source GLB in a throwaway Three.js/Blender script, sample mapped bone
   world rotations at 30 fps, convert to local rotations for hero pivots
   (hips/torso/head/upperArm/forearm/thigh/shin/foot), strip root translation (engine moves hero).
3. Ship pruned JSON/binary keyframes (est. 20–80 KB/clip at 30 fps, ~15 joints) — negligible
   phone cost vs 7 MB library GLB; runtime is simple quaternion slerp blending, no mixer needed.
4. Blend with existing procedural layers (cape, charge glow, deflect/block overlays, hit-stop).
5. Tune foot-slide: match clip cadence to engine speeds (walk 1.8 / run 4.2 / sprint 7.2 m/s).

## Prototype status — DONE 2026-12-17 (Hoang approved KayKit CC0)
- KayKit Adventurers 1.0 `Knight.glb` parsed data-only by
  `tools/bake-kaykit-animations.py` (no pack code executed).
- 14 clips baked at 30 fps to `src/game/animation/kaykit-clips.ts`
  (~169 KB text): idle, walk, run, sprint (Running_B), attack1/2/3,
  stab, heavy (2H chop), hit, death, dodge, block, blockHit.
  13 hero pivot joints, root forward translation stripped.
- License kept at `docs/licenses/KayKit-LICENSE.txt` (CC0 1.0).
- Runtime: `src/game/animation/clip-player.ts` — speed-blended
  locomotion (idle/walk 1.8/run 4.2/sprint 7.2 m/s cadence-matched,
  shared phase), hero rig blends clips over procedural pose;
  combo branches/skills/finishers/charge/deflect/cape stay procedural.
- Verified: tsc clean, build passes, logic tests pass, screenshots
  `~/workspace/game-screenshots/kaykit-*.png`.
