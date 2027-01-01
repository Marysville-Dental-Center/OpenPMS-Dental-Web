// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's lists as the pages of Billing ask them: a number, and the word that staff know it by.
import { useMemo } from "react";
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
  /** Those one may choose, in the practice's order. Empty where the practice has none. */
  clinics: readonly { num: number; name: string }[];
  /** The same for a field or a filter, with "Unassigned" for those who aren't limited to some. */
  clinicChoices: readonly { value: number; text: string }[];
  /** How the practice writes teeth. The API has them in American numbers. */
  numbering: Numbering;
  isOn: (preference: string) => boolean;
  pref: (preference: string) => string;
}

/** By the number that the preference keeps. */
const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];

function wordsOf(lists: All, own: Clinics): Words {
  const find = (rows: readonly (readonly [number, string])[]) => {
    const names = new Map(rows);
    return (number: number | null) => names.get(number ?? 0) ?? "";
  };
  const clinics = own.isOn ? own.shown.map(({ ClinicNum, Abbr }) => ({ num: ClinicNum, name: Abbr })) : [];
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
  return { words: useMemo(() => lists && own && wordsOf(lists, own), [lists, own]), error, refetch };
}
