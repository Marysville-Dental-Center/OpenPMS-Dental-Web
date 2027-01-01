// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of the ledger and what stands in them (docs/pages/account.md, 1.4). Which rows there are, their order, charges, credits and
// balances are the API's.
import type { Column } from "../../ui/grid/arrange";
import type { RowLook } from "../../ui/grid/Grid";
import { headOf } from "./display-fields";
import { description, type Entry, type Told } from "./entry-words";
import { type Filter, isIn } from "./filters";
import type { Lists, Meaning } from "./lists";
import { inkOf } from "./looks";
import { toothShown } from "./teeth";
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
  /** It stands once more, below the claim that somebody opened. */
  isBelow?: boolean;
  /** Said instead of an entry. */
  text?: string;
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

/** Below each opened claim its procedures, out of `all` rows, whichever of them show. */
export function withOpened(
  shown: readonly LedgerRow[],
  all: readonly LedgerRow[],
  opened: ReadonlySet<string>,
): readonly LedgerRow[] {
  if (opened.size === 0) return shown;
  const byProcNum = new Map(all.flatMap((row) => (row.entry?.Procedure ? [[row.entry.Procedure.ProcNum, row]] : [])));
  return withDays(
    shown.flatMap((row) => {
      if (!row.entry?.Claim || !opened.has(row.key)) return [row];
      const ProcNums = row.entry.ProcNums ?? [];
      const found = ProcNums.flatMap((ProcNum) => byProcNum.get(ProcNum) ?? []);
      const missing = ProcNums.length - found.length;
      // By the day of the claim, where they stand now.
      const below = found.map((one) => ({ ...one, key: `${row.key} ${one.key}`, day: row.day, isBelow: true }));
      const say = (text: string): LedgerRow => ({
        key: `${row.key} text`,
        entry: null,
        day: row.day,
        Balance: 0,
        isLast: false,
        isBelow: true,
        text,
      });
      return [
        row,
        ...below,
        ...(ProcNums.length === 0 ? [say("No procedures on this claim.")] : []),
        ...(missing > 0 ? [say(`${missing} more ${missing === 1 ? "is" : "are"} not in the dates shown.`)] : []),
      ];
    }),
  );
}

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

/** A procedure below its claim has its balance where it stands by its day. */
const hasBalance = ({ entry, isBelow }: LedgerRow) =>
  !isBelow && entry?.Type !== "Claim" && entry?.Type !== "Statement";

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

export function ledgerLook(lists: Lists): (row: LedgerRow) => RowLook {
  const looks = new Map<string, RowLook>();
  return ({ entry, isLast }) => {
    const meaning = entry && meaningOf(entry, lists);
    const key = `${meaning} ${isLast}`;
    let look = looks.get(key);
    if (!look) {
      look = { ...(meaning && inkOf(lists.colorFor(meaning))), isBold: false, isLast };
      looks.set(key, look);
    }
    return look;
  };
}

/** They are no records of their own: the balance from before, and what stands below an opened claim. */
export const isNoRecord = ({ entry, isBelow }: LedgerRow): boolean => entry === null || isBelow === true;

export function toldBy(
  rows: readonly LedgerRow[],
  inputs: { lists: Lists; people: People; hasBreakdown: boolean },
): Told {
  return { ...inputs, ProcNums: new Set(rows.flatMap(({ entry }) => entry?.Procedure?.ProcNum ?? [])) };
}

export const hasSigned = (lists: Lists): boolean =>
  lists.fields("AccountModule").some((field) => field.InternalName === "Signed");

/** The columns that the practice has chosen. Of a field that this list doesn't know, the head stays and the cells are blank. */
export function ledgerColumns(told: Told): readonly Column<LedgerRow>[] {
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
      text: ({ entry, text }) => text ?? (entry ? description(entry, told) : "Balance Forward"),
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
    .fields("AccountModule")
    .filter((field) => lists.hasClinics || !onlyWithClinics.includes(field.InternalName))
    .map((field) => ({
      id: field.InternalName,
      head: headOf(field),
      width: field.ColumnWidth || 60,
      text: () => "",
      ...cells[field.InternalName],
    }));
}
