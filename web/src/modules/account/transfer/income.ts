// SPDX-License-Identifier: AGPL-3.0-or-later
// Income transfer: with which provider a family's money is, what is owed to whom, and what a transfer would move. What is moved the API works out.
import type { Operations, Schemas } from "../../../api/types";
import { toothShown } from "../../../app/teeth";
import type { Day } from "../../../ui/dates";
import type { Cents } from "../../../ui/money";
import type { Lists } from "../lists";
import { isEnforced } from "../payments/splits";
import { cents, nameLF } from "../words";

export type Charges = Schemas["AccountCharges"];
type Charge = Schemas["AccountCharge"];
type Made = Schemas["IncomeTransferMade"];
export type Logic = "Rigorous" | "Fifo";

export interface Line {
  key: string;
  text: string;
  amount: Cents;
  /** With those above it in the group. */
  balance: Cents;
}
export interface Group {
  key: string;
  PatNum: number;
  provider: string;
  patient: string;
  clinic: string;
  charges: Cents;
  credits: Cents;
  balance: Cents;
  lines: readonly Line[];
}

const nameFor = ({ Patients }: Pick<Charges, "Patients">, PatNum: number): string =>
  nameLF(Patients.find((one) => one.PatNum === PatNum)) || `Patient ${PatNum}`;

function procedureText(charge: Charge, lists: Lists): string {
  const { Procedure } = charge;
  if (!Procedure) return "";
  const tooth = toothShown(Procedure.ToothNum, lists.numbering);
  const place = tooth ? `#${tooth}${Procedure.Surf ? `-${Procedure.Surf}` : ""}` : Procedure.Surf;
  const what = Procedure.Descript || (lists.code(Procedure.CodeNum)?.ProcCode ?? "");
  return `Proc: ${[place, what].filter(Boolean).join(" ")}`;
}
/** As the window names it. */
export function chargeText(charge: Charge, lists: Lists): string {
  switch (charge.Type) {
    case "PaySplit":
      return charge.UnearnedType ? lists.defName(charge.UnearnedType) || "Unearned" : "Unallocated";
    case "Procedure":
      return procedureText(charge, lists);
    case "Adjustment":
      return "Adjustment";
    case "PayPlanCharge":
      return ["PayPlanCharge", procedureText(charge, lists) || (charge.AdjNum ? "Adjustment" : "")]
        .filter(Boolean)
        .join(", ");
  }
}

/** By patient, provider and clinic. A group that comes to nothing isn't there. */
export function groupsOf(of: Pick<Charges, "Charges" | "Patients">, lists: Lists): readonly Group[] {
  const all = new Map<string, Charge[]>();
  for (const one of of.Charges) {
    const key = [one.PatNum, one.ProvNum ?? 0, one.ClinicNum ?? 0].join(" ");
    all.set(key, [...(all.get(key) ?? []), one]);
  }
  return [...all].flatMap(([key, charges]) => {
    const amounts = charges.map(({ LeftAttached }) => cents(LeftAttached));
    const balance = amounts.reduce((sum, one) => sum + one, 0);
    const [first] = charges;
    if (!first || balance === 0) return [];
    let soFar = 0;
    const lines = charges.flatMap((one, at): Line[] => {
      const amount = amounts[at] ?? 0;
      // An adjustment that counts at its procedure says nothing by itself.
      if (amount === 0 && one.Type === "Adjustment" && one.ProcNum) return [];
      soFar += amount;
      return [{ key: `${key} ${at}`, text: chargeText(one, lists), amount, balance: soFar }];
    });
    const sumOf = (fits: (amount: Cents) => boolean) => amounts.filter(fits).reduce((sum, one) => sum + one, 0);
    return [
      {
        key,
        PatNum: first.PatNum,
        provider: lists.provider(first.ProvNum),
        patient: nameFor(of, first.PatNum),
        clinic: lists.clinic(first.ClinicNum)?.Abbr ?? "",
        charges: sumOf((one) => one > 0),
        credits: sumOf((one) => one < 0),
        balance,
        lines,
      },
    ];
  });
}

/** Why a transfer can't be made now. Where the account has a problem it can be pressed, and the API says what it is. */
export function transferOff(of: Charges, lists: Lists, logic: Logic): string | undefined {
  if (logic === "Fifo" && isEnforced(lists)) return "Not where the practice enforces rigorous accounting fully.";
  const can = logic === "Fifo" ? of.CanTransferFifo : of.CanTransfer;
  return of.Problems.length > 0 || can ? undefined : "There is nothing to transfer.";
}

export const previewBody = (
  PatNum: number,
  DateAsOf: Day,
  Logic: Logic,
): Operations["createIncomeTransfer"]["Body"] => ({ PatNum, DateAsOf, Logic, PreviewOnly: true });
/** What was shown, and nothing else: with another account by now the API says so. */
export const transferBody = (
  PatNum: number,
  DateAsOf: Day,
  Logic: Logic,
  Basis: string,
  ClinicNum: number,
): Operations["createIncomeTransfer"]["Body"] => ({
  PatNum,
  DateAsOf,
  Logic,
  Basis,
  ...(ClinicNum > 0 && { ClinicNum }),
});

export interface Move {
  key: number;
  amount: Cents;
  /** "EXAM, Demo, Ines: Proc: #19 Filling" */
  where: string;
}
/** What goes away from somebody, and what somebody gets. Both come to the same. */
export function movesOf(
  { Splits }: Pick<Made, "Splits">,
  of: Charges,
  lists: Lists,
): { from: readonly Move[]; to: readonly Move[]; sum: Cents } {
  const isOf = (one: Charge, split: Made["Splits"][number]) =>
    (split.ProcNum && one.ProcNum === split.ProcNum && one.Type !== "PaySplit") ||
    (split.AdjNum && one.AdjNum === split.AdjNum && one.Type !== "PaySplit") ||
    (split.PayPlanChargeNum && one.PayPlanChargeNum === split.PayPlanChargeNum);
  const all = Splits.map((split, key): Move => {
    const charge = of.Charges.find((one) => isOf(one, split));
    const unearned = split.UnearnedType ? lists.defName(split.UnearnedType) || "Unearned" : "Unallocated";
    const what = charge ? chargeText(charge, lists) : unearned;
    const who = [lists.provider(split.ProvNum) || "No provider", nameFor(of, split.PatNum)].join(", ");
    return { key, amount: cents(split.SplitAmt), where: `${who}: ${what}` };
  });
  const to = all.filter(({ amount }) => amount > 0);
  return { from: all.filter(({ amount }) => amount < 0), to, sum: to.reduce((sum, { amount }) => sum + amount, 0) };
}
