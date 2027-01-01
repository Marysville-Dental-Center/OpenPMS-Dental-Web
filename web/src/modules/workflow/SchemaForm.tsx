// SPDX-License-Identifier: AGPL-3.0-or-later
// Draws the fields that a schema has. The rules are in form.ts; this only shows them.
import { useMemo, useState } from "react";
import { useInPractice, useTimeAt } from "../../app/clock";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { DateTimeField } from "../../ui/DateTimeField";
import { shortDate, timeText } from "../../ui/dates";
import { CheckField, ChoiceField, NoteField, TextField } from "../../ui/Field";
import { PickField } from "../../ui/PickField";
import { TimeField } from "../../ui/TimeField";
import { ifRead } from "../../ui/wrong";
import type { Records } from "./data";
import {
  build,
  canChange,
  changesIn,
  type Field,
  fieldsOf,
  type Json,
  type JsonObject,
  keyOf,
  nowIn,
  type Typed,
} from "./form";
import { saysSomething } from "./schemas";
import styles from "./Workflow.module.css";

export interface FormState {
  fields: readonly Field[];
  typed: Typed;
  setTyped: (typed: Typed) => void;
  isChanged: boolean;
  /** Looks whether all can be saved; from then on faults show as one types. Nothing while there are any. */
  check: () => { value: JsonObject; changes: JsonObject } | undefined;
  /** The value as it is now, with faults or without. */
  value: JsonObject;
  faults: Readonly<Record<string, string>>;
  /** What the server didn't take. */
  refuse: (faults: Readonly<Record<string, string>>) => void;
  keys: readonly string[];
}

export function useForm(schema: JsonObject, before: JsonObject, depth = 0): FormState {
  const [typed, set] = useState<Typed>({});
  const [hasTried, setTried] = useState(false);
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({});
  const fields = useMemo(() => fieldsOf(schema, before, depth), [schema, before, depth]);
  const [kind, repeats] = ["Trigger.Kind", "Trigger.Schedule.Kind"].map((key) => {
    const field = fields.find(({ path }) => keyOf(path) === key);
    return field && nowIn(field, typed);
  });
  // What says nothing isn't drawn, so nothing in it may hold up a save either.
  const shown = fields.filter(({ path }) => saysSomething(path, kind, repeats));
  const built = build(shown, before, typed);
  return {
    fields: shown,
    typed,
    setTyped: (next) => {
      set(next);
      setRefused({});
    },
    isChanged: Object.keys(typed).length > 0,
    check: () => {
      setTried(true);
      return Object.keys(built.faults).length > 0
        ? undefined
        : { value: built.value, changes: changesIn(built, typed) };
    },
    value: built.value,
    faults: { ...refused, ...(hasTried ? built.faults : {}) },
    refuse: setRefused,
    keys: fields.map(({ path }) => keyOf(path)),
  };
}

export function SchemaForm({ form, records, isFixed }: { form: FormState; records: Records; isFixed?: boolean }) {
  const { fields, typed, setTyped, faults } = form;
  return (
    <div className={styles.form}>
      {fields.map((field) => {
        const key = keyOf(field.path);
        if (field.kind === "group")
          return (
            <div key={key} className={styles.group} data-depth={field.depth}>
              <h3>{field.title}</h3>
              {field.about && <p>{field.about}</p>}
            </div>
          );
        return (
          <div key={key} data-depth={field.depth}>
            <OneField
              field={isFixed && canChange(field) ? { ...field, isReadOnly: true } : field}
              now={nowIn(field, typed)}
              records={records}
              fault={faults[key]}
              onChange={(next) => setTyped({ ...typed, [key]: next })}
            />
          </div>
        );
      })}
    </div>
  );
}

interface FieldPart {
  field: Field;
  now: Json;
  records: Records;
  fault?: string | undefined;
  onChange: (next: Json) => void;
}

const lines = (now: Json): string =>
  typeof now === "string" ? now : Array.isArray(now) ? now.map(String).join("\n") : "";

/** What it says, for one that can't be changed. */
function useWords(): (field: Field, now: Json, records: Records) => string {
  const inPractice = useInPractice();
  const words = (field: Field, now: Json, records: Records): string => {
    const { kind, reference, choices, itemSchema } = field;
    if (now === null || now === "") return "";
    if (kind === "yesNo") return now === true ? "Yes" : "No";
    if (kind === "reference" && reference)
      return records[reference].find(({ value }) => value === now)?.text ?? `#${String(now)}`;
    if (kind === "choice") return choices.find(({ value }) => value === now)?.text ?? String(now);
    if (kind === "time") return clock(now) ?? String(now);
    if (kind === "date") return shortDate(String(now));
    if (kind === "moment") {
      const { day, minutes } = inPractice(String(now));
      return `${shortDate(day)} ${timeText(minutes)}`;
    }
    if (kind === "rows" && Array.isArray(now))
      return now.map((row) => wordsOfRow(itemSchema, row as JsonObject, records, words)).join("\n");
    if (Array.isArray(now) && now.every((one) => typeof one !== "object")) return now.map(String).join(", ");
    return typeof now === "object" ? JSON.stringify(now).slice(0, 2000) : String(now);
  };
  return words;
}

/** A row in its first three values, by the names and words that they have in its form. */
const wordsOfRow = (
  schema: JsonObject | undefined,
  row: JsonObject,
  records: Records,
  words: (field: Field, now: Json, records: Records) => string,
): string =>
  fieldsOf(schema ?? {}, row)
    .filter((field) => canChange(field))
    .map((field) => ({ title: field.title, text: words(field, field.value, records) }))
    .filter(({ text }) => text !== "")
    .slice(0, 3)
    .map(({ title, text }) => `${title}: ${text}`)
    .join(", ");

function OneField({ field, now, records, fault, onChange }: FieldPart) {
  const words = useWords();
  const { title, about, kind, reference, choices, isNullable, isRequired, maxLength } = field;
  const shared = { label: title, fault, hint: about || undefined, required: isRequired };
  if (!canChange(field)) {
    const text = words(field, now, records);
    const why = { label: title, hint: field.why ?? (about || undefined) };
    return text.includes("\n") || text.length > 60 ? (
      <NoteField kind={null} {...why} value={text} onChange={() => {}} readOnly rows={3} />
    ) : (
      <TextField {...why} value={text} onChange={() => {}} readOnly />
    );
  }
  switch (kind) {
    case "yesNo":
      return (
        <>
          <CheckField label={title} checked={now === true} onChange={onChange} />
          {about && <p className={styles.about}>{about}</p>}
        </>
      );
    case "choice":
      return (
        <ChoiceField
          {...shared}
          value={typeof now === "string" ? now : null}
          choices={isNullable || !isRequired ? [{ value: "", text: "" }, ...choices] : choices}
          onChange={(next) => onChange(next || null)}
        />
      );
    case "choices": {
      const chosen = Array.isArray(now) ? now : [];
      return (
        <fieldset className={styles.choices}>
          <legend>{title}</legend>
          {about && <p className={styles.about}>{about}</p>}
          {choices.map(({ value, text }) => (
            <CheckField
              key={value}
              label={text}
              checked={chosen.includes(value)}
              onChange={(is) => onChange(is ? [...chosen, value] : chosen.filter((one) => one !== value))}
            />
          ))}
          {fault && <p className={styles.fault}>{fault}</p>}
        </fieldset>
      );
    }
    case "reference":
      return (
        <PickField
          {...shared}
          value={typeof now === "number" ? now : null}
          choices={withNow(reference ? records[reference] : [], now)}
          canBeNone={!isRequired}
          none="None"
          onChange={onChange}
        />
      );
    case "date":
      return <DateField {...shared} value={typeof now === "string" ? now : null} onChange={onChange} />;
    case "time":
      return <TimeOfDay {...shared} now={now} onChange={onChange} />;
    case "moment":
      return <Moment {...shared} now={now} onChange={onChange} />;
    case "lines":
      return <NoteField kind={null} {...shared} value={lines(now)} onChange={onChange} rows={4} />;
    case "list":
      return <NoteField kind={null} {...shared} value={listLines(field, now)} onChange={onChange} rows={3} />;
    case "rows":
      return <Rows field={field} now={now} records={records} fault={fault} onChange={onChange} />;
    default:
      return (
        <TextField
          {...shared}
          value={typeof now === "number" ? String(now) : lines(now)}
          onChange={onChange}
          {...(kind === "integer" || kind === "number"
            ? { inputMode: "decimal" as const, letters: 8 }
            : kind === "duration"
              ? { letters: 10, placeholder: "hours:minutes:seconds" }
              : { ...(maxLength !== undefined && { maxLength }) })}
        />
      );
  }
}

/** A record that can't be chosen any more stays, by its number. */
const withNow = (choices: Records[keyof Records], now: Json) =>
  typeof now === "number" && !choices.some(({ value }) => value === now)
    ? [...choices, { value: now, text: `#${now}` }]
    : choices;

/** Times of day as people write them. */
function listLines({ itemKind }: Field, now: Json): string {
  if (itemKind !== "time" || !Array.isArray(now)) return lines(now);
  return now.map((one) => clock(one) ?? String(one)).join("\n");
}
const minutesOf = (now: Json): number | null => {
  const found = /^(\d\d):(\d\d)$/.exec(typeof now === "string" ? now : "");
  return found ? Number(found[1]) * 60 + Number(found[2]) : null;
};
const clock = (now: Json): string | undefined => {
  const minutes = minutesOf(now);
  return minutes === null ? undefined : timeText(minutes);
};

type Shared = { label: string; fault?: string | undefined; hint?: string | undefined; required?: boolean };

function TimeOfDay({ now, onChange, ...shared }: Shared & { now: Json; onChange: (next: Json) => void }) {
  const two = (number: number) => String(number).padStart(2, "0");
  return (
    <TimeField
      {...shared}
      value={minutesOf(now)}
      onChange={ifRead((next) => onChange(next === null ? null : `${two(Math.floor(next / 60))}:${two(next % 60)}`))}
    />
  );
}

/** A day and a time of the practice, as one moment. */
function Moment({ now, onChange, label, fault, hint }: Shared & { now: Json; onChange: (next: Json) => void }) {
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const was = typeof now === "string" && now ? inPractice(now) : undefined;
  return (
    <DateTimeField
      label={label}
      hint={hint}
      fault={fault}
      value={{ day: was?.day ?? null, minutes: was?.minutes ?? null }}
      onChange={ifRead(({ day, minutes }) =>
        onChange(day ? new Date(timeAt(day, minutes ?? 0)).toISOString().replace(/\.\d+Z$/, "Z") : null),
      )}
    />
  );
}

/** Rows, each a form of its own: the steps of a sequence, the quiet hours. One is open at a time. */
function Rows({ field, now, records, fault, onChange }: FieldPart) {
  const rows = (Array.isArray(now) ? now : []) as readonly JsonObject[];
  const words = useWords();
  const [open, setOpen] = useState<number | null>(null);
  const change = (at: number, next: JsonObject | null) => {
    onChange(next ? (at === rows.length ? [...rows, next] : rows.with(at, next)) : rows.toSpliced(at, 1));
    setOpen(null);
  };
  const move = (at: number, by: 1 | -1) => {
    const one = rows[at];
    if (one) onChange(rows.toSpliced(at, 1).toSpliced(at + by, 0, one));
  };
  const one = (at: number, before: JsonObject) => (
    <Row
      key={at}
      schema={field.itemSchema ?? {}}
      before={before}
      depth={field.depth + 1}
      records={records}
      onDone={(next) => change(at, next)}
      onCancel={() => setOpen(null)}
    />
  );
  return (
    <fieldset className={styles.choices}>
      <legend>{field.title}</legend>
      {field.about && <p className={styles.about}>{field.about}</p>}
      <ol className={styles.rows}>
        {rows.map((row, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a row has no name of its own, and its place is what it is
          <li key={at}>
            {open === at ? (
              one(at, row)
            ) : (
              <>
                <span>{wordsOfRow(field.itemSchema, row, records, words) || "(empty)"}</span>
                <span className={styles.rowButtons}>
                  <Button kind="subtle" icon="edit" iconOnly onPress={() => setOpen(at)}>
                    {`Edit row ${at + 1}`}
                  </Button>
                  {at > 0 && (
                    <Button kind="subtle" icon="up" iconOnly onPress={() => move(at, -1)}>
                      {`Move row ${at + 1} up`}
                    </Button>
                  )}
                  <Button kind="subtle" icon="delete" iconOnly onPress={() => change(at, null)}>
                    {`Delete row ${at + 1}`}
                  </Button>
                </span>
              </>
            )}
          </li>
        ))}
      </ol>
      {open === rows.length ? (
        one(rows.length, {})
      ) : (
        <div>
          <Button icon="add" onPress={() => setOpen(rows.length)}>
            {`Add to ${field.title}`}
          </Button>
        </div>
      )}
      {fault && <p className={styles.fault}>{fault}</p>}
    </fieldset>
  );
}

function Row({
  schema,
  before,
  depth,
  records,
  onDone,
  onCancel,
}: {
  schema: JsonObject;
  before: JsonObject;
  depth: number;
  records: Records;
  onDone: (row: JsonObject) => void;
  onCancel: () => void;
}) {
  const form = useForm(schema, before, depth);
  return (
    <div className={styles.row}>
      <SchemaForm form={form} records={records} />
      <div className={styles.buttons}>
        <Button
          onPress={() => {
            const done = form.check();
            if (done) onDone(done.value);
          }}
        >
          OK
        </Button>
        <Button onPress={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
