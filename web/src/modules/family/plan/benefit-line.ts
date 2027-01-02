// SPDX-License-Identifier: AGPL-3.0-or-later
// A benefit in one line of words, as the Windows app says it while somebody fills in Edit Benefit (BenefitEditRules.GetPreviewText).
import { dollars } from "../../../ui/money";
import { canHaveTeeth } from "./benefits";
import type { Benefit } from "./draft";
import type { PlanLists } from "./usePlan";

const types: Record<Benefit["BenefitType"], string> = {
  ActiveCoverage: "Active Coverage",
  CoInsurance: "Coinsurance",
  Deductible: "Deductible",
  CoPayment: "Copayment",
  Exclusions: "Exclusion",
  Limitations: "Limitation",
  WaitingPeriod: "Waiting Period",
};
const periods: Record<NonNullable<Benefit["TimePeriod"]>, string> = {
  None: "",
  ServiceYear: "Service Year",
  CalendarYear: "Calendar Year",
  Lifetime: "Lifetime",
  Years: "Years",
  NumberInLast12Months: "Last 12 Months",
};
const decisions: Record<NonNullable<Benefit["YearlyMaximum"]>, string> = {
  Undecided: "",
  Counts: "counts toward the yearly maximum",
  Separate: "separate from the yearly maximum",
};

/** "2 per Calendar Year", "through age 18", "every 6 months", "1 visit". The first of them says the time period too. */
function quantityOf({ Quantity, QuantityQualifier = "None", BenefitType }: Benefit, period: string): string {
  if (!Quantity) return QuantityQualifier === "None" ? "" : QuantityQualifier;
  const every = BenefitType === "WaitingPeriod" ? "" : "every ";
  switch (QuantityQualifier) {
    case "NumberOfServices":
      return period
        ? `${Quantity} ${period === periods.NumberInLast12Months ? "in the" : "per"} ${period}`
        : `${Quantity} services`;
    case "AgeLimit":
      return `through age ${Quantity}`;
    case "Visits":
      return `${Quantity} ${Quantity === 1 ? "visit" : "visits"}`;
    case "Years":
      return `${every}${Quantity} years`;
    case "Months":
      return `${every}${Quantity} months`;
    default:
      return `quantity ${Quantity}`;
  }
}

type Named = { [Name in "CovCats" | "CodeGroups" | "ProcedureCodes"]: readonly Partial<PlanLists[Name][number]>[] };

/** `teeth` as they are typed, in the practice's own numbers. */
export function benefitLine(one: Benefit, teeth: string, { CovCats, CodeGroups, ProcedureCodes }: Named): string {
  const { Percent, MonetaryAmt, TreatArea = "None", CoverageLevel } = one;
  const period = periods[one.TimePeriod ?? "None"];
  const quantity = quantityOf(one, period);
  const isPeriodSaid = Boolean(one.Quantity) && one.QuantityQualifier === "NumberOfServices";
  const code = one.CodeNum && ProcedureCodes.find((row) => row.CodeNum === one.CodeNum)?.ProcCode;
  const group = one.CodeGroupNum && CodeGroups.find((row) => row.CodeGroupNum === one.CodeGroupNum)?.GroupName;
  const category = one.CovCatNum && CovCats.find((row) => row.CovCatNum === one.CovCatNum)?.Description;
  const parts = [
    Percent !== null && Percent !== undefined && `${Percent}%`,
    MonetaryAmt !== null && MonetaryAmt !== undefined && dollars(MonetaryAmt),
    quantity,
    !isPeriodSaid && period,
    CoverageLevel !== "None" && CoverageLevel,
    TreatArea !== "None" && `Treatment Area: ${TreatArea}`,
    teeth.trim() && canHaveTeeth(one) && `teeth ${teeth.trim()}`,
    code ? `Code: ${code}` : group ? `Code Group: ${group}` : category ? `Category: ${category}` : "General",
    one.IsPatientOwn && "Patient Override",
    decisions[one.YearlyMaximum ?? "Undecided"],
  ];
  return `${types[one.BenefitType]}: ${parts.filter(Boolean).join(", ")}`;
}
