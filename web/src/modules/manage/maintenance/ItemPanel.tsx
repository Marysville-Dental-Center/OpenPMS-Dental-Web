// SPDX-License-Identifier: AGPL-3.0-or-later
// Maintenance Item: one item with its schedule, its checklist and its result fields (FormMaintItemEdit, FormMaintFieldEdit).
import { useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useNow } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useForm, wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { type Saved, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields as FieldGrid, NoteField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { formOf, nameOf, pictureFault } from "./files";
import styles from "./Maintenance.module.css";
import { equipmentText, useStaff } from "./names";
import { Picture, StepPicture } from "./StepPicture";
import { type Calendar, type Done, daysText, dueDate, movedText, statusOf } from "./schedule";
import {
  bodyOf,
  type Draft,
  draftOf,
  type FieldDraft,
  faultsOf,
  fieldFaults,
  itemOf,
  moved,
  newDraft,
  newField,
  newStep,
  type ScheduleType,
  type StepDraft,
  type Unit,
} from "./setup";
import { fieldTypes } from "./values";
import { Weekdays } from "./Weekdays";

type Whole = Schemas["MaintItemWhole"];
interface Props {
  today: Day;
  calendar: Calendar;
  onDone: () => void;
  onClose: () => void;
}
const never: Done = { DateLastDone: null, DateCoveredThrough: null };

export function ItemPanel({ MaintItemNum, ...rest }: Props & { MaintItemNum: number | null }) {
  return MaintItemNum === null ? (
    <Edit whole={null} readAgain={async () => undefined} {...rest} />
  ) : (
    <One MaintItemNum={MaintItemNum} {...rest} />
  );
}

function One({ MaintItemNum, ...rest }: Props & { MaintItemNum: number }) {
  const answer = useApi(
    "getMaintItemWhole",
    { Path: { MaintItemNum } },
    { old: { types: ["maintitem.*", "maintrecord.*"] } },
  );
  if (answer.data)
    return (
      <Edit
        whole={answer.data.data}
        readAgain={async () => {
          const { data, error } = await answer.refetch();
          if (error) return error instanceof ApiError && error.status === 404 ? null : undefined;
          return data?.data;
        }}
        {...rest}
      />
    );
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <Panel title="Maintenance Item" onClose={rest.onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

const schedules: readonly { value: ScheduleType; text: string }[] = [
  { value: "Interval", text: "Every N days, weeks, months or years" },
  { value: "Weekdays", text: "On weekdays" },
  { value: "AfterCompletion", text: "N days, weeks, months or years after last done" },
];
const units: readonly { value: Unit; text: string }[] = [
  { value: "Days", text: "days" },
  { value: "Weeks", text: "weeks" },
  { value: "Months", text: "months" },
  { value: "Years", text: "years" },
];

const storedOf = (whole: Whole) => ({
  fields: draftOf(whole.Item, whole.Steps, whole.Fields),
  etag: whole.Item.ETag,
});

function Edit({
  whole,
  today,
  calendar,
  readAgain,
  onDone,
  onClose,
}: Props & {
  whole: Whole | null;
  /** `null`: it is gone. */
  readAgain: () => Promise<Whole | null | undefined>;
}) {
  const ask = useAsk();
  const tell = useTell();
  const now = useNow();
  const { save: create } = useSave("createMaintItemSetup");
  const { save: update } = useSave("saveMaintItemSetup");
  const { save: upload } = useSave("uploadMaintFile");
  const { save: remove } = useSave("deleteMaintItem");
  const number = useRef(0);
  const nextKey = () => {
    number.current += 1;
    return `new ${number.current}`;
  };
  /** Pictures that are chosen and not stored yet, by the key of their step. */
  const [files, setFiles] = useState<ReadonlyMap<string, File>>(new Map());

  /** Why one of them couldn't be stored, or null. */
  const storePictures = async (MaintItemNum: number, steps: readonly StepDraft[]): Promise<unknown> => {
    for (const { key, picture } of steps) {
      const file = files.get(key);
      if (!file || !picture) continue;
      const saved = await upload({ Path: { MaintItemNum }, Body: await formOf(file, picture, "StepPicture") });
      if (!saved.ok) return saved.error;
    }
    return null;
  };
  /** A word about pictures stands there already. */
  const isTold = useRef(false);
  const form = useForm<Draft>({
    stored: whole ? storedOf(whole) : { fields: newDraft(today), etag: undefined },
    isNew: whole === null,
    check: faultsOf,
    send: async (mine, _, etag) => {
      if (whole?.Item.MaintItemNum) {
        // First the pictures, so that no step names one that isn't there.
        const MaintItemNum = whole.Item.MaintItemNum;
        const refused = await storePictures(MaintItemNum, mine.steps);
        if (refused !== null) return { ok: false, error: refused } as Saved<"uploadMaintFile">;
        const Path = { MaintItemNum };
        const screens = [{ name: "getMaintItemWhole" as const, inputs: { Path } }];
        return await update({ Path, Body: bodyOf(mine) }, { etag, screens });
      }
      const made = await create({ Body: bodyOf(mine) });
      if (!made.ok) return made;
      // A new item has its folder only now.
      const { Item, Steps } = made.data;
      const MaintItemNum = Item.MaintItemNum ?? 0;
      const refused = await storePictures(MaintItemNum, mine.steps);
      if (refused === null) return made;
      const Body = bodyOf(mine);
      const without = Steps.map(({ MaintStepNum }, index) => ({
        ...(MaintStepNum && { MaintStepNum }),
        Description: mine.steps[index]?.text.trim() ?? "",
        ImageFileName: files.has(mine.steps[index]?.key ?? "") ? "" : (mine.steps[index]?.picture ?? ""),
      }));
      const Fields = Body.Fields.map((one, index) => {
        const MaintFieldNum = made.data.Fields[index]?.MaintFieldNum;
        return { ...one, ...(MaintFieldNum && { MaintFieldNum }) };
      });
      await update(
        { Path: { MaintItemNum }, Body: { ...Body, Steps: without, Fields } },
        { etag: made.etag ?? undefined },
      );
      isTold.current = true;
      tell({
        kind: "danger",
        text: `The item is saved without its new pictures, as one could not be stored: ${wordsFor(refused)}`,
      });
      return made;
    },
    readAgain: async () => {
      const found = await readAgain();
      return found && storedOf(found);
    },
  });
  const { mine, set, take, faults } = form;
  const staff = useStaff();
  const assignable = [
    ...staff.users
      .filter((one) => !one.IsHidden || `U${one.UserNum}` === mine.assigned)
      .map((one) => ({ value: `U${one.UserNum}`, text: `${one.UserName}${one.IsHidden ? " (hidden)" : ""}` })),
    ...staff.groups.map((one) => ({ value: `G${one.UserGroupNum}`, text: `Group: ${one.Description}` })),
  ];
  const isWeekdays = mine.schedule === "Weekdays";
  const isAfter = mine.schedule === "AfterCompletion";

  const onDelete = async () => {
    if (whole?.LastRecord) {
      form.say(
        "This item has recorded completions, so it cannot be deleted. Check Hidden instead: the item leaves the board and its history is kept.",
      );
      return;
    }
    const isSure = await ask({
      title: "Delete this maintenance item?",
      text: "Its checklist and its result fields are deleted too.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const Path = { MaintItemNum: whole?.Item.MaintItemNum ?? 0 };
    const isDone = await form.sendWith((_, etag) => remove({ Path }, { etag }), { isAnyway: true });
    onDone();
    if (!isDone) return;
    tell({ kind: "done", text: "The item is deleted." });
    onClose();
  };

  return (
    <Panel
      title={whole ? "Maintenance Item" : "Add Maintenance Item"}
      isWide
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      onSave={async () => {
        const isDone = await form.save();
        onDone();
        if (isDone && !isTold.current) tell({ kind: "done", text: `${mine.name.trim()} is saved.` });
        if (isDone) onClose();
        return isDone;
      }}
      buttons={
        whole && (
          <Button kind="danger" onPress={() => void onDelete()}>
            Delete
          </Button>
        )
      }
      onClose={onClose}
    >
      <div className={styles.form}>
        <TextField
          label="Name"
          required
          maxLength={255}
          value={mine.name}
          fault={faults.name}
          onChange={take("name")}
        />
        <NoteField
          kind="Equipment"
          label="Description"
          hint="What to do, where, which supplies"
          rows={3}
          value={mine.description}
          onChange={take("description")}
        />
        <Equipment value={mine.equipment} onChange={take("equipment")} />
        <Section title="Schedule">
          <ChoiceField label="Due" value={mine.schedule} choices={schedules} onChange={take("schedule")} />
          <FieldGrid>
            {!isWeekdays && (
              <>
                <TextField
                  label={isAfter ? "Number, after last done" : "Every"}
                  inputMode="numeric"
                  value={mine.count}
                  fault={faults.count}
                  onChange={take("count")}
                />
                <ChoiceField label="Unit" value={mine.unit} choices={units} onChange={take("unit")} />
              </>
            )}
            <DateField
              label={isWeekdays ? "Starting" : "First due date"}
              required
              value={mine.anchor}
              fault={faults.anchor}
              onChange={take("anchor")}
            />
            <TextField
              label="Remind, days before"
              inputMode="numeric"
              value={mine.lead}
              fault={faults.lead}
              onChange={take("lead")}
            />
          </FieldGrid>
          {isWeekdays && (
            <Weekdays label="Weekdays" value={mine.weekdays} fault={faults.weekdays} onChange={take("weekdays")} />
          )}
          <NextDue draft={mine} done={whole ?? never} today={today} calendar={calendar} />
        </Section>
        <PickField
          label="Assigned to"
          value={mine.assigned}
          choices={[{ value: "none", text: "Nobody" }, ...assignable]}
          hint={mine.assigned === "none" ? "Reminders go to every user with Maintenance Setup." : undefined}
          onChange={(assigned) => set({ assigned: assigned ?? "none" })}
        />
        <CheckField
          label="Hidden: off the board, and its history is kept"
          checked={mine.isHidden}
          onChange={take("isHidden")}
        />
        <Section title="Checklist">
          <Steps
            steps={mine.steps}
            files={files}
            fault={faults.steps}
            onChange={take("steps")}
            onAdd={() => set({ steps: [...mine.steps, newStep(nextKey())] })}
            onPicture={(one, file) => {
              setFiles((before) => {
                const next = new Map(before);
                if (file) next.set(one.key, file);
                else next.delete(one.key);
                return next;
              });
              const picture = file ? nameOf(file.name, now, true) : "";
              set({ steps: mine.steps.map((each) => (each.key === one.key ? { ...each, picture } : each)) });
            }}
          />
        </Section>
        <Section title="Results to record">
          <ResultFields
            fields={mine.fields}
            isTold={Boolean(faults.fields)}
            onChange={take("fields")}
            onAdd={() => set({ fields: [...mine.fields, newField(nextKey())] })}
          />
        </Section>
      </div>
    </Panel>
  );
}

function NextDue({ draft, done, today, calendar }: { draft: Draft; done: Done; today: Day; calendar: Calendar }) {
  const { count, lead, anchor, weekdays } = faultsOf(draft);
  if (count || lead || anchor || weekdays) return null;
  const item = { ...itemOf(draft), IsHidden: false };
  const due = dueDate(item, done, calendar);
  if (!due) return null;
  const text = `Next due: ${shortDate(due)} (${statusOf(item, due, today)}, ${daysText(due, today)})`;
  return <p className={styles.quiet}>{`${text} ${movedText(item, done, due, calendar)}`.trim()}</p>;
}

function Equipment({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const answer = useApi("listEquipments", { Query: { Limit: 1000 } }, { old: { types: ["equipment.*"] } });
  const all = [...(answer.data?.data.Items ?? [])].sort((one, other) =>
    (one.Description ?? "").localeCompare(other.Description ?? ""),
  );
  const isThere = value === 0 || all.some((one) => one.EquipmentNum === value);
  return (
    <PickField
      label="Equipment"
      value={value}
      choices={[
        { value: 0, text: "None" },
        ...all.map((one) => ({ value: one.EquipmentNum ?? 0, text: equipmentText(one) })),
        ...(isThere ? [] : [{ value, text: answer.data ? "(not in the Equipment list)" : "(as before)" }]),
      ]}
      onChange={(number) => onChange(number ?? 0)}
    />
  );
}

/** Up, down and away, for a line of either list. */
function Order({
  name,
  at,
  count,
  onMove,
  onRemove,
}: {
  name: string;
  at: number;
  count: number;
  onMove: (by: 1 | -1) => void;
  onRemove: () => void;
}) {
  return (
    <div className={styles.buttons}>
      <Button icon="up" iconOnly why={at === 0 ? "It is the first one." : undefined} onPress={() => onMove(-1)}>
        {`Move ${name} up`}
      </Button>
      <Button icon="down" iconOnly why={at === count - 1 ? "It is the last one." : undefined} onPress={() => onMove(1)}>
        {`Move ${name} down`}
      </Button>
      <Button icon="delete" iconOnly onPress={onRemove}>
        {`Delete ${name}`}
      </Button>
    </div>
  );
}

function Steps({
  steps,
  files,
  fault,
  onChange,
  onAdd,
  onPicture,
}: {
  steps: readonly StepDraft[];
  files: ReadonlyMap<string, File>;
  fault: string | null | undefined;
  onChange: (steps: readonly StepDraft[]) => void;
  onAdd: () => void;
  onPicture: (one: StepDraft, file: File | null) => void;
}) {
  return (
    <div className={styles.lines}>
      {steps.map((one, at) => (
        <div key={one.key} className={styles.line}>
          <TextField
            label={`Step ${at + 1}`}
            maxLength={255}
            value={one.text}
            fault={fault && !one.text.trim() ? "Please enter a text, or delete the step." : null}
            onChange={(text) => onChange(steps.map((each) => (each.key === one.key ? { ...each, text } : each)))}
          />
          <Order
            name={`step ${at + 1}`}
            at={at}
            count={steps.length}
            onMove={(by) => onChange(moved(steps, at, by))}
            onRemove={() => onChange(steps.filter((each) => each.key !== one.key))}
          />
          <StepFile one={one} at={at} file={files.get(one.key)} onPicture={(file) => onPicture(one, file)} />
        </div>
      ))}
      <div>
        <Button icon="add" onPress={onAdd}>
          Add a step
        </Button>
      </div>
    </div>
  );
}

function StepFile({
  one,
  at,
  file,
  onPicture,
}: {
  one: StepDraft;
  at: number;
  file: File | undefined;
  onPicture: (file: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const label = `Picture of step ${at + 1}`;
  return (
    <div className={styles.whole}>
      {one.picture &&
        (file ? (
          <Picture file={file} label={label} />
        ) : (
          one.MaintStepNum && <StepPicture MaintStepNum={one.MaintStepNum} label={label} />
        ))}
      <div className={styles.buttons}>
        <Button kind="subtle" icon="imaging" onPress={() => input.current?.click()}>
          {one.picture ? `Another picture for step ${at + 1}` : `Picture for step ${at + 1}`}
        </Button>
        {one.picture && (
          <Button kind="subtle" onPress={() => onPicture(null)}>
            {`Remove the picture of step ${at + 1}`}
          </Button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept=".jpg,.jpeg,.png,.bmp,.gif"
        aria-label={`File for step ${at + 1}`}
        onChange={(event) => {
          const [chosen] = event.target.files ?? [];
          const fault = chosen ? pictureFault(chosen) : null;
          setWrong(fault);
          if (chosen && !fault) onPicture(chosen);
          event.target.value = "";
        }}
      />
      {wrong && <p role="alert">{wrong}</p>}
    </div>
  );
}

const failing = [
  { value: "No", text: "No" },
  { value: "Yes", text: "Yes" },
  { value: "None", text: "None (records the answer only)" },
] as const;

function ResultFields({
  fields,
  isTold,
  onChange,
  onAdd,
}: {
  fields: readonly FieldDraft[];
  /** Somebody has tried to save. */
  isTold: boolean;
  onChange: (fields: readonly FieldDraft[]) => void;
  onAdd: () => void;
}) {
  return (
    <div className={styles.lines}>
      {fields.map((one, at) => {
        const faults = isTold ? fieldFaults(one) : {};
        const put = (change: Partial<FieldDraft>) =>
          onChange(fields.map((each) => (each.key === one.key ? { ...each, ...change } : each)));
        return (
          // biome-ignore lint/a11y/useSemanticElements: a fieldset would draw a frame around each
          <div key={one.key} role="group" aria-label={`Result ${at + 1}`} className={styles.line}>
            <TextField
              label="Name"
              maxLength={255}
              value={one.name}
              fault={faults.name}
              onChange={(name) => put({ name })}
            />
            <Order
              name={`result ${at + 1}`}
              at={at}
              count={fields.length}
              onMove={(by) => onChange(moved(fields, at, by))}
              onRemove={() => onChange(fields.filter((each) => each.key !== one.key))}
            />
            <div className={styles.whole}>
              <FieldGrid>
                <ChoiceField label="Type" value={one.type} choices={fieldTypes} onChange={(type) => put({ type })} />
                {one.type === "Number" && (
                  <>
                    <TextField label="Unit" maxLength={255} value={one.unit} onChange={(unit) => put({ unit })} />
                    <TextField
                      label="Minimum"
                      inputMode="decimal"
                      value={one.min}
                      fault={faults.min}
                      onChange={(min) => put({ min })}
                    />
                    <TextField
                      label="Maximum"
                      inputMode="decimal"
                      value={one.max}
                      fault={faults.max}
                      onChange={(max) => put({ max })}
                    />
                  </>
                )}
                {one.type === "YesNo" && (
                  <ChoiceField
                    label="Failing answer"
                    value={one.failing}
                    choices={failing}
                    onChange={(answer) => put({ failing: answer })}
                  />
                )}
              </FieldGrid>
              <CheckField label="Required" checked={one.isRequired} onChange={(isRequired) => put({ isRequired })} />
            </div>
          </div>
        );
      })}
      <div>
        <Button icon="add" onPress={onAdd}>
          Add a result
        </Button>
      </div>
    </div>
  );
}
