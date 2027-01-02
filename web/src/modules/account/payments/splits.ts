// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment and its splits while they are typed: what is owed, what of it this payment takes, and what is left of the payment. What is left of
// each charge comes from the API, without this payment's own splits; here only those of the screen are taken off.
import type { Schemas } from "../../../api/types";
import { toothShown } from "../../../app/teeth";
import type { Cents } from "../../../ui/money";
import type { Lists } from "../lists";
import { leftOnCharge, type Standing } from "../plans/standing";
import { cents, date } from "../words";

export type Charge = Schemas["AccountCharge"];
type Stored = Schemas["PaySplit"];

/** 0 stands for none, as in the API. */
export interface Split {
  key: string;
  /** Of a stored one. */
  SplitNum: number;
  PatNum: number;
  amount: Cents;
  ProvNum: number;
  ClinicNum: number;
  ProcNum: number;
  AdjNum: number;
  PayPlanNum: number;
  PayPlanChargeNum: number;
  PayPlanDebitType: Schemas["PayPlanDebitTypes"];
  UnearnedType: number;
  isEditAnyway?: boolean;
}

/** How strictly the practice wants payments split, as `RigorousAccounting` has it. */
const enforced = "0";
const byHand = "2";
/** With this version of payment plans the splits stay with the patient, and not with who pays the plan. */
const plansWithoutCharges = "4";

export const isEnforced = (lists: Lists): boolean => (lists.text("RigorousAccounting") || enforced) === enforced;
export const isByHand = (lists: Lists): boolean => lists.text("RigorousAccounting") === byHand;

export const chargeKey = ({ Type, ProcNum, AdjNum, PayPlanChargeNum, PlanPart }: Charge): string => {
  if (Type === "Procedure") return `procedure ${ProcNum}`;
  return Type === "Adjustment" ? `adjustment ${AdjNum}` : `plan ${PayPlanChargeNum} ${PlanPart ?? ""}`;
};

/** The charge that a split is on. A plan's charge has its interest apart. */
export function isOn(split: Split, charge: Charge): boolean {
  if (split.PayPlanChargeNum)
    return (
      charge.Type === "PayPlanCharge" &&
      charge.PayPlanChargeNum === split.PayPlanChargeNum &&
      (charge.PlanPart === "Interest") === (split.PayPlanDebitType === "Interest")
    );
  if (split.ProcNum) return charge.Type === "Procedure" && charge.ProcNum === split.ProcNum;
  return Boolean(split.AdjNum) && charge.Type === "Adjustment" && charge.AdjNum === split.AdjNum;
}

/** Who pays a plan gets its payments, but not with the version of plans that leaves the charges with the patient. */
export const isForPayer = (lists: Lists): boolean => lists.text("PayPlansVersion") !== plansWithoutCharges;

const isPlanned = ({ Procedure, IsPlanned }: Charge): boolean => Procedure?.ProcStatus === "TP" || Boolean(IsPlanned);

export interface ChargeRow {
  key: string;
  charge: Charge;
  isPlanned: boolean;
  date: string;
  PatNum: number;
  provider: string;
  code: string;
  tooth: string;
  type: string;
  /** AmtOrig. */
  original: Cents;
  /** AmtEnd before this payment. */
  open: Cents;
  /** What this payment takes. */
  here: Cents;
  /** AmtEnd with it. */
  left: Cents;
}

/** What it is, with the words of its procedure or adjustment, and for a plan's charge what it is for. */
export function typeText(charge: Charge, lists: Lists): string {
  const work = charge.Procedure?.Descript;
  const adjustment = lists.defName(charge.AdjType) || "Adjustment";
  if (charge.Type === "Procedure") return work || "Procedure";
  if (charge.Type === "Adjustment") return adjustment;
  const of =
    charge.PlanPart === "Interest"
      ? "Interest"
      : work || (charge.ProcNum ? "Procedure" : charge.AdjNum ? adjustment : "Unattached");
  return `Payment Plan Charge: ${of}`;
}

const leftOnPlan = ({ PayPlanNum, PayPlanChargeNum, PlanPart }: Charge, standings: readonly Standing[]) => {
  const standing = PayPlanChargeNum ? standings.find((one) => one.PayPlanNum === PayPlanNum) : undefined;
  return standing && leftOnCharge(standing, PayPlanChargeNum ?? 0, PlanPart === "Interest" ? "Interest" : "Principal");
};

/** In the order of the API: the oldest first, which is the order in which they are paid. `attachedOnly`: only allocated credits count. */
export const chargeRows = (
  charges: readonly Charge[],
  splits: readonly Split[],
  lists: Lists,
  { attachedOnly = false, standings = [] }: { attachedOnly?: boolean; standings?: readonly Standing[] } = {},
): readonly ChargeRow[] =>
  charges
    .filter(({ Type }) => Type !== "PaySplit")
    .map((charge) => {
      const open = cents(attachedOnly ? charge.LeftAttached : (charge.Left ?? charge.LeftAttached));
      const here = splits.filter((one) => isOn(one, charge)).reduce((all, { amount }) => all + amount, 0);
      const code = lists.code(charge.Procedure?.CodeNum)?.ProcCode ?? "";
      return {
        key: chargeKey(charge),
        charge,
        isPlanned: isPlanned(charge),
        date: date(charge.Date),
        PatNum: charge.PatNum,
        provider: lists.provider(charge.ProvNum),
        code: charge.Type === "Adjustment" ? "Adjust" : code,
        tooth: toothShown(charge.Procedure?.ToothNum ?? "", lists.numbering),
        type: typeText(charge, lists),
        original: cents(charge.AmountOriginal),
        open,
        here,
        // On which installment the money of a plan goes is the server's answer, and not the row that one paid.
        left: leftOnPlan(charge, standings) ?? open - here,
      };
    });

/** Outstanding: what is still owed, and what this payment is on. Treat Plan has the planned work. */
export const outstanding = (rows: readonly ChargeRow[], { showsAll = false } = {}): readonly ChargeRow[] =>
  rows.filter(
    (one) => !(one.isPlanned && one.charge.Type === "Procedure") && (showsAll || one.left !== 0 || one.here !== 0),
  );
export const planned = (rows: readonly ChargeRow[]): readonly ChargeRow[] =>
  rows.filter((one) => one.isPlanned && one.charge.Type === "Procedure");

/** Splits on no charge that is shown: Unearned, and what hangs on something that isn't there any more. */
export const freeSplits = (charges: readonly Charge[], splits: readonly Split[]): readonly Split[] =>
  splits.filter((one) => !charges.some((charge) => charge.Type !== "PaySplit" && isOn(one, charge)));

let last = 0;
/** For a new split; a stored one goes by its number. */
const newKey = (): string => `new ${++last}`;

/** A split on a charge, with the charge's provider, clinic and plan. */
export function splitOn(charge: Charge, amount: Cents, lists: Lists): Split {
  const isInterest = charge.PlanPart === "Interest";
  const isOfPlan = charge.Type === "PayPlanCharge";
  const isGuarantors = isOfPlan && isForPayer(lists);
  return {
    key: newKey(),
    SplitNum: 0,
    PatNum: (isGuarantors && charge.Guarantor) || charge.PatNum,
    amount,
    ProvNum: charge.ProvNum ?? 0,
    ClinicNum: charge.ClinicNum ?? 0,
    ProcNum: isInterest || charge.Type === "Adjustment" ? 0 : (charge.ProcNum ?? 0),
    AdjNum: isInterest || charge.Type === "Procedure" ? 0 : (charge.AdjNum ?? 0),
    PayPlanNum: charge.PayPlanNum ?? 0,
    PayPlanChargeNum: charge.PayPlanChargeNum ?? 0,
    PayPlanDebitType: isOfPlan ? (isInterest ? "Interest" : "Principal") : "Unknown",
    UnearnedType:
      charge.Procedure?.ProcStatus === "TP" ? Number(lists.text("TpUnearnedType")) || 0 : (charge.UnearnedType ?? 0),
  };
}

export interface Payer {
  PatNum: number;
  ClinicNum: number;
  /** The patient's primary provider, or the practice's. */
  ProvNum: number;
}

/** Money on nothing: Unearned, or where the practice splits by hand, the patient's provider. */
export const freeSplit = ({ PatNum, ClinicNum, ProvNum }: Payer, amount: Cents, lists: Lists): Split => ({
  key: newKey(),
  SplitNum: 0,
  PatNum,
  amount,
  ProvNum: isByHand(lists) ? ProvNum : 0,
  ClinicNum: lists.isOn("EasyNoClinics") ? 0 : ClinicNum,
  ProcNum: 0,
  AdjNum: 0,
  PayPlanNum: 0,
  PayPlanChargeNum: 0,
  PayPlanDebitType: "Unknown",
  UnearnedType: isByHand(lists) ? 0 : Number(lists.text("PrepaymentUnearnedType")) || 0,
});

export interface Proposal {
  amount: Cents;
  payer: Payer;
  charges: readonly Charge[];
  /** What was selected in the account, by its `chargeKey`: paid first. */
  first?: ReadonlySet<string>;
  /** Prefer this patient. */
  prefersPayer?: boolean;
}

/**
 * The splits that are proposed for an amount: the selected charges first, then the oldest, each up to what is left of it, and the rest becomes
 * Unearned. None for planned work, and none at all where the practice splits by hand.
 */
export function propose({ amount, payer, charges, first, prefersPayer }: Proposal, lists: Lists): readonly Split[] {
  if (amount <= 0 || isByHand(lists)) return [];
  const rank = (charge: Charge): number => {
    if (first?.has(chargeKey(charge))) return 0;
    return prefersPayer && charge.PatNum !== payer.PatNum ? 2 : 1;
  };
  let left = amount;
  const splits: Split[] = [];
  const open = charges.filter((one) => one.Type !== "PaySplit" && !isPlanned(one) && cents(one.Left) > 0);
  for (const charge of open.toSorted((one, other) => rank(one) - rank(other))) {
    if (left === 0) break;
    const part = Math.min(left, cents(charge.Left));
    splits.push(splitOn(charge, part, lists));
    left -= part;
  }
  return left > 0 ? [...splits, freeSplit(payer, left, lists)] : splits;
}

/** What each of a family owes, the payer first. */
export interface Owing extends Payer {
  owes: Cents;
}
/** Where the practice splits by hand: each gets what they owe, the payer first, and the payer what is left then. */
export function overFamily(amount: Cents, family: readonly Owing[], ClinicNum: number, lists: Lists): readonly Split[] {
  let left = amount;
  const parts = family.map(({ owes }) => {
    const part = Math.max(0, Math.min(left, owes));
    left -= part;
    return part;
  });
  return family.flatMap((one, at) => {
    const part = (parts[at] ?? 0) + (at === 0 ? left : 0);
    return part === 0 ? [] : [freeSplit({ ...one, ClinicNum }, part, lists)];
  });
}

/** Where the rest goes that is on no charge, as it is called: the unearned type, or else the provider. */
export function restName({ ProvNum }: Payer, lists: Lists): string {
  const { UnearnedType } = freeSplit({ PatNum: 0, ClinicNum: 0, ProvNum }, 0, lists);
  return UnearnedType
    ? `Unearned (${lists.defName(UnearnedType) || "no type"})`
    : `a split without a procedure for ${lists.provider(ProvNum) || "no provider"}`;
}

export const totalOf = (splits: readonly Split[]): Cents => splits.reduce((all, { amount }) => all + amount, 0);

/** Pay, for the selected rows: each in full, as far as the payment goes. Without an amount each in full. */
export function payRows(rows: readonly ChargeRow[], amount: Cents, splits: readonly Split[], lists: Lists): Split[] {
  let left = amount === 0 ? null : Math.max(0, amount - totalOf(splits));
  const more: Split[] = [];
  for (const { charge, left: open } of rows) {
    if (open === 0) continue;
    if (left !== null && left <= 0) break;
    const part = left === null || Math.abs(open) < left ? open : left;
    more.push(splitOn(charge, part, lists));
    if (left !== null) left -= part;
  }
  return [...splits, ...more];
}

/**
 * Typed beside a charge: its splits become one of this amount, and none for nothing. Two stored ones stay two, and the last one takes the
 * change; one that would fall below nothing by it goes, and the one before takes the rest.
 */
export function payCharge(charge: Charge, amount: Cents, splits: readonly Split[], lists: Lists): readonly Split[] {
  const own = splits.filter((one) => isOn(one, charge));
  const rest = splits.filter((one) => !own.includes(one));
  if (amount === 0) return rest;
  if (own.length === 0) return [...splits, splitOn(charge, amount, lists)];
  const ofLast = () => amount - totalOf(own.slice(0, -1));
  while (own.length > 1 && ofLast() * (own.at(-1)?.amount ?? 0) <= 0) own.pop();
  const last = own.at(-1);
  return splits.flatMap((one) => {
    if (one === last) return [{ ...one, amount: ofLast() }];
    return own.includes(one) || rest.includes(one) ? [one] : [];
  });
}

/**
 * One amount for several charges, in their order: each that owes gets what it has left before this payment. What is more goes on the last of
 * these, and on the last of all where none owes. A negative amount goes to the credits in the same way. `group-amount.json` has its cases.
 */
export function partsOf(rows: readonly ChargeRow[], amount: Cents): ReadonlyMap<ChargeRow, Cents> {
  const sign = amount < 0 ? -1 : 1;
  let left = amount * sign;
  const parts = new Map(
    rows.map((row) => {
      const part = Math.min(left, Math.max(0, row.open * sign));
      left -= part;
      return [row, part === 0 ? 0 : part * sign];
    }),
  );
  const last = rows.findLast((row) => row.open * sign > 0) ?? rows.at(-1);
  if (last && left > 0) parts.set(last, (parts.get(last) ?? 0) + left * sign);
  return parts;
}

/** Of a stored payment. */
export const storedSplits = (splits: readonly Stored[]): readonly Split[] =>
  splits.map((one) => ({
    key: String(one.SplitNum),
    SplitNum: one.SplitNum ?? 0,
    PatNum: one.PatNum ?? 0,
    amount: cents(one.SplitAmt),
    ProvNum: one.ProvNum ?? 0,
    ClinicNum: one.ClinicNum ?? 0,
    ProcNum: one.ProcNum ?? 0,
    AdjNum: one.AdjNum ?? 0,
    PayPlanNum: one.PayPlanNum ?? 0,
    PayPlanChargeNum: one.PayPlanChargeNum ?? 0,
    PayPlanDebitType: one.PayPlanDebitType ?? "Unknown",
    UnearnedType: one.UnearnedType ?? 0,
  }));

/** Edit Payment Split: why it can't be as it is typed. Whether it takes too much is asked by the API. */
export function splitFault(split: Split, charges: readonly Charge[], lists: Lists): string | undefined {
  const { ProcNum, AdjNum, PayPlanNum, PayPlanChargeNum, UnearnedType, ProvNum } = split;
  const status = charges.find((one) => one.Type === "Procedure" && one.ProcNum === ProcNum)?.Procedure?.ProcStatus;
  const isOfPlannedWork = Boolean(ProcNum) && status === "TP";
  if (PayPlanNum && UnearnedType && isOfPlannedWork)
    return "Treatment planned unearned cannot be applied to payment plans.";
  const isAhead = UnearnedType && UnearnedType === Number(lists.text("DynamicPayPlanPrepaymentUnearnedType"));
  if (PayPlanNum && isAhead && (ProcNum || AdjNum))
    return "A payment plan prepayment cannot also be attached to a procedure or an adjustment.";
  if (isEnforced(lists) && UnearnedType && ProcNum && !isOfPlannedWork && !split.isEditAnyway)
    return "Cannot have an unallocated split that also has an attached procedure.";
  if (ProcNum && AdjNum) return "Cannot have a paysplit with both a procedure and an adjustment.";
  if (isEnforced(lists) && !ProcNum && !AdjNum && !UnearnedType && !PayPlanNum && !PayPlanChargeNum)
    return "You must attach a procedure, adjustment, or payment plan to this payment.";
  if (!UnearnedType && !ProvNum && !ProcNum && !AdjNum && !PayPlanNum)
    return "Please select an unearned type or a provider.";
  return undefined;
}
