// SPDX-License-Identifier: AGPL-3.0-or-later
// The chart of accounts with its balances on a day (FormAccounting).
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { asCsv, asText, keep } from "../../../app/exports";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { textOn } from "../../../ui/colors";
import { DateField } from "../../../ui/DateField";
import { shortDate, useToday } from "../../../ui/dates";
import { SwitchField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { MenuButton } from "../../../ui/Menu";
import { showMoney, toCents } from "../../../ui/money";
import { Failed, Loading } from "../../../ui/States";
import styles from "./Accounting.module.css";
import { AccountPanel } from "./AccountPanel";
import { LockPanel } from "./LockPanel";
import { type Account, type ChartRow, chartOf, colorOf, earned, isAccount } from "./ledger";
import { QuickBooksPanel } from "./QuickBooksPanel";
import { SetupPanel } from "./SetupPanel";
import { useLocked } from "./useAccounts";

const keyOf = ({ key }: ChartRow) => key;
const isSum = (row: ChartRow) => !isAccount(row);
const noAccounts: readonly Account[] = [];
const balanceOf = (row: ChartRow) => (isAccount(row) ? toCents(row.of.Balance ?? 0) : row.sum);

const columns: readonly Column<ChartRow>[] = [
  {
    id: "description",
    head: "Description",
    width: 180,
    grow: 1,
    text: (row) => (isAccount(row) ? (row.of.Description ?? "") : row.type),
    look: (row) => (isAccount(row) ? undefined : { isBold: true }),
  },
  {
    id: "balance",
    head: "Balance",
    width: 110,
    align: "right",
    text: (row) => showMoney(balanceOf(row)),
    look: (row) => (isAccount(row) ? undefined : { isBold: true }),
  },
  { id: "bank", head: "Bank Number", width: 110, text: (row) => (isAccount(row) ? (row.of.BankNumber ?? "") : "") },
  { id: "inactive", head: "Inactive", width: 70, text: (row) => (isAccount(row) && row.of.Inactive ? "X" : "") },
];
const lookOf = (row: ChartRow) => {
  const ground = isAccount(row) ? colorOf(row.of.AccountColor) : undefined;
  return ground ? { ground, ink: textOn(ground) } : undefined;
};
const reports = [
  { text: "General Ledger Detail", address: "/reports/general-ledger" },
  { text: "Balance Sheet", address: "/reports/balance-sheet" },
  { text: "Profit and Loss", address: "/reports/profit-and-loss" },
];

export function Chart() {
  const router = useRouter();
  const today = useToday();
  const [address, setAddress] = useAddress();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { lock } = useLocked();
  const me = useApi("getAuthMe", {});
  const asOf = address.asof ?? today;
  const withInactive = Boolean(address.inactive);
  const answer = useApi(
    "listAccountChoices",
    { Query: { DateAsOf: asOf, IncludeInactive: withInactive } },
    { keepsLast: true },
  );
  const accounts = answer.data?.data.Items ?? noAccounts;
  const left = useMemo(() => chartOf(accounts, ["Asset", "Liability", "Equity"]), [accounts]);
  const right = useMemo(() => chartOf(accounts, ["Income", "Expense"]), [accounts]);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const chosen = accounts.find(({ AccountNum }) => selected.has(AccountNum ?? 0));
  const edit = missing("AccountingEdit");
  const show = (row: ChartRow) => {
    if (isAccount(row)) setAddress({ account: String(row.key), inactive: undefined });
  };
  const readAgain = async () => (await answer.refetch()).data?.data.Items;
  const openAccount = (account: Account | null) =>
    void open(<AccountPanel account={account} readAgain={readAgain} onClose={close} />, {
      name: `account ${account?.AccountNum ?? "new"}`,
    });
  const title = "Chart of Accounts";
  const sheet = () => ({
    title,
    columns: [{ id: "type", head: "Type", width: 70, text: (row: ChartRow) => row.type }, ...columns],
    lines: [...left, ...right].filter(isAccount) as readonly ChartRow[],
  });
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const half = (label: string, rows: readonly ChartRow[]) => (
    <div className={styles.chart}>
      <Grid
        label={label}
        rows={rows}
        columns={label === "Income and expenses" ? columns.slice(0, 2) : columns}
        rowKey={keyOf}
        isSum={isSum}
        rowLook={lookOf}
        keepsOrder
        startsCompact
        selected={selected}
        onSelect={setSelected}
        onOpen={show}
        menu={([row]) =>
          row && isAccount(row)
            ? [
                { text: "Transaction History", icon: "history", onSelect: () => show(row) },
                { text: "Edit", icon: "edit", ...edit, onSelect: () => openAccount(row.of) },
              ]
            : []
        }
        empty="There is no such account."
      />
    </div>
  );
  return (
    <div className={styles.page}>
      <PageHead
        title="Accounting"
        about={title}
        actions={
          <>
            <MenuButton
              entries={reports.map(({ text, address: to }) => ({ text, onSelect: () => router.history.push(to) }))}
            >
              Reports
            </MenuButton>
            <Button kind="primary" icon="add" {...edit} onPress={() => openAccount(null)}>
              Add
            </Button>
            <MenuButton
              iconOnly
              icon="more"
              entries={[
                {
                  text: "Edit",
                  icon: "edit",
                  ...(chosen ? edit : { why: "Please pick an account first." }),
                  onSelect: () => chosen && openAccount(chosen),
                },
                "line",
                {
                  text: "Setup Accounting",
                  ...edit,
                  onSelect: () => void open(<SetupPanel onClose={close} />, { name: "accounting setup" }),
                },
                {
                  text: "QuickBooks Online Setup",
                  ...edit,
                  onSelect: () => void open(<QuickBooksPanel onClose={close} />, { name: "QuickBooks Online" }),
                },
                {
                  text: "Lock",
                  icon: "lock",
                  ...missing("SecurityAdmin"),
                  onSelect: () =>
                    void open(
                      <LockPanel
                        lock={lock}
                        readLock={async () => {
                          const { data } = await me.refetch();
                          return data && (data.data.Locks?.AccountingLockDate ?? null);
                        }}
                        onDone={() => me.refetch()}
                        onClose={close}
                      />,
                      {
                        name: "accounting lock",
                      },
                    ),
                },
                "line",
                {
                  text: "Export .csv",
                  onSelect: () => keep(`${title}.csv`, asCsv([sheet()]), "text/csv"),
                },
                {
                  text: "Export .txt",
                  onSelect: () => keep(`${title}.txt`, asText([sheet()]), "text/plain"),
                },
              ]}
            >
              More
            </MenuButton>
          </>
        }
      />
      <div className={styles.filters}>
        <DateField
          label="As of Date"
          value={asOf}
          onChange={() => {}}
          onDone={(day) => setAddress({ asof: day && day !== today ? day : undefined }, { replace: true })}
        />
        <Button onPress={() => setAddress({ asof: undefined }, { replace: true })}>Today</Button>
        <SwitchField
          label="Include Inactive Accounts"
          checked={withInactive}
          onChange={(is) => setAddress({ inactive: is ? "1" : undefined }, { replace: true })}
        />
        {lock && <p className={styles.quiet}>{`Locked up to ${shortDate(lock)}`}</p>}
      </div>
      {trouble && answer.data && (
        <Bar kind="danger" actions={<Button onPress={() => void answer.refetch()}>Retry</Button>}>
          {`${trouble.title}. What you see may have changed since.`}
        </Bar>
      )}
      {answer.data ? (
        <div className={styles.halves}>
          <div className={styles.half}>{half("Assets, liabilities and equity", left)}</div>
          <div className={styles.half}>
            {half("Income and expenses", right)}
            <p className={styles.earned}>
              <span>{`Income less expense, ${asOf.slice(0, 4)}`}</span>
              <strong>{showMoney(earned(accounts))}</strong>
            </p>
          </div>
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}
