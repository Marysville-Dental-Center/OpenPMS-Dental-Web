// SPDX-License-Identifier: AGPL-3.0-or-later
// X-Charge Reconcile: the report of X-Charge is taken in, and compared with the payments.
import { useMemo, useRef, useState } from "react";
import { useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { daysOnPaper, PrintList } from "../../../app/PrintList";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import { dollars, showMoney, toCents } from "../../../ui/money";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { momentOf, momentText } from "../moments";
import { Days, Foot, Trouble, useGo, useGoToAccount, wordsFor } from "../parts";
import { CardHead } from "./CardHead";
import * as report from "./report";
import { nameOfPatient } from "./responses";

const choices = [
  { value: "RowsWithoutPayment" as const, text: "Transactions without a payment" },
  { value: "PaymentsWithoutRow" as const, text: "Payments without a transaction" },
  { value: "Batches" as const, text: "Batch totals that differ" },
  { value: "Rows" as const, text: "All transactions" },
  { value: "Payments" as const, text: "All payments" },
];
type Part = (typeof choices)[number]["value"];
/** On paper, and in the audit trail. */
const titles: Record<Part, string> = {
  RowsWithoutPayment: "XCharge Missing Payments",
  PaymentsWithoutRow: "XCharge Extra Payments",
  Batches: "XCharge Batch Totals",
  Rows: "XCharge Transactions",
  Payments: "XCharge Payments",
};

/** One line of any of the five. */
interface Line {
  key: number | string;
  PatNum: number | null;
  PayNum: number | null;
  cells: Readonly<Record<string, string>>;
  amount: number;
}
const rowKey = ({ key }: Line) => key;

export function XCharge() {
  const today = useToday();
  const { missing } = useRights();
  const off = missing("Accounting");
  const [part, setPart] = useState<Part>("RowsWithoutPayment");
  const [{ from, to }, setDays] = useState<{ from: Day; to: Day }>({ from: today, to: today });
  const query = useMemo(() => ({ DateFrom: from, DateTo: to, Parts: [part] }), [from, to, part]);
  const { data, error, refetch } = useApi("listXChargeDifferences", { Query: query }, { isOn: !off.why });
  const found = data?.data;
  const { save } = useSave("importXChargeTransactions");
  const [isImporting, setImporting] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const grid = useRef<GridHandle>(null);
  const timeAt = useTimeAt();
  const tell = useTell();
  const go = useGo();
  const goToAccount = useGoToAccount();

  const take = async (file: File | undefined) => {
    if (!file || isImporting) return;
    setWrong(null);
    const read = report.readReport(await file.text(), timeAt);
    if ("fault" in read) return setWrong(`${file.name}: ${read.fault}`);
    setImporting(true);
    try {
      let [added, replaced] = [0, 0];
      for (let at = 0; at < read.rows.length; at += report.atOnce) {
        const saved = await save({ Body: { Rows: read.rows.slice(at, at + report.atOnce) } });
        // The same file once more puts right what is missing.
        if (!saved.ok) return setWrong(`${wordsFor(saved.error)} The same file can be imported again.`);
        added += saved.data.Added;
        replaced += saved.data.Replaced;
      }
      tell({ kind: "done", text: `Done. ${added} transactions added, ${replaced} replaced.` });
      void refetch();
    } finally {
      setImporting(false);
    }
  };

  const lines = useMemo((): readonly Line[] | undefined => {
    if (!found) return undefined;
    const names = new Map(found.Patients.map((one) => [one.PatNum, nameOfPatient(one)]));
    const name = (PatNum: number | null) => (PatNum ? (names.get(PatNum) ?? `#${PatNum}`) : "");
    if (part === "Batches")
      return (found.Batches ?? [])
        .filter(({ Difference }) => Difference !== 0)
        .map(({ BatchNum, Total, Sum, Difference }) => ({
          key: BatchNum,
          PatNum: null,
          PayNum: null,
          cells: { batch: BatchNum, total: showMoney(toCents(Total)), sum: showMoney(toCents(Sum)) },
          amount: Difference,
        }));
    if (part === "Payments" || part === "PaymentsWithoutRow")
      return (found[part] ?? []).map(({ PayNum, PatNum, DateEntry, PayDate, PayNote, PayAmt }) => ({
        key: PayNum,
        PatNum,
        PayNum,
        cells: { patient: name(PatNum), entry: shortDate(DateEntry), date: shortDate(PayDate), note: PayNote },
        amount: PayAmt,
      }));
    return (found[part] ?? []).map((row) => ({
      key: row.XChargeTransactionNum,
      PatNum: row.PatNum,
      PayNum: null,
      cells: {
        patient: name(row.PatNum),
        when: momentText(momentOf(row.TransactionDateTime)),
        type: row.TransType,
        clerk: row.ClerkID,
        item: row.ItemNum,
        card: row.CreditCardNum,
        expires: row.Expiration,
        result: row.Result,
      },
      amount: row.Amount,
    }));
  }, [found, part]);

  const text = (id: string, head: string, width: number, more: Partial<Column<Line>> = {}): Column<Line> => ({
    id,
    head,
    width,
    text: ({ cells }) => cells[id] ?? "",
    ...more,
  });
  const patient = text("patient", "Patient", 120, { grow: 1, look: () => ({ isBold: true }) });
  const isPayments = part === "Payments" || part === "PaymentsWithoutRow";
  const amount: Column<Line> = {
    id: "amount",
    head: part === "Batches" ? "Difference" : "Amount",
    width: 84,
    align: "right",
    text: (line) => showMoney(toCents(line.amount)),
    sortBy: (line) => line.amount,
  };
  const columns: readonly Column<Line>[] =
    part === "Batches"
      ? [
          text("batch", "Batch", 90, { grow: 1 }),
          text("total", "X-Charge", 90, { align: "right" }),
          text("sum", "Summed", 90, { align: "right" }),
          amount,
        ]
      : isPayments
        ? [
            patient,
            text("entry", "DateEntry", 90),
            text("date", "PayDate", 90),
            text("note", "PayNote", 150, { grow: 2, isWrapped: true }),
            amount,
          ]
        : [
            text("when", "Transaction Date/Time", 140),
            patient,
            text("type", "Transaction Type", 110),
            text("item", "Item#", 50, { isExtra: true }),
            text("clerk", "Clerk ID", 80, { isExtra: true }),
            text("card", "Credit Card Num", 130),
            text("expires", "Exp", 50, { isExtra: true }),
            text("result", "Result", 60),
            amount,
          ];
  const sum =
    lines && part !== "Batches" ? dollars(lines.reduce((all, one) => all + toCents(one.amount), 0) / 100) : null;
  return (
    <div className={styles.page}>
      <CardHead view="xcharge" entries={[{ text: "Refresh", onSelect: () => void refetch() }]} />
      <div className={styles.filters}>
        <ChoiceField label="Show" value={part} choices={choices} onChange={setPart} />
        <Days from={from} to={to} onDays={(first, last) => setDays({ from: first, to: last })} />
        <Button busy={isImporting} onPress={() => input.current?.click()} {...off}>
          Import Transactions
        </Button>
        <PrintList
          grid={grid}
          log={{ Kind: "CustomReport", Name: titles[part] }}
          title={titles[part]}
          about={[daysOnPaper(from, to)]}
          {...(sum !== null && { after: [`Total: ${sum}`] })}
          isAcross={!isPayments && part !== "Batches"}
          isRead={lines !== undefined}
          {...off}
        />
        <input
          ref={input}
          type="file"
          hidden
          aria-label="Transaction report of X-Charge"
          onChange={(event) => {
            void take(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {off.why ? (
        <p className={styles.quiet}>{off.why}</p>
      ) : error && !found ? (
        <Trouble error={error} onRetry={() => void refetch()} />
      ) : !lines ? (
        <Loading>Comparing</Loading>
      ) : (
        <>
          <div className={styles.list}>
            <Grid
              label="X-Charge"
              handle={grid}
              rows={lines}
              columns={columns}
              rowKey={rowKey}
              startsCompact
              onOpen={({ PatNum }) => goToAccount(PatNum)}
              menu={([one]) =>
                one
                  ? [
                      {
                        text: "Go to Account",
                        icon: "account",
                        keys: "Enter",
                        onSelect: () => goToAccount(one.PatNum),
                        ...(one.PatNum ? missing("AccountModule") : { why: "It is not known whose it is." }),
                      },
                      {
                        text: "Open Payment",
                        icon: "open",
                        onSelect: () => go(`/payments/${one.PayNum}`),
                        ...(!one.PayNum && { why: "There is no payment on the account." }),
                      },
                    ]
                  : []
              }
              empty={part === "Batches" ? "All Batch totals match." : "Nothing in these days."}
            />
          </div>
          <Foot>
            <span>
              <strong>{lines.length}</strong> shown
            </span>
            {sum !== null && <span>{sum}</span>}
          </Foot>
        </>
      )}
    </div>
  );
}
