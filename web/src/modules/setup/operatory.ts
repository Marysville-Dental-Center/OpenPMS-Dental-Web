// SPDX-License-Identifier: AGPL-3.0-or-later
// An operatory while it is edited, and the providers that fit its clinic (FormOperatoryEdit.cs).
import type { Schemas } from "../../api/types";
import type { ListRows, Lists } from "../../app/lists";

export type Operatory = Schemas["Operatory"];
export type Provider = ListRows["Providers"];
type Body = Required<Omit<Schemas["OperatoryUpdate"], "ItemOrder" | "IsWebSched">>;

export const draftOf = (row: Operatory | undefined, ClinicNum: number | null): Body => ({
  OpName: row?.OpName ?? "",
  Abbrev: row?.Abbrev ?? "",
  IsHidden: row?.IsHidden ?? false,
  ProvDentist: row?.ProvDentist || null,
  ProvHygienist: row?.ProvHygienist || null,
  IsHygiene: row?.IsHygiene ?? false,
  ClinicNum: row ? row.ClinicNum || null : ClinicNum,
  SetProspective: row?.SetProspective ?? false,
  OperatoryType: row?.OperatoryType || null,
});

export const faultOf = ({ OpName }: Body): string | null => (OpName.trim() ? null : "Operatory name cannot be blank.");

/** Only what differs. */
export function changesOf(draft: Body, row: Operatory): Partial<Body> {
  const before = draftOf(row, null);
  return Object.fromEntries(
    Object.entries(draft).filter(([name, value]) => value !== before[name as keyof Body]),
  ) as Partial<Body>;
}

/**
 * Who can work in an operatory of this clinic: whoever is bound to it, and whoever is bound to none. In a practice without clinics that is
 * everybody. And the one who is entered, also when hidden since.
 */
export function providersFor(
  providers: readonly Provider[],
  links: readonly { ProvNum?: number | null; ClinicNum?: number | null }[],
  { ClinicNum, own, hasClinics }: { ClinicNum: number | null; own: number | null; hasClinics: boolean },
): readonly Provider[] {
  const clinicsOf = (number: number) => links.filter((one) => one.ProvNum === number).map((one) => one.ClinicNum);
  const fits = ({ ProvNum }: Provider): boolean => {
    const clinics = clinicsOf(ProvNum);
    return !hasClinics || clinics.length === 0 || clinics.includes(ClinicNum);
  };
  return providers
    .filter((one) => one.ProvNum === own || (!one.IsHidden && fits(one)))
    .sort((one, other) => one.ItemOrder - other.ItemOrder);
}

/** The list as it is sent when the order changes: each row with what it has, in its new place. */
export const inOrder = (rows: readonly Operatory[], numbers: readonly number[]): Schemas["OperatoryListItem"][] =>
  numbers.flatMap((number) => {
    const row = rows.find(({ OperatoryNum }) => OperatoryNum === number);
    return row
      ? [
          {
            OperatoryNum: number,
            OpName: row.OpName ?? "",
            Abbrev: row.Abbrev ?? "",
            IsHidden: row.IsHidden ?? false,
            ProvDentist: row.ProvDentist ?? null,
            ProvHygienist: row.ProvHygienist ?? null,
            IsHygiene: row.IsHygiene ?? false,
            ClinicNum: row.ClinicNum ?? null,
            SetProspective: row.SetProspective ?? false,
            IsWebSched: row.IsWebSched ?? false,
            OperatoryType: row.OperatoryType ?? null,
          },
        ]
      : [];
  });

/** Of one clinic only its rows are on the page. They take the places that they had among all, in their new order. */
export function placesOf(all: readonly number[], shown: readonly number[]): readonly number[] {
  const moving = [...shown];
  return all.map((one) => (shown.includes(one) ? (moving.shift() ?? one) : one));
}

/** One that would move and stands in a view without a clinic: its place counts there too. Of one clinic alone it isn't moved. */
export function sharedOf(
  before: readonly number[],
  after: readonly number[],
  { ApptViews, ApptViewItems }: Lists<"ApptViews" | "ApptViewItems">,
): number | undefined {
  const views = new Set(ApptViews.filter(({ ClinicNum }) => !ClinicNum).map(({ ApptViewNum }) => ApptViewNum));
  const shared = new Set(ApptViewItems.filter((one) => views.has(one.ApptViewNum ?? 0)).map(({ OpNum }) => OpNum));
  return before.find((one, at) => after[at] !== one && shared.has(one));
}
