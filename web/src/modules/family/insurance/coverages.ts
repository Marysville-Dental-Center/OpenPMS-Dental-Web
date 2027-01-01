// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient's insurance in full: each coverage with its plan, its benefits and its history. Amounts are the API's own.
import type { Schemas } from "../../../api/types";
import { type Day, shortDate } from "../../../ui/dates";
import { isBegun, leftOf, marks, type PlanCard, unfinished } from "../coverage";
import { insuranceTable, type PlanRow } from "../insurance-rows";
import type { Lists } from "../lists";
import { amount } from "../words";

type Answer = Schemas["FamilyModule"];
type Item = Schemas["PatPlanSummaryItem"];

export interface Line {
  label: string;
  value: string;
  isAlert?: boolean;
}

export interface Coverage {
  PatPlan: Schemas["PatPlan"];
  PatPlanNum: number;
  PlanNum: number;
  InsSubNum: number;
  title: string;
  /** Without one somebody is probably making it right now. */
  hasCarrier: boolean;
  /** Begun and never saved: to be finished, or removed. */
  isUnfinished: boolean;
  marks: readonly string[];
  facts: readonly Line[];
  /** "Calendar Year" or when the service year begins. */
  period: string;
  /** The benefits that are one amount or one percentage. */
  figures: readonly Line[];
  /** The others, in words: how often, up to which age, waiting periods. */
  limits: readonly Line[];
  history: readonly Line[];
  /** Nothing until the amounts are there. */
  left: PlanCard["left"];
  amounts: readonly Line[];
}

const isFigure = (value: string): boolean => /^(\$[\d,.]+|\d+%)$/.test(value);
const money = (value: number | null | undefined): string => (typeof value === "number" ? amount(value) : "");

/** The boxes of Insurance Remaining. What the plan has no amount for stays empty. */
export const amountsOf = (item: Item): readonly Line[] => [
  { label: "Annual Max", value: money(item.AnnualMax) },
  { label: "Ins Used", value: money(item.InsUsed) },
  { label: "Pending", value: money(item.PendingInsEst) },
  { label: "Remaining", value: money(item.RemainingAfterPending) },
  { label: "Deductible", value: money(item.Deductible) },
  { label: "Ded Remain", value: money(item.DeductibleRemaining) },
  { label: "Fam Annual Max", value: money(item.FamilyAnnualMax) },
  { label: "Fam Ded", value: money(item.FamilyDeductible) },
];

const isBenefit = (row: PlanRow) => row.key.startsWith("benefit ");
const isHistory = (row: PlanRow) => row.key.startsWith("history ");
/** They stand elsewhere on the card. */
const apart = new Set(["Benefit Period", "Pending"]);

/** In the patient's order. */
export function coveragesOf(
  answer: Answer,
  items: readonly Item[] | undefined,
  lists: Lists,
  today: Day,
): readonly Coverage[] {
  const all = (answer.Insurance?.find((one) => one.PatNum === answer.PatNum)?.Items ?? []).toSorted(
    (one, other) => (one.PatPlan.Ordinal ?? 0) - (other.PatPlan.Ordinal ?? 0),
  );
  if (all.length === 0) return [];
  const { rows } = insuranceTable(answer, lists, today);
  const names = marks(all);
  return all.map(({ PatPlan, InsPlan, InsSub, Carrier }, at) => {
    const { PatPlanNum = 0 } = PatPlan;
    const column = `plan ${PatPlanNum}`;
    const lines = (of: (row: PlanRow) => boolean): Line[] =>
      rows.filter(of).map((row) => ({
        label: row.label,
        value: row.values[column] ?? "",
        ...(row.isNote && { isAlert: true }),
      }));
    const isUnfinished = isBegun({ InsPlan, Carrier });
    const benefits = lines(isBenefit).filter((one) => one.value);
    const item = items?.find((one) => one.PatPlan.PatPlanNum === PatPlanNum);
    return {
      PatPlan,
      PatPlanNum,
      PlanNum: InsPlan.PlanNum ?? 0,
      InsSubNum: InsSub.InsSubNum ?? 0,
      title: InsPlan.GroupName || Carrier.CarrierName || (isUnfinished ? unfinished.title : ""),
      hasCarrier: Boolean(Carrier.CarrierNum),
      isUnfinished,
      marks: [
        isUnfinished ? unfinished.mark : (names[at] ?? ""),
        PatPlan.IsPending ? "Pending" : "",
        item?.IsTerminated ? "Ended" : "",
      ].filter(Boolean),
      facts: lines((row) => !isBenefit(row) && !isHistory(row) && !apart.has(row.key)),
      period: rows.find((row) => row.key === "Benefit Period")?.values[column] ?? "",
      figures: benefits.filter((one) => isFigure(one.value)),
      limits: benefits.filter((one) => !isFigure(one.value)),
      history: lines(isHistory),
      left: item && leftOf(item),
      amounts: item ? amountsOf(item) : [],
    };
  });
}

/** How many services a year are paid for, and how many of them are left. */
export const serviceLimits = ({ ServiceLimits = [] }: Item, lists: Lists) =>
  ServiceLimits.map((one) => ({
    key: one.BenefitNum,
    category: lists.find("CovCats", "CovCatNum", one.CovCatNum)?.Description ?? "",
    quantity: one.Quantity,
    used: one.Used,
    left: Math.max(0, one.Quantity - one.Used),
  }));

export const dayOrNever = (day: Day | null | undefined): string => (day && day >= "1880" ? shortDate(day) : "Never");
