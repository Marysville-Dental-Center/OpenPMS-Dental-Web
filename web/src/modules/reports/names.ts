// SPDX-License-Identifier: AGPL-3.0-or-later
// The names behind the numbers of a report: providers, clinics, definitions, users, fee schedules.
import { useMemo } from "react";
import { type Clinics, clinicsOf, useClinics } from "../../app/clinics";
import { defsOf, type Lists, useLists } from "../../app/lists";

export const nameLists = ["Providers", "Clinics", "Defs", "Userods", "FeeScheds", "Prefs", "PayPeriods"] as const;
export type NameLists = Lists<(typeof nameLists)[number]>;

export interface Named {
  number: number;
  name: string;
}

export interface Which {
  /** Also those that are hidden, which then say so. */
  withHidden?: boolean;
  /** Only those with a value: of the types of unearned income the ones that the account doesn't show. */
  isMarked?: boolean;
}

export interface Names {
  provider: (number: number) => string;
  clinic: (number: number) => string;
  definition: (number: number) => string;
  user: (number: number) => string;
  feeSchedule: (number: number) => string;
  /** Those one can choose, in the practice's order. */
  providers: readonly Named[];
  clinics: readonly Named[];
  users: readonly Named[];
  feeSchedules: readonly Named[];
  definitions: (category: string, which?: Which) => readonly Named[];
  lists: NameLists;
}

export function namesOf(lists: NameLists, own: Clinics = clinicsOf(lists)): Names {
  const by = <Row>(rows: readonly Row[], number: (row: Row) => number, name: (row: Row) => string) => {
    const all = new Map(rows.map((row) => [number(row), name(row)]));
    return (one: number) => all.get(one) ?? `#${one}`;
  };
  const inOrder = <Row extends { ItemOrder: number }>(rows: readonly Row[]) =>
    rows.toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  return {
    provider: by(
      lists.Providers,
      (one) => one.ProvNum,
      (one) => one.Abbr,
    ),
    clinic: by(
      lists.Clinics,
      (one) => one.ClinicNum,
      (one) => one.Abbr || one.Description,
    ),
    definition: by(
      lists.Defs,
      (one) => one.DefNum,
      (one) => one.ItemName,
    ),
    user: by(
      lists.Userods,
      (one) => one.UserNum,
      (one) => one.UserName,
    ),
    feeSchedule: by(
      lists.FeeScheds,
      (one) => one.FeeSchedNum,
      (one) => one.Description,
    ),
    // Who is hidden in reports can't be chosen, but is in "All".
    providers: inOrder(lists.Providers)
      .filter((one) => !one.IsHiddenReport && one.ProvStatus !== "Deleted")
      .map((one) => ({
        number: one.ProvNum,
        name: [one.Abbr, [one.LName, one.FName].filter(Boolean).join(", ")].filter(Boolean).join(" - "),
      })),
    clinics: own.shown.map((one) => ({ number: one.ClinicNum, name: one.Abbr || one.Description })),
    users: lists.Userods.filter((one) => !one.IsHidden)
      .map((one) => ({ number: one.UserNum, name: one.UserName }))
      .toSorted((one, other) => one.name.localeCompare(other.name, "en-US")),
    feeSchedules: inOrder(lists.FeeScheds)
      .filter((one) => !one.IsHidden)
      .map((one) => ({ number: one.FeeSchedNum, name: one.Description })),
    definitions: (category, { withHidden = false, isMarked = false } = {}) =>
      defsOf(lists.Defs, category, { withHidden })
        .filter(({ ItemValue }) => !isMarked || ItemValue !== "")
        .map(({ DefNum, ItemName, ItemValue, IsHidden }) => ({
          number: DefNum,
          name: `${ItemName || ItemValue}${IsHidden ? " (hidden)" : ""}`,
        })),
    lists,
  };
}

/** What every report needs before it is asked for anything: the names. */
export function useNames() {
  const { lists, error, refetch } = useLists(...nameLists);
  const own = useClinics(lists);
  const names = useMemo(() => lists && own && namesOf(lists, own), [lists, own]);
  return { names, error, refetch };
}
