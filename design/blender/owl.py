"""The RoNoscez mark: a brick whose two studs are the eyes of an owl.

"Noscez" comes from the Latin *noscere*, to know, hence the owl.
Usage: blender -b -P owl.py -- <output folder>
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit


def head(z=0.0, look=(0.0, 0.0), eye=0.5, pupil=0.27, detail=True):
    body = kit.material("Body", kit.MARIGOLD)
    cream = kit.material("Cream", kit.CREAM, 0.5, 0.1)
    ink = kit.material("Ink", kit.INK, 0.45, 0.0)
    beak = kit.material("Beak", kit.CORAL, 0.35)

    outline = kit.round_corners(
        [
            (-1.12, -0.98, 0.5),
            (1.12, -0.98, 0.5),
            (1.12, 1.16, 0.3),
            (0.42, 0.78, 0.5),
            (-0.42, 0.78, 0.5),
            (-1.12, 1.16, 0.3),
        ]
    )
    parts = [kit.slab("Head", outline, 1.1, body, bevel=0.11, location=(0, 0, z))]
    front = -0.55
    for side in (-1, 1):
        x = side * (eye + 0.015)
        parts.append(kit.stud("Eye", eye, 0.34, cream, (x, front - 0.08, z + 0.1), bevel=0.07))
        px, pz = x - side * 0.08 + look[0], z + 0.1 + look[1]
        parts.append(kit.stud("Pupil", pupil, 0.16, ink, (px, front - 0.24, pz), bevel=0.05))
        if detail:
            parts.append(kit.stud("Glint", pupil * 0.3, 0.05, cream, (px - 0.09, front - 0.325, pz + 0.1), bevel=0.015))
    nose = kit.round_corners([(0, -0.32, 0.12), (0.22, 0.08, 0.12), (0, 0.2, 0.12), (-0.22, 0.08, 0.12)])
    parts.append(kit.slab("Beak", nose, 0.42, beak, bevel=0.06, location=(0, front - 0.2, z - 0.36)))
    return parts


def main(out):
    os.makedirs(out, exist_ok=True)

    kit.reset()
    kit.studio()
    head()
    kit.camera((0, -12, 0.75), (0, 0, 0.06), ortho=2.72)
    kit.render(os.path.join(out, "icon.png"), 1024)

    # Toolbar sizes get their own model: larger eyes, no glint, less perspective.
    kit.reset()
    kit.studio()
    head(eye=0.54, pupil=0.31, detail=False)
    kit.camera((0, -12, 0.2), (0, 0, 0.07), ortho=2.27)
    kit.render(os.path.join(out, "icon-small.png"), 512)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1])
