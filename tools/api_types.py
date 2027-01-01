#!/usr/bin/env python3
"""Makes the files that follow from the API's specification and the list of operations that the page may use.

  web/src/api/operations.txt       the list, written by hand: one operationId in each line; put in order here
  web/src/api/types.ts             the shapes of these operations
  web/src/api/paths.ts             method and path of each
  web/src/api/changed-by.ts        which events make which of them old
  web/src/api/screens.ts           which screens the answer of a save can bring along
  web/src/api/wants-version.ts     which of them are taken only with the version of the record; for tests and tools
  web/src/api/requests.json        what a request of each has to be, for the tests: their made-up servers refuse what the real one would
  web/src/api/lists.ts             the rows of the lists of getReferenceData, and which events make each list old
  crates/web-server/operations.tsv for the web server: method, path, operationId, whether it reads, saves or carries a file, where it names the computer,
                                   and how many seconds its answer may take
  web/src/api/specification.txt    the commit of the specification that they were made from

Run: python3 tools/api_types.py [--spec ../OpenPMS-Dental-API] [--same]
--same takes the commit in specification.txt, and not the newest one.
     python3 tools/api_types.py --requests FILE --at COMMIT [--spec ...]
writes only the table of requests, as another version of the API has it: OPENPMS_REQUESTS=FILE npm run test holds the tests against that one.
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
API = ROOT / "web/src/api"
# These open or end a session or say who somebody is. The web server asks them itself; no page may.
NEVER = re.compile(r"^(createAuth|refreshAuth|signOutAuth|findAuthDirectory|recordAuthDirectory|getSignInScreen|getAuthDirectory|streamEvents|\w*AuthClient)")
# The computer that the person is at, which a browser doesn't know: the web server puts its own name for the session in this member of the body.
AT_THIS_COMPUTER = {name: "ComputerName" for name in (
    "takeClaimEditLock", "keepClaimEditLock", "giveBackClaimEditLock", "settleLegacyClaimSend", "startCardTransaction", "openFrontdeskKiosk")}
# The computer is one that staff choose, or that was asked about.
ANY_COMPUTER = {
    "createComputerPref", "createImagingDevice", "updateImagingDevice", "createSigButDef", "updateSigButDef", "updateProgramProperty", "saveProgramLink",
    "setPrinter", "useSimplePrinterSetup"}
# So many seconds the web server waits for an answer: as long as the Windows app does. All others have 60, and with a file 15 minutes.
LONG = {name: seconds for seconds, names in {
    # Something that is done for all patients, plans or fees at once.
    1800: """changeInsPlansFeeSched changeInsPlansPlanType cleanUpFeeScheds clearExpiredInsVerifies combineCarriers combineEmployers generateAllowedFeeScheds
        hideUnusedFeeScheds hideUnusedInsPlans importCanadianCarriers mergeInsPlans mergeOperatories mergeReferrals movePatientsToClinic movePatientsToProvider
        reassignClaimForm reassignPrimaryProviders rebuildPatientPhoneIndex reformatPhoneNumbers refreshAppointmentDescriptions reorderFeeScheds
        replaceTreatPlanNotes runInsuranceMaintenanceCheck runPatientsMaintenanceCheck runTreatPlansMaintenanceCheck saveFeeSchedGroup saveFees
        saveInsBlueBookRules setAllInsPlans setAllInsSubsAssignBen setFamilyBillingType setPatientStatuses updateOperatoryAppointmentProviders
        upsertElectIDs""",
    600: """calculateClockEventOvertime cleanInvalidCharacters cleanNotesWhiteSpace clearClockEventCalculations clearOldTransactionTexts deleteUnusedEmployees
        getEmailAttachFile importCpts importEhrValueSets listConversionIncomeTransfers mergePatients mergeProviders recalculateDroppedPlanEstimates
        reconcileMedLabs replaceNullTexts runEmailMaintenance startBackup""",
    330: "estimatePostcards orderPostcards",
    300: """getEobAttach getStatementMailingDocument runAccountingMaintenanceCheck runAppointmentsMaintenanceCheck runClaimsMaintenanceCheck
        runClinicalMaintenanceCheck runImagesMaintenanceCheck runLedgerMaintenanceCheck runProceduresMaintenanceCheck runProgramLinksMaintenanceCheck
        runSecurityMaintenanceCheck runSetupMaintenanceCheck runSuppliesMaintenanceCheck runTasksMaintenanceCheck runTimeCardMaintenanceCheck""",
    180: "sendEmailMessage",
    150: "createSpeechDraft",
    120: "createSheets getClearinghouseMailingDocument getDocumentFile getStatementCsv getStatementPdf printClearinghouseMailings",
    100: "settleLegacyClaimSend",
}.items() for name in names.split()}
WHOLE = {"integer": "number", "number": "number", "string": "string", "boolean": "boolean", "null": "null"}


def git(spec, *words):
    return subprocess.run(["git", "-C", spec, *words], capture_output=True, encoding="utf-8", check=True).stdout


class Types:
    def __init__(self, spec, place="Schemas"):
        self.spec = spec
        self.place = place
        self.used = {}

    def at(self, ref):
        node = self.spec
        for step in ref.removeprefix("#/").split("/"):
            node = node[step]
        return node

    def open(self, node):
        return self.at(node["$ref"]) if "$ref" in node else node

    def name(self, ref):
        name = re.sub(r"\W", "_", ref.rsplit("/", 1)[1])
        if name not in self.used:
            self.used[name] = None
            self.used[name] = self.of(self.at(ref))
        return f'{self.place}["{name}"]'

    def of(self, s):
        """The TypeScript of a schema."""
        if not isinstance(s, dict) or not s:
            return "unknown"
        parts = []
        if "$ref" in s:
            parts.append(self.name(s["$ref"]))
        if "const" in s:
            return json.dumps(s["const"])
        if "enum" in s:
            return " | ".join(json.dumps(v) for v in s["enum"])
        parts += [self.of(p) for p in s.get("allOf", [])]
        for choice in ("oneOf", "anyOf"):
            if choice in s:
                parts.append(" | ".join(dict.fromkeys(self.of(p) for p in s[choice])))
        kinds = s.get("type", [])
        kinds = [kinds] if isinstance(kinds, str) else list(kinds)
        if not kinds and ("properties" in s or "additionalProperties" in s):
            kinds = ["object"]
        own = [self.array(s) if k == "array" else self.object(s) if k == "object" else WHOLE[k] for k in kinds]
        if own and not (parts and own == ["Record<string, unknown>"]):
            parts.append(" | ".join(own))
        parts = [p for p in parts if p != "unknown"]
        return " & ".join(f"({p})" if len(parts) > 1 else p for p in parts) or "unknown"

    def array(self, s):
        return f"Array<{self.of(s.get('items', {}))}>"

    def object(self, s):
        more = s.get("additionalProperties")
        if "properties" not in s:
            return f"Record<string, {self.of(more) if isinstance(more, dict) else 'unknown'}>"
        must = set(s.get("required", []))
        return "{ " + "; ".join(f"{key(k)}{'' if k in must else '?'}: {self.of(v)}" for k, v in s["properties"].items()) + " }"


def key(name):
    return name if re.fullmatch(r"[A-Za-z_]\w*", name) else json.dumps(name)


def find(spec, wanted):
    """{operationId: (method, path, operation, parameters)}"""
    found = {}
    for path, item in spec["paths"].items():
        for method in ("get", "post", "put", "patch", "delete"):
            operation = item.get(method)
            if operation and operation["operationId"] in wanted:
                found[operation["operationId"]] = (method.upper(), path, operation, item.get("parameters", []) + operation.get("parameters", []))
    return found


def shape(types, operation_id, operation, parameters):
    fields = []
    opened = [types.open(p) for p in parameters]
    for place, name in (("path", "Path"), ("query", "Query")):
        here = [p for p in opened if p["in"] == place]
        if here:
            must = any(p.get("required") for p in here)
            fields.append(f"{name}{'' if must else '?'}: {{ " + "; ".join(f"{key(p['name'])}{'' if p.get('required') else '?'}: {types.of(p['schema'])}" for p in here) + " }")
    body = types.open(operation["requestBody"]) if "requestBody" in operation else None
    if body:
        kind, content = next(iter(body["content"].items()))
        text = types.of(content["schema"]) if kind == "application/json" else "FormData" if kind == "multipart/form-data" else "Blob"
        if operation_id in AT_THIS_COMPUTER:
            text = f"Omit<{text}, {json.dumps(AT_THIS_COMPUTER[operation_id])}>"
        fields.append(f"Body{'' if body.get('required') else '?'}: {text}")
    answers = []
    for status, answer in operation["responses"].items():
        if status.startswith("2"):
            content = types.open(answer).get("content")
            answers.append("undefined" if not content else types.of(content["application/json"]["schema"]) if "application/json" in content else "Blob")
    fields.append("Answer: " + " | ".join(dict.fromkeys(answers)))
    return "{ " + "; ".join(fields) + " }"


def lists(spec, operation):
    """The file about the lists that the page holds: what a row has, and when the list is old."""
    types = Types(spec, "Shapes")
    rows, events = "", ""
    for entry in operation["x-lists"]:
        row = types.name(f"#/components/schemas/{entry['Row']}")
        for word, type_name in (("Without", "Omit"), ("Fields", "Pick")):
            if word in entry:
                row = f"{type_name}<{row}, {' | '.join(json.dumps(field) for field in entry[word])}>"
        rows += f"  {entry['Name']}: {row};\n"
        events += f"  {entry['Name']}: {json.dumps(entry['Events'])},\n"
    return (
        "interface Shapes {\n" + "".join(f"  {name}: {body};\n" for name, body in sorted(types.used.items())) + "}\n\n"
        "/** A row of each list of `getReferenceData`, with the fields that it has there. */\nexport interface ReferenceRows {\n" + rows + "}\n\n"
        "export type ReferenceListName = keyof ReferenceRows;\n\n"
        "/** Events after which a list may have changed: their types (`provider.*` is a family). */\n"
        "export const LIST_EVENTS: { readonly [Name in ReferenceListName]: readonly string[] } = {\n" + events + "};\n"
    )


def kind(method, operation):
    """Whether it reads, saves, or saves a file that it carries."""
    if method == "GET" or operation.get("x-reads-only"):
        return "read"
    return "file" if "multipart/form-data" in operation.get("requestBody", {}).get("content", {}) else "save"


def wants_version(types, operation, parameters):
    return any(p["in"] == "header" and p["name"].lower() == "if-match" and p.get("required") for p in map(types.open, parameters))


# What of a schema decides whether a request fits. The rest says what something means.
DECIDES = ("type", "enum", "const", "required", "pattern", "minLength", "maxLength", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minItems",
           "maxItems", "uniqueItems", "minProperties", "maxProperties", "readOnly")
FORMATS = ("date", "date-time", "uuid", "duration-hms")


def slim(schema, used):
    """A schema with what decides, and the names of those that it points to."""
    if not isinstance(schema, dict):
        return schema
    out = {k: schema[k] for k in DECIDES if k in schema}
    if schema.get("format") in FORMATS:
        out["format"] = schema["format"]
    if "$ref" in schema:
        name = schema["$ref"].removeprefix("#/components/schemas/")
        used.add(name)
        out["$ref"] = name
    for word in ("allOf", "oneOf", "anyOf"):
        if word in schema:
            out[word] = [slim(part, used) for part in schema[word]]
    if "properties" in schema:
        out["properties"] = {k: slim(v, used) for k, v in schema["properties"].items()}
    for word in ("items", "additionalProperties"):
        if word in schema:
            out[word] = slim(schema[word], used)
    return out


def requests(spec, found):
    """What a request of each operation has to be, for the tests: the schemas once, each operation with what it takes."""
    types, used, operations = Types(spec), set(), {}
    for name, (method, path, operation, parameters) in sorted(found.items()):
        one = {"method": method, "path": path}
        for p in map(types.open, parameters):
            if p["in"] in ("path", "query"):
                one.setdefault("inPath" if p["in"] == "path" else "inQuery", {})[p["name"]] = {**slim(p["schema"], used), **({"must": True} if p.get("required") else {})}
        if "requestBody" in operation:
            body = types.open(operation["requestBody"])
            one["mustHaveBody"] = bool(body.get("required"))
            if "application/json" in body["content"]:
                one["body"] = slim(body["content"]["application/json"]["schema"], used)
            # A file goes as it is, beside JSON or alone.
            if body["content"].keys() - {"application/json"}:
                one["file"] = True
        if name in AT_THIS_COMPUTER:
            one["webServerAdds"] = AT_THIS_COMPUTER[name]
        operations[name] = one
    schemas, left = {}, sorted(used)
    while left:
        name = left.pop()
        if name not in schemas:
            more = set()
            schemas[name] = slim(spec["components"]["schemas"][name], more)
            left += sorted(more - schemas.keys())
    lines = [f'  {json.dumps(n)}: {json.dumps(s, separators=(",", ":"))}' for n, s in sorted(schemas.items())]
    asked = [f'  {json.dumps(n)}: {json.dumps(o, separators=(",", ":"))}' for n, o in operations.items()]
    return '{"schemas": {\n' + ",\n".join(lines) + '\n}, "operations": {\n' + ",\n".join(asked) + "\n}}\n"


def names_a_computer(types, schema, seen=()):
    """Whether a body has a member for a computer's name, at whatever depth."""
    if "$ref" in schema:
        return schema["$ref"] not in seen and names_a_computer(types, types.at(schema["$ref"]), (*seen, schema["$ref"]))
    members = schema.get("properties", {})
    below = [*members.values(), *(part for word in ("allOf", "oneOf", "anyOf") for part in schema.get(word, [])), *([schema["items"]] if "items" in schema else [])]
    return bool(members.keys() & {"ComputerName", "CompName"}) or any(names_a_computer(types, s, seen) for s in below)


def computer_faults(spec, found):
    """A new operation that names a computer gets its line above: else the page could say what it likes, or not ask at all."""
    types = Types(spec)
    for name, (_, _, operation, _) in found.items():
        content = types.open(operation.get("requestBody", {})).get("content", {}).get("application/json", {})
        schema = content.get("schema", {})
        if name in AT_THIS_COMPUTER:
            if AT_THIS_COMPUTER[name] not in (types.open(schema).get("properties") or {}):
                yield f"{name}: its body has no {AT_THIS_COMPUTER[name]}"
        elif name not in ANY_COMPUTER and names_a_computer(types, schema):
            yield f"{name}: its body names a computer; say in AT_THIS_COMPUTER or ANY_COMPUTER which one"


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--spec", default=str(ROOT.parent / "OpenPMS-Dental-API"))
    args.add_argument("--same", action="store_true")
    args.add_argument("--requests")
    args.add_argument("--at")
    args = args.parse_args()
    given = (API / "operations.txt").read_text(encoding="utf-8")
    # When two have added operations at the same time, git keeps the lines of both (.gitattributes), in any order.
    lines = sorted(set(given.split()))
    faults = [f"{name}: the page may not ask this itself" for name in lines if NEVER.match(name)]
    commit = args.at or ((API / "specification.txt").read_text(encoding="utf-8").strip() if args.same else git(args.spec, "rev-parse", "origin/main").strip())
    spec = yaml.load(git(args.spec, "show", f"{commit}:dist/openapi.yaml"), getattr(yaml, "CSafeLoader", yaml.SafeLoader))
    found = find(spec, set(lines))
    if args.requests:
        # Another version: what it doesn't have yet isn't there, and the tests say so where a page asks for it.
        every = {o["operationId"] for item in spec["paths"].values() for o in item.values() if isinstance(o, dict) and "operationId" in o}
        Path(args.requests).write_text(requests(spec, find(spec, every)), encoding="utf-8", newline="\n")
        print(f"{len(every)} operations, from {commit[:8]}; it lacks {', '.join(sorted(set(lines) - every)) or 'none'} of the page's")
        return 0
    faults += [f"{name}: the specification has no such operation" for name in lines if name not in found]
    faults += computer_faults(spec, found)
    faults += [f"{name}: LONG names it, and the specification has no such operation" for name in sorted(LONG.keys() - find(spec, set(LONG)).keys())]
    if faults:
        print("\n".join("FAULT: " + f for f in faults))
        return 1

    if (text := "\n".join(lines) + "\n") != given:
        (API / "operations.txt").write_text(text, encoding="utf-8", newline="\n")

    types = Types(spec)
    head = "// SPDX-License-Identifier: AGPL-3.0-or-later\n// Made by tools/api_types.py from operations.txt and the API's specification. Not changed by hand.\n\n"
    operations = [(name, *found[name][:2], shape(types, name, *found[name][2:])) for name in lines]
    for name in ("SystemEvent", "SystemPosition", "Problem"):
        types.name(f"#/components/schemas/{name}")
    text = head + "/** What the API's specification calls its schemas. */\nexport interface Schemas {\n"
    text += "".join(f"  {name}: {body};\n" for name, body in sorted(types.used.items()))
    text += "}\n\n/** The operations that the page may use. */\nexport interface Operations {\n"
    text += "".join(f"  {name}: {body};\n" for name, _, _, body in operations)
    (API / "types.ts").write_text(text + "}\n", encoding="utf-8", newline="\n")
    text = head + "/** Method and path of each operation. Loaded beside the frame (tables.ts). */\n"
    text += 'import type { Operations } from "./types";\n\n'
    text += "export const PATHS: { readonly [Name in keyof Operations]: readonly [method: string, path: string] } = {\n"
    text += "".join(f"  {name}: {json.dumps([method, path])},\n" for name, method, path, _ in operations) + "};\n"
    (API / "paths.ts").write_text(text, encoding="utf-8", newline="\n")

    text = head + "/** Events that make the answer of an operation old: their types (`patient.*` is a family), and which of them concern it. */\n"
    text += "export const CHANGED_BY: { readonly [name: string]: readonly { readonly Types: readonly string[]; readonly By: string }[] } = {\n"
    for name in lines:
        changed = found[name][2].get("x-changed-by")
        if changed:
            text += f"  {name}: {json.dumps([{'Types': e['Types'], 'By': e['By']} for e in changed['Events']])},\n"
    (API / "changed-by.ts").write_text(text + "};\n", encoding="utf-8", newline="\n")
    text = head + "/** What a save can bring along with its answer (`Openpms-Screen`), as it is afterwards. The API refuses a save that names any other. */\n"
    text += "export const SCREENS: { readonly [name: string]: readonly string[] } = {\n"
    text += "".join(f"  {name}: {json.dumps(screens)},\n" for name in lines if (screens := found[name][2].get("x-screens")))
    (API / "screens.ts").write_text(text + "};\n", encoding="utf-8", newline="\n")
    wanted = [name for name in lines if wants_version(types, *found[name][2:])]
    text = head + "/** What the API takes only with the version of the record (`If-Match`). Only for tests and tools/check_versions.py: nothing of it goes into the page. */\n"
    text += 'import type { Operations } from "./types";\n\nexport const WANTS_VERSION: readonly (keyof Operations)[] = [\n'
    (API / "wants-version.ts").write_text(text + "".join(f"  {json.dumps(name)},\n" for name in wanted) + "];\n", encoding="utf-8", newline="\n")
    (API / "requests.json").write_text(requests(spec, found), encoding="utf-8", newline="\n")
    (API / "lists.ts").write_text(head + lists(spec, find(spec, {"getReferenceData"})["getReferenceData"][2]), encoding="utf-8", newline="\n")
    rows = ([method, path, name, kind(method, found[name][2]), AT_THIS_COMPUTER.get(name, ""), str(LONG.get(name, ""))] for name, method, path, _ in operations)
    (ROOT / "crates/web-server/operations.tsv").write_text("".join("\t".join(row).rstrip("\t") + "\n" for row in rows), encoding="utf-8", newline="\n")
    (API / "specification.txt").write_text(commit + "\n", encoding="utf-8", newline="\n")
    print(f"{len(lines)} operations, {len(types.used)} shapes, from {commit[:8]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
