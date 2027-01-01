#!/usr/bin/env python3
"""Makes web/src/app/font-measures.data.ts: how wide the letters of the fonts for papers are and how high their lines, so that the page breaks a
text where the web server's PDF breaks it. The rules are those of crates/paper/src/fonts.rs, which also says which font is drawn for which name, and
crates/web-server/src/papers.rs, which says what stands in for a font without a match. No number is typed by hand, and only numbers are kept.

    python3 tools/font_measures.py FOLDER ...                  from the fonts in these folders
    python3 tools/font_measures.py --like WINDOWS FOLDER ...   and for a font that isn't there the Windows font with the same widths
    python3 tools/font_measures.py --check FOLDER ...          says whether the numbers are those of the fonts that are there
    python3 tools/font_measures.py --compare WINDOWS           says which letters are wider or narrower than in the Windows fonts

FOLDER: those of the web server (OPENPMS_WEB_FONTS). On Ubuntu /usr/share/fonts/truetype/liberation and /usr/share/fonts/truetype/crosextra.
WINDOWS: C:/Windows/Fonts. Only what stands in such files is counted; kerning isn't, as crates/paper doesn't know it.

A font that is in none of the folders keeps the numbers that the file has of it. So two computers can each give what they have, one after the other. The
file says of each font where its numbers are from. Heights are never taken from a Windows font as proved: families of equal widths can differ in them.
--check is skipped for what lacks, and says so; with --all that is a fault. Where the numbers are those of a Windows font, it compares the characters
that both fonts have.
"""
import argparse
import json
import re
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MADE = ROOT / "web/src/app/font-measures.data.ts"
HEAD = """// SPDX-License-Identifier: AGPL-3.0-or-later
// Made by tools/font_measures.py from the fonts for papers, crates/paper/src/fonts.rs and crates/web-server/src/papers.rs. Never edit it here.
"""
FACES = """
/**
 * The fonts that are drawn: heights and widths in units, of which `em` are the font's size. `from`: whose numbers they are; where the heights aren't proved,
 * they are those of a font that only has the same widths. `widths`: `20 569*2 727;a0 569` are characters that follow each other from a place on, which is
 * written in base 16, each with its width.
 */
export const faces: readonly {
  family: string;
  isBold: boolean;
  from: string;
  areHeightsProved: boolean;
  em: number;
  ascent: number;
  descent: number;
  pitch: number;
  widths: string;
}[] = [
"""


def fault(text):
    raise SystemExit(f"FAULT: {text}")


def say(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def sources():
    """Which font is drawn for which name, what stands in for one, with the heights of the one that it stands for, and which is the nearest for the others."""
    fonts = (ROOT / "crates/paper/src/fonts.rs").read_text(encoding="utf-8")
    table = re.search(r"pub const MATCHES:[^=]*=\s*\[(.*?)\];", fonts, re.S)
    matches = re.findall(r'\("([^"]+)", "([^"]+)"\)', table.group(1)) if table else []
    heights = {
        name: [float(above) / float(em) for above, em in re.findall(r"(?:ascent|descent|pitch): ([\d.]+) / ([\d.]+)", body)]
        for name, body in re.findall(r"pub const (\w+): Heights = Heights \{(.*?)\};", fonts, re.S)
    }
    papers = (ROOT / "crates/web-server/src/papers.rs").read_text(encoding="utf-8")
    found = re.findall(r'StandIn \{\s*named: "([^"]+)"\.into\(\),\s*drawn: "([^"]+)"\.into\(\),\s*heights: Some\((\w+)\)', papers)
    table = re.search(r"pub const NEAREST:[^=]*=\s*\[(.*?)\];", fonts, re.S)
    nearest = re.findall(r'\("([^"]+)", "([^"]+)"\)', table.group(1)) if table else []
    otherwise = re.search(r'pub const OTHERWISE: &str = "([^"]+)";', fonts)
    table = re.search(r"pub const KNOWN_HEIGHTS:[^=]*=\s*\[(.*?)\];", fonts, re.S)
    known = [(name, heights[which]) for name, which in re.findall(r'\("([^"]+)", (\w+)\)', table.group(1))] if table else []
    if not matches or not found or not nearest or not otherwise or not known or any(len(heights.get(name, [])) != 3 for _, _, name in found):
        fault("the sources don't look as this tool knows them")
    return matches, [(named, drawn, heights[name]) for named, drawn, name in found], (nearest, otherwise.group(1), known)


# ---- One font file ------------------------------------------------------------------------------------------------------------------------


def characters(cmap):
    """Each character with its picture, from every table of Unicode characters; of two the first counts."""
    found = {}
    for at in range(struct.unpack(">H", cmap[2:4])[0]):
        platform, encoding, offset = struct.unpack(">HHI", cmap[4 + 8 * at : 12 + 8 * at])
        if not (platform == 0 or platform == 3 and encoding in (1, 10)):
            continue
        table = cmap[offset:]
        kind = struct.unpack(">H", table[:2])[0]
        pairs = []
        if kind == 4:
            count = struct.unpack(">H", table[6:8])[0] // 2
            ends, starts, deltas, offsets = (
                struct.unpack(f">{count}H", table[start : start + 2 * count]) for start in (14, 16 + 2 * count, 16 + 4 * count, 16 + 6 * count)
            )
            for part in range(count):
                for code in range(starts[part], min(ends[part], 0xFFFE) + 1):
                    glyph = code
                    if offsets[part]:
                        place = 16 + 6 * count + 2 * part + offsets[part] + 2 * (code - starts[part])
                        glyph = struct.unpack(">H", table[place : place + 2])[0]
                        if glyph == 0:
                            continue
                    pairs.append((code, (glyph + deltas[part]) & 0xFFFF))
        elif kind == 12:
            for part in range(struct.unpack(">I", table[12:16])[0]):
                start, end, glyph = struct.unpack(">III", table[16 + 12 * part : 28 + 12 * part])
                pairs += [(code, glyph + code - start) for code in range(start, end + 1)]
        elif kind == 6:
            first, count = struct.unpack(">HH", table[6:10])
            pairs = list(enumerate(struct.unpack(f">{count}H", table[10 : 10 + 2 * count]), first))
        elif kind != 14:
            fault(f"a table of characters of kind {kind}, which this tool doesn't read")
        for code, glyph in pairs:
            if glyph:
                found.setdefault(code, glyph)
    return found


def tables_of(data):
    tables = {}
    for at in range(struct.unpack(">H", data[4:6])[0]):
        name, _, offset, length = struct.unpack(">4sIII", data[12 + 16 * at : 28 + 16 * at])
        tables[name.decode("latin-1")] = data[offset : offset + length]
    return tables


def words(table, wanted):
    """1: the family; 5: the version."""
    count, start = struct.unpack(">HH", table[2:6])
    for at in range(count):
        platform, _, _, kind, length, offset = struct.unpack(">6H", table[6 + 12 * at : 18 + 12 * at])
        if kind == wanted and platform in (0, 3):
            return table[start + offset : start + offset + length].decode("utf-16-be")
    return ""


def face(path, families):
    """None: no upright font of one of these families, or one whose weight changes."""
    data = path.read_bytes()
    if data[:4] not in (b"\0\1\0\0", b"OTTO", b"true"):
        return None
    tables = tables_of(data)
    if not {"name", "OS/2", "head", "hhea", "hmtx", "cmap"} <= tables.keys() or "fvar" in tables:
        return None
    family = words(tables["name"], 1)
    chosen = struct.unpack(">H", tables["OS/2"][62:64])[0]
    if family not in families or chosen & 1:
        return None
    above, below, gap = struct.unpack(">hhh", tables["hhea"][4:10])
    ascent, descent = struct.unpack(">HH", tables["OS/2"][74:78])
    count = struct.unpack(">H", tables["hhea"][34:36])[0]
    wide = struct.unpack(">" + "Hh" * count, tables["hmtx"][: 4 * count])[::2]
    return {
        "family": family,
        "isBold": bool(chosen & 32),
        "version": words(tables["name"], 5),
        "em": struct.unpack(">H", tables["head"][18:20])[0],
        "ascent": ascent,
        "descent": descent,
        # As `heights` in fonts.rs: both, with what is left of the gap that `hhea` asks for.
        "pitch": ascent + descent + max(0, gap - ((ascent + descent) - (above - below))),
        "widths": {code: wide[min(glyph, count - 1)] for code, glyph in characters(tables["cmap"]).items()},
    }


def fonts_in(folders, families):
    """By family and weight. Of two files with the same font the first counts, in the order of their names."""
    found = {}
    for folder in folders:
        if not folder.is_dir():
            fault(f"no such folder: {folder}")
        for path in sorted(folder.rglob("*")):
            one = face(path, families) if path.suffix.lower() in (".ttf", ".otf") else None
            if one and (one["family"], one["isBold"]) not in found:
                found[one["family"], one["isBold"]] = one
                print(f"read: {path.name}, {spoken(one)}, {one['version']}")
    return found


def spoken(one):
    return f"{one['family']}{' bold' if one['isBold'] else ''}"


# ---- The file -----------------------------------------------------------------------------------------------------------------------------


def packed(widths):
    parts, before = [], None
    for code in sorted(widths):
        if before is None or code != before + 1:
            parts.append((code, []))
        runs = parts[-1][1]
        if runs and runs[-1][0] == widths[code]:
            runs[-1][1] += 1
        else:
            runs.append([widths[code], 1])
        before = code
    return ";".join(f"{code:x} " + " ".join(f"{wide}*{n}" if n > 1 else str(wide) for wide, n in runs) for code, runs in parts)


def unpacked(text):
    widths = {}
    for part in text.split(";"):
        start, *runs = part.split(" ")
        code = int(start, 16)
        for run in runs:
            wide, _, n = run.partition("*")
            for _ in range(int(n or 1)):
                widths[code] = int(wide)
                code += 1
    return widths


def kept():
    """The fonts that the file has now."""
    if not MADE.exists():
        return {}
    lines = [json.loads(line.strip().rstrip(",")) for line in MADE.read_text(encoding="utf-8").splitlines() if line.startswith('  {"family"')]
    return {(one["family"], one["isBold"]): {**one, "widths": unpacked(one["widths"])} for one in lines}


def text_of(matches, stand_ins, nearest, faces):
    text = HEAD + "\n/** A name in a layout, and the font with the same widths that is drawn for it. */\n"
    text += "export const matches: readonly (readonly [named: string, drawn: string])[] = [\n"
    text += "".join(f"  {say(list(pair))},\n" for pair in matches) + "];\n"
    text += "\n/** What is drawn for a font without a match, whose letters aren't equally wide; and the heights of the one that is named, as parts of its size. */\n"
    text += "export const standIns: readonly { named: string; drawn: string; ascent: number; descent: number; pitch: number }[] = [\n"
    for named, drawn, (ascent, descent, pitch) in stand_ins:
        text += "  " + say({"named": named, "drawn": drawn, "ascent": ascent, "descent": descent, "pitch": pitch}) + ",\n"
    text += "];\n\n/** What looks most like a usual font that is neither here nor above. Whoever prints is told. */\n"
    text += "export const nearest: readonly (readonly [named: string, drawn: string])[] = [\n"
    text += "".join(f"  {say(list(pair))},\n" for pair in nearest[0]) + "];\n"
    text += f"/** And for any other. */\nexport const otherwise = {say(nearest[1])};\n"
    text += "/** Fonts that are drawn with the nearest one, but whose own heights are known, as parts of their size: then the lines stand where they would. */\n"
    text += "export const knownHeights: readonly { named: string; ascent: number; descent: number; pitch: number }[] = [\n"
    for named, (ascent, descent, pitch) in nearest[2]:
        text += "  " + say({"named": named, "ascent": ascent, "descent": descent, "pitch": pitch}) + ",\n"
    text += "];\n" + FACES
    for _, one in sorted(faces.items()):
        names = ("family", "isBold", "from", "areHeightsProved", "em", "ascent", "descent", "pitch")
        text += "  " + say({**{name: one[name] for name in names}, "widths": packed(one["widths"])}) + ",\n"
    return text + "];\n"


def differing(one, other):
    """Characters that both have, each with its width in parts of the font's size, where these differ."""
    both = sorted(one["widths"].keys() & other["widths"].keys())
    pairs = [(code, one["widths"][code] / one["em"], other["widths"][code] / other["em"]) for code in both]
    return len(both), [(code, mine, theirs) for code, mine, theirs in pairs if abs(mine - theirs) > 1e-9]


def listed(codes, most=40):
    codes = list(codes)
    return ", ".join(codes[:most]) + (f" and {len(codes) - most} more" if len(codes) > most else "")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folders", nargs="*", type=Path)
    parser.add_argument("--like", type=Path, metavar="WINDOWS")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--compare", type=Path, metavar="WINDOWS")
    given = parser.parse_args()
    matches, stand_ins, nearest = sources()
    drawn = {drawn for _, drawn in matches} | {drawn for _, drawn, _ in stand_ins}
    likes = {drawn: named for named, drawn in matches}
    wanted = [(family, is_bold) for family in sorted(drawn) for is_bold in (False, True)]
    now = kept()

    if given.compare:
        theirs = fonts_in([given.compare], set(likes.values()))
        for key in wanted:
            one, other = now.get(key), theirs.get((likes.get(key[0]), key[1]))
            if not one or not other:
                print(f"{spoken({'family': key[0], 'isBold': key[1]})}: nothing to compare")
                continue
            count, off = differing(one, other)
            print(f"{spoken(one)} (from {one['from']}) and {spoken(other)}: {count} characters in both, {len(off)} of another width")
            if off:
                print("  " + listed(f"U+{code:04X} {mine:.4f} not {theirs:.4f}" for code, mine, theirs in off))
            heights = [(name, one[name] / one["em"], other[name] / other["em"]) for name in ("ascent", "descent", "pitch")]
            print("  heights: " + ", ".join(f"{name} {mine:.4f}" + ("" if abs(mine - theirs) < 1e-9 else f" not {theirs:.4f}") for name, mine, theirs in heights))
        return

    if not given.folders and not given.like:
        parser.error("name a folder with fonts")
    found = fonts_in(given.folders, drawn)
    lacking = [key for key in wanted if key not in found]
    for family, is_bold in lacking:
        print(f"not in these folders: {spoken({'family': family, 'isBold': is_bold})}")

    if given.check:
        if given.all and lacking:
            fault("fonts lack, so their numbers can't be proved")
        wrong = []
        if MADE.exists() and MADE.read_text(encoding="utf-8") != text_of(matches, stand_ins, nearest, now):
            wrong.append("the file isn't as this tool writes it, or not as the sources are now")
        for key, real in found.items():
            one = now.get(key)
            if not one:
                wrong.append(f"{spoken(real)} isn't in the file")
                continue
            for name in ("em", "ascent", "descent", "pitch"):
                if one[name] != real[name]:
                    wrong.append(f"{spoken(real)}: {name} is {real[name]}, and not {one[name]}")
            is_own = one["from"] == real["family"]
            codes = sorted(one["widths"].keys() | real["widths"].keys() if is_own else one["widths"].keys() & real["widths"].keys())
            off = [f"U+{code:04X} {real['widths'].get(code)}" for code in codes if one["widths"].get(code) != real["widths"].get(code)]
            if off:
                wrong.append(f"{spoken(real)}: {len(off)} characters have another width: {listed(off)}")
            if not is_own:
                only = (len(one["widths"].keys() - real["widths"].keys()), len(real["widths"].keys() - one["widths"].keys()))
                print(f"{spoken(real)}: the file has the numbers of {one['from']}. {len(codes)} characters compared, {only[0]} are only there, {only[1]} only here")
        if wrong:
            fault("\n  ".join(["web/src/app/font-measures.data.ts", *wrong]))
        if lacking:
            print("SKIPPED for the fonts that aren't there")
        print(f"{len(found)} fonts are as the file says")
        return

    faces = dict(now)
    for key, real in found.items():
        faces[key] = {**real, "from": real["family"], "areHeightsProved": True}
    if given.like:
        counterparts = fonts_in([given.like], {likes[family] for family, _ in lacking if family in likes})
        for family, is_bold in lacking:
            other = counterparts.get((likes.get(family), is_bold))
            # What was taken from the font itself is never written over.
            if other and not faces.get((family, is_bold), {}).get("areHeightsProved"):
                faces[family, is_bold] = {**other, "family": family, "from": other["family"], "areHeightsProved": False}
    text = text_of(matches, stand_ins, nearest, {key: one for key, one in faces.items() if key in wanted})
    MADE.write_text(text, encoding="utf-8", newline="\n")
    print(f"written: {MADE.relative_to(ROOT).as_posix()}, {len(text.encode()) // 1024} KB")
    for key in wanted:
        one = faces.get(key)
        name = spoken({"family": key[0], "isBold": key[1]})
        what = f"from {one['from']}, {len(one['widths'])} characters" if one else "LACKS"
        print(f"  {name}: {what}" + (", HEIGHTS TO BE PROVED" if one and not one["areHeightsProved"] else ""))


if __name__ == "__main__":
    main()
