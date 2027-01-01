#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
"""Makes the one file of tooth models that the page loads, web/src/ui/tooth-chart/teeth.bin.

It comes from the models of the Windows program (SparksToothChart/Resources/*.obj, exported from Wings 3D). What that program does to them
when it loads them is done here, so that the page only has to read (derived from these places, see NOTICE):

  ToothGraphic.ImportObj            groups, faces, one vertex for each pair of point and normal
  ToothGraphic.CarveLingualClassV   the lingual Class V band, which the models don't have
  ToothGroup.GetTriangleIndices     each face as a fan from its first corner
  ToothMeshWinding                  each triangle turned to agree with its normals

Left out are the groups that are never drawn ("default" and "Canals"), and teeth 9 to 24 and their primary ones, which are mirrored
models. Added is a box of 1 mm, for brackets and space maintainers.

Run: python3 tools/tooth_models.py <checkout of OpenPMS-Dental> [--ref origin/main] [--out file]
With --ref the models are read from that commit instead of the files that lie there. The file is read back and compared at the end.

The file: "TEETH1\\n\\0", the length of the head (4 bytes), the head (JSON, filled up with spaces to a multiple of 4), the vertices (six
numbers of 16 bits each: the point as parts of 32767 of the extent in mm, the normal as parts of 32767), the triangles (three numbers of
16 bits each, counted over all vertices of the file). All numbers little-endian.
"""
import argparse
import json
import math
import struct
import subprocess
import sys
from pathlib import Path

MAGIC = b"TEETH1\n\0"
FOLDER = "SparksToothChart/Resources"
SHAPES = [str(n) for n in (1, 2, 3, 4, 5, 6, 7, 8, 25, 27, 28, 29, 30, 31, 32)] + list("ABCDEPRST") + ["implant"]
# The groups' names in the .obj files and here. The names that stay are the letters of the surfaces.
GROUPS = {"Enamel2": "enamel", "EnamelF": "enamelF", "Cementum": "root", "Buildup": "buildup", "Implant": "implant",
          **{name: name for name in ("M", "O", "D", "B", "L", "F", "I", "V", "DF", "MF", "IF")}}
NEVER_DRAWN = {"default", "Canals"}
LINGUAL_BAND = "LV"


def single(value):
    """As the program counts: in numbers of 32 bits. It matters for faces that lie just at the edge of the band."""
    return struct.unpack("<f", struct.pack("<f", value))[0]


def read_obj(text):
    """The pairs of point and normal, and the groups: [(name, [face])], each face a list of places in the pairs."""
    points, normals, pairs, places, groups = [], [], [], {}, []
    for line in text.splitlines():
        parts = line.split()
        if not parts:
            continue
        if parts[0] in ("v", "vn"):
            (points if parts[0] == "v" else normals).append(tuple(single(float(part)) for part in parts[1:4]))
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


def carve_lingual_band(pairs, groups):
    """The faces at the height of V that look away from it become a group of their own. True if they were taken from L."""
    lowest, highest, x, z = math.inf, -math.inf, 0.0, 0.0
    for name, faces in groups:
        if name != "V":
            continue
        for place in (place for face in faces for place in face):
            point, normal = pairs[place]
            lowest, highest = min(lowest, point[1]), max(highest, point[1])
            x, z = single(x + normal[0]), single(z + normal[2])
    length = single(math.sqrt(x * x + z * z))
    band, from_l = [], False
    if lowest <= highest and length > 0:
        x, z = single(x / length), single(z / length)
        for source in ("Enamel2", "L"):
            band = carve_from(pairs, groups, source, lowest, highest, x, z)
            if band:
                from_l = source == "L"
                break
    groups.append((LINGUAL_BAND, band))
    return from_l


def carve_from(pairs, groups, source, lowest, highest, x, z):
    band = []
    for name, faces in groups:
        if name != source:
            continue
        kept = []
        for face in faces:
            height, face_x, face_z = 0.0, 0.0, 0.0
            for place in face:
                point, normal = pairs[place]
                height, face_x, face_z = single(height + point[1]), single(face_x + normal[0]), single(face_z + normal[2])
            length = single(math.sqrt(face_x * face_x + face_z * face_z))
            is_lingual = length > 0 and single(single(face_x * x + face_z * z) / length) < -0.5
            (band if lowest <= single(height / len(face)) <= highest and is_lingual else kept).append(face)
        faces[:] = kept
    return band


def triangles_of(pairs, faces):
    """The faces as fans, each triangle counter-clockwise as seen from where its normals point."""
    for face in faces:
        for second, third in zip(face[1:], face[2:]):
            a, b, c = face[0], second, third
            (pa, na), (pb, nb), (pc, nc) = pairs[a], pairs[b], pairs[c]
            ab, ac = [q - p for p, q in zip(pa, pb)], [q - p for p, q in zip(pa, pc)]
            across = (ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0])
            agrees = sum(side * (p + q + r) for side, p, q, r in zip(across, na, nb, nc)) >= 0
            yield (a, b, c) if agrees else (a, c, b)


def box():
    """A box of 1 mm around the origin, each side with its own four corners."""
    pairs, faces = [], []
    for axis in range(3):
        for sign in (1, -1):
            normal = tuple(float(sign) if i == axis else 0.0 for i in range(3))
            first = len(pairs)
            for u, v in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)):
                point = [0.0, 0.0, 0.0]
                point[axis], point[(axis + 1) % 3], point[(axis + 2) % 3] = sign * 0.5, u, v
                pairs.append((tuple(point), normal))
            faces.append([first, first + 1, first + 2, first + 3])
    return pairs, [("box", faces)]


def build(texts):
    """The bytes of the file, and for each shape what was read: (pairs, [(name here, triangles)], counts)."""
    shapes = {}
    for shape, text in texts.items():
        pairs, groups = read_obj(text)
        unknown = [name for name, _ in groups if name not in GROUPS and name not in NEVER_DRAWN]
        if unknown:
            sys.exit(f"{shape}: groups that this script doesn't know: {', '.join(unknown)}")
        faces = sum(len(faces) for _, faces in groups)
        from_l = carve_lingual_band(pairs, groups)
        drawn = [(GROUPS.get(name, name), list(triangles_of(pairs, faces))) for name, faces in groups if name not in NEVER_DRAWN and faces]
        left_out = sum(len(faces) for name, faces in groups if name in NEVER_DRAWN)
        shapes[shape] = (pairs, drawn, {"faces": faces, "left out": left_out, "from L": from_l})
    pairs, groups = box()
    shapes["box"] = (pairs, [(name, list(triangles_of(pairs, faces))) for name, faces in groups], {"faces": 6, "left out": 0, "from L": False})

    extent = math.ceil(max(abs(number) for pairs, _, _ in shapes.values() for point, _ in pairs for number in point))
    head, vertices, indices = {"extent": extent, "shapes": []}, bytearray(), []
    count = 0
    for shape, (pairs, groups, counts) in shapes.items():
        # Only the vertices that are drawn, in the order of their first use.
        places = {}
        entry = {"name": shape, "groups": []}
        for name, triangles in groups:
            entry["groups"].append({"name": name, "start": len(indices), "count": 3 * len(triangles)})
            for place in (place for triangle in triangles for place in triangle):
                indices.append(count + places.setdefault(place, len(places)))
        for place in places:
            point, normal = pairs[place]
            numbers = [round(number / extent * 32767) for number in point] + [round(number * 32767) for number in normal]
            vertices += struct.pack("<6h", *(max(-32767, min(32767, number)) for number in numbers))
        entry.update(firstVertex=count, vertices=len(places))
        if counts["from L"]:
            entry["bandFromL"] = True
        head["shapes"].append(entry)
        count += len(places)
    if count > 65536:
        sys.exit(f"{count} vertices don't fit into numbers of 16 bits")
    text = json.dumps(head, separators=(",", ":")).encode("ascii")
    text += b" " * (-len(text) % 4)
    return MAGIC + struct.pack("<I", len(text)) + text + vertices + struct.pack(f"<{len(indices)}H", *indices), shapes


def check(data, shapes):
    """Reads the file as the page does and compares every corner of every triangle with what was read from the models."""
    faults = []
    if data[:8] != MAGIC:
        return ["the file doesn't begin as it should"]
    length, = struct.unpack_from("<I", data, 8)
    head = json.loads(data[12:12 + length])
    total = sum(shape["vertices"] for shape in head["shapes"])
    first_index = 12 + length + 12 * total
    if first_index + 2 * sum(group["count"] for shape in head["shapes"] for group in shape["groups"]) != len(data):
        faults.append("the file is longer or shorter than its head says")
    if [shape["name"] for shape in head["shapes"]] != list(shapes):
        faults.append("not the same shapes")
    for shape in head["shapes"]:
        pairs, groups, _ = shapes[shape["name"]]
        if [(group["name"], group["count"]) for group in shape["groups"]] != [(name, 3 * len(triangles)) for name, triangles in groups]:
            faults.append(f"{shape['name']}: not the same groups")
            continue
        for group, (name, triangles) in zip(shape["groups"], groups):
            places = struct.unpack_from(f"<{group['count']}H", data, first_index + 2 * group["start"])
            for place, (point, normal) in zip(places, (pairs[place] for triangle in triangles for place in triangle)):
                inside = shape["firstVertex"] <= place < shape["firstVertex"] + shape["vertices"]
                numbers = struct.unpack_from("<6h", data, 12 + length + 12 * place) if inside else (0,) * 6
                off_point = max(abs(number / 32767 * head["extent"] - wanted) for number, wanted in zip(numbers[:3], point))
                off_normal = max(abs(number / 32767 - wanted) for number, wanted in zip(numbers[3:], normal))
                if not inside or off_point > 0.001 or off_normal > 0.0001:
                    faults.append(f"{shape['name']} {name}: vertex {place} is off")
                    break
    return faults


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("checkout", type=Path, help="a checkout of OpenPMS-Dental")
    parser.add_argument("--ref", help="read the models from this commit or branch of the checkout")
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent.parent / "web" / "src" / "ui" / "tooth-chart" / "teeth.bin")
    arguments = parser.parse_args()

    texts = {}
    for shape in SHAPES:
        name = f"{FOLDER}/{shape if shape == 'implant' else 'tooth' + shape}.obj"
        if arguments.ref:
            show = ["git", "-C", str(arguments.checkout), "show", f"{arguments.ref}:{name}"]
            texts[shape] = subprocess.run(show, check=True, capture_output=True).stdout.decode("ascii")
        else:
            texts[shape] = (arguments.checkout / name).read_text(encoding="ascii")
    data, shapes = build(texts)
    arguments.out.write_bytes(data)
    faults = check(arguments.out.read_bytes(), shapes)

    print("shape    faces  never drawn  groups  triangles")
    for shape, (_, groups, counts) in shapes.items():
        note = "  the lingual band is part of L" if counts["from L"] else ""
        print(f"{shape:7} {counts['faces']:6} {counts['left out']:12} {len(groups):7} {sum(len(t) for _, t in groups):10}{note}")
    for fault in faults:
        print("FAULT:", fault)
    print(f"{len(shapes)} shapes, {len(data)} bytes, {len(faults)} faults")
    return 1 if faults else 0


if __name__ == "__main__":
    sys.exit(main())
