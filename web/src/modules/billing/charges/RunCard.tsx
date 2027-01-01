// SPDX-License-Identifier: AGPL-3.0-or-later
// How a run of charges goes, what it did, and the patients for whom something is still to be done, with Go On and Undo.
import { nameOf as patientName, usePatients } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import styles from "../Billing.module.css";
import { useGo, useGoToAccount } from "../parts";
import * as rules from "./run";
import type { ChargeRun } from "./useChargeRun";

type Line = rules.Row & { at: number; name: string };
const lineKey = ({ at }: Line) => at;

export function RunCard({
  charge: { run, isBusy, isStopping, stop },
  onClose,
  onGoOn,
  onUndo,
}: {
  charge: ChargeRun;
  onClose: () => void;
  /** Finance, billing and late charges only. */
  onGoOn?: (run: rules.Run) => void;
  onUndo?: (run: rules.Run) => void;
}) {
  const { missing } = useRights();
  const go = useGo();
  const goToAccount = useGoToAccount();
  const rows = run && rules.isOfCharges(run) ? rules.rowsOf(run) : [];
  const given = run ? rules.namesOf(run) : new Map<number, string>();
  const { rows: patients = [] } = usePatients([
    ...new Set(rows.map(({ PatNum }) => PatNum).filter((num) => !given.has(num))),
  ]);
  if (!run) return null;
  const nameFor = (PatNum: number) => {
    const found = patients.find((one) => one.PatNum === PatNum);
    return given.get(PatNum) ?? (found ? patientName(found) : `#${PatNum}`);
  };
  const lines: Line[] = rows.map((row, at) => ({ ...row, at, name: nameFor(row.PatNum) }));
  const isCharges = rules.isOfCharges(run);
  const isGoing = rules.isGoing(run);
  const texts = isCharges
    ? rules.linesOf(run)
    : run.JobType === "RecurringCharges"
      ? rules.recurringLines(run)
      : isGoing
        ? [rules.progressText(run, "repeating charges")]
        : rules.repeatingLines(run);
  const title = isCharges && rules.isUnfinished(run) ? "Charges Not Finished" : isGoing ? "Running" : "Done";
  return (
    <Card
      title={title}
      actions={
        <>
          {isGoing && (
            <Button busy={isStopping} onPress={() => void stop()}>
              Stop
            </Button>
          )}
          {isCharges && onGoOn && rules.canGoOn(run) && (
            <Button busy={isBusy} onPress={() => onGoOn(run)} {...missing("Setup")}>
              Go On
            </Button>
          )}
          {isCharges && onUndo && rules.canUndo(run) && (
            <Button busy={isBusy} onPress={() => onUndo(run)} {...missing("Setup")}>
              {rules.isUndo(run) ? "Undo Again" : "Undo"}
            </Button>
          )}
          {!isGoing && (
            <Button kind="subtle" icon="close" iconOnly onPress={onClose}>
              Close
            </Button>
          )}
        </>
      }
    >
      <div className={styles.stack} role="status">
        {isCharges && <strong>{rules.firstText(run)}</strong>}
        {isGoing && (
          <progress
            className={styles.progress}
            aria-label="How far it is"
            {...(run.Total > 0 && { value: run.Done, max: run.Total })}
          />
        )}
        {texts.map((text) => (
          <p key={text}>{text}</p>
        ))}
        {isGoing && <p className={styles.quiet}>You can go on working. What is done stays done.</p>}
      </div>
      {lines.length > 0 && (
        <div className={styles.inCard}>
          <Grid
            label="Patients of this run"
            rows={lines}
            columns={columns}
            rowKey={lineKey}
            startsCompact
            onOpen={({ PatNum }) => goToAccount(PatNum)}
            menu={([line]) =>
              line
                ? [
                    {
                      text: "Go to Account",
                      icon: "account",
                      keys: "Enter",
                      onSelect: () => goToAccount(line.PatNum),
                      ...missing("AccountModule"),
                    },
                    ...(line.LedgerSaveNum
                      ? [
                          {
                            text: "Open Unfinished Save",
                            onSelect: () => go(`/billing/card-transactions?save=${line.LedgerSaveNum}`),
                          },
                        ]
                      : []),
                  ]
                : []
            }
          />
        </div>
      )}
    </Card>
  );
}

const columns: readonly Column<Line>[] = [
  { id: "patient", head: "Patient", width: 130, grow: 1, text: ({ name }) => name, look: () => ({ isBold: true }) },
  { id: "why", head: "Why", width: 220, grow: 3, isWrapped: true, text: ({ why }) => why },
  {
    id: "part",
    head: "Saved in Part",
    width: 88,
    align: "center",
    text: ({ LedgerSaveNum }) => (LedgerSaveNum ? "X" : ""),
    hint: ({ LedgerSaveNum }) => (LedgerSaveNum ? "Finish or settle it in Card Transactions, then Go On" : undefined),
  },
];
