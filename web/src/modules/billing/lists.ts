// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's lists as the pages of Billing ask them: a number, and the word that staff know it by.
import { useMemo } from "react";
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
  /** In the practice's order. Empty where the practice has none. */
  clinics: readonly { num: number; name: string }[];
  /** How the practice writes teeth. The API has them in American numbers. */
  numbering: Numbering;
  isOn: (preference: string) => boolean;
  pref: (preference: string) => string;
}

/** By the number that the preference keeps. */
const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];

function wordsOf(lists: All): Words {
  const find = (rows: readonly (readonly [number, string])[]) => {
    const names = new Map(rows);
    return (number: number | null) => names.get(number ?? 0) ?? "";
  };
  const hasClinics = prefOf(lists.Prefs, "EasyNoClinics") === "0";
  return {
    provider: find(lists.Providers.map(({ ProvNum, Abbr }) => [ProvNum, Abbr])),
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
    clinics: hasClinics
      ? lists.Clinics.filter(({ IsHidden }) => !IsHidden)
          .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
          .map(({ ClinicNum, Abbr }) => ({ num: ClinicNum, name: Abbr }))
      : [],
    numbering: numberings[Number(prefOf(lists.Prefs, "UseInternationalToothNumbers"))] ?? "universal",
    isOn: (name) => isPrefOn(lists.Prefs, name),
    pref: (name) => prefOf(lists.Prefs, name),
  };
}

export function useWords(): { words: Words | undefined; error: unknown; refetch: () => void } {
  knowZone(useInPractice());
  const { lists, error, refetch } = useLists(...billingLists);
  return { words: useMemo(() => lists && wordsOf(lists), [lists]), error, refetch };
}
