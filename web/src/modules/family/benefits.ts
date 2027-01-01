// SPDX-License-Identifier: AGPL-3.0-or-later
// The benefits of all plans side by side: one row for each kind.
import type { Schemas } from "../../api/types";
import type { Lists } from "./lists";
import { wholeAmount } from "./words";

type Benefit = Schemas["Benefit"];

const levels: readonly Schemas["BenefitCoverageLevel"][] = ["None", "Individual", "Family"];
const types: readonly Schemas["InsBenefitType"][] = [
  "ActiveCoverage",
  "CoInsurance",
  "Deductible",
  "CoPayment",
  "Exclusions",
  "Limitations",
  "WaitingPeriod",
];
const periods: readonly Schemas["BenefitTimePeriod"][] = [
  "None",
  "ServiceYear",
  "CalendarYear",
  "Lifetime",
  "Years",
  "NumberInLast12Months",
];
const quantities: readonly Schemas["BenefitQuantity"][] = [
  "None",
  "NumberOfServices",
  "AgeLimit",
  "Visits",
  "Years",
  "Months",
];

const isYear = (one: Benefit) => one.TimePeriod === "ServiceYear" || one.TimePeriod === "CalendarYear";
const isEmpty = (number: number | undefined) => number === undefined || number === -1;

const categoryOrder = (one: Benefit, lists: Lists) => lists.find("CovCats", "CovCatNum", one.CovCatNum)?.CovOrder ?? -1;
const groupOf = (one: Benefit, lists: Lists) => lists.find("CodeGroups", "CodeGroupNum", one.CodeGroupNum);
const codeOf = (one: Benefit, lists: Lists) => lists.find("ProcedureCodes", "CodeNum", one.CodeNum);

function compare(one: Benefit, other: Benefit, lists: Lists): number {
  const code = (benefit: Benefit) => codeOf(benefit, lists)?.ProcCode ?? "";
  const byCode = code(one) < code(other) ? -1 : code(one) > code(other) ? 1 : 0;
  return (
    levels.indexOf(one.CoverageLevel ?? "None") - levels.indexOf(other.CoverageLevel ?? "None") ||
    types.indexOf(one.BenefitType ?? "ActiveCoverage") - types.indexOf(other.BenefitType ?? "ActiveCoverage") ||
    (one.CovCatNum && other.CovCatNum ? categoryOrder(one, lists) - categoryOrder(other, lists) : 0) ||
    (groupOf(one, lists)?.ItemOrder ?? -1) - (groupOf(other, lists)?.ItemOrder ?? -1) ||
    byCode ||
    // A service year and a calendar year are the same here.
    (isYear(one) && isYear(other)
      ? 0
      : periods.indexOf(one.TimePeriod ?? "None") - periods.indexOf(other.TimePeriod ?? "None")) ||
    quantities.indexOf(one.QuantityQualifier ?? "None") - quantities.indexOf(other.QuantityQualifier ?? "None") ||
    // What is set for the patient stands before the plan's own.
    Number(!one.PatPlanNum) - Number(!other.PatPlanNum)
  );
}

/** Of the same kind: they share a row, each in the column of its plan. */
const kindOf = (one: Benefit): string =>
  [
    one.CoverageLevel,
    one.BenefitType,
    one.CovCatNum || 0,
    one.CodeGroupNum || 0,
    one.CodeNum || 0,
    isYear(one) ? "Year" : one.TimePeriod,
    one.QuantityQualifier,
    Boolean(one.PatPlanNum),
    Boolean(one.PlanNum),
  ].join(" ");

/** The code, the code group or the category that a benefit is for. */
function scope(one: Benefit, lists: Lists): string {
  const code = codeOf(one, lists);
  if (code) return `${code.ProcCode}-${code.AbbrDesc}`;
  const category = lists.find("CovCats", "CovCatNum", one.CovCatNum);
  return category?.Description ?? groupOf(one, lists)?.GroupName ?? "";
}

const isAgeLimit = (one: Benefit): boolean =>
  Boolean(one.CodeGroupNum) &&
  one.BenefitType === "Limitations" &&
  isEmpty(one.MonetaryAmt) &&
  isEmpty(one.Percent) &&
  !one.PatPlanNum &&
  one.QuantityQualifier === "AgeLimit" &&
  (one.CoverageLevel ?? "None") === "None";

function isFrequency(one: Benefit): boolean {
  if (one.BenefitType !== "Limitations" || !isEmpty(one.MonetaryAmt) || !isEmpty(one.Percent)) return false;
  if ((one.CoverageLevel ?? "None") !== "None") return false;
  if (one.QuantityQualifier === "Months" || one.QuantityQualifier === "Years")
    return (one.TimePeriod ?? "None") === "None";
  return one.QuantityQualifier === "NumberOfServices" && (isYear(one) || one.TimePeriod === "NumberInLast12Months");
}

function labelOf(one: Benefit, lists: Lists): string {
  const hasNoQuantity = (one.QuantityQualifier ?? "None") === "None";
  const isOrtho = lists.find("CovCats", "CovCatNum", one.CovCatNum)?.EbenefitCat === "Orthodontics";
  const what = () => {
    if (one.BenefitType === "CoInsurance" && !isEmpty(one.Percent)) return `${scope(one, lists)} %`;
    if (one.BenefitType === "Deductible") return `Deductible ${scope(one, lists)}`;
    // Also the limit of a single code, group or category: what it is for stands behind its amount.
    if (one.BenefitType === "Limitations" && hasNoQuantity && isYear(one)) return "Annual Max";
    if (one.BenefitType === "Limitations" && hasNoQuantity && isOrtho && one.TimePeriod === "Lifetime")
      return "Ortho Max";
    if (isAgeLimit(one)) return `${groupOf(one, lists)?.GroupName ?? ""} age limit`;
    if (isFrequency(one)) return `${groupOf(one, lists)?.GroupName ?? ""} frequency`;
    return one.BenefitType ?? "";
  };
  return [one.PatPlanNum && "(pat)", one.CoverageLevel === "Family" && "Fam", what().trim()].filter(Boolean).join(" ");
}

const some = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;

function wordsFor(one: Benefit, lists: Lists): string {
  const { Quantity: count = 0, QuantityQualifier: quantity = "None" } = one;
  const isAge = isAgeLimit(one);
  if (one.BenefitType === "WaitingPeriod" && (quantity === "Months" || quantity === "Years")) {
    const category = lists.find("CovCats", "CovCatNum", one.CovCatNum)?.Description ?? "";
    return `${category} Wait ${some(count, quantity === "Months" ? "Month" : "Year")}`.trim();
  }
  const howMany = () => {
    if (quantity === "NumberOfServices")
      return one.TimePeriod === "NumberInLast12Months"
        ? `${count} times in the last 12 months`
        : `${count} times per ${one.TimePeriod ?? "None"}`;
    if (quantity === "Months") return `Every ${some(count, "month")}`;
    if (quantity === "Years") return `Every ${some(count, "year")}`;
    return [quantity !== "None" && !isAge && quantity, count !== 0 && count, isAge && "years old"]
      .filter(Boolean)
      .join(" ");
  };
  return [
    !isEmpty(one.Percent) && `${one.Percent}%`,
    !isEmpty(one.MonetaryAmt) && wholeAmount(one.MonetaryAmt ?? 0),
    (one.BenefitType === "Exclusions" || one.BenefitType === "Limitations") && !isAge && scope(one, lists),
    howMany(),
    one.YearlyMaximum === "Counts" && "counts toward the yearly maximum",
    one.YearlyMaximum === "Separate" && "separate from the yearly maximum",
  ]
    .filter(Boolean)
    .join(" ");
}

export interface Plan {
  PatPlanNum: number | undefined;
  PlanNum: number | null | undefined;
}

/** A row for each kind, with a value, or a blank, for each plan. */
export function benefitRows(
  benefits: readonly Benefit[],
  plans: readonly Plan[],
  lists: Lists,
): readonly { label: string; values: readonly string[] }[] {
  const kinds = new Map<string, (Benefit | undefined)[][]>();
  for (const benefit of benefits)
    plans.forEach((plan, column) => {
      const isHere =
        (benefit.PatPlanNum && benefit.PatPlanNum === plan.PatPlanNum) ||
        (benefit.PlanNum && benefit.PlanNum === plan.PlanNum);
      if (!isHere) return;
      const kind = kindOf(benefit);
      const rows = kinds.get(kind) ?? [];
      kinds.set(kind, rows);
      // Two of one kind in the same plan: the second gets a row of its own.
      let row = rows[0]?.[column] ? undefined : rows[0];
      if (!row) {
        row = plans.map(() => undefined);
        rows.push(row);
      }
      row[column] = benefit;
    });
  return [...kinds.values()]
    .flat()
    .map((row) => ({ row, first: row.find((one) => one !== undefined) ?? {} }))
    .toSorted((one, other) => compare(one.first, other.first, lists))
    .map(({ row, first }) => ({
      label: labelOf(first, lists),
      values: row.map((one) => (one ? wordsFor(one, lists) : "")),
    }));
}
