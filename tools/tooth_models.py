#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
"""Makes the one file of tooth models that the page loads, web/src/ui/tooth-chart/teeth.bin.

It comes from the models of the Windows program (SparksToothChart/Resources/*.obj, exported from Wings 3D), which have 150 to 500 faces
each. Three things are done to them as that program does them (derived from these places of its release 1.0.4, see NOTICE):

  ToothGraphic.ImportObj              groups and faces
  ToothGraphic.ReshapeLowerPremolarL  on lower premolars L is an upright bar on the tongue's side, and no band at the gum line
  ToothGraphic.CarveLingualClassV     the lingual Class V band, which the models don't have: LV is cut from the enamel, LLV from L, and on
                                      front teeth and lower first premolars MLV and DLV from M and D. The program cuts the few large
                                      faces; here whole faces of the refined skin change their group, which comes to the same

They are refined, so that they can be looked at closely:

  refine      each face becomes 4 and then 16 (Catmull and Clark's subdivision, 1978), roots only 4. Every small face stays in the group of the
              face that it comes from, so that a filling still lies on exactly its surface. Fissures stay sharp, as in DeRose, Kass and
              Truong (1998), and the corners stay where they were in the model
  relaxed     the borders between the surfaces, which are steps from face to face in the model, become smooth curves on the same skin
  carve       fissures a little deeper, and the lobes of front teeth and the small step at the neck, which the models don't have
  light_of    how much light reaches each point (ambient occlusion), from 96 directions
  measures    how far each point is from the neck and from the borders of its group, and how thin the enamel is there

Left out are the groups that are never drawn ("default" and "Canals"), and teeth 9 to 24 and their primary ones, which are mirrored
models. The implant is made here and not taken from the program: a screw in the same place and of the same size. Added is a box of 1 mm, for
brackets and space maintainers.

Run: python3 tools/tooth_models.py <checkout of OpenPMS-Dental> [--ref origin/main] [--out file]
With --ref the models are read from that commit instead of the files that lie there. Needs nothing but Python, and about a minute. The file is
read back and compared at the end.

The file is packed with gzip. In it: "TEETH2\n\0", the length of the head (4 bytes), the head (JSON, filled up with spaces to a multiple of 4),
then the columns of a table with one line for each vertex, then the corners of the triangles, counted from the first vertex of each
shape. So that it packs well, each column holds only the differences from the line before, and numbers of 16 bits come as all low bytes and
then all high ones. Each group has its triangles twice, the second time fewer ones between the same
vertices, for small pictures. The columns are:

  x y z       16 bits, the point as parts of 32767 of the extent in mm
  u v         16 bits, the direction it faces, as parts of 32767: the eight faces of an octahedron unfolded into a square
  light       8 bits, how much light reaches the point
  hollow      8 bits, 128 where it is flat, more in a fissure, less on a cusp
  neck        8 bits, 128 at the neck, and for each 0.1 mm into the crown one more, into the root one less
  thin        8 bits, how much light goes through the enamel
  b0 b1 b2 b3 8 bits each, how far it is from the border to another group, in parts of 255 of 2 mm. Which group, the head says
"""
import argparse
import gzip
import json
import math
import struct
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

MAGIC = b"TEETH2\n\0"
FOLDER = "SparksToothChart/Resources"
SHAPES = [str(n) for n in (1, 2, 3, 4, 5, 6, 7, 8, 25, 27, 28, 29, 30, 31, 32)] + list("ABCDEPRST")
# The groups' names in the .obj files and here. The names that stay are the letters of the surfaces.
GROUPS = {"Enamel2": "enamel", "EnamelF": "enamelF", "Cementum": "root", "Buildup": "buildup", "Implant": "implant",
          **{name: name for name in ("M", "O", "D", "B", "L", "F", "I", "V", "DF", "MF", "IF")}}
NEVER_DRAWN = {"default", "Canals"}

# The lingual Class V band (ToothGraphic): how far it reaches from the gum line toward the chewing side in mm, its width as part of the
# crown's, and how far behind the middle of the tooth it begins.
BAND_HEIGHTS = {"1": 4.7, "2": 5.2, "3": 5.6, "4": 6.0, "5": 6.0, "6": 4.6, "7": 3.6, "8": 4.1, "25": 3.8, "27": 4.5, "28": 4.2, "29": 5.0,
                "30": 4.6, "31": 4.4, "32": 4.2, "A": 4.4, "B": 4.1, "C": 3.5, "D": 2.4, "E": 2.6, "P": 2.1, "R": 2.5, "S": 3.9, "T": 3.6}
BAND_WIDTH, BAND_DEPTH = 0.72, 0.4
# The same of L on lower premolars.
BAR_HEIGHT, BAR_WIDTH, BAR_DEPTH = 7.6, 0.42, 1.5
# What the band cuts from each group. Painted for the group's own surface and for the band.
CUT = {"enamel": "LV", "L": "LLV", "M": "MLV", "D": "DLV"}
# The half of it that is further from the gum line has names of its own: seen from the tongue the band is only half as high (TONGUE_SIDE_CLASS_V).
FAR = "2"
UNCUT = {cut + half: group for group, cut in CUT.items() for half in ("", FAR)}


def read_obj(text):
    """The pairs of point and normal, and the groups: [(name, [face])], each face a list of places in the pairs."""
    points, normals, pairs, places, groups = [], [], [], {}, []
    for line in text.splitlines():
        parts = line.split()
        if not parts:
            continue
        if parts[0] in ("v", "vn"):
            (points if parts[0] == "v" else normals).append(tuple(float(part) for part in parts[1:4]))
        elif parts[0] == "g":
            groups.append((parts[1].removeprefix("cube1_"), []))
        elif parts[0] == "f":
            face = []
            for corner in parts[1:]:
                point, _, normal = corner.split("/")
                key = (int(point) - 1, int(normal) - 1)
                if key not in places:
                    places[key] = len(pairs)
                    pairs.append((points[key[0]], normals[key[1]]))
                face.append(places[key])
            groups[-1][1].append(face)
    return pairs, groups


# ---- Vectors ----

def minus(a, b):
    return a[0] - b[0], a[1] - b[1], a[2] - b[2]


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b):
    return a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]


def unit(a):
    length = math.sqrt(dot(a, a))
    return (a[0] / length, a[1] / length, a[2] / length) if length > 0 else (0.0, 0.0, 1.0)


def mean(points):
    count = len(points)
    return sum(p[0] for p in points) / count, sum(p[1] for p in points) / count, sum(p[2] for p in points) / count


def mix(a, b, part):
    return tuple(p + (q - p) * part for p, q in zip(a, b))


def smooth(low, high, value):
    part = min(1.0, max(0.0, (value - low) / (high - low)))
    return part * part * (3 - 2 * part)


# ---- A body: points, faces that go round counter-clockwise as seen from outside, and the group of each face ----

class Body:
    def __init__(self, points, faces, groups, sharp=None):
        self.points, self.faces, self.groups = points, faces, groups
        # How many more times an edge is kept sharp while it is refined.
        self.sharp = sharp or {}

    def edges(self):
        """Each edge (the smaller place first) with the faces at it."""
        found = {}
        for number, face in enumerate(self.faces):
            for a, b in zip(face, face[1:] + face[:1]):
                found.setdefault((a, b) if a < b else (b, a), []).append(number)
        return found

    def face_normals(self):
        """As long as twice the face is large."""
        found = []
        for face in self.faces:
            first, total = self.points[face[0]], (0.0, 0.0, 0.0)
            for b, c in zip(face[1:], face[2:]):
                side = cross(minus(self.points[b], first), minus(self.points[c], first))
                total = total[0] + side[0], total[1] + side[1], total[2] + side[2]
            found.append(total)
        return found

    def normals(self):
        sums = [[0.0, 0.0, 0.0] for _ in self.points]
        for face, normal in zip(self.faces, self.face_normals()):
            for place in face:
                total = sums[place]
                total[0] += normal[0]
                total[1] += normal[1]
                total[2] += normal[2]
        return [unit(total) for total in sums]


def body_of(pairs, groups):
    """The faces that are drawn as one skin: one point for each place, whatever its normals."""
    points, places, faces, names = [], {}, [], []
    for name, group in groups:
        if name in NEVER_DRAWN or name == "Buildup":
            continue
        for face in group:
            corners = []
            for pair in face:
                point = pairs[pair][0]
                if point not in places:
                    places[point] = len(points)
                    points.append(point)
                if places[point] not in corners:
                    corners.append(places[point])
            if len(corners) < 3:
                continue
            body = Body(points, [corners], [name])
            if dot(body.face_normals()[0], mean([pairs[pair][1] for pair in face])) < 0:
                corners.reverse()
            faces.append(corners)
            names.append(GROUPS.get(name, name))
    return Body(points, faces, names)


def refined(body):
    """Once: Catmull and Clark's rules, with sharp edges as DeRose, Kass and Truong have them. The old points keep their places in the list."""
    points, edges = body.points, body.edges()
    count = len(points)
    middles = [mean([points[place] for place in face]) for face in body.faces]
    edge_places, edge_points, sharp = {}, [], {}
    near_faces, near_edges, creases = [[] for _ in points], [[] for _ in points], [[] for _ in points]
    for number, face in enumerate(body.faces):
        for place in face:
            near_faces[place].append(middles[number])
    for (a, b), faces in edges.items():
        half = mean([points[a], points[b]])
        # An open edge, or one of more than two faces, is a crease for good.
        sharpness = body.sharp.get((a, b), 0.0) if len(faces) == 2 else 9.0
        point = half
        if sharpness < 1:
            point = mix(mean([points[a], points[b], middles[faces[0]], middles[faces[1]]]), half, sharpness)
        place = count + len(middles) + len(edge_points)
        edge_places[a, b] = place
        edge_points.append(point)
        for end, other in ((a, b), (b, a)):
            near_edges[end].append(half)
            if sharpness > 0:
                creases[end].append((sharpness, points[other]))
                if sharpness > 1:
                    sharp[end, place] = sharpness - 1
    moved = []
    for place, point in enumerate(points):
        valence = len(near_edges[place])
        if valence < 3:
            moved.append(point)
            continue
        around, halves = mean(near_faces[place]), mean(near_edges[place])
        soft = tuple((f + 2 * r + (valence - 3) * p) / valence for f, r, p in zip(around, halves, point))
        if len(creases[place]) >= 2:
            strongest = sorted(creases[place], reverse=True)
            part = min(1.0, sum(one[0] for one in creases[place]) / len(creases[place]))
            hard = tuple((6 * p + a + b) / 8 for p, a, b in zip(point, strongest[0][1], strongest[1][1])) if len(strongest) == 2 else point
            soft = mix(soft, hard, part)
        moved.append(soft)
    faces, groups = [], []
    for number, face in enumerate(body.faces):
        for before, place, after in zip(face[-1:] + face[:-1], face, face[1:] + face[:1]):
            first = edge_places[(place, after) if place < after else (after, place)]
            last = edge_places[(before, place) if before < place else (place, before)]
            faces.append([place, first, count + number, last])
            groups.append(body.groups[number])
    return Body(moved + middles + edge_points, faces, groups, sharp)


def creases_of(body):
    """Fissures: the edges of the crown at which two faces look toward each other. The steeper, the longer they stay sharp."""
    sharp, normals = {}, [unit(normal) for normal in body.face_normals()]
    middles = [mean([body.points[place] for place in face]) for face in body.faces]
    for edge, faces in body.edges().items():
        if len(faces) != 2 or any(body.groups[face] == "root" for face in faces):
            continue
        one, other = faces
        angle = math.degrees(math.acos(max(-1.0, min(1.0, dot(normals[one], normals[other])))))
        if dot(normals[one], minus(middles[other], middles[one])) > 0 and angle > 20:
            # On the chewing side they are narrow, on the sides of the crown soft.
            is_chewing = "O" in (body.groups[one], body.groups[other])
            sharp[edge] = min(0.75, (angle - 20) / 45) if is_chewing else 0.0
    return sharp


def held(body, part):
    """Refining draws corners in. Here they are pushed out first, so that the refined crown goes (nearly) through the points of the model. Roots
    are held less: their cut-off tips become round."""
    target, points = body.points, body.points
    crown = {place for face, name in zip(body.faces, body.groups) if name != "root" for place in face}
    for _ in range(4):
        fine = refined(refined(Body(points, body.faces, body.groups, body.sharp)))
        points = [tuple(p + (part if place in crown else 0.15) * (t - f) for p, t, f in zip(point, aim, now))
                  for place, (point, aim, now) in enumerate(zip(points, target, fine.points))]
    return Body(points, body.faces, body.groups, body.sharp)


# ---- Measures ----

def borders_of(body):
    """The edges between two groups: {(a group, its neighbor): [(point, point)]}."""
    found = {}
    for (a, b), faces in body.edges().items():
        names = {body.groups[face] for face in faces}
        for name in names:
            for other in names - {name}:
                found.setdefault((name, other), []).append((body.points[a], body.points[b]))
    return found


def distance_to(point, segments):
    x, y, z = point
    nearest = 1e9
    for (ax, ay, az), (bx, by, bz) in segments:
        ux, uy, uz = bx - ax, by - ay, bz - az
        px, py, pz = x - ax, y - ay, z - az
        length = ux * ux + uy * uy + uz * uz
        part = (px * ux + py * uy + pz * uz) / length if length > 0 else 0.0
        part = 0.0 if part < 0 else 1.0 if part > 1 else part
        dx, dy, dz = px - part * ux, py - part * uy, pz - part * uz
        distance = dx * dx + dy * dy + dz * dz
        if distance < nearest:
            nearest = distance
    return math.sqrt(nearest)


def directions(count):
    """Evenly over the whole sphere (Fibonacci's spiral)."""
    turn = math.pi * (3 - math.sqrt(5))
    for i in range(count):
        y = 1 - (2 * i + 1) / count
        around = math.sqrt(1 - y * y)
        yield math.cos(turn * i) * around, y, math.sin(turn * i) * around


def light_of(body, normals, rays=96, size=110):
    """How much of the light from all sides reaches each point, 0 to 1: the body is looked at from each side, and what is hidden there is dark."""
    points = body.points
    seen, most = [0.0] * len(points), [0.0] * len(points)
    triangles = [(face[0], b, c) for face in body.faces for b, c in zip(face[1:], face[2:])]
    reach = max(math.sqrt(dot(point, point)) for point in points) + 0.1
    scale = size / (2 * reach)
    for eye in directions(rays):
        right = unit(cross(eye, (0.0, 1.0, 0.0) if abs(eye[1]) < 0.9 else (1.0, 0.0, 0.0)))
        up = cross(right, eye)
        flat = [((dot(point, right) + reach) * scale, (dot(point, up) + reach) * scale, dot(point, eye)) for point in points]
        depth = [-1e9] * (size * size)
        for a, b, c in triangles:
            (ax, ay, az), (bx, by, bz), (cx, cy, cz) = flat[a], flat[b], flat[c]
            area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
            if abs(area) < 1e-9:
                continue
            left, rest = int(min(ax, bx, cx)), int(max(ax, bx, cx)) + 1
            for row in range(int(min(ay, by, cy)), int(max(ay, by, cy)) + 1):
                y = row + 0.5
                for column in range(left, rest):
                    x = column + 0.5
                    of_b = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area
                    of_c = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
                    if of_b < -0.05 or of_c < -0.05 or of_b + of_c > 1.05:
                        continue
                    z = az + of_b * (bz - az) + of_c * (cz - az)
                    place = row * size + column
                    if z > depth[place]:
                        depth[place] = z
        for place, normal in enumerate(normals):
            facing = dot(normal, eye)
            if facing <= 0.05:
                continue
            most[place] += facing
            point = points[place]
            # A little out of the skin, so that it doesn't hide itself.
            x = (dot(point, right) + 0.35 * dot(normal, right) + reach) * scale
            y = (dot(point, up) + 0.35 * dot(normal, up) + reach) * scale
            z = flat[place][2] + 0.35 * facing + 0.15
            if z >= depth[min(size - 1, max(0, int(y))) * size + min(size - 1, max(0, int(x)))]:
                seen[place] += facing
    return [part / whole if whole > 0 else 1.0 for part, whole in zip(seen, most)]


def neighbors_of(body):
    near = [set() for _ in body.points]
    for a, b in body.edges():
        near[a].add(b)
        near[b].add(a)
    return near


def evened(values, near, times):
    for _ in range(times):
        values = [(value + sum(values[other] for other in others) / len(others)) / 2 if others else value
                  for value, others in zip(values, near)]
    return values


def hollows_of(body, normals, near):
    """How much the skin bends there: above 0 in a fissure, below 0 on a cusp. In parts of 1 for each mm."""
    found = []
    for point, normal, others in zip(body.points, normals, near):
        total = 0.0
        for other in others:
            way = minus(body.points[other], point)
            total += 2 * dot(way, normal) / max(1e-9, dot(way, way))
        found.append(total / max(1, len(others)))
    return evened(found, near, 1)


# ---- The tongue's side ----

def with_band(body, shape):
    """The groups with those of the lingual Class V band, and on lower premolars with L as a bar."""
    normals, groups = body.normals(), list(body.groups)
    front = [normals[place] for face, name in zip(body.faces, groups) if name == "V" for place in face]
    x, z = sum(normal[0] for normal in front), sum(normal[2] for normal in front)
    length = math.hypot(x, z)
    x, z = x / length, z / length
    up = -1 if shape.isdigit() and int(shape) <= 16 or shape in "ABCDE" else 1
    middles = [mean([body.points[place] for place in face]) for face in body.faces]
    across = [point[0] * z - point[2] * x for point in middles]
    sides = [body.points[place][0] * z - body.points[place][2] * x for face, name in zip(body.faces, groups) if name in CUT for place in face]
    middle, half = (min(sides) + max(sides)) / 2, (max(sides) - min(sides)) / 2
    beside = [[] for _ in body.faces]
    for faces in body.edges().values():
        for face in faces:
            beside[face] += [other for other in faces if other != face]
    # Where it looks away from the cheek, evened a little, as a small groove is no border.
    turned = []
    for face in body.faces:
        facing = sum(normals[place][0] * x + normals[place][2] * z for place in face)
        whole = sum(math.hypot(normals[place][0], normals[place][2]) for place in face)
        turned.append(facing / whole if whole > 0 else 1.0)
    turned = evened(turned, beside, 5)
    away = [value < (0 if is_front(shape) else -0.15) and point[0] * x + point[2] * z < 0 for value, point in zip(turned, middles)]

    def inside(height, width, depth):
        found = [away[face] and up * point[1] <= height and abs(across[face] - middle) <= half * width and point[0] * x + point[2] * z <= -depth
                 for face, point in enumerate(middles)]
        # Single faces in a groove that look elsewhere go with those around them.
        for _ in range(6):
            found = [sum(found[other] for other in others) >= 3 or is_in and sum(found[other] for other in others) >= 2
                     for is_in, others in zip(found, beside)]
        return found

    bar, band = inside(BAR_HEIGHT, BAR_WIDTH, BAR_DEPTH), inside(BAND_HEIGHTS[shape], BAND_WIDTH, BAND_DEPTH)
    for face, name in enumerate(groups):
        if shape in ("28", "29") and name in ("enamel", "L"):
            name = groups[face] = "L" if bar[face] else "enamel"
        # M and D come round to the tongue's side only on these.
        if name in ("enamel", "L") or name in ("M", "D") and (is_front(shape) or shape == "28"):
            if band[face]:
                groups[face] = CUT[name] + ("" if up * middles[face][1] <= BAND_HEIGHTS[shape] / 2 else FAR)
    return Body(body.points, body.faces, groups, body.sharp)


# ---- Borders as curves ----

class Skin:
    """A body to move points about on, without leaving it."""

    def __init__(self, body):
        self.points, self.near = body.points, neighbors_of(body)
        self.triangles = [[] for _ in body.points]
        for face in body.faces:
            for b, c in zip(face[1:], face[2:]):
                for place in (face[0], b, c):
                    self.triangles[place].append((face[0], b, c))

    def nearest(self, point, place):
        """The point of the skin that is nearest, looked for from a place near it, and the place that is nearest then."""
        def away(other):
            way = minus(self.points[other], point)
            return dot(way, way)
        while True:
            best = min(self.near[place], key=away, default=place)
            if away(best) >= away(place):
                break
            place = best
        found, least = self.points[place], away(place)
        for three in self.triangles[place]:
            on = nearest_in_triangle(point, *(self.points[corner] for corner in three))
            way = minus(on, point)
            if dot(way, way) < least:
                found, least = on, dot(way, way)
        return found, place


def nearest_in_triangle(point, a, b, c):
    """Ericson, Real-Time Collision Detection, 5.1.5."""
    ab, ac, ap = minus(b, a), minus(c, a), minus(point, a)
    d1, d2 = dot(ab, ap), dot(ac, ap)
    if d1 <= 0 and d2 <= 0:
        return a
    bp = minus(point, b)
    d3, d4 = dot(ab, bp), dot(ac, bp)
    if d3 >= 0 and d4 <= d3:
        return b
    if d1 * d4 - d3 * d2 <= 0 and d1 >= 0 and d3 <= 0:
        return mix(a, b, d1 / (d1 - d3)) if d1 != d3 else a
    cp = minus(point, c)
    d5, d6 = dot(ab, cp), dot(ac, cp)
    if d6 >= 0 and d5 <= d6:
        return c
    if d5 * d2 - d1 * d6 <= 0 and d2 >= 0 and d6 <= 0:
        return mix(a, c, d2 / (d2 - d6)) if d2 != d6 else a
    if d3 * d6 - d5 * d4 <= 0 and d4 - d3 >= 0 and d5 - d6 >= 0:
        return mix(b, c, (d4 - d3) / ((d4 - d3) + (d5 - d6))) if (d4 - d3) + (d5 - d6) > 0 else b
    va, vb, vc = d3 * d6 - d5 * d4, d5 * d2 - d1 * d6, d1 * d4 - d3 * d2
    whole = va + vb + vc
    return tuple(p + q * vb / whole + r * vc / whole for p, q, r in zip(a, ab, ac)) if whole else a


def relaxed(body, times=120, most=0.8):
    """Steps and corners of the borders become curves, and what lies beside them follows on the skin. Every other time the border is pushed out
    again, so that a field doesn't shrink (Taubin 1995); the edge of the band, which is a stair of faces, is smoothed more. No border goes further than `most` mm, and every face stays in its group."""
    def is_edge(names):
        """Whether the band ends there, or its lower half."""
        cut = [name for name in names if name in UNCUT]
        return len(cut) == 1 or len(cut) == 2 and cut[0].endswith(FAR) != cut[1].endswith(FAR)

    strings = {}
    for (a, b), faces in body.edges().items():
        names = {body.groups[face] for face in faces}
        if len(names) == 2:
            # Where three groups meet, the neck runs on smoothly, or else the edge of the band, or that of the enamel: these are the outlines of
            # fillings.
            rank = 0 if "root" in names else 1 if is_edge(names) else 2 if names & {"enamel", "enamelF"} else 3
            strings.setdefault(a, []).append((rank, b))
            strings.setdefault(b, []).append((rank, a))
    pulls, edges = {}, set()
    for place, others in strings.items():
        first = min(rank for rank, _ in others)
        if first == 1:
            edges.add(place)
        main = [other for rank, other in others if rank == first]
        # Where two borders cross, each goes straight on.
        pulls[place] = main if len(main) >= 2 and len(others) != 4 else [other for _, other in others]
    skin = Skin(body)
    points, on = list(body.points), list(range(len(body.points)))
    for time in range(times):
        before = points
        points = list(points)
        for place, others in pulls.items():
            if len(others) < 2:
                continue
            aim = mix(before[place], mean([before[other] for other in others]), 0.5 if time % 2 == 0 or time < 24 and place in edges else -0.515)
            way = minus(aim, body.points[place])
            length = math.sqrt(dot(way, way))
            points[place] = aim if length <= most else mix(body.points[place], aim, most / length)
        if time % 6 == 5 or time == times - 1:
            for place in pulls:
                points[place], on[place] = skin.nearest(points[place], on[place])
    near = skin.near
    moves = [minus(points[place], body.points[place]) if place in pulls else (0.0, 0.0, 0.0) for place in range(len(points))]
    for _ in range(30):
        moves = [moves[place] if place in pulls or not others else tuple(0.94 * number for number in mean([moves[other] for other in others]))
                 for place, others in enumerate(near)]
    moved = []
    for place, (point, move) in enumerate(zip(body.points, moves)):
        aim = tuple(p + m for p, m in zip(point, move))
        moved.append(points[place] if place in pulls else skin.nearest(aim, place)[0] if dot(move, move) > 1e-8 else point)
    return Body(moved, body.faces, body.groups, body.sharp)


# ---- One tooth ----

def is_front(shape):
    return shape in ("6", "7", "8", "25", "27", "C", "D", "E", "P", "R")


def carve(body, shape, neck_line):
    """What the models lack: the small step from crown to root, the lobes on the outer side of front teeth, and fissures that are a little deeper."""
    near = neighbors_of(body)
    chewing = {place for face, name in zip(body.faces, body.groups) if name == "O" for place in face}
    root = {place for face, name in zip(body.faces, body.groups) if name == "root" for place in face}
    # In the model the furrows on the sides of molars are cuts. Here they become shallow.
    points = list(body.points)
    if not is_front(shape):
        # The grooves of lower molars are deeper in the model than in a mouth.
        soft = 0.55 if shape in ("30", "31", "32", "S", "T") else 0.15
        for time in range(14):
            bent = hollows_of(Body(points, body.faces, body.groups), Body(points, body.faces, body.groups).normals(), near)
            points = [mix(point, mean([points[other] for other in others]),
                          (soft if time < 7 else 0) * smooth(0.2, 1.0, hollow) if place in chewing else 0.5 * smooth(0.1, 0.5, hollow))
                      if place not in root and others else point
                      for place, (point, others, hollow) in enumerate(zip(points, near, bent))]
        body = Body(points, body.faces, body.groups, body.sharp)
    normals = body.normals()
    hollows = hollows_of(body, normals, near)
    crown = {place for face, name in zip(body.faces, body.groups) if name != "root" for place in face}
    heights = [body.points[place][1] for place in crown]
    widths = [body.points[place][0] for place in crown]
    down = -1 if abs(min(heights)) > abs(max(heights)) else 1
    edge = max(down * height for height in heights)
    middle, half = (min(widths) + max(widths)) / 2, (max(widths) - min(widths)) / 2
    points = list(body.points)
    for place in root - crown:
        # The edge of the crown stands out a little from the root.
        far = distance_to(points[place], neck_line)
        depth = 0.13 * smooth(0.0, 0.3, far) * (1 - smooth(0.4, 2.2, far))
        points[place] = tuple(p - depth * n for p, n in zip(points[place], normals[place]))
    for place in crown:
        point, normal = points[place], normals[place]
        from_neck = distance_to(point, neck_line)
        depth = 0.0
        if is_front(shape):
            # Two shallow furrows from the biting edge, which end before the neck.
            aside = (point[0] - middle) / half
            tall = smooth(0.2, 0.6, down * point[1] / edge) * (1 - smooth(0.68, 0.92, down * point[1] / edge))
            for at in (-0.32, 0.30):
                depth += 0.11 * math.exp(-(((aside - at) / 0.13) ** 2)) * tall * smooth(0.3, 0.8, normal[2])
        else:
            depth += (0.06 if place in chewing else 0.0) * max(0.0, min(1.0, hollows[place] * 0.8)) * smooth(0.5, 1.5, from_neck)
        points[place] = tuple(p - depth * n for p, n in zip(point, normal))
    return Body(points, body.faces, body.groups, body.sharp)


def coarser(fine, before, names, which):
    """Faces of the step before in place of the four that came from each, where these are of one group and `which` says so. Where they meet finer ones
    they take their points in, so that no gap opens. Gives the faces and their groups."""
    edges, place = {}, len(before.points) + len(before.faces)
    for edge in before.edges():
        edges[edge] = place
        place += 1
    first, kept, used = 0, [], set()
    for face in before.faces:
        children = range(first, first + len(face))
        first += len(face)
        is_whole = len({names[child] for child in children}) == 1 and which(names[children[0]])
        kept.append((face, children, is_whole))
        if not is_whole:
            used.update(corner for child in children for corner in fine.faces[child])
    faces, groups = [], []
    for face, children, is_whole in kept:
        if not is_whole:
            faces += [fine.faces[child] for child in children]
            groups += [names[child] for child in children]
            continue
        corners = []
        for a, b in zip(face, face[1:] + face[:1]):
            corners.append(a)
            between = edges[(a, b) if a < b else (b, a)]
            if between in used:
                corners.append(between)
        faces.append(corners)
        groups.append(names[children[0]])
    return faces, groups


def buildup_of(pairs, groups):
    """The flat outline of a post or build-up, cut into small triangles, and rounded toward its edge only in the direction that it faces."""
    faces = [[pairs[pair][0] for pair in face] for name, group in groups if name == "Buildup" for face in group]
    ends = {}
    for face in faces:
        for a, b in zip(face, face[1:] + face[:1]):
            ends[frozenset((a, b))] = ends.get(frozenset((a, b)), 0) + 1
    outline = [tuple(edge) for edge, times in ends.items() if times == 1 and len(edge) == 2]
    points, places, triangles = [], {}, []

    def place_of(point):
        key = tuple(round(number, 5) for number in point)
        if key not in places:
            places[key] = len(points)
            points.append(point)
        return places[key]

    def split(a, b, c, times):
        if times == 0:
            triangles.append((place_of(a), place_of(b), place_of(c)))
            return
        ab, bc, ca = mix(a, b, 0.5), mix(b, c, 0.5), mix(c, a, 0.5)
        for three in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)):
            split(*three, times - 1)

    for face in faces:
        for b, c in zip(face[1:], face[2:]):
            side = cross(minus(b, face[0]), minus(c, face[0]))
            split(face[0], *((b, c) if side[2] >= 0 else (c, b)), 3)
    distances = [distance_to(point, outline) for point in points]
    near = neighbors_of(Body(points, [list(three) for three in triangles], ["buildup"] * len(triangles)))
    normals = []
    for place, point in enumerate(points):
        slope = [0.0, 0.0]
        for other in near[place]:
            way = minus(points[other], point)
            length = max(1e-9, way[0] ** 2 + way[1] ** 2)
            rise = (distances[other] - distances[place]) / length
            slope = [slope[0] - rise * way[0], slope[1] - rise * way[1]]
        steep = 1 - smooth(0.0, 0.9, distances[place])
        length = math.hypot(*slope)
        normals.append(unit((slope[0] / length * steep, slope[1] / length * steep, 0.6)) if length > 1e-6 else (0.0, 0.0, 1.0))
    return points, normals, triangles, distances


def eighth(normal):
    """A direction as two numbers from -1 to 1 (an octahedron unfolded into a square)."""
    total = sum(abs(number) for number in normal)
    x, y, z = (number / total for number in normal)
    if z >= 0:
        return x, y
    return (1 - abs(y)) * (1 if x >= 0 else -1), (1 - abs(x)) * (1 if y >= 0 else -1)


class Table:
    """The vertices and triangles of one shape as they go into the file."""

    def __init__(self, name):
        self.name, self.lines, self.corners, self.groups = name, [], [], []

    def add(self, name, lines, triangles, neighbors=()):
        """`triangles` with places in `lines`. The vertices are put into the order of their use, which packs better."""
        places, start = {}, len(self.corners)
        for place in (place for triangle in triangles for place in triangle):
            if place not in places:
                places[place] = len(self.lines)
                self.lines.append(lines[place])
            self.corners.append(places[place])
        group = {"name": name, "start": start, "count": len(self.corners) - start}
        if neighbors:
            group["next"] = list(neighbors)
        self.groups.append(group)
        return places

    def add_coarse(self, number, places, triangles):
        """The same part with fewer triangles between the same vertices. All of these come after all the others."""
        self.groups[number]["coarse"] = [len(self.corners), 3 * len(triangles)]
        self.corners += [places[place] for triangle in triangles for place in triangle]


def fans(faces):
    return [(face[0], b, c) for face in faces for b, c in zip(face[1:], face[2:])]


def byte(value):
    return max(0, min(255, round(value)))


def tooth(shape, text):
    """Everything about one tooth, and what was found out on the way."""
    pairs, groups = read_obj(text)
    unknown = [name for name, _ in groups if name not in GROUPS and name not in NEVER_DRAWN]
    if unknown:
        sys.exit(f"{shape}: groups that this script doesn't know: {', '.join(unknown)}")
    table = Table(shape)
    faces_read = sum(len(faces) for _, faces in groups)
    model = body_of(pairs, groups)
    model.sharp = creases_of(model)
    once = refined(held(model, 0.22 if is_front(shape) else 0.3))
    twice = relaxed(with_band(refined(once), shape))
    neck = [segment for (name, other), segments in borders_of(twice).items() if name == "root" for segment in segments]
    body = carve(twice, shape, neck)
    normals, near = body.normals(), neighbors_of(body)
    # The furrows on the sides of a crown don't darken as fissures do.
    chewing = {place for face, name in zip(body.faces, body.groups) if name == "O" for place in face}
    hollows = [hollow * (1 if place in chewing else 0.4) for place, hollow in enumerate(hollows_of(body, normals, near))]
    hollows = evened(hollows, near, 1)
    lights = evened(light_of(body, normals), near, 2)
    edge = max((abs(body.points[place][1]) for face, name in zip(body.faces, body.groups) if name != "root" for place in face))
    borders = borders_of(body)
    faces, names = coarser(body, once, body.groups, lambda name: name == "root")
    small, small_names = coarser(body, once, body.groups, lambda name: True)
    places = {}
    for name in dict.fromkeys(names):
        # The four longest borders are enough; only an enamel has more.
        others = sorted((other for one, other in borders if one == name), key=lambda other: (-len(borders[name, other]), other))[:4]
        own = [face for face, group in zip(faces, names) if group == name]
        lines = {}
        for place in {place for face in own for place in face}:
            point, normal = body.points[place], normals[place]
            far = distance_to(point, neck) if neck else 12.0
            from_edge = edge - abs(point[1])
            if name == "root":
                thin = 0.0
            elif is_front(shape):
                thin = 1 - smooth(0.0, 2.6, from_edge)
            else:
                thin = 0.45 * (1 - smooth(0.0, 2.2, from_edge)) * (1 - smooth(-0.2, 0.5, hollows[place]))
            lines[place] = (point, normal, 2 * min(127, byte(127 * lights[place])), 2 * min(127, byte(64 + 32 * hollows[place])),
                            byte(128 + (-10 if name == "root" else 10) * far), byte(255 * thin),
                            *(byte(255 / 2 * distance_to(point, borders[name, other])) for other in others), *([255] * (4 - len(others))))
        places[name] = table.add(name, lines, fans(own), others)
    points, directed, triangles, distances = buildup_of(pairs, groups)
    if triangles:
        lines = [(point, normal, 255, 128, 128, 0, byte(255 / 2 * far), 255, 255, 255)
                 for point, normal, far in zip(points, directed, distances)]
        table.add("buildup", lines, triangles, ("",))
    for number, name in enumerate(places):
        table.add_coarse(number, places[name], fans([face for face, group in zip(small, small_names) if group == name]))
    checked = faulty_groups(model, table)
    return table, {"faces": faces_read, "faults": checked}


def faulty_groups(model, table):
    """Every refined group has to lie where its faces in the model lie: its ends say so. The band is counted to what it was cut from, and on
    lower premolars L to the enamel."""
    def origin(name):
        name = UNCUT.get(name, name)
        return "enamel" if name == "L" and table.name in ("28", "29") else name

    faults = []
    for name in dict.fromkeys(origin(name) for name in model.groups):
        old = [model.points[place] for face, group in zip(model.faces, model.groups) if origin(group) == name for place in face]
        new = [table.lines[place][0] for group in table.groups if origin(group["name"]) == name
               for place in table.corners[group["start"]:group["start"] + group["count"]]]
        for axis in range(3):
            for choose in (min, max):
                if not new or abs(choose(p[axis] for p in old) - choose(p[axis] for p in new)) > 1.3:
                    faults.append(f"{table.name} {name}: it isn't where it is in the model")
    if table.name != "box" and not any(group["name"] == "LV" for group in table.groups):
        faults.append(f"{table.name}: it has no lingual band")
    return sorted(set(faults))


# ---- What isn't a tooth ----

def implant():
    """A screw: a smooth collar, then a thread that winds down and a round tip. As large as the implant of the program: 4 mm wide, from 0.5 to -11.6."""
    table = Table("implant")
    around, rows, pitch = 32, 130, 1.05
    points, faces = [], []
    for row in range(rows + 1):
        y = 0.5 - 12.1 * row / rows
        for step in range(around):
            angle = 2 * math.pi * step / around
            core = 1.62 - 0.42 * smooth(-3.0, -11.0, y) if y < -3 else 1.62
            core *= math.sqrt(max(0.0, 1 - smooth(-10.4, -11.75, y) ** 2)) if y < -10.4 else 1
            turn = ((y + 1.5) / pitch + step / around) % 1.0
            ridge = smooth(0.0, 0.34, turn) * (1 - smooth(0.46, 0.8, turn))
            thread = 0.40 * ridge * smooth(-1.0, -2.0, y) * (1 - smooth(-10.0, -11.5, y))
            collar = 1.95 - 0.33 * smooth(-0.9, -1.25, y) if y > -1.25 else 0
            # Its upper edge is broken.
            radius = max(collar, core + thread) - 0.22 * smooth(0.25, 0.5, y)
            points.append((radius * math.sin(angle), y, radius * math.cos(angle)))
    for row in range(rows):
        for step in range(around):
            a, b = row * around + step, row * around + (step + 1) % around
            faces.append([a, a + around, b + around, b])
    first = len(points)
    points += [(0.0, 0.5, 0.0), (0.0, -11.62, 0.0)]
    for step in range(around):
        after = (step + 1) % around
        faces.append([first, step, after])
        faces.append([first + 1, rows * around + after, rows * around + step])
    body = Body(points, faces, ["implant"] * len(faces))
    normals, near = body.normals(), neighbors_of(body)
    hollows = hollows_of(body, normals, near)
    lights = evened(light_of(body, normals), near, 1)
    lines = [(point, normal, byte(255 * light), byte(128 + 32 * hollow), 128, 0, 255, 255, 255, 255)
             for point, normal, light, hollow in zip(points, normals, lights, hollows)]
    places = table.add("implant", lines, fans(faces))
    wide = [[row * around + step, (row + 1) * around + step, (row + 1) * around + (step + 2) % around, row * around + (step + 2) % around]
            for row in range(rows) for step in range(0, around, 2)]
    table.add_coarse(0, places, fans(wide + [face for face in faces if len(face) == 3]))
    return table


def box():
    """A box of 1 mm around the origin, each side with its own four corners."""
    table, lines, triangles = Table("box"), [], []
    for axis in range(3):
        for sign in (1, -1):
            normal = tuple(float(sign) if i == axis else 0.0 for i in range(3))
            first = len(lines)
            for u, v in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)):
                point = [0.0, 0.0, 0.0]
                point[axis], point[(axis + 1) % 3], point[(axis + 2) % 3] = sign * 0.5, u, v
                lines.append((tuple(point), normal, 255, 128, 128, 0, 255, 255, 255, 255))
            order = (0, 1, 2, 3) if sign > 0 else (0, 3, 2, 1)
            triangles += [tuple(first + order[i] for i in three) for three in ((0, 1, 2), (0, 2, 3))]
    table.add("box", lines, triangles)
    return table


# ---- The file ----

def numbers_of(line, extent):
    """The thirteen numbers of a vertex. The last bits of places and directions are left out, as nobody sees them and they don't pack."""
    point, normal, *rest = line
    place = [max(-32767, min(32767, 16 * round(number / extent * 32767 / 16))) for number in point]
    return place + [max(-32767, min(32767, 64 * round(number * 32767 / 64))) for number in eighth(normal)] + rest


def differences(numbers, bits):
    most, before = (1 << bits) - 1, 0
    for number in numbers:
        yield (number - before) & most
        before = number


def column(numbers, bits):
    found = list(differences(numbers, bits))
    low = bytes(number & 255 for number in found)
    return low if bits == 8 else low + bytes(number >> 8 for number in found)


def packed(tables):
    extent = math.ceil(max(abs(number) for table in tables for line in table.lines for number in line[0]))
    lines = [numbers_of(line, extent) for table in tables for line in table.lines]
    head = {"extent": extent, "shapes": []}
    for table in tables:
        if len(table.lines) > 65535:
            sys.exit(f"{table.name}: {len(table.lines)} vertices don't fit into numbers of 16 bits")
        entry = {"name": table.name, "vertices": len(table.lines), "groups": table.groups}
        head["shapes"].append(entry)
    text = json.dumps(head, separators=(",", ":")).encode("ascii")
    text += b" " * (-len(text) % 4)
    columns = b"".join(column([line[i] for line in lines], 16 if i < 5 else 8) for i in range(13))
    corners = column([place for table in tables for place in table.corners], 16)
    return gzip.compress(MAGIC + struct.pack("<I", len(text)) + text + columns + corners, 9, mtime=0)


def sums(data, bits):
    total, most = 0, (1 << bits) - 1
    half = len(data) // 2
    for difference in (data if bits == 8 else (low | high << 8 for low, high in zip(data[:half], data[half:]))):
        total = (total + difference) & most
        yield total


def check(data, tables):
    """Reads the file as the page does and compares every corner of every triangle with what was put in."""
    data, faults = gzip.decompress(data), []
    if data[:8] != MAGIC:
        return ["the file doesn't begin as it should"]
    length, = struct.unpack_from("<I", data, 8)
    head, at = json.loads(data[12:12 + length]), 12 + length
    total = sum(shape["vertices"] for shape in head["shapes"])
    columns = []
    for i in range(13):
        bits = 16 if i < 5 else 8
        columns.append(list(sums(data[at:at + total * bits // 8], bits)))
        at += total * bits // 8
    corners = list(sums(data[at:], 16))
    if [shape["name"] for shape in head["shapes"]] != [table.name for table in tables]:
        return ["not the same shapes"]
    first, start = 0, 0
    for shape, table in zip(head["shapes"], tables):
        if shape["groups"] != table.groups or corners[start:start + len(table.corners)] != table.corners:
            faults.append(f"{table.name}: not the same triangles")
        for place, line in enumerate(table.lines):
            read = [column[first + place] for column in columns]
            numbers = [number - 65536 if number > 32767 else number for number in read[:3]]
            if max(abs(number / 32767 * head["extent"] - wanted) for number, wanted in zip(numbers, line[0])) > 0.006 or tuple(read[5:]) != line[2:]:
                faults.append(f"{table.name}: vertex {place} is off")
                break
        first += len(table.lines)
        start += len(table.corners)
    if start != len(corners):
        faults.append("the file is longer or shorter than its head says")
    return faults


def main():
    parser = argparse.ArgumentParser(description="Makes the file of tooth models that the page loads.")
    parser.add_argument("checkout", type=Path, help="a checkout of OpenPMS-Dental")
    parser.add_argument("--ref", help="read the models from this commit or branch of the checkout")
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent.parent / "web" / "src" / "ui" / "tooth-chart" / "teeth.bin")
    parser.add_argument("--workers", type=int, default=4, help="how many teeth are made at once")
    arguments = parser.parse_args()

    texts = {}
    for shape in SHAPES:
        name = f"{FOLDER}/tooth{shape}.obj"
        if arguments.ref:
            show = ["git", "-C", str(arguments.checkout), "show", f"{arguments.ref}:{name}"]
            texts[shape] = subprocess.run(show, check=True, capture_output=True).stdout.decode("ascii")
        else:
            texts[shape] = (arguments.checkout / name).read_text(encoding="ascii")
    with ProcessPoolExecutor(arguments.workers) as workers:
        made = list(workers.map(tooth, texts, texts.values()))
    tables = [table for table, _ in made] + [implant(), box()]
    data = packed(tables)
    arguments.out.write_bytes(data)
    faults = check(arguments.out.read_bytes(), tables) + [fault for _, counts in made for fault in counts["faults"]]

    print("shape    faces  groups  vertices  triangles")
    for table, counts in zip(tables, [counts for _, counts in made] + [{"faces": 0}] * 2):
        print(f"{table.name:7} {counts['faces'] or '':6} {len(table.groups):7} {len(table.lines):9} {sum(group["count"] for group in table.groups) // 3:10}")
    for fault in faults:
        print("FAULT:", fault)
    vertices, triangles = sum(len(table.lines) for table in tables), sum(group["count"] for table in tables for group in table.groups) // 3
    print(f"{len(tables)} shapes, {vertices} vertices, {triangles} triangles, {len(data)} bytes, {len(faults)} faults")
    return 1 if faults else 0


if __name__ == "__main__":
    sys.exit(main())
