// SPDX-License-Identifier: AGPL-3.0-or-later
// One task beside the page: read it, write a note, say that it is done, answer, send it on. Everything else is on its page.

import { useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { AutoNotePanel } from "../../app/AutoNote";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { lettersOf } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { fromArgb } from "../../ui/colors";
import { Face, Status } from "../../ui/Mark";
import { MenuButton } from "../../ui/Menu";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { type AskedNote, AutoNoteField } from "./AutoNoteField";
import { type Editing, type Practice, userName } from "./answers";
import { ChooseList } from "./ChooseList";
import { useDoes } from "./does";
import { copyText, noInboxOfTheirs, prioritiesOf, replyTo, wordsOf } from "./edit";
import { type KeptNote, Notes } from "./Notes";
import { isGone } from "./reading";
import { aboutWords } from "./rowsOf";
import styles from "./Tasks.module.css";
import { dayAndTime } from "./times";
import { howOf, inboxOf, useMe, usePractice } from "./use";

export const deleted = "The task has been deleted.";

export function TaskPanel({
  TaskNum,
  screens = [],
  onClose,
}: {
  TaskNum: number;
  /** What the page shows beside it. */
  screens?: readonly Screen[];
  onClose: () => void;
}) {
  const answer = useApi("getTaskEdit", { Path: { TaskNum } });
  const { lists, error, refetch } = usePractice();
  const data = answer.data?.data;
  const wrong = (isGone(answer.error) || !data) && (answer.error ?? (lists ? null : error));
  if (wrong || !data || !lists) {
    const trouble = wrong ? troubleOf(wrong) : null;
    return (
      <Panel title="Task" onClose={onClose}>
        {wrong && isGone(wrong) ? (
          <Bar kind="info">{deleted}</Bar>
        ) : trouble ? (
          <Failed
            title={trouble.title}
            request={trouble.request}
            onRetry={() => {
              refetch();
              void answer.refetch();
            }}
          >
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading />
        )}
      </Panel>
    );
  }
  return <One key={TaskNum} {...{ TaskNum, data, onClose }} practice={lists} others={screens} />;
}

function One({
  TaskNum,
  data,
  practice,
  others,
  onClose,
}: {
  TaskNum: number;
  data: Editing;
  practice: Practice;
  others: readonly Screen[];
  onClose: () => void;
}) {
  const { Task, May, IsUnread, TaskList } = data;
  const router = useRouter();
  const tell = useTell();
  const me = useMe(practice);
  const { missing } = useRights();
  const [note, setNote] = useState("");
  const [fault, setFault] = useState<string | null>(null);
  const [isSendingTo, setSendingTo] = useState(false);
  /** The composer takes the place of the panel, and what is typed in a note that is being changed waits here. */
  const [asked, setAsked] = useState<AskedNote | null>(null);
  const kept = useRef<KeptNote | null>(null);
  const field = useRef<HTMLDivElement>(null);
  useUnsaved(note.trim() !== "");
  const own: Screen = { name: "getTaskEdit", inputs: { Path: { TaskNum } } };
  const screens = [own, ...others];
  const does = useDoes(screens);
  const write = useSave("createTaskNote");

  const known = { Task, TaskETag: data.TaskETag, About: data.About ?? null };
  const how = howOf(practice);
  const isNew = how.isByUser ? IsUnread : Task.TaskStatus === "New";
  const isDone = Task.TaskStatus === "Done";
  const priority = practice.Defs.find(({ DefNum }) => DefNum === Task.PriorityDefNum);
  const about = aboutWords(known);
  const { text } = wordsOf(data);
  const answered = replyTo(data, me.UserNum);
  const answeredName = userName(practice.Userods, answered);

  /** The note first, if there is one. Then what follows needs the version that the task has after it. */
  const writeNote = async (): Promise<string | null> => {
    if (!note.trim()) return data.TaskETag;
    const saved = await write.save({ Body: { TaskNum, Note: note } }, { screens });
    if (!saved.ok) {
      does.isGood(saved);
      return null;
    }
    setNote("");
    return saved.data.TaskETag ?? data.TaskETag;
  };
  const isMineToRead = isNew && !isDone;
  const save = async () => {
    const etag = await writeNote();
    if (etag === null) return false;
    if (isMineToRead) await does.markRead(Task);
    return true;
  };
  const sendTo = async (lists: readonly number[]) => {
    const [TaskListNum, ...CopyToTaskListNums] = lists;
    if (TaskListNum === undefined) return;
    const hasNote = note.trim() !== "";
    const etag = await writeNote();
    if (etag === null) return;
    const saved = await does.change(
      { Task, TaskETag: etag },
      {
        TaskListNum,
        ...(CopyToTaskListNums.length > 0 && { CopyToTaskListNums }),
        // A done task that goes to somebody else is open again.
        ...(isDone && { TaskStatus: "Viewed" }),
        Notify: true,
        ...(hasNote && { NotesChanged: true }),
        MarkRead: true,
      },
    );
    if (does.isGood(saved, { text: "Sent." })) onClose();
  };
  const reply = () => {
    const inbox = answered && inboxOf(practice, answered);
    if (!inbox) return tell({ kind: "warning", text: noInboxOfTheirs });
    if (!note.trim()) {
      setFault(`Write what you answer ${answeredName}.`);
      field.current?.querySelector("textarea")?.focus();
      return;
    }
    void sendTo([inbox]);
  };
  const finish = async () => {
    const etag = await writeNote();
    if (etag !== null && (await does.setDone({ ...known, TaskETag: etag }, !isDone)) && !isDone) onClose();
  };
  const copy = async () => {
    const name = (user: number | null | undefined) => userName(practice.Userods, user);
    await navigator.clipboard.writeText(copyText(data, about, name, dayAndTime));
    tell({ kind: "done", text: "The task is on the clipboard." });
    void log.save({ Path: { TaskNum }, Body: { Action: "Copied" } });
  };
  const log = useSave("logTaskAction");
  const isBusy = does.isSaving || write.isSaving;

  if (asked) return <AutoNotePanel text={asked.text} onInsert={asked.insert} onClose={() => setAsked(null)} />;
  if (isSendingTo)
    return (
      <Panel title="Send to" about={text.slice(0, 80)} onClose={onClose} isUnsaved={note.trim() !== ""}>
        <ChooseList
          about={Task.ObjectType ?? "None"}
          inbox={me.inbox}
          users={practice.Userods}
          button="Send"
          isBusy={isBusy}
          onChoose={(lists) => void sendTo(lists.map(({ number }) => number))}
          onCancel={() => setSendingTo(false)}
        />
      </Panel>
    );
  return (
    <Panel
      title={Task.DescriptOverride || (text.split("\n", 1)[0] ?? "").slice(0, 120) || "Task"}
      about={
        <>
          {priority && (
            <Status isMark color={fromArgb(priority.ItemColor)}>
              {priority.ItemName}
            </Status>
          )}
          {[
            TaskList?.Descript,
            `from ${userName(practice.Userods, Task.UserNum)}`,
            dayAndTime(Task.DateTimeEntry),
            isDone && `done ${dayAndTime(Task.DateTimeFinished)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </>
      }
      onOpenAsPage={() => router.history.push(`/tasks/${TaskNum}`)}
      onSave={save}
      isSaving={isBusy}
      isUnsaved={note.trim() !== ""}
      onClose={onClose}
      buttons={
        <>
          <Button
            icon="check"
            kind={isDone ? "plain" : "primary"}
            {...(!May.Finish && { why: "This task is read only." })}
            onPress={() => void finish()}
          >
            {isDone ? "Not done" : "Done"}
          </Button>
          {answered && (
            <Button {...(!May.Send && { why: "This task is read only." })} onPress={reply}>
              Reply
            </Button>
          )}
          <Button {...(!May.Send && { why: "This task is read only." })} onPress={() => setSendingTo(true)}>
            Send to
          </Button>
          <MenuButton
            icon="more"
            iconOnly
            iconAfter={undefined}
            entries={[
              { text: "Edit", icon: "edit", onSelect: () => router.history.push(`/tasks/${TaskNum}`) },
              ...(prioritiesOf(practice.Defs).length > 0 && May.Change
                ? prioritiesOf(practice.Defs).map(({ DefNum, ItemName }) => ({
                    text: `Priority: ${ItemName}`,
                    isChecked: DefNum === Task.PriorityDefNum,
                    onSelect: () => void does.setPriority(known, DefNum),
                  }))
                : []),
              "line",
              ...(isMineToRead
                ? [{ text: "Mark as Read", icon: "check" as const, onSelect: () => void does.markRead(Task) }]
                : []),
              { text: "Copy", icon: "letter", onSelect: () => void copy() },
              {
                text: "Delete",
                icon: "remove",
                isDanger: true,
                ...(Task.IsReadOnly ? { why: "This task is read only." } : missing("TaskDelete")),
                onSelect: () =>
                  void does
                    .remove(known, { hasDocuments: data.Attachments.some(({ DocNum }) => DocNum) })
                    .then((isDeleted) => isDeleted && onClose()),
              },
            ]}
          >
            More for this task
          </MenuButton>
        </>
      }
    >
      {about && (
        <div className={styles.about}>
          {data.About?.LName !== undefined && <Face letters={lettersOf(`${data.About.FName} ${data.About.LName}`)} />}
          <div>{about}</div>
          <Button onPress={() => void does.go(known)}>Go to</Button>
        </div>
      )}
      <p className={styles.text}>{text}</p>
      {data.Attachments.length > 0 && (
        <p className={styles.quiet}>
          Attachments: {data.Attachments.map(({ Description }) => Description).join(", ")}. They open on the task’s
          page.
        </p>
      )}
      <Notes {...{ data, practice, screens, kept }} onAutoNote={setAsked} />
      <div ref={field}>
        <AutoNoteField
          onAutoNote={setAsked}
          label="Add a note"
          rows={3}
          value={note}
          fault={fault}
          readOnly={!May.AddNote}
          onChange={(next) => {
            setNote(next);
            setFault(null);
          }}
        />
      </div>
    </Panel>
  );
}
