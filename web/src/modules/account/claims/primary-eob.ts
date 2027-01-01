// SPDX-License-Identifier: AGPL-3.0-or-later
// The primary's EOB for a claim to the second insurance: the scans of the checks that the first one has paid with.
import type { Schemas } from "../../../api/types";
import { currency, date } from "../words";
import { goesThroughApi } from "./claim-more";
import type { Data } from "./claim-rows";

type ClaimPayment = Schemas["ClaimPayment"];
type EobAttach = Schemas["EobAttach"];

export interface PrimaryPayment {
  ClaimPaymentNum: number;
  /** "Sample Insurance, check 1077, 12/10/2026, $76.00" */
  title: string;
  /** Other patients that it pays too: its scans show them. */
  others: number;
  scans: readonly { EobAttachNum: number; name: string; isPdf: boolean }[];
}

/** For a secondary claim, where the files of a claim go with it. */
export const mayHaveEob = (data: Pick<Data, "Claim" | "Sending">): boolean =>
  data.Claim.ClaimType === "S" && goesThroughApi(data);

/** Claims that have a procedure of this one, whatever their coverage. */
export const claimsBeside = ({ OtherClaimProcs, ClaimNum }: Pick<Data, "OtherClaimProcs" | "ClaimNum">): number[] => [
  ...new Set(OtherClaimProcs.flatMap((one) => (one.ClaimNum && one.ClaimNum !== ClaimNum ? [one.ClaimNum] : []))),
];

/** By the name that is given to it here the API knows it as the EOB. It names no patient. */
export const eobName = (CheckDate: string | null | undefined, at: number, ending: string): string =>
  `PrimaryEOB_${CheckDate?.slice(0, 10) || "undated"}_${at}${ending}`;

/** By the day of the check; those without a scan are left out. */
export function primaryPayments(
  payments: readonly ClaimPayment[],
  scans: readonly EobAttach[],
  paid: ReadonlyMap<number, readonly number[]>,
  PatNum: number,
): readonly PrimaryPayment[] {
  return payments
    .toSorted(
      (one, other) =>
        (one.CheckDate ?? "").localeCompare(other.CheckDate ?? "") ||
        (one.ClaimPaymentNum ?? 0) - (other.ClaimPaymentNum ?? 0),
    )
    .flatMap((one) => {
      const number = one.ClaimPaymentNum ?? 0;
      const own = scans
        .filter((scan) => scan.ClaimPaymentNum === number)
        .toSorted((a, b) => (a.DateTCreated ?? "").localeCompare(b.DateTCreated ?? ""));
      if (own.length === 0) return [];
      const title = [
        one.CarrierName?.trim(),
        one.CheckNum?.trim() && `check ${one.CheckNum.trim()}`,
        date(one.CheckDate),
        currency(Math.round((one.CheckAmt ?? 0) * 100)),
      ];
      return [
        {
          ClaimPaymentNum: number,
          title: title.filter(Boolean).join(", "),
          others: new Set((paid.get(number) ?? []).filter((other) => other !== PatNum)).size,
          scans: own.map((scan, at) => {
            const ending = /\.[a-z0-9]+$/i.exec(scan.FileName ?? "")?.[0].toLowerCase() ?? "";
            return {
              EobAttachNum: scan.EobAttachNum ?? 0,
              name: eobName(one.CheckDate, at + 1, ending),
              isPdf: ending === ".pdf",
            };
          }),
        },
      ];
    });
}
