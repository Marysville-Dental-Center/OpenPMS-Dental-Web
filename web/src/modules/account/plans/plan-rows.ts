// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment plan as it stands: its charges with what was paid on them, those to come, and its figures. The running balance is the only thing
// that is worked out here, from what shows.
import type { Schemas } from "../../../api/types";
import { toothShown } from "../../../app/teeth";
import type { Day } from "../../../ui/dates";
import type { Cents } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents, date } from "../words";
import type { Item } from "./terms";

type Window = Schemas["PayPlanEditWindow"];
type Charge = Schemas["PayPlanCharge"];

export interface PlanRow {
  key: string;
  day: Day;
  date: string;
  description: string;
  principal: Cents;
  interest: Cents;
  due: Cents;
  payment: Cents;
  /** What is charged and not paid, after it. */
  balance: Cents;
  /** Later than today. */
  isToCome: boolean;
  /** Money that is on the plan and on none of its charges. */
  isPayment: boolean;
  /** Stored ones: nothing can be done with one that is still to come. */
  PayPlanChargeNums: readonly number[];
  isDownPayment: boolean;
}

/** What a charge is for, in a word. */
export const chargeItem = ({ Production }: Window, { LinkType, FKey }: Charge, lists: Lists): string => {
  const one = Production.find((other) => other.LinkType === LinkType && other.FKey === FKey);
  if (!one) return "";
  return one.LinkType === "Adjustment" ? lists.defName(one.AdjType) : (lists.code(one.CodeNum)?.ProcCode ?? "");
};

/** Payment 3 of 12. All that is due on one day is one row, unless one wants each procedure by itself. */
export function scheduleRows(
  window: Window,
  lists: Lists,
  { today, isUngrouped = false }: { today: Day; isUngrouped?: boolean },
): readonly PlanRow[] {
  const { Charges, Projected, Splits, InsurancePayments } = window;
  const all = [...Charges.filter((one) => one.ChargeType !== "Credit"), ...Projected];
  const days = [...new Set(all.map((one) => one.ChargeDate ?? ""))].sort();
  const counted = days.filter((day) =>
    all.some((one) => (one.ChargeDate ?? "") === day && !one.IsDownPayment && !one.IsOffset),
  );
  const paidOn = (numbers: readonly number[]) =>
    Splits.filter((one) => one.PayPlanChargeNum && numbers.includes(one.PayPlanChargeNum));
  const rowOf = (day: Day, charges: readonly Charge[], key: string): Omit<PlanRow, "balance"> => {
    const sum = (name: "Principal" | "Interest") => charges.reduce((total, one) => total + cents(one[name]), 0);
    const numbers = charges.flatMap(({ PayPlanChargeNum }) => PayPlanChargeNum || []);
    const isDownPayment = charges.some((one) => one.IsDownPayment);
    const name = isDownPayment
      ? "Down Payment"
      : charges.every((one) => one.IsOffset)
        ? "Offset"
        : `Payment ${counted.indexOf(day) + 1} of ${counted.length}`;
    const [only] = charges;
    return {
      key,
      day,
      date: date(day),
      description: [name, isUngrouped && only && chargeItem(window, only, lists)].filter(Boolean).join(" · "),
      principal: sum("Principal"),
      interest: sum("Interest"),
      due: sum("Principal") + sum("Interest"),
      payment: paidOn(numbers).reduce((total, one) => total + cents(one.SplitAmt), 0),
      isToCome: day > today,
      isPayment: false,
      PayPlanChargeNums: numbers,
      isDownPayment,
    };
  };
  const money = (key: string, day: Day, payment: Cents): Omit<PlanRow, "balance"> => ({
    key,
    day,
    date: date(day),
    description: "Payment",
    principal: 0,
    interest: 0,
    due: 0,
    payment,
    isToCome: day > today,
    isPayment: true,
    PayPlanChargeNums: [],
    isDownPayment: false,
  });
  const known = new Set(all.map((one) => one.PayPlanChargeNum || 0));
  const rows = [
    ...days.flatMap((day) => {
      const ofDay = all.filter((one) => (one.ChargeDate ?? "") === day);
      return isUngrouped ? ofDay.map((one, at) => rowOf(day, [one], `${day} ${at}`)) : [rowOf(day, ofDay, day)];
    }),
    ...Splits.filter((one) => !one.PayPlanChargeNum || !known.has(one.PayPlanChargeNum)).map((one) =>
      money(`split ${one.SplitNum}`, one.DatePay ?? "", cents(one.SplitAmt)),
    ),
    ...InsurancePayments.map((one, at) => money(`insurance ${at}`, one.DateCP ?? "", cents(one.InsPayAmt))),
  ].sort((one, other) =>
    one.day < other.day ? -1 : one.day > other.day ? 1 : Number(one.isPayment) - Number(other.isPayment),
  );
  let balance = 0;
  return rows.map((row) => {
    balance += row.due - row.payment;
    return { ...row, balance };
  });
}

/** Hide past activity: only what is later than today. */
export const toCome = (rows: readonly PlanRow[]): readonly PlanRow[] => rows.filter((one) => one.isToCome);

/** Current Totals: until today. */
export function currentTotals(rows: readonly PlanRow[]) {
  const until = rows.filter((one) => !one.isToCome);
  const sum = (name: "principal" | "interest" | "due" | "payment") => until.reduce((all, one) => all + one[name], 0);
  const due = sum("due");
  const payment = sum("payment");
  return { principal: sum("principal"), interest: sum("interest"), due, payment, balance: due - payment };
}

/** 10 of 12 payments made, the next on 01/10/2027. */
export function progressOf(rows: readonly PlanRow[]): { made: number; of: number; next: string } | undefined {
  const charges = rows.filter((one) => !one.isPayment && one.due > 0);
  if (charges.length === 0) return undefined;
  const open = charges.filter((one) => one.payment < one.due);
  return { made: charges.length - open.length, of: charges.length, next: open[0]?.date ?? "" };
}

/** What is on a stored plan, for its next save. */
export const storedItems = ({ Production }: Window): readonly Item[] =>
  Production.map((one) => ({
    LinkType: one.LinkType,
    FKey: one.FKey,
    PayPlanLinkNum: one.PayPlanLinkNum,
    amount: cents(one.Amount),
    only: one.AmountOverride === null ? null : cents(one.AmountOverride),
  }));

export interface ProductionRow {
  key: string;
  item: Item;
  day: Day;
  date: string;
  provider: string;
  status: string;
  /** With the code: "EX002 · 14 Crown". */
  text: string;
  original: Cents;
  /** Stored ones: a payment is on it. */
  isPaid: boolean;
}
export const itemKey = ({ LinkType, FKey }: Pick<Item, "LinkType" | "FKey">): string => `${LinkType} ${FKey}`;

/** What is on a stored plan, in the API's order. */
export const productionRows = (window: Window, lists: Lists): readonly ProductionRow[] => {
  const items = storedItems(window);
  const showsProcDate = lists.isOn("PayPlanItemDateShowProc");
  return window.Production.flatMap((one, at) => {
    const item = items[at];
    if (!item) return [];
    const day = (showsProcDate ? one.DateProduction : one.DateCredit) ?? "";
    const isProcedure = one.LinkType === "Procedure";
    const text = isProcedure
      ? [lists.code(one.CodeNum)?.ProcCode, one.Descript.trim()].filter(Boolean).join(" · ")
      : lists.defName(one.AdjType);
    return [
      {
        key: itemKey(item),
        item,
        day,
        date: date(day),
        provider: lists.provider(one.ProvNum),
        status: isProcedure ? (one.ProcStatus === "TP" ? "Treatment Planned" : "Completed") : "Adjustment",
        text,
        original: item.amount,
        isPaid: one.Paid !== 0,
      },
    ];
  });
};

/** Select Production: the patient's own procedures and adjustments with something left, and on no plan. Planned work counts with its tax. */
export function addableRows(
  PatNum: number,
  charges: readonly Schemas["AccountCharge"][],
  taken: ReadonlySet<string>,
  lists: Lists,
): readonly ProductionRow[] {
  return charges.flatMap((charge): ProductionRow[] => {
    const { Type, ProcNum, AdjNum, Procedure, AmountOriginal, LeftAttached } = charge;
    if (charge.PatNum !== PatNum || cents(LeftAttached) === 0 || (Type !== "Procedure" && Type !== "Adjustment"))
      return [];
    const isProcedure = Type === "Procedure";
    // A discount that is on no procedure is no production.
    if (!isProcedure && !ProcNum && AmountOriginal < 0) return [];
    const isPlanned = Procedure?.ProcStatus === "TP";
    const item: Item = {
      LinkType: Type,
      FKey: (isProcedure ? ProcNum : AdjNum) ?? 0,
      PayPlanLinkNum: 0,
      amount: cents(LeftAttached) + (isPlanned ? cents(Procedure?.Tax) : 0),
      only: null,
    };
    if (taken.has(itemKey(item))) return [];
    const tooth = Procedure && toothShown(Procedure.ToothNum, lists.numbering);
    return [
      {
        key: itemKey(item),
        item,
        day: charge.Date ?? "",
        date: date(charge.Date),
        provider: lists.provider(charge.ProvNum),
        status: isProcedure ? (isPlanned ? "Treatment Planned" : "Completed") : "Adjustment",
        text: Procedure
          ? [lists.code(Procedure.CodeNum)?.ProcCode, [tooth, Procedure.Descript].filter(Boolean).join(" ")]
              .filter(Boolean)
              .join(" · ")
          : lists.defName(charge.AdjType),
        original: cents(AmountOriginal),
        isPaid: false,
      },
    ];
  });
}

/** Signed is valid, or no longer; then it is signed again. */
export const signatureText = (state: Schemas["PayPlanSignatureState"] | null): string => {
  if (!state?.IsSigned) return "Not signed";
  return state.Valid === false ? "Signature no longer valid" : "Signed";
};
