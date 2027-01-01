// SPDX-License-Identifier: AGPL-3.0-or-later
// Transaction History: the entries of one account with its balance after each, the newest first (FormJournal).

import { useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { asCsv, asText, keep } from "../../../app/exports";
import { useLists } from "../../../app/lists";
import { daysOnPaper, usePrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { token } from "../../../ui/colors";
import { DateField } from "../../../ui/DateField";
import { shortDate, useToday } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import { MenuButton } from "../../../ui/Menu";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney, toCents } from "../../../ui/money";
import { Failed, Loading } from "../../../ui/States";
import { ifRead } from "../../../ui/wrong";
import styles from "./Accounting.module.css";
import { AccountPanel } from "./AccountPanel";
import {
  amountText,
  beginOf,
  creditHead,
  debitHead,
  firstLine,
  fits,
  type HistoryRow,
  historyOf,
  type RegisterRow,
} from "./ledger";
import { ReconcilesPanel } from "./Reconciles";
import { TransactionPanel } from "./TransactionPanel";
import { useAccounts } from "./useAccounts";

const keyOf = ({ key }: HistoryRow) => key;
const noRows: readonly RegisterRow[] = [];
/** Needs Review has no other effect than to stand out. */
const lookOf = ({ entry }: HistoryRow) => (entry?.NeedsReview ? { ink: token("--danger") } : undefined);

export function Journal({ AccountNum }: { AccountNum: number }) {
  const today = useToday();
  const [address, setAddress] = useAddress();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { lists } = useLists("Userods");
  const accounts = useAccounts();
  const account = accounts.accountOf(AccountNum);
  const type = account?.AcctType;
  const to = address.to ?? address.asof ?? today;
  const from = address.from ?? beginOf(type, to);
  const isReversed = from > to;
  const answer = useApi(
    "getAccountRegister",
    { Path: { AccountNum }, Query: { DateFrom: from, DateTo: to, Last: true, Limit: 1000 } },
    { keepsLast: true, isOn: accounts.isThere && !isReversed },
  );
  const [text, setText] = useState("");
  const [amount, setAmount] = useState<Cents | null>(null);
  const [most, setMost] = useState<Cents | null>(null);
  const register = answer.data?.data;
  const all = useMemo(() => [...historyOf(register?.Items ?? noRows)].reverse(), [register]);
  const rows = useMemo(() => all.filter((row) => fits(row, { text, amount, most })), [all, text, amount, most]);
  const columns = useMemo<readonly Column<HistoryRow>[]>(() => {
    const user = (num: number | null | undefined) =>
      lists?.Userods.find(({ UserNum }) => UserNum === num)?.UserName ?? "";
    return [
      { id: "check", head: "Chk #", width: 64, text: ({ entry }) => entry?.CheckNumber ?? "" },
      { id: "date", head: "Date", width: 92, text: ({ of }) => shortDate(of.DateDisplayed) },
      { id: "memo", head: "Memo", width: 170, grow: 2, text: ({ memo }) => firstLine(memo), hint: ({ memo }) => memo },
      { id: "payee", head: "Payee", width: 120, grow: 1, text: ({ entry }) => entry?.Payee ?? "" },
      {
        id: "splits",
        head: "Splits",
        width: 150,
        grow: 1,
        text: ({ entry }) => (entry?.Splits?.includes("\n") ? "- Split -" : (entry?.Splits ?? "")),
        hint: ({ entry }) => entry?.Splits,
      },
      {
        id: "debit",
        head: debitHead(type),
        width: 92,
        align: "right",
        text: ({ of }) => (of.Kind === "Starting" ? "" : amountText(of.DebitAmt)),
      },
      {
        id: "credit",
        head: creditHead(type),
        width: 92,
        align: "right",
        text: ({ of }) => (of.Kind === "Starting" ? "" : amountText(of.CreditAmt)),
      },
      { id: "balance", head: "Balance", width: 100, align: "right", text: ({ of }) => showMoney(toCents(of.Balance)) },
      { id: "created", head: "Created By", width: 92, text: ({ entry }) => user(entry?.SecUserNumEntry) },
      { id: "edited", head: "Last Edited By", width: 100, text: ({ entry }) => user(entry?.SecUserNumEdit) },
      { id: "clear", head: "Clear", width: 48, text: ({ entry }) => (entry?.ReconcileNum ? "X" : "") },
      ...(rows.some(({ entry }) => entry?.NeedsReview)
        ? [
            {
              id: "review",
              head: "Review",
              width: 60,
              text: ({ entry }: HistoryRow) => (entry?.NeedsReview ? "X" : ""),
            },
          ]
        : []),
      {
        id: "notes",
        head: "Notes",
        width: 130,
        text: ({ entry }) => firstLine(entry?.Notes),
        hint: ({ entry }) => entry?.Notes,
      },
    ];
  }, [type, lists, rows]);
  const reread = async () => void (await answer.refetch());
  const edit = (TransactionNum: number | null) =>
    void open(
      <TransactionPanel TransactionNum={TransactionNum} origin={AccountNum} onDone={reread} onClose={close} />,
      { name: `transaction ${TransactionNum ?? "new"}` },
    );
  const title = `${account?.Description ?? ""} (${type ?? ""})`;
  const back = () => setAddress({ account: undefined, from: undefined, to: undefined, reconcile: undefined });
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const sheet = { title, columns, lines: rows };
  const grid = useRef<GridHandle>(null);
  const { print, paper } = usePrintList();
  return (
    <div className={styles.page}>
      {paper}
      <PageHead
        title={account?.Description || "Transaction History"}
        about="Transaction History"
        actions={
          <>
            <Button icon="left" onPress={back}>
              Chart of Accounts
            </Button>
            {type === "Asset" && (
              <Button
                onPress={() =>
                  void open(<ReconcilesPanel AccountNum={AccountNum} onDone={reread} onClose={close} />, {
                    name: `reconciles ${AccountNum}`,
                  })
                }
              >
                Reconcile
              </Button>
            )}
            <Button
              kind="primary"
              icon="add"
              {...missing("AccountingCreate", { day: today })}
              onPress={() => edit(null)}
            >
              Add Entry
            </Button>
            <MenuButton
              iconOnly
              icon="more"
              entries={[
                {
                  text: "Edit the account",
                  icon: "edit",
                  ...missing("AccountingEdit"),
                  onSelect: () =>
                    account &&
                    void open(<AccountPanel account={account} readAgain={accounts.readAgain} onClose={close} />, {
                      name: `account ${AccountNum}`,
                    }),
                },
                "line",
                {
                  text: "Print",
                  icon: "print",
                  onSelect: () =>
                    void print({
                      grid,
                      log: { Kind: "AccountHistory", AccountNum },
                      title,
                      about: [daysOnPaper(from, to), `Printed on ${shortDate(today)}`],
                      isAcross: true,
                    }),
                },
                { text: "Export .csv", onSelect: () => keep(`${title}.csv`, asCsv([sheet]), "text/csv") },
                { text: "Export .txt", onSelect: () => keep(`${title}.txt`, asText([sheet]), "text/plain") },
              ]}
            >
              More
            </MenuButton>
          </>
        }
      />
      <div className={styles.filters}>
        <DateField
          label="From"
          value={from}
          fault={isReversed ? "It is after the day To." : null}
          onChange={() => {}}
          onDone={(day) => setAddress({ from: day ?? "1880-01-01" }, { replace: true })}
        />
        <DateField
          label="To"
          value={to}
          onChange={() => {}}
          onDone={(day) => setAddress({ to: day ?? "9999-12-31" }, { replace: true })}
        />
        <TextField label="Find Text" type="search" value={text} onChange={setText} />
        <MoneyField label="Amt" value={amount} onChange={ifRead(setAmount)} />
        <MoneyField label="Amt Max" value={most} onChange={ifRead(setMost)} />
      </div>
      {register && register.Offset > 0 && (
        <Bar kind="warning">
          {`These are the newest 1,000 rows. ${register.Offset} older ones lie in these days: choose an earlier day To.`}
        </Bar>
      )}
      {trouble && register && (
        <Bar kind="danger" actions={<Button onPress={() => void reread()}>Retry</Button>}>
          {`${trouble.title}. What you see may have changed since.`}
        </Bar>
      )}
      {register ? (
        <div className={styles.grid}>
          <Grid
            handle={grid}
            label={`Transaction History of ${account?.Description ?? ""}`}
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            rowLook={lookOf}
            keepsOrder
            startsCompact
            onOpen={({ entry }) => entry?.TransactionNum && edit(entry.TransactionNum)}
            menu={([row]) =>
              row
                ? [
                    {
                      text: "Edit Transaction",
                      icon: "edit",
                      ...(!row.entry && { why: "Cannot edit auto entries." }),
                      onSelect: () => row.entry?.TransactionNum && edit(row.entry.TransactionNum),
                    },
                  ]
                : []
            }
            empty={all.length > 0 ? "No entry fits." : "There is no entry in these days."}
          />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void reread()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        !isReversed && <Loading />
      )}
    </div>
  );
}
