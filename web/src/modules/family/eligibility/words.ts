// SPDX-License-Identifier: AGPL-3.0-or-later
// A benefit in words, for what the plan has now and what it will have.
import type { Benefit } from "../plan/draft";
import { amount } from "../words";

const periods: Readonly<Record<NonNullable<Benefit["TimePeriod"]>, string>> = {
  None: "",
  ServiceYear: "per service year",
  CalendarYear: "per calendar year",
  Lifetime: "in a lifetime",
  Years: "in years",
  NumberInLast12Months: "in the last 12 months",
};
const some = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function counted({ QuantityQualifier, Quantity = 0 }: Benefit): string {
  if (QuantityQualifier === "Years") return `Every ${some(Quantity, "year")}`;
  if (QuantityQualifier === "Months") return `Every ${some(Quantity, "month")}`;
  if (QuantityQualifier === "AgeLimit") return `Through age ${Quantity}`;
  if (QuantityQualifier === "Visits") return some(Quantity, "visit");
  return QuantityQualifier === "NumberOfServices" ? some(Quantity, "time") : "";
}

export const benefitWords = (one: Benefit): string =>
  [
    typeof one.Percent === "number" && `${one.Percent}%`,
    typeof one.MonetaryAmt === "number" && amount(one.MonetaryAmt),
    counted(one),
    one.BenefitType === "Exclusions" && "Excluded",
    periods[one.TimePeriod ?? "None"],
    one.CoverageLevel === "Family" && "for the family",
    one.IsPatientOwn && "for this patient only",
  ]
    .filter(Boolean)
    .join(" ");
