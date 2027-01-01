// SPDX-License-Identifier: AGPL-3.0-or-later
// The payment plans beside the ledger (docs/pages/account.md, 1.5). Every amount is the API's.
import type { Schemas } from "../../api/types";
import type { Column, Look } from "../../ui/grid/arrange";
import type { RowLook } from "../../ui/grid/Grid";
import type { Lists } from "./lists";
import { due, planLook } from "./looks";
import { amount, cents, date, nameLF, type People } from "./words";

export type PayPlan = Schemas["AccountPayPlan"];

export const payPlanKey = (plan: PayPlan): string =>
  plan.PayPlanNum ? `plan ${plan.PayPlanNum}` : `installment ${plan.InstallmentPlanNum}`;

/** Which ones show: of the patient or the family, and closed ones only when asked for or not paid off. */
export function payPlansShown(
  { PatNum, IsFamily, PayPlans = [] }: Schemas["AccountModule"],
  showsCompleted: boolean,
): readonly PayPlan[] {
  const isOwn = IsFamily || PayPlans.some((plan) => plan.PatNum === PatNum || plan.Guarantor === PatNum);
  if (!isOwn) return [];
  return PayPlans.filter((plan) => showsCompleted || !plan.IsClosed || cents(plan.Balance) !== 0);
}

/** There are completed ones that don't show, so the box for them makes sense. */
export const hasCompleted = (answer: Schemas["AccountModule"]): boolean =>
  payPlansShown(answer, true).length > payPlansShown(answer, false).length;

const types: Readonly<Record<PayPlan["Type"], string>> = {
  Dynamic: "DPP",
  Patient: "PP",
  Insurance: "Ins",
  Installment: "IP",
};

/** An installment plan belongs to the guarantor. */
const isMisplaced = ({ Type, PatNum }: PayPlan, guarantor: number) => Type === "Installment" && PatNum !== guarantor;

export const payPlanLook = ({ IsClosed, IsOvercharged }: PayPlan): RowLook | undefined =>
  planLook({ isClosed: IsClosed, isOvercharged: Boolean(IsOvercharged) });

export function payPlanColumns(lists: Lists, people: People, guarantor: number): readonly Column<PayPlan>[] {
  const hidesDue = lists.isOn("PayPlanHideDueNow");
  const isAlarming = [1, 3, 4].includes(lists.payPlansVersion);
  const money = (
    id: "Principal" | "TotalCost" | "Paid" | "PrincipalPaid" | "Balance",
    head: string,
    width: number,
  ) => ({
    id,
    head,
    width,
    align: "right" as const,
    // An installment plan has none of them.
    text: (plan: PayPlan) => (plan[id] === undefined ? "" : amount(plan[id])),
    sortBy: (plan: PayPlan) => (plan[id] === undefined ? null : cents(plan[id])),
  });
  const last: Column<PayPlan> = {
    id: "Due",
    head: hidesDue ? "Closed" : "Due Now",
    width: hidesDue ? 51 : 60,
    align: hidesDue ? "left" : "right",
    text: (plan) => {
      if (plan.IsClosed) return "Closed";
      if (hidesDue) return "";
      return plan.Due === undefined && plan.Type !== "Installment" ? "" : amount(plan.Due);
    },
    sortBy: (plan) => (plan.IsClosed || hidesDue ? null : cents(plan.Due)),
    look: (plan): Look | undefined =>
      isAlarming && !hidesDue && !plan.IsClosed && plan.Type !== "Insurance" ? due() : undefined,
  };
  return [
    { id: "Date", head: "Date", width: 84, text: (plan) => date(plan.Date), sortBy: (plan) => plan.Date },
    {
      id: "Guarantor",
      head: "Guarantor",
      width: 78,
      grow: 1,
      isWrapped: true,
      text: (plan) => {
        if (isMisplaced(plan, guarantor)) return "Invalid Guarantor";
        const hasOne = plan.Type === "Patient" || plan.Type === "Dynamic";
        return hasOne ? nameLF(people.get(plan.Guarantor ?? 0)) : "";
      },
      look: (plan) => (isMisplaced(plan, guarantor) ? due() : undefined),
    },
    {
      id: "Patient",
      head: "Patient",
      width: 77,
      grow: 1,
      isWrapped: true,
      text: (plan) => nameLF(people.get(plan.PatNum)),
    },
    {
      id: "Type",
      head: "Type",
      width: 38,
      text: (plan) => types[plan.Type],
      hint: (plan) => (plan.IsOvercharged ? "More was charged than this plan may charge." : undefined),
    },
    {
      id: "Category",
      head: "Category",
      width: 60,
      isWrapped: true,
      text: (plan) => (plan.PlanCategory ? lists.defName(plan.PlanCategory) : "None"),
    },
    money("Principal", "Principal", 60),
    money("TotalCost", "Total Cost", 63),
    money("Paid", "Paid", 51),
    money("PrincipalPaid", "PrincPaid", 60),
    money("Balance", "Balance", 60),
    last,
  ];
}
