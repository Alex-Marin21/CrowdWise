"""Builds the 3D model of the NIBIRU map from the same data as the 2D map.

    cd frontend && node ../nibiru/model3d/export_map.mjs    (writes map_data.json from BaseMap.jsx)
    python3 nibiru/model3d/build_map.py                     (writes frontend/public/nibiru_map.glb)

Needs only numpy and fontTools. The .glb opens in three.js and in Blender (File > Import > glTF).

Everything below is written in map pixels: x to the right, y down (like the 2D map), z up.
In the model 10 px = 1 unit and the middle of the official map (960, 504) is the origin. glTF has
Y up, so in three.js:  X = (x - 960) / 10,  Y = z / 10,  Z = (y - 504) / 10.
Each zone is one object named zone_<id>, with the zone ids of shared/zones.json.
"""
import json
import math
import random
import re
import struct
from collections import defaultdict
from pathlib import Path

import numpy as np
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
DATA = json.loads((HERE / "map_data.json").read_text(encoding="utf-8"))
C, ZONE = DATA["C"], DATA["ZONE"]
SCALE, CX, CY = 10, 960, 504

COLORS = {
    **{k: v for k, v in C.items()},
    "white": "#ffffff", "dark": "#2a1030", "metal": "#8d8797", "wood": "#b98d5c", "trunk": "#8a6a3c",
    "hot": "#f0088a", "stall": "#e66aa6", "glass": "#cfe8f5", "med": "#8e5a95", "orange": "#f2a24a",
    "roof_house": "#d9a58c", "window": "#b9d7e6", "palm1": "#5f9a3f", "palm2": "#4f8a34", "planter": "#cfe9a8",
    "planter_edge": "#8ab85a", "court_bt": "#e8a36a", "court_padel": "#3f6fd1", "lidl_blue": "#1f4fa8",
    "lidl_yellow": "#ffd600", "screen": "#ff5fb0", "globe": "#ff7cc0", "light": "#fff2b8", "seaText": "#8cc4dc", "foam": "#f4fbff", "tarmac": "#eceae4",
    "camp": "#f3eadb", "tent": "#f2a9cb", "boat": "#7a5a3a", "water": "#8fd3ee", "car1": "#f6b8d4", "car2": "#b9c3cf",
    **{f"tree{i}": c for i, c in enumerate(DATA["TREE_GREENS"])},
    **{f"{k}_body": v["body"] for k, v in DATA["STAND_STYLE"].items()},
    **{f"{k}_roof": v["roof"] for k, v in DATA["STAND_STYLE"].items()},
    **{f"planet{i}": p[3] for i, p in enumerate(DATA["PLANETS"])},
    **{f"planet{i}_b": p[4] for i, p in enumerate(DATA["PLANETS"])},
}
GLOW = {"screen", "globe", "light"}  # shine on their own, also in the shade
FONT = TTFont("/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf")

# ------------------------------------------------------------------ geometry (plain Python, no Blender)
PARTS = defaultdict(lambda: ([], [], [], []))  # object name -> vertices, faces, material per face, smooth per face
_group = "ground"
_frames = []  # local frames: (x, y, degrees clockwise on the map)


class at:
    """with at(x, y, deg): draw around (x, y), turned clockwise on the map."""
    def __init__(self, x, y, deg=0):
        self.frame = (x, y, math.radians(deg))

    def __enter__(self):
        _frames.append(self.frame)

    def __exit__(self, *_):
        _frames.pop()


def group(name):
    global _group
    _group = name


def to_map(x, y):
    for fx, fy, a in reversed(_frames):
        x, y = fx + x * math.cos(a) - y * math.sin(a), fy + x * math.sin(a) + y * math.cos(a)
    return x, y


def add(verts, faces, mat, smooth=False):
    """mat: one color name, or one per face."""
    vs, fs, ms, sm = PARTS[_group]
    start = len(vs)
    for x, y, z in verts:
        x, y = to_map(x, y)
        vs.append(((x - CX) / SCALE, (CY - y) / SCALE, z / SCALE))
    for i, f in enumerate(faces):
        fs.append(tuple(start + k for k in f))
        ms.append(mat if isinstance(mat, str) else mat[i])
        sm.append(smooth)


def loft(rings, mat, cap_mat=None, smooth=False):
    """Closed solid through a list of rings with the same number of points."""
    n = len(rings[0])
    verts = [p for ring in rings for p in ring]
    faces = [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i)
             for r in range(len(rings) - 1) for i in range(n)]
    last = (len(rings) - 1) * n
    add(verts, faces + [tuple(range(n)), tuple(range(last, last + n))], [mat] * (len(faces) + 1) + [cap_mat or mat], smooth)


def prism(poly, z0, z1, mat, top=None):
    loft([[(x, y, z0) for x, y in poly], [(x, y, z1) for x, y in poly]], mat, top)


def box(x, y, w, h, z0, z1, mat, top=None):
    """x, y = top-left corner, like an SVG rect."""
    prism([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], z0, z1, mat, top)


def round_box(x, y, w, h, r, z0, z1, mat, top=None):
    poly = []
    for cx, cy, a0 in ((x + w - r, y + r, -90), (x + w - r, y + h - r, 0), (x + r, y + h - r, 90), (x + r, y + r, 180)):
        poly += [(cx + r * math.cos(math.radians(a0 + a)), cy + r * math.sin(math.radians(a0 + a))) for a in (0, 45, 90)]
    prism(poly, z0, z1, mat, top)


def circle(x, y, r, n, z):
    return [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), z) for i in range(n)]


def cyl(x, y, r, z0, z1, mat, top=None, n=24, r1=None):
    loft([circle(x, y, r, n, z0), circle(x, y, r if r1 is None else r1, n, z1)], mat, top)


def cone(x, y, r, z0, z1, mats, n=24):
    """mats: one color, or a list that repeats around (stripes)."""
    verts = circle(x, y, r, n, z0) + [(x, y, z1)]
    mats = [mats] if isinstance(mats, str) else mats
    per_color = 2 if n == 24 else 1
    sides = [mats[i // per_color % len(mats)] for i in range(n)]
    add(verts, [(i, (i + 1) % n, n) for i in range(n)] + [tuple(range(n))], sides + [mats[0]])


def sphere(x, y, z, r, mat, n=16, rows=10, half=False, tilt=0.0, smooth=True):
    """mat(u, v) -> color name, or one color. half = dome. tilt leans the axis (planets)."""
    rows_list = [math.pi / 2 - (math.pi / 2 if half else math.pi) * i / rows for i in range(rows + 1)]
    verts, faces, mats = [], [], []
    for lat in rows_list:
        for i in range(n):
            a = 2 * math.pi * i / n
            px, py, pz = r * math.cos(lat) * math.cos(a), r * math.cos(lat) * math.sin(a), r * math.sin(lat)
            px, pz = px * math.cos(tilt) + pz * math.sin(tilt), -px * math.sin(tilt) + pz * math.cos(tilt)
            verts.append((x + px, y + py, z + pz))
    for k in range(rows):
        for i in range(n):
            a, b = k * n + i, k * n + (i + 1) % n
            face = (a, b, b + n, a + n)
            if k == 0:
                face = (0, b + n, a + n)  # one shared point at the pole, so the ball is closed
            elif k == rows - 1 and not half:
                face = (a, b, rows * n)
            faces.append(face)
            mats.append(mat if isinstance(mat, str) else mat(i / n, (k + 0.5) / rows))
    add(verts, faces, mats, smooth)


def ico(x, y, z, r, mat, squash=1.0):
    """Small faceted ball for the trees (20 faces, very light)."""
    t = (1 + 5 ** 0.5) / 2
    base = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
            (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    faces = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
             (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    k = r / math.hypot(1, t)
    add([(x + a * k, y + b * k, z + c * k * squash) for a, b, c in base], faces, mat)


def beam(a, b, w, mat):
    """Square bar between two 3D points."""
    ax, ay, az = a
    dx, dy, dz = b[0] - ax, b[1] - ay, b[2] - az
    length = math.sqrt(dx * dx + dy * dy + dz * dz)
    d = (dx / length, dy / length, dz / length)
    up = (1, 0, 0) if abs(d[2]) > 0.9 else (0, 0, 1)
    cross = lambda p, q: (p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0])
    s = cross(d, up)
    m = math.sqrt(sum(v * v for v in s))
    s = tuple(v / m * w / 2 for v in s)
    u = tuple(v for v in cross(s, d))
    corners = [(1, 1), (1, -1), (-1, -1), (-1, 1)]
    loft([[tuple(p[k] + i * s[k] + j * u[k] for k in range(3)) for i, j in corners] for p in (a, b)], mat)


def torus(x, y, z, r, w, mat, vertical=False, n=28, m=6, squash=1.0):
    """Ring around (x, y, z). vertical: stands up, seen from the south."""
    verts, faces = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        for j in range(m):
            b = 2 * math.pi * j / m
            q = r + w * math.cos(b)
            p, s, t = q * math.cos(a), q * math.sin(a), w * squash * math.sin(b)
            verts.append((x + p, y + t, z + s) if vertical else (x + p, y + s, z + t))
            faces.append((i * m + j, i * m + (j + 1) % m, (i + 1) % n * m + (j + 1) % m, (i + 1) % n * m + j))
    add(verts, faces, mat, True)


def ribbon(line, w, z0, z1, mat):
    """Flat path with round corners."""
    for i, (x, y) in enumerate(line):
        cyl(x, y, w / 2, z0, z1, mat, n=12)
        if i:
            px, py = line[i - 1]
            d = math.hypot(x - px, y - py)
            if d < 0.5:
                continue
            nx, ny = -(y - py) / d * w / 2, (x - px) / d * w / 2
            prism([(px + nx, py + ny), (x + nx, y + ny), (x - nx, y - ny), (px - nx, py - ny)], z0, z1, mat)


def gable(x, y, w, h, z0, z1, mat, over=2, north_south=None):
    """Two-sided roof, ridge along the longer side (or forced north-south)."""
    north_south = h > w if north_south is None else north_south
    x, y, w, h = x - over, y - over, w + 2 * over, h + 2 * over
    if not north_south:
        v = [(x, y, z0), (x + w, y, z0), (x + w, y + h, z0), (x, y + h, z0), (x, y + h / 2, z1), (x + w, y + h / 2, z1)]
        f = [(0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5), (0, 3, 2, 1)]
    else:
        v = [(x, y, z0), (x + w, y, z0), (x + w, y + h, z0), (x, y + h, z0), (x + w / 2, y, z1), (x + w / 2, y + h, z1)]
        f = [(0, 4, 5, 3), (1, 2, 5, 4), (0, 1, 4), (2, 3, 5), (0, 3, 2, 1)]
    add(v, f, mat)


def ear_clip(pts):
    """Triangles (indices) of a simple polygon, also when it is not convex."""
    n = len(pts)
    idx = list(range(n))
    area = sum(pts[i - 1][0] * pts[i][1] - pts[i][0] * pts[i - 1][1] for i in range(n))
    if area < 0:
        idx.reverse()
    turn = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    out = []
    while len(idx) > 3:
        for k in range(len(idx)):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = pts[i], pts[j], pts[l]
            if turn(a, b, c) <= 1e-12:
                continue
            if any(turn(a, b, q) >= 0 and turn(b, c, q) >= 0 and turn(c, a, q) >= 0
                   for q in (pts[m] for m in idx) if q not in (a, b, c)):
                continue
            out.append((i, j, l))
            break
        else:  # only points on one line are left here
            k = min(range(len(idx)), key=lambda k: abs(turn(pts[idx[k - 1]], pts[idx[k]], pts[idx[(k + 1) % len(idx)]])))
        idx.pop(k)
    return out + [tuple(idx)]


def glyph_contours(char):
    """Outlines of a letter in em units, curves cut into short lines."""
    glyphs = FONT.getGlyphSet()
    name = FONT.getBestCmap()[ord(char)]
    pen = DecomposingRecordingPen(glyphs)
    glyphs[name].draw(pen)
    em, contours = FONT["head"].unitsPerEm, []
    for op, args in pen.value:
        if op == "moveTo":
            contours.append([args[0]])
        elif op == "lineTo":
            contours[-1].append(args[0])
        elif op == "qCurveTo":
            ctrl = list(args)
            for i, c in enumerate(ctrl[:-1]):
                end = ctrl[-1] if i == len(ctrl) - 2 else ((c[0] + ctrl[i + 1][0]) / 2, (c[1] + ctrl[i + 1][1]) / 2)
                a = contours[-1][-1]
                for t in (1 / 3, 2 / 3, 1):
                    contours[-1].append(tuple((1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t * t * end[k] for k in (0, 1)))
    clean = []
    for c in contours:
        c = [(x / em, y / em) for x, y in c]
        c = [q for i, q in enumerate(c) if math.dist(q, c[i - 1]) > 1e-6]
        clean.append(c)
    return clean, glyphs[name].width / em


def with_holes(outer, holes):
    """One outline that walks into each hole and back, so ear_clip can fill it."""
    cross = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    hits = lambda a, b, c, d: cross(a, b, c) * cross(a, b, d) < 0 and cross(c, d, a) * cross(c, d, b) < 0
    for hole in holes:
        edges = [(q[i - 1], q[i]) for q in (outer, *holes) for i in range(len(q))]
        for i, j in sorted(((i, j) for i in range(len(outer)) for j in range(len(hole))), key=lambda ij: math.dist(outer[ij[0]], hole[ij[1]])):
            if not any(hits(outer[i], hole[j], c, d) for c, d in edges):
                break
        outer = outer[:i + 1] + hole[j:] + hole[:j + 1] + outer[i:]
    return outer


def text(s, x, y, z, size, mat, deg=0, standing=False, depth=1.0):
    """Flat on the ground (readable from the south), or standing up and facing south."""
    area = lambda c: sum(c[i - 1][0] * c[i][1] - c[i][0] * c[i - 1][1] for i in range(len(c)))
    inside = lambda q, c: sum((c[i - 1][1] > q[1]) != (c[i][1] > q[1]) and
                              q[0] < (c[i][0] - c[i - 1][0]) * (q[1] - c[i - 1][1]) / (c[i][1] - c[i - 1][1]) + c[i - 1][0]
                              for i in range(len(c))) % 2
    letters = [glyph_contours(c) for c in s]
    u = -sum(w for _, w in letters) / 2
    place = ((lambda a, b, d: (a * size, d * depth, z + b * size)) if standing
             else (lambda a, b, d: (a * size, (0.357 - b) * size, z + d * depth)))  # 0.714 em = height of a capital
    with at(x, y, deg):
        for contours, width in letters:
            solid = [c for c in contours if area(c) < 0]  # TrueType: outlines run clockwise, holes the other way
            for c in solid:
                holes = [h for h in contours if area(h) > 0 and inside(h[0], c)]
                points = [q for ring in (c, *holes) for q in ring]
                shape = with_holes(c, holes)
                n, index = len(points), {q: i for i, q in enumerate(points)}
                front = [tuple(index[shape[k]] for k in t) for t in ear_clip(shape)]
                faces = front + [tuple(n + k for k in t) for t in front]
                for ring in (c, *holes):
                    k = [index[q] for q in ring]
                    faces += [(k[i - 1], k[i], n + k[i], n + k[i - 1]) for i in range(len(k))]
                add([place(u + a, b, d) for d in (0, 1) for a, b in points], faces, mat)
            u += width


def svg_path(d, steps=10):
    """Points of an SVG path that uses only M, L, Q, C and Z with absolute coordinates."""
    pts = []
    for cmd, args in re.findall(r"([MLQCZ])([^MLQCZ]*)", d):
        v = [float(n) for n in re.findall(r"-?[\d.]+", args)]
        p = list(zip(v[::2], v[1::2]))
        size = {"M": 1, "L": 1, "Q": 2, "C": 3}.get(cmd, 0)
        for i in range(0, len(p), size or 1):
            if size == 1:
                pts.append(p[i])
            elif size:
                ctrl = [pts[-1], *p[i:i + size]]
                for s in range(1, steps + 1):
                    q = ctrl
                    while len(q) > 1:  # de Casteljau
                        q = [tuple(a + (b - a) * s / steps for a, b in zip(m, n)) for m, n in zip(q, q[1:])]
                    pts.append(q[0])
    return pts


# ------------------------------------------------------------------ small props
def palm(x, y, s=1.0, turn=0, z=0.0):
    height = 26 * s
    lean = 3 * s
    for i in range(3):
        a, b = i / 3, (i + 1) / 3
        cyl(x + lean * a * a, y, (1.7 - a * 0.6) * s, z + height * a, z + height * b + 0.5, "trunk", n=6, r1=(1.7 - b * 0.6) * s)
    tx, ty, tz = x + lean, y, z + height
    for k in range(8):
        a = math.radians(turn + k * 45 + (k % 2) * 8)
        c, d = math.cos(a), math.sin(a)
        spine = [(0, 0.8, 0.4), (6, 3.0, 2.6), (12, 1.6, 2.2), (17, -4.5, 0.2)]  # out, up, half width
        verts = []
        for out, up, half in spine:
            out, up, half = out * s, up * s, half * s
            verts += [(tx + c * out - d * half, ty + d * out + c * half, tz + up - half * 0.4),
                      (tx + c * out, ty + d * out, tz + up + 0.4 * s),
                      (tx + c * out + d * half, ty + d * out - c * half, tz + up - half * 0.4)]
        faces = [f for i in range(3) for f in ((i * 3, i * 3 + 1, i * 3 + 4, i * 3 + 3), (i * 3 + 1, i * 3 + 2, i * 3 + 5, i * 3 + 4))]
        add(verts, faces, "palm1" if k % 2 else "palm2")


def tree(x, y, r, i):
    h = r * 0.9
    cyl(x, y, r * 0.16, 0, h + r * 0.4, "trunk", n=5)
    ico(x - r * 0.45, y + r * 0.15, h + r * 0.45, r * 0.75, f"tree{i % 5}")
    ico(x + r * 0.45, y + r * 0.2, h + r * 0.5, r * 0.7, f"tree{(i + 2) % 5}")
    ico(x, y - r * 0.2, h + r * 1.05, r * 0.8, f"tree{(i + 1) % 5}")


def umbrella(x, y, r, h, mats):
    cyl(x, y, 0.5, 0, h, "metal", n=5)
    cone(x, y, r, h - r * 0.35, h + r * 0.15, mats, n=8)


STAND_SCALE = 0.7  # like CONTAINER_SCALE in BaseMap.jsx: leaves room for the walking routes
WALK_GAP = 4  # free px between a walking route and a container


def walk_lines():
    """The lines of the walking routes: the alleys, and around the fountain instead of through it (paths.js)."""
    x, y, r = ZONE["nibiru_square"]["x"], ZONE["nibiru_square"]["y"], 54
    lines = list(DATA["ALLEYS"]) + [[(x + r * math.cos(math.radians(a)), y + r * math.sin(math.radians(a))) for a in range(0, 361, 10)]]
    lines.append([(1428, 464), (1480, 525)])  # past the square, from the food court to the east
    for px, py in ((1428, 464), (1480, 525), (1487, 562), (1385, 612)):  # the ways onto the circle
        d = math.dist((px, py), (x, y))
        lines.append([(px, py), (x + (px - x) * r / d, y + (py - y) * r / d)])
    return lines


def stand_spots(sizes):
    """Where to draw every container: on its 2D point, or the shortest step aside if it blocks an alley."""
    walk = []  # a point every px
    for line in walk_lines():
        for a, b in zip(line, line[1:]):
            n = max(1, round(math.dist(a, b)))
            walk += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]
    walk = np.array(walk)
    awning = 4.5 * STAND_SCALE  # south side
    spots = [(s["x"], s["y"]) for s in DATA["STANDS"]]
    steps = sorted(((r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for r in np.arange(0.5, 24, 0.5)
                    for a in range(0, 360, 15)), key=lambda q: math.hypot(*q))

    def free(x, y, w, h):
        dx = np.abs(walk[:, 0] - x) - w / 2
        dy = np.maximum(y - h / 2 - walk[:, 1], walk[:, 1] - (y + h / 2 + awning))
        return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)).min() >= WALK_GAP

    for i, (w, h) in enumerate(sizes):
        x, y = spots[i]
        if free(x, y, w, h):
            continue
        for dx, dy in steps:
            p = (x + dx, y + dy)
            if free(*p, w, h) and all(abs(p[0] - q[0]) >= (w + a) / 2 + 0.5 or abs(p[1] - q[1]) >= (h + b) / 2 + 0.5
                                      for j, (q, (a, b)) in enumerate(zip(spots, sizes)) if j != i):
                spots[i] = p
                break
        else:
            print("no free place next to the alley:", DATA["STANDS"][i]["id"])
    return spots


def stand_sizes():
    """Width and depth of every container: as in 2D, but smaller where two stands are too close."""
    sizes = [[STAND_SCALE * (22 if s["category"] in ("nightlife", "shopping") else 16), STAND_SCALE * 11] for s in DATA["STANDS"]]
    spots = [(s["x"], s["y"]) for s in DATA["STANDS"]]
    for _ in range(60):
        for i in range(len(spots)):
            for j in range(i):
                dx, dy = abs(spots[i][0] - spots[j][0]), abs(spots[i][1] - spots[j][1])
                over_x = (sizes[i][0] + sizes[j][0]) / 2 + 1.0 - dx
                over_y = (sizes[i][1] + sizes[j][1]) / 2 + 1.0 - dy
                if over_x <= 0 or over_y <= 0:
                    continue
                axis = 0 if over_x / (sizes[i][0] + sizes[j][0]) < over_y / (sizes[i][1] + sizes[j][1]) else 1
                big = i if sizes[i][axis] >= sizes[j][axis] else j
                sizes[big][axis] = max((4, 3.4)[axis], sizes[big][axis] - 0.5)
    return sizes


def container(x, y, w, h, style):
    """Food / drinks / shop container with a striped awning over the window (south side, as in 2D)."""
    body, roof = f"{style}_body", f"{style}_roof"
    k = STAND_SCALE
    box(x - w / 2, y - h / 2, w, h, 0, 9 * k, body)
    box(x - w / 2 - 0.4, y - h / 2 - 0.4, w + 0.8, h + 0.8, 9 * k, 10.4 * k, roof)
    front = y + h / 2
    box(x - w * 0.38, front, w * 0.76, 0.3, 3.4 * k, 7 * k, "white")  # serving window
    box(x - w * 0.42, front, w * 0.84, 1.4 * k, 2.6 * k, 3.4 * k, roof)  # counter
    n = max(2, round(w / 3.2 / k))
    for i in range(n):
        x0, x1 = x - w / 2 + w * i / n, x - w / 2 + w * (i + 1) / n
        loft([[(x0, front, 8.8 * k), (x1, front, 8.8 * k), (x1, front, 8.2 * k), (x0, front, 8.2 * k)],
              [(x0, front + 4 * k, 7 * k), (x1, front + 4 * k, 7 * k), (x1, front + 4 * k, 6.4 * k), (x0, front + 4 * k, 6.4 * k)]], roof if i % 2 == 0 else "white")


def truss(x, y, z0, z1, w=3, mat="metal"):
    """Lattice tower."""
    h = w / 2
    corners = [(x - h, y - h), (x + h, y - h), (x + h, y + h), (x - h, y + h)]
    for cx, cy in corners:
        beam((cx, cy, z0), (cx, cy, z1), 0.6, mat)
    steps = max(2, round((z1 - z0) / 7))
    for i in range(steps):
        a, b = z0 + (z1 - z0) * i / steps, z0 + (z1 - z0) * (i + 1) / steps
        for k in range(4):
            p, q = corners[k], corners[(k + 1) % 4]
            beam((*p, a), (*q, b), 0.4, mat)


# ------------------------------------------------------------------ ground
def build_ground():
    group("ground")
    x0, y0, x1, y1 = (DATA["CANVAS"][k] for k in ("x0", "y0", "x1", "y1"))
    shore = svg_path(f"M1905,{y0} C1925,0 1895,500 1915,1000 C1930,1400 1910,1600 1925,{y1}", 14)
    sand = svg_path(f"M1840,{y0} C1860,0 1830,500 1850,1000 C1865,1400 1845,1600 1860,{y1}", 14)
    deep = svg_path(f"M2150,{y0} C2170,300 2140,800 2160,1200 C2170,1500 2150,1700 2160,{y1}", 14)

    prism([(x0, y0), *sand, (x0, y1)], -14, -0.6, "grass")
    n = len(sand)  # the beach slopes down into the water
    top = [(x, y, -0.6) for x, y in sand] + [(x + 14, y, -6) for x, y in shore]
    add(top + [(x, y, -14) for x, y, _ in top],
        [f for i in range(n - 1) for f in ((i, i + 1, n + i + 1, n + i), (2 * n + i, 3 * n + i, 3 * n + i + 1, 2 * n + i + 1))], "sand")
    prism([*shore, (x1, y1), (x1, y0)], -14, -4.5, "sea")
    prism([*deep, (x1, y1), (x1, y0)], -14, -4.1, "seaDeep")
    for wx, wy in ((2010, 150), (2250, 420), (2050, 700), (2350, 1000), (2080, 1300), (2300, 1550)):
        ribbon([(wx + i * 10, wy - 9 * math.sin(i * math.pi / 2)) for i in range(13)], 4, -4.2, -3.6, "foam")
    for rx in (-850,):
        for ry in (-650, 1050):
            round_box(rx, ry, 760, 700, 40, -1, 0, "field")

    # streets (same lines as the 2D map)
    for line, w in (([(40, y0), (40, y1)], 34), ([(735, 975), (1835, 975)], 26), ([(1822, 140), (1822, 975)], 20),
                    ([(1290, 975), (1290, y1)], 22), ([(990, 975), (990, y1)], 22), ([(735, 1290), (1835, 1290)], 22),
                    ([(735, 1550), (1835, 1550)], 22), ([(690, 140), (740, 140)], 22), ([(100, 280), (700, 280)], 24)):
        ribbon(line, w + 6, -1, 0.2, "roadEdge")
        ribbon(line, w, -1, 0.6, "road")
    for k in range(int((y1 - y0) / 60)):
        box(38.5, y0 + k * 60, 3, 30, 0.5, 0.9, "roadEdge")
    # railway
    box(727, y0, 16, y1 - y0, -1, 1, "roadEdge")
    for y in range(y0, y1, 12):
        box(728.5, y, 13, 4, 0.8, 1.8, "wood")
    for x in (731, 738):
        box(x, y0, 1.2, y1 - y0, 1.6, 3, "metal")

    # festival floor, lawns, alleys
    prism(DATA["FESTIVAL"], -1, 0.8, "ground")
    for d in DATA["LAWNS"]:
        poly = svg_path(d)
        prism(poly, 0, 1.6, "lawnEdge", "lawn")
    for line in DATA["ALLEYS"]:
        ribbon(line, 16, 0, 2.0, "alley")
    for x, y, r in DATA["ROUNDABOUTS"]:
        cyl(x, y, r, 0, 2.3, "alley")
        cyl(x, y, r * 0.5, 0, 4.0, "lawnEdge", "lawn")
        ico(x, y, 6, r * 0.3, "tree1")

    for s, x, y, size, deg in (("MAREA NEAGRĂ", 2420, 690, 64, 90), ("COSTINEȘTI", 1500, 1290, 18, 0),
                               ("DN 39", 84, 520, 24, -90), ("STR. HENRI COANDĂ", 1480, 1001, 22, 0),
                               ("STR. EMIL COSTINESCU", 1806, 620, 14, -90), ("GARA COSTINEȘTI", 640, 1052, 24, 0)):
        text(s, x, y, -3.9 if "MAREA" in s else 0.5 if y == 1290 else 0.1, size, "seaText" if "MAREA" in s else "label", deg)


def build_outside():
    group("zone_parking_bus")
    round_box(80, 20, 600, 230, 24, -1, 0.8, "roadEdge", "tarmac")
    rnd = random.Random(4)
    for i in range(10):
        box(120 + i * 55 - 2, 45, 4, 65, 0, 1.2, "white")
    for i in range(9):
        if rnd.random() < 0.8:
            x, m = 147 + i * 55, rnd.choice(["car1", "car2", "white", "stall"])
            round_box(x - 11, 56, 22, 42, 4, 1.5, 8, m)
            box(x - 9, 64, 18, 22, 8, 13, "window", m)
    for i in range(3):  # buses
        round_box(520 + i * 42, 148, 24, 72, 3, 2, 19, "pink", "pinkDark")
        box(519.5 + i * 42, 152, 25, 62, 10, 15, "window")
    cyl(420, 190, 34, 0, 1.8, "roadEdge", "white", n=32)
    text("H", 420, 190, 1.9, 40, "label")
    text("PARCARE", 180, -22, 0.1, 26, "label")

    group("zone_camping")
    round_box(790, 25, 470, 140, 24, -1, 0.8, "alley", "camp")
    for i in range(16):
        x, y = 834 + (i % 8) * 55, 62 + i // 8 * 55
        v = [(x - 13, y - 11, 0.8), (x + 13, y - 11, 0.8), (x + 13, y + 11, 0.8), (x - 13, y + 11, 0.8), (x, y - 11, 19), (x, y + 11, 19)]
        add(v, [(0, 4, 5, 3), (1, 2, 5, 4), (0, 1, 4), (2, 3, 5), (0, 3, 2, 1)], "tent" if i % 3 else "pinkDark")
        add([(x - 4, y + 11.2, 0.8), (x + 4, y + 11.2, 0.8), (x, y + 11.2, 14)], [(0, 1, 2)], "dark")
    text("CAMPING", 900, 0, 0.1, 26, "label")

    group("town")
    rnd = random.Random(9)
    for x, y, w, h in DATA["HOUSES"]:
        z = rnd.choice([22, 26, 32, 40])
        box(x, y, w, h, -1, z, "house")
        gable(x, y, w, h, z, z + 16, rnd.choice(["roof_house", "houseEdge", "roof_house"]), 4)
        for k in range(int(w // 18)):
            box(x + 8 + k * 18, y + h, 8, 0.4, z - 14, z - 5, "window")
    box(560, 960, 130, 56, -1, 24, "house")  # railway station
    gable(560, 960, 130, 56, 24, 42, "roof_house", 5)
    box(690, 966, 26, 44, 17, 19, "stall")
    for y in (970, 1004):
        cyl(712, y, 1.2, 0, 17, "metal", n=6)

    group("boat")
    with at(1990, 880, -20):
        hull = lambda k, z: [(-50 * k, 0, z), (-30 * k, -11 * k, z), (36 * k, -11 * k, z), (52 * k, 0, z), (36 * k, 11 * k, z), (-30 * k, 11 * k, z)]
        loft([hull(0.75, -6), hull(1, 6)], "boat", "wood")
        box(-22, -6, 26, 12, 6, 15, "white")
        cyl(8, 0, 1, 6, 46, "boat", n=6)
        add([(9, 0, 44), (9, 0, 12), (40, 0, 12)], [(0, 1, 2)], "foam")


# ------------------------------------------------------------------ venues (same shapes as BaseMap.jsx)
def build_arena():
    group("zone_nibiru_arena")
    round_box(1237, 685, 128, 160, 10, 0, 2.4, "plaza")
    cyl(1298, 767, 50, 0, 2.8, "roadEdge", "ground", n=40)
    ribbon([(1298 + (6 + i * 2.1) * math.cos(i * 0.45), 767 + (6 + i * 2.1) * math.sin(i * 0.45)) for i in range(19)], 5, 2, 3.1, "alley")
    cyl(1298, 770, 9, 0, 3.6, "pinkDark", "pink")
    for x, y, w, h, label in ((1185, 765, 40, 36, "UVIP"), (1365, 755, 32, 36, "VIP")):  # VIP boxes: two decks and a canopy
        for z in (0, 13):
            box(x, y, w, h, z + (10 if z == 0 else 9), z + 12, "pinkDark", "pink")
        for px in (x + 1.5, x + w - 1.5):
            for py in (y + 1.5, y + h - 1.5):
                cyl(px, py, 0.9, 0, 36, "purple", n=6)
        box(x - 2, y - 2, w + 4, h + 4, 36, 38, "pinkDark", "pinkLight")
        text(label, x + w / 2, y + h / 2, 38.1, 12, "purple")
    # stage: deck, LED wall, side screens, stepped wings and a pink roof on lattice towers (faces north, to the crowd)
    prism([(1240, 838), (1270, 815), (1325, 815), (1352, 838), (1352, 892), (1240, 892)], 0, 8, "purple", "pinkLight")
    box(1262, 862, 68, 4, 8, 46, "purple")
    box(1265, 861.4, 62, 0.8, 12, 43, "screen")
    for k in range(5):  # shapes on the LED wall
        box(1269 + k * 11.5, 860.8, 7, 0.7, 14, 20 + (k % 3) * 8, "white" if k % 2 else "pink")
    for side in (-1, 1):
        m = 1296 + side * 56
        for tx in (m, m - side * 20):
            truss(tx, 842, 0, 56)
            truss(tx, 886, 0, 50)
        for k in range(4):
            a, w = 1296 + side * (58 + k * 17), 17
            x = a if side > 0 else a - w
            box(x, 846 + k * 2, w, 14, 0, 42 - k * 8, "purple")
            box(x + 2, 845.2 + k * 2, w - 4, 0.9, 5, 36 - k * 8, "screen" if k % 2 == 0 else "pinkDark")
            box(x - 0.5, 845 + k * 2, w + 1, 16, 42 - k * 8, 44 - k * 8, "stall")
        for k in range(5):  # line array speakers
            box(1296 + side * 46 - 4, 834 + k * 0.8, 8, 5, 48 - k * 4.4, 51.6 - k * 4.4, "dark")
    roof = [(1232, 832), (1296, 812), (1360, 832), (1356, 896), (1236, 896)]
    loft([[(x, y, 54 if y < 850 else 48) for x, y in roof], [(x, y, 62 if y < 850 else 52) for x, y in roof]], "pinkDark", "pink")
    for k in range(9):
        x = 1244 + k * 13
        beam((x, 834, 54), (x, 834, 50), 2.4, "dark")
        cyl(x, 834, 1.7, 48.6, 50, "light", n=8)
    box(1236, 820, 120, 3, 61, 85, "purple")  # sign, readable from both sides
    text("NIBIRU", 1296, 820, 64, 25, "white", deg=180, standing=True, depth=1.5)
    text("NIBIRU", 1296, 823, 64, 25, "white", standing=True, depth=1.5)
    # palms and the two big planters (same spots as 2D)
    for x in (1270, 1324):  # the walking route goes between them
        cyl(x, 712, 21, 0, 6, "planter_edge", "planter", n=28)
        palm(x, 712, 1.45, 10, 5)
    for i, (x, y, s) in enumerate(((1198, 735, 1), (1228, 745, .85), (1192, 815, 1), (1230, 818, .9), (1388, 728, 1), (1360, 742, .85),
                                   (1402, 805, 1), (1362, 815, .9), (1212, 880, 1.1), (1246, 904, .95), (1296, 908, 1), (1346, 904, .95), (1382, 880, 1.1))):
        palm(x, y, s, i * 17)


def build_hype_play():
    group("zone_hype_play")
    round_box(1422, 690, 140, 190, 8, 0, 2.4, "roadEdge", "tile")
    for x, y, r, m in ((1445, 703, 16, "pinkDark"), (1478, 698, 11, "pink"), (1462, 730, 12, "pinkLight")):
        sphere(x, y, 2, r, lambda u, v, m=m: "white" if int(u * 12 + v * 4) % 4 == 0 else m, n=12, rows=4, half=True, smooth=False)
    for i in range(4):  # checkerboard
        for j in range(3):
            box(1485 + i * 6.5, 720 + j * 7.3, 6.5, 7.3, 0, 4 if (i + j) % 2 else 6, "purple" if (i + j) % 2 else "pink")
    round_box(1522, 718, 30, 80, 6, 2, 9, "pinkDark", "pink")  # inflatable course
    for k in range(4):
        with at(1537, 729 + k * 19):
            for s in (-11, 11):
                cyl(s, 0, 3, 9, 22, "stall", n=10)
            beam((-13, 0, 23), (13, 0, 23), 5, "pinkLight")
    for y in (760, 772, 784):  # slides
        loft([[(1435, y, 2), (1435, y + 7, 2), (1435, y + 7, 22), (1435, y, 22)], [(1506, y, 2), (1506, y + 7, 2), (1506, y + 7, 4), (1506, y, 4)]], "pink")
        box(1433, y, 8, 7, 2, 23, "pinkDark")
    for x in (1456, 1508):
        cyl(x, 807, 1.6, 0, 18, "metal", n=6)
    round_box(1450, 803, 64, 8, 3.5, 14, 36, "dark")
    text("hype", 1482, 811.4, 20.5, 17, "white", standing=True)
    box(1435, 830, 64, 14, 0, 12, "purple")
    for k in range(8):
        box(1435 + k * 8, 829.6, 8, 14.8, 12, 13.4, "white" if k % 2 else "stall")
    box(1438, 855, 50, 18, 0, 11, "pink")
    gable(1438, 855, 50, 18, 11, 18, "pinkDark")
    for x, y in ((1515, 850), (1535, 862), (1512, 868), (1530, 845)):
        umbrella(x, y, 8, 14, ["stall", "white"])


def build_central_stage():
    group("zone_central_stage")
    with at(1640, 300, 25):  # opens to the south-west, like on the official map
        box(-75, -25, 150, 50, 0, 8, "purple", "pinkLight")
        box(-72, -24, 144, 4, 8, 46, "purple")
        for k in range(5):
            box(-66 + k * 27, -19.8, 24, 0.8, 13, 41, "screen" if k % 2 == 0 else "pinkDark")
        for x in (-72, -24, 24, 72):
            truss(x, -20, 8, 52)
            truss(x, 21, 8, 60)
        loft([[(-80, -28, 50), (80, -28, 50), (80, 26, 58), (-80, 26, 58)], [(-80, -28, 54), (80, -28, 54), (80, 26, 66), (-80, 26, 66)]], "pinkDark", "pink")
        for k in range(12):  # zigzag truss on the front, as in 2D
            a, b = -72 + k * 12, -60 + k * 12
            beam((a, 27, 59 if k % 2 else 65), (b, 27, 65 if k % 2 else 59), 1.2, "pinkLight")
            cyl(a + 6, 23, 1.7, 55.5, 57, "light", n=8)
        for s in (-1, 1):
            box(s * 91 - 10, -14, 20, 26, 0, 34, "purple")
            box(s * 91 - 8, 12, 16, 0.8, 8, 30, "screen")
            for k in range(5):
                box(s * 66 - 4, 24 + k * 0.6, 8, 5, 50 - k * 4.4, 53.6 - k * 4.4, "dark")
        box(-30, 10, 18, 9, 8, 15, "dark")  # DJ desk
        text("CENTRAL STAGE", 0, 20, 64, 15, "hot", standing=True, depth=2.5)


def build_food_court():
    group("zone_food_court")
    round_box(1150, 292, 285, 26, 6, 0, 2.2, "plaza")
    prism(svg_path("M1305,410 Q1360,395 1415,405 L1415,440 Q1360,432 1305,440 Z"), 0, 2.2, "plaza")
    round_box(1240, 472, 180, 40, 8, 0, 2.2, "plaza")
    box(1440, 292, 48, 30, 0, 14, "stall")
    box(1438, 290, 52, 34, 14, 16, "pinkDark", "pink")
    text("WC", 1464, 322.3, 3.5, 11, "white", standing=True)
    for x, y in ((1330, 450), (1300, 452), (1362, 450), (1395, 452), (1275, 520), (1330, 522), (1400, 522)):
        if any(abs(x - q["x"]) < 15 and abs(y - q["y"]) < 12 for q in DATA["STANDS"]):
            continue
        cyl(x, y, 3.5, 5, 6, "wood", n=10)
        umbrella(x, y, 9, 15, ["stall", "white"])


def build_square_and_comedy():
    group("zone_nibiru_square")
    x, y = ZONE["nibiru_square"]["x"], ZONE["nibiru_square"]["y"]
    cyl(x, y, 48, 0, 2.6, "roadEdge", "ground", n=48)
    for a in range(8):
        with at(x, y, a * 45):
            box(17, -1, 29, 2, 2, 3.0, "alley")
        with at(x, y, a * 45 + 22.5):
            box(36, -5, 4, 10, 2, 5, "wood")
    cyl(x, y, 16, 0, 5.5, "pinkDark", "pink", n=32)  # fountain with a small pink planet
    cyl(x, y, 13.5, 4, 5.8, "water", n=32)
    cyl(x, y, 2.4, 5, 13, "white", n=10)
    sphere(x, y, 18, 6.5, lambda u, v: "pink" if int(v * 7) % 2 else "hot", tilt=0.4)
    torus(x, y, 18, 10.5, 0.8, "pinkLight", squash=0.4)

    group("zone_comedy_club")
    # bandshell: arches that get smaller to the back, open to the lawn in the south
    with at(1468, 662):
        loft([[(34 * math.cos(math.radians(a)), 34 * math.sin(math.radians(a)) * 0.75 - 2, z) for a in range(180, 361, 15)] for z in (0, 5)], "pinkDark", "pinkLight")
        for k, m in enumerate(("pink", "pinkDark", "pink", "pinkDark", "pink")):
            r, y0 = 34 - k * 5.5, -2 - k * 4.6
            arc = [math.radians(a) for a in range(0, 181, 15)]
            ring = lambda q, yy: [(q * math.cos(a), yy, 3 + q * math.sin(a) * 0.95) for a in arc]
            o, i, o2, i2 = ring(r, y0), ring(r - 5.5, y0), ring(r, y0 - 5), ring(r - 5.5, y0 - 5)
            n = len(arc)
            faces = []
            for j in range(n - 1):
                faces += [(j, j + 1, n + j + 1, n + j), (2 * n + j, 3 * n + j, 3 * n + j + 1, 2 * n + j + 1),
                          (j, 2 * n + j, 2 * n + j + 1, j + 1), (n + j, n + j + 1, 3 * n + j + 1, 3 * n + j)]
            faces += [(0, n, 3 * n, 2 * n), (n - 1, 3 * n - 1, 4 * n - 1, 2 * n - 1)]
            add(o + i + o2 + i2, faces, m)
        cyl(0, -8, 0.5, 5, 13, "metal", n=6)  # the microphone
        sphere(0, -8, 14, 1.2, "dark", n=8, rows=5)
        for s in (-1, 1):
            box(s * 14 - 2.5, -8, 5, 4, 5, 13, "dark")


def build_planet_park():
    group("zone_planet_park")
    rnd = random.Random(5)
    for i, (x, y, r, _, _, ring) in enumerate(DATA["PLANETS"]):
        wave = rnd.random() * 6
        cyl(x, y, r * 0.5, 1, 4, "roadEdge", "white")
        bands = lambda u, v, i=i, wave=wave: f"planet{i}_b" if math.sin(v * 17 + 0.7 * math.sin(u * 12.57 + wave)) > 0.45 else f"planet{i}"
        sphere(x, y, r + 2.5, r, bands, n=32, rows=32, tilt=0.35)
        if ring:
            torus(x, y, r + 2.5, r * 1.55, r * 0.22, "roadEdge", squash=0.12, n=40)
    # the big striped carousel
    x, y = 890, 860
    cyl(x, y, 40, 1, 4.5, "pinkDark", "pinkLight", n=24)
    cyl(x, y, 8, 4, 34, "stall", n=12)
    cone(x, y, 46, 33, 54, ["pink", "pinkLight"], n=24)
    cyl(x, y, 46, 29, 33, "stall", n=24)
    sphere(x, y, 55, 3.5, "hot", n=10, rows=6)
    for k in range(12):
        a = math.radians(k * 30)
        hx, hy, z = x + 31 * math.cos(a), y + 31 * math.sin(a), 13 + (k % 2) * 5
        cyl(hx, hy, 0.6, 4, 31, "white", n=5)
        with at(hx, hy, k * 30 + 90):
            m = ("white", "stall", "orange")[k % 3]
            box(-5, -1.6, 10, 3.2, z, z + 4, m)
            box(3.4, -1.1, 2.6, 2.2, z + 3, z + 8.5, m)


def build_small_venues():
    group("zone_medical")
    box(765, 445, 70, 66, 0, 20, "med")
    gable(765, 445, 70, 66, 20, 48, "med", 3, north_south=True)
    box(793, 511, 14, 0.6, 1, 14, "white")
    with at(800, 514.3):
        box(-8, 0, 16, 0.6, 25, 30, "white")
        box(-2.5, 0, 5, 0.7, 19.5, 35.5, "white")

    group("zone_beer_garden")
    round_box(835, 335, 95, 75, 6, 0, 3, "wood", "plaza")
    for y in (350, 366, 382, 398):
        for x0, w in ((848, 30), (892, 26)):  # two tables, the walking route goes between them
            box(x0, y, w, 6, 8, 9.2, "wood")
            for x in (x0 + 3, x0 + w - 5):
                box(x, y + 1, 2, 4, 3, 8, "trunk")
            for dy in (-4, 7):
                box(x0, y + dy, w, 2.6, 5.4, 6.4, "wood")
    for x, y in ((866, 361), (900, 361), (866, 393), (900, 393)):
        umbrella(x, y, 13, 23, ["stall", "white"])
    box(790, 340, 34, 34, 0, 17, "stall")  # the bar
    box(787, 337, 40, 40, 17, 19.5, "pinkDark", "pink")
    for k in range(3):
        cyl(829, 346 + k * 9, 2.6, 0, 7, "wood", n=10)
    text("BERE", 807, 374.4, 6, 9, "white", standing=True)

    group("zone_roller_rink")
    cyl(875, 505, 24, 0, 3, "orange", n=36)
    torus(875, 505, 9, 24, 0.8, "white", n=36)
    for k in range(18):
        a = math.radians(k * 20)
        cyl(875 + 24 * math.cos(a), 505 + 24 * math.sin(a), 0.6, 2, 9, "white", n=5)
    torus(875, 505, 3, 14, 0.8, "white", n=36, squash=0.4)

    group("zone_sports_courts")
    box(1120, 402, 44, 26, 0, 2.6, "court_bt")
    for x, y, w, h in ((1120, 402, 44, 1.2), (1120, 426.8, 44, 1.2), (1120, 402, 1.2, 26), (1162.8, 402, 1.2, 26), (1141.4, 402, 1.2, 26)):
        box(x, y, w, h, 2, 2.9, "white")
    torus(1142, 415, 2.7, 5, 0.6, "white", squash=0.3)
    for x, s in ((1119, 1), (1165, -1)):
        cyl(x, 415, 0.8, 0, 17, "metal", n=6)
        box(x + (0 if s > 0 else -1), 409, 1, 12, 14, 22, "white")
        torus(x + s * 4, 415, 15, 2.4, 0.4, "hot", n=12)
    box(1186, 397, 44, 35, 0, 2.6, "court_padel")
    for x, y, w, h in ((1186, 413.9, 44, 1.2), (1207.4, 397, 1.2, 35)):
        box(x, y, w, h, 2, 2.9, "white")
    box(1207.6, 397, 0.8, 35, 2.6, 8, "white")
    for x, y, w, h in ((1186, 397, 44, 0.8), (1186, 431.2, 44, 0.8), (1186, 397, 0.8, 35), (1229.2, 397, 0.8, 35)):
        box(x, y, w, h, 2.6, 17, "glass")
    for x in (1186, 1208, 1230):
        for y in (397, 432):
            cyl(x, y, 0.8, 0, 18, "metal", n=6)

    group("zone_amusement_park")
    wheel_x, wheel_y, hub, r = 1005, 262, 34, 27  # ferris wheel, standing up
    for dy in (-5, 5):
        torus(wheel_x, wheel_y + dy, hub, r, 1.1, "stall", vertical=True, n=32)
        for s in (-1, 1):
            beam((wheel_x + s * 15, wheel_y + dy * 1.9, 0), (wheel_x, wheel_y + dy * 1.3, hub), 2, "purple")
        for k in range(8):
            a = math.radians(k * 22.5)
            p, q = r * math.cos(a), r * math.sin(a)
            beam((wheel_x - p, wheel_y + dy, hub - q), (wheel_x + p, wheel_y + dy, hub + q), 0.7, "pink")
    beam((wheel_x, wheel_y - 8, hub), (wheel_x, wheel_y + 8, hub), 4, "hot")
    for k in range(12):
        a = math.radians(k * 30)
        px, pz = wheel_x + r * math.cos(a), hub + r * math.sin(a)
        box(px - 3, wheel_y - 3.6, 6, 7.2, pz - 7, pz - 1.4, ("pink", "hot", "white")[k % 3])
    cyl(1065, 262, 16, 0, 4, "pinkDark", "pinkLight")  # swing ride
    cyl(1065, 262, 3, 4, 30, "white", n=10)
    cone(1065, 262, 19, 28, 38, ["stall", "white"], n=16)
    for k in range(10):
        a = math.radians(k * 36)
        p = (1065 + 17 * math.cos(a), 262 + 17 * math.sin(a), 28)
        q = (1065 + 23 * math.cos(a), 262 + 23 * math.sin(a), 11)
        beam(p, q, 0.5, "metal")
        box(q[0] - 1.6, q[1] - 1.6, 3.2, 3.2, 8.5, 11, "hot")
    # roller coaster: a closed track with hills
    with at(967, 302, -25):
        loop = [(38 * math.cos(t), 9 * math.sin(t), 14 + 9 * math.sin(2 * t + 0.6)) for t in (2 * math.pi * k / 36 for k in range(37))]
        for a, b in zip(loop, loop[1:]):
            beam(a, b, 2.2, "stall")
        for k in range(0, 36, 4):
            px, py, pz = loop[k]
            cyl(px, py, 0.7, 0, pz, "purple", n=5)
        for k in range(8, 11):
            px, py, pz = loop[k]
            box(px - 3, py - 2, 6, 4, pz + 1, pz + 5, "hot")
    box(1030, 285, 40, 22, 0, 12, "pinkLight")
    gable(1030, 285, 40, 22, 12, 20, "pinkDark")

    group("stall_row")  # J: the long strip of pink stalls
    for k in range(5):
        box(1188, 525 + k * 30, 30, 28, 0, 13, "pinkLight" if k % 2 else "pink")
        gable(1188, 525 + k * 30, 30, 28, 13, 21, "pinkDark" if k % 2 else "stall", 1)
        box(1218, 530 + k * 30, 0.5, 18, 3, 9, "white")

    group("lidl")
    box(1672, 400, 70, 58, 0, 20, "stall")
    box(1669, 397, 76, 64, 20, 23, "pinkDark", "pink")
    box(1676, 458, 62, 0.6, 2, 12, "window")
    for p in (1707,):
        cyl(p, 429, 2.5, 23, 34, "metal", n=8)
        box(p - 17, 424, 34, 10, 32, 66, "lidl_blue")
        with_disc = [(p + 14 * math.cos(a), 49 + 14 * math.sin(a)) for a in (2 * math.pi * k / 28 for k in range(28))]
        loft([[(a, 434, z) for a, z in with_disc], [(a, 435.2, z) for a, z in with_disc]], "lidl_yellow")
        text("LIDL", p, 435.4, 45.4, 10, "lidl_blue", standing=True)

    for zid, deg in (("entrance_nw", 0), ("entrance_se", 0)):  # the two gates
        group(f"zone_{zid}")
        with at(ZONE[zid]["x"], ZONE[zid]["y"], deg):
            for s in (-1, 1):
                box(s * 21 - 4, -5, 8, 10, 0, 34, "hot")
                box(s * 21 - 5, -6, 10, 12, 0, 4, "purple")
                cyl(s * 21, 0, 3, 43, 47, "light", n=12)
            box(-28, -6, 56, 12, 32, 44, "hot", "pinkDark")
            text("ACCES", 0, 6.3, 34.6, 10, "white", standing=True)
            for x in (-14, -7, 5, 12):  # the route goes through the middle lane
                box(x, -8, 2, 14, 0, 9, "metal")


def build_lamps():
    """Lamp posts with pink globes along the alleys, like on the official 3D map."""
    group("lamps")
    placed = []
    buildings = [(1172, 686, 1412, 896), (1422, 690, 1562, 880), (1186, 392, 1230, 432), (1430, 620, 1506, 672)]
    near = lambda pts, x, y, d: any(math.hypot(x - q[0], y - q[1]) < d for q in pts)
    stands = [(s["x"], s["y"]) for s in DATA["STANDS"]]
    segments = [(a, b) for line in walk_lines() for a, b in zip(line, line[1:])]

    def to_alley(x, y):
        best = 1e9
        for (ax, ay), (bx, by) in segments:
            dx, dy = bx - ax, by - ay
            k = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy or 1)))
            best = min(best, math.hypot(ax + k * dx - x, ay + k * dy - y))
        return best

    for (ax, ay), (bx, by) in segments:
        d = math.hypot(bx - ax, by - ay)
        for k in range(int(d // 24)):
            t = (k + 0.5) * 24 / d
            side = 11 if len(placed) % 2 else -11
            x, y = ax + (bx - ax) * t - (by - ay) / d * side, ay + (by - ay) * t + (bx - ax) / d * side
            if x < 780 or to_alley(x, y) < 10 or near(placed, x, y, 52) or near(stands, x, y, 15):
                continue
            if any(q[0] < x < q[2] and q[1] < y < q[3] for q in buildings):
                continue
            placed.append((x, y))
            cyl(x, y, 0.6, 0, 19, "purple", n=5)
            sphere(x, y, 20.5, 2.2, "globe", n=8, rows=6)
    return placed


def build_trees_and_stands():
    group("trees")
    buildings = [  # x0, y0, x1, y1
        (1172, 755, 1412, 900), (1422, 690, 1562, 880), (1434, 286, 1494, 328), (1664, 392, 1750, 466), (762, 442, 838, 516),
        (784, 332, 932, 412), (1184, 520, 1222, 678), (1432, 620, 1508, 676), (1116, 388, 1234, 438), (936, 228, 1092, 324),
        (1234, 686, 1366, 740), (842, 812, 938, 908), (754, 200, 816, 232), (1658, 878, 1722, 912),
    ]
    sizes = stand_sizes()
    spots = stand_spots(sizes)
    for i, (x, y, r) in enumerate(DATA["TREES"]):
        in_building = any(x0 - r < x < x1 + r and y0 - r < y < y1 + r for x0, y0, x1, y1 in buildings)
        a = math.radians(-25)  # the stage is turned by 25 degrees, the crowd stands in front of it
        sx, sy = (x - 1640) * math.cos(a) - (y - 300) * math.sin(a), (x - 1640) * math.sin(a) + (y - 300) * math.cos(a)
        on_stage = abs(sx) < 106 + r and -34 - r < sy < 70
        near_stand = any(abs(x - q[0]) < 9 + r * 0.5 and abs(y - q[1]) < 6 + r * 0.5 for q in spots)
        if not (in_building or on_stage or near_stand):
            tree(x, y, r * 1.15, i)
    for i, ((ax, ay), (aw, ah)) in enumerate(zip(spots, sizes)):
        for j, ((bx, by), (bw, bh)) in enumerate(zip(spots[:i], sizes)):
            if abs(ax - bx) < (aw + bw) / 2 and abs(ay - by) < (ah + bh) / 2:
                print("stands overlap:", DATA["STANDS"][i]["id"], DATA["STANDS"][j]["id"])
    group("stands")
    for s, (x, y), (w, h) in zip(DATA["STANDS"], spots, sizes):
        container(x, y, w, h, s["category"])


def build_all():
    for build in (build_ground, build_outside, build_arena, build_hype_play, build_central_stage, build_food_court,
                  build_square_and_comedy, build_planet_park, build_small_venues, build_lamps, build_trees_and_stands):
        build()
    # self-check: known colors, valid faces, and every zone stands on its point of the 2D map
    for name, (vs, fs, ms, _) in PARTS.items():
        assert not set(ms) - set(COLORS), (name, set(ms) - set(COLORS))
        assert all(len(set(f)) == len(f) and max(f) < len(vs) for f in fs), name
        assert all(math.isfinite(c) for v in vs for c in v), name
    for zid, z in ZONE.items():
        if f"zone_{zid}" not in PARTS:
            print("no own building:", zid)  # fashion_street is only its stands, as in 2D
            continue
        vs = PARTS[f"zone_{zid}"][0]
        x, y = (z["x"] - CX) / SCALE, (CY - z["y"]) / SCALE
        gap = max(min(v[0] for v in vs) - x, x - max(v[0] for v in vs), min(v[1] for v in vs) - y, y - max(v[1] for v in vs))
        assert gap < 4, f"{zid} is {gap:.1f} units away from its place on the 2D map"


# ------------------------------------------------------------------ .glb file
def triangles(vs, f):
    if len(f) == 3:
        return [f]
    p = np.array([vs[i] for i in f])
    normal = np.cross(p - p[0], np.roll(p, -1, 0) - p[0]).sum(0)
    if len(f) == 4:
        return [(f[0], f[1], f[2]), (f[0], f[2], f[3])]
    keep = [k for k in range(3) if k != int(np.abs(normal).argmax())]
    flat = [tuple(q) for q in p[:, keep]]
    order = ear_clip(flat)
    flip = np.dot(np.cross(p[order[0][1]] - p[order[0][0]], p[order[0][2]] - p[order[0][0]]), normal) < 0
    return [tuple(f[i] for i in (t[::-1] if flip else t)) for t in order]


def face_outward(pos, tris):
    """Turns the triangles of every solid outward (open sheets: up), so light and shadows are right."""
    tris = [list(t) for t in tris]
    edges = defaultdict(list)
    for i, t in enumerate(tris):
        for k in range(3):
            edges[frozenset((t[k], t[(k + 1) % 3]))].append(i)
    goes = lambda t, a, b: (a, b) in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))
    seen = [False] * len(tris)
    for start in range(len(tris)):
        if seen[start]:
            continue
        seen[start], part = True, [start]
        for i in part:  # grows while we walk to the neighbors
            for k in range(3):
                a, b = tris[i][k], tris[i][(k + 1) % 3]
                for j in edges[frozenset((a, b))]:
                    if not seen[j]:
                        if goes(tris[j], a, b):
                            tris[j].reverse()
                        seen[j] = True
                        part.append(j)
        p = pos[[tris[i] for i in part]]
        q = p - p.reshape(-1, 3).mean(0)
        volume = np.einsum("ij,ij->i", q[:, 0], np.cross(q[:, 1], q[:, 2])).sum()
        normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]).sum(0)
        closed = all(len(edges[frozenset((tris[i][k], tris[i][(k + 1) % 3]))]) > 1 for i in part for k in range(3))
        if (volume if closed else normal @ (0, -0.3, 1)) < 0:
            for i in part:
                tris[i].reverse()
    return tris


def write_glb(path):
    """One mesh per object. Colors are stored per corner, so a whole zone is a single draw call."""
    linear = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    rgb = {k: [linear(int(v[i:i + 2], 16) / 255) for i in (1, 3, 5)] for k, v in COLORS.items()}
    blob, views, accessors, meshes, nodes = bytearray(), [], [], [], [{"name": "nibiru_map", "children": []}]
    total = 0

    def accessor(a, kind, component, target, **extra):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": a.nbytes, "target": target})
        blob.extend(a.tobytes())
        accessors.append({"bufferView": len(views) - 1, "componentType": component, "count": len(a), "type": kind, **extra})
        return len(accessors) - 1

    for name, (vs, fs, ms, sm) in PARTS.items():
        corners = {"paint": [], "glow": [], "glass": []}
        pos = np.array(vs)
        tris = [(t, m, s) for f, m, s in zip(fs, ms, sm) for t in triangles(vs, f)]
        idx = np.array(face_outward(pos, [t for t, _, _ in tris]))
        cross = np.cross(pos[idx[:, 1]] - pos[idx[:, 0]], pos[idx[:, 2]] - pos[idx[:, 0]])
        length = np.linalg.norm(cross, axis=1)
        round_normals = np.zeros_like(pos)
        for k in range(3):
            np.add.at(round_normals, idx[:, k], cross * np.array([[s] for _, _, s in tris]))
        for t, (_, m, s), c, size in zip(idx, tris, cross, length):
            if size < 1e-9:
                continue
            kind = "glow" if m in GLOW else "glass" if m == "glass" else "paint"
            for i in t:
                q = round_normals[i] if s and np.linalg.norm(round_normals[i]) > 1e-9 else c
                q = q / np.linalg.norm(q)
                corners[kind].append((*pos[i], *q, *rgb[m]))
        primitives = []
        for material, kind in enumerate(corners):
            if not corners[kind]:
                continue
            total += len(corners[kind]) // 3
            data, index = np.unique(np.round(np.array(corners[kind]), 5), axis=0, return_inverse=True)
            to_gltf = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
            p = to_gltf(data[:, :3]).astype("<f4")
            n = np.zeros((len(p), 4), "i1")
            n[:, :3] = np.round(to_gltf(data[:, 3:6]) * 127)
            c = np.full((len(p), 4), 255, "u1")
            c[:, :3] = np.round(data[:, 6:9] * 255)
            index = index.reshape(-1).astype("<u4" if len(p) > 65535 else "<u2")
            attributes = {"POSITION": accessor(p, "VEC3", 5126, 34962, min=p.min(0).tolist(), max=p.max(0).tolist()),
                          "NORMAL": accessor(n, "VEC3", 5120, 34962, normalized=True),
                          "COLOR_0": accessor(c, "VEC4", 5121, 34962, normalized=True)}
            views[accessors[attributes["NORMAL"]]["bufferView"]]["byteStride"] = 4
            primitives.append({"attributes": attributes, "material": material,
                               "indices": accessor(index, "SCALAR", 5125 if index.dtype == "<u4" else 5123, 34963)})
        meshes.append({"name": name, "primitives": primitives})
        nodes.append({"name": name, "mesh": len(meshes) - 1})
        nodes[0]["children"].append(len(nodes) - 1)

    pbr = {"metallicFactor": 0, "roughnessFactor": 0.85}
    gltf = {
        "asset": {"version": "2.0", "generator": "nibiru/model3d/build_map.py"},
        "extensionsUsed": ["KHR_mesh_quantization", "KHR_materials_unlit"], "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0, "scenes": [{"nodes": [0]}], "nodes": nodes, "meshes": meshes,
        "materials": [
            {"name": "paint", "doubleSided": True, "pbrMetallicRoughness": pbr},
            {"name": "glow", "doubleSided": True, "pbrMetallicRoughness": pbr, "extensions": {"KHR_materials_unlit": {}}},
            {"name": "glass", "doubleSided": True, "alphaMode": "BLEND", "pbrMetallicRoughness": {**pbr, "baseColorFactor": [1, 1, 1, 0.35]}},
        ],
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(blob) + -len(blob) % 4}],
    }
    head = json.dumps(gltf, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    blob += b"\0" * (-len(blob) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(blob)) + struct.pack("<I4s", len(head), b"JSON") + head
                     + struct.pack("<I4s", len(blob), b"BIN\0") + blob)
    print(f"{path.name}: {len(meshes)} objects, {total} triangles, {path.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    build_all()
    write_glb(HERE.parents[1] / "frontend" / "public" / "nibiru_map.glb")
