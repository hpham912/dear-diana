import * as THREE from 'three';
import { KAYKIT_CLIPS, type BakedClip } from './kaykit-clips';

// Runtime player for baked KayKit CC0 clips (see kaykit-clips.ts).
// Poses are quaternion sets per hero pivot joint; the hero rig blends
// them over its procedural pose, so cape/deflect/charge layers stay.

export interface ClipPose {
  joints: Map<string, THREE.Quaternion>;
  bodyPos: THREE.Vector3;
  // Corrected arm motion (see armVariation below): shoulder swing as
  // a variation quaternion to premultiply over the procedural pose,
  // and elbow bend in radians. The baked absolute shoulder/elbow
  // quaternions must NOT be applied directly — the KayKit rest pose
  // (arms out in an A-pose, .r arm on +X) differs from the hero rig
  // (arms hanging, right arm on -X), so absolute quats rotated both
  // arms inward across the torso and elbows only twisted.
  armVariation: Map<string, THREE.Quaternion>;
  elbowBend: Map<string, number>;
}

const ARM_JOINTS = ['shoulderR', 'shoulderL'] as const;
const ELBOW_JOINTS = ['elbowR', 'elbowL'] as const;
export function isArmJoint(joint: string): boolean {
  return (ARM_JOINTS as readonly string[]).includes(joint) ||
    (ELBOW_JOINTS as readonly string[]).includes(joint);
}

const meanQuaternionCache = new Map<string, THREE.Quaternion>();
function meanJointQuaternion(clipName: string, joint: string): THREE.Quaternion {
  const cacheKey = `${clipName}:${joint}`;
  const cached = meanQuaternionCache.get(cacheKey);
  if (cached) return cached;
  const frames = KAYKIT_CLIPS[clipName]?.joints[joint] ?? [];
  const mean = new THREE.Quaternion(0, 0, 0, 0);
  if (frames.length > 0) {
    const reference = frames[0];
    for (const frame of frames) {
      const sign =
        frame[0] * reference[0] + frame[1] * reference[1] +
          frame[2] * reference[2] + frame[3] * reference[3] >= 0 ? 1 : -1;
      mean.x += sign * frame[0];
      mean.y += sign * frame[1];
      mean.z += sign * frame[2];
      mean.w += sign * frame[3];
    }
    mean.normalize();
  } else {
    mean.identity();
  }
  meanQuaternionCache.set(cacheKey, mean);
  return mean;
}

const variationScratch = new THREE.Quaternion();
const mirrorScratch = new THREE.Quaternion();
// Shoulder swing variation around the clip's mean pose, remapped to
// hero axes: mirror X (KayKit .r arm sits on +X, hero right on -X),
// then conjugate by Rz(±90°) so the baked Y-axis swing becomes a
// fore-aft X-axis swing on a hanging arm. Verified numerically:
// walk arm dir Z oscillates ±0.55, run ±0.27, X stays near 0 — the
// procedural base pose supplies the outward roll, so arms clear the
// torso/armor instead of crossing into it.
function armVariation(
  clipName: string,
  joint: string,
  sampled: THREE.Quaternion,
  out: THREE.Quaternion,
): void {
  const mean = meanJointQuaternion(clipName, joint);
  variationScratch.copy(mean).invert().multiply(sampled);
  // Mirror across the YZ plane: (x, y, z, w) -> (x, -y, -z, w).
  mirrorScratch.set(
    variationScratch.x, -variationScratch.y, -variationScratch.z, variationScratch.w,
  );
  const sideSign = joint === 'shoulderR' ? 1 : -1;
  const align = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1), sideSign * Math.PI / 2,
  );
  out.copy(align).multiply(mirrorScratch).multiply(align.clone().invert());
}

// Baked elbows rotate about Y (the KayKit arm-bone axis); the bend
// magnitude is 2*asin(|y|). Hero elbows bend about X, forward.
function elbowBendRadians(sampled: THREE.Quaternion): number {
  const bend = 2 * Math.asin(Math.min(1, Math.abs(sampled.y)));
  return Math.max(0.12, Math.min(1.95, bend));
}

const scratchA = new THREE.Quaternion();
const scratchB = new THREE.Quaternion();

function sampleJoint(clip: BakedClip, joint: string, timeSeconds: number, out: THREE.Quaternion): void {
  const frames = clip.joints[joint];
  if (!frames || frames.length === 0) {
    out.identity();
    return;
  }
  const frameFloat = Math.max(0, Math.min(frames.length - 1, timeSeconds * clip.fps));
  const frameIndex = Math.floor(frameFloat);
  const nextIndex = Math.min(frames.length - 1, frameIndex + 1);
  const fraction = frameFloat - frameIndex;
  const current = frames[frameIndex];
  const next = frames[nextIndex];
  scratchA.set(current[0], current[1], current[2], current[3]);
  scratchB.set(next[0], next[1], next[2], next[3]);
  out.copy(scratchA).slerp(scratchB, fraction);
}

export function sampleClip(clipName: string, timeSeconds: number): ClipPose {
  const clip = KAYKIT_CLIPS[clipName];
  const joints = new Map<string, THREE.Quaternion>();
  const armVariationMap = new Map<string, THREE.Quaternion>();
  const elbowBend = new Map<string, number>();
  if (!clip) {
    return { joints, bodyPos: new THREE.Vector3(), armVariation: armVariationMap, elbowBend };
  }
  for (const joint of Object.keys(clip.joints)) {
    const quaternion = new THREE.Quaternion();
    sampleJoint(clip, joint, timeSeconds, quaternion);
    joints.set(joint, quaternion);
    if ((ARM_JOINTS as readonly string[]).includes(joint)) {
      const variation = new THREE.Quaternion();
      armVariation(clipName, joint, quaternion, variation);
      armVariationMap.set(joint, variation);
    }
    if ((ELBOW_JOINTS as readonly string[]).includes(joint)) {
      elbowBend.set(joint, elbowBendRadians(quaternion));
    }
  }
  const frameFloat = Math.max(0, Math.min(clip.bodyPos.length - 1, timeSeconds * clip.fps));
  const frameIndex = Math.floor(frameFloat);
  const nextIndex = Math.min(clip.bodyPos.length - 1, frameIndex + 1);
  const fraction = frameFloat - frameIndex;
  const current = clip.bodyPos[frameIndex];
  const next = clip.bodyPos[nextIndex];
  const bodyPos = new THREE.Vector3(
    current[0] + (next[0] - current[0]) * fraction,
    current[1] + (next[1] - current[1]) * fraction,
    current[2] + (next[2] - current[2]) * fraction,
  );
  return { joints, bodyPos, armVariation: armVariationMap, elbowBend };
}

export function clipDuration(clipName: string): number {
  return KAYKIT_CLIPS[clipName]?.duration ?? 0;
}

// Locomotion: idle/walk/run/sprint blended by speed with a shared
// normalized phase so feet never pop between gaits. Cycle lengths
// (meters per full 2-step cycle) match engine speeds — walk 1.8,
// run 4.2, sprint 7.2 m/s — so playback rate scales with speed and
// foot-slide stays minimal.
const GAIT_ANCHORS = [
  { clip: 'idle', speed: 0, cycleMeters: 0 },
  { clip: 'walk', speed: 1.8, cycleMeters: 1.92 },
  { clip: 'run', speed: 4.2, cycleMeters: 3.36 },
  { clip: 'sprint', speed: 7.2, cycleMeters: 4.8 },
] as const;

export class LocomotionClips {
  private phase = 0; // normalized cycle 0..1

  advance(deltaSeconds: number, speedMetersPerSecond: number): void {
    if (deltaSeconds <= 0) return;
    if (speedMetersPerSecond < 0.15) {
      this.phase = (this.phase + deltaSeconds / clipDuration('idle')) % 1;
      return;
    }
    // Interpolate cycle length between anchors for cadence.
    let cycleMeters = GAIT_ANCHORS[GAIT_ANCHORS.length - 1].cycleMeters;
    for (let index = 1; index < GAIT_ANCHORS.length; index += 1) {
      const previous = GAIT_ANCHORS[index - 1];
      const anchor = GAIT_ANCHORS[index];
      if (speedMetersPerSecond <= anchor.speed) {
        const fraction = previous.speed === 0
          ? 1
          : (speedMetersPerSecond - previous.speed) / (anchor.speed - previous.speed);
        cycleMeters = previous.cycleMeters +
          (anchor.cycleMeters - previous.cycleMeters) * Math.max(0, fraction);
        break;
      }
    }
    this.phase = (this.phase + (deltaSeconds * speedMetersPerSecond) / cycleMeters) % 1;
  }

  pose(speedMetersPerSecond: number): ClipPose {
    // Triangular weights between neighboring anchors.
    const weights = GAIT_ANCHORS.map((anchor, index) => {
      if (speedMetersPerSecond <= GAIT_ANCHORS[0].speed) return index === 0 ? 1 : 0;
      const last = GAIT_ANCHORS[GAIT_ANCHORS.length - 1];
      if (speedMetersPerSecond >= last.speed) return index === GAIT_ANCHORS.length - 1 ? 1 : 0;
      const previous = GAIT_ANCHORS[index - 1];
      const next = GAIT_ANCHORS[index + 1];
      if (previous && speedMetersPerSecond < anchor.speed && speedMetersPerSecond >= previous.speed) {
        return (speedMetersPerSecond - previous.speed) / (anchor.speed - previous.speed);
      }
      if (next && speedMetersPerSecond >= anchor.speed && speedMetersPerSecond < next.speed) {
        return 1 - (speedMetersPerSecond - anchor.speed) / (next.speed - anchor.speed);
      }
      return speedMetersPerSecond === anchor.speed ? 1 : 0;
    });
    const blended: ClipPose = {
      joints: new Map(),
      bodyPos: new THREE.Vector3(),
      armVariation: new Map(),
      elbowBend: new Map(),
    };
    let totalWeight = 0;
    GAIT_ANCHORS.forEach((anchor, index) => {
      const weight = weights[index];
      if (weight <= 0.001) return;
      const pose = sampleClip(anchor.clip, this.phase * clipDuration(anchor.clip));
      pose.joints.forEach((quaternion, joint) => {
        const existing = blended.joints.get(joint);
        if (!existing) {
          blended.joints.set(joint, quaternion.clone());
        } else {
          existing.slerp(quaternion, weight / (totalWeight + weight));
        }
      });
      pose.armVariation.forEach((quaternion, joint) => {
        const existing = blended.armVariation.get(joint);
        if (!existing) {
          blended.armVariation.set(joint, quaternion.clone());
        } else {
          existing.slerp(quaternion, weight / (totalWeight + weight));
        }
      });
      pose.elbowBend.forEach((bend, joint) => {
        const existing = blended.elbowBend.get(joint);
        blended.elbowBend.set(
          joint,
          existing === undefined
            ? bend
            : existing + (bend - existing) * (weight / (totalWeight + weight)),
        );
      });
      blended.bodyPos.addScaledVector(pose.bodyPos, weight);
      totalWeight += weight;
    });
    if (totalWeight > 0) blended.bodyPos.divideScalar(totalWeight);
    return blended;
  }
}
