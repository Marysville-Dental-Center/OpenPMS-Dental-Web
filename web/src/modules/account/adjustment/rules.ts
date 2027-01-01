// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of one adjustment (docs/pages/adjustment.md): which types there are, the sign of the amount, a percent of the fee, what is missing,
// and what goes to the API. The API decides; this saves a vain try.
import type { Schemas } from "../../../api/types";
import { type ListRows, type Lists, prefOf } from "../../../app/lists";
import type { Rights } from "../../../app/rights";
import { blockedText } from "../../../ui/Button";
import type { Day } from "../../../ui/dates";
import { type Cents, toCents, toDollars } from "../../../ui/money";

export type Window = Schemas["AdjustmentEditWindow"];
export type Adjustment = Schemas["Adjustment"];
type Def = ListRows["Defs"];
export type Rows = Lists<
  | "Prefs"
  | "Defs"
  | "Providers"
  | "Clinics"
  | "ProcedureCodes"
  | "Programs"
  | "ProgramProperties"
  | "GroupPermissions"
  | "ProviderClinicLinks"
  | "UserClinics"
  | "Userods"
>;

export interface Draft {
  day: Day | null;
  type: number | null;
  /** The amount is a percent of the procedure's fee. */
  isPercent: boolean;
  /** Without the sign of the type, as one types it. */
  amount: Cents | null;
  percent: string;
  ProvNum: number | null;
  ClinicNum: number | null;
  ProcNum: number | null;
  /** Only without a procedure: with one it is the procedure's. */
  procDay: Day | null;
  note: string;
  /** For a family that is with the collection agency, when one comes from the account: who made the adjustment. */
  source: "Office" | "Agency" | null;
}

// ---- Types -----------------------------------------------------------------------------------------------------------------------------

/** Types that add have a "+"; those that subtract a "-", and those of a discount plan "dp". */
export const signOf = (type: Pick<Def, "ItemValue"> | undefined): 1 | -1 =>
  type?.ItemValue === "-" || type?.ItemValue === "dp" ? -1 : 1;

export const isOfDiscountPlan = (type: Pick<Def, "ItemValue"> | undefined): boolean => type?.ItemValue === "dp";

/** A type is denied only when every group of the person denies it, or all types. */
export function isDenied(
  type: number,
  groups: readonly number[],
  rows: readonly ListRows["GroupPermissions"][],
): boolean {
  const denying = new Set(
    rows
      .filter((one) => one.PermType === "AdjustmentTypeDeny" && (!one.FKey || one.FKey === type))
      .map((one) => one.UserGroupNum),
  );
  return groups.length > 0 && groups.every((one) => denying.has(one));
}

/** Those that the collection agency doesn't hear of, by the guarantor's clinic, or else by the practice. */
export function excludedTypes(rows: Pick<Rows, "Programs" | "ProgramProperties" | "Prefs">, ClinicNum: number | null) {
  const program = rows.Programs.find((one) => one.ProgName === "Transworld");
  const all = program?.Enabled
    ? rows.ProgramProperties.filter(
        (one) =>
          one.ProgramNum === program.ProgramNum &&
          ["SyncExcludePosAdjType", "SyncExcludeNegAdjType"].includes(one.PropertyDesc),
      )
    : [];
  const own =
    prefOf(rows.Prefs, "EasyNoClinics") === "1" ? [] : all.filter((one) => (one.ClinicNum ?? 0) === (ClinicNum ?? 0));
  const counting = own.length > 0 ? own : all.filter((one) => !one.ClinicNum);
  return new Set(counting.map((one) => Number(one.PropertyValue)).filter((number) => number > 0));
}

export interface Typed {
  add: readonly Def[];
  subtract: readonly Def[];
}

/** What one may choose. The type of a stored adjustment stays, also when it was hidden since or belongs to the others. */
export function typesOf(
  defs: readonly Def[],
  {
    isDenied,
    excluded,
    onlyExcluded,
    stored,
  }: {
    isDenied: (type: number) => boolean;
    excluded: ReadonlySet<number>;
    /** Only those that the agency doesn't hear of. Otherwise only the others. */
    onlyExcluded: boolean;
    stored: number | null;
  },
): Typed {
  const all = defs
    .filter((one) => one.Category === "AdjTypes" && !isDenied(one.DefNum))
    .filter((one) => one.DefNum === stored || (!one.IsHidden && excluded.has(one.DefNum) === onlyExcluded))
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  return {
    add: all.filter((one) => one.ItemValue === "+"),
    subtract: all.filter((one) => one.ItemValue === "-"),
  };
}

export const isAmong = ({ add, subtract }: Typed, type: number | null): boolean =>
  [...add, ...subtract].some((one) => one.DefNum === type);

// ---- Amount ----------------------------------------------------------------------------------------------------------------------------

/** In hundredths of a percent, or null: 0 to 1000, with at most two decimals. */
export function readPercent(text: string): number | null {
  const match = /^(\d{0,3}(?:,?\d{3})?)(?:\.(\d{0,2}))?$/.exec(text.trim().replace(/\s*%$/, ""));
  const whole = match?.[1]?.replace(",", "") ?? "";
  const part = match?.[2] ?? "";
  if (!match || !(whole || part)) return null;
  const hundredths = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  return hundredths <= 100_000 ? hundredths : null;
}

/** Of the fee, to the cent; half a cent goes up. */
export const percentOf = (fee: Cents, hundredths: number): Cents => {
  const exact = Math.abs(fee) * hundredths;
  const rounded = Math.floor((exact + 5_000) / 10_000);
  return fee < 0 ? -rounded : rounded;
};

/** "12.5" from a definition's "12.50". Nothing where it is no percent. */
export function defaultPercent(type: Pick<Def, "Supp"> | undefined): string | null {
  const hundredths = /^\s*\d*\.?\d*\s*$/.test(type?.Supp ?? "") ? readPercent(type?.Supp ?? "") : null;
  return hundredths === null ? null : String(hundredths / 100);
}

/** What is entered, without the sign of the type. Null: nothing, or a percent that is none. */
export function amountOf(draft: Draft, fee: Cents | null): Cents | null {
  if (!draft.isPercent) return draft.amount;
  const percent = readPercent(draft.percent);
  return percent === null || fee === null ? null : percentOf(fee, percent);
}

/** As it is stored: less is owed with a type that subtracts. */
export const signed = (amount: Cents, type: Pick<Def, "ItemValue"> | undefined): Cents =>
  amount === 0 ? 0 : amount * signOf(type);

// ---- Providers -------------------------------------------------------------------------------------------------------------------------

/** Who works in this clinic: neither the provider nor the provider's user is kept to others. Without clinics everybody. */
export function worksIn(
  ClinicNum: number | null,
  ProvNum: number,
  rows: Pick<Rows, "Prefs" | "ProviderClinicLinks" | "Userods" | "UserClinics">,
): boolean {
  if (prefOf(rows.Prefs, "EasyNoClinics") === "1") return true;
  const links = rows.ProviderClinicLinks.filter((one) => one.ProvNum === ProvNum);
  if (links.length > 0 && !links.some((one) => (one.ClinicNum ?? 0) === (ClinicNum ?? 0))) return false;
  const users = rows.Userods.filter((one) => one.ProvNum === ProvNum);
  return (
    users.length === 0 ||
    users.some(({ UserNum }) => {
      const own = rows.UserClinics.filter((one) => one.UserNum === UserNum);
      return own.length === 0 || own.some((one) => (one.ClinicNum ?? 0) === (ClinicNum ?? 0));
    })
  );
}

// ---- New, and stored -------------------------------------------------------------------------------------------------------------------

export interface Start {
  PatNum: number;
  AdjType?: number | undefined;
  ProvNum?: number | null | undefined;
  ClinicNum?: number | null | undefined;
  ProcNum?: number | undefined;
}

/** What one knows of a new one. */
export interface Given extends Start {
  /** From the account: for a family that is with the collection agency one says whether the money came from there. */
  asksSource?: boolean;
}
export const title = "Edit Adjustment";

/** A new one: today, for the procedure's provider and clinic, or else the patient's. */
export function newDraft({ AdjType, ProvNum, ClinicNum, ProcNum, PatNum }: Start, window: Window, today: Day): Draft {
  const patient = window.Patients.find((one) => one.PatNum === PatNum);
  const from =
    ProcNum && window.Procedure ? window.Procedure : { ProvNum: patient?.PriProv, ClinicNum: patient?.ClinicNum };
  return {
    day: today,
    type: AdjType || null,
    isPercent: false,
    amount: null,
    percent: "",
    ProvNum: (ProvNum === undefined ? from.ProvNum : ProvNum) || null,
    ClinicNum: (ClinicNum === undefined ? from.ClinicNum : ClinicNum) || null,
    ProcNum: ProcNum ?? null,
    procDay: today,
    note: "",
    source: null,
  };
}

export function draftOf(stored: Adjustment, defs: readonly Def[]): Draft {
  const type = defs.find((one) => one.DefNum === stored.AdjType);
  return {
    day: stored.AdjDate ?? null,
    type: stored.AdjType || null,
    isPercent: false,
    amount: signed(toCents(stored.AdjAmt ?? 0), type),
    percent: "",
    ProvNum: stored.ProvNum || null,
    ClinicNum: stored.ClinicNum || null,
    ProcNum: stored.ProcNum || null,
    procDay: stored.ProcDate ?? null,
    note: stored.AdjNote ?? "",
    source: null,
  };
}

// ---- What is missing -------------------------------------------------------------------------------------------------------------------

export type Faults = Partial<Record<"day" | "type" | "amount" | "procedure" | "source", string>>;

export function faultsOf(
  draft: Draft,
  {
    fee,
    today,
    prefs,
    isNew,
    asksSource,
    missing,
    may,
  }: {
    fee: Cents | null;
    today: Day;
    prefs: Rows["Prefs"];
    isNew: boolean;
    asksSource: boolean;
  } & Pick<Rights, "missing" | "may">,
): Faults {
  const amount = amountOf(draft, fee);
  const faults: Faults = {};
  if (!draft.day) faults.day = "Please enter a date.";
  else if (draft.day > today && prefOf(prefs, "FutureTransDatesAllowed") !== "1")
    faults.day = "Adjustment date can not be in the future.";
  if (draft.isPercent && draft.percent.trim() && readPercent(draft.percent) === null)
    faults.amount = "Percent must be from 0 to 1000, with at most 2 decimal places.";
  else if (amount === null)
    faults.amount =
      draft.isPercent && draft.percent.trim() ? "The procedure's fee isn't there yet." : "Please enter an amount.";
  if (draft.type === null) faults.type = "Please select a type first.";
  if (draft.ProcNum === null && prefOf(prefs, "RigorousAdjustments") === "0")
    faults.procedure = "You must attach a procedure to the adjustment.";
  if (asksSource && draft.source === null) faults.source = "Please choose one.";
  if (draft.day && !faults.day && amount !== null) {
    if (!isNew) {
      const why = blockedText(missing("AdjustmentEdit", { day: draft.day }));
      if (why) faults.day = why;
    } else if (amount !== 0 || !may("AdjustmentEditZero")) {
      const blocked = missing("AdjustmentCreate", { day: draft.day });
      // Who may only enter $0 hears it at the amount, and who may only enter newer ones at the date.
      if (blocked.needs) faults.amount = "Amount has to be 0.00 due to security permission.";
      else if (blocked.why) faults.day = blocked.why;
    }
  }
  return faults;
}

// ---- What goes to the API --------------------------------------------------------------------------------------------------------------

type Sign = Pick<Def, "ItemValue"> | undefined;

/** The percent goes along for the security log. */
const percentSent = (draft: Draft) => {
  const percent = draft.isPercent ? readPercent(draft.percent) : null;
  return percent === null ? {} : { PercentOfFee: percent / 100 };
};

export function bodyOf(PatNum: number, draft: Draft, fee: Cents | null, type: Sign): Schemas["AdjustmentToCreate"] {
  return {
    PatNum,
    AdjDate: draft.day,
    AdjAmt: toDollars(signed(amountOf(draft, fee) ?? 0, type)),
    AdjType: draft.type,
    ProvNum: draft.ProvNum,
    ClinicNum: draft.ClinicNum,
    AdjNote: draft.note,
    ProcNum: draft.ProcNum,
    ...(draft.ProcNum === null && { ProcDate: draft.procDay }),
    ...percentSent(draft),
    ...(draft.source === "Agency" && { IsFromCollections: true }),
  };
}

/** Only what differs from what was read. Null: nothing, so there is nothing to save. */
export function changesOf(
  before: Draft,
  draft: Draft,
  fee: Cents | null,
  types: { before: Sign; now: Sign },
): Schemas["AdjustmentToUpdate"] | null {
  const amount = signed(amountOf(draft, fee) ?? 0, types.now);
  const changes: Schemas["AdjustmentToUpdate"] = {
    ...(draft.day !== before.day && { AdjDate: draft.day }),
    ...(amount !== signed(before.amount ?? 0, types.before) && { AdjAmt: toDollars(amount) }),
    ...(draft.type !== before.type && { AdjType: draft.type }),
    ...(draft.ProvNum !== before.ProvNum && { ProvNum: draft.ProvNum }),
    ...(draft.ClinicNum !== before.ClinicNum && { ClinicNum: draft.ClinicNum }),
    ...(draft.note !== before.note && { AdjNote: draft.note }),
    ...(draft.ProcNum !== before.ProcNum && { ProcNum: draft.ProcNum }),
    ...(draft.ProcNum === null && draft.procDay !== before.procDay && { ProcDate: draft.procDay }),
  };
  return Object.keys(changes).length > 0 ? { ...changes, ...percentSent(draft) } : null;
}

/** What keeps it where it is: with a payment on it, or on a payment plan, it stays with its procedure and can't be deleted. */
export const holdOf = ({ Splits, PayPlanNums }: Pick<Window, "Splits" | "PayPlanNums">): "payment" | "plan" | null =>
  Splits.length > 0 ? "payment" : PayPlanNums.length > 0 ? "plan" : null;
