// SPDX-License-Identifier: AGPL-3.0-or-later
// What this page asks of the practice's lists: names instead of numbers, and settings.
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
import { displayFields } from "./display-fields";

const names = [
  "Prefs",
  "Defs",
  "DisplayFields",
  "Providers",
  "Clinics",
  "FeeScheds",
  "Referrals",
  "PatFieldDefs",
  "PatFieldPickItems",
  "FieldDefLinks",
  "RecallTypes",
  "CovCats",
  "CodeGroups",
  "ProcedureCodes",
  "Sops",
  "Programs",
  "ProgramProperties",
  "HL7Defs",
  "ToolButItems",
] as const satisfies readonly ListName[];
type Name = (typeof names)[number];

/** The places in the practice's list of colors that mean something here. */
const colorPlaces = { coverage: 0, referral: 8, emergency: 9, restriction: 10 };

export class Lists {
  readonly #rows: AppLists<Name>;
  readonly #byNum = new Map<Name, ReadonlyMap<unknown, unknown>>();

  constructor(rows: AppLists<Name>) {
    this.#rows = rows;
  }

  all<N extends Name>(name: N): readonly ListRows[N][] {
    return this.#rows[name];
  }

  /** The row with this number, or nothing when it is gone. */
  find<N extends Name>(name: N, key: keyof ListRows[N], value: unknown): ListRows[N] | undefined {
    if (value === null || value === undefined || value === 0) return undefined;
    let rows = this.#byNum.get(name) as ReadonlyMap<unknown, ListRows[N]> | undefined;
    if (!rows) {
      rows = new Map(this.all(name).map((row) => [row[key], row]));
      this.#byNum.set(name, rows);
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

  /** The name of a definition, hidden or not. */
  definition(DefNum: number | null | undefined) {
    return this.find("Defs", "DefNum", DefNum);
  }

  /** A color that the practice has chosen, as the API gives it. 0: none. */
  color(of: keyof typeof colorPlaces): number {
    return defsOf(this.#rows.Defs, "MiscColors", { withHidden: true })[colorPlaces[of]]?.ItemColor ?? 0;
  }

  get hasClinics(): boolean {
    return !this.isOn("EasyNoClinics");
  }

  /** Not where the practice keeps its files in the database (0). */
  get hasPictures(): boolean {
    return this.text("AtoZfolderUsed") !== "0";
  }

  /** Another program sends the patients here, so none are added, deleted or cloned in this one. */
  get isElsewhere(): boolean {
    // What brings results of a laboratory sends no patients (HL7Defs.IsExistingHL7Enabled).
    const sender = this.all("HL7Defs").find((one) => one.IsEnabled && one.InternalType !== "MedLabv2_3");
    if (sender) return sender.ShowDemographics !== "ChangeAndAdd";
    const works = this.all("Programs").find((one) => one.ProgName === "eClinicalWorks" && one.Enabled);
    return this.all("ProgramProperties").some(
      (one) =>
        works !== undefined &&
        one.ProgramNum === works.ProgramNum &&
        one.PropertyDesc === "eClinicalWorksMode" &&
        one.PropertyValue === "2",
    );
  }

  /** "CA" and "GB" have words of their own for some fields. */
  get region(): string {
    return this.text("LanguageAndRegion").slice(-2).toUpperCase() || "US";
  }
}

export function useFamilyLists() {
  const { lists: rows, error, refetch } = useLists(...names);
  const lists = useMemo(() => rows && new Lists(rows), [rows]);
  return { lists, error, refetch, isSuccess: lists !== undefined && !error };
}
