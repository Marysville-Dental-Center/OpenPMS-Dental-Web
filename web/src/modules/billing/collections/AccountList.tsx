// SPDX-License-Identifier: AGPL-3.0-or-later
// The accounts of one of the three lists, with the columns that the practice has chosen and their sums below.
import { type ReactNode, type Ref, type RefObject, useImperativeHandle, useMemo, useState } from "react";
import type { Sheet } from "../../../app/exports";
import { useLists } from "../../../app/lists";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { type Day, shortDate } from "../../../ui/dates";
import { type Arrangement, type Column, inOrder, isShown, sorted } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import type { MenuEntries } from "../../../ui/Menu";
import { type Cents, showMoney, toCents } from "../../../ui/money";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { momentOf, momentText } from "../moments";
import { type Account, daysBetween, dueOf, fieldsOf, lacks, serviceText, type Tab, transText } from "./accounts";

const accountKey = ({ PatNum }: Account) => PatNum;
export const nameOf = ({ LName, FName, MiddleI, Preferred }: Account): string =>
  `${LName}, ${Preferred ? `'${Preferred}' ` : ""}${FName}${MiddleI ? ` ${MiddleI}` : ""}`;

const amounts: Readonly<Record<string, (account: Account) => Cents>> = {
  "0-30 Days": ({ Bal_0_30 }) => toCents(Bal_0_30),
  "31-60 Days": ({ Bal_31_60 }) => toCents(Bal_31_60),
  "61-90 Days": ({ Bal_61_90 }) => toCents(Bal_61_90),
  "> 90 Days": ({ BalOver90 }) => toCents(BalOver90),
  Total: ({ BalTotal }) => toCents(BalTotal),
  "-Ins Est": ({ InsEst }) => toCents(InsEst),
  "=Patient": dueOf,
  "PayPlan Due": ({ PayPlanDue }) => toCents(PayPlanDue),
};
const days: Readonly<Record<string, (account: Account) => Day | null>> = {
  "Last Paid": ({ DateLastPay }) => DateLastPay,
  "Last Proc": ({ DateLastProc }) => DateLastProc,
  "Date Bal Began": ({ DateBalBegan }) => DateBalBegan,
};
/** What goes first where there is little room. Each comes back by a click on a head. */
const less = [
  "PayPlan Due",
  "DateTime Suspended",
  "Date Bal Began",
  "Days Bal Began",
  "Last Proc",
  "-Ins Est",
  "Total",
];
const least = ["0-30 Days", "31-60 Days", "61-90 Days", "Prov", "Billing Type"];

export function AccountList({
  label,
  tab,
  accounts,
  words,
  today,
  hasNumbers,
  marked,
  onMark,
  sheet,
  handle,
  onOpen,
  menu,
  actions,
}: {
  label: string;
  tab: Tab;
  accounts: readonly Account[];
  words: Words;
  today: Day;
  /** Patient numbers before the names. */
  hasNumbers: boolean;
  marked: ReadonlySet<Key>;
  onMark: (marked: ReadonlySet<Key>) => void;
  /** Gives the list as it shows, for a file. */
  sheet: Ref<() => Sheet<Account>>;
  handle: RefObject<GridHandle | null>;
  onOpen: (account: Account) => void;
  menu: (accounts: readonly Account[]) => MenuEntries;
  actions: (accounts: readonly Account[]) => ReactNode;
}) {
  const { lists } = useLists("DisplayFields");
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const columns = useMemo((): readonly Column<Account>[] => {
    const columnOf = (name: string, head: string): Column<Account> | null => {
      const isExtra =
        ["PayPlan Due", "DateTime Suspended"].includes(name) ||
        (isNarrow && less.includes(name)) ||
        (isUpright && least.includes(name));
      const more = { id: name, head, ...(isExtra && { isExtra }) };
      const amount = amounts[name];
      if (amount)
        return {
          ...more,
          width: 74,
          align: "right",
          text: (one) => showMoney(amount(one)),
          sortBy: amount,
          total: showMoney(accounts.reduce((sum, one) => sum + amount(one), 0)),
          ...(name === "=Patient" && { look: () => ({ isBold: true }) }),
        };
      const day = days[name];
      if (day) return { ...more, width: 82, text: (one) => shortDate(day(one)), sortBy: day };
      const began = (one: Account) => (one.DateBalBegan ? daysBetween(one.DateBalBegan, today) : null);
      const lastMessage = (one: Account) =>
        [transText(one.LastTransType), momentText(momentOf(one.LastTransDateTime))].filter(Boolean).join(" - ");
      switch (name) {
        case "Guarantor":
          return {
            ...more,
            width: 120,
            grow: 2,
            isFixed: true,
            text: (one) => (hasNumbers ? `${one.PatNum} - ` : "") + nameOf(one),
            look: () => ({ isBold: true }),
            hint: (one) => (tab !== "sent" && lacks(one) ? `Invalid ${lacks(one)}` : undefined),
            total: `${accounts.length} ${accounts.length === 1 ? "account" : "accounts"}`,
          };
        case "Clinic":
          return words.hasClinics ? { ...more, width: 80, text: (one) => words.clinic(one.ClinicNum) } : null;
        case "Prov":
          return { ...more, width: 60, text: (one) => words.provider(one.PriProv) };
        case "Billing Type":
          return { ...more, width: 90, grow: 1, text: (one) => words.def(one.BillingType) };
        case "Days Bal Began":
          return { ...more, width: 74, align: "right", text: (one) => `${began(one) ?? ""}`, sortBy: began };
        case "DateTime Suspended":
          return {
            ...more,
            width: 130,
            text: (one) => momentText(momentOf(one.DateTimeSuspended)),
            sortBy: (one) => one.DateTimeSuspended,
          };
        case "Service Type":
          return {
            ...more,
            ...(isUpright && { isExtra: true }),
            width: 110,
            text: (one) => serviceText(one.ServiceType),
          };
        case "Last Transaction":
          return { ...more, width: 190, grow: 1, text: lastMessage, sortBy: (one) => one.LastTransDateTime };
        default:
          return null;
      }
    };
    return fieldsOf(tab, lists?.DisplayFields ?? []).flatMap(({ name, head }) => columnOf(name, head) ?? []);
  }, [tab, lists, accounts, words, today, hasNumbers, isNarrow, isUpright]);
  const [arrangement, setArrangement] = useState<Arrangement>({});
  useImperativeHandle(
    sheet,
    () => () => ({
      title: label,
      columns: inOrder(columns, arrangement).filter((column) => isShown(column, arrangement)),
      lines: sorted(accounts, columns, arrangement.sorting),
    }),
    [label, columns, accounts, arrangement],
  );
  return (
    <div className={styles.list} aria-busy={!lists}>
      <Grid
        handle={handle}
        label={label}
        rows={accounts}
        columns={columns}
        arrangement={arrangement}
        onArrange={setArrangement}
        rowKey={accountKey}
        selection="many"
        hasChecks
        startsCompact
        selected={marked}
        onSelect={onMark}
        onOpen={onOpen}
        menu={menu}
        actions={actions}
        rowLook={(one) => (tab !== "sent" && lacks(one) ? { ground: "#ffe6ea" } : undefined)}
        empty="No account fits these filters."
      />
    </div>
  );
}
