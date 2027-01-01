// SPDX-License-Identifier: AGPL-3.0-or-later
// The balances of the family, and what belongs to them (docs/pages/account.md, 1.2).
import type { Schemas } from "../../api/types";
import { type Cents, showMoney, toCents } from "../../ui/money";
import type { Lists } from "./lists";
import { cents, currency, date, dollars, plain } from "./words";

type Answer = Schemas["AccountModule"];

export interface Balance {
  id: "0-30" | "31-60" | "61-90" | "90" | "total" | "insurance" | "estimate" | "patient" | "unearned";
  /** What it is called in Open PMS. */
  name: string;
  /** Where it is from, as the API names it. */
  field: string;
  text: string;
  /** The one that is to be paid now. */
  isMain?: boolean;
  /** It waits for somebody. */
  isWaiting?: boolean;
  /** One of the four by age. */
  isAge?: boolean;
}

/** In the order in which they are read: what is to be paid now, how it comes about, and last how old it is. Blank where there is nothing to say. */
export function balances({ Aging: aging, IsFamily }: Answer, lists: Lists): readonly Balance[] {
  if (!aging) return [];
  const show = (value: number) => plain(cents(value));
  // Then the insurance's part is still in the balance, and the balance is what the practice goes by.
  const isWhole = lists.isOn("BalancesDontSubtractIns");
  const main = (value: number) => ({ isMain: true, text: dollars(value) });
  const all: readonly Balance[] = [
    {
      id: "total",
      name: isWhole ? "Balance" : "Total",
      field: "Aging.BalTotal",
      text: show(aging.BalTotal),
      ...(isWhole && main(aging.BalTotal)),
    },
    {
      id: "insurance",
      name: isWhole ? "Ins Pending" : "-InsEst",
      field: "Aging.InsEst + Aging.InsWriteOffEst",
      text: plain(cents(aging.InsEst) + cents(aging.InsWriteOffEst)),
    },
    {
      id: "estimate",
      name: isWhole ? "After Ins" : "=Est Bal",
      field: "Aging.EstBal",
      text: show(aging.EstBal),
      ...(!isWhole && main(aging.EstBal)),
    },
    // Of one patient, so it says nothing about a family.
    { id: "patient", name: "Pat Est Bal", field: "Aging.PatEstBal", text: IsFamily ? "" : show(aging.PatEstBal) },
    {
      id: "unearned",
      name: "Unearned",
      field: "Aging.Unearned",
      text: show(aging.Unearned),
      isWaiting: cents(aging.Unearned) > 0,
    },
    { id: "0-30", name: "0-30", field: "Aging.Bal0To30", text: show(aging.Bal0To30), isAge: true },
    { id: "31-60", name: "31-60", field: "Aging.Bal31To60", text: show(aging.Bal31To60), isAge: true },
    { id: "61-90", name: "61-90", field: "Aging.Bal61To90", text: show(aging.Bal61To90), isAge: true },
    { id: "90", name: "over 90", field: "Aging.BalOver90", text: show(aging.BalOver90), isAge: true },
  ];
  return all.toSorted((one, other) => Number(other.isMain ?? false) - Number(one.isMain ?? false));
}

export interface Table {
  title: string;
  heads: readonly string[];
  rows: readonly (readonly string[])[];
  /** The last row is the sum of the others. */
  hasTotal?: boolean;
}

/** One row for each type, in the order of the practice's list. Types that stand in no account are left out. */
export function unearnedTable({ Aging, Unearned = [] }: Answer, lists: Lists): Table | null {
  if (cents(Aging?.Unearned) === 0) return null;
  const sums = new Map<number, Cents>();
  for (const { UnearnedType, SplitAmt } of Unearned)
    sums.set(UnearnedType, (sums.get(UnearnedType) ?? 0) + toCents(SplitAmt));
  const types = lists.defs("PaySplitUnearnedType").filter((one) => !one.ItemValue && sums.has(one.DefNum));
  return {
    title: "Unearned",
    heads: ["Type", "Amount"],
    rows: types.map((one) => [one.ItemName, showMoney(sums.get(one.DefNum) ?? 0)]),
  };
}

export function estimatesTable({ Aging, InsEstimates = [] }: Answer, lists: Lists): Table | null {
  if (cents(Aging?.InsEst) + cents(Aging?.InsWriteOffEst) === 0) return null;
  const rows = InsEstimates.filter((one) => cents(one.InsPayEst) !== 0 || cents(one.WriteOff) !== 0);
  const sum = (name: "InsPayEst" | "WriteOff") => currency(rows.reduce((all, row) => all + cents(row[name]), 0));
  return {
    title: "InsEst",
    heads: ["DateService", "ProcCode", "InsEst", "WriteOff"],
    rows: [
      ...rows.map((row) => [
        date(row.DateService),
        lists.code(row.CodeNum)?.ProcCode ?? "",
        currency(cents(row.InsPayEst)),
        currency(cents(row.WriteOff)),
      ]),
      ["Total", "", sum("InsPayEst"), sum("WriteOff")],
    ],
    hasTotal: true,
  };
}

/** "1,050.00 of 1,500.00": what the first plan still pays this year. Nothing without a plan, or where the plan has no limit. */
export function leftOfPrimary({ BenefitsLeft }: Answer): string | null {
  const [first] = BenefitsLeft ?? [];
  const isKnown = (value: number | null | undefined) => value !== null && value !== undefined;
  if (!first || !isKnown(first.Remaining) || !isKnown(first.AnnualMax)) return null;
  return `${showMoney(cents(first.Remaining))} of ${showMoney(cents(first.AnnualMax))}`;
}

/** What insurance still pays this year, of the first two coverages that the API names, whose plan is there; or what is left of the discount plan. */
export function remaining(answer: Answer): { name: string; tables: readonly Table[] } {
  const show = (value: number | null | undefined) =>
    value === null || value === undefined ? "" : plain(toCents(value));
  if (answer.DiscountPlanSub) {
    const used = answer.DiscountPlanUsed;
    const most = answer.DiscountPlan?.AnnualMax;
    // −1 stands for a plan without a limit. Without `used` the patient has no discount plan today.
    const hasMost = typeof used === "number" && most !== undefined && most !== -1;
    return {
      name: "DPlan Rem",
      tables: [
        {
          title: "Discount Plan",
          heads: [],
          rows: [
            ["Annual Max", hasMost ? show(most) : ""],
            ["Adj Used", show(used)],
            ["Adj Remaining", hasMost ? plain(toCents(most) - toCents(used)) : ""],
          ],
        },
      ],
    };
  }
  const [first, second] = answer.BenefitsLeft ?? [];
  const row = (name: string, field: Exclude<keyof Schemas["PatPlanBenefitsLeft"], "PatPlanNum">) => [
    name,
    show(first?.[field]),
    show(second?.[field]),
  ];
  const heads = ["", "Primary", "Secondary"];
  return {
    name: "Ins Rem",
    tables: [
      {
        title: "Family Insurance",
        heads,
        rows: [row("Annual Max", "FamilyAnnualMax"), row("Fam Ded", "FamilyDeductible")],
      },
      {
        title: "Individual Insurance",
        heads,
        rows: [
          row("Annual Max", "AnnualMax"),
          row("Deductible", "Deductible"),
          row("Ded Remain", "DeductibleRemaining"),
          row("Ins Used", "InsUsed"),
          row("Pending", "PendingInsEst"),
          row("Remaining", "Remaining"),
        ],
      },
    ],
  };
}
