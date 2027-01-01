// SPDX-License-Identifier: AGPL-3.0-or-later
// What this module asks of the practice's lists: names instead of numbers, and settings.
import { useMemo } from "react";
import {
  type Lists as AppLists,
  defsOf,
  isPrefOn,
  type ListName,
  type ListRows,
  prefOf,
  useLists,
} from "../../app/lists";
import type { Numbering } from "../../ui/tooth-chart/teeth";
import { displayFields } from "./display-fields";

const names = [
  "Prefs",
  "UserOdPrefs",
  "Defs",
  "DisplayFields",
  "Providers",
  "Clinics",
  "Carriers",
  "ClaimForms",
  "ProcedureCodes",
  "PatFieldDefs",
  "FieldDefLinks",
  "Programs",
  "ToolButItems",
] as const satisfies readonly ListName[];
type Name = (typeof names)[number];

const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];

/** What a row's color says, by the practice's list of account colors: for most the place in it, for procedures the name. */
const accountColors = {
  adjustment: 1,
  payment: 3,
  claim: 4,
  statement: 5,
  payPlan: 6,
  insPayment: 7,
  receivedClaim: 8,
  procedure: "Default",
  brokenAppointment: "Broken Appointment Procedure",
  canceledAppointment: "Canceled Appointment Procedure",
} as const;
export type Meaning = keyof typeof accountColors;

export class Lists {
  readonly #rows: AppLists<Name>;
  #colors: readonly ListRows["Defs"][] | undefined;
  readonly #by = new Map<string, ReadonlyMap<unknown, unknown>>();

  constructor(rows: AppLists<Name>) {
    this.#rows = rows;
  }

  all<N extends Name>(name: N): readonly ListRows[N][] {
    return this.#rows[name];
  }

  /** The row with this number or code, or nothing when it is gone. */
  find<N extends Name>(name: N, key: keyof ListRows[N] & string, value: unknown): ListRows[N] | undefined {
    if (value === null || value === undefined || value === 0) return undefined;
    const which = `${name} ${key}`;
    let rows = this.#by.get(which) as ReadonlyMap<unknown, ListRows[N]> | undefined;
    if (!rows) {
      rows = new Map(this.all(name).map((row) => [row[key], row]));
      this.#by.set(which, rows);
    }
    return rows.get(value);
  }

  text(pref: string): string {
    return prefOf(this.#rows.Prefs, pref);
  }

  isOn(pref: string): boolean {
    return isPrefOn(this.#rows.Prefs, pref);
  }

  fields(category: Parameters<typeof displayFields>[1]) {
    return displayFields(this.#rows.DisplayFields, category);
  }

  /** In the practice's order. Hidden ones too, as old records name them. */
  defs(category: string) {
    return defsOf(this.#rows.Defs, category, { withHidden: true });
  }

  /** The name of a definition, hidden or not. */
  defName(DefNum: number | null | undefined): string {
    return this.find("Defs", "DefNum", DefNum)?.ItemName ?? "";
  }

  code(CodeNum: number | null | undefined) {
    return this.find("ProcedureCodes", "CodeNum", CodeNum);
  }

  provider(ProvNum: number | null | undefined): string {
    return this.find("Providers", "ProvNum", ProvNum)?.Abbr ?? "";
  }

  clinic(ClinicNum: number | null | undefined) {
    return this.find("Clinics", "ClinicNum", ClinicNum);
  }

  carrier(CarrierNum: number | null | undefined): string {
    return this.find("Carriers", "CarrierNum", CarrierNum)?.CarrierName ?? "";
  }

  /** The color that the practice has for it, as the API gives it. 0: none. */
  colorFor(meaning: Meaning): number {
    this.#colors ??= this.defs("AccountColors");
    const which = accountColors[meaning];
    const found = typeof which === "number" ? this.#colors[which] : this.#colors.find((one) => one.ItemName === which);
    return found?.ItemColor ?? 0;
  }

  /** The ground of insurance coverage, as in Family. */
  get coverageColor(): number {
    return this.defs("MiscColors")[0]?.ItemColor ?? 0;
  }

  /** A setting of the person who is signed in, on or off; `undefined` when they never chose. */
  ownChoice(kind: ListRows["UserOdPrefs"]["FkeyType"], Fkey = 0): boolean | undefined {
    const row = this.all("UserOdPrefs").find((one) => one.FkeyType === kind && (one.Fkey ?? 0) === Fkey);
    return row && /^(1|true)$/i.test(row.ValueString ?? "");
  }

  get hasClinics(): boolean {
    return !this.isOn("EasyNoClinics");
  }

  get hasOrthoCases(): boolean {
    return ["OrthoBandingCodes", "OrthoVisitCodes", "OrthoDebondCodes"].some((name) => this.text(name) !== "");
  }

  get numbering(): Numbering {
    return numberings[Number(this.text("UseInternationalToothNumbers"))] ?? "universal";
  }

  get isCanada(): boolean {
    return this.text("LanguageAndRegion").toUpperCase().endsWith("CA");
  }

  /** The practice's word for a write-off. */
  get writeOff(): string {
    return this.text("InsWriteoffDescript") || "Writeoff";
  }

  /** How payment plans count in the account: 1 to 4. */
  get payPlansVersion(): number {
    return Number(this.text("PayPlansVersion"));
  }
}

export function useAccountLists() {
  const { lists: rows, error, refetch } = useLists(...names);
  const lists = useMemo(() => rows && new Lists(rows), [rows]);
  return { lists, error, refetch, isSuccess: lists !== undefined && !error };
}
