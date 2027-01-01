// SPDX-License-Identifier: AGPL-3.0-or-later
// Conversion Payment Dates: income transfers that clean up converted history get the day of the conversion (FormDatabaseMaintConvPayDates).
import { useMemo, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { type Day, shortDate } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Panel } from "../../../ui/Panel";
import { Nothing } from "../../../ui/States";
import { useBackupBefore } from "../jobs/backup";
import { counted, Ended, endingOf, useEnding } from "../jobs/Job";
import styles from "../Tools.module.css";

type Row = Operations["listConversionIncomeTransfers"]["Answer"]["Items"][number];
const rowKey = ({ PayNum }: Row) => PayNum;
const nameOf = ({ PatientName }: Row) => (PatientName ? `${PatientName.LName}, ${PatientName.FName}` : "");
/** The most in one request. */
const atOnce = 500;
const number = (id: string, head: string, width: number, of: (row: Row) => number): Column<Row> => ({
  id,
  head,
  width,
  align: "right",
  text: (row) => String(of(row)),
  sortBy: of,
});
const splitsOf = ({ SplitCounts: { Converted, AfterConversion, PayPlan, Unattached } }: Row) =>
  Converted + AfterConversion + PayPlan + Unattached;

export function ConversionPanel({ onClose }: { onClose: () => void }) {
  const [day, setDay] = useState<{ day: Day | null; fault: string | null }>({ day: null, fault: null });
  const [found, setFound] = useState<{ day: Day; rows: readonly Row[] } | null>(null);
  const [marked, setMarked] = useState<ReadonlySet<Key>>(new Set());
  const [isFinding, setFinding] = useState(false);
  const { ending, setEnding, clear } = useEnding();
  const { save, isSaving } = useSave("moveConversionIncomeTransfers");
  const before = useBackupBefore();

  const find = async (DateConversion: Day) => {
    setFinding(true);
    try {
      const { data } = await read("listConversionIncomeTransfers", { Query: { DateConversion } });
      setFound({ day: DateConversion, rows: data.Items });
      setMarked(new Set(data.Items.filter(({ IsConversionTransfer }) => IsConversionTransfer).map(rowKey)));
    } catch (error) {
      setFound(null);
      setEnding(endingOf(error, ""));
    } finally {
      setFinding(false);
    }
  };
  const change = async () => {
    if (!found) return;
    const some = found.rows.filter((row) => marked.has(row.PayNum));
    const others = some.filter(({ IsConversionTransfer }) => !IsConversionTransfer).length;
    clear();
    const decided = await before("DatabaseMaintenance", {
      title: `Date ${counted(some.length, "income transfer")} on ${shortDate(found.day)}?`,
      text: [
        others > 0 &&
          `Of these, not suggested: ${others}. They move money of entries after the conversion date, of a payment plan, or only unearned money.`,
        "Their splits get the same date. Reports for the old dates will change. Each change is written to the audit trail and the database maintenance log.",
      ]
        .filter(Boolean)
        .join(" "),
      yes: "Change Dates",
    });
    if (decided.is === "failed") setEnding(endingOf(decided.error, "Nothing was changed."));
    if (decided.is !== "yes") return;
    let moved = 0;
    let skipped = 0;
    for (let at = 0; at < some.length; at += atOnce) {
      const PayNums = some.slice(at, at + atOnce).map(rowKey);
      const saved = await save({ Body: { DateConversion: found.day, PayNums } });
      if (!saved.ok) {
        const end = endingOf(saved.error, "The list shows what is still to be changed.");
        setEnding({ ...end, text: `Changed: ${moved}. ${end.text}` });
        void find(found.day);
        return;
      }
      moved += saved.data.Moved.length;
      skipped += saved.data.Skipped.length;
    }
    setEnding({
      kind: skipped > 0 ? "warning" : "done",
      text: `${counted(moved, "income transfer")} dated on ${shortDate(found.day)}.${skipped > 0 ? ` Changed by somebody meanwhile, and left: ${skipped}.` : ""}`,
    });
    void find(found.day);
  };
  const columns = useMemo<readonly Column<Row>[]>(
    () => [
      {
        id: "date",
        head: "Date",
        width: 80,
        text: ({ PayDate }) => shortDate(PayDate) || "none",
        sortBy: ({ PayDate }) => PayDate,
      },
      {
        id: "entered",
        head: "Entered",
        width: 80,
        text: ({ DateEntry }) => shortDate(DateEntry),
        sortBy: ({ DateEntry }) => DateEntry,
      },
      { id: "name", head: "Patient", width: 130, grow: 1, text: nameOf },
      {
        id: "suggested",
        head: "Suggested",
        width: 75,
        align: "center",
        text: ({ IsConversionTransfer }) => (IsConversionTransfer ? "X" : ""),
      },
      number("patient", "Pat Num", 70, ({ PatNum }) => PatNum),
      number("splits", "Splits", 50, splitsOf),
      number("converted", "Converted", 70, ({ SplitCounts }) => SplitCounts.Converted),
      number("after", "After Conv", 75, ({ SplitCounts }) => SplitCounts.AfterConversion),
      number("plan", "Pay Plan", 65, ({ SplitCounts }) => SplitCounts.PayPlan),
      number("unearned", "Unearned", 70, ({ SplitCounts }) => SplitCounts.Unattached),
    ],
    [],
  );
  const why = !found
    ? "Enter the conversion date and press Find."
    : day.day !== found.day
      ? "The conversion date changed since the list was filled. Press Find first."
      : marked.size === 0
        ? "Mark the income transfers to date on the conversion date."
        : undefined;
  return (
    <Panel
      title="Conversion Payment Dates"
      isWide
      onClose={onClose}
      buttons={
        <>
          <Button kind="danger" why={why} busy={isSaving} onPress={() => void change()}>
            Change Dates
          </Button>
          <Button onPress={onClose}>Close</Button>
        </>
      }
    >
      <div className={styles.stack}>
        <Ended ending={ending} onClose={clear} />
        <p>
          After a data conversion, the income transfers that clean up the converted history are dated on the conversion
          date, so that they do not change the reports of the days after it. The list shows the income transfers dated
          after it, or with no date. Those that only move money of entries dated on or before it are marked.
        </p>
        <div className={styles.filters}>
          <DateField label="Conversion date" value={day.day} onChange={(next, fault) => setDay({ day: next, fault })} />
          <Button
            busy={isFinding}
            why={day.day === null || day.fault ? "Enter a valid conversion date." : undefined}
            onPress={() => {
              clear();
              if (day.day) void find(day.day);
            }}
          >
            Find
          </Button>
        </div>
        {found && (
          <>
            <p role="status">
              {`Income transfers dated after ${shortDate(found.day)}: ${found.rows.length}. Suggested: ${found.rows.filter(({ IsConversionTransfer }) => IsConversionTransfer).length}.`}
            </p>
            <Grid
              label="Income transfers"
              rows={found.rows}
              columns={columns}
              rowKey={rowKey}
              selection="many"
              selected={marked}
              onSelect={setMarked}
              startsCompact
              empty={<Nothing>There are none.</Nothing>}
            />
          </>
        )}
      </div>
    </Panel>
  );
}
