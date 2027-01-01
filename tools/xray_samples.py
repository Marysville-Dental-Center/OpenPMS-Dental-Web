#!/usr/bin/env python3
"""Makes ten made-up gray images of the kinds a dental practice stores, to try the image viewer (docs/image-viewer.md).

Run: python3 tools/xray_samples.py <folder>

Shapes, gray steps, ramps and fine lines only. Each run gives the same pixels. Beside each image stands its name.raw: the
samples as they are stored, 16 bits each, little-endian, so that a reader can be checked against what was really written;
for the JPEG it holds what was put in, as a JPEG isn't without loss. samples.json says what each one is.
"""
import json
import math
import struct
import sys
import zlib
from array import array
from pathlib import Path

# name, kind, bits allocated, bits stored, negative (MONOCHROME1), width, height
SAMPLES = [
    ("intraoral-8", "dcm", 8, 8, False, 901, 1201),
    ("intraoral-12", "dcm", 16, 12, False, 1300, 1800),
    ("intraoral-12-negative", "dcm", 16, 12, True, 1300, 1800),
    ("intraoral-14", "dcm", 16, 14, False, 1300, 1800),
    ("intraoral-16", "dcm", 16, 16, False, 1300, 1800),
    ("intraoral-16-negative", "dcm", 16, 16, True, 1300, 1800),
    ("panoramic-16", "dcm", 16, 16, False, 3000, 1500),
    ("picture-8", "png", 8, 8, False, 1300, 1800),
    ("picture-16", "png", 16, 16, False, 1300, 1800),
    ("picture-8-photo", "jpg", 8, 8, False, 901, 1201),
]


def scene(width, height):
    """The samples at 16 bits, row by row. No two corners are alike, so that a wrong turn or flip shows."""
    rows = []
    for y in range(height):
        # A soft background, darker at the edges.
        fall = 9000 + 14000 * math.sin(math.pi * y / height)
        rows.append(array("H", [int(fall + 9000 * math.sin(math.pi * x / width)) for x in range(width)]))

    def span(y, left, right, value):
        left, right = max(0, int(left)), min(width, int(right))
        if 0 <= y < height and right > left:
            rows[y][left:right] = array("H", [value]) * (right - left)

    # Blocks with round ends, each with a brighter cap and a dark core.
    count = max(3, width // 330)
    for i in range(count):
        cx, half = width * (i + 0.5) / count, width / count * 0.36
        top, bottom = height * 0.30, height * 0.72
        for y in range(int(top), int(bottom)):
            t = (y - top) / (bottom - top)
            w = half * math.sqrt(max(0.0, 1 - max(0.0, 1 - t / 0.2) ** 2)) * (1 - 0.45 * t)
            span(y, cx - w, cx + w, 33000 + 900 * i + int(5000 * t))
            if t < 0.28:
                edge = w * 0.16
                span(y, cx - w, cx - w + edge, 52000)
                span(y, cx + w - edge, cx + w, 52000)
            if 0.35 < t < 0.9:
                span(y, cx - half * 0.1, cx + half * 0.1, 21000)
    # A few round spots, hardly darker than what is around them: they need the full depth and a narrow window.
    for i in range(6):
        cx, cy, r = width * (0.12 + 0.15 * i), height * 0.79, width / 60
        for y in range(int(cy - r), int(cy + r)):
            w = math.sqrt(max(0.0, r * r - (y - cy) ** 2))
            left, right = int(cx - w), int(cx + w)
            rows[y][left:right] = array("H", [max(0, v - 64 * (i + 1)) for v in rows[y][left:right]])
    # Sixteen gray steps, then two ramps: one over all values, one over few values in the middle.
    for y in range(int(height * 0.03), int(height * 0.09)):
        for i in range(16):
            span(y, width * i / 16, width * (i + 1) / 16, i * 4369)
    wide = array("H", [65535 * x // (width - 1) for x in range(width)])
    close = array("H", [32000 + 2048 * x // width for x in range(width)])
    for y in range(int(height * 0.10), int(height * 0.15)):
        rows[y][:] = wide
    for y in range(int(height * 0.16), int(height * 0.21)):
        rows[y][:] = close
    # Fine lines of one pixel: upright at growing distance, slanted, and a frame on the outermost pixels.
    for y in range(int(height * 0.84), int(height * 0.90)):
        x, gap = 2, 2
        while x < width:
            rows[y][x] = 65535
            x += gap
            gap += 1 if x % 5 == 0 else 0
    for y in range(int(height * 0.91), int(height * 0.97)):
        for k in range(0, width, 40):
            rows[y][(k + (y * (k // 40 % 4 + 1)) // 2) % width] = 60000
    for y in range(height):
        rows[y][0] = rows[y][width - 1] = 65535
    span(0, 0, width, 65535)
    span(height - 1, 0, width, 65535)
    # One corner, marked.
    for y in range(4, height // 40):
        span(y, 4, width // 20 + height // 40 - y, 65535)
    out = array("H")
    for row in rows:
        out.extend(row)
    return out


def little_endian(samples):
    out = array("H", samples)
    if sys.byteorder == "big":
        out.byteswap()
    return out.tobytes()


def dicom(samples, allocated, stored, negative, width, height, number):
    """DICOM, Explicit VR Little Endian, uncompressed (PS3.10 and PS3.5). Everything about a person is empty."""
    capture = "1.2.840.10008.5.1.4.1.1.7" + (".3" if allocated == 16 else ".2")
    uid = f"2.25.{20261231000 + number}"

    def element(group, number_, vr, value):
        if isinstance(value, str):
            value = value.encode("ascii")
        if len(value) % 2:
            value += b"\0" if vr == "UI" else b" "
        head = struct.pack("<HH2s", group, number_, vr.encode())
        if vr in ("OB", "OW"):
            return head + struct.pack("<HI", 0, len(value)) + value
        return head + struct.pack("<H", len(value)) + value

    def us(value):
        return struct.pack("<H", value)

    meta = (
        element(2, 0x01, "OB", b"\0\1")
        + element(2, 0x02, "UI", capture)
        + element(2, 0x03, "UI", uid)
        + element(2, 0x10, "UI", "1.2.840.10008.1.2.1")
        + element(2, 0x12, "UI", "2.25.20261231")
    )
    pixels = samples if allocated == 8 else little_endian(samples)
    body = (
        element(0x08, 0x16, "UI", capture)
        + element(0x08, 0x18, "UI", uid)
        + element(0x08, 0x60, "CS", "OT")
        + element(0x10, 0x10, "PN", "")
        + element(0x10, 0x20, "LO", "")
        + element(0x18, 0x1164, "DS", "0.05\\0.05")
        + element(0x28, 0x02, "US", us(1))
        + element(0x28, 0x04, "CS", "MONOCHROME1" if negative else "MONOCHROME2")
        + element(0x28, 0x08, "IS", "1")
        + element(0x28, 0x10, "US", us(height))
        + element(0x28, 0x11, "US", us(width))
        + element(0x28, 0x100, "US", us(allocated))
        + element(0x28, 0x101, "US", us(stored))
        + element(0x28, 0x102, "US", us(stored - 1))
        + element(0x28, 0x103, "US", us(0))
        + element(0x7FE0, 0x10, "OW" if allocated == 16 else "OB", pixels)
    )
    return bytes(128) + b"DICM" + element(2, 0, "UL", struct.pack("<I", len(meta))) + meta + body


def png(samples, allocated, width, height):
    """PNG in gray, its rows filtered in turn by None, Sub and Up, so that a reader has to know them."""
    size = allocated // 8
    data = samples
    if size == 2:
        data = array("H", samples)
        if sys.byteorder == "little":
            data.byteswap()
        data = data.tobytes()
    line, rows, before = width * size, [], bytes(width * size)
    for y in range(height):
        row = data[y * line : (y + 1) * line]
        kind = y % 3
        against = (bytes(line), bytes(size) + row[:-size], before)[kind]
        rows.append(bytes([kind]) + bytes((a - b) & 255 for a, b in zip(row, against)))
        before = row

    def chunk(name, content):
        return struct.pack(">I", len(content)) + name + content + struct.pack(">I", zlib.crc32(name + content))

    head = struct.pack(">IIBBBBB", width, height, allocated, 0, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(b"".join(rows), 6)) + chunk(b"IEND", b"")


# ITU-T T.81: the order of the coefficients (figure A.6) and the tables for brightness (K.1, K.3, K.5).
ZIGZAG = sorted(range(64), key=lambda i: (i // 8 + i % 8, i // 8 if (i // 8 + i % 8) % 2 else i % 8))
COARSENESS = [
    16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
]  # fmt: skip
DC_COUNTS, DC_VALUES = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], list(range(12))
AC_COUNTS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125]
AC_VALUES = bytes.fromhex(
    "01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a"
    "535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7"
    "c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa"
)


def huffman(counts, values):
    codes, code, at = {}, 0, 0
    for length, count in enumerate(counts, 1):
        for value in values[at : at + count]:
            codes[value] = (code, length)
            code += 1
        at += count
        code <<= 1
    return codes


def jpeg(samples, width, height):
    """JPEG in gray, baseline (ITU-T T.81), fine quality. Written here, as Python has none of its own."""
    steps = [max(1, c // 6) for c in COARSENESS]
    wave = [[math.cos((2 * x + 1) * u * math.pi / 16) * (math.sqrt(1 / 8) if u == 0 else 0.5) for x in range(8)] for u in range(8)]
    dc, ac = huffman(DC_COUNTS, DC_VALUES), huffman(AC_COUNTS, AC_VALUES)
    bits, filled, last, known = 0, 0, 0, {}
    out = bytearray()

    def put(code, length):
        nonlocal bits, filled
        bits, filled = (bits << length) | code, filled + length
        while filled >= 8:
            byte = (bits >> (filled - 8)) & 255
            out.append(byte)
            if byte == 255:
                out.append(0)
            filled -= 8
        bits &= (1 << filled) - 1

    def number(value):
        length = abs(value).bit_length()
        return (value if value >= 0 else value + (1 << length) - 1), length

    def coefficients(block):
        lines = [[sum(w[x] * (block[8 * y + x] - 128) for x in range(8)) for w in wave] for y in range(8)]
        whole = [sum(wave[v][y] * lines[y][u] for y in range(8)) for v in range(8) for u in range(8)]
        return [round(whole[i] / steps[i]) for i in ZIGZAG]

    for top in range(0, height, 8):
        rows = [samples[min(y, height - 1) * width : (min(y, height - 1) + 1) * width] for y in range(top, top + 8)]
        rows = [row + bytes([row[-1]]) * (-width % 8) for row in rows]
        for left in range(0, width, 8):
            block = b"".join(row[left : left + 8] for row in rows)
            if block not in known:
                known[block] = coefficients(block)
            found = known[block]
            code, length = number(found[0] - last)
            last = found[0]
            put(*dc[length])
            put(code, length)
            zeros = 0
            for value in found[1:]:
                if value == 0:
                    zeros += 1
                    continue
                while zeros > 15:
                    put(*ac[0xF0])
                    zeros -= 16
                code, length = number(value)
                put(*ac[(zeros << 4) | length])
                put(code, length)
                zeros = 0
            if zeros:
                put(*ac[0])
    if filled:
        put((1 << (8 - filled)) - 1, 8 - filled)

    def part(mark, content):
        return struct.pack(">BBH", 255, mark, len(content) + 2) + content

    return (
        b"\xff\xd8"
        + part(0xE0, b"JFIF\0\1\1\0\0\1\0\1\0\0")
        + part(0xDB, bytes([0]) + bytes(steps[i] for i in ZIGZAG))
        + part(0xC0, struct.pack(">BHHB", 8, height, width, 1) + bytes([1, 0x11, 0]))
        + part(0xC4, bytes([0x00]) + bytes(DC_COUNTS) + bytes(DC_VALUES))
        + part(0xC4, bytes([0x10]) + bytes(AC_COUNTS) + AC_VALUES)
        + part(0xDA, bytes([1, 1, 0, 0, 63, 0]))
        + bytes(out)
        + b"\xff\xd9"
    )


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    scenes, listed = {}, []
    for place, (name, kind, allocated, stored, negative, width, height) in enumerate(SAMPLES, 1):
        if (width, height) not in scenes:
            scenes[width, height] = scene(width, height)
        most = (1 << stored) - 1
        samples = array("H", (v >> (16 - stored) for v in scenes[width, height]))
        if negative:
            samples = array("H", (most - v for v in samples))
        plain = bytes(samples.tolist()) if allocated == 8 else samples
        if kind == "dcm":
            content = dicom(plain, allocated, stored, negative, width, height, place)
        else:
            content = png(plain, allocated, width, height) if kind == "png" else jpeg(plain, width, height)
        (folder / f"{name}.{kind}").write_bytes(content)
        (folder / f"{name}.raw").write_bytes(little_endian(samples))
        listed.append({"name": name, "file": f"{name}.{kind}", "bitsAllocated": allocated, "bitsStored": stored, "negative": negative,
                       "width": width, "height": height})
        print(f"{name}.{kind}: {width} x {height}, {stored} bit, {len(content)} bytes")
    (folder / "samples.json").write_text(json.dumps(listed, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
