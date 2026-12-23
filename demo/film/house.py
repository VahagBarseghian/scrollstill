"""The film of the demonstration: a plan that becomes a house, in one day of sun.

    blender -b -P demo/film/house.py -- --out frames --frames 64 --width 1440 --height 900

Needs Blender 4.2 or later, and truenoon.py for the sun (https://github.com/VahagBarseghian/truenoon),
in this folder or named with --truenoon. The house does not exist; we drew it for this page.
Frames are PNG with a transparent ground, so they can sit on any page.
"""

import argparse
import math
import os
import random
import sys
from datetime import datetime, timedelta, timezone

import bpy
from mathutils import Euler, Vector

p = argparse.ArgumentParser()
p.add_argument("--out", default="frames")
p.add_argument("--frames", type=int, default=64)
p.add_argument("--only", default="")
p.add_argument("--width", type=int, default=1440)
p.add_argument("--height", type=int, default=900)
p.add_argument("--samples", type=int, default=16)
p.add_argument("--threads", type=int, default=0)
p.add_argument("--truenoon", default="")
a = p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [a.truenoon or HERE, HERE]
sys.dont_write_bytecode = True
import truenoon  # noqa: E402

LAT, LON, ZONE = 40.1792, 44.4991, timezone(timedelta(hours=4))
FROM, TO = datetime(2026, 3, 21, 9, 30, tzinfo=ZONE), datetime(2026, 3, 21, 17, 0, tzinfo=ZONE)

scene = bpy.context.scene
for o in list(bpy.data.objects):  # an empty scene, with your own preferences left alone
    bpy.data.objects.remove(o, do_unlink=True)
world = bpy.data.worlds.new("Sky")
scene.world = world
world.use_nodes = True
sky = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")


def srgb(code):
    v = [int(code[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v]


INK, PAPER = srgb("#101416"), srgb("#FFF4E2")
MATERIALS = {}


def material(name, colour, rough=0.85, drawn=PAPER):
    """`drawn` is what the plan shows in the first image; `colour` is what it becomes."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value = rough
    MATERIALS[name] = (b, srgb(colour), drawn, rough)
    return m


PLASTER = material("plaster", "#EFE4D2", drawn=INK)
ROOF = material("roof", "#E6D9C4")
PAVING = material("paving", "#B07A5C")
TIMBER = material("timber", "#8A5A36", 0.6, drawn=srgb("#8C867B"))
FLOOR = material("floor", "#B79873", 0.6)
WATER = material("water", "#12313A", 0.06, drawn=srgb("#C9C6BC"))
GLASS = material("glass", "#1B2A2E", 0.08, drawn=INK)
BARK = material("bark", "#4F3B2B", drawn=INK)
LEAF = material("leaf", "#6C7A3E", 0.7, drawn=srgb("#8C867B"))

RISE = []  # (object, begins, ends): what comes up out of the plan
GROW = []  # (object, axis, begins, ends): what slides over it


def box(name, x0, y0, z0, x1, y1, z1, mat, rise=None):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    if rise:
        RISE.append((o, *rise))
    return o


def wall(name, x0, y0, x1, y1, h, openings=(), rise=(0.10, 0.48)):
    """A wall along its longer side, in pieces around its openings: (from, to, sill, head)."""
    along = 0 if x1 - x0 > y1 - y0 else 1
    lo, hi = ((x0, x1) if along == 0 else (y0, y1))

    def piece(s0, s1, z0, z1, k):
        if s1 - s0 < 1e-6 or z1 - z0 < 1e-6:
            return
        c = (s0, y0, z0, s1, y1, z1) if along == 0 else (x0, s0, z0, x1, s1, z1)
        box("%s-%s" % (name, k), *c, PLASTER, rise)

    s = lo
    for k, (o0, o1, sill, head) in enumerate(sorted(openings)):
        piece(s, o0, 0, h, "%da" % k)
        piece(o0, o1, 0, sill, "%db" % k)
        piece(o0, o1, head, h, "%dc" % k)
        s = o1
    piece(s, hi, 0, h, "z")


T, H, LOW = 0.32, 3.2, 2.3
# The ground of the house, thin as paper at first.
box("base", -7.6, -6.1, -0.16, 7.6, 6.1, -0.02, ROOF)
box("court", -6.68, -5.18, -0.02, 3.0, 1.5, 0.0, PAVING)
box("floor-north", -6.68, 1.5, -0.02, 6.68, 5.18, 0.005, FLOOR)
box("floor-east", 3.0, -5.18, -0.02, 6.68, 1.5, 0.004, FLOOR)
box("pool", -5.9, -4.4, -0.015, -4.3, 0.2, 0.012, WATER)
for n, c in (("w", (-6.02, -4.52, -5.9, 0.32)), ("e", (-4.3, -4.52, -4.18, 0.32)), ("s", (-5.9, -4.52, -4.3, -4.4)), ("n", (-5.9, 0.2, -4.3, 0.32))):
    box("rim-" + n, c[0], c[1], 0, c[2], c[3], 0.09, ROOF, (0.1, 0.3))

# Walls: the house to the north and the east, the court to the south-west.
wall("north", -7, 5.18, 7, 5.5, H, [(-5.2, -3.6, 1.1, 2.4), (1.4, 3.0, 1.1, 2.4)])
wall("west", -7, 1.5, -6.68, 5.18, H, [(2.9, 4.1, 0.9, 2.4)])
wall("court-front", -6.68, 1.5, 3.0, 1.5 + T, H, [(-5.9, -1.3, 0.0, 2.5), (-0.4, 0.8, 0.0, 2.5)])
wall("east", 6.68, -5.5, 7, 5.18, H, [(-3.6, -2.0, 1.1, 2.4), (2.6, 4.0, 0.9, 2.4)])
wall("wing-front", 3.0, -5.5, 3.0 + T, 1.5, H, [(-4.3, -0.3, 0.0, 2.5)])
wall("wing-south", 3.32, -5.5, 6.68, -5.18, H, [(4.3, 5.7, 0.9, 2.4)])
wall("inner", 0.9 + T, 1.82, 0.9 + 2 * T, 5.18, H, [(2.4, 3.4, 0.0, 2.2)])
box("corner", 3.0, 1.5, 0, 3.32, 1.82, H, PLASTER, (0.10, 0.48))
wall("garden-west", -7, -5.5, -6.68, 1.5, LOW)
wall("garden-south", -6.68, -5.5, 3.0, -5.18, LOW, [(-2.6, -1.0, 0.0, LOW)])
for n, c in (("a", (-5.9, 1.66, -1.3, 1.70)), ("b", (-0.4, 1.66, 0.8, 1.70)), ("c", (3.16, -4.3, 3.20, -0.3))):
    box("glass-" + n, c[0], c[1], 0, c[2], c[3], 2.5, GLASS, (0.2, 0.5))
for i in range(1, 4):  # the posts of the long window
    x = -5.9 + i * 4.6 / 4
    box("post-%d" % i, x - 0.03, 1.56, 0, x + 0.03, 1.72, 2.5, TIMBER, (0.2, 0.5))
    y = -4.3 + i * 1.0
    box("post-e%d" % i, 3.06, y - 0.03, 0, 3.22, y + 0.03, 2.5, TIMBER, (0.2, 0.5))
box("gate", -2.6, -5.42, 0, -1.0, -5.34, LOW - 0.15, TIMBER, (0.2, 0.5))
for i in range(14):  # the stair to the roof, along the wing
    box("step-%d" % i, 1.9, -4.9 + i * 0.29, 0, 3.0, -4.61 + i * 0.29, 0.22 * (i + 1), PLASTER, (0.16 + i * 0.012, 0.5))
box("table", -2.6, -1.6, 0.68, -0.6, -0.75, 0.74, TIMBER, (0.35, 0.6))
for i, (x, y) in enumerate(((-2.5, -1.5), (-0.76, -1.5), (-2.5, -0.91), (-0.76, -0.91))):
    box("leg-%d" % i, x, y, 0, x + 0.06, y + 0.06, 0.68, TIMBER, (0.35, 0.6))
box("bench", -2.5, -2.2, 0.38, -0.7, -1.88, 0.44, TIMBER, (0.35, 0.6))
for i, x in enumerate((-2.3, -0.96)):
    box("block-%d" % i, x, -2.16, 0, x + 0.06, -1.92, 0.38, TIMBER, (0.35, 0.6))

# The roofs slide over the rooms, from their far ends.
north = box("roof-north", 0, 1.2, 0, 14.5, 5.75, 0.24, ROOF)
north.location = (-7.25, 0, H)
east = box("roof-east", 2.8, -6.9, 0, 7.25, 0, 0.24, ROOF)
east.location = (0, 1.2, H)
for roof, (x0, y0, x1, y1), lights in ((north, (0, 1.2, 14.5, 5.75), ((2.2, 2.9, 3.4, 4.1), (9.6, 2.9, 10.8, 4.1))), (east, (2.8, -6.9, 7.25, 0), ((4.4, -3.6, 5.6, -2.4),))):
    lip = [(x0, y0, x1, y0 + 0.2), (x0, y1 - 0.2, x1, y1), (x0, y0 + 0.2, x0 + 0.2, y1 - 0.2), (x1 - 0.2, y0 + 0.2, x1, y1 - 0.2)]
    for i, q in enumerate(lip):  # the raised edge of the roof
        if roof is north and i == 0:  # left open where the two roofs meet
            q = (x0, y0, 10.25, y0 + 0.2)
        if roof is north and i == 3:  # and here
            q = (x1 - 0.2, y0, x1, y1 - 0.2)
        if roof is east:
            if i == 1:
                continue
            q = (q[0], q[1], q[2], y1 if i else q[3])
        box("%s-lip-%d" % (roof.name, i), q[0], q[1], 0.24, q[2], q[3], 0.38, ROOF).parent = roof
    for i, q in enumerate(lights):
        for o in (box("%s-frame-%d" % (roof.name, i), q[0], q[1], 0.0, q[2], q[3], 0.18, PLASTER),
                  box("%s-light-%d" % (roof.name, i), q[0] + 0.1, q[1] + 0.1, 0.10, q[2] - 0.1, q[3] - 0.1, 0.20, GLASS)):
            o.location = roof.location + Vector((0, 0, 0.22))
            RISE.append((o, 0.76, 0.92))
GROW += [(north, 0, 0.42, 0.74), (east, 1, 0.52, 0.80)]


def tree(at, seed):
    r = random.Random(seed)
    curve = bpy.data.curves.new("tree", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.resolution_u = "3D", 1.0, 2, 3
    tips = []

    def branch(p0, d, length, width, depth):
        n = 5
        pts, q, v = [p0], p0.copy(), d.copy()
        for _ in range(n):
            v = (v + Vector((r.uniform(-.22, .22), r.uniform(-.22, .22), r.uniform(-.04, .16)))).normalized()
            q = q + v * length / n
            pts.append(q.copy())
        s = curve.splines.new("POLY")
        s.points.add(n)
        for i, c in enumerate(pts):
            s.points[i].co, s.points[i].radius = (*c, 1), width * (1 - 0.45 * i / n)
        if depth == 0:
            tips.extend(pts[2:])
            return
        for k in range(3 if depth > 1 else 4):
            turn = Euler((0, r.uniform(0.35, 0.85), k * 2.1 + r.uniform(0, 1.6)))
            e = Vector((0, 0, 1))
            e.rotate(turn)
            e = (e + v * 0.75).normalized()
            branch(pts[-1 - (k % 2)], e, length * r.uniform(0.62, 0.8), width * 0.55, depth - 1)

    branch(Vector((0, 0, 0)), Vector((0.06, 0.02, 1)), 1.5, 0.085, 3)
    trunk = bpy.data.objects.new("tree", curve)
    curve.materials.append(BARK)
    v, f = [], []
    for c in tips:
        for _ in range(11):
            m = c + Vector((r.gauss(0, .17), r.gauss(0, .17), r.gauss(0, .12)))
            e = Euler((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(0, 6.3)))
            size, k = r.uniform(.045, .08), len(v)
            for q in ((-1, 0, 0), (0, -.45, 0), (1, 0, 0), (0, .45, 0)):
                w = Vector(q) * size
                w.rotate(e)
                v.append(m + w)
            f.append((k, k + 1, k + 2, k + 3))
    me = bpy.data.meshes.new("leaves")
    me.from_pydata(v, [], f)
    me.materials.append(LEAF)
    leaves = bpy.data.objects.new("leaves", me)
    root = bpy.data.objects.new("root", None)
    for o in (root, trunk, leaves):
        scene.collection.objects.link(o)
    trunk.parent = leaves.parent = root
    root.location = at
    return root


TREE = tree((-1.7, -3.55, 0), 7)

ground = box("ground", -60, -60, -0.2, 60, 60, -0.161, ROOF)
ground.is_shadow_catcher = True

lamp = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
lamp.rotation_mode = "QUATERNION"
scene.collection.objects.link(lamp)
camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
scene.collection.objects.link(camera)
scene.camera = camera

scene.render.engine = "CYCLES"
c = scene.cycles
c.samples, c.use_adaptive_sampling, c.adaptive_threshold, c.use_denoising = a.samples, True, 0.03, True
c.denoising_prefilter, c.denoising_quality = "FAST", "BALANCED"
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.seed = 5, 3, 2, 1, 3
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = a.width, a.height, 100
scene.render.image_settings.file_format, scene.render.image_settings.color_mode, scene.render.image_settings.compression = "PNG", "RGBA", 40
scene.render.use_persistent_data = True
if a.threads:
    scene.render.threads_mode, scene.render.threads = "FIXED", a.threads
scene.view_settings.view_transform = "Standard"


def ease(t, t0=0.0, t1=1.0):
    x = min(1, max(0, (t - t0) / (t1 - t0)))
    return x * x * x * (x * (6 * x - 15) + 10)


def mix(p0, p1, k):
    return [x + (y - x) * k for x, y in zip(p0, p1)]


def lum(rgb):
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]


def pose(t):
    drawn = 1 - ease(t, 0.06, 0.34)
    for b, colour, first, rough in MATERIALS.values():
        b.inputs["Base Color"].default_value = (*mix(colour, first, drawn), 1)  # the drawing gives off its own flat colour
        b.inputs["Roughness"].default_value = rough + (0.95 - rough) * drawn
        b.inputs["Specular IOR Level"].default_value = 0.5 * (1 - drawn)
        b.inputs["Emission Color"].default_value = (*first, 1)
        b.inputs["Emission Strength"].default_value = drawn
    for o, t0, t1 in RISE:
        k = ease(t, t0, t1)
        o.scale.z = max(0.004, k)
        if t0 > 0.7:
            o.hide_render = k < 0.004
    for o, axis, t0, t1 in GROW:
        k = ease(t, t0, t1)
        o.scale[axis] = max(k, 0.001)
        for q in (o, *o.children):
            q.hide_render = k < 0.002
    k = ease(t, 0.36, 0.86)
    TREE.scale = (1.3 * max(k, 0.015),) * 3

    s = truenoon.sun(LAT, LON, FROM + (TO - FROM) * t)
    l = truenoon.light(s, 0.08)
    v = Vector(s["vector"])
    lamp.rotation_quaternion = v.to_track_quat("Z", "Y")
    # The camera keeps the light level of the picture, as an eye would; the colour and the balance of sun and sky are real.
    level = 2.75 * max(0.03, 1 - drawn) / (0.72 * l["sun"]["lux"] + l["sky"]["lux"])
    beam, dome = ([c ** 0.6 for c in l[k]["rgb"]] for k in ("sun", "sky"))  # and as an eye would, it forgives part of the tint
    lamp.data.color, lamp.data.angle = beam, math.radians(s["diameter"])
    lamp.data.energy = l["sun"]["lux"] * level / lum(beam)
    sky.inputs["Color"].default_value = (*dome, 1)
    sky.inputs["Strength"].default_value = l["sky"]["lux"] * level / lum(dome) / math.pi

    k = ease(t, 0.04, 1)
    height, turn, far = math.radians(89.9 - 60.9 * k), math.radians(-90 - 33 * k), 62 - 2 * k + 9 * math.sin(math.pi * k)
    target = Vector((1.9 * k, 0.9 * k, 0.9 * k))
    camera.location = target + Vector((math.cos(height) * math.cos(turn), math.cos(height) * math.sin(turn), math.sin(height))) * far
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = 92 - 10 * k
    camera.data.clip_end = 300


os.makedirs(a.out, exist_ok=True)
wanted = [int(x) for x in a.only.split(",")] if a.only else range(1, a.frames + 1)
for i in wanted:
    path = os.path.abspath(os.path.join(a.out, "%04d.png" % i))
    if os.path.exists(path) and not a.only:
        continue
    pose((i - 1) / (a.frames - 1))
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("frame", i, flush=True)
