"""Icons for the sections of the settings page, in the same toy-brick language.

Usage: blender -b -P sections.py -- <output folder>
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit

SIZE = 384


def palette():
    return {
        "body": kit.material("Body", kit.MARIGOLD),
        "deep": kit.material("Deep", kit.AMBER),
        "cream": kit.material("Cream", kit.CREAM, 0.5, 0.1),
        "ink": kit.material("Ink", "#2A2F3D", 0.4, 0.15),
        "coral": kit.material("Coral", kit.CORAL, 0.35),
    }


def tube(name, points, radius, mat, cyclic=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 10
    curve.use_fill_caps = True
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for point, co in zip(spline.points, points):
        point.co = (*co, 1)
    spline.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    curve.materials.append(mat)
    return obj


def arch(width, height, y, base, steps=32):
    """An upside-down U made of two legs and a half circle."""
    r = width / 2
    top = base + height - r
    arc = [(-r * math.cos(math.pi * s / steps), y, top + r * math.sin(math.pi * s / steps)) for s in range(steps + 1)]
    return [(-r, y, base), *arc, (r, y, base)]


def experiences(m):
    kit.box("Tile", (2.0, 0.6, 2.0), m["body"], 0.2)
    play = kit.round_corners([(-0.42, -0.6, 0.18), (0.66, 0, 0.18), (-0.42, 0.6, 0.18)])
    kit.slab("Play", play, 0.4, m["cream"], bevel=0.07, location=(0, -0.42, 0))


def servers(m):
    for i, z in enumerate((-0.72, 0, 0.72)):
        kit.box("Unit", (2.1, 1.2, 0.6), m["body"] if i != 1 else m["ink"], 0.14, (0, 0, z))
        kit.stud("Light", 0.12, 0.12, m["cream"] if i != 1 else m["coral"], (0.68, -0.62, z), bevel=0.03)
        kit.box("Slot", (0.72, 0.1, 0.13), m["cream"], 0.045, (-0.45, -0.61, z))


def pawn(m, x=0.0, y=0.0, scale=1.0, body="body", face=True):
    kit.box("Torso", (1.5 * scale, 0.8 * scale, 0.95 * scale), m[body], 0.26 * scale, (x, y, -0.62 * scale))
    kit.box("Head", (0.95 * scale, 0.85 * scale, 0.9 * scale), m["cream"], 0.24 * scale, (x, y, 0.42 * scale))
    if face:
        for side in (-1, 1):
            kit.stud("Eye", 0.085 * scale, 0.06, m["ink"], (x + side * 0.19 * scale, y - 0.44 * scale, 0.46 * scale), bevel=0.015)


def profiles(m):
    pawn(m, scale=1.12)


def communities(m):
    pawn(m, -0.78, 0.55, 0.82, "ink", False)
    pawn(m, 0.78, 0.55, 0.82, "coral", False)
    pawn(m, 0, -0.35, 0.95)


def marketplace(m):
    bag = kit.round_corners([(-0.95, -1.0, 0.25), (0.95, -1.0, 0.25), (0.82, 0.5, 0.18), (-0.82, 0.5, 0.18)])
    kit.slab("Bag", bag, 0.9, m["body"], bevel=0.09)
    tube("Handle", arch(0.86, 1.25, -0.32, -0.12), 0.095, m["ink"])
    for side in (-1, 1):
        kit.stud("Rivet", 0.15, 0.1, m["cream"], (side * 0.43, -0.47, -0.12), bevel=0.03)


def home(m):
    kit.box("Walls", (1.6, 1.1, 1.15), m["cream"], 0.12, (0, 0, -0.45))
    roof = kit.round_corners([(-1.2, 0.05, 0.16), (1.2, 0.05, 0.16), (0, 1.12, 0.2)])
    kit.slab("Roof", roof, 1.35, m["body"], bevel=0.09)
    door = kit.round_corners([(-0.26, -1.02, 0.03), (0.26, -1.02, 0.03), (0.26, -0.3, 0.24), (-0.26, -0.3, 0.24)])
    kit.slab("Door", door, 0.16, m["coral"], bevel=0.03, location=(0, -0.57, 0))


def appearance(m):
    kit.stud("Disc", 1.1, 0.5, m["body"], bevel=0.14)
    steps = 48
    half = [(0.8 * math.sin(math.pi * s / steps), 0.8 * math.cos(math.pi * s / steps), 0.03) for s in range(1, steps)]
    kit.stud("Light", 0.8, 0.12, m["cream"], (0, -0.27, 0), bevel=0.04)
    kit.slab("Dark", kit.round_corners([(0.0, 0.8, 0.05), *half, (0.0, -0.8, 0.05)], 3), 0.12, m["ink"], bevel=0.03, location=(0, -0.34, 0))


def privacy(m):
    tube("Shackle", arch(1.05, 1.35, 0, -0.1), 0.15, m["ink"])
    kit.box("Lock", (1.75, 0.85, 1.3), m["body"], 0.24, (0, 0, -0.45))
    kit.stud("Hole", 0.2, 0.12, m["ink"], (0, -0.43, -0.35), bevel=0.03)
    kit.box("Slot", (0.15, 0.1, 0.42), m["ink"], 0.04, (0, -0.43, -0.62))


SECTIONS = [experiences, servers, profiles, communities, marketplace, home, appearance, privacy]


def main(out):
    os.makedirs(out, exist_ok=True)
    for build in SECTIONS:
        kit.reset(128)
        kit.studio()
        build(palette())
        kit.camera((-4.6, -10.5, 4.4), (0, 0, -0.02), ortho=3.15)
        kit.render(os.path.join(out, f"{build.__name__}.png"), SIZE)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1])
