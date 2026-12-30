"""Build a lightweight fleet scene from a stream snapshot and export GLB.

Usage:
    blender -b -P blender/stream_to_scene.py -- snapshot.json out.glb

No network access. Example identifiers only.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

COLOR_ORDER = ["violet", "blue", "orange", "cyan", "red", "yellow", "green"]
POLE_HEX = {
    "violet": (0.545, 0.361, 0.965),
    "blue": (0.231, 0.510, 0.965),
    "orange": (0.976, 0.451, 0.086),
    "cyan": (0.024, 0.714, 0.831),
    "red": (0.937, 0.267, 0.267),
    "yellow": (0.918, 0.702, 0.031),
    "green": (0.133, 0.773, 0.369),
}
STATUS_EMISSION = {
    "working": 4.0,
    "idle": 1.1,
    "blocked": 2.8,
    "offline": 0.15,
}
RAFT_SLOTS = [
    (-6.7, -5.2),
    (6.7, -5.2),
    (-6.8, 0.4),
    (6.8, 0.4),
    (-6.7, 5.6),
    (6.7, 5.6),
    (0.0, 12.1),
]
CELL = 1.18
STAND_Y = 0.62


def argv_after_dash() -> list[str]:
    if "--" not in sys.argv:
        raise SystemExit("Expected: blender -b -P blender/stream_to_scene.py -- snapshot.json out.glb")
    return sys.argv[sys.argv.index("--") + 1 :]


def hex_rgb(color_name: str | None) -> tuple[float, float, float]:
    if color_name in POLE_HEX:
        return POLE_HEX[color_name]
    return (0.58, 0.64, 0.72)


def module_color(bots: list[dict]) -> str:
    for bot in bots:
        color = bot.get("color")
        if color in COLOR_ORDER:
            return color
    return "violet"


def layout_raft(bots: list[dict]) -> dict[str, tuple[float, float, float]]:
    grouped: dict[str, list[dict]] = {}
    for bot in bots:
        pole = bot.get("pole")
        if not pole:
            continue
        grouped.setdefault(pole, []).append(bot)

    poles = sorted(
        grouped.keys(),
        key=lambda pole: (COLOR_ORDER.index(module_color(grouped[pole])) if module_color(grouped[pole]) in COLOR_ORDER else 99, pole),
    )

    positions: dict[str, tuple[float, float, float]] = {}
    for index, pole in enumerate(poles):
        members = sorted(grouped[pole], key=lambda bot: bot["id"])
        slot_x, slot_z = RAFT_SLOTS[index % len(RAFT_SLOTS)]
        cols = 1 if len(members) <= 1 else 2 if len(members) <= 4 else 3
        rows = math.ceil(len(members) / cols)
        width = cols * CELL
        depth = rows * CELL
        for member_index, bot in enumerate(members):
            col = member_index % cols
            row = member_index // cols
            x = slot_x - width / 2 + CELL / 2 + col * CELL
            z = slot_z - depth / 2 + CELL / 2 + row * CELL
            positions[bot["id"]] = (x, STAND_Y, z)
    return positions


def pick_render_engine(scene: bpy.types.Scene) -> None:
    available = {item.identifier for item in scene.render.bl_rna.properties["engine"].enum_items}
    for name in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "CYCLES"):
        if name in available:
            scene.render.engine = name
            return


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    pick_render_engine(scene)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")


def make_material(name: str, color: tuple[float, float, float], emission: float) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.38
    emission_key = "Emission Color" if "Emission Color" in bsdf.inputs else "Emission"
    bsdf.inputs[emission_key].default_value = (*color, 1.0)
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = emission
    return material


def add_deck() -> None:
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=4.2, depth=0.18, location=(0.0, 0.0, 0.09))
    deck = bpy.context.active_object
    deck.name = "fleet_deck"
    deck.data.materials.append(make_material("deck", (0.18, 0.14, 0.10), 0.0))


def three_to_blender(position: tuple[float, float, float]) -> tuple[float, float, float]:
    x, y, z = position
    return (x, -z, y)


def add_bot(bot: dict, position: tuple[float, float, float]) -> bpy.types.Object:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.28, location=three_to_blender(position))
    obj = bpy.context.active_object
    obj.name = f"bot:{bot['id']}"
    color = hex_rgb(bot.get("color"))
    emission = STATUS_EMISSION.get(bot.get("status"), 0.2)
    obj.data.materials.append(make_material(f"mat:{bot['id']}", color, emission))
    obj["status"] = bot.get("status") or "offline"
    obj["task"] = bot.get("task") or ""
    obj["thought"] = bot.get("thought") or ""
    obj["pole"] = bot.get("pole") or ""
    obj["color"] = bot.get("color") or ""
    obj["label"] = bot.get("label") or bot["id"]
    return obj


def add_dispatch(dispatch: dict, positions: dict[str, tuple[float, float, float]]) -> None:
    start = positions.get(dispatch["from"])
    end = positions.get(dispatch["to"])
    if not start or not end:
        return
    start_b = Vector(three_to_blender(start))
    end_b = Vector(three_to_blender(end))
    mid = (start_b + end_b) / 2
    mid.z += 1.1
    curve = bpy.data.curves.new(f"dispatch:{dispatch['from']}->{dispatch['to']}", type="CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.035
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(2)
    for point, coord in zip(spline.bezier_points, (start_b, mid, end_b)):
        point.co = coord
        point.handle_left_type = "AUTO"
        point.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(curve.name, curve)
    bpy.context.collection.objects.link(obj)
    obj["from"] = dispatch["from"]
    obj["to"] = dispatch["to"]
    obj["task"] = dispatch.get("task") or ""
    obj.data.materials.append(make_material(f"mat:{curve.name}", (0.95, 0.82, 0.35), 2.2))


def export_glb(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    kwargs = {
        "filepath": str(path),
        "export_format": "GLB",
        "export_extras": True,
        "export_apply": True,
        "export_cameras": False,
        "export_lights": False,
    }
    try:
        bpy.ops.export_scene.gltf(**kwargs, export_draco_mesh_compression_enable=False)
    except TypeError:
        bpy.ops.export_scene.gltf(**kwargs)


def main() -> None:
    args = argv_after_dash()
    if len(args) < 2:
        raise SystemExit("Expected snapshot.json and out.glb")
    snapshot_path = Path(args[0])
    output_path = Path(args[1])
    snapshot = json.loads(snapshot_path.read_text(encoding="utf-8"))
    bots = [bot for bot in snapshot.get("bots", []) if isinstance(bot, dict) and bot.get("id")]
    positions = layout_raft(bots)

    reset_scene()
    add_deck()
    for bot in bots:
        position = positions.get(bot["id"], (0.0, STAND_Y, 0.0))
        add_bot(bot, position)
    for dispatch in snapshot.get("dispatches", []):
        if isinstance(dispatch, dict) and dispatch.get("from") and dispatch.get("to"):
            add_dispatch(dispatch, positions)
    export_glb(output_path)
    if not output_path.is_file() or output_path.stat().st_size == 0:
        raise SystemExit(f"GLB export failed: {output_path}")
    print(f"Wrote {output_path}")


if __name__ == "__main__":
    main()
