// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of a text that has no room in its field, by what it is. After SheetTextFit of the Windows app. The web server has the same rule
// (crates/web-server/src/papers/filled/whole.rs), and crates/web-server/src/papers/filled/whole.json holds both together.
import type { Schemas } from "../../api/types";
import type { Whole } from "./measure";
import table from "./names.json";

type Field = Schemas["SheetField"];
/** Of `getPatient`. Empty: there is no patient. */
export type Person = Partial<Pick<Schemas["Patient"], "FName" | "MiddleI" | "LName">>;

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
/** Without one of these whole there is no paper that a patient signs. */
const lastNames = new Set(table.LastNames);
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
  const isPrescribed = isPrescription(kind);
  if (!isPrescribed && (FieldType === "OutputText" || FieldType === "InputField") && addresses.has(bareOf(field)))
    return "Address";
  if (FieldType === "OutputText")
    return isPrescribed && names.some((name) => FieldName.startsWith(name)) ? "Address" : "Filled";
  if (FieldType !== "StaticText") return "Typed";
  return !isPrescribed && holdsAddress(field, kind, lastName) ? "Address" : "Fixed";
}

/** The city line of a label, or a fixed text that has all lines of its address. */
function hasCity({ FieldType, FieldName = "", FieldValue = "" }: Field, kind: string | undefined): boolean {
  if (!isLabel(kind)) return false;
  if (FieldType === "OutputText") return FieldName.toLowerCase() === "citystatezip";
  return FieldType === "StaticText" && FieldValue.trim().includes("\n");
}

/** Which of several prescriptions a filled field belongs to, by the number at the end of its name: none is the first, and 1 or more than 6 are no number. */
function partOf({ FieldType, FieldName = "" }: Field): Whole["part"] {
  const [, name = "", number = ""] = /^(.*?)(\d?)$/.exec(FieldName) ?? [];
  const place = number === "" ? 1 : Number(number);
  const isNone = FieldType !== "OutputText" || !FieldName || (number !== "" && (place < 2 || place > 6));
  return isNone ? undefined : { place, isDrug: name === "Drug" };
}

/** What else is known of a field. */
export interface About {
  /** Which of several prescriptions it belongs to, by its drug. */
  drug?: string | undefined;
  /** Who the patient is, once a text has no room and that was looked up. */
  person?: Person | undefined;
  /** Its sheet has a box for the patient's signature. */
  isToSign?: boolean;
}

/**
 * On a prescription, what is prescribed may not be left out: there is no paper then. Of a long name or address somebody is asked, as on any other sheet: nobody
 * can shorten it, and the patient needs the prescription.
 */
export function wholeOf(field: Field, kind: string | undefined, { drug, person, isToSign = false }: About = {}): Whole {
  const last = person?.LName?.trim() ?? "";
  const is = kindOf(field, kind, last);
  const isCity = hasCity(field, kind);
  // On a paper that is signed half a last name is another person's.
  const isLastName = isToSign && is === "Address" && lastNames.has(bareOf(field));
  return {
    name: isCity ? labelCity : nameOf(field, kind, drug),
    smallest: field.FieldType === "ComboBox" ? null : is === "Address" ? leastNames : least,
    refuses: (isPrescription(kind) && is !== "Address") || isCity || isLastName,
    is,
    part: kind === "RxMulti" ? partOf(field) : undefined,
    tails: isPrescription(kind),
    needsShortest: person !== undefined && (isLabel(kind) || kind === "LabSlip") && isOfPerson(field, last),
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
    const what = bare.replace(/^rxpat\./, "");
    if (what === "sig") return `the directions${of}`;
    if (what === "disp") return `the quantity${of}`;
    if (what === "drug") return ["the drug", drug].filter(Boolean).join(" ");
  }
  if (FieldType !== "StaticText") {
    const known = words[`${kind.toLowerCase()}:${bare}`] ?? words[bare];
    if (known) return known;
    const given = [ReportableName, UiLabelMobile].find((name) => name?.trim());
    if (given) return given;
    if (FieldName && FieldName !== "misc") return FieldName;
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

/** Whether a person's name stands in it. An insurance company or a laboratory is none. */
const isOfPerson = (field: Field, last: string): boolean =>
  (isOneLine(field) && last !== "" && (field.FieldValue ?? "").includes(last)) ||
  (field.FieldType === "OutputText" && /namefl|namelf|nameformal|flname|provname/.test(bareOf(field)));

/**
 * What stands on a paper, once somebody has agreed that texts are cut, in place of a name that has no room: each shorter than the one before, and never without the
 * first name. Nothing for a name that isn't known to be this person's. The work of a laboratory slip is made for one patient, and "M. Muster" can be two: there the
 * first name stays whole.
 */
export function shorterOf(field: Field, person: Person, kind: string | undefined): readonly string[] {
  const { FieldValue: text = "" } = field;
  const last = person.LName?.trim() ?? "";
  const isSlip = kind === "LabSlip";
  if (isOneLine(field)) {
    // "Patient: Maria Muster"
    const at = last ? text.lastIndexOf(last) : -1;
    if (at < 0) return [];
    const colon = text.slice(0, at).lastIndexOf(": ");
    const from = colon < 0 ? 0 : colon + 2;
    return shorterNames(text.slice(from), person, isSlip).map((name) => text.slice(0, from) + name);
  }
  return isOfPerson(field, last) ? shorterNames(text, person, isSlip) : [];
}

const isSuffix = (word: string): boolean => suffixes.has(plain(word));
const wordsOf = (text: string): readonly string[] => text.split(/\s+/).filter(Boolean);

/** The words of a given name without the preferred one, which stands in quotes. */
function givenIn(text: string): readonly string[] {
  let isInside = false;
  return wordsOf(text).flatMap((word) => {
    const begins = /^['"(]/.test(word);
    const isOwn = !isInside && !begins;
    isInside = (isInside || begins) && !/['")],*$/.test(word);
    return isOwn ? [word.replace(/^,+|,+$/g, "")] : [];
  });
}

/**
 * What a name becomes where it has no room: without the preferred name; the first and the last name; and unless `isFirstWhole`, the last name with the first one's
 * initial. "Jr" stays with the last name. Nothing if the name is another person's or has more in it than this one's: "Mary Ann Lee" isn't Ann Lee.
 */
function shorterNames(name: string, { FName = "", MiddleI = "", LName = "" }: Person, isFirstWhole: boolean) {
  const only = LName.trim();
  const firstNames = wordsOf(FName);
  const at = only && firstNames.length > 0 ? name.lastIndexOf(only) : -1;
  const before = name.slice(0, Math.max(0, at));
  if (at < 0 || /[\p{L}\p{N}]$/u.test(before)) return [];
  const rest = name.slice(at + only.length);
  // " Jr" or ", Jr." belongs to the last name.
  const suffix = /^[ ,]*[^ ,]*/.exec(rest)?.[0] ?? "";
  const last = isSuffix(suffix) ? only + suffix : only;
  const behind = name.slice(at + last.length);
  // "Muster, Maria"
  const isTurned = before.trim() === "";
  if (!behind.startsWith(",") && (isTurned || behind.trim() !== "")) return [];
  const all = givenIn(isTurned ? behind.slice(1) : before);
  const given = isTurned ? all.filter((word) => !isSuffix(word)) : all;
  const begin = given.findIndex((word) => !titles.has(plain(word)));
  const own = begin < 0 ? [] : given.slice(begin);
  if (!firstNames.every((word, at) => plain(word) === plain(own[at] ?? ""))) return [];
  const first = own.slice(0, firstNames.length).join(" ");
  const middle = own.slice(firstNames.length).map(plain);
  const known = wordsOf(MiddleI).map(plain);
  const isMiddle = middle.every((word, at) => word === known[at] || word === [...(known[at] ?? "")][0]);
  if (middle.length > 0 && (middle.length !== known.length || !isMiddle)) return [];
  const form = (words: string, end = "") =>
    isTurned ? [`${last}, ${words}`, ...all.filter(isSuffix)].join(" ") : `${words} ${last}${end}`;
  const names = [form(given.join(" "), behind), form(first), ...(isFirstWhole ? [] : [form(`${[...first][0]}.`)])];
  return [...new Set(names)].filter((one) => one !== name);
}
