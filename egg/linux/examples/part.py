"""A small tray as a real part: 60 x 40 x 20 mm, made with build123d, checked with trimesh.

    cd /drive/world
    /drive/tools/cad/bin/python /usr/local/share/egg/examples/part.py          makes tray.stl and tray.glb
    /drive/tools/cad/bin/python /usr/local/share/egg/examples/part.py cup      makes cup.stl and cup.glb

Needs: egg-tools cad. Copy this file, change SIZE and shape(), and it is your own part.
The STL is in millimetres for a printer, the GLB in metres for the room."""
import math
import os
import sys

SIZE = (60.0, 40.0, 20.0)  # mm: wide, deep, high
WALL = 3.0
LIMIT = 60_000  # the room takes fewer triangles than this


def shape():
    from build123d import Align, Axis, Box, BuildPart, Locations, Mode, fillet
    low = (Align.CENTER, Align.CENTER, Align.MIN)
    with BuildPart() as tray:
        Box(*SIZE, align=low)
        fillet(tray.edges().filter_by(Axis.Z), radius=4)
        with Locations((0, 0, WALL)):
            Box(SIZE[0] - 2 * WALL, SIZE[1] - 2 * WALL, SIZE[2], align=low, mode=Mode.SUBTRACT)
    return tray.part


def faults(mesh):
    """Everything that is wrong with the finished mesh, in plain words."""
    found = []
    if not len(mesh.faces):
        return ["no triangles"]
    if len(mesh.faces) >= LIMIT:
        found.append(f"too many triangles: {len(mesh.faces)}, it must be under {LIMIT}")
    if any(abs(is_ - want) > 0.1 for is_, want in zip(mesh.extents, SIZE)):
        found.append("wrong size: " + " x ".join(f"{x:.2f}" for x in mesh.extents) + " mm")
    if not mesh.is_watertight:
        found.append("not watertight, there is a hole in the surface")
    if not mesh.volume > 0:
        found.append("no volume, the surface is inside out")
    return found


def main(name="tray"):
    import trimesh
    from build123d import export_stl
    stl, glb = name + ".stl", name + ".glb"
    new_stl, new_glb = name + ".new.stl", name + ".new.glb"
    try:
        if not export_stl(shape(), new_stl, tolerance=0.05, angular_tolerance=0.2):
            sys.exit("The STL could not be written.")
        mesh = trimesh.load_mesh(new_stl)
        bad = faults(mesh)
        if bad:
            sys.exit("Not saved: " + "; ".join(bad))
        size = " x ".join(f"{x:.1f}" for x in mesh.extents)
        # The same mesh for the room: metres instead of millimetres, and Y points up.
        mesh.apply_scale(0.001)
        mesh.apply_transform(trimesh.transformations.rotation_matrix(-math.pi / 2, (1, 0, 0)))
        mesh.export(new_glb)
        os.replace(new_stl, stl)
        os.replace(new_glb, glb)
    finally:
        for path in (new_stl, new_glb):
            if os.path.exists(path):
                os.remove(path)
    print(f"{stl} and {glb}: {size} mm, watertight, {len(mesh.faces)} triangles")


if __name__ == "__main__":
    main(*sys.argv[1:2])
