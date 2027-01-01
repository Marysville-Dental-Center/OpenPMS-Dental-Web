// SPDX-License-Identifier: AGPL-3.0-or-later
// The account by date of service (docs/pages/account.md, 1.7): each day with its procedures, what was paid on them, and the day's total.
// Which rows there are, their order and every amount are the API's. Here they get words, and days that are settled are folded.
import type { Schemas } from "../../api/types";
import type { Column } from "../../ui/grid/arrange";
import type { RowLook } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { headOf } from "./display-fields";
import type { Entry } from "./entry-words";
import type { LedgerRow } from "./ledger";
import type { Lists } from "./lists";
import { type Opening, openingOf } from "./opening";
import { toothShown } from "./teeth";
import { cents, date, type People, plain } from "./words";

export type ServiceItem = Schemas["AccountModuleServiceDateView"]["Items"][number];

export interface ServiceRow {
  key: string;
  /** Nothing in the heading above what is attached to no procedure, which the answer doesn't have. */
  item: ServiceItem | null;
  /** The day of service; blank in what stands for the whole account. */
  day: string;
  /** The day is settled or was closed by hand, and only its total shows. */
  isFolded?: boolean;
}

const ofOneDay = (item: ServiceItem) => item.RowType !== "OverallTotal" && item.RowType !== "BalanceForward";
const isTransaction = ({ RowType }: ServiceItem) =>
  RowType === "Procedure" || RowType === "Attached" || RowType === "Unattached";

/** With the heading "Unallocated Trans" where the first row without a procedure follows another. */
export function serviceRows(items: readonly ServiceItem[]): readonly ServiceRow[] {
  const count = new Map<string, number>();
  let wasUnattached = false;
  return items.flatMap((item): ServiceRow[] => {
    const day = ofOneDay(item) ? (item.ServiceDate ?? "") : "";
    const record = [item.RowType, item.Type, item.PrimaryKey, day].map((one) => one ?? "").join(" ");
    const before = count.get(record) ?? 0;
    count.set(record, before + 1);
    const row = { key: before ? `${record} +${before}` : record, item, day };
    const isUnattached = item.RowType === "Unattached";
    const isFirst = isUnattached && !wasUnattached;
    wasUnattached = isUnattached;
    return isFirst ? [{ key: `Unallocated ${day}`, item: null, day }, row] : [row];
  });
}

/** Neither insurance nor the patient owes anything for it, by the day's total. */
const isSettled = ({ InsBal, AcctBal }: ServiceItem) => cents(InsBal) === 0 && cents(AcctBal) === 0;

/** Of a folded day only its total. `turned`: the days that somebody opened or closed against the rule. */
export function folded(rows: readonly ServiceRow[], turned: ReadonlySet<string>): readonly ServiceRow[] {
  const closed = new Set(
    rows.flatMap(({ item, day }) => (item?.RowType === "DayTotal" && isSettled(item) !== turned.has(day) ? [day] : [])),
  );
  return rows.flatMap((row) => {
    if (row.day === "" || !closed.has(row.day)) return [row];
    return row.item?.RowType === "DayTotal" ? [{ ...row, isFolded: true }] : [];
  });
}

function reference(row: ServiceRow, lists: Lists, isFamily: boolean): string {
  const { item } = row;
  switch (item?.RowType) {
    case undefined:
      return "Unallocated Trans";
    case "DayTotal":
      return "Total for Date";
    case "OverallTotal":
      return isFamily ? "Family Total:" : "Patient Total:";
    case "BalanceForward":
      return "Balance Forward";
  }
  const text = item?.Description ?? "";
  if (text === "PayPlan Credit") return "PayPlan Production";
  if (item?.RowType !== "Procedure" || lists.numbering === "universal") return text;
  return text.replace(/#([^-]+)-/, (_, tooth: string) => `#${toothShown(tooth, lists.numbering)}-`);
}

/** The columns that the practice has chosen for this view. `hasDetails`: what is still open stands at each procedure too. */
export function serviceColumns({
  lists,
  people,
  isFamily,
  hasDetails,
}: {
  lists: Lists;
  people: People;
  isFamily: boolean;
  hasDetails: boolean;
}): readonly Column<ServiceRow>[] {
  const ofTransaction =
    (text: (item: ServiceItem) => string) =>
    ({ item }: ServiceRow): string =>
      item && isTransaction(item) ? text(item) : "";
  const amount = (of: "Charge" | "Credit") => ({
    align: "right" as const,
    text: ({ item }: ServiceRow) => (item && item.RowType !== "BalanceForward" ? plain(cents(item[of])) : ""),
  });
  const open = (of: "InsBal" | "AcctBal") => ({
    align: "right" as const,
    text: ({ item }: ServiceRow) => {
      const shows = item && (!isTransaction(item) || (hasDetails && item.RowType === "Procedure"));
      return shows ? plain(cents(item[of])) : "";
    },
  });
  const hasDay = ({ item }: ServiceRow) => !item || item.RowType === "Procedure" || item.RowType === "DayTotal";
  const cells: Readonly<Record<string, Pick<Column<ServiceRow>, "text"> & Partial<Column<ServiceRow>>>> = {
    "Service Date": { text: (row) => (hasDay(row) ? date(row.day) : "") },
    "Trans Date": { text: ofTransaction((item) => (item.RowType === "Procedure" ? "" : date(item.TransDate))) },
    Patient: { text: ofTransaction((item) => people.get(item.PatNum ?? 0)?.FName ?? "") },
    Reference: { text: (row) => reference(row, lists, isFamily), isWrapped: true, grow: 1 },
    Charge: amount("Charge"),
    Production: amount("Credit"),
    Prov: { text: ofTransaction((item) => lists.provider(item.ProvNum ?? 0)) },
    InsBal: open("InsBal"),
    AcctBal: open("AcctBal"),
    Clinic: { text: ofTransaction((item) => lists.clinic(item.ClinicNum ?? 0)?.Abbr ?? "") },
  };
  return lists
    .fields("AccountModuleServiceDateView")
    .filter((field) => lists.hasClinics || field.InternalName !== "Clinic")
    .map((field) => ({
      id: field.InternalName,
      head: headOf(field),
      width: field.ColumnWidth || 60,
      text: () => "",
      ...cells[field.InternalName],
    }));
}

/** Totals stand out, and a line closes each day. */
export const serviceLook = ({ item }: ServiceRow): RowLook => ({
  isBold: item?.RowType === "DayTotal" || item?.RowType === "OverallTotal",
  isLast: item?.RowType === "DayTotal",
});

/** Only a transaction is a record that one can choose and open. */
export const isNoTransaction = ({ item }: ServiceRow): boolean => !item || !isTransaction(item);
/** What was paid on a procedure, or changed its price, stands a little to the right below it. */
export const isBelowProcedure = ({ item }: ServiceRow): boolean => item?.RowType === "Attached";

/** The same record among the entries of the ledger, so that everything one can do there works here. Nothing when it isn't there. */
export function entryRowOf(item: ServiceItem, rows: readonly LedgerRow[]): LedgerRow | undefined {
  const { Type, PrimaryKey, ParentNum, ProcNum } = item;
  const find = (is: (entry: Entry) => boolean) => rows.find(({ entry, isBelow }) => entry && !isBelow && is(entry));
  if (item.RowType === "Procedure") return find(({ Procedure }) => Procedure?.ProcNum === ProcNum);
  switch (Type) {
    case "Adjustment":
      return find(({ Adjustment }) => Adjustment?.AdjNum === PrimaryKey);
    case "PaySplit":
      return find(({ Payment }) => Payment?.PayNum === ParentNum);
    case "InsPayment":
      return (
        find(({ InsPayment }) => InsPayment?.ClaimNum === ParentNum) ??
        find(({ Claim }) => Claim?.ClaimNum === ParentNum)
      );
    case "WriteOff":
      return (
        find(({ Claim }) => Claim?.ClaimNum === ParentNum) ??
        find(({ InsPayment }) => InsPayment?.ClaimNum === ParentNum)
      );
    case "PayPlanCharge":
      return (
        find(({ PayPlan }) => PayPlan?.PayPlanChargeNum === PrimaryKey) ??
        find(({ PayPlan }) => PayPlan?.PayPlanNum === ParentNum)
      );
    case "PayPlanCredit":
      return find(({ PayPlan }) => PayPlan?.PayPlanNum === ParentNum);
    default:
      return undefined;
  }
}

/** The rows of the ledger that stand for what is chosen here. */
export function entryRowsOf(
  selected: ReadonlySet<Key>,
  rows: readonly ServiceRow[],
  ledger: readonly LedgerRow[],
): readonly LedgerRow[] {
  const found = rows.flatMap(({ key, item }) =>
    item && isTransaction(item) && selected.has(key) ? (entryRowOf(item, ledger) ?? []) : [],
  );
  return [...new Set(found)];
}

/** An entry made of what the row itself says, for a record that is outside the days of the ledger. */
function entryOf({ RowType, Type, PrimaryKey, ParentNum, ProcNum, PatNum, TransDate, CodeNum }: ServiceItem): Entry {
  const base = { PatNum: PatNum ?? 0, Date: TransDate ?? null, Balance: 0 };
  const [own, parent] = [PrimaryKey ?? 0, ParentNum ?? 0];
  if (RowType === "Procedure")
    return { ...base, Type: "Procedure", Procedure: { ProcNum: ProcNum ?? 0, CodeNum: CodeNum ?? 0 } };
  switch (Type) {
    case "Adjustment":
      return { ...base, Type: "Adjustment", Adjustment: { AdjNum: own, AdjType: 0 } };
    case "PaySplit":
      return { ...base, Type: "Payment", Payment: { PayNum: parent, PatNum: base.PatNum, PayAmt: 0 } };
    case "InsPayment":
    case "WriteOff":
      return { ...base, Type: "InsPayment", InsPayment: { ClaimNum: parent } };
    default:
      return { ...base, Type: "PayPlanCharge", PayPlan: { PayPlanNum: parent } };
  }
}

/** What a double click or Enter opens: the same as in the ledger. */
export function openingOfService({ item }: ServiceRow, ledger: readonly LedgerRow[]): Opening | null {
  if (!item || !isTransaction(item)) return null;
  return openingOf(entryRowOf(item, ledger)?.entry ?? entryOf(item));
}
