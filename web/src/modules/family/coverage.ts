// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance in short: a card for each coverage. What is left of the year is the API's own number (getPatientInsuranceSummary).
import type { Schemas } from "../../api/types";
import { amount, nameFL } from "./words";

type Item = Schemas["PatPlanSummaryItem"];

export interface CoverageCard {
  PatPlanNum: number;
  /** Primary, Secondary, Other 3, or Medical. */
  mark: string;
  title: string;
  carrier: string;
  isPending: boolean;
  isTerminated: boolean;
  /** Nothing when the plan has no yearly maximum. */
  left?: {
    amount: string;
    of: string;
    /** 0 to 1, for the bar. */
    share: number;
  };
  rows: readonly { label: string; value: string }[];
}

/** A medical plan isn't counted among the dental ones. */
function marks(items: readonly Item[]): readonly string[] {
  let dental = 0;
  return items.map(({ InsPlan }) => {
    if (InsPlan.IsMedical) return "Medical";
    dental += 1;
    return ["Primary", "Secondary"][dental - 1] ?? `Other ${dental}`;
  });
}

function leftOf({ AnnualMax, Remaining }: Item): CoverageCard["left"] {
  if (typeof AnnualMax !== "number" || typeof Remaining !== "number") return undefined;
  return {
    amount: amount(Remaining),
    of: amount(AnnualMax),
    share: AnnualMax > 0 ? Math.min(1, Math.max(0, Remaining / AnnualMax)) : 0,
  };
}

/** "LifePartner" is "Life Partner". */
export const relationship = (one: Schemas["Relat"] = "Self"): string => one.replaceAll(/(?<=[a-z])(?=[A-Z])/g, " ");

export function coverageCards(items: readonly Item[]): readonly CoverageCard[] {
  const inOrder = items.toSorted((one, other) => (one.PatPlan.Ordinal ?? 0) - (other.PatPlan.Ordinal ?? 0));
  const names = marks(inOrder);
  return inOrder.map((item, at) => {
    const { PatPlan, InsSub, InsPlan, Carrier } = item;
    const carrier = Carrier?.CarrierName ?? "";
    const left = leftOf(item);
    return {
      PatPlanNum: PatPlan.PatPlanNum ?? 0,
      mark: names[at] ?? "",
      title: InsPlan.GroupName || carrier,
      carrier: InsPlan.GroupName ? carrier : "",
      isPending: PatPlan.IsPending ?? false,
      isTerminated: item.IsTerminated,
      ...(left && { left }),
      rows: [
        { label: "Subscriber", value: item.Subscriber ? nameFL(item.Subscriber) : (item.SubscriberName ?? "") },
        // The one of this patient counts, when there is one.
        { label: "Subscriber ID", value: PatPlan.PatID || InsSub.SubscriberID || "" },
        { label: "Rel'ship to Sub", value: relationship(PatPlan.Relationship) },
        { label: "Group Number", value: InsPlan.GroupNum ?? "" },
        { label: "Ins Plan Note", value: InsPlan.PlanNote ?? "" },
        { label: "Subscriber Note", value: InsSub.SubscNote ?? "" },
      ].filter((row) => row.value),
    };
  });
}
