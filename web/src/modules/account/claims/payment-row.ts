// SPDX-License-Identifier: AGPL-3.0-or-later
// A row of an insurance payment that is being entered, as Edit Claim Procedure opens on it: the stored one with what stands in the payment, or
// one that the payment makes, which the program begins as it is here (ClaimsPaymentRouted.MakeClaimProc).
import type { Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import type { Window } from "./claim-procedure";
import type { ClaimProc, Data } from "./claim-rows";

/** What the payment has of it now, in the API's members. `ClaimProcNum` 0: the payment makes it. `ProcNum` 0: a total payment. */
export type Given = Partial<ClaimProc> & { ClaimProcNum: number; ProcNum: number };

/** A further payment of a procedure begins as the one that was received; a total payment with what the claim has. */
export function madeRow(
  { Claim, ClaimProcs }: Pick<Data, "Claim" | "ClaimProcs">,
  given: Given,
  today: Day,
): ClaimProc {
  const ofProcedure = ClaimProcs.filter(({ ProcNum }) => given.ProcNum > 0 && ProcNum === given.ProcNum);
  const received = ofProcedure.find(({ Status }) => Status === "Received") ?? ofProcedure[0];
  const begun: ClaimProc = received
    ? { ...received, InsPayEst: 0, DateInsFinalized: null }
    : {
        Status: "Received",
        ProvNum: Claim.ProvTreat ?? null,
        ClinicNum: Claim.ClinicNum ?? null,
        ProcDate: Claim.DateService ?? null,
      };
  return {
    ...begun,
    ClaimNum: Claim.ClaimNum,
    PatNum: Claim.PatNum,
    PlanNum: Claim.PlanNum,
    InsSubNum: Claim.InsSubNum,
    DateCP: today,
    DateEntry: today,
    ...given,
    ClaimPaymentNum: 0,
  } as ClaimProc;
}

export const storedWindow = (data: Window, given: Given): Window => ({
  ...data,
  ClaimProc: { ...data.ClaimProc, ...given },
});

/** What stands beside a row that isn't stored yet. */
export const madeWindow = ({ BlueBookText, ...data }: Schemas["NewClaimProcEditData"], row: ClaimProc): Window =>
  ({
    ...data,
    ClaimProcNum: 0,
    ClaimProc: { ...row, ETag: "" },
    InsBlueBookLogs: [],
    NextInsBlueBookLog: BlueBookText
      ? { InsBlueBookLogNum: 0, ClaimProcNum: 0, AllowedFee: row.InsEstTotal ?? 0, Description: BlueBookText }
      : null,
  }) as Window;
