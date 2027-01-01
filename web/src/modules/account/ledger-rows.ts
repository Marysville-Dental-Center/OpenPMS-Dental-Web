// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of the ledger and what stands in them (docs/pages/account.md, 1.4). Which rows there are, their order, charges, credits and
// balances are the API's.
import { toothShown } from "../../app/teeth";
import { fromArgb } from "../../ui/colors";
import type { Column } from "../../ui/grid/arrange";
import type { RowLook } from "../../ui/grid/Grid";
import { headOf } from "./display-fields";
import { description, type Entry, type Told } from "./entry-words";
import { type Filter, isIn } from "./filters";
import type { Lists, Meaning } from "./lists";
import { amount, date, nameFirst, type People } from "./words";

export interface LedgerRow {
  key: string;
  /** Nothing in the row with the balance from before the first day shown. */
  entry: Entry | null;
  /** Nothing, or the day under which it stands. */
  day: string | null;
  Balance: number;
  /** The last one of its day. */
  isLast: boolean;
}

/** The record of a row, by its number. It stays the same when the account is read again. */
function recordOf(entry: Entry): string {
  const {
    Type,
    Date: day,
    PatNum,
    ClinicNum,
    Procedure,
    Adjustment,
    Payment,
    Claim,
    InsPayment,
    PayPlan,
    Statement,
  } = entry;
  const numbers = (Procedure && [Procedure.ProcNum]) ??
    (Adjustment && [Adjustment.AdjNum]) ??
    (Payment && [Payment.PayNum, day, PatNum, Payment.PayPlanNum, ClinicNum]) ??
    (Claim && [Claim.ClaimNum]) ??
    (InsPayment && [InsPayment.ClaimNum, day]) ??
    (PayPlan && [PayPlan.PayPlanNum, PayPlan.PayPlanChargeNum]) ?? [Statement?.StatementNum];
  return [Type, ...numbers.map((one) => one ?? "")].join(" ");
}

export const forwardKey = "BalanceForward";

/** `hasOlder`: entries from before these are still to come, so the balance from before is not the first row yet. */
export function ledgerRows(
  entries: readonly Entry[],
  { forward, hasOlder }: { forward: number | null | undefined; hasOlder: boolean },
): readonly LedgerRow[] {
  const count = new Map<string, number>();
  const rows = entries.map((entry): LedgerRow => {
    const record = recordOf(entry);
    const before = count.get(record) ?? 0;
    count.set(record, before + 1);
    return {
      key: before ? `${record} +${before}` : record,
      entry,
      day: entry.Date,
      Balance: entry.Balance,
      isLast: false,
    };
  });
  const isNeeded = forward !== null && forward !== undefined && !hasOlder && (rows.length > 0 || forward !== 0);
  return withDays(
    isNeeded ? [{ key: forwardKey, entry: null, day: null, Balance: forward, isLast: false }, ...rows] : rows,
  );
}

/** Marks the last row of each day, among those that show. */
const withDays = (rows: readonly LedgerRow[]): readonly LedgerRow[] =>
  rows.map((row, index) => {
    const next = rows[index + 1];
    const isLast = !next || next.day !== row.day;
    return row.isLast === isLast ? row : { ...row, isLast };
  });

export const filtered = (rows: readonly LedgerRow[], filter: Filter): readonly LedgerRow[] =>
  filter === "All" ? rows : withDays(rows.filter(({ entry }) => isIn(filter, entry?.Type)));

const codes: Readonly<Record<Exclude<Entry["Type"], "Procedure">, string>> = {
  Adjustment: "Adjust",
  Payment: "Pay",
  Claim: "Claim",
  InsPayment: "InsPay",
  PayPlan: "PayPln",
  PayPlanCharge: "PayPln: Charge Due",
  PayPlanCredit: "PayPln: Production",
  Statement: "Stmt",
};

export function codeShown(entry: Entry, lists: Lists): string {
  if (entry.Type === "Procedure") return lists.code(entry.Procedure?.CodeNum)?.ProcCode ?? "";
  // Without a type it moves money from one to another.
  return entry.Type === "Payment" && !entry.Payment?.PayType ? "Txfr" : codes[entry.Type];
}

/** What is blank at a kind of row, and what shows as 0.00. */
export function amountsShown({ Type, Charge = 0, Credit = 0 }: Entry): { charge: string; credit: string } {
  if (Type === "Claim" || Type === "Statement") return { charge: "", credit: "" };
  const isCharge = Type === "Procedure" || Type === "PayPlanCharge" || (Type === "Adjustment" && Credit === 0);
  return isCharge ? { charge: amount(Charge), credit: "" } : { charge: "", credit: amount(Credit) };
}

const hasBalance = ({ entry }: LedgerRow) => entry?.Type !== "Claim" && entry?.Type !== "Statement";

const meanings: Readonly<Record<Exclude<Entry["Type"], "Procedure" | "Claim">, Meaning>> = {
  Adjustment: "adjustment",
  Payment: "payment",
  InsPayment: "insPayment",
  Statement: "statement",
  PayPlan: "payPlan",
  PayPlanCharge: "payPlan",
  PayPlanCredit: "payPlan",
};

/** What the color of a row says. */
export function meaningOf(entry: Entry, lists: Lists): Meaning {
  if (entry.Type === "Claim") return entry.Claim?.ClaimStatus === "R" ? "receivedClaim" : "claim";
  if (entry.Type !== "Procedure") return meanings[entry.Type];
  const code = lists.code(entry.Procedure?.CodeNum)?.ProcCode;
  if (code === "D9986") return "brokenAppointment";
  return code === "D9987" ? "canceledAppointment" : "procedure";
}

/** A line closes each day. */
export const ledgerLook = ({ entry, isLast }: LedgerRow): RowLook => ({ isLast, ...(!entry && { isBold: true }) });

/** The practice's color for this kind of entry, as a strip before the row. */
export const ledgerStrip =
  (lists: Lists) =>
  ({ entry }: LedgerRow): string | undefined =>
    entry ? fromArgb(lists.colorFor(meaningOf(entry, lists))) : undefined;

/** The balance from before is no record. */
export const isNoRecord = ({ entry }: LedgerRow): boolean => entry === null;

export function toldBy(
  rows: readonly LedgerRow[],
  inputs: { lists: Lists; people: People; hasBreakdown: boolean },
): Told {
  return { ...inputs, ProcNums: new Set(rows.flatMap(({ entry }) => entry?.Procedure?.ProcNum ?? [])) };
}

export const hasSigned = (lists: Lists): boolean =>
  lists.fields("AccountModule").some((field) => field.InternalName === "Signed");

/** The columns that the practice has chosen. Of a field that this list doesn't know, the head stays and the cells are blank. */
/** What an everyday value needs here. A practice's narrower widths are made for the letters of the Windows app. */
const least = new Map([
  ["Date", 84],
  ...["Prov", "Clinic"].map((name) => [name, 56] as const),
  ["Code", 76],
  ...["Charges", "Credits", "Balance"].map((name) => [name, 62] as const),
]);
/** It gets all room that is left, so this is only the least. */
const words = new Map([["Description", 90]]);

export const widthOf = ({ InternalName, ColumnWidth }: { InternalName: string; ColumnWidth: number }): number =>
  words.get(InternalName) ?? Math.max(ColumnWidth || 60, least.get(InternalName) ?? 0);

/** With one patient's own entries each row would say the same. */
export const hasOthers = (rows: readonly LedgerRow[], PatNum: number): boolean =>
  rows.some(({ entry }) => entry && (entry.PayPlan?.PatNum || entry.PatNum) !== PatNum);

/** `own`: what stands in a column that only that list has. */
export function ledgerColumns(
  told: Told,
  category: "AccountModule" | "LimitedCustomStatement" = "AccountModule",
  own: Readonly<Record<string, (entry: Entry) => string>> = {},
): readonly Column<LedgerRow>[] {
  const { lists, people } = told;
  const of =
    (text: (entry: Entry) => string) =>
    ({ entry }: LedgerRow): string =>
      entry ? text(entry) : "";
  const patient = (entry: Entry) => nameFirst(people.get(entry.PayPlan?.PatNum || entry.PatNum));
  const clinic = (entry: Entry) => (entry.Type === "Statement" ? undefined : lists.clinic(entry.ClinicNum));
  const hasProvider = (entry: Entry) => entry.Type !== "Statement" && entry.Type !== "PayPlan";
  const cells: Readonly<Record<string, Pick<Column<LedgerRow>, "text"> & Partial<Column<LedgerRow>>>> = {
    Date: { text: of((entry) => date(entry.Date)) },
    Patient: { text: of(patient), isWrapped: true },
    Prov: { text: of((entry) => (hasProvider(entry) ? lists.provider(entry.ProvNum) : "")) },
    Clinic: { text: of((entry) => clinic(entry)?.Abbr ?? "") },
    ClinicDesc: { text: of((entry) => clinic(entry)?.Description ?? ""), isWrapped: true },
    Code: { text: of((entry) => codeShown(entry, lists)), isWrapped: true },
    Tth: { text: of((entry) => toothShown(entry.Procedure?.ToothNum ?? "", lists.numbering)) },
    Description: {
      text: ({ entry }) => (entry ? description(entry, told) : "Balance Forward"),
      isWrapped: true,
      grow: 1,
    },
    Charges: { text: of((entry) => amountsShown(entry).charge), align: "right" },
    Credits: { text: of((entry) => amountsShown(entry).credit), align: "right" },
    Balance: { text: (row) => (hasBalance(row) ? amount(row.Balance) : ""), align: "right" },
    Signed: { text: of((entry) => (entry.Procedure?.IsSigned ? "Signed" : "")), align: "center" },
    Abbr: { text: of((entry) => lists.code(entry.Procedure?.CodeNum)?.AbbrDesc ?? ""), isWrapped: true },
  };
  const onlyWithClinics = ["Clinic", "ClinicDesc"];
  return lists
    .fields(category)
    .filter((field) => lists.hasClinics || !onlyWithClinics.includes(field.InternalName))
    .map((field) => ({
      id: field.InternalName,
      head: headOf(field),
      width: widthOf(field),
      text: () => "",
      ...cells[field.InternalName],
      ...(own[field.InternalName] && { text: of(own[field.InternalName] as (entry: Entry) => string) }),
    }));
}
