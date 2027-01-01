// SPDX-License-Identifier: AGPL-3.0-or-later
// Patient Status Setter: who had nothing for long gets another status (FormPatientStatusTool).
import { useEffect, useMemo, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { type Lists, prefOf, useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { addMonths, type Day, shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { PickManyField } from "../../../ui/PickField";
import { Loading, Nothing } from "../../../ui/States";
import styles from "../Tools.module.css";
import { ToolsFrame, Trouble } from "../ToolsFrame";
import { counted, Ended, endingOf, useEnding } from "./Job";

const title = "Patient Status Setter";
type Query = Operations["listPatientsForStatus"]["Query"];
type Row = Operations["listPatientsForStatus"]["Answer"]["Items"][number];
type Without = Query["Without"][number];
type Status = "Patient" | "Inactive" | "Archived" | "Deleted";

const statuses: readonly Status[] = ["Patient", "Inactive", "Archived", "Deleted"];
const choicesOf = (all: readonly Status[]) => all.map((value) => ({ value, text: value }));
const options: readonly { value: Without; text: string }[] = [
  { value: "TreatmentPlanned", text: "Planned Procedures" },
  { value: "Completed", text: "Completed Procedures" },
  { value: "Appointments", text: "Appointments" },
];
const refusals: Readonly<Record<string, string>> = {
  email_taken: "another patient has the e-mail address",
  patient_merged: "was merged into another patient",
  status_changed: "the status was changed meanwhile",
};
/** So many at a time: the server does one after the other, and an answer should come before anybody waits too long. */
const atOnce = 100;
const rowKey = ({ PatNum }: Row) => PatNum;
const nameOf = ({ LName, FName, MiddleI }: Row) => `${LName}, ${[FName, MiddleI].filter(Boolean).join(" ")}`;

export function StatusSetter() {
  const { missing } = useRights();
  const blocked = missing("SecurityAdmin");
  const { lists, error, refetch } = useLists("Prefs", "Clinics");
  if (blocked.needs || blocked.why) return <ToolsFrame title={title} blocked={blocked} />;
  if (lists) return <Setter lists={lists} />;
  return <ToolsFrame title={title}>{error ? <Trouble error={error} onRetry={refetch} /> : <Loading />}</ToolsFrame>;
}

function Setter({ lists }: { lists: Lists<"Prefs" | "Clinics"> }) {
  const today = useToday();
  const hasClinics = prefOf(lists.Prefs, "EasyNoClinics") === "0";
  const [from, setFrom] = useState<Status>("Patient");
  const [since, setSince] = useState<{ day: Day | null; fault: string | null }>({
    day: addMonths(today, -24),
    fault: null,
  });
  const [without, setWithout] = useState<ReadonlySet<Without>>(new Set(options.map(({ value }) => value)));
  const [clinics, setClinics] = useState<ReadonlySet<number>>(new Set());
  /** What was asked last. Nothing is read before somebody presses the button. */
  const [query, setQuery] = useState<Query | null>(null);
  const [found, setFound] = useState<{ rows: readonly Row[] | undefined; error: unknown }>({
    rows: undefined,
    error: null,
  });
  const [marked, setMarked] = useState<ReadonlySet<Key>>(new Set());
  const [to, setTo] = useState<Status>("Inactive");
  const [done, setDone] = useState<number | null>(null);
  const { ending, setEnding, clear } = useEnding();
  const { save } = useSave("setPatientStatuses");
  const ask = useAsk();

  useEffect(() => {
    if (!query) return;
    const leaving = new AbortController();
    const readAll = async () => {
      const rows: Row[] = [];
      for (;;) {
        const { data } = await read(
          "listPatientsForStatus",
          { Query: { ...query, Offset: rows.length, Limit: 1_000 } },
          { signal: leaving.signal },
        );
        rows.push(...data.Items);
        if (data.Items.length === 0 || rows.length >= data.Count) return rows;
      }
    };
    setFound({ rows: undefined, error: null });
    setMarked(new Set());
    readAll().then(
      (rows) => !leaving.signal.aborted && setFound({ rows, error: null }),
      (error: unknown) => !leaving.signal.aborted && setFound({ rows: undefined, error }),
    );
    return () => leaving.abort();
  }, [query]);

  const columns = useMemo<readonly Column<Row>[]>(
    () => [
      { id: "number", head: "PatNum", width: 75, text: ({ PatNum }) => String(PatNum), sortBy: ({ PatNum }) => PatNum },
      { id: "status", head: "Status", width: 90, text: ({ PatStatus }) => PatStatus },
      { id: "last", head: "Last Name", width: 110, grow: 2, text: ({ LName }) => LName },
      { id: "first", head: "First Name", width: 110, grow: 2, text: ({ FName }) => FName },
      { id: "middle", head: "Middle Name", width: 90, text: ({ MiddleI }) => MiddleI },
      {
        id: "birth",
        head: "Birthdate",
        width: 90,
        text: ({ Birthdate }) => shortDate(Birthdate),
        sortBy: ({ Birthdate }) => Birthdate ?? null,
      },
      ...(hasClinics
        ? [
            {
              id: "clinic",
              head: "Clinic",
              width: 90,
              text: ({ ClinicNum }: Row) => lists.Clinics.find((one) => one.ClinicNum === ClinicNum)?.Abbr ?? "",
            },
          ]
        : []),
    ],
    [hasClinics, lists.Clinics],
  );
  const targets = statuses.filter((one) => one !== query?.PatStatus && one !== "Deleted");
  const target = targets.includes(to) ? to : (targets[0] ?? "Patient");
  const create = () => {
    if (!since.day) return;
    clear();
    setQuery({
      PatStatus: from,
      Since: since.day,
      Without: options.map(({ value }) => value).filter((value) => without.has(value)),
      ...(hasClinics && clinics.size > 0 && { ClinicNums: [...clinics] }),
    });
  };
  const change = async () => {
    const rows = (found.rows ?? []).filter((row) => marked.has(row.PatNum));
    if (!query || rows.length === 0) return;
    const isSure = await ask({
      title: `Change the status of ${counted(rows.length, "patient")}?`,
      text: `From ${query.PatStatus} to ${target}. Their recalls follow the new status.`,
      yes: "Change status",
      isCareful: true,
    });
    if (!isSure) return;
    clear();
    setDone(0);
    let changed = 0;
    const refused: string[] = [];
    let failed: ReturnType<typeof endingOf> | null = null;
    for (let at = 0; at < rows.length && !failed; at += atOnce) {
      const some = rows.slice(at, at + atOnce);
      const saved = await save({
        Body: { PatNums: some.map(rowKey), StatusBefore: query.PatStatus, PatStatus: target },
      });
      if (saved.ok) {
        changed += saved.data.PatNums.length;
        for (const { PatNum, Code } of saved.data.Refused) {
          const row = some.find((one) => one.PatNum === PatNum);
          refused.push(`${row ? nameOf(row) : ""} (#${PatNum}): ${refusals[Code] ?? Code}`);
        }
        setDone(changed);
      } else failed = endingOf(saved.error, "The list is read again: who is still in it was not changed.");
    }
    setDone(null);
    setEnding({
      kind: failed ? failed.kind : refused.length > 0 ? "warning" : "done",
      text: [
        `${counted(changed, "patient")} changed from ${query.PatStatus} to ${target}.`,
        refused.length > 0 && `Not changed: ${refused.join("; ")}.`,
        failed?.text,
      ]
        .filter(Boolean)
        .join(" "),
    });
    // Who was changed isn't in it any more.
    setQuery({ ...query });
  };
  const { rows, error } = found;
  return (
    <ToolsFrame title={title} isFull>
      <Ended ending={ending} onClose={clear} />
      <div className={styles.filters}>
        <ChoiceField label="Patients with Status" value={from} choices={choicesOf(statuses)} onChange={setFrom} />
        <DateField label="Since" value={since.day} onChange={(day, fault) => setSince({ day, fault })} />
        {hasClinics && (
          <PickManyField
            label="Clinics"
            things="clinics"
            none="All"
            values={clinics}
            choices={lists.Clinics.map(({ ClinicNum, Abbr, IsHidden }) => ({
              value: ClinicNum,
              text: Abbr,
              isHidden: IsHidden,
            }))}
            onChange={setClinics}
          />
        )}
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset can't stand in a row with the other fields */}
        <div role="group" aria-label="Without any of these" className={styles.boxes}>
          <span>Without:</span>
          {options.map(({ value, text }) => (
            <CheckField
              key={value}
              label={text}
              checked={without.has(value)}
              onChange={(isOn) => {
                const next = new Set(without);
                if (isOn) next.add(value);
                else next.delete(value);
                setWithout(next);
              }}
            />
          ))}
        </div>
        <Button
          kind="primary"
          why={
            without.size === 0
              ? "Tick one of the three."
              : !since.day || since.fault
                ? "Enter a date first."
                : undefined
          }
          onPress={create}
        >
          Create List
        </Button>
      </div>
      {!query ? (
        <p className={styles.quiet}>The list shows patients who had none of what is ticked since that day.</p>
      ) : error ? (
        <Trouble error={error} onRetry={() => setQuery({ ...query })} />
      ) : !rows ? (
        <Loading>Looking for the patients</Loading>
      ) : (
        <>
          <div className={styles.list}>
            <Grid
              label="Patients"
              rows={rows}
              columns={columns}
              rowKey={rowKey}
              selection="many"
              hasChecks
              selected={marked}
              onSelect={setMarked}
              startsCompact
              empty={<Nothing>No patient fits.</Nothing>}
            />
          </div>
          <div className={styles.filters}>
            <ChoiceField
              label="Change Patient Status To"
              value={target}
              choices={choicesOf(targets)}
              onChange={setTo}
            />
            <Button onPress={() => setMarked(new Set(rows.map(rowKey)))}>Select All</Button>
            <Button onPress={() => setMarked(new Set())}>Deselect All</Button>
            <Button
              kind="primary"
              busy={done !== null}
              why={marked.size === 0 ? "Mark the patients first." : undefined}
              onPress={() => void change()}
            >
              Change status
            </Button>
            <span role="status" className={styles.quiet}>
              {done === null ? `${counted(rows.length, "patient")}, ${marked.size} marked` : `${done} changed so far`}
            </span>
          </div>
        </>
      )}
    </ToolsFrame>
  );
}
