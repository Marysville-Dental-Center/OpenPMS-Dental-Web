// SPDX-License-Identifier: AGPL-3.0-or-later
// Which layout is the usual one (FormSheetDefDefaults.cs): for the whole practice, and for three of them also by clinic.
import type { Operations } from "../../../api/types";
import { type Lists, prefOf } from "../../../app/lists";
import { inOrder, type Kind, nameOf } from "./sheets";

export interface Usual {
  name: string;
  label: string;
  kind: Kind;
  byClinic?: true;
}
export const usuals: readonly Usual[] = [
  { name: "SheetsDefaultStatement", label: "Statements", kind: "Statement" },
  { name: "SheetsDefaultInvoice", label: "Invoices", kind: "Statement" },
  { name: "SheetsDefaultReceipt", label: "Receipts", kind: "Statement" },
  { name: "SheetsDefaultLimited", label: "Limited statements", kind: "Statement" },
  { name: "LabelPatientDefaultSheetDefNum", label: "Patient's label", kind: "LabelPatient" },
  { name: "SheetsDefaultRx", label: "Prescriptions", kind: "Rx", byClinic: true },
  { name: "SheetsDefaultTreatmentPlan", label: "Treatment plans", kind: "TreatmentPlan", byClinic: true },
  { name: "SheetsDefaultChartModule", label: "Chart in the Windows app", kind: "ChartModule", byClinic: true },
];
export const listsOfUsual = ["Prefs", "ClinicPrefs", "Clinics", "SheetDefs"] as const;
type Read = Lists<(typeof listsOfUsual)[number]>;

/** As they stood when somebody began to choose: what others change meanwhile isn't overwritten without a word. */
export interface Stored {
  practice: Readonly<Record<string, string | null>>;
  clinics: Readonly<Record<number, Readonly<Record<string, string>>>>;
}
export function storedOf({ Prefs, ClinicPrefs }: Pick<Read, "Prefs" | "ClinicPrefs">): Stored {
  const clinics: Record<number, Record<string, string>> = {};
  for (const { ClinicNum, PrefName, ValueString } of ClinicPrefs)
    if (ClinicNum !== null && usuals.some(({ name, byClinic }) => byClinic && name === PrefName))
      clinics[ClinicNum] = { ...clinics[ClinicNum], [PrefName]: ValueString };
  const rowOf = (name: string) => (Prefs.some(({ PrefName }) => PrefName === name) ? prefOf(Prefs, name) : null);
  return { practice: Object.fromEntries(usuals.map(({ name }) => [name, rowOf(name)])), clinics };
}

/** Of the practice (0) or of a clinic: numbers of layouts. 0 is the built-in one; `null`, of a clinic alone, what the practice has. */
export type Chosen = Readonly<Record<number, Readonly<Record<string, number | null>>>>;
const numberIn = (value: string | null | undefined): number => Number(value) || 0;
export const practiceHas = (stored: Stored, chosen: Chosen, name: string): number =>
  chosen[0]?.[name] ?? numberIn(stored.practice[name]);
export function valueNow(stored: Stored, chosen: Chosen, clinic: number, name: string): number | null {
  if (clinic === 0) return practiceHas(stored, chosen, name);
  const now = chosen[clinic]?.[name];
  if (now !== undefined) return now;
  const own = stored.clinics[clinic]?.[name];
  return own === undefined ? null : numberIn(own);
}

export function practiceItems(
  stored: Stored,
  chosen: Chosen,
): NonNullable<Operations["savePreferences"]["Body"]["Items"]> {
  return Object.entries(chosen[0] ?? {})
    .filter(([name, value]) => value !== null && value !== numberIn(stored.practice[name]))
    .map(([PrefName, value]) => ({
      PrefName,
      ValueString: String(value),
      ValueOld: stored.practice[PrefName] ?? null,
    }));
}
/** What is the practice's anyway is no value of the clinic's own. */
export function clinicItems(
  stored: Stored,
  chosen: Chosen,
  clinic: number,
): Operations["setClinicPrefs"]["Body"]["Items"] {
  return Object.entries(chosen[clinic] ?? {}).flatMap(([PrefName, value]) => {
    const ValueOld = stored.clinics[clinic]?.[PrefName] ?? null;
    const ValueString = value === null || value === practiceHas(stored, chosen, PrefName) ? null : String(value);
    return ValueString === ValueOld ? [] : [{ PrefName, ValueString, ValueOld }];
  });
}
export const clinicsIn = (chosen: Chosen): readonly number[] =>
  Object.keys(chosen)
    .map(Number)
    .filter((clinic) => clinic !== 0);
export const hasChanges = (stored: Stored, chosen: Chosen): boolean =>
  practiceItems(stored, chosen).length > 0 ||
  clinicsIn(chosen).some((clinic) => clinicItems(stored, chosen, clinic).length > 0);

/** What others have stored meanwhile where one has chosen too: whose it is (0: the practice's), and the layout that stands there now. */
export const metBy = (
  before: Stored,
  now: Stored,
  chosen: Chosen,
): readonly { clinic: number; usual: Usual; value: number | null }[] =>
  Object.keys(chosen)
    .map(Number)
    .flatMap((clinic) =>
      usuals
        .filter(({ name }) => chosen[clinic]?.[name] !== undefined)
        .filter(({ name }) => valueNow(before, {}, clinic, name) !== valueNow(now, {}, clinic, name))
        .map((usual) => ({ clinic, usual, value: valueNow(now, {}, clinic, usual.name) })),
    );

const builtIn = "Built-in";
/** What one can choose. A layout that is gone stands there as long as a setting names it. */
export function choicesOf(
  { SheetDefs }: Pick<Read, "SheetDefs">,
  { kind, name }: Usual,
  { stored, chosen, clinic }: { stored: Stored; chosen: Chosen; clinic: number },
): readonly { value: number; text: string }[] {
  const own = inOrder(SheetDefs.filter(({ SheetType }) => SheetType === kind));
  const textOf = (number: number) =>
    number === 0 ? builtIn : own.map((one) => (one.SheetDefNum === number ? nameOf(one) : "")).join("") || "(missing)";
  const now = valueNow(stored, chosen, clinic, name);
  const isKnown = now === null || now === 0 || own.some(({ SheetDefNum }) => SheetDefNum === now);
  return [
    ...(clinic === 0
      ? []
      : [{ value: asPractice, text: `As the practice: ${textOf(practiceHas(stored, chosen, name))}` }]),
    { value: 0, text: builtIn },
    ...own.map((one) => ({ value: one.SheetDefNum, text: nameOf(one) })),
    ...(isKnown ? [] : [{ value: now, text: "(missing)" }]),
  ];
}
/** In a field to choose, where nothing of its own is a choice like the others. */
export const asPractice = -1;
