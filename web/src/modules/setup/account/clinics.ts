// SPDX-License-Identifier: AGPL-3.0-or-later
// The clinics that one may choose for a row.
import { useApi } from "../../../app/data";
import { type Lists, prefOf } from "../../../app/lists";

export interface Clinics {
  /** `false`: the practice has none, and nothing about them shows. */
  isOn: boolean;
  isRestricted: boolean;
  shown: readonly { ClinicNum: number; Abbr: string }[];
  /** Somebody who is limited to some sees only what is theirs. `null` and 0 are no clinic. */
  may: (clinic: number | null) => boolean;
  nameOf: (clinic: number | null) => string;
}

export function useClinics(lists: Lists<"Clinics" | "Prefs"> | undefined): Clinics | undefined {
  const me = useApi("getAuthMe", {}).data?.data;
  if (!lists || !me) return undefined;
  const { IsRestricted = false, ClinicNums } = me.Clinics;
  const may = (clinic: number | null) => !IsRestricted || (clinic !== null && ClinicNums.includes(clinic));
  return {
    isOn: prefOf(lists.Prefs, "EasyNoClinics") === "0",
    isRestricted: IsRestricted,
    shown: lists.Clinics.filter(({ ClinicNum, IsHidden }) => !IsHidden && may(ClinicNum)),
    may,
    nameOf: (clinic) => lists.Clinics.find(({ ClinicNum }) => ClinicNum === clinic)?.Abbr ?? "",
  };
}
