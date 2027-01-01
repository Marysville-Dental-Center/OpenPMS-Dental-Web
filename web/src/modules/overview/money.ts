// SPDX-License-Identifier: AGPL-3.0-or-later
// The cards Balance and Insurance. The amounts are the API's.
import { type Day, shortDate } from "../../ui/dates";
import { dollars, toCents } from "../../ui/money";
import type { Account, Insurance } from "./answers";
import { wholeDollars } from "./words";

export interface BalanceFacts {
  /** The patient's own, before insurance. */
  balance: string;
  /** What is left of it when insurance pays as expected. */
  patientPart: string;
  /** "" when nothing is. */
  insurancePending: string;
  /** False: the three don't come out, as with some payment plans. Then the card says so and leads to Account. */
  addsUp: boolean;
  /** Of the whole family, before insurance; "" for a patient without others. */
  family: string;
}

export function balanceFacts(account: Account): BalanceFacts | undefined {
  const { Aging, Balances, InsEstimates = [], PatNum } = account;
  const own = Balances?.find((one) => one.PatNum === PatNum);
  if (!Aging || !own) return undefined;
  const balance = toCents(own.Balance);
  const part = toCents(Aging.PatEstBal);
  // The answer has what is pending by procedure, and its sum only for the family. This sum is shown and goes nowhere else.
  const pending = InsEstimates.filter((one) => one.PatNum === PatNum).reduce(
    (sum, one) => sum + toCents(one.InsPayEst) + toCents(one.WriteOff),
    0,
  );
  return {
    balance: dollars(own.Balance),
    patientPart: dollars(Aging.PatEstBal),
    insurancePending: pending === 0 ? "" : dollars(pending / 100),
    addsUp: balance - pending === part,
    family: (Balances?.length ?? 0) > 1 ? dollars(Aging.BalTotal) : "",
  };
}

export interface CoverageFacts {
  PatPlanNum: number;
  order: string;
  /** "Sample Insurance, Sample PPO" */
  name: string;
  /** "Pending", "Ended 12/31/2026", or "" */
  state: string;
  /** What is left of the annual maximum after what was paid and what is pending, as "Remaining" in the program. Null: the plan has none. */
  maximum: { left: string; of: string; used: number } | null;
  /** "Met", or what is left of it. Null: the plan has none, or the answer doesn't say. */
  deductible: string | null;
}

const orders = ["Primary", "Secondary", "Tertiary"];

export function coverageFacts({ Items }: Insurance): readonly CoverageFacts[] {
  return [...Items]
    .sort((one, other) => (one.PatPlan.Ordinal ?? 0) - (other.PatPlan.Ordinal ?? 0))
    .map((one) => {
      const { AnnualMax, RemainingAfterPending, Deductible, DeductibleRemaining, PatPlan, InsPlan, InsSub } = one;
      const ordinal = PatPlan.Ordinal ?? 0;
      // No window saves a plan without a carrier: it was begun and never saved.
      const isBegun = !InsPlan.CarrierNum && !one.Carrier?.CarrierName;
      const ended = one.IsTerminated && `Ended ${shortDate(InsSub.DateTerm)}`.trim();
      const hasMaximum = typeof AnnualMax === "number" && typeof RemainingAfterPending === "number";
      const hasDeductible = typeof Deductible === "number" && typeof DeductibleRemaining === "number";
      return {
        PatPlanNum: PatPlan.PatPlanNum ?? 0,
        order: isBegun ? "" : (orders[ordinal - 1] ?? `Insurance ${ordinal}`),
        name: [one.Carrier?.CarrierName, InsPlan.GroupName].filter(Boolean).join(", ") || (isBegun ? "Insurance" : ""),
        state: isBegun ? "Not finished" : ended || (PatPlan.IsPending ? "Pending" : ""),
        maximum: hasMaximum
          ? {
              left: wholeDollars(RemainingAfterPending),
              of: wholeDollars(AnnualMax),
              used: AnnualMax > 0 ? Math.min(1, Math.max(0, 1 - RemainingAfterPending / AnnualMax)) : 1,
            }
          : null,
        deductible: !hasDeductible
          ? null
          : Deductible === 0
            ? "None"
            : DeductibleRemaining === 0
              ? "Met"
              : `${dollars(DeductibleRemaining)} left`,
      };
    });
}

/** The patient's discount plan: null without one, undefined when the answer has nothing about it. An ended one still shows, as in the program. */
export function discountPlanOf(
  answer: Pick<Account, "DiscountPlan" | "DiscountPlanSub"> | undefined,
  today: Day,
): { name: string; state: string } | null | undefined {
  const sub = answer?.DiscountPlanSub;
  if (!sub) return sub;
  const isOver = sub.DateTerm && sub.DateTerm < today;
  return { name: answer?.DiscountPlan?.Description ?? "", state: isOver ? `Ended ${shortDate(sub.DateTerm)}` : "" };
}
