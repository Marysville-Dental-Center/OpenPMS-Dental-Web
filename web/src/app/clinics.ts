// SPDX-License-Identifier: AGPL-3.0-or-later
// The clinics that one may choose, everywhere the same (ComboBoxClinicPicker.cs): somebody who is limited to some is offered only these, and
// "no clinic" isn't theirs. A record that stands in another clinic keeps it and shows its name. Every list of clinics comes from
// here; tools/check_imports.py finds those that don't.
import { useMemo } from "react";
import { useApi } from "./data";
import { isPrefOn, type ListRows, type Lists, prefOf } from "./lists";

type Row = ListRows["Clinics"];
/** What `getAuthMe` says of who is signed in. */
interface Limits {
  IsRestricted?: boolean | undefined;
  ClinicNums?: readonly number[] | undefined;
}

export interface ClinicChoice {
  value: number;
  text: string;
  /** Hidden ones stand last. */
  isHidden: boolean;
}

export interface Clinics {
  /** `false`: the practice has none, and nothing about them shows. */
  isOn: boolean;
  isRestricted: boolean;
  /** Those one may choose, without the hidden ones, in the practice's order. */
  shown: readonly Row[];
  /** Whether one may choose it. `null` and 0 are no clinic, which is for those who aren't limited. */
  may: (clinic: number | null | undefined) => boolean;
  nameOf: (clinic: number | null | undefined) => string;
  /** Those one may choose, hidden ones too, and `now`, the one that stands there. */
  rows: (now?: number | null) => readonly Row[];
  /** The same for a field. */
  choices: (now?: number | null) => ClinicChoice[];
}

export function clinicsOf(
  lists: Lists<"Clinics" | "Prefs">,
  { IsRestricted = false, ClinicNums = [] }: Limits = {},
): Clinics {
  const may = (clinic: number | null | undefined) =>
    !IsRestricted || (Boolean(clinic) && ClinicNums.includes(clinic ?? 0));
  const byName = isPrefOn(lists.Prefs, "ClinicListIsAlphabetical");
  const all = lists.Clinics.toSorted((one, other) =>
    byName ? one.Abbr.localeCompare(other.Abbr, "en-US") : one.ItemOrder - other.ItemOrder,
  );
  const names = new Map(all.map((one) => [one.ClinicNum, one.Abbr || one.Description]));
  const rows = (now?: number | null) => all.filter(({ ClinicNum }) => may(ClinicNum) || ClinicNum === now);
  return {
    isOn: prefOf(lists.Prefs, "EasyNoClinics") === "0",
    isRestricted: IsRestricted,
    shown: all.filter(({ ClinicNum, IsHidden }) => !IsHidden && may(ClinicNum)),
    may,
    rows,
    nameOf: (clinic) => names.get(clinic ?? 0) ?? "",
    choices: (now) =>
      rows(now).map(({ ClinicNum, IsHidden }) => ({
        value: ClinicNum,
        text: names.get(ClinicNum) ?? "",
        isHidden: IsHidden,
      })),
  };
}

/** `undefined` until the lists are there and it is known who asks. */
export function useClinics(lists: Lists<"Clinics" | "Prefs"> | undefined): Clinics | undefined {
  const me = useApi("getAuthMe", {}).data?.data;
  return useMemo(() => (lists && me ? clinicsOf(lists, me.Clinics) : undefined), [lists, me]);
}
