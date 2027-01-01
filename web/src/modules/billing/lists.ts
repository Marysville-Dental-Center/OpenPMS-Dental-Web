// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's lists as the pages of Billing ask them: a number, and the word that staff know it by.
import { useMemo } from "react";
import { useClinicHere } from "../../app/clinicHere";
import { type Clinics, useClinics } from "../../app/clinics";
import { useInPractice } from "../../app/clock";
import { defsOf, isPrefOn, type Lists, prefOf, useLists } from "../../app/lists";
import type { Numbering } from "../../ui/tooth-chart/teeth";
import { knowZone } from "./moments";

export const billingLists = ["Providers", "Clinics", "Clearinghouses", "Defs", "Prefs", "Userods"] as const;
type All = Lists<(typeof billingLists)[number]>;

export interface Words {
  provider: (number: number | null) => string;
  clinic: (number: number | null) => string;
  clearinghouse: (number: number | null) => string;
  user: (number: number | null) => string;
  def: (number: number | null) => string;
  defs: (category: string) => readonly { num: number; name: string; value: string }[];
  /** Those who are not hidden, in the practice's order. */
  providers: readonly { num: number; abbr: string; name: string }[];
  hasClinics: boolean;
  /** The clinic one works in, as chosen in the header. 0: the headquarters, or there are no clinics. */
  here: number;
  /** Those one may choose, in the practice's order. Empty where the practice has none. */
  clinics: readonly { num: number; name: string }[];
  /** The same for a field or a filter, with "Unassigned" for those who aren't limited to some. */
  clinicChoices: readonly { value: number; text: string }[];
  /** How the practice writes teeth. The API has them in American numbers. */
  numbering: Numbering;
  isOn: (preference: string) => boolean;
  pref: (preference: string) => string;
}

/**
 * With which clinic a list or a new record begins: the one where one works. At the headquarters each window of the program has its own way: all of
 * them, or what is of none. `null`: all.
 */
export const clinicAtFirst = (words: Words, atHeadquarters: "All" | "Unassigned"): number | null => {
  if (words.here > 0) return words.here;
  return atHeadquarters === "Unassigned" && words.hasClinics && words.clinicChoices.some(({ value }) => value === 0)
    ? 0
    : null;
};

/** The same for a list whose filter takes several; none chosen means all. */
export const clinicsAtFirst = (...given: Parameters<typeof clinicAtFirst>): ReadonlySet<number> => {
  const first = clinicAtFirst(...given);
  return new Set(first === null ? [] : [first]);
};

/** By the number that the preference keeps. */
const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];

function wordsOf(lists: All, own: Clinics, here: number): Words {
  const find = (rows: readonly (readonly [number, string])[]) => {
    const names = new Map(rows);
    return (number: number | null) => names.get(number ?? 0) ?? "";
  };
  // A hidden one is offered only to who works in it.
  const clinics = own.isOn
    ? own
        .rows(here)
        .filter(({ ClinicNum, IsHidden }) => !IsHidden || ClinicNum === here)
        .map(({ ClinicNum, Abbr }) => ({ num: ClinicNum, name: Abbr }))
    : [];
  return {
    provider: find(lists.Providers.map(({ ProvNum, Abbr }) => [ProvNum, Abbr])),
    // every clinic: for their names.
    clinic: find(lists.Clinics.map(({ ClinicNum, Abbr }) => [ClinicNum, Abbr])),
    clearinghouse: find(lists.Clearinghouses.map((one) => [one.ClearinghouseNum, one.Description])),
    user: find(lists.Userods.map(({ UserNum, UserName }) => [UserNum, UserName])),
    def: find(
      lists.Defs.map(({ DefNum, ItemName, IsHidden }) => [DefNum, IsHidden ? `${ItemName} (hidden)` : ItemName]),
    ),
    defs: (category) =>
      defsOf(lists.Defs, category).map(({ DefNum, ItemName, ItemValue }) => ({
        num: DefNum,
        name: ItemName,
        value: ItemValue ?? "",
      })),
    providers: lists.Providers.filter(({ IsHidden }) => !IsHidden)
      .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
      .map(({ ProvNum, Abbr, LName, FName }) => ({
        num: ProvNum,
        abbr: Abbr,
        name: [LName, FName].filter(Boolean).join(", "),
      })),
    hasClinics: own.isOn,
    here: own.isOn ? here : 0,
    clinics,
    clinicChoices: [
      ...(own.may(0) ? [{ value: 0, text: "Unassigned" }] : []),
      ...clinics.map(({ num, name }) => ({ value: num, text: name })),
    ],
    numbering: numberings[Number(prefOf(lists.Prefs, "UseInternationalToothNumbers"))] ?? "universal",
    isOn: (name) => isPrefOn(lists.Prefs, name),
    pref: (name) => prefOf(lists.Prefs, name),
  };
}

export function useWords(): { words: Words | undefined; error: unknown; refetch: () => void } {
  knowZone(useInPractice());
  const { lists, error, refetch } = useLists(...billingLists);
  const own = useClinics(lists);
  const here = useClinicHere();
  return {
    words: useMemo(
      () => (lists && own && here !== undefined ? wordsOf(lists, own, here) : undefined),
      [lists, own, here],
    ),
    error,
    refetch,
  };
}
