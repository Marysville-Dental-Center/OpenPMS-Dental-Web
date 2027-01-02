// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { benefitLine } from "./benefit-line";
import type { Benefit } from "./draft";

const lists = {
  CovCats: [{ CovCatNum: 1, Description: "Preventive" }],
  CodeGroups: [{ CodeGroupNum: 2, GroupName: "Sealants" }],
  ProcedureCodes: [{ CodeNum: 3, ProcCode: "EX001" }],
};
const [category, group, code] = [{ CovCatNum: 1 }, { CodeGroupNum: 2 }, { CodeNum: 3 }];
const limit = { BenefitType: "Limitations" } as const;
const yearly = { TimePeriod: "CalendarYear", QuantityQualifier: "NumberOfServices" } as const;

// The first twelve are the Windows app's own cases (BenefitEditRulesTests, EditBenefitAgeLimitTeethTests), the others are read from its code.
const cases: readonly (readonly [Partial<Benefit>, string, string])[] = [
  [
    { ...limit, ...yearly, Quantity: 2, CoverageLevel: "Individual", ...category },
    "",
    "Limitation: 2 per Calendar Year, Individual, Category: Preventive",
  ],
  [
    { BenefitType: "CoInsurance", Percent: 80, TimePeriod: "CalendarYear", ...category },
    "",
    "Coinsurance: 80%, Calendar Year, Category: Preventive",
  ],
  [
    { BenefitType: "Deductible", MonetaryAmt: 50, TimePeriod: "ServiceYear", CoverageLevel: "Family" },
    "",
    "Deductible: $50.00, Service Year, Family, General",
  ],
  [
    { ...limit, Quantity: 18, QuantityQualifier: "AgeLimit", ...group },
    "",
    "Limitation: through age 18, Code Group: Sealants",
  ],
  [{ ...limit, Quantity: 5, QuantityQualifier: "Years", ...code }, "", "Limitation: every 5 years, Code: EX001"],
  [
    { BenefitType: "WaitingPeriod", Quantity: 6, QuantityQualifier: "Months", ...category },
    "",
    "Waiting Period: 6 months, Category: Preventive",
  ],
  [
    {
      ...limit,
      ...yearly,
      Quantity: 2,
      TimePeriod: "NumberInLast12Months",
      TreatArea: "Tooth",
      ...group,
      IsPatientOwn: true,
    },
    "",
    "Limitation: 2 in the Last 12 Months, Treatment Area: Tooth, Code Group: Sealants, Patient Override",
  ],
  [{ BenefitType: "Exclusions", ...code }, "2,15", "Exclusion: teeth 2,15, Code: EX001"],
  [{ ...limit, MonetaryAmt: 1500 }, "2,15", "Limitation: $1,500.00, General"],
  [{ BenefitType: "Exclusions", ...category, ...group, ...code }, "", "Exclusion: Code: EX001"],
  [
    { ...limit, Quantity: 18, QuantityQualifier: "AgeLimit", ...group },
    " 2,15 ",
    "Limitation: through age 18, teeth 2,15, Code Group: Sealants",
  ],
  [{ ...limit, ...yearly, Quantity: 2, ...group }, "2,15", "Limitation: 2 per Calendar Year, Code Group: Sealants"],
  [
    { ...limit, MonetaryAmt: 900, TimePeriod: "Lifetime", ...category, YearlyMaximum: "Separate" },
    "",
    "Limitation: $900.00, Lifetime, Category: Preventive, separate from the yearly maximum",
  ],
  [
    { ...limit, MonetaryAmt: 900, ...category, YearlyMaximum: "Counts" },
    "",
    "Limitation: $900.00, Category: Preventive, counts toward the yearly maximum",
  ],
  [
    { ...limit, MonetaryAmt: 900, ...category, YearlyMaximum: "Undecided" },
    "",
    "Limitation: $900.00, Category: Preventive",
  ],
  [{ ...limit, Quantity: 1, QuantityQualifier: "Visits" }, "", "Limitation: 1 visit, General"],
  [{ BenefitType: "CoPayment", Quantity: 3, QuantityQualifier: "Visits" }, "", "Copayment: 3 visits, General"],
  [{ BenefitType: "WaitingPeriod", Quantity: 1, QuantityQualifier: "Years" }, "", "Waiting Period: 1 years, General"],
  [{ ...limit, Quantity: 2, QuantityQualifier: "NumberOfServices" }, "", "Limitation: 2 services, General"],
  [{ ...limit, ...yearly }, "", "Limitation: NumberOfServices, Calendar Year, General"],
  [{ ...limit, Quantity: 4, TimePeriod: "Years" }, "", "Limitation: quantity 4, Years, General"],
  [{ BenefitType: "CoInsurance", Percent: 0 }, "", "Coinsurance: 0%, General"],
  [{ BenefitType: "ActiveCoverage" }, "", "Active Coverage: General"],
];

test.each(cases)("%j, teeth %j", (one, teeth, line) => {
  expect(benefitLine({ BenefitType: "Limitations", CoverageLevel: "None", ...one }, teeth, lists)).toBe(line);
});
