// SPDX-License-Identifier: AGPL-3.0-or-later
// Ins Overpaid and Ins Underpaid: what insurance is expected to take back or to pay yet, by procedure. Each is a row of its own on the claim that
// waits until the money comes or goes.
import { type Cents, toDollars } from "../../../ui/money";
import { cents } from "../words";
import type { ClaimProc, Data } from "./claim-rows";

export interface Pending {
  /** The row that was paid, or is to be. */
  of: ClaimProc;
  /** What waits for it already. */
  waits: ClaimProc | undefined;
  insPay: Cents;
  over: Cents;
  under: Cents;
}

/** One for each procedure of the claim. */
export function pendingOf({ ClaimProcs }: Pick<Data, "ClaimProcs">): readonly Pending[] {
  return ClaimProcs.filter((one) => one.ProcNum && !one.IsOverpay && one.Status !== "Supplemental").map((of) => {
    const same = ClaimProcs.filter((one) => one.ProcNum === of.ProcNum);
    const waits = same.find((one) => one.IsOverpay);
    const amount = waits ? cents(waits.InsEstTotalOverride) : 0;
    return {
      of,
      waits,
      insPay: same.filter((one) => !one.IsOverpay).reduce((sum, one) => sum + cents(one.InsPayAmt), 0),
      over: Math.max(0, -amount),
      under: Math.max(0, amount),
    };
  });
}

/** In the words of the Windows app. */
export function pendingFault(rows: readonly Pending[]): string | undefined {
  if (rows.some(({ over, under }) => over !== 0 && under !== 0))
    return "The same procedure cannot be both overpaid and underpaid.";
  if (rows.some(({ over, under }) => over < 0 || under < 0))
    return "Overpaid or underpaid amount cannot be negative. Please fix any negative entries.";
  return undefined;
}

export type Step =
  | { is: "delete"; ClaimProcNum: number }
  | { is: "set"; ClaimProcNum: number; InsOverpay?: number; InsUnderpay?: number };

/** What is to be saved: first what goes, as in the Windows app. What stands there already isn't sent again. */
export function stepsOf(rows: readonly Pending[]): readonly Step[] {
  const changed = rows.filter(
    ({ waits, over, under }) => under - over !== (waits ? cents(waits.InsEstTotalOverride) : 0),
  );
  return [
    ...changed.flatMap(({ waits, over, under }): Step[] =>
      waits && over === 0 && under === 0 ? [{ is: "delete", ClaimProcNum: waits.ClaimProcNum ?? 0 }] : [],
    ),
    ...changed.flatMap(({ of, waits, over, under }): Step[] => {
      if (over === 0 && under === 0) return [];
      const ClaimProcNum = (waits ?? of).ClaimProcNum ?? 0;
      return [
        {
          is: "set",
          ClaimProcNum,
          ...(over > 0 ? { InsOverpay: toDollars(over) } : { InsUnderpay: toDollars(under) }),
        },
      ];
    }),
  ];
}
