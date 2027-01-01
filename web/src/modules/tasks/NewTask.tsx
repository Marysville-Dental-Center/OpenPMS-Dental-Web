// SPDX-License-Identifier: AGPL-3.0-or-later
// A new task, beside the page. It is filed in a list, or sent to one or several people.

import { useState } from "react";
import { AutoNotePanel } from "../../app/AutoNote";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { type Screen, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Panel, Section } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { AboutField } from "./About";
import { type AskedNote, AutoNoteField } from "./AutoNoteField";
import type { Practice, Task } from "./answers";
import { ChooseList } from "./ChooseList";
import { DatedPart, type Editing, ListPart, MarksPart, ReminderPart, TextPart } from "./Editor";
import { type Draft, draftOf, faultOf, newBody, noPriorities, prioritiesOf, type Unread, usualPriority } from "./edit";
import type { Choice } from "./listsOf";
import { allowsMultiple, howOf, useMe, usePractice } from "./use";

export interface Start {
  /** The open list; null at the top of a tab; undefined when one has to be chosen. */
  list: number | null | undefined;
  isRepeating: boolean;
  isReminder: boolean;
  patient: number | null;
  /** Of the patient. Then the task is about it, and not about the patient. */
  appointment?: number | undefined;
  /** What it begins with. */
  text?: string | undefined;
}

interface Props {
  start: Start;
  screens?: readonly Screen[];
  /** It was saved. */
  onMade?: (() => void) | undefined;
  onClose: () => void;
}

export function NewTask(props: Props) {
  const { lists, error, refetch } = usePractice();
  if (lists) return <Fill {...props} practice={lists} />;
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title="New Task" onClose={props.onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={refetch}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

const fresh: Task = { Descript: "", TaskStatus: "New", ObjectType: "None", DateType: "None" };

function Fill({ start, screens = [], onMade, onClose, practice }: Props & { practice: Practice }) {
  const me = useMe(practice);
  const how = howOf(practice);
  const isReminder = start.isReminder && !how.usesRepeating;
  const priorities = prioritiesOf(practice.Defs);
  const [first] = useState<Draft>(() => ({
    ...draftOf({ Task: fresh }, how),
    list: start.list,
    text: start.text ?? "",
    about: start.appointment
      ? { type: "Appointment", number: start.appointment }
      : start.patient
        ? { type: "Patient", number: start.patient }
        : { type: "None", number: null },
    author: me.UserNum,
    priority: usualPriority(priorities, isReminder),
    isNew: !how.isByUser,
    reminding: isReminder ? { repeat: "Once", every: "1", days: [] } : null,
  }));
  const [draft, setDraft] = useState(first);
  const [unread, setUnread] = useState<Unread>({});
  const [note, setNote] = useState("");
  const [fault, setFault] = useState<string | null>(null);
  const [asked, setAsked] = useState<AskedNote | null>(null);
  const [step, setStep] = useState<"send" | "choose" | null>(null);
  const tree = useApi("getTaskListTree", {}).data?.data.Items;
  const { save, isSaving } = useSave("createTask");
  const tell = useTell();
  const isChanged = draft !== first || note !== "";
  useUnsaved(isChanged);

  const set: Editing["set"] = (next, wrong) => {
    setDraft(next);
    if (wrong) setUnread(wrong);
    setFault(null);
  };
  const file = async (to: Draft, copyTo: readonly number[]): Promise<boolean> => {
    const wrong = faultOf(to, unread);
    setFault(wrong);
    if (wrong) return false;
    const notes = note.trim() ? [{ text: note, time: null }] : [];
    const Body = newBody(to, { notes, attachments: [] }, { ...how, copyTo, isRepeating: start.isRepeating });
    const saved = await save({ Body }, { screens });
    if (saved.ok) {
      tell({ kind: "done", text: copyTo.length > 0 ? "The tasks are sent." : "The task is there." });
      onClose();
      onMade?.();
      return true;
    }
    const { title, text } = troubleOf(saved.error);
    setFault([title, text].filter(Boolean).join(". "));
    return false;
  };
  const take = async ([one, ...others]: readonly Choice[]) => {
    if (!one) return;
    const next = { ...draft, list: one.number };
    if (step === "choose") set(next);
    else if (
      await file(
        next,
        others.map(({ number }) => number),
      )
    )
      return;
    setStep(null);
  };
  if (priorities.length === 0)
    return (
      <Panel title="New Task" onClose={onClose}>
        <Bar kind="warning">{noPriorities}</Bar>
      </Panel>
    );
  const isSending = step === "send";
  if (asked) return <AutoNotePanel text={asked.text} onInsert={asked.insert} onClose={() => setAsked(null)} />;
  if (step)
    return (
      <Panel
        title={isSending ? "Send to" : "Task List"}
        about={draft.text.slice(0, 80)}
        isUnsaved={isChanged}
        onClose={onClose}
      >
        <ChooseList
          about={draft.about.type}
          inbox={me.inbox}
          users={practice.Userods}
          mayTakeSeveral={isSending && (draft.about.type !== "Appointment" || allowsMultiple(practice))}
          button={isSending ? "Send" : "Choose"}
          isBusy={isSaving}
          onChoose={(chosen) => void take(chosen)}
          onCancel={() => setStep(null)}
        />
      </Panel>
    );
  const shared = { draft, unread, set, practice, how };
  const startSending = () => {
    const wrong = faultOf({ ...draft, list: draft.list ?? null }, unread);
    setFault(wrong);
    if (!wrong) setStep("send");
  };
  const name = tree?.find(({ TaskListNum }) => TaskListNum === draft.list)?.Descript ?? "";
  return (
    <Panel
      title={isReminder ? "New Reminder" : "New Task"}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      onSave={() => file(draft, [])}
      isSaving={isSaving}
      isUnsaved={isChanged}
      onClose={onClose}
      buttons={<Button onPress={startSending}>Send to</Button>}
    >
      <TextPart {...shared} wasDone={false} readOnly={false} hasShort={false} onAutoNote={setAsked} />
      <Section title="About">
        <AboutField
          value={draft.about}
          words={start.appointment && draft.about.number === start.appointment ? "This appointment" : ""}
          PatNum={start.patient}
          onChange={(about) => set({ ...draft, about })}
        />
      </Section>
      <ListPart
        name={draft.list === undefined ? "None yet" : draft.list === null ? "In no list" : name}
        onChoose={() => setStep("choose")}
      />
      <MarksPart {...shared} readOnly={false} isNewTask mayFinish mayMarkNew />
      {how.usesRepeating ? (
        <DatedPart {...shared} readOnly={false} isRepeating={start.isRepeating} />
      ) : (
        <Section title="Reminder">
          <ReminderPart {...shared} readOnly={false} />
        </Section>
      )}
      <AutoNoteField label="Note" rows={2} value={note} onChange={setNote} onAutoNote={setAsked} />
    </Panel>
  );
}
