// SPDX-License-Identifier: AGPL-3.0-or-later
// Reconciles of an account, and one of them: entries are marked until the difference to the bank's statement is zero (FormReconciles,
// FormReconcileEdit). Nothing is stored before Save.

import { useEffect, useMemo, useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import { useApi } from "../../../app/data";
import { asCsv, keep } from "../../../app/exports";
import { prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { listOf, PrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField, Fields as FieldGrid } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney, toCents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { phoneText } from "../../../ui/phone";
import { Failed, Loading, Nothing } from "../../../ui/States";
import { ifRead } from "../../../ui/wrong";
import styles from "./Accounting.module.css";
import { amountText, type Entry } from "./ledger";
import {
  bodyOf,
  draftOf,
  isChanged,
  isFound,
  mergedDraft,
  type Reconcile,
  sumOf,
  target,
  type Window,
} from "./reconcile";
import { accountingWords } from "./useAccounts";

interface Props {
  AccountNum: number;
  onDone: () => Promise<void>;
  onClose: () => void;
}

const reconcileKey = ({ ReconcileNum }: Reconcile) => ReconcileNum ?? 0;
const reconcileColumns: readonly Column<Reconcile>[] = [
  { id: "date", head: "Date", width: 100, text: (one) => shortDate(one.DateReconcile) },
  {
    id: "end",
    head: "Ending Bal",
    width: 120,
    align: "right",
    text: (one) => showMoney(toCents(one.EndingBal ?? 0)),
  },
  { id: "locked", head: "Locked", width: 80, grow: 1, text: (one) => (one.IsLocked ? "X" : "") },
];

export function ReconcilesPanel({ AccountNum, onDone, onClose }: Props) {
  const { open } = useSidePanel();
  const edit = useRights().missing("AccountingEdit");
  const answer = useApi("listReconcilesShown", { Query: { AccountNum, Last: true, Limit: 1000 } });
  const rows = useMemo(() => [...(answer.data?.data.Items ?? [])].reverse(), [answer.data]);
  const show = (ReconcileNum: number | null) =>
    void open(
      (close) => (
        <ReconcilePanel
          AccountNum={AccountNum}
          ReconcileNum={ReconcileNum}
          onDone={async () => {
            await Promise.all([answer.refetch(), onDone()]);
          }}
          onClose={close}
        />
      ),
      { name: `reconcile ${ReconcileNum ?? `new ${AccountNum}`}`, comesBack: true },
    );
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <Panel
      title="Reconciles"
      onClose={onClose}
      buttons={
        <Button kind="primary" icon="add" {...edit} onPress={() => show(null)}>
          Add
        </Button>
      }
    >
      {answer.data ? (
        <div className={styles.reconciles}>
          <Grid
            label="Reconciles"
            rows={rows}
            columns={reconcileColumns}
            rowKey={reconcileKey}
            keepsOrder
            onOpen={(one) => show(reconcileKey(one))}
            menu={([one]) => (one ? [{ text: "Edit", icon: "edit", onSelect: () => show(reconcileKey(one)) }] : [])}
            empty="This account was never reconciled."
          />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

type Of = { ReconcileNum: number } | { AccountNum: number };
/** All entries, however many pages they have: one that isn't here would be detached by Save. */
async function readAll(of: Of, Unlocked: boolean): Promise<Window> {
  const Items: Entry[] = [];
  for (;;) {
    const { data } = await read("getReconcileEdit", { Query: { ...of, Unlocked, Limit: 1000, Offset: Items.length } });
    Items.push(...data.Items);
    if (!data.Next || data.Items.length === 0) return { ...data, Items };
  }
}

function ReconcilePanel({ AccountNum, ReconcileNum, ...rest }: Props & { ReconcileNum: number | null }) {
  const of: Of = ReconcileNum ? { ReconcileNum } : { AccountNum };
  const [found, setFound] = useState<Window | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tries, setTries] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once; what others change meanwhile the save finds out
  useEffect(() => {
    let isWanted = true;
    setError(null);
    readAll(of, false).then(
      (data) => isWanted && setFound(data),
      (wrong: unknown) => isWanted && setError(wrong),
    );
    return () => {
      isWanted = false;
    };
  }, [tries]);
  if (found) return <Edit window={found} of={of} AccountNum={AccountNum} {...rest} />;
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title="Edit Reconcile" onClose={rest.onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => setTries(tries + 1)}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

const entryKey = ({ JournalEntryNum }: Entry) => JournalEntryNum ?? 0;
/** After one of these the entries are others than those on the screen. */
const meanwhile = ["entry_taken", "record_changed", "wrong_account"];

function Edit({ window: first, of, AccountNum, onDone, onClose }: Props & { window: Window; of: Of }) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const edit = useRights().missing("AccountingEdit");
  const isBlocked = Boolean(edit.needs || edit.why);
  const { save, isSaving } = useSave("saveReconcile");
  const { save: remove, isSaving: isDeleting } = useSave("deleteReconcile");
  const [known, setKnown] = useState(first);
  const ReconcileNum = first.Reconcile?.ReconcileNum ?? null;
  const [before, setBefore] = useState(() => draftOf(first.Reconcile, first.Items, today));
  const [mine, setMine] = useState(before);
  /** The free entries are here too: not while one is opened locked. */
  const [hasFree, setHasFree] = useState(!before.isLocked);
  const [wasUnlocked, setUnlocked] = useState(false);
  const [faults, setFaults] = useState<{ date?: string | null; start?: string | null; end?: string | null }>({});
  const [wanted, setWanted] = useState<Cents | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const sum = sumOf(known.Items, mine.cleared);
  const difference = target(mine) - sum;
  const isFixed = mine.isLocked || isBlocked;
  const rows = useMemo(
    () => known.Items.filter((one) => !mine.isLocked || mine.cleared.has(entryKey(one))),
    [known, mine.isLocked, mine.cleared],
  );
  const mark = (num: number, is: boolean) => {
    const cleared = new Set(mine.cleared);
    if (is) cleared.add(num);
    else cleared.delete(num);
    setMine({ ...mine, cleared });
  };
  /** The entries as they are now, with the marks of this person. */
  const readAgain = async (doesUnlock = false) => {
    const now = await readAll(of, true);
    const stored = draftOf(now.Reconcile, now.Items, today);
    setKnown(now);
    setBefore(stored);
    setHasFree(true);
    setMine((was) => ({
      ...mergedDraft(before, was, stored, new Set(now.Items.map(entryKey))),
      isLocked: !doesUnlock && stored.isLocked,
    }));
    if (doesUnlock || (mine.isLocked && !stored.isLocked)) setUnlocked(true);
  };
  const lock = async (is: boolean) => {
    setTrouble(null);
    if (is) {
      if (difference !== 0) setTrouble("Target change must match sum of transactions.");
      else setMine({ ...mine, isLocked: true });
      return;
    }
    if (!hasFree) {
      try {
        // Somebody else may have saved it since it was opened here.
        await readAgain(true);
      } catch (error) {
        setTrouble(accountingWords(error));
      }
      return;
    }
    setUnlocked(true);
    setMine({ ...mine, isLocked: false });
  };
  const onSave = async (): Promise<boolean> => {
    setTrouble(null);
    if (!mine.date) setFaults({ ...faults, date: faults.date ?? "Please enter a date." });
    if (!mine.date || faults.date || faults.start || faults.end) return false;
    const saved = await save(
      { Body: bodyOf(mine, before, { ReconcileNum, AccountNum, wasUnlocked }) },
      { etag: known.WholeETag ?? undefined },
    );
    if (saved.ok) {
      await onDone();
      tell({ kind: "done", text: "The reconcile is saved." });
      onClose();
      return true;
    }
    setTrouble(accountingWords(saved.error));
    if (saved.error instanceof ApiError && (saved.error.status === 412 || meanwhile.includes(saved.error.code ?? "")))
      await readAgain().catch((error: unknown) => setTrouble(accountingWords(error)));
    return false;
  };
  const onDelete = async () => {
    if (mine.isLocked) {
      setTrouble("Reconcile is locked. Unlock first to delete.");
      return;
    }
    const isSure = await ask({
      title: "Delete this entire reconcile?",
      text: "Its entries stay, and are free again.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure || ReconcileNum === null) return;
    const gone = await remove({ Path: { ReconcileNum } }, { etag: known.WholeETag ?? undefined });
    if (!gone.ok) {
      setTrouble(accountingWords(gone.error));
      return;
    }
    await onDone();
    tell({ kind: "done", text: "The reconcile is deleted." });
    onClose();
  };
  const columns: readonly Column<Entry>[] = [
    { id: "check", head: "Chk #", width: 64, text: (one) => one.CheckNumber ?? "" },
    {
      id: "date",
      head: "Date",
      width: 92,
      text: (one) => shortDate(one.DateDisplayed),
      sortBy: (one) => one.DateDisplayed ?? "",
    },
    { id: "memo", head: "Memo", width: 130, grow: 1, text: (one) => one.Memo ?? "" },
    {
      id: "deposits",
      head: "Deposits",
      width: 92,
      align: "right",
      text: (one) => amountText(one.DebitAmt),
      sortBy: (one) => one.DebitAmt ?? 0,
    },
    {
      id: "withdrawals",
      head: "Withdrawals",
      width: 96,
      align: "right",
      text: (one) => amountText(one.CreditAmt),
      sortBy: (one) => one.CreditAmt ?? 0,
    },
    { id: "clear", head: "X", width: 32, text: (one) => (mine.cleared.has(entryKey(one)) ? "X" : "") },
  ];
  const prefs = useLists("Prefs").lists?.Prefs ?? [];
  const title = `Reconcile ${known.Account.Description} ${shortDate(mine.date)}`;
  const found = wanted === null ? 0 : rows.filter((one) => isFound(one, wanted)).length;
  return (
    <Panel
      title={ReconcileNum ? "Edit Reconcile" : "Add Reconcile"}
      about={known.Account.Description}
      isWide
      isUnsaved={isChanged(mine, before)}
      isSaving={isSaving || isDeleting}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      {...(!isBlocked && { onSave })}
      buttons={
        <>
          <PrintList
            grid={listOf(
              columns.map(({ head, align }) => ({ head, isRight: align === "right" })),
              rows.map((one) => ({ key: entryKey(one), cells: columns.map(({ text }) => text(one)) })),
            )}
            log={{ Kind: "Reconcile" }}
            title="RECONCILE"
            about={[
              (known.Account.Description ?? "").toUpperCase(),
              ...[prefOf(prefs, "PracticeTitle"), phoneText(prefOf(prefs, "PracticePhone"))].filter(Boolean),
              shortDate(today),
              `Reconcile Date: ${shortDate(mine.date)}`,
              `Starting Balance: ${showMoney(mine.start ?? 0)}`,
              `Ending Balance: ${showMoney(mine.end ?? 0)}`,
            ]}
            isRead
          />
          <Button onPress={() => keep(`${title}.csv`, asCsv([{ title, columns, lines: rows }]), "text/csv")}>
            Export .csv
          </Button>
          {ReconcileNum && (
            <Button kind="danger" {...edit} onPress={() => void onDelete()}>
              Delete
            </Button>
          )}
        </>
      }
      onClose={onClose}
    >
      <div className={styles.form}>
        <FieldGrid>
          <DateField
            label="Date"
            required
            value={mine.date}
            fault={faults.date}
            readOnly={isBlocked}
            onChange={(date, wrong) => {
              setMine({ ...mine, date });
              setFaults({ ...faults, date: wrong });
            }}
          />
          <CheckField label="Locked" checked={mine.isLocked} readOnly={isBlocked} onChange={(is) => void lock(is)} />
          <MoneyField
            label="Starting Balance"
            value={mine.start}
            fault={faults.start}
            readOnly={isFixed}
            onChange={(start, wrong) => {
              setMine({ ...mine, start });
              setFaults({ ...faults, start: wrong });
            }}
          />
          <MoneyField
            label="Ending Balance"
            value={mine.end}
            fault={faults.end}
            readOnly={isFixed}
            onChange={(end, wrong) => {
              setMine({ ...mine, end });
              setFaults({ ...faults, end: wrong });
            }}
          />
        </FieldGrid>
        <p className={styles.sums} role="status">
          <span>{`Target Change ${showMoney(target(mine))}`}</span>
          <span>{`Sum of Transactions ${showMoney(sum)}`}</span>
          <strong className={difference === 0 ? undefined : styles.off}>{`Difference ${showMoney(difference)}`}</strong>
        </p>
        <MoneyField
          label="Find Amount"
          hint={wanted === null ? undefined : found === 1 ? "One entry has it." : `${found} entries have it.`}
          value={wanted}
          onChange={ifRead(setWanted)}
        />
        <div className={styles.marked}>
          <table className={styles.table}>
            <caption className="only-read">Entries</caption>
            <thead>
              <tr>
                <th scope="col">Clear</th>
                <th scope="col">Chk #</th>
                <th scope="col">Date</th>
                <th scope="col">Memo</th>
                <th scope="col" className={styles.number}>
                  Deposits
                </th>
                <th scope="col" className={styles.number}>
                  Withdrawals
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((one) => {
                const num = entryKey(one);
                const day = shortDate(one.DateDisplayed);
                const amount = amountText(one.DebitAmt) || amountText(one.CreditAmt);
                return (
                  <tr key={num} className={isFound(one, wanted) ? styles.found : undefined}>
                    <td>
                      <CheckField
                        label={`Clear ${[one.CheckNumber, day, amount].filter(Boolean).join(", ")}`}
                        labelHidden
                        checked={mine.cleared.has(num)}
                        readOnly={isFixed}
                        onChange={(is) => mark(num, is)}
                      />
                    </td>
                    <td>{one.CheckNumber}</td>
                    <td>{day}</td>
                    <td>{one.Memo}</td>
                    <td className={styles.number}>{amountText(one.DebitAmt)}</td>
                    <td className={styles.number}>{amountText(one.CreditAmt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <Nothing>No entry waits to be cleared.</Nothing>}
        </div>
      </div>
    </Panel>
  );
}
