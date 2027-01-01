// SPDX-License-Identifier: AGPL-3.0-or-later
// A charge that comes again: what can be chosen, what has to be right, what a save sends, and what will happen, in a sentence.
import type { Operations, Schemas } from "../../../api/types";
import { addDays, type Day } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import type { Lists } from "../lists";
import type { RepeatCharge } from "../repeat-charges";
import { cents, currency, date } from "../words";

export type Frequency = Schemas["EnumRepeatChargeFrequency"];
export const frequencies: readonly { value: Frequency; text: string }[] = [
  { value: "Monthly", text: "Monthly" },
  { value: "Quarterly", text: "Quarterly" },
  { value: "Annually", text: "Annually" },
];

export interface RepeatFields {
  ProcCode: string;
  amount: Cents;
  Frequency: Frequency;
  DateStart: Day | null;
  DateStop: Day | null;
  Note: string;
  CopyNoteToProc: boolean;
  CreatesClaim: boolean;
  IsEnabled: boolean;
  UsePrepay: boolean;
  /** None: every type. */
  types: ReadonlySet<number>;
  /** Of the patient, and only where the practice bills by it. */
  billingDay: number | null;
  /** Another one only by Move To. */
  PatNum: number;
  Npi: string;
  ErxAccountId: string;
  ProviderName: string;
  /** `null`: never set. */
  other: Cents | null;
}

export const repeatFields = (charge: RepeatCharge, billingDay: number | null): RepeatFields => ({
  ProcCode: charge.ProcCode ?? "",
  amount: cents(charge.ChargeAmt),
  Frequency: charge.Frequency ?? "Monthly",
  DateStart: charge.DateStart ?? null,
  DateStop: charge.DateStop ?? null,
  Note: charge.Note ?? "",
  CopyNoteToProc: charge.CopyNoteToProc ?? false,
  CreatesClaim: charge.CreatesClaim ?? false,
  IsEnabled: charge.IsEnabled ?? false,
  UsePrepay: charge.UsePrepay ?? false,
  types: new Set((charge.UnearnedTypes ?? "").split(",").map(Number).filter(Boolean)),
  billingDay,
  PatNum: charge.PatNum ?? 0,
  Npi: charge.Npi ?? "",
  ErxAccountId: charge.ErxAccountId ?? "",
  ProviderName: charge.ProviderName ?? "",
  other: (charge.ChargeAmtAlt ?? -1) < 0 ? null : cents(charge.ChargeAmtAlt),
});

// ---- A distributor's own fields ------------------------------------------------------------------------------------------------------------

/** What only a distributor of the program has, by the code. `other` is what the second amount is called. */
export interface Extras {
  isDistributor: boolean;
  isErx: boolean;
  other: string | null;
}
const others: Readonly<Record<string, string>> = {
  "038": "Zipwhip Amount",
  "040": "Zipwhip Amount",
  "050": "Usage Rate",
};
export function extrasOf(lists: Lists, ProcCode: string): Extras {
  const isDistributor = lists.isOn("DistributorKey");
  return {
    isDistributor,
    isErx: isDistributor && /^Z[0-9]{3,}$/.test(ProcCode),
    other: (isDistributor && others[ProcCode]) || null,
  };
}
export const isNpi = (text: string): boolean => /^[0-9]{10}$/.test(text);
export const isErxAccount = (text: string): boolean => /^(ds;)?[0-9]+-[a-z0-9]{5}$/i.test(text);

/** Only codes for the whole mouth or for none of its parts. */
export const codeChoices = (lists: Lists) =>
  lists
    .all("ProcedureCodes")
    .filter(({ TreatArea }) => !TreatArea || TreatArea === "Mouth" || TreatArea === "None")
    .map(({ ProcCode, Descript }) => ({ value: ProcCode, short: ProcCode, text: Descript }));
/** Those that show in the account, and what this charge has already. */
export const typeChoices = (lists: Lists, chosen: ReadonlySet<number>) =>
  lists
    .defs("PaySplitUnearnedType")
    .filter((one) => chosen.has(one.DefNum) || (!one.IsHidden && !one.ItemValue))
    .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }));

/** In the words of the Windows app, by the field that they are about. */
export function repeatFaults(
  mine: RepeatFields,
  before: RepeatFields,
  { today, isNew, extras }: { today: Day; isNew: boolean; extras?: Extras },
): { [Field in keyof RepeatFields]?: string | null } {
  const isLate = mine.DateStart !== null && mine.DateStart < addDays(today, -3);
  const isBillingDay = mine.billingDay === null || (mine.billingDay >= 1 && mine.billingDay <= 31);
  return {
    ProcCode: mine.ProcCode ? null : "Choose a procedure code.",
    amount:
      mine.amount < 0 && mine.CreatesClaim
        ? "Creates Claim cannot be checked while Charge Amount is less than zero."
        : null,
    DateStart: !mine.DateStart
      ? "Start date cannot be left blank."
      : isLate && (isNew || mine.DateStart !== before.DateStart)
        ? "Start date cannot be more than three days in the past. You should enter previous charges manually in the account."
        : null,
    billingDay: isBillingDay ? null : "Enter a day from 1 to 31.",
    Npi: extras?.isErx && !isNpi(mine.Npi) ? "Invalid NPI. Must be 10 digits." : null,
    ErxAccountId:
      extras?.isErx && mine.ErxAccountId && !isErxAccount(mine.ErxAccountId) ? "Invalid ErxAccountId." : null,
    other:
      extras?.other && mine.other === null && before.other !== null
        ? `${extras.other} must not be blank when it was previously set.`
        : null,
  };
}

/** The billing day that a new charge begins with. With a patient's first one that runs, it is the day of today, as in the Windows app. */
export function firstBillingDay(
  stored: number,
  charges: readonly RepeatCharge[] = [],
  { PatNum, today }: { PatNum: number; today: Day },
): number {
  const runs = (one: RepeatCharge) =>
    one.PatNum === PatNum && one.DateStart && one.DateStart <= today && (!one.DateStop || one.DateStop >= today);
  return charges.some(runs) ? stored : Number(today.slice(8, 10));
}

const sameTypes = (one: ReadonlySet<number>, other: ReadonlySet<number>) =>
  one.size === other.size && [...one].every((type) => other.has(type));

/** Everything of a new one; of a stored one what was changed. */
export function repeatBody(
  PatNum: number,
  RepeatChargeNum: number | undefined,
  mine: RepeatFields,
  before: RepeatFields,
  extras?: Extras,
): Schemas["RepeatChargeSave"] {
  const isNew = RepeatChargeNum === undefined;
  const has = (name: keyof RepeatFields) => isNew || mine[name] !== before[name];
  const same = <Name extends keyof RepeatFields & keyof Schemas["RepeatChargeSave"]>(...names: Name[]) =>
    Object.fromEntries(names.filter(has).map((name) => [name, mine[name]]));
  return {
    PatNum,
    ...(isNew ? { ProcCode: mine.ProcCode } : { RepeatChargeNum }),
    ...same("Frequency", "DateStart", "DateStop", "Note", "CopyNoteToProc", "CreatesClaim", "IsEnabled", "UsePrepay"),
    ...(has("amount") && { ChargeAmt: toDollars(mine.amount) }),
    ...((isNew || !sameTypes(mine.types, before.types)) && { UnearnedTypes: [...mine.types] }),
    ...(mine.billingDay !== null && has("billingDay") && { BillingCycleDay: mine.billingDay }),
    ...(extras?.isErx && same("Npi", "ErxAccountId", "ProviderName")),
    ...(extras?.other && mine.other !== null && has("other") && { ChargeAmtAlt: toDollars(mine.other) }),
  };
}
/** Add Manual: as the fields stand, for this one procedure. */
export const nowBody = (mine: RepeatFields): Operations["addRepeatChargeNow"]["Body"] => ({
  ChargeAmt: toDollars(mine.amount),
  Note: mine.Note,
  CopyNoteToProc: mine.CopyNoteToProc,
  UsePrepay: mine.UsePrepay,
  UnearnedTypes: [...mine.types],
});

const after: Readonly<Record<Frequency, string>> = {
  Monthly: "each month",
  Quarterly: "every three months",
  Annually: "each year",
};
/** What becomes of it. By the patient's billing day where the practice bills by it, else by the day of the start. */
export function repeatWords(
  mine: RepeatFields,
  { who, today, lists }: { who: string; today: Day; lists: Lists },
): string {
  if (!mine.IsEnabled) return "It is not enabled: nothing is charged.";
  if (!mine.DateStart) return "";
  const until = mine.DateStop ? `, until ${date(mine.DateStop)}` : "";
  const what = `a completed procedure of ${currency(mine.amount)} goes on the account of ${who || "the patient"}${until}.`;
  const day = mine.billingDay === null ? "" : `, on billing day ${mine.billingDay}`;
  const isSkipped = mine.DateStart < today && (lists.text("RepeatingChargesAllowBackdating") || "1") === "0";
  return [
    `From ${date(mine.DateStart)} on, ${after[mine.Frequency]}${day}, ${what}`,
    isSkipped && "Nothing is charged for a billing date before today; the first charge is on the next one.",
  ]
    .filter(Boolean)
    .join(" ");
}
/** Each charge of a total, in cents. */
export const partOf = (total: Cents, count: number): Cents | null =>
  total !== 0 && count > 0 ? Math.round(total / count) : null;
