// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of a text that has no room in its field, by what it is. After SheetTextFit of the Windows app. The web server has the same rule
// (crates/web-server/src/papers/filled/whole.rs), and crates/web-server/src/papers/filled/whole.json holds both together.
import type { Schemas } from "../../api/types";
import type { Whole } from "./measure";
import table from "./names.json";

type Field = Schemas["SheetField"];

/** No text is set smaller than this to make it fit, above all nothing that is prescribed, as it is taken as it is read. In points. */
const least = 8;
/** The same for names and addresses. */
const leastNames = 6;
/** What of a prescription is the patient's, the prescriber's and the practice's. */
const names = ["pat.", "patient.", "prov.", "clinic.", "practice."];
/** So many letters of a text without a name say which one it is. */
const quoted = 40;
/** A label without it can't arrive, so it isn't printed, whatever somebody agrees to. */
export const labelCity = "the city line of the label";

const isLabel = (kind: string | undefined): boolean =>
  kind === "LabelPatient" || kind === "LabelCarrier" || kind === "LabelReferral";
const isPrescription = (kind: string | undefined): boolean =>
  kind === "Rx" || kind === "RxMulti" || kind === "RxInstruction";

/**
 * The table that the web server has too, and the Windows app: which fields are names and addresses, and how the staff call them. The fields' names are in small
 * letters, without the number of a prescription at their end.
 */
const addresses = new Set(table.Addresses);
const suffixes = new Set(table.Suffixes);
const titles = new Set(table.Titles);
const words: Readonly<Record<string, string>> = table.Words;
const bareOf = ({ FieldName = "" }: Field): string => FieldName.replace(/[1-6]+$/, "").toLowerCase();

/** A word as the table has it. */
const plain = (word: string): string => word.replace(/[.,]/g, "").trim().toLowerCase();

/** A fixed text in a field for one line, such as "Patient: [nameFL]". */
const isOneLine = ({ FieldType, Height = 0, FontSize = 0 }: Field): boolean =>
  FieldType === "StaticText" && Height < 3 * FontSize;

/**
 * Whether a fixed text holds a name or an address. Once it is filled nobody sees the layout's `[nameFL]` in it: so a label's address of several lines, and in a field for one
 * line the patient's last name or a state with its ZIP. "Instructions:" has neither.
 */
function holdsAddress(field: Field, kind: string | undefined, lastName: string): boolean {
  const { FieldValue = "" } = field;
  if (isLabel(kind) && FieldValue.trim().includes("\n")) return true;
  const last = lastName.trim();
  return isOneLine(field) && ((last !== "" && FieldValue.includes(last)) || /(^|\s)[A-Z]{2}\s+\d{5}/.test(FieldValue));
}

function kindOf(field: Field, kind: string | undefined, lastName: string): NonNullable<Whole["is"]> {
  const { FieldType, FieldName = "" } = field;
  if (FieldType === "OutputText") {
    const isAddress = isPrescription(kind)
      ? names.some((name) => FieldName.startsWith(name))
      : addresses.has(bareOf(field));
    return isAddress ? "Address" : "Filled";
  }
  if (FieldType !== "StaticText") return "Typed";
  return !isPrescription(kind) && holdsAddress(field, kind, lastName) ? "Address" : "Fixed";
}

/** The city line of a label, or a fixed text that has all lines of its address. */
function hasCity({ FieldType, FieldName = "", FieldValue = "" }: Field, kind: string | undefined): boolean {
  if (!isLabel(kind)) return false;
  if (FieldType === "OutputText") return FieldName.toLowerCase() === "citystatezip";
  return FieldType === "StaticText" && FieldValue.trim().includes("\n");
}

/**
 * On a prescription, what is prescribed may not be left out: there is no paper then. Of a long name or address somebody is asked, as on any other sheet: nobody
 * can shorten it, and the patient needs the prescription. `drug`: which of several prescriptions the field belongs to, by its drug. `lastName`: the
 * patient's, once a text has no room.
 */
export function wholeOf(field: Field, kind: string | undefined, drug?: string, lastName = ""): Whole {
  const is = kindOf(field, kind, lastName);
  const isCity = hasCity(field, kind);
  return {
    name: isCity ? labelCity : nameOf(field, kind, drug),
    smallest: field.FieldType === "ComboBox" ? null : is === "Address" ? leastNames : least,
    refuses: (isPrescription(kind) && is !== "Address") || isCity,
    is,
    tails: isPrescription(kind),
    needsShortest: isLabel(kind) || kind === "LabSlip",
  };
}

/** For each field of a sheet for several prescriptions the drug that it belongs to. Nothing where there is only one. */
export function drugsOf(fields: readonly Field[], kind: string | undefined): readonly (string | undefined)[] {
  const endOf = ({ FieldName = "" }: Field) => /[2-6]$/.exec(FieldName)?.[0];
  return fields.map((field) => {
    const drug = fields.find(
      (one) => one.FieldType === "OutputText" && one.FieldName?.startsWith("Drug") && endOf(one) === endOf(field),
    );
    return (kind === "RxMulti" && drug?.FieldValue?.trim()) || undefined;
  });
}

/**
 * Which prescription each field of a sheet belongs to: by the number at the end of a filled field's name (`Sig2`), and everything else, such as lines and headings, to
 * the one whose filled fields it stands in or nearest to. Nothing for any other kind of sheet.
 */
export function roomsOf(fields: readonly Schemas["SheetField"][], kind: string | undefined): readonly number[] {
  if (kind === "Rx") return fields.map(() => 0);
  if (kind !== "RxMulti") return [];
  const numberOf = ({ FieldType, FieldName = "" }: Schemas["SheetField"]) =>
    FieldType === "OutputText" ? Number(/[2-6]$/.exec(FieldName)?.[0] ?? 1) - 1 : null;
  const placeOf = ({ XPos = 0, YPos = 0, Width = 0, Height = 0 }: Schemas["SheetField"]) =>
    [XPos, XPos + Width, YPos, YPos + Height] as const;
  // Left and right edge, top and foot of what is filled for each.
  const edges = new Map<number, readonly [number, number, number, number]>();
  for (const field of fields) {
    const number = numberOf(field);
    if (number === null) continue;
    const own = placeOf(field);
    const so = edges.get(number) ?? own;
    edges.set(number, [
      Math.min(so[0], own[0]),
      Math.max(so[1], own[1]),
      Math.min(so[2], own[2]),
      Math.max(so[3], own[3]),
    ]);
  }
  const inOrder = [...edges].toSorted(([one], [other]) => one - other);
  const nearest = (field: Schemas["SheetField"]) => {
    const [from, to, above, below] = placeOf(field);
    // Twice the middle, as the web server counts it.
    const [x, y] = [from + to, above + below];
    let found = { number: 0, far: Number.POSITIVE_INFINITY };
    for (const [number, [left, right, top, foot]] of inOrder) {
      const far = Math.max(2 * left - x, x - 2 * right, 0) ** 2 + Math.max(2 * top - y, y - 2 * foot, 0) ** 2;
      if (far < found.far) found = { number, far };
    }
    return found.number;
  };
  return fields.map((field) => numberOf(field) ?? nearest(field));
}

/**
 * The places of a sheet for several prescriptions that are used: those with a drug, or with the word that the API writes into an empty one. In any other place
 * nothing is drawn. Somebody could write above a signature line that stands there alone.
 */
export const usedRooms = (fields: readonly Schemas["SheetField"][], rooms: readonly number[]): ReadonlySet<number> =>
  new Set(
    rooms.filter((_, at) => {
      const { FieldType, FieldName = "", FieldValue = "" } = fields[at] ?? {};
      return FieldType === "OutputText" && /^Drug\d*$/.test(FieldName) && FieldValue.trim() !== "";
    }),
  );

/**
 * As the staff say it: a prescription's by what it holds, others by the table that the web server has too, or their name in the setup, and one without a name by how
 * its text begins.
 */
function nameOf(field: Field, kind = "", drug?: string): string {
  const { FieldType, FieldName = "", FieldValue = "", ReportableName, UiLabelMobile } = field;
  const bare = bareOf(field);
  if (FieldType === "OutputText" && isPrescription(kind)) {
    // Of several on one sheet, which one.
    const of = drug ? ` of ${drug}` : "";
    if (bare === "sig") return `the directions${of}`;
    if (bare === "disp") return `the quantity${of}`;
    if (bare === "drug") return ["the drug", drug].filter(Boolean).join(" ");
  }
  if (FieldType !== "StaticText") {
    const given = [ReportableName, UiLabelMobile].find((name) => name?.trim());
    if (given) return given;
    if (FieldName && FieldName !== "misc") return words[`${kind.toLowerCase()}:${bare}`] ?? words[bare] ?? FieldName;
  }
  const letters = [
    ...(FieldValue.split(";")[0] ?? "")
      .split(/[\r\n\t ]+/)
      .filter(Boolean)
      .join(" "),
  ];
  return `“${letters.slice(0, quoted).join("")}${letters.length > quoted ? "…" : ""}”`;
}

/** Whether a field can have a person's name in it that the API has filled. */
export const isName = (field: Field): boolean =>
  (field.FieldType === "OutputText" && /name/i.test(field.FieldName ?? "")) || isOneLine(field);

/**
 * What stands on a paper, once somebody has agreed that texts are cut, in place of a name that has no room: each shorter than the one before, and never
 * without the first name. `lastName`: the patient's, empty if the sheet has no patient. Nothing for what is no person's name.
 */
export function shorterOf(field: Field, lastName: string): readonly string[] {
  const { FieldValue: text = "" } = field;
  const last = lastName.trim();
  if (isOneLine(field)) {
    // "Patient: Maria Muster"
    const at = last ? text.lastIndexOf(last) : -1;
    if (at < 0) return [];
    const colon = text.slice(0, at).lastIndexOf(": ");
    const from = colon < 0 ? 0 : colon + 2;
    return shorterNames(text.slice(from), last).map((name) => text.slice(0, from) + name);
  }
  if (!isName(field)) return [];
  if (last && text.includes(last)) return shorterNames(text, last);
  // A doctor's, by the title. A practice or an insurance company has no last name.
  const isPerson = text
    .split(",")
    .slice(1)
    .some((title) => titles.has(plain(title)));
  return isPerson ? shorterNames(text, lastOf(text)) : [];
}

const isSuffix = (word: string): boolean => suffixes.has(plain(word));

/** The last name where nobody has said it: before a comma with titles the last word that isn't "Jr", with the small ones before it ("van der Berg"). */
function lastOf(name: string): string {
  const all = (name.split(",")[0] ?? "").split(/\s+/).filter(Boolean);
  while (all.length > 1 && isSuffix(all.at(-1) ?? "")) all.pop();
  let from = Math.max(0, all.length - 1);
  while (from > 0 && /^\p{Ll}/u.test(all[from - 1] ?? "")) from--;
  return all.slice(from).join(" ");
}

const givenIn = (text: string): readonly string[] =>
  text
    .split(/\s+/)
    .filter((word) => word && !/^['"(]/.test(word))
    .map((word) => word.replace(/^,+|,+$/g, ""));

/**
 * What a name becomes where it has no room: without the preferred name, without titles and middle names, and with the first name's initial, never less. "Jr" stays
 * with the last name. Nothing if this last name isn't in it.
 */
export function shorterNames(name: string, lastName: string): readonly string[] {
  const only = lastName.trim();
  const at = only ? name.lastIndexOf(only) : -1;
  if (at < 0) return [];
  const before = name.slice(0, at);
  const rest = name.slice(at + only.length);
  // " Jr" or ", Jr." belongs to the last name.
  const suffix = /^[ ,]*[^ ,]*/.exec(rest)?.[0] ?? "";
  const last = isSuffix(suffix) ? only + suffix : only;
  const behind = name.slice(at + last.length);
  // "Muster, Maria"
  const isTurned = before.trim() === "";
  if (/[\p{L}\p{N}]$/u.test(before) || (isTurned && !behind.startsWith(","))) return [];
  const all = givenIn(isTurned ? behind.slice(1) : before);
  // "Muster, DDS" has no first name.
  const given = isTurned ? all.filter((word) => !isSuffix(word) && !titles.has(plain(word))) : all;
  // "Dr." is a title, and "Q" or "Q." is no first name if there is another one.
  const first = given.find((word) => !word.endsWith(".") && [...word].length > 1) ?? given.at(-1);
  if (!first) return [];
  const [letter] = first;
  const turned = (words: string) => [`${last}, ${words}`, ...all.filter(isSuffix)].join(" ");
  const names = isTurned
    ? [turned(given.join(" ")), turned(first), turned(`${letter}.`)]
    : [`${given.join(" ")} ${last}${behind}`, `${first} ${last}`, `${letter}. ${last}`];
  return [...new Set(names)].filter((one) => one !== name);
}
