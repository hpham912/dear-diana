#!/usr/bin/env python3
"""Bake KayKit CC0 clips onto Dear Diana hero pivots.

Data-only GLB parse (no pack code executed). For each mapped bone we
compute the world-rotation delta from rest pose, then convert to the
hero pivot's local rotation: local = parentDelta^-1 * boneDelta
(hero pivots are axis-aligned at rest, facing +Z like KayKit).
Root/hips XZ translation is stripped (engine moves the hero); hips
Y/X sway is kept, scaled to hero proportions.
"""
import json
import math
import struct
import sys

CLIPS = {
    "idle": "Idle",
    "walk": "Walking_A",
    "run": "Running_A",
    "sprint": "Running_B",
    "attack1": "1H_Melee_Attack_Slice_Diagonal",
    "attack2": "1H_Melee_Attack_Slice_Horizontal",
    "attack3": "1H_Melee_Attack_Chop",
    "stab": "1H_Melee_Attack_Stab",
    "heavy": "2H_Melee_Attack_Chop",
    "hit": "Hit_A",
    "death": "Death_A",
    "dodge": "Dodge_Forward",
    "block": "Blocking",
    "blockHit": "Block_Hit",
}
# hero joint -> (kaykit bone, parent hero joint or None)
JOINTS = [
    ("body", "hips", None),
    ("torso", "chest", "body"),
    ("head", "head", "torso"),
    ("shoulderR", "upperarm.r", "torso"),
    ("elbowR", "lowerarm.r", "shoulderR"),
    ("shoulderL", "upperarm.l", "torso"),
    ("elbowL", "lowerarm.l", "shoulderL"),
    ("hipR", "upperleg.r", "body"),
    ("kneeR", "lowerleg.r", "hipR"),
    ("ankleR", "foot.r", "kneeR"),
    ("hipL", "upperleg.l", "body"),
    ("kneeL", "lowerleg.l", "hipL"),
    ("ankleL", "foot.l", "kneeL"),
]
PARENT_BONE = {  # kaykit hierarchy for mapped chain
    "hips": "root", "spine": "hips", "chest": "spine", "head": "chest",
    "upperarm.r": "chest", "lowerarm.r": "upperarm.r",
    "upperarm.l": "chest", "lowerarm.l": "upperarm.l",
    "upperleg.r": "hips", "lowerleg.r": "upperleg.r", "foot.r": "lowerleg.r",
    "upperleg.l": "hips", "lowerleg.l": "upperleg.l", "foot.l": "lowerleg.l",
    "root": None,
}
FPS = 30
HIPS_SCALE = 1.45  # kaykit chibi hips height -> hero proportions


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def qinv(q):
    return (-q[0], -q[1], -q[2], q[3])


def qnorm(q):
    n = math.sqrt(sum(v * v for v in q)) or 1.0
    return tuple(v / n for v in q)


def qslerp(a, b, t):
    dot = sum(x * y for x, y in zip(a, b))
    if dot < 0:
        b = tuple(-v for v in b)
        dot = -dot
    if dot > 0.9995:
        return qnorm(tuple(x + (y - x) * t for x, y in zip(a, b)))
    theta = math.acos(max(-1.0, min(1.0, dot)))
    s = math.sin(theta)
    wa = math.sin((1 - t) * theta) / s
    wb = math.sin(t * theta) / s
    return tuple(wa * x + wb * y for x, y in zip(a, b))


class Glb:
    def __init__(self, path):
        data = open(path, "rb").read()
        assert data[:4] == b"glTF", "not a GLB"
        json_len = struct.unpack("<I", data[12:16])[0]
        self.gltf = json.loads(data[20:20 + json_len])
        off = 20 + json_len
        bin_len = struct.unpack("<I", data[off:off + 4])[0]
        self.bin = data[off + 8:off + 8 + bin_len]
        self.node_index = {n.get("name"): i for i, n in enumerate(self.gltf["nodes"])}

    def accessor(self, idx):
        acc = self.gltf["accessors"][idx]
        view = self.gltf["bufferViews"][acc["bufferView"]]
        comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
        assert acc["componentType"] == 5126, "expected float32"
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = view.get("byteStride", comps * 4)
        out = []
        for i in range(acc["count"]):
            vals = struct.unpack_from("<" + "f" * comps, self.bin, start + i * stride)
            out.append(vals[0] if comps == 1 else vals)
        return out

    def rest_rotation(self, name):
        node = self.gltf["nodes"][self.node_index[name]]
        return qnorm(tuple(node.get("rotation", (0, 0, 0, 1))))

    def rest_translation(self, name):
        node = self.gltf["nodes"][self.node_index[name]]
        return tuple(node.get("translation", (0, 0, 0)))


def sample_track(times, values, t, is_quat):
    if t <= times[0]:
        return values[0]
    if t >= times[-1]:
        return values[-1]
    lo, hi = 0, len(times) - 1
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if times[mid] <= t:
            lo = mid
        else:
            hi = mid
    span = times[hi] - times[lo] or 1e-6
    f = (t - times[lo]) / span
    if is_quat:
        return qslerp(qnorm(values[lo]), qnorm(values[hi]), f)
    return tuple(a + (b - a) * f for a, b in zip(values[lo], values[hi]))


def bake(glb, clip_name):
    anim = next(a for a in glb.gltf["animations"] if a["name"] == clip_name)
    tracks = {}  # (node_name, path) -> (times, values)
    duration = 0.0
    for channel in anim["channels"]:
        sampler = anim["samplers"][channel["sampler"]]
        node_name = glb.gltf["nodes"][channel["target"]["node"]].get("name")
        times = glb.accessor(sampler["input"])
        values = glb.accessor(sampler["output"])
        tracks[(node_name, channel["target"]["path"])] = (times, values)
        duration = max(duration, times[-1])

    def local_rotation(bone, t):
        track = tracks.get((bone, "rotation"))
        if not track:
            return glb.rest_rotation(bone)
        return qnorm(sample_track(track[0], track[1], t, True))

    def world_rotation(bone, t, rest=False):
        chain = []
        cur = bone
        while cur:
            chain.append(cur)
            cur = PARENT_BONE.get(cur)
        q = (0, 0, 0, 1)
        for name in reversed(chain):
            q = qmul(q, glb.rest_rotation(name) if rest else local_rotation(name, t))
        return qnorm(q)

    bones = [bone for _, bone, _ in JOINTS]
    rest_world = {b: world_rotation(b, 0, rest=True) for b in bones}
    hips_rest = glb.rest_translation("hips")
    frames = max(2, round(duration * FPS) + 1)
    joint_frames = {joint: [] for joint, _, _ in JOINTS}
    body_pos = []
    prev = {}
    for frame in range(frames):
        t = min(duration, frame / FPS)
        deltas = {}
        for bone in bones:
            deltas[bone] = qnorm(qmul(world_rotation(bone, t), qinv(rest_world[bone])))
        bone_of = {joint: bone for joint, bone, _ in JOINTS}
        for joint, bone, parent in JOINTS:
            if parent is None:
                local = deltas[bone]
            else:
                local = qnorm(qmul(qinv(deltas[bone_of[parent]]), deltas[bone]))
            if joint in prev and sum(a * b for a, b in zip(prev[joint], local)) < 0:
                local = tuple(-v for v in local)
            prev[joint] = local
            joint_frames[joint].append([round(v, 4) for v in local])
        hips_track = tracks.get(("hips", "translation"))
        hips_pos = sample_track(hips_track[0], hips_track[1], t, False) if hips_track else hips_rest
        body_pos.append([
            round((hips_pos[0] - hips_rest[0]) * HIPS_SCALE, 4),
            round((hips_pos[1] - hips_rest[1]) * HIPS_SCALE, 4),
            0,  # root forward translation stripped; engine moves hero
        ])
    return {"duration": round(duration, 4), "fps": FPS,
            "joints": joint_frames, "bodyPos": body_pos}


def main():
    glb = Glb(sys.argv[1])
    out_path = sys.argv[2]
    clips = {key: bake(glb, name) for key, name in CLIPS.items()}
    lines = [
        "// Baked KayKit CC0 animation clips (Kay Lousberg, CC0 1.0 —",
        "// see docs/licenses/KayKit-LICENSE.txt). Generated by",
        "// tools/bake-kaykit-animations.py from Knight.glb; do not edit.",
        "// Quaternions [x,y,z,w] per hero pivot joint at 30 fps,",
        "// root translation stripped (engine moves the hero).",
        "export interface BakedClip {",
        "  duration: number;",
        "  fps: number;",
        "  joints: Record<string, number[][]>;",
        "  bodyPos: number[][];",
        "}",
        "export const KAYKIT_CLIPS: Record<string, BakedClip> = {",
    ]
    for key, clip in clips.items():
        lines.append(f"  {key}: {json.dumps(clip, separators=(',', ':'))},")
    lines.append("};")
    open(out_path, "w").write("\n".join(lines) + "\n")
    for key, clip in clips.items():
        print(key, clip["duration"], "s", len(clip["bodyPos"]), "frames")
    print("wrote", out_path)


if __name__ == "__main__":
    main()
