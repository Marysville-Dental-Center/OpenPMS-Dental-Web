// SPDX-License-Identifier: AGPL-3.0-or-later
// Refund of work that was not performed: each part of the payment that was on a procedure or an adjustment comes off the account too.
import type { Schemas } from "../../../api/types";
import { cents } from "../words";
import type { Work } from "./Refund";

type Split = Schemas["PaySplit"];

/** Not what was paid ahead, nor what is on a payment plan. */
export const workOf = (
  splits: readonly Split[],
  AdjType: number,
  /** What a split is on, in words: "09/15/2026 #19 EX001, Demo, Ines". */
  wordsFor: (split: Split) => string,
): readonly Work[] =>
  splits.flatMap((one, key): Work[] => {
    const { PatNum = null, ProcNum, AdjNum, ProvNum, ClinicNum } = one;
    if (one.UnearnedType || one.PayPlanNum || one.PayPlanChargeNum || !(ProcNum || AdjNum)) return [];
    return [
      {
        key,
        text: wordsFor(one),
        amount: cents(one.SplitAmt),
        adjustment: {
          PatNum,
          AdjType,
          ProvNum: ProvNum ?? null,
          ClinicNum: ClinicNum ?? null,
          ...(ProcNum && { ProcNum }),
        },
      },
    ];
  });
