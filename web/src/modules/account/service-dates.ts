// SPDX-License-Identifier: AGPL-3.0-or-later
// The account by date of service (docs/pages/account.md, 1.7) as a view of the ledger: days that are settled are folded, and each row leads to
// the same record as there. The rows and their columns are in app/service-dates.ts, as the Service Date View Window has them too.
import { isTransaction, type ServiceItem, type ServiceRow } from "../../app/service-dates";
import type { Key } from "../../ui/grid/select";
import type { Entry } from "./entry-words";
import type { LedgerRow } from "./ledger-rows";
import { type Opening, openingOf } from "./opening";
import { cents } from "./words";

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

/** The same record among the entries of the ledger, so that everything one can do there works here. Nothing when it isn't there. */
export function entryRowOf(item: ServiceItem, rows: readonly LedgerRow[]): LedgerRow | undefined {
  const { Type, PrimaryKey, ParentNum, ProcNum } = item;
  const find = (is: (entry: Entry) => boolean) => rows.find(({ entry }) => entry && is(entry));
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
