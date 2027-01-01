// SPDX-License-Identifier: AGPL-3.0-or-later
// One day: the hours of providers and employees, notes, and the holiday (FormScheduleDayEdit, FormScheduleEdit). The whole day is one save.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { ask as readNow } from "../../api/client";
import { useApi } from "../../app/data";
import { type Stored, useForm } from "../../app/form";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSaveAsking } from "../../app/questions";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { addDays, type Day, longDate } from "../../ui/dates";
import { ChoiceField, TextField } from "../../ui/Field";
import { Mark } from "../../ui/Mark";
import { Panel } from "../../ui/Panel";
import { PickManyField } from "../../ui/PickField";
import { Segments } from "../../ui/Segments";
import { Failed, Loading, Locked, Nothing } from "../../ui/States";
import { TimeField } from "../../ui/TimeField";
import { ifRead } from "../../ui/wrong";
import { AddBlocks } from "./AddBlocks";
import {
  type Block,
  blocksOf,
  type DayBlocks,
  faultOf,
  forPeople,
  holidayFault,
  inOrder,
  itemOf,
  spanText,
} from "./blocks";
import { DayGraph } from "./DayGraph";
import { type People, usePeople } from "./people";
import styles from "./Schedules.module.css";
import { ClinicField, counted, opChoices } from "./ScopeFields";

interface DayProps {
  day: Day;
  ClinicNum: number;
  /** What is looked for at first: the name of the one person whose calendar is shown. */
  looksFor?: string | undefined;
  /** The day before or after was opened. */
  onDay?: ((day: Day) => void) | undefined;
  /** Where the day is opened from elsewhere: on to the calendar, when the day is saved. */
  onSchedules?: ((day: Day, ClinicNum: number) => void) | undefined;
  onClose: () => void;
}

type Shape = "list" | "graph";
const shapes: readonly { value: Shape; text: string }[] = [
  { value: "list", text: "List" },
  { value: "graph", text: "Graph" },
];

export function DayPanel({ day: first, ...props }: DayProps) {
  const { people, error, refetch } = usePeople();
  const [day, setDay] = useState(first);
  const [ClinicNum, setClinicNum] = useState(props.ClinicNum);
  // What is looked for stays from day to day.
  const [typed, setTyped] = useState(props.looksFor ?? "");
  const [shape, setShape] = useState<Shape>("list");
  const go = (next: Day) => {
    setDay(next);
    props.onDay?.(next);
  };
  if (people)
    return (
      <Loaded
        key={`${day} ${ClinicNum}`}
        {...props}
        ClinicNum={people.clinicFor(ClinicNum)}
        shape={shape}
        onShape={setShape}
        typed={typed}
        onTyped={setTyped}
        onClinic={setClinicNum}
        day={day}
        people={people}
        onGo={go}
      />
    );
  return (
    <Panel title={longDate(day)} onClose={props.onClose}>
      {error ? <Trouble error={error} onRetry={refetch} /> : <Loading />}
    </Panel>
  );
}

export function Trouble({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} onRetry={onRetry}>
      <p>{text}</p>
    </Failed>
  );
}

type LoadedProps = Omit<DayProps, "onDay" | "looksFor"> & {
  people: People;
  shape: Shape;
  onShape: (shape: Shape) => void;
  typed: string;
  onTyped: (typed: string) => void;
  onGo: (day: Day) => void;
  onClinic: (ClinicNum: number) => void;
};

function Loaded(props: LoadedProps) {
  const { day, ClinicNum, people, onGo, onClose } = props;
  const inputs = useMemo(
    () => ({
      Query: {
        SchedDate: day,
        ProvNums: people.providersIn(ClinicNum).map(({ num }) => num),
        EmployeeNums: people.employeesIn(ClinicNum).map(({ num }) => num),
        ClinicNum,
      },
    }),
    [day, ClinicNum, people],
  );
  // The specification names no events for it; the calendar of the same hours has them.
  const { data, error, refetch } = useApi("getScheduleDay", inputs, { old: { as: "getScheduleMonth" } });
  const stored = useMemo<Stored<DayBlocks> | null>(
    () => (data ? { fields: blocksOf(data.data.Items), etag: data.etag ?? undefined } : null),
    [data],
  );
  if (stored) return <Edit {...props} inputs={inputs} stored={stored} />;
  return (
    <Panel title={longDate(day)} buttons={<Days day={day} onGo={onGo} />} onClose={onClose}>
      {error ? <Trouble error={error} onRetry={() => void refetch()} /> : <Loading />}
    </Panel>
  );
}

const Days = ({ day, onGo, busy = false }: { day: Day; onGo: (day: Day) => void; busy?: boolean }) => (
  <>
    <Button icon="left" iconOnly busy={busy} onPress={() => onGo(addDays(day, -1))}>
      Day before
    </Button>
    <Button icon="right" iconOnly busy={busy} onPress={() => onGo(addDays(day, 1))}>
      Day after
    </Button>
  </>
);

interface EditProps extends LoadedProps {
  inputs: { Query: { SchedDate: Day; ProvNums: number[]; EmployeeNums: number[]; ClinicNum: number } };
  stored: Stored<DayBlocks>;
}

function Edit(props: EditProps) {
  const {
    day,
    ClinicNum,
    people,
    inputs,
    stored,
    shape,
    onShape,
    typed,
    onTyped,
    onGo,
    onClinic,
    onSchedules,
    onClose,
  } = props;
  const memory = useQueryClient();
  const { missing } = useRights();
  const blocked = missing("Schedules");
  const mayEdit = !blocked.needs && !blocked.why;
  const { save } = useSave("saveScheduleDay");
  const saveAsking = useSaveAsking();
  const ask = useAsk();
  const tell = useTell();
  const count = useRef(0);
  const { names } = people;

  const form = useForm<DayBlocks>({
    stored,
    isNew: false,
    check: (mine) =>
      Object.fromEntries(
        Object.entries(mine).map(([key, one]) => [
          key,
          one && (faultOf(one) ?? (one.isHoliday ? holidayFault(mine, one.ClinicNum, key) : null)),
        ]),
      ),
    send: async (mine, _changes, etag) => {
      const Items = inOrder(mine, names).map(([, one]) => itemOf(one));
      const { saved } = await saveAsking<"saveScheduleDay">((Answers) =>
        save({ Body: { ...inputs.Query, Items, Answers } }, { etag }),
      );
      if (saved.ok) {
        // The answer is the day as it is stored now, with the numbers of what was new: else the next save would make it once more.
        const now = saved.etag
          ? { data: saved.data, etag: saved.etag, notModified: false, asOf: null }
          : await readNow("getScheduleDay", inputs).catch(() => undefined);
        if (now) memory.setQueryData(["getScheduleDay", inputs], now);
        // The calendar, and the book of that day where it is open.
        void memory.invalidateQueries({ queryKey: ["getScheduleMonth"] });
        void memory.invalidateQueries({ queryKey: ["getAppointmentPeriod"] });
        tell({ kind: "done", text: "The day is saved." });
      }
      return saved;
    },
    readAgain: async () => {
      try {
        const now = await readNow("getScheduleDay", inputs);
        memory.setQueryData(["getScheduleDay", inputs], now);
        return { fields: blocksOf(now.data.Items), etag: now.etag ?? undefined };
      } catch {
        return undefined;
      }
    },
  });

  const all = inOrder(form.mine, names);
  const textOf = (one: Block) =>
    [
      one.ProvNum && names.provider(one.ProvNum).name,
      one.EmployeeNum && names.employee(one.EmployeeNum).name,
      one.isHoliday && "Holiday",
      one.times && spanText(one.times.start ?? 0, one.times.stop ?? 0),
      ...one.ops.map(names.operatory),
      names.clinic(one.ClinicNum),
      one.Note,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  const rows = typed.trim() ? all.filter(([, one]) => textOf(one).includes(typed.trim().toLowerCase())) : all;

  const add = (blocks: readonly Block[]) => {
    const next = blocks.map((one) => {
      count.current += 1;
      return [`new${count.current}`, one] as const;
    });
    // What was just added is seen, whatever was looked for.
    onTyped("");
    form.set(Object.fromEntries(next));
  };
  const removeShown = async () => {
    const isSure = await ask({
      title: `Delete ${rows.length === all.length ? "everything" : "what is found"} on this day?`,
      text: `${counted(rows.length, "entry", "entries")}. It is gone when the day is saved.`,
      yes: "Delete",
      isDanger: true,
    });
    if (isSure) form.set(Object.fromEntries(rows.map(([key]) => [key, null])));
  };
  const saveDay = async () => {
    const isSaved = await form.save();
    // What is wrong stands at its entry, in the list.
    if (!isSaved) onShape("list");
    return isSaved;
  };
  /** What was changed is saved first. If that is refused, the day stays. */
  const afterSave = async (next: () => void) => {
    if (!form.isUnsaved || (await saveDay())) next();
  };
  return (
    <Panel
      title={longDate(day)}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      // It stays, as one goes on to the next day from here. A second save makes nothing twice.
      {...(mayEdit && {
        onSave: async () => (await saveDay()) && "stays",
        isSaving: form.isSaving,
        isUnsaved: form.isUnsaved,
      })}
      buttons={
        <>
          <Days day={day} busy={form.isSaving} onGo={(next) => void afterSave(() => onGo(next))} />
          {mayEdit && shape === "list" && rows.length > 0 && (
            <Button kind="danger" onPress={() => void removeShown()}>
              {rows.length === all.length ? "Delete all" : "Delete these"}
            </Button>
          )}
          {onSchedules && (
            <Button busy={form.isSaving} onPress={() => void afterSave(() => onSchedules(day, ClinicNum))}>
              Go to Schedules
            </Button>
          )}
        </>
      }
      onClose={onClose}
    >
      <div className={styles.stack}>
        {!mayEdit && (
          <Locked why={`Only to read. ${blocked.why ?? `To change it you need the permission "${blocked.needs}".`}`} />
        )}
        {people.hasClinics && (
          <ChoiceField
            label="Clinic"
            value={ClinicNum}
            choices={people.toChoose}
            onChange={(next) => void afterSave(() => onClinic(next))}
          />
        )}
        <Segments label="How the day is shown" value={shape} segments={shapes} onChange={onShape} />
        {shape === "list" && (all.length > 0 || typed) && (
          <TextField
            label="Search"
            type="search"
            placeholder="A name, a time, a note"
            value={typed}
            onChange={onTyped}
          />
        )}
        {shape === "graph" ? (
          // All of the day, whatever is looked for in the list.
          <DayGraph day={day} blocks={all} names={names} />
        ) : rows.length === 0 ? (
          <Nothing>{all.length === 0 ? "Nobody has hours on this day." : "Nothing has these words."}</Nothing>
        ) : (
          <ul className={styles.blocks} aria-label="Hours, notes and holidays">
            {rows.map(([key, one]) => (
              <OneBlock
                key={key}
                block={one}
                people={people}
                ClinicNum={ClinicNum}
                fault={form.faults[key]}
                isReadOnly={!mayEdit}
                onChange={(change) => form.set({ [key]: { ...one, ...change } })}
                onDelete={() => form.set({ [key]: null })}
              />
            ))}
          </ul>
        )}
        {mayEdit && (
          <AddBlocks
            people={people}
            ClinicNum={ClinicNum}
            hasHoliday={(number) => holidayFault(form.mine, number)}
            onAdd={(block, ProvNums, EmployeeNums) =>
              add(block.SchedType === "Practice" ? [block] : forPeople(block, ProvNums, EmployeeNums))
            }
          />
        )}
      </div>
    </Panel>
  );
}

function OneBlock({
  block,
  people,
  ClinicNum,
  fault,
  isReadOnly,
  onChange,
  onDelete,
}: {
  block: Block;
  people: People;
  ClinicNum: number;
  fault: string | null | undefined;
  isReadOnly: boolean;
  onChange: (change: Partial<Block>) => void;
  onDelete: () => void;
}) {
  const { names } = people;
  const { times, ops, Note } = block;
  const [isOpen, setOpen] = useState(false);
  const person = block.ProvNum
    ? names.provider(block.ProvNum)
    : block.EmployeeNum
      ? names.employee(block.EmployeeNum)
      : null;
  const what = person?.name ?? (block.isHoliday ? "Holiday" : "Note");
  const places = ops.map(names.operatory).join(", ");
  const note = (
    <TextField
      label={person ? `Note of ${what}` : block.isHoliday ? "Words of the holiday" : "Words of the note"}
      labelHidden={!isOpen}
      placeholder={block.isHoliday ? "What holiday" : "Note"}
      value={Note}
      readOnly={isReadOnly}
      onChange={(next) => onChange({ Note: next })}
    />
  );
  return (
    <li className={styles.block}>
      <header>
        {person && <i className={styles.dot} style={person.color ? { backgroundColor: person.color } : undefined} />}
        {person ? <strong>{what}</strong> : <Mark kind={block.isHoliday ? "accent" : "plain"}>{what}</Mark>}
        {!isReadOnly && (
          <Button kind="subtle" icon="delete" iconOnly onPress={onDelete}>
            {`Delete ${what}${times ? `, ${spanText(times.start ?? 0, times.stop ?? 0)}` : ""}`}
          </Button>
        )}
      </header>
      {times ? (
        <div className={styles.row}>
          <TimeField
            label={`Start of ${what}`}
            labelHidden
            step={30}
            value={times.start}
            readOnly={isReadOnly}
            onChange={ifRead((start) => onChange({ times: { ...times, start } }))}
          />
          <span aria-hidden="true">–</span>
          <TimeField
            label={`Stop of ${what}`}
            labelHidden
            step={30}
            value={times.stop}
            readOnly={isReadOnly}
            onChange={ifRead((stop) => onChange({ times: { ...times, stop } }))}
          />
          <Button kind="link" aria={{ "aria-expanded": isOpen }} onPress={() => setOpen(!isOpen)}>
            {places || "Any operatory"}
          </Button>
        </div>
      ) : (
        note
      )}
      {times && !isOpen && Note && <p className={styles.note}>{Note}</p>}
      {times && isOpen && (
        <>
          <PickManyField
            label={`Operatories of ${what}`}
            things="operatories"
            none="Not specified"
            values={new Set(ops)}
            choices={opChoices(people, ClinicNum, ops)}
            readOnly={isReadOnly}
            onChange={(next) => onChange({ ops: [...next] })}
          />
          {note}
        </>
      )}
      {!times && !person && people.hasClinics && (
        <ClinicField
          people={people}
          value={block.ClinicNum}
          readOnly={isReadOnly}
          onChange={(next) => onChange({ ClinicNum: next })}
        />
      )}
      {fault && (
        <p role="alert" className={styles.fault}>
          {fault}
        </p>
      )}
    </li>
  );
}
