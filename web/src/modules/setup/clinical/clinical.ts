// SPDX-License-Identifier: AGPL-3.0-or-later
// What the lists of problems, medications and allergies can't be saved with, and the file of medications that other practices can read.
import type { Operations, Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

// ---- Problems -----------------------------------------------------------------------------------------------------------------------------

export type Problem = ListRows["DiseaseDefs"];
export type ProblemDraft = Pick<Problem, "DiseaseName" | "ICD9Code" | "Icd10Code" | "SnomedCode" | "IsHidden">;

const codes = [
  ["ICD9Code", "ICD-9 code"],
  ["Icd10Code", "ICD-10 code"],
  ["SnomedCode", "SNOMED CT code"],
] as const;

/** A code that is new here must be no other problem's. One that was there twice before may stay. */
export function problemFault(draft: ProblemDraft, row: Problem | undefined, all: readonly Problem[]): string | null {
  if (!draft.DiseaseName.trim()) return "Not allowed to create a problem without a description.";
  for (const [name, words] of codes) {
    const code = draft[name];
    if (!code || code === row?.[name]) continue;
    const other = all.find((one) => one.DiseaseDefNum !== row?.DiseaseDefNum && one[name] === code);
    if (other) return `${words} already exists in the problems list: ${other.DiseaseName}.`;
  }
  return null;
}

const byText = new Intl.Collator("en", { sensitivity: "base", numeric: true });
export const byName = (all: readonly Problem[]): readonly Problem[] =>
  all.toSorted((one, other) => byText.compare(one.DiseaseName, other.DiseaseName));

/** The same problems in the order of these keys. */
export const inThisOrder = <Row extends { DiseaseDefNum?: number }>(rows: readonly Row[], keys: readonly number[]) => {
  const at = new Map(keys.map((key, place) => [key, place]));
  const placeOf = (row: Row) => at.get(row.DiseaseDefNum ?? 0) ?? keys.length;
  return rows.toSorted((one, other) => placeOf(one) - placeOf(other));
};

/** A problem as the whole list is saved. With any other member of it, as its place, the server refuses the list: the place is where the row stands. */
export const inList = ({
  DiseaseDefNum,
  DiseaseName = "",
  IsHidden = false,
  ICD9Code = "",
  SnomedCode = "",
  Icd10Code = "",
}: Schemas["DiseaseDef"]): Schemas["DiseaseDefListItem"] => ({
  DiseaseDefNum: DiseaseDefNum ?? null,
  DiseaseName,
  IsHidden,
  ICD9Code,
  SnomedCode,
  Icd10Code,
});

// ---- Medications --------------------------------------------------------------------------------------------------------------------------

export type Medication = ListRows["Medications"];

/** One without a generic is its own. */
export const isGeneric = ({ MedicationNum, GenericNum }: Medication): boolean =>
  !GenericNum || GenericNum === MedicationNum;
export const brandsOf = (one: Medication, all: readonly Medication[]): readonly Medication[] =>
  all.filter(
    ({ GenericNum, MedicationNum }) => GenericNum === one.MedicationNum && MedicationNum !== one.MedicationNum,
  );

/** Each typed word in the name or in that of its generic, or the beginning of its RxNorm code. */
export function fitsMedication(one: Medication, generic: string, typed: string): boolean {
  const text = typed.trim();
  if (/^\d+$/.test(text) && one.RxCui && String(one.RxCui).startsWith(text)) return true;
  const shown = `${one.MedName} ${generic}`.toLowerCase();
  return text
    .toLowerCase()
    .split(/[\s,]+/)
    .every((word) => shown.includes(word));
}

/** A row of the file, in the words of the Windows app. */
interface FileRow {
  MedName: string;
  GenericName: string;
  Notes: string;
  RxCui: number;
  IsHidden?: boolean;
}

export function medicationsFile(all: readonly Medication[]): string {
  const names = new Map(all.map((one) => [one.MedicationNum, one.MedName]));
  const rows = all.map(
    (one): FileRow => ({
      MedName: one.MedName,
      GenericName: names.get(one.GenericNum ?? 0) ?? one.MedName,
      Notes: one.Notes,
      RxCui: one.RxCui ?? 0,
      IsHidden: one.IsHidden,
    }),
  );
  return JSON.stringify(rows, null, 2);
}

type ImportRow = Operations["importMedications"]["Body"]["Rows"][number];
export const wrongFile = "Invalid formatting detected in file.";

/**
 * The medications of a file: of this app and of the Windows app, or older ones with name, generic, notes and code between tabs. Generics come
 * before their brands. Nothing where the file is none of them.
 */
export function readMedications(text: string): readonly ImportRow[] | null {
  const plain = text.replace(/^\uFEFF/, "");
  if (!plain.trim()) return [];
  const rows = readJson(plain) ?? readTabs(plain);
  if (!rows) return null;
  const isOwn = ({ MedName, GenericName }: ImportRow) =>
    !GenericName || GenericName.toLowerCase() === MedName.toLowerCase();
  return [...rows.filter(isOwn), ...rows.filter((row) => !isOwn(row))];
}

const toRow = (name: unknown, generic: unknown, notes: unknown, code: unknown): ImportRow | null => {
  const word = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const MedName = word(name);
  if (!MedName) return null;
  const RxCui = Number(code) || 0;
  return {
    MedName,
    ...(word(generic) && { GenericName: word(generic) }),
    ...(word(notes) && { Notes: word(notes) }),
    ...(Number.isInteger(RxCui) && RxCui > 0 && { RxCui }),
  };
};
const whole = (rows: readonly (ImportRow | null)[]): readonly ImportRow[] | null =>
  rows.every((row) => row !== null) ? rows : null;

function readJson(text: string): readonly ImportRow[] | null {
  try {
    const found: unknown = JSON.parse(text);
    if (!Array.isArray(found)) return null;
    return whole(
      found.map((row: Partial<FileRow> | null) => toRow(row?.MedName, row?.GenericName, row?.Notes, row?.RxCui)),
    );
  } catch {
    return null;
  }
}
function readTabs(text: string): readonly ImportRow[] | null {
  const lines = text.split(/\r\n|\r|\n/).filter((line) => line.trim());
  return whole(
    lines.map((line) => {
      const cells = line.split("\t");
      return cells.length === 4 ? toRow(cells[0], cells[1], cells[2], cells[3]) : null;
    }),
  );
}

// ---- Allergies ----------------------------------------------------------------------------------------------------------------------------

export type Allergy = Required<Schemas["AllergyDef"]>;
export type AllergyDraft = Pick<Allergy, "Description" | "SnomedType" | "MedicationNum" | "UniiCode" | "IsHidden">;

export const allergyTypes: readonly { value: Schemas["SnomedAllergy"]; text: string }[] = [
  { value: "None", text: "None" },
  { value: "AllergyToSubstance", text: "Allergy to substance" },
  { value: "DrugAllergy", text: "Drug allergy" },
  { value: "DrugIntolerance", text: "Drug intolerance" },
  { value: "FoodAllergy", text: "Food allergy" },
  { value: "FoodIntolerance", text: "Food intolerance" },
  { value: "AdverseReactions", text: "Adverse reactions" },
  { value: "AdverseReactionsToDrug", text: "Adverse reactions to drug" },
  { value: "AdverseReactionsToFood", text: "Adverse reactions to food" },
  { value: "AdverseReactionsToSubstance", text: "Adverse reactions to substance" },
];

export function allergyFault({ Description, MedicationNum, UniiCode }: AllergyDraft): string | null {
  if (!Description.trim()) return "Description cannot be blank.";
  if (!UniiCode) return null;
  if (MedicationNum) return "Only one code is allowed for each allergy: a medication, or a UNII code.";
  const wrong = UniiCode.replace(/[A-Z0-9]/g, "");
  if (wrong) return `UNII code has invalid characters: ${wrong}`;
  return UniiCode.length === 10 ? null : "UNII code must be 10 characters in length.";
}

/** How RxNorm is searched, as Medications does it at first: without a number in the search, names with a strength stay away (Ignore Numbers). */
export const rxNormAsked = (Search: string): { SearchBy?: "Words"; HasMmslCode?: false; HasDigits?: false } =>
  Search ? { SearchBy: "Words", HasMmslCode: false, ...(!/\d/.test(Search) && { HasDigits: false }) } : {};
