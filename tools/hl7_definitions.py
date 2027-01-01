#!/usr/bin/env python3
"""Writes the HL7 definitions that the program has built in, for the web server: crates/web-server/src/hl7/definitions.tsv.

    python3 tools/hl7_definitions.py <folder OpenPmsDentalBusiness of OpenPMS-Dental> [--check]

The program has them in code alone (`Internal*.cs`, `MedLabv2_3.cs`), and no operation of the API answers them. The rows are those
of the API service's own file of this name, and beside them the type and the table of each field, and all fields that there are
(`FieldNameAndType`). --check writes nothing and says whether the file is the program's.
"""

import re
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "crates/web-server/src/hl7/definitions.tsv"
FILES = {
    "eCWFull": "InternalEcwFull.cs",
    "eCWStandalone": "InternalEcwStandalone.cs",
    "eCWTight": "InternalEcwTight.cs",
    "Centricity": "InternalCentricity.cs",
    "HL7v2_6": "InternalHL7v2_6.cs",
    "MedLabv2_3": "MedLabv2_3.cs",
}
CALL = re.compile(r"^(\w+)\.(AddMessage|AddSegment|AddField|AddFieldFixed)\((.*)\);\s*(?://.*)?$")
# What may stand beside the calls: anything else is a rule that this file doesn't know.
HARMLESS = re.compile(
    r"^(//.*|#(end)?region.*|[{}]|\w+=new HL7Def(Message|Segment)\(\);|HL7Def(Message|Segment) \w+=new HL7Def(Message|Segment)\(\);"
    r"|seg\.hl7DefFields=new List<HL7DefField>\(\);|def\.hl7DefMessages=new List<HL7DefMessage>\(\);|return def;)?\s*(//.*)?$"
)


def arguments(text):
    out, depth, quoted, part, i = [], 0, False, "", 0
    while i < len(text):
        c = text[i]
        if quoted:
            part += c
            if c == "\\":
                part += text[i + 1]
                i += 1
            elif c == '"':
                quoted = False
        elif c == '"':
            quoted, part = True, part + c
        elif c == "," and depth == 0:
            out.append(part.strip())
            part = ""
        else:
            depth += {"(": 1, ")": -1}.get(c, 0)
            part += c
        i += 1
    return out + [part.strip()]


def word(argument):
    """A text, an enum's name, a number, or the definition's own description."""
    if argument == "def.Description":
        return "@Description"
    if argument.startswith('"'):
        text = argument[1:-1].replace('\\"', '"').replace("\\\\", "\\")
        assert "\t" not in text and "\n" not in text and text != "@Description", argument
        return text
    return argument.rsplit(".", 1)[-1]


# The settings of a new one of the kind, in the order of the table. Those that the code leaves alone are false.
SETTINGS = (
    "ModeTx FieldSeparator ComponentSeparator SubcomponentSeparator RepetitionSeparator EscapeCharacter ShowDemographics ShowAppts "
    "ShowAccount IsQuadAsToothNum HasLongDCodes IsProcApptEnforced"
).split()
# What every new one has: empty places, its own kind, the program's version, and that it is off.
SAME = {
    "IsNew": "true", "IsInternal": "true", "IsEnabled": "false", "Note": '""', "IncomingFolder": '""', "OutgoingFolder": '""',
    "IncomingPort": '""', "OutgoingIpPort": '""', "SftpInSocket": '""', "SftpUsername": '""', "SftpPassword": '""',
}


def settings(path, head):
    found = {}
    for column, value in re.findall(r"^\s*def\.(\w+)=(.*?);\s*(?://.*)?$", head, re.M):
        if column in SETTINGS:
            value = value[1:] if value.startswith("@") else value
            found[column] = {"true": "1", "false": "0"}.get(value) or value.strip('"').rsplit(".", 1)[-1]
        elif column not in ("Description", "InternalType", "InternalTypeVersion") and SAME.get(column) != value:
            sys.exit(f"{path.name}: def.{column}={value}: not understood")
    for column in SETTINGS:
        yield f"H\t{column}\t{found.get(column, '0')}"


FIELD = re.compile(r'retVal\.Add\(new FieldNameAndType\("((?:[^"\\]|\\.)*)",DataTypeHL7\.(\w+)(?:,"(\w*)")?\)\);')


def all_fields(path):
    """Name: type and table, in the order of the window's list."""
    text = path.read_text(encoding="utf-8-sig")
    found = {name.replace("\\\\", "\\"): (kind, table) for name, kind, table in FIELD.findall(text)}
    assert len(found) == text.count("retVal.Add("), "a field that isn't understood"
    return found


def definition(name, path, fields):
    lines = path.read_text(encoding="utf-8-sig").replace("\r\n", "\n").split("\n")
    start = next(i for i, l in enumerate(lines) if "hl7DefMessages=new List<HL7DefMessage>()" in l)
    head = "\n".join(lines[:start])
    description = re.search(r'def\.Description="([^"]*)";', head).group(1)
    yield f"D\t{name}\t{description}"
    yield from settings(path, head)
    for n, line in enumerate(lines[start:], start + 1):
        line = line.strip()
        if line == "return def;":
            return
        call = CALL.match(line)
        if not call:
            if not HARMLESS.match(line):
                sys.exit(f"{path.name}:{n}: not understood: {line}")
            continue
        what, a = call.group(2), [word(x) for x in arguments(call.group(3))]
        if what == "AddMessage":
            _, kind, structure, way, order, *_note = a
            yield f"M\t{kind}\t{structure}\t{way}\t{order}"
        elif what == "AddSegment":
            order, rest = a[1], a[2:]
            repeats, optional = ("false", "false") if len(rest) == 1 else (rest[0], rest[1])
            segment = rest[0] if len(rest) == 1 else rest[2]
            yield f"S\t{segment}\t{order}\t{int(repeats == 'true')}\t{int(optional == 'true')}"
        elif what == "AddField" and len(a) == 5:
            # Position, table, type, the field's name, fixed text: one of the last two.
            assert bool(a[3]) != bool(a[4]), line
            yield "\t".join([*(["F", a[0], a[3]] if a[3] else ["X", a[0], a[4]]), a[2], a[1]]).rstrip("\t")
        elif what == "AddField":
            assert len(a) == 2, line
            yield "\t".join(["F", a[0], a[1], *fields[a[1]]]).rstrip("\t")
        else:
            yield f"X\t{a[0]}\t{a[2]}\t{a[1]}"


def main():
    folder = Path(sys.argv[1])
    rows = [
        "# The HL7 definitions that the program has built in, made by tools/hl7_definitions.py from its code. Not to be changed by hand.",
        "# D type, description | H column of hl7def, value in a new one | M message, structure, way, order | S segment, order, repeats, optional | F position, field, type, table | X position, fixed text, type, table | N field, type, table",
    ]
    fields = all_fields(folder / "TableTypes/HL7DefField.cs")
    rows += ["\t".join(["N", name, *about]).rstrip("\t") for name, about in fields.items()]
    for name, file in FILES.items():
        rows += definition(name, folder / "HL7" / file, fields)
    text = "\n".join(rows) + "\n"
    if "--check" in sys.argv:
        sys.exit(0 if OUT.read_text() == text else f"{OUT} is not the program's")
    OUT.write_text(text)
    print(len(rows) - 2, "rows")


main()
