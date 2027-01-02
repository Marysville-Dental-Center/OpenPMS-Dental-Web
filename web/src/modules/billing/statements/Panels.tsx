// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the Billing List: how a send goes and what it did, the print batches that wait, and changing several statements.
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { ChoiceField, Fields, NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { Trouble, wordsFor } from "../parts";
import tables from "../Tables.module.css";
import { Limit, type Mode, modeText, nameText, partsOf, type Row } from "./list";
import { PrintBatch } from "./PrintBatch";
import * as rules from "./run";
import { goesOn, useRun } from "./useRun";

/** Starts at once, and stays until it is closed. The run goes on without it. */
export function Sending({ rows, onDone }: { rows: readonly Row[]; onDone: () => void }) {
  const { close } = useSidePanel();
  const { save } = useSave("sendStatements", { record: "the statements" });
  const { run, follow, stop } = useRun();
  const [ended, setEnded] = useState<readonly rules.Run[]>([]);
  /** What is open: nothing yet, all of it is known, or nobody knows how the part at hand went. */
  const [state, setState] = useState<"going" | "over" | "unknown">("going");
  const [wrong, setWrong] = useState<string | null>(null);
  const isStarted = useRef(false);
  const parts = useMemo(() => partsOf(rows.map(({ StatementNum }) => StatementNum)), [rows]);
  /** The part at hand, and its run as soon as there is one. */
  const at = useRef<{ part: number; run: rules.Run | null }>({ part: 0, run: null });
  const send = useCallback(async () => {
    setState("going");
    setWrong(null);
    try {
      for (let StatementNums = parts[at.current.part]; StatementNums; StatementNums = parts[at.current.part]) {
        if (!at.current.run) {
          const started = await save({ Body: { StatementNums: [...StatementNums] } });
          if (!started.ok) throw started.error;
          at.current.run = started.data;
        }
        const done = await follow(at.current.run);
        if (!done) return;
        setEnded((before) => [...before, done]);
        at.current = { part: at.current.part + 1, run: null };
        if (done.State === "Cancelled") break;
      }
    } catch (error) {
      // It began, and only how far it is can't be read.
      if (at.current.run) {
        setWrong(`${wordsFor(error)} ${goesOn}`);
        setState("unknown");
        return;
      }
      setWrong(wordsFor(error));
    }
    setState("over");
    onDone();
  }, [parts, save, follow, onDone]);
  useEffect(() => {
    if (isStarted.current) return;
    isStarted.current = true;
    void send();
  }, [send]);
  const byNum = useMemo(() => new Map(rows.map((row) => [row.StatementNum, row])), [rows]);
  const { printed, emailed, electronic, skipped, mailings, files, failed } = rules.sumOfRuns(ended);
  return (
    <Panel
      title={`${rows.length} ${rows.length === 1 ? "statement" : "statements"}`}
      onClose={close}
      message={wrong && <Bar kind="danger">{wrong}</Bar>}
      buttons={
        state === "unknown" ? (
          <Button onPress={() => void send()}>Look again</Button>
        ) : (
          state === "going" && run && <Button onPress={stop}>Stop</Button>
        )
      }
    >
      <div className={styles.stack}>
        {state === "unknown" ? null : state === "going" ? (
          <>
            <p role="status">{run ? rules.progressText(run) : "Waiting to start"}</p>
            <progress
              className={styles.progress}
              aria-label="Statements done"
              {...(run && run.StatementsTotal > 0 && { value: run.StatementsDone, max: run.StatementsTotal })}
            />
            <p className={styles.quiet}>You can go on working. What is done stays done.</p>
          </>
        ) : (
          <>
            <strong className={styles.large}>{`${emailed + electronic} sent, ${printed} to print`}</strong>
            {failed.map((text) => (
              <Bar key={text} kind="warning">
                {text}
              </Bar>
            ))}
            <Facts
              facts={[
                { name: "Electronic", value: `${electronic} sent` },
                { name: "Email", value: `${emailed} sent` },
                { name: "Mail", value: `${printed} to print` },
                { name: "Not sent", value: skipped.length > 0 && `${skipped.length}` },
              ]}
            />
            {skipped.length > 0 && (
              <Card title="Not sent" level={3} isFlush>
                <div className={tables.table}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Patient</th>
                        <th scope="col">Why</th>
                      </tr>
                    </thead>
                    <tbody>
                      {skipped.map(({ StatementNum, Reason, Detail }) => {
                        const row = byNum.get(StatementNum);
                        return (
                          <tr key={StatementNum}>
                            <td>{row ? nameText(row) : `Statement ${StatementNum}`}</td>
                            <td>
                              {[rules.reasonText(Reason, row?.Mode_), Detail?.trim() && `(${Detail.trim()})`]
                                .filter(Boolean)
                                .join(" ")}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
            {files.map((file) => (
              <SaveFile key={`${file.RunNum} ${file.FileNum}`} {...file} />
            ))}
            {mailings.map((MailingNum) => (
              <PrintBatch
                key={MailingNum}
                MailingNum={MailingNum}
                count={ended.find((one) => one.MailingNum === MailingNum)?.Printed ?? 0}
                onPrinted={onDone}
              />
            ))}
          </>
        )}
      </div>
    </Panel>
  );
}

/** A file for the service that sends the statements, where the practice hands it over itself. */
function SaveFile({
  RunNum,
  FileNum,
  FileName,
  Statements,
}: {
  RunNum: number;
  FileNum: number;
  FileName: string;
  Statements: number;
}) {
  const [wrong, setWrong] = useState<string | null>(null);
  const keep = async () => {
    try {
      const { data } = await askApi("getStatementRunFile", { Path: { RunNum, FileNum } });
      const address = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = address;
      // Only a name: whatever stands before it would be a folder.
      link.download = FileName.split(/[\\/]/).at(-1) || "Statements.xml";
      link.click();
      URL.revokeObjectURL(address);
    } catch (error) {
      setWrong(wordsFor(error));
    }
  };
  return (
    <Bar kind={wrong ? "danger" : "info"} actions={<Button onPress={() => void keep()}>Save the file</Button>}>
      {wrong ?? `${Statements} statements stand in a file for the service that sends them.`}
    </Bar>
  );
}

export function Batches({ words, onDone }: { words: Words; onDone: () => void }) {
  const { close } = useSidePanel();
  const answer = useApi("listStatementMailings", { Query: { State: "Waiting" } });
  // One that was printed keeps its place and says so.
  const [shown, setShown] = useState<readonly Schemas["WorkflowStatementMailing"][] | null>(null);
  const items = shown ?? answer.data?.data.Items;
  useEffect(() => {
    if (answer.data && !shown) setShown(answer.data.data.Items);
  }, [answer.data, shown]);
  return (
    <Panel title="Print Batches" isWide onClose={close}>
      {answer.error && !items ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !items ? (
        <Loading />
      ) : items.length === 0 ? (
        <p>No print batches are waiting.</p>
      ) : (
        <div className={styles.stack}>
          {items.map((one) => (
            <PrintBatch
              key={one.MailingNum}
              MailingNum={one.MailingNum}
              count={one.StatementNums.length}
              about={rules.batchText(one, words.clinic)}
              onPrinted={onDone}
            />
          ))}
        </div>
      )}
    </Panel>
  );
}

type Changes = Schemas["StatementsChange"];
type Options = Schemas["BillingListOptions"];
const modes: readonly Mode[] = ["Mail", "InPerson", "Email", "Electronic"];
const yesNo = [
  { value: "Yes", text: "Yes" },
  { value: "No", text: "No" },
] as const;
const checks = [
  ["HidePayment", "Hide payment options"],
  ["SinglePatient", "Single patient only"],
  ["Intermingled", "Intermingle family members"],
  ["IsServiceDateView", "Service Date View"],
] as const satisfies readonly (readonly [keyof Changes, string])[];

/** These statements with what stands on them, read in parts of as many as the API gives at once. */
export async function withOptions(nums: readonly number[]): Promise<Row[]> {
  const all: Row[] = [];
  for (const StatementNums of partsOf(nums, Limit)) {
    const Query = { StatementNums, Parts: ["Options" as const], Limit };
    all.push(...(await askApi("getBillingList", { Query })).data.Items);
  }
  return all;
}

/** What all of them have alike; undefined where they differ. */
function common<T>(rows: readonly Row[], of: (row: Row, options: Options) => T): T | undefined {
  const values = new Set(rows.flatMap((row) => (row.Options ? [of(row, row.Options)] : [])));
  return values.size === 1 ? [...values][0] : undefined;
}

/** Only what somebody chooses is written; the rest stays in each as it is. */
export function EditStatements({ nums, onSaved }: { nums: readonly number[]; onSaved: () => void }) {
  const { close } = useSidePanel();
  const tell = useTell();
  const answer = useQuery({
    queryKey: ["getBillingList", { edits: nums }],
    queryFn: () => withOptions(nums),
    gcTime: 0,
  });
  const { save, isSaving } = useSave("updateStatements");
  const [changes, setChanges] = useState<Changes>({});
  const [wrong, setWrong] = useState<string | null>(null);
  const isChanged = Object.keys(changes).length > 0;
  useUnsaved(isChanged);
  const rows = answer.data;
  /** How far a save of many came: when a part is refused, the next one goes on with it. */
  const done = useRef({ for: "", parts: 0, updated: 0, not: 0 });
  const keep = async () => {
    const what = JSON.stringify(changes);
    if (done.current.for !== what) done.current = { for: what, parts: 0, updated: 0, not: 0 };
    const now = done.current;
    for (const StatementNums of partsOf(nums, Limit).slice(now.parts)) {
      const saved = await save({ Body: { StatementNums, Changes: changes } });
      if (!saved.ok) {
        setWrong(
          [now.updated > 0 && `${now.updated} changed already.`, wordsFor(saved.error)].filter(Boolean).join(" "),
        );
        return false;
      }
      now.parts += 1;
      now.updated += saved.data.Updated.length;
      now.not += saved.data.NotUpdated.length;
    }
    const left = now.not > 0 ? ` ${now.not} could not be changed.` : "";
    setChanges({});
    close();
    onSaved();
    tell({ kind: left ? "warning" : "done", text: `${now.updated} changed.${left}` });
    return true;
  };
  const set = (more: Changes) => setChanges({ ...changes, ...more });
  const differ = "They differ";
  const yesNoField = (name: (typeof checks)[number][0], label: string, was: readonly Row[]) => {
    const now = changes[name] ?? common(was, (_, options) => options[name]);
    return (
      <ChoiceField
        key={name}
        label={label}
        value={now === undefined ? null : now ? "Yes" : "No"}
        choices={yesNo}
        none={differ}
        onChange={(value) => set({ [name]: value === "Yes" })}
      />
    );
  };
  return (
    <Panel
      title={nums.length === 1 && rows?.[0] ? nameText(rows[0]) : `${nums.length} statements`}
      about="Only what you change here is changed."
      onClose={close}
      {...(rows && { onSave: keep })}
      isSaving={isSaving}
      isUnsaved={isChanged}
      message={wrong && <Bar kind="danger">{wrong}</Bar>}
    >
      {answer.error && !rows ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !rows ? (
        <Loading />
      ) : (
        <Fields>
          <ChoiceField
            label="Status"
            value={((is) => (is === undefined ? null : is ? "Sent" : "Unsent"))(
              changes.IsSent ?? common(rows, ({ IsSent }) => IsSent),
            )}
            choices={[
              { value: "Unsent", text: "Unsent" },
              { value: "Sent", text: "Sent" },
            ]}
            none={differ}
            onChange={(value) => set({ IsSent: value === "Sent" })}
          />
          <ChoiceField
            label="Mode"
            value={changes.Mode_ ?? common(rows, ({ Mode_ }) => Mode_) ?? null}
            choices={modes.map((mode) => ({ value: mode, text: modeText(mode) }))}
            none={differ}
            onChange={(Mode_) => set({ Mode_ })}
          />
          <DateField
            label="Date"
            hint={common(rows, ({ DateSent }) => DateSent) === undefined ? differ : undefined}
            value={changes.DateSent ?? common(rows, ({ DateSent }) => DateSent) ?? null}
            onChange={() => {}}
            onDone={(day) => day && set({ DateSent: day })}
          />
          <DateField
            label="Start Date"
            hint={common(rows, (_, one) => one.DateRangeFrom) === undefined ? differ : undefined}
            value={
              changes.DateRangeFrom !== undefined
                ? changes.DateRangeFrom
                : (common(rows, (_, one) => one.DateRangeFrom) ?? null)
            }
            onChange={() => {}}
            onDone={(day) => set({ DateRangeFrom: day })}
          />
          <DateField
            label="End Date"
            hint={common(rows, (_, one) => one.DateRangeTo) === undefined ? differ : undefined}
            value={
              changes.DateRangeTo !== undefined
                ? changes.DateRangeTo
                : (common(rows, (_, one) => one.DateRangeTo) ?? null)
            }
            onChange={() => {}}
            onDone={(day) => set({ DateRangeTo: day })}
          />
          {checks.map(([name, label]) => yesNoField(name, label, rows))}
          <NoteField
            kind="Statement"
            label="Note"
            hint={common(rows, (_, one) => one.Note) === undefined ? differ : undefined}
            value={changes.Note ?? common(rows, (_, one) => one.Note) ?? ""}
            onChange={(Note) => set({ Note })}
          />
          <NoteField
            kind="Statement"
            label="Bold Note"
            rows={2}
            hint={common(rows, (_, one) => one.NoteBold) === undefined ? differ : undefined}
            value={changes.NoteBold ?? common(rows, (_, one) => one.NoteBold) ?? ""}
            onChange={(NoteBold) => set({ NoteBold })}
          />
        </Fields>
      )}
    </Panel>
  );
}
