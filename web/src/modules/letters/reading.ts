// SPDX-License-Identifier: AGPL-3.0-or-later
// What several parts of the panel read: who the patient is, and the referrals.
import { useMemo } from "react";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { usePatients } from "../../app/patient";
import { type Referral, referralsOf } from "./labels";

/** "Ines Demo" */
export function usePatientName(PatNum: number): string {
  const one = usePatients([PatNum]).rows?.[0];
  return one ? [one.FName, one.LName].filter(Boolean).join(" ") : "";
}

export function useReferrals(PatNum: number): {
  referrals: readonly Referral[] | undefined;
  error: unknown;
  retry: () => void;
} {
  const { lists, error, refetch } = useLists("Referrals");
  const answer = useApi(
    "getPatientReferrals",
    { Path: { PatNum } },
    { old: { types: ["refattach.*", "referral.*"], PatNum } },
  );
  const attached = answer.data?.data.RefAttaches;
  const referrals = useMemo(() => lists && attached && referralsOf(attached, lists.Referrals), [lists, attached]);
  return {
    referrals,
    error: referrals ? null : (answer.error ?? error),
    retry: () => {
      if (answer.error) void answer.refetch();
      if (error) refetch();
    },
  };
}
