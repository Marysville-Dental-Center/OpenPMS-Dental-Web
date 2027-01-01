// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of a task, for its page and for a new one (FormTaskEdit.cs). What they hold and what a save says is in edit.ts.
import { useEffect, useRef } from "react";
import { useSigner } from "../../app/Signer";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { CheckField, ChoiceField, Fields, TextField } from "../../ui/Field";
import { type AskedNote, AutoNoteField } from "./AutoNoteField";
import type { DateType, Practice } from "./answers";
import { userName } from "./answers";
import { choicesOf, type Draft, type How, type Unread, withDone, withNew, withText } from "./edit";
import { type Repeat, units, weekdays } from "./reminder";
import styles from "./Tasks.module.css";
import { TimeField } from "./TimeField";

export interface Editing {
  draft: Draft;
  /** What can't be read yet as it was typed. */
  unread: Unread;
  set: (draft: Draft, unread?: Unread) => void;
  practice: Practice;
  how: How;
}

export function TextPart({
  draft,
  set,
  wasDone,
  readOnly,
  hasShort,
  onAutoNote,
}: Editing & {
  wasDone: boolean;
  readOnly: boolean;
  hasShort: boolean;
  onAutoNote: (asked: AskedNote) => void;
}) {
  return (
    <>
      {hasShort && (
        <TextField
          label="Short description"
          value={draft.short}
          maxLength={255}
          readOnly={readOnly}
          hint="Shows in the lists instead of the description and the notes."
          onChange={(short) => set({ ...draft, short })}
        />
      )}
      <AutoNoteField
        label="Description"
        required
        rows={5}
        value={draft.text}
        readOnly={readOnly}
        onChange={(text) => set(withText(draft, text, wasDone))}
        onAutoNote={onAutoNote}
      />
    </>
  );
}

const noCategory = { value: 0, text: "None" };

/** Priority, category, writer, time, and the marks. */
export function MarksPart({
  draft,
  unread,
  set,
  practice,
  how,
  readOnly,
  isNewTask,
  mayFinish,
  mayMarkNew,
}: Editing & { readOnly: boolean; isNewTask: boolean; mayFinish: boolean; mayMarkNew: boolean }) {
  const priorities = choicesOf(practice.Defs, "TaskPriorities", draft.priority);
  const categories = choicesOf(practice.Defs, "TaskCategories", draft.category);
  const choices = (defs: typeof priorities) => defs.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }));
  const hasCategory = practice.Prefs.some((one) => one.PrefName === "TaskCategoryShow" && one.ValueString === "1");
  return (
    <>
      <Fields>
        <ChoiceField
          label="Priority"
          value={draft.priority}
          none="None"
          choices={choices(priorities)}
          readOnly={readOnly}
          onChange={(priority) => set({ ...draft, priority })}
        />
        {hasCategory && (
          <ChoiceField
            label="Category"
            value={draft.category ?? 0}
            choices={[noCategory, ...choices(categories)]}
            readOnly={readOnly}
            onChange={(category) => set({ ...draft, category: category || null })}
          />
        )}
        <TextField label="From User" value={userName(practice.Userods, draft.author)} readOnly onChange={() => {}} />
      </Fields>
      <FromUser
        why={isNewTask ? "From User cannot be changed on new tasks. Save the task first." : undefined}
        readOnly={readOnly}
        onChange={(author) => set({ ...draft, author })}
      />
      {draft.reminding?.repeat !== "Once" && (
        <TimeField
          label="Date/Time Task"
          value={draft.entry}
          readOnly={readOnly}
          onChange={(entry, isWrong) => set({ ...draft, entry }, { ...unread, entry: isWrong })}
        />
      )}
      {draft.isDone && (
        <TimeField
          label="Date/Time Finished"
          value={draft.finished}
          readOnly={readOnly}
          onChange={(finished, isWrong) => set({ ...draft, finished }, { ...unread, finished: isWrong })}
        />
      )}
      <div className={styles.line}>
        <CheckField
          label={how.isByUser ? "New for me" : "New"}
          checked={draft.isNew}
          readOnly={!mayMarkNew}
          onChange={(isNew) => set(withNew(draft, isNew))}
        />
        <CheckField
          label="Done (affects all users)"
          checked={draft.isDone}
          readOnly={!mayFinish}
          onChange={(isDone) => set(withDone(draft, isDone))}
        />
        <CheckField
          label="Read only"
          checked={draft.isReadOnly}
          readOnly={readOnly}
          onChange={(isReadOnly) => set({ ...draft, isReadOnly })}
        />
      </div>
    </>
  );
}

const repeats: readonly { value: Repeat | "No"; text: string }[] = [
  { value: "No", text: "No reminder" },
  { value: "Once", text: "Once" },
  { value: "Daily", text: "Daily" },
  { value: "Weekly", text: "Weekly" },
  { value: "Monthly", text: "Monthly" },
  { value: "Yearly", text: "Yearly" },
];

export function ReminderPart({ draft, unread, set, readOnly }: Editing & { readOnly: boolean }) {
  const { reminding } = draft;
  const choose = (repeat: Repeat | "No") =>
    set({
      ...draft,
      reminding: repeat === "No" ? null : { every: "1", days: [], ...reminding, repeat },
    });
  return (
    <>
      <Fields>
        <ChoiceField
          label="Type"
          value={reminding?.repeat ?? "No"}
          choices={repeats}
          readOnly={readOnly}
          onChange={choose}
        />
        {reminding && reminding.repeat !== "Once" && (
          <TextField
            label="Every"
            letters={4}
            inputMode="numeric"
            value={reminding.every}
            readOnly={readOnly}
            after={<span>{units[reminding.repeat]}</span>}
            onChange={(every) => set({ ...draft, reminding: { ...reminding, every } })}
          />
        )}
      </Fields>
      {reminding?.repeat === "Weekly" && (
        <fieldset className={styles.ticks}>
          <legend>On these days</legend>
          {weekdays.map((day) => (
            <CheckField
              key={day}
              label={day}
              checked={reminding.days.includes(day)}
              readOnly={readOnly}
              onChange={(isOn) =>
                set({
                  ...draft,
                  reminding: {
                    ...reminding,
                    days: isOn ? [...reminding.days, day] : reminding.days.filter((one) => one !== day),
                  },
                })
              }
            />
          ))}
        </fieldset>
      )}
      {reminding?.repeat === "Once" && (
        <TimeField
          label="On"
          value={draft.entry}
          readOnly={readOnly}
          onChange={(entry, isWrong) => set({ ...draft, entry }, { ...unread, entry: isWrong })}
        />
      )}
    </>
  );
}

const dateTypes: readonly { value: DateType; text: string }[] = [
  { value: "None", text: "None" },
  { value: "Day", text: "Day" },
  { value: "Week", text: "Week" },
  { value: "Month", text: "Month" },
];

/** Only in practices that use the older repeating lists. */
export function DatedPart({
  draft,
  unread,
  set,
  readOnly,
  isRepeating,
}: Editing & { readOnly: boolean; isRepeating: boolean }) {
  return (
    <>
      <Fields>
        {!isRepeating && (
          <DateField
            label="Date"
            value={draft.date}
            readOnly={readOnly}
            hint="Leave it blank unless this task shall show on a dated list."
            onChange={(date, fault) => set({ ...draft, date }, { ...unread, date: fault !== null })}
          />
        )}
        <ChoiceField
          label="Date Type"
          value={draft.dateType}
          choices={dateTypes}
          readOnly={readOnly}
          onChange={(dateType) => set({ ...draft, dateType })}
        />
      </Fields>
      {draft.isFromRepeating && (
        <CheckField
          label="Is From Repeating"
          checked
          readOnly={readOnly}
          onChange={() => set({ ...draft, isFromRepeating: false })}
        />
      )}
    </>
  );
}

export function ListPart({ name, why, onChoose }: { name: string; why?: string | undefined; onChoose: () => void }) {
  return (
    <div className={styles.line}>
      <span className={styles.main}>
        <span className={styles.quiet}>Task List</span>
        <br />
        {name}
      </span>
      <Button {...(why && { why })} onPress={onChoose}>
        Choose
      </Button>
    </div>
  );
}

/** Nobody can make a task somebody else's without them: whoever it shall be from signs in for it (FormTaskEdit:866). */
function FromUser({
  why,
  readOnly,
  onChange,
}: {
  why: string | undefined;
  readOnly: boolean;
  onChange: (author: number) => void;
}) {
  const { signer, open, clear, form } = useSigner();
  const now = useRef(onChange);
  now.current = onChange;
  useEffect(() => {
    if (!signer) return;
    now.current(signer.User.UserNum);
    // The save is that of who is signed in, so the other sign-in has done its work.
    clear();
  }, [signer, clear]);
  if (readOnly) return null;
  return (
    form ?? (
      <div className={styles.line}>
        <Button icon="person" why={why} onPress={open}>
          Change From User
        </Button>
      </div>
    )
  );
}
