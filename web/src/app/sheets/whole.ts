// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of a text that has no room in its field, by what it is. After SheetTextFit of the Windows app. The web server has the same rule
// (crates/web-server/src/papers/filled/whole.rs), and crates/web-server/src/papers/filled/whole.json holds both together.
import type { Schemas } from "../../api/types";
import type { Whole } from "./measure";

/** What is prescribed is never set smaller than this to make it fit, as it is taken as it is read. In points. */
const leastPrescribed = 8;
/** The same for the names and addresses of the patient, the prescriber and the practice. */
const leastNames = 6;
const names = ["pat.", "patient.", "prov.", "clinic.", "practice."];
/** So many letters of a text without a name say which one it is. */
const quoted = 40;

const isPrescription = (kind: string | undefined): boolean =>
  kind === "Rx" || kind === "RxMulti" || kind === "RxInstruction";

/**
 * On a prescription, what is prescribed may not be left out: there is no paper then. Of a long name or address somebody is asked, as on any other sheet:
 * nobody can shorten it, and the patient needs the prescription.
 */
export function wholeOf(field: Schemas["SheetField"], kind: string | undefined): Whole {
  const isPrescribed = isPrescription(kind);
  const isName = field.FieldType === "OutputText" && names.some((name) => field.FieldName?.startsWith(name));
  return {
    name: nameOf(field),
    smallest: isPrescribed && field.FieldType !== "ComboBox" ? (isName ? leastNames : leastPrescribed) : null,
    refuses: isPrescribed && !isName,
    tails: isPrescribed,
  };
}

const known = new Map([
  ["Sig", "Directions (Sig)"],
  ["Drug", "Drug"],
  ["Disp", "Quantity (Disp)"],
]);

/** As the staff know it: a prescription's by what it holds, others by their name in the setup, and one without a name by how its text begins. */
function nameOf({ FieldType, FieldName = "", FieldValue = "", ReportableName, UiLabelMobile }: Schemas["SheetField"]) {
  const prescribed = known.get(FieldName.replace(/[1-6]+$/, ""));
  // Sig2 is of the second prescription on the page.
  if (FieldType === "OutputText" && prescribed)
    return [prescribed, /\d$/.exec(FieldName)?.[0]].filter(Boolean).join(" ");
  if (FieldType !== "StaticText") {
    const named = [ReportableName, UiLabelMobile].find((name) => name?.trim());
    if (named) return named;
    if (FieldName && FieldName !== "misc") return FieldName;
  }
  const words = [
    ...(FieldValue.split(";")[0] ?? "")
      .split(/[\r\n\t ]+/)
      .filter(Boolean)
      .join(" "),
  ];
  return `“${words.slice(0, quoted).join("")}${words.length > quoted ? "…" : ""}”`;
}

/** Whether a field is a person's name that the API has filled. */
export const isName = ({ FieldType, FieldName }: Schemas["SheetField"]): boolean =>
  FieldType === "OutputText" && /name/i.test(FieldName ?? "");

/**
 * What a name becomes where it has no room, each shorter than the one before: without the preferred name, with initials, with the first one only, and the last name
 * alone. Nothing if this last name isn't in it or stands at its beginning, as then it isn't what is cut.
 */
export function shorterNames(name: string, lastName: string): readonly string[] {
  const last = lastName.trim();
  const at = last ? name.lastIndexOf(last) : -1;
  const before = name.slice(0, Math.max(0, at));
  if (!before.trim() || /[\p{L}\p{N}]$/u.test(before)) return [];
  const given = before.split(/\s+/).filter((word) => word && !/^['"(]/.test(word));
  // "Dr." and "Q" are as short as they can be.
  const initial = (word: string) => {
    const [first, ...more] = word;
    return more.length > 0 && !word.endsWith(".") ? `${first}.` : word;
  };
  const first = given.find((word) => !word.endsWith("."));
  const all = [given.join(" "), given.map(initial).join(" "), first ? initial(first) : "", ""];
  const names = [...all.map((one) => `${one} ${name.slice(at)}`.trim()), last];
  return [...new Set(names)].filter((one) => one !== name);
}
