"""Shared modelling and render helpers for the RoNoscez artwork.

Everything is built from code so that each image can be rendered again from an
empty scene, with no .blend file to keep in step.
"""

import math

import bpy

INK = "#0C0E14"
CREAM = "#FFF3DC"
MARIGOLD = "#FFA51F"
AMBER = "#F07F13"
CORAL = "#F2543D"


def srgb(value):
    """Turn a #RRGGBB string into the linear RGBA that Blender expects."""
    channels = [int(value[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels] + [1.0]


def material(name, color, roughness=0.42, coat=0.25):
    found = bpy.data.materials.get(name)
    if found:
        return found
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    node.inputs["Base Color"].default_value = srgb(color)
    node.inputs["Roughness"].default_value = roughness
    node.inputs["Coat Weight"].default_value = coat
    node.inputs["Coat Roughness"].default_value = 0.3
    return mat


def paint(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


def round_corners(points, steps=10):
    """Round every corner of a closed outline. Each point is (x, z, radius)."""
    out = []
    count = len(points)
    for i, (px, pz, radius) in enumerate(points):
        ax, az, _ = points[i - 1]
        bx, bz, _ = points[(i + 1) % count]
        ua, ub = (ax - px, az - pz), (bx - px, bz - pz)
        la, lb = math.hypot(*ua), math.hypot(*ub)
        ua, ub = (ua[0] / la, ua[1] / la), (ub[0] / lb, ub[1] / lb)
        half = math.acos(max(-1, min(1, ua[0] * ub[0] + ua[1] * ub[1]))) / 2
        cut = min(radius / math.tan(half), la * 0.49, lb * 0.49)
        start = (px + ua[0] * cut, pz + ua[1] * cut)
        end = (px + ub[0] * cut, pz + ub[1] * cut)
        for s in range(steps + 1):
            t = s / steps
            # A quadratic curve through the corner reads as a soft, moulded edge.
            x = (1 - t) ** 2 * start[0] + 2 * t * (1 - t) * px + t * t * end[0]
            z = (1 - t) ** 2 * start[1] + 2 * t * (1 - t) * pz + t * t * end[1]
            out.append((x, z))
    return out


def slab(name, outline, depth, mat, bevel=0.08, location=(0, 0, 0), rotation=(0, 0, 0)):
    """Extrude a front-facing outline (x, z) into a slab with moulded edges."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    curve.extrude = max(depth / 2 - bevel, 0.001)
    curve.bevel_depth = bevel
    curve.bevel_resolution = 6
    curve.offset = -bevel
    spline = curve.splines.new("POLY")
    spline.points.add(len(outline) - 1)
    for point, (x, z) in zip(spline.points, outline):
        point.co = (x, z, 0, 1)
    spline.use_cyclic_u = True
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (math.pi / 2 + rotation[0], rotation[1], rotation[2])
    curve.materials.append(mat)
    return obj


def box(name, size, mat, radius=0.12, location=(0, 0, 0), rotation=(0, 0, 0)):
    """A rounded box with its size given as (width, depth, height)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    soften(obj, radius)
    return paint(obj, mat)


def soften(obj, radius, segments=6):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = radius
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(40)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def stud(name, radius, depth, mat, location=(0, 0, 0), rotation=(math.pi / 2, 0, 0), bevel=0.05):
    """A disc that faces the camera by default, like a stud on a brick."""
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=128, radius=radius, depth=depth, location=location, rotation=rotation
    )
    obj = bpy.context.object
    obj.name = name
    soften(obj, bevel)
    return paint(obj, mat)


def ball(name, radius, mat, location=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=radius, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return paint(obj, mat)


def area_light(name, location, target, size, power, color=(1, 1, 1)):
    data = bpy.data.lights.new(name, "AREA")
    data.size = size
    data.energy = power
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    aim(obj, target)
    return obj


def aim(obj, target):
    from mathutils import Vector

    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def reset(samples=192):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            prefs.compute_device_type = backend
        except TypeError:
            continue
        prefs.get_devices()
        if any(d.type == backend for d in prefs.devices):
            for device in prefs.devices:
                device.use = device.type == backend
            scene.cycles.device = "GPU"
            break
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs["Color"].default_value = (1.0, 0.97, 0.93, 1)
    background.inputs["Strength"].default_value = 0.55
    return scene


def studio(scale=1.0):
    """One soft key from the top left, a cool rim and a low fill."""
    area_light("Key", (-3 * scale, -5 * scale, 5 * scale), (0, 0, 0), 3.5 * scale, 330 * scale**2, (1, 0.96, 0.9))
    area_light("Rim", (4 * scale, 2.5 * scale, 4 * scale), (0, 0, 0), 2.5 * scale, 260 * scale**2, (0.85, 0.92, 1))
    area_light("Fill", (4 * scale, -5 * scale, -1 * scale), (0, 0, 0), 4 * scale, 70 * scale**2)


def camera(location, target, ortho=None, lens=70):
    data = bpy.data.cameras.new("Camera")
    if ortho:
        data.type = "ORTHO"
        data.ortho_scale = ortho
    else:
        data.lens = lens
    obj = bpy.data.objects.new("Camera", data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    aim(obj, target)
    bpy.context.scene.camera = obj
    return obj


def render(path, width, height=None):
    scene = bpy.context.scene
    scene.render.resolution_x = width
    scene.render.resolution_y = height or width
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
