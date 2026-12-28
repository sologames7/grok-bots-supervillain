"""Generate a generic, reconfigurable 3D office in Blender (3.0+).

Usage:
    blender --background --python scripts/generate_hq_scene.py -- office.blend

All dimensions are in meters. This script contains no personal data.
"""

import math
import os
import sys

import bpy
from mathutils import Vector

# ---------------------------------------------------------------------------
# Parameters
# ---------------------------------------------------------------------------
WIDTH = 16.0          # X axis, west to east
DEPTH = 12.0          # Y axis, south to north
HEIGHT = 3.2
EXTERIOR_THICKNESS = 0.20
INTERIOR_THICKNESS = 0.12
INTERIOR_HEIGHT = 2.40
GRID_STEP = 1.0

# Hide the two walls closest to the overview camera so the interior is visible.
# Their geometry remains full-size; unhide them in the Outliner at any time.
CUTAWAY_VIEW = True

# name: (x, y, length, rotation in degrees). Local X runs along each wall.
PARTITIONS = {
    "Wall_Partition_North": (-5.35, 4.75, 2.30, 90),
    "Wall_Partition_East": (5.35, 4.75, 2.30, 90),
    "Wall_Partition_South": (5.35, -4.75, 2.30, 90),
    "Wall_Partition_West": (-5.35, -4.75, 2.30, 90),
}

MATS = {}
COLS = {}


def material(name, color, roughness=0.6, metallic=0.0, transmission=0.0, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 0.28 if transmission else 1.0)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if transmission:
        key = "Transmission Weight" if "Transmission Weight" in bsdf.inputs else "Transmission"
        bsdf.inputs[key].default_value = transmission
        bsdf.inputs["Alpha"].default_value = 0.28
        if hasattr(mat, "surface_render_method"):
            try:
                mat.surface_render_method = "BLENDED"
            except (TypeError, AttributeError):
                pass
        elif hasattr(mat, "blend_method"):
            try:
                mat.blend_method = "BLEND"
            except (TypeError, AttributeError):
                pass
    if emission:
        key = "Emission Color" if "Emission Color" in bsdf.inputs else "Emission"
        bsdf.inputs[key].default_value = (*color, 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission
    MATS[name] = mat
    return mat


class Model:
    """Combine simple parts into one object whose origin is at its base."""

    def __init__(self, name):
        self.name = name
        self.verts = []
        self.faces = []
        self.face_mats = []
        self.mats = []

    def _add(self, verts, faces, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        offset = len(self.verts)
        self.verts.extend(verts)
        self.faces.extend(tuple(offset + i for i in f) for f in faces)
        self.face_mats.extend([self.mats.index(mat)] * len(faces))

    def box(self, center, size, mat, angle=0.0):
        """Add a box. center is the middle of the box."""
        cx, cy, cz = center
        sx, sy, sz = (v / 2.0 for v in size)
        a = math.radians(angle)
        ca, sa = math.cos(a), math.sin(a)
        local = [
            (-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
            (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz),
        ]
        verts = [(cx + x * ca - y * sa, cy + x * sa + y * ca, cz + z) for x, y, z in local]
        faces = [
            (0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
            (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
        ]
        self._add(verts, faces, mat)

    def cylinder(self, center, radius, height, mat, segments=32, top_radius=None):
        """Add a vertical cylinder; center is the middle of its base."""
        cx, cy, cz = center
        rt = radius if top_radius is None else top_radius
        verts = []
        for z, r in ((cz, radius), (cz + height, rt)):
            for i in range(segments):
                a = 2.0 * math.pi * i / segments
                verts.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
        faces = [tuple(reversed(range(segments))), tuple(range(segments, 2 * segments))]
        for i in range(segments):
            j = (i + 1) % segments
            faces.append((i, j, j + segments, i + segments))
        self._add(verts, faces, mat)

    def sphere(self, center, radii, mat, segments=12, rings=8):
        cx, cy, cz = center
        rx, ry, rz = radii
        verts = [(cx, cy, cz - rz)]
        for j in range(1, rings):
            phi = -math.pi / 2 + math.pi * j / rings
            for i in range(segments):
                theta = 2 * math.pi * i / segments
                verts.append((
                    cx + rx * math.cos(phi) * math.cos(theta),
                    cy + ry * math.cos(phi) * math.sin(theta),
                    cz + rz * math.sin(phi),
                ))
        verts.append((cx, cy, cz + rz))
        top = len(verts) - 1
        faces = []
        for i in range(segments):
            n = (i + 1) % segments
            faces.append((0, 1 + n, 1 + i))
        for j in range(rings - 2):
            for i in range(segments):
                n = (i + 1) % segments
                a = 1 + j * segments + i
                b = 1 + j * segments + n
                faces.append((a, b, b + segments, a + segments))
        last = 1 + (rings - 2) * segments
        for i in range(segments):
            n = (i + 1) % segments
            faces.append((last + i, last + n, top))
        self._add(verts, faces, mat)

    def build(self, collection, location=(0, 0, 0), rotation=0.0):
        mesh = bpy.data.meshes.new(self.name + "_Mesh")
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.update()
        for mat in self.mats:
            mesh.materials.append(MATS[mat])
        for poly, index in zip(mesh.polygons, self.face_mats):
            poly.material_index = index
        obj = bpy.data.objects.new(self.name, mesh)
        COLS[collection].objects.link(obj)
        obj.location = location
        obj.rotation_euler.z = math.radians(rotation)
        return obj


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    COLS.clear()
    scene = bpy.context.scene
    scene.name = "Office_HQ"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.unit_settings.length_unit = "METERS"

    for name in (
        "00_Structure",
        "01_Walls_Exterior",
        "02_Walls_Interior_Reconfigurable",
        "03_Zone_CEO_Center",
        "04_Zone_Bots",
        "05_Lighting_Camera",
    ):
        col = bpy.data.collections.new(name)
        scene.collection.children.link(col)
        COLS[name] = col

    material("Floor_Wood", (0.48, 0.32, 0.19), 0.48)
    material("Concrete", (0.20, 0.21, 0.22), 0.85)
    material("Grid", (0.36, 0.25, 0.16), 0.7)
    material("Wall_White", (0.82, 0.79, 0.72), 0.8)
    material("Frame_Dark", (0.055, 0.065, 0.075), 0.38, 0.45)
    material("Glass", (0.45, 0.72, 0.78), 0.08, transmission=0.9)
    material("Desk_Wood", (0.72, 0.54, 0.34), 0.4)
    material("Desk_White", (0.88, 0.86, 0.80), 0.4)
    material("CEO_Dark", (0.08, 0.10, 0.13), 0.32, 0.2)
    material("Brass", (0.72, 0.48, 0.20), 0.3, 0.75)
    material("Screen", (0.025, 0.06, 0.09), 0.2, emission=0.25)
    material("Zone_North", (0.12, 0.38, 0.40), 0.85)
    material("Zone_East", (0.55, 0.30, 0.20), 0.85)
    material("Zone_South", (0.25, 0.32, 0.52), 0.85)
    material("Zone_West", (0.35, 0.43, 0.22), 0.85)
    material("Plant", (0.10, 0.32, 0.14), 0.8)
    material("Pot", (0.70, 0.66, 0.58), 0.7)
    material("Light", (1.0, 0.82, 0.58), 0.4, emission=3.0)


def build_structure():
    floor = Model("Floor_Slab")
    floor.box((0, 0, -0.13), (WIDTH + 0.4, DEPTH + 0.4, 0.20), "Concrete")
    floor.box((0, 0, -0.015), (WIDTH, DEPTH, 0.03), "Floor_Wood")
    obj = floor.build("00_Structure")
    obj["width_m"] = WIDTH
    obj["depth_m"] = DEPTH
    obj["ceiling_height_m"] = HEIGHT

    grid = Model("Reference_Grid_1m")
    count_x = int(round(WIDTH / GRID_STEP))
    count_y = int(round(DEPTH / GRID_STEP))
    for i in range(count_x + 1):
        x = -WIDTH / 2 + i * GRID_STEP
        grid.box((x, 0, 0.002), (0.012, DEPTH, 0.004), "Grid")
    for j in range(count_y + 1):
        y = -DEPTH / 2 + j * GRID_STEP
        grid.box((0, y, 0.002), (WIDTH, 0.012, 0.004), "Grid")
    grid_obj = grid.build("00_Structure")
    grid_obj["step_m"] = GRID_STEP
    grid_obj.hide_render = True

    ceiling = Model("Ceiling_Perimeter_Frame")
    ceiling.box((0, DEPTH / 2, HEIGHT - 0.10), (WIDTH + 0.2, 0.20, 0.20), "Frame_Dark")
    ceiling.box((0, -DEPTH / 2, HEIGHT - 0.10), (WIDTH + 0.2, 0.20, 0.20), "Frame_Dark")
    ceiling.box((-WIDTH / 2, 0, HEIGHT - 0.10), (0.20, DEPTH - 0.2, 0.20), "Frame_Dark")
    ceiling.box((WIDTH / 2, 0, HEIGHT - 0.10), (0.20, DEPTH - 0.2, 0.20), "Frame_Dark")
    obj = ceiling.build("00_Structure")
    # Keep the overhead frame available but out of the way of the overview.
    if CUTAWAY_VIEW:
        obj.hide_set(True)
        obj.hide_render = True


def wall_segment(model, x0, x1, z0, z1, thickness, mat):
    if x1 - x0 > 1e-6 and z1 - z0 > 1e-6:
        model.box(((x0 + x1) / 2, 0, (z0 + z1) / 2), (x1 - x0, thickness, z1 - z0), mat)


def build_exterior():
    walls = [
        ("North", (0, DEPTH / 2, 0), WIDTH + EXTERIOR_THICKNESS, 0),
        ("East", (WIDTH / 2, 0, 0), DEPTH - EXTERIOR_THICKNESS, 90),
        ("South", (0, -DEPTH / 2, 0), WIDTH + EXTERIOR_THICKNESS, 0),
        ("West", (-WIDTH / 2, 0, 0), DEPTH - EXTERIOR_THICKNESS, 90),
    ]
    for side, location, length, rotation in walls:
        wall = Model("Wall_Exterior_" + side)
        glass = Model("Window_Glass_" + side)
        frame = Model("Window_Frame_" + side)
        bays = 4 if side in ("North", "South") else 3
        bay = length / bays
        sill, top = 0.75, 2.65

        for i in range(bays):
            left = -length / 2 + i * bay
            right = left + bay
            center = (left + right) / 2
            is_door = side == "South" and i == bays // 2
            opening_width = 1.60 if is_door else min(2.60, bay - 1.0)
            a = center - opening_width / 2
            b = center + opening_width / 2
            bottom = 0.0 if is_door else sill
            upper = 2.30 if is_door else top

            wall_segment(wall, left, a, 0, HEIGHT, EXTERIOR_THICKNESS, "Wall_White")
            wall_segment(wall, b, right, 0, HEIGHT, EXTERIOR_THICKNESS, "Wall_White")
            wall_segment(wall, a, b, upper, HEIGHT, EXTERIOR_THICKNESS, "Wall_White")
            wall_segment(wall, a, b, 0, bottom, EXTERIOR_THICKNESS, "Wall_White")

            frame.box((a, 0, (bottom + upper) / 2), (0.07, 0.24, upper - bottom), "Frame_Dark")
            frame.box((b, 0, (bottom + upper) / 2), (0.07, 0.24, upper - bottom), "Frame_Dark")
            frame.box((center, 0, upper), (opening_width, 0.24, 0.07), "Frame_Dark")
            if not is_door:
                frame.box((center, 0, bottom), (opening_width + 0.08, 0.28, 0.07), "Frame_Dark")
                frame.box((center, 0, (bottom + upper) / 2), (0.05, 0.12, upper - bottom), "Frame_Dark")
                glass.box((center, 0, (bottom + upper) / 2), (opening_width - 0.06, 0.025, upper - bottom - 0.06), "Glass")

        wall_obj = wall.build("01_Walls_Exterior", location, rotation)
        wall_obj["length_m"] = length
        wall_obj["height_m"] = HEIGHT
        wall_obj["thickness_m"] = EXTERIOR_THICKNESS
        wall_obj["reconfigurable"] = True
        for part in (glass, frame):
            child = part.build("01_Walls_Exterior", location, rotation)
            child.parent = wall_obj
            child.matrix_parent_inverse = wall_obj.matrix_basis.inverted()

        if CUTAWAY_VIEW and side in ("South", "East"):
            for obj in [wall_obj] + list(wall_obj.children):
                obj.hide_set(True)
                obj.hide_render = True


def build_partitions():
    for name, (x, y, length, rotation) in PARTITIONS.items():
        wall = Model(name)
        t = INTERIOR_THICKNESS
        lower = 1.05
        wall.box((0, 0, lower / 2), (length, t, lower), "Desk_Wood")
        wall.box((0, 0, lower), (length, t + 0.02, 0.05), "Frame_Dark")
        wall.box((0, 0, INTERIOR_HEIGHT - 0.03), (length, t, 0.06), "Frame_Dark")
        for end in (-1, 1):
            wall.box(
                (end * (length / 2 - 0.03), 0, (lower + INTERIOR_HEIGHT) / 2),
                (0.06, t, INTERIOR_HEIGHT - lower),
                "Frame_Dark",
            )
        wall.box(
            (0, 0, (lower + INTERIOR_HEIGHT - 0.06) / 2),
            (length - 0.12, 0.025, INTERIOR_HEIGHT - 0.06 - lower),
            "Glass",
        )
        obj = wall.build("02_Walls_Interior_Reconfigurable", (x, y, 0), rotation)
        obj["length_m"] = length
        obj["height_m"] = INTERIOR_HEIGHT
        obj["thickness_m"] = t
        obj["reconfigurable"] = True


def set_wall(name, location=None, rotation_degrees=None, visible=None):
    """Reconfigure a wall and its attached windows from the Blender console or MCP."""
    obj = bpy.data.objects[name]
    if location is not None:
        obj.location = location
    if rotation_degrees is not None:
        obj.rotation_euler.z = math.radians(rotation_degrees)
    if visible is not None:
        for item in [obj] + list(obj.children_recursive):
            item.hide_set(not visible)
            item.hide_render = not visible
    bpy.context.view_layer.update()
    return obj


def add_chair(model, x, y, fabric, base=0.0, scale=1.0):
    """Chair facing local +Y; its backrest is on the local -Y side."""
    s = scale
    model.cylinder((x, y, base + 0.06 * s), 0.30 * s, 0.04 * s, "Frame_Dark", 5)
    model.cylinder((x, y, base + 0.10 * s), 0.035 * s, 0.34 * s, "Frame_Dark", 12)
    model.box((x, y, base + 0.47 * s), (0.52 * s, 0.50 * s, 0.09 * s), fabric)
    model.box((x, y - 0.23 * s, base + 0.77 * s), (0.52 * s, 0.08 * s, 0.55 * s), fabric)
    for side in (-1, 1):
        model.box((x + side * 0.29 * s, y, base + 0.58 * s), (0.035 * s, 0.035 * s, 0.20 * s), "Frame_Dark")
        model.box((x + side * 0.29 * s, y + 0.01 * s, base + 0.69 * s), (0.06 * s, 0.36 * s, 0.035 * s), "Frame_Dark")


def add_monitor(model, x, y, base=0.0, width=0.62):
    model.box((x, y, base + 0.765), (0.24, 0.16, 0.02), "Frame_Dark")
    model.box((x, y, base + 0.86), (0.045, 0.045, 0.20), "Frame_Dark")
    model.box((x, y, base + 1.10), (width, 0.045, 0.38), "Frame_Dark")
    model.box((x, y - 0.026, base + 1.10), (width - 0.04, 0.008, 0.33), "Screen")


def add_desk(model, width, depth, mat, base=0.0):
    model.box((0, 0, base + 0.725), (width, depth, 0.05), mat)
    for sx in (-1, 1):
        for sy in (-1, 1):
            model.box(
                (sx * (width / 2 - 0.10), sy * (depth / 2 - 0.09), base + 0.35),
                (0.05, 0.05, 0.70),
                "Frame_Dark",
            )


def build_ceo():
    model = Model("CEO_Center")
    base = 0.08
    model.cylinder((0, 0, 0), 1.85, 0.04, "Brass", 64)
    model.cylinder((0, 0, 0.04), 1.78, 0.04, "CEO_Dark", 64)
    add_desk(model, 2.40, 1.00, "Desk_Wood", base)
    # Three monitors arranged toward the seated supervisor.
    add_monitor(model, 0, 0.22, base, 0.72)
    add_monitor(model, -0.78, 0.22, base, 0.62)
    add_monitor(model, 0.78, 0.22, base, 0.62)
    model.box((0, -0.22, base + 0.765), (0.46, 0.15, 0.02), "Frame_Dark")
    add_chair(model, 0, -0.95, "CEO_Dark", base, 1.15)
    obj = model.build("03_Zone_CEO_Center", (0, 0, 0))
    obj["role"] = "Central supervision"
    obj["reconfigurable"] = True


def add_label(text, parent, collection, local_location, size=0.20):
    curve = bpy.data.curves.new(text + "_Label", type="FONT")
    curve.body = text
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.size = size
    curve.extrude = 0.0
    obj = bpy.data.objects.new(text + "_Label", curve)
    COLS[collection].objects.link(obj)
    curve.materials.append(MATS["Desk_White"])
    obj.parent = parent
    obj.location = local_location
    # Keep floor labels readable from the overview camera.
    obj.rotation_euler.z = -parent.rotation_euler.z
    return obj


def add_plant(name, x, y, collection="00_Structure"):
    plant = Model(name)
    plant.cylinder((0, 0, 0), 0.22, 0.42, "Pot", 20, top_radius=0.28)
    plant.cylinder((0, 0, 0.40), 0.035, 0.65, "Plant", 8)
    for i in range(7):
        a = i * 2.0 * math.pi / 7
        plant.sphere(
            (0.20 * math.cos(a), 0.20 * math.sin(a), 0.85 + 0.10 * (i % 3)),
            (0.18, 0.18, 0.38),
            "Plant",
        )
    plant.sphere((0, 0, 1.20), (0.20, 0.20, 0.38), "Plant")
    return plant.build(collection, (x, y, 0))


def build_bots():
    # Local +Y is the direction the seated user faces.
    # All workstations face the central supervisor.
    zones = [
        ("North", 0, [(x, 4.35) for x in (-3.9, -1.3, 1.3, 3.9)]),
        ("East", -90, [(6.35, y) for y in (2.7, 0.9, -0.9, -2.7)]),
        ("South", 180, [(x, -4.35) for x in (3.9, 1.3, -1.3, -3.9)]),
        ("West", 90, [(-6.35, y) for y in (-2.7, -0.9, 0.9, 2.7)]),
    ]
    # North workstations: the outer side is +Y, so the seated user faces -Y.
    # Reverse the initial orientation accordingly.
    orientations = {"North": 180, "East": 90, "South": 0, "West": -90}

    index = 1
    for zone, _, positions in zones:
        accent = "Zone_" + zone
        carpet = Model("Zone_" + zone + "_Carpet")
        if zone in ("North", "South"):
            y = 4.35 if zone == "North" else -4.35
            carpet.box((0, 0, 0.008), (10.0, 2.65, 0.016), accent)
            location = (0, y, 0)
        else:
            x = 6.35 if zone == "East" else -6.35
            carpet.box((0, 0, 0.008), (2.65, 7.0, 0.016), accent)
            location = (x, 0, 0)
        carpet.build("04_Zone_Bots", location)

        for x, y in positions:
            name = "Bot_%02d" % index
            model = Model(name)
            add_desk(model, 1.40, 0.70, "Desk_White")
            add_monitor(model, 0, 0.16)
            model.box((0, -0.16, 0.762), (0.40, 0.13, 0.018), "Frame_Dark")
            model.box((0.32, -0.16, 0.765), (0.06, 0.09, 0.025), "Frame_Dark")
            add_chair(model, 0, -0.78, accent)
            obj = model.build("04_Zone_Bots", (x, y, 0.016), orientations[zone])
            obj["workstation_id"] = name
            obj["zone"] = zone
            obj["reconfigurable"] = True
            add_label(name, obj, "04_Zone_Bots", (0, 0.85, 0.005), 0.17)
            index += 1

    plants = [
        (-7.35, 5.35), (7.35, 5.35), (-7.35, -5.35), (7.35, -5.35),
        (-3.0, 2.25), (3.0, 2.25), (-3.0, -2.25), (3.0, -2.25),
    ]
    for i, (x, y) in enumerate(plants, 1):
        add_plant("Plant_%02d" % i, x, y)


def look_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def build_lighting_camera():
    scene = bpy.context.scene
    world = bpy.data.worlds.new("Office_World")
    if world.node_tree is None:
        world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (0.65, 0.72, 0.80, 1.0)
    background.inputs["Strength"].default_value = 0.45
    scene.world = world

    lights = [
        ("Light_Key", (-4.0, -3.0, 8.0), 1800, 7.0, (1.0, 0.86, 0.70)),
        ("Light_Fill", (5.0, 3.0, 7.0), 1200, 6.0, (0.82, 0.90, 1.0)),
        ("Light_Center", (0.0, 0.0, 3.0), 250, 2.5, (1.0, 0.80, 0.58)),
        ("Light_North", (-3.0, 4.0, 3.0), 220, 3.0, (1.0, 0.88, 0.72)),
    ]
    for name, location, energy, size, color in lights:
        data = bpy.data.lights.new(name, type="AREA")
        data.energy = energy
        data.shape = "DISK"
        data.size = size
        data.color = color
        obj = bpy.data.objects.new(name, data)
        COLS["05_Lighting_Camera"].objects.link(obj)
        obj.location = location
        look_at(obj, (location[0] * 0.3, location[1] * 0.3, 0))

    sun_data = bpy.data.lights.new("Light_Sun", type="SUN")
    sun_data.energy = 1.5
    sun_data.angle = math.radians(12)
    sun_data.color = (1.0, 0.91, 0.80)
    sun = bpy.data.objects.new("Light_Sun", sun_data)
    COLS["05_Lighting_Camera"].objects.link(sun)
    sun.location = (4, -4, 10)
    look_at(sun, (0, 0, 0))

    camera_data = bpy.data.cameras.new("Camera_CEO_Overview")
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = max(WIDTH, DEPTH) * 1.30
    camera_data.clip_end = 200
    camera = bpy.data.objects.new("Camera_CEO_Overview", camera_data)
    COLS["05_Lighting_Camera"].objects.link(camera)
    camera.location = (16.0, -20.0, 20.0)
    look_at(camera, (0, 0, 0.4))
    scene.camera = camera

    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1100
    scene.render.resolution_percentage = 100
    scene.render.filepath = "//preview.png"

    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                for space in area.spaces:
                    if space.type == "VIEW_3D" and space.region_3d:
                        region = space.region_3d
                        region.view_perspective = "CAMERA"
                        region.view_location = (0, 0, 0)
                        region.view_distance = 24
                        region.view_rotation = camera.rotation_euler.to_quaternion()
                        space.shading.type = "SOLID"
                        space.shading.color_type = "MATERIAL"
                        space.shading.show_shadows = True
                        space.shading.show_cavity = True
                        space.overlay.show_floor = False
                        space.clip_end = 200


def output_path():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if args:
        path = os.path.abspath(os.path.expanduser(args[0]))
    else:
        path = os.path.abspath(os.path.join("local-data", "hq-base.blend"))
    if not path.lower().endswith(".blend"):
        raise ValueError("The output path must end in .blend")
    return path


def main():
    path = output_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    setup()
    build_structure()
    build_exterior()
    build_partitions()
    build_ceo()
    build_bots()
    build_lighting_camera()

    for obj in bpy.context.view_layer.objects:
        obj.select_set(False)
    center = bpy.data.objects["CEO_Center"]
    center.select_set(True)
    bpy.context.view_layer.objects.active = center
    bpy.context.view_layer.update()

    bpy.ops.wm.save_as_mainfile(filepath=path)
    print("SCENE_SAVED:", path)
    print("OBJECT_COUNT:", len(bpy.context.scene.objects))


if __name__ == "__main__":
    main()
