// SPDX-License-Identifier: AGPL-3.0-or-later
// Record Maintenance, and the correction of what was recorded (FormMaintRecordEdit). A completion is never deleted.
import { type ReactNode, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useNow } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Bar } from "../../../ui/Bar";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { formOf, nameOf } from "./files";
import { type Entry, Lines } from "./Lines";
import styles from "./Maintenance.module.css";
import {
  changesOf,
  correctiveFault,
  isAnyFlagged,
  isLineFlagged,
  isStep,
  type Line,
  lineFault,
  newLines,
  recordedLines,
  shownValue,
  valuesOf,
} from "./values";

type Whole = Schemas["MaintItemWhole"];
type Record = Schemas["MaintRecord"];
const wholeOld = { old: { types: ["maintitem.*"] } } as const;

interface Common {
  onDone: () => void;
  onClose: () => void;
}

/** `due`: the day that it closes, as the board had it when the panel was opened. */
export function RecordPanel({ MaintItemNum, due, ...common }: Common & { MaintItemNum: number; due: Day | null }) {
  const whole = useApi("getMaintItemWhole", { Path: { MaintItemNum } }, wholeOld);
  return (
    <Until title="Record Maintenance" all={[whole]} onClose={common.onClose}>
      {whole.data && <New whole={whole.data.data} due={due} {...common} />}
    </Until>
  );
}

export function CorrectPanel({
  MaintRecordNum,
  MaintItemNum,
  doneBy,
  ...common
}: Common & { MaintRecordNum: number; MaintItemNum: number; doneBy: string }) {
  const old = { old: { types: ["maintrecord.*"] } } as const;
  const whole = useApi("getMaintItemWhole", { Path: { MaintItemNum } }, wholeOld);
  const record = useApi("getMaintRecord", { Path: { MaintRecordNum } }, old);
  const values = useApi("listMaintRecordValues", { Query: { MaintRecordNum, Limit: 1000 } }, old);
  return (
    <Until title="Correct Maintenance Completion" all={[whole, record, values]} onClose={common.onClose}>
      {whole.data && record.data && values.data && (
        <Correct
          whole={whole.data.data}
          record={record.data.data}
          values={values.data.data.Items}
          doneBy={doneBy}
          {...common}
        />
      )}
    </Until>
  );
}

function Until({
  title,
  all,
  children,
  onClose,
}: {
  title: string;
  all: readonly { data: unknown; error: unknown; refetch: () => unknown }[];
  children: ReactNode;
  onClose: () => void;
}) {
  const wrong = all.find(({ data, error }) => error && !data);
  if (children && !wrong && all.every(({ data }) => data)) return children;
  const trouble = wrong && troubleOf(wrong.error);
  return (
    <Panel title={title} onClose={onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void wrong.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

/** The lines as they stand, and the files for them. What was there when the panel opened stays, also when the item is changed meanwhile. */
function useEntry(first: () => readonly Line[], MaintItemNum: number) {
  const now = useNow();
  const { save: upload, isSaving } = useSave("uploadMaintFile");
  const [lines, setLines] = useState(first);
  const [start] = useState(lines);
  const [faults, setFaults] = useState<Entry["faults"]>({});
  const [files, setFiles] = useState<Entry["files"]>(new Map());
  const put = (key: string, value: string) =>
    setLines((before) => before.map((line) => (line.key === key ? { ...line, value } : line)));
  const say = (key: string, fault: string | null) =>
    setFaults(({ [key]: _, ...others }) => (fault ? { ...others, [key]: fault } : others));
  return {
    entry: { lines, faults, files },
    isTouched: lines.some((line, index) => line.value !== start[index]?.value) || Object.keys(faults).length > 0,
    isUploading: isSaving,
    onValue: (key: string, value: string, fault: string | null) => {
      put(key, value);
      say(key, fault);
    },
    onFile: (key: string, file: File | null) => {
      put(key, file ? nameOf(file.name, now, false) : "");
      say(key, null);
      setFiles((before) => {
        const next = new Map(before);
        if (file) next.set(key, file);
        else next.delete(key);
        return next;
      });
    },
    onTickAll: () => setLines((before) => before.map((line) => (isStep(line) ? { ...line, value: "1" } : line))),
    /** What lacks is said at its line. */
    isComplete: (): boolean => {
      const lacking = lines.flatMap((line) => {
        const fault = faults[line.key] ?? lineFault(line);
        return fault ? [[line.key, fault] as const] : [];
      });
      setFaults(Object.fromEntries(lacking));
      return lacking.length === 0;
    },
    /** Before the completion is saved, so that it names no file that isn't there. Why it didn't work, or null. */
    storeFiles: async (): Promise<unknown> => {
      for (const { key, value } of lines) {
        const file = files.get(key);
        if (!file || !value) continue;
        const saved = await upload({ Path: { MaintItemNum }, Body: await formOf(file, value, "Result") });
        if (!saved.ok) return saved.error;
      }
      return null;
    },
  };
}

const needed = "Needed, because a check failed.";

function New({ whole, due, onDone, onClose }: Common & { whole: Whole; due: Day | null }) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const { session } = useSession();
  const MaintItemNum = whole.Item.MaintItemNum ?? 0;
  const { entry, isTouched, isUploading, isComplete, storeFiles, ...rest } = useEntry(
    () => newLines(whole.Steps, whole.Fields),
    MaintItemNum,
  );
  const { save: create, isSaving } = useSave("createMaintRecord", { record: "the completion" });
  const [done, setDone] = useState<Day | null>(today);
  const [doneFault, setDoneFault] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [corrective, setCorrective] = useState("");
  const [correctiveWrong, setCorrectiveWrong] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const { lines } = entry;
  const isFailed = isAnyFlagged(lines);

  const onSave = async (): Promise<boolean> => {
    setTrouble(null);
    const wrong = correctiveFault(lines, corrective);
    setCorrectiveWrong(wrong);
    const isDayGood = doneFault === null && done !== null && done <= today;
    if (!doneFault && !isDayGood)
      setDoneFault(done ? "The date done cannot be later than today." : "Please enter a valid date done.");
    if (!isComplete() || wrong || !isDayGood) return false;
    const flagged = lines.filter(isLineFlagged);
    if (
      flagged.length > 0 &&
      !(await ask({
        title: "Record the completion anyway?",
        text: `These results failed or are outside their limits: ${flagged
          .map(({ label, field, value }) => `${label}: ${shownValue({ ...field, ValueText: value })}`)
          .join("; ")}. It will be flagged.`,
        yes: "Record it",
        no: "Go back",
      }))
    )
      return false;
    const open = lines.filter((line) => isStep(line) && line.value !== "1").length;
    if (
      open > 0 &&
      !(await ask({
        title: "Record the completion anyway?",
        text: open === 1 ? "One checklist step is not ticked." : `${open} checklist steps are not ticked.`,
        yes: "Record it",
        no: "Go back",
      }))
    )
      return false;
    const refused = await storeFiles();
    if (refused !== null) {
      setTrouble(`The attachment could not be stored: ${wordsFor(refused)}`);
      return false;
    }
    const screens = [{ name: "getMaintItemWhole" as const, inputs: { Path: { MaintItemNum } } }];
    const saved = await create(
      {
        Body: {
          MaintItemNum,
          DateDone: done,
          DateDue: due,
          Note: note,
          CorrectiveActions: isFailed ? corrective.trim() : "",
          Values: valuesOf(lines),
        },
      },
      { screens },
    );
    onDone();
    if (!saved.ok) {
      setTrouble(wordsFor(saved.error));
      return false;
    }
    tell({ kind: "done", text: `${whole.Item.ItemName} is recorded.` });
    onClose();
    return true;
  };
  return (
    <Panel
      title="Record Maintenance"
      about={whole.Item.ItemName}
      onSave={onSave}
      isSaving={isSaving || isUploading}
      isUnsaved={isTouched || note !== "" || corrective !== "" || done !== today}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      onClose={onClose}
    >
      <div className={styles.form}>
        {whole.Item.Description && <p className={styles.words}>{whole.Item.Description}</p>}
        <DateField
          label="Date done"
          required
          value={done}
          fault={doneFault}
          onChange={(day, fault) => {
            setDone(day);
            setDoneFault(fault);
          }}
        />
        <p className={styles.quiet}>
          {`Closes the due date ${due ? shortDate(due) : "(none)"}. Done and recorded by ${session.User.UserName}.`}
        </p>
        <Lines entry={entry} {...rest} />
        <NoteField kind="Equipment" label="Note" rows={2} value={note} onChange={setNote} />
        {isFailed && (
          <NoteField
            kind="Equipment"
            label="Corrective actions"
            required
            rows={2}
            hint={needed}
            fault={correctiveWrong}
            value={corrective}
            onChange={(text) => {
              setCorrective(text);
              setCorrectiveWrong(null);
            }}
          />
        )}
      </div>
    </Panel>
  );
}

/** Lines are kept with "\n" alone here; that is no change. */
const inLines = (text: string | undefined): string => (text ?? "").replaceAll("\r\n", "\n");

function Correct({
  whole,
  record,
  values,
  doneBy,
  onDone,
  onClose,
}: Common & { whole: Whole; record: Record; values: readonly Schemas["MaintRecordValue"][]; doneBy: string }) {
  const ask = useAsk();
  const tell = useTell();
  const { entry, isTouched, isUploading, isComplete, storeFiles, ...rest } = useEntry(
    () => recordedLines(values, whole.Steps, whole.Fields),
    whole.Item.MaintItemNum ?? 0,
  );
  const { save: correct, isSaving } = useSave("correctMaintRecord");
  const [before] = useState({ note: inLines(record.Note), corrective: inLines(record.CorrectiveActions) });
  const [note, setNote] = useState(before.note);
  const [corrective, setCorrective] = useState(before.corrective);
  const [correctiveWrong, setCorrectiveWrong] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const { lines } = entry;
  const isFailed = isAnyFlagged(lines);
  const onSave = async (): Promise<boolean> => {
    setTrouble(null);
    const wrong = correctiveFault(lines, corrective);
    setCorrectiveWrong(wrong);
    if (!isComplete() || wrong) return false;
    const changes = changesOf(lines, before, { note, corrective });
    if (changes.length === 0) {
      setTrouble("Nothing was changed.");
      return false;
    }
    const willBe = isFailed ? "The completion will be flagged." : "The completion will no longer be flagged.";
    const isSure = await ask({
      title: "Save these corrections?",
      text: (
        <>
          <p>Each one is kept in the audit trail.</p>
          <ul className={styles.changes}>
            {changes.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
          {isFailed !== Boolean(record.IsFlagged) && <p>{willBe}</p>}
        </>
      ),
      yes: "Save the corrections",
      no: "Go back",
    });
    if (!isSure) return false;
    const refused = await storeFiles();
    if (refused !== null) {
      setTrouble(`The attachment could not be stored: ${wordsFor(refused)}`);
      return false;
    }
    const MaintRecordNum = record.MaintRecordNum ?? 0;
    const screens = [
      { name: "getMaintRecord" as const, inputs: { Path: { MaintRecordNum } } },
      { name: "listMaintRecordValues" as const, inputs: { Query: { MaintRecordNum, Limit: 1000 } } },
    ];
    const saved = await correct(
      {
        Path: { MaintRecordNum },
        Body: {
          Note: note === before.note ? (record.Note ?? "") : note,
          CorrectiveActions: corrective === before.corrective ? (record.CorrectiveActions ?? "") : corrective.trim(),
          Values: valuesOf(lines),
        },
      },
      { screens },
    );
    onDone();
    if (!saved.ok) {
      setTrouble(wordsFor(saved.error));
      return false;
    }
    tell({ kind: "done", text: "The corrections are saved." });
    onClose();
    return true;
  };
  return (
    <Panel
      title="Correct Maintenance Completion"
      about={whole.Item.ItemName}
      onSave={onSave}
      isSaving={isSaving || isUploading}
      isUnsaved={isTouched || note !== before.note || corrective !== before.corrective}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      onClose={onClose}
    >
      <div className={styles.form}>
        {whole.Item.Description && <p className={styles.words}>{whole.Item.Description}</p>}
        <p className={styles.quiet}>
          {`Done on ${shortDate(record.DateDone)} and recorded by ${doneBy}. Closed the due date ${shortDate(record.DateDue) || "(none)"}.`}
        </p>
        <Lines entry={entry} {...rest} />
        <NoteField kind="Equipment" label="Note" rows={2} value={note} onChange={setNote} />
        {(isFailed || corrective !== "" || before.corrective !== "") && (
          <NoteField
            kind="Equipment"
            label="Corrective actions"
            required={isFailed}
            rows={2}
            hint={isFailed ? needed : undefined}
            fault={correctiveWrong}
            value={corrective}
            onChange={(text) => {
              setCorrective(text);
              setCorrectiveWrong(null);
            }}
          />
        )}
      </div>
    </Panel>
  );
}
