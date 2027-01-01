// SPDX-License-Identifier: AGPL-3.0-or-later
// One task as a page: all its fields, notes, attachments, readers and history (FormTaskEdit.cs, FormTaskSubscribers.cs).

import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AutoNotePanel } from "../../app/AutoNote";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { isSameVersion } from "../../app/version";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card, Facts, PageHead } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { useKeys } from "../../ui/keys";
import { Mark } from "../../ui/Mark";
import { MenuButton } from "../../ui/Menu";
import { Panel } from "../../ui/Panel";
import { Empty, Failed, Loading } from "../../ui/States";
import { AboutField } from "./About";
import { Attachments, attachFault } from "./Attachments";
import { type AskedNote, AutoNoteField } from "./AutoNoteField";
import { type Editing as Data, type Practice, userName } from "./answers";
import { ChooseList } from "./ChooseList";
import { useDoes } from "./does";
import { DatedPart, ListPart, MarksPart, ReminderPart, TextPart } from "./Editor";
import {
  asksReadOnly,
  changesOf,
  copyText,
  type Draft,
  draftOf,
  faultOf,
  isInOthersInbox,
  isUnchanged,
  noInboxOfTheirs,
  readOnlyQuestion,
  replyTo,
  savingBody,
  type Unread,
} from "./edit";
import { History } from "./History";
import { Notes } from "./Notes";
import { isGone } from "./reading";
import { aboutWords } from "./rowsOf";
import { deleted } from "./TaskPanel";
import styles from "./Tasks.module.css";
import { dayAndTime } from "./times";
import { attachmentCategory, howOf, inboxOf, useMe, usePractice } from "./use";

const withReaders = (TaskNum: number) => ({ Path: { TaskNum }, Query: { Parts: ["Readers"] as "Readers"[] } });

export function TaskPage({ TaskNum }: { TaskNum: number }) {
  const answer = useApi("getTaskEdit", withReaders(TaskNum));
  const { lists, error, refetch } = usePractice();
  /** After a save the fields are filled anew. */
  const [round, setRound] = useState(0);
  const data = answer.data?.data;
  const isDeleted = isGone(answer.error);
  const wrong = data ? (lists ? null : error) : answer.error;
  const trouble = wrong && !isDeleted ? troubleOf(wrong) : null;
  if (!data || !lists)
    return (
      <div className={styles.page}>
        <PageHead title="Task" />
        {isDeleted ? (
          <Empty title={deleted} />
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
      </div>
    );
  return (
    <Fill
      key={`${TaskNum} ${round}`}
      {...{ TaskNum, data, isDeleted }}
      practice={lists}
      onAgain={async () => {
        await answer.refetch();
        setRound((count) => count + 1);
      }}
    />
  );
}

const readOnlyWhy = "This task is read only.";

function Fill({
  TaskNum,
  data,
  practice,
  isDeleted,
  onAgain,
}: {
  TaskNum: number;
  data: Data;
  practice: Practice;
  isDeleted: boolean;
  onAgain: () => Promise<void>;
}) {
  const router = useRouter();
  const tell = useTell();
  const ask = useAsk();
  const me = useMe(practice);
  const how = howOf(practice);
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const compose = ({ text, insert }: AskedNote) =>
    void open(<AutoNotePanel text={text} onInsert={insert} onClose={close} />, { name: "auto note" });
  // What one began with. A colleague's change doesn't fill the fields anew under one's hands: a line says so.
  const [start] = useState(data);
  const [etag, setEtag] = useState(data.TaskETag);
  const [first] = useState<Draft>(() => draftOf(data, how));
  const [draft, setDraft] = useState(first);
  const [unread, setUnread] = useState<Unread>({});
  const [note, setNote] = useState("");
  const [noteFault, setNoteFault] = useState<string | null>(null);
  const [hasNotesChanged, setNotesChanged] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const [listName, setListName] = useState<string | null>(null);
  const screens: readonly Screen[] = [{ name: "getTaskEdit", inputs: withReaders(TaskNum) }];
  const does = useDoes(screens);
  const write = useSave("createTaskNote");
  const log = useSave("logTaskAction");

  const { Task, May } = start;
  const wasDone = Task.TaskStatus === "Done";
  const isOthers = how.isByUser && isInOthersInbox(start, me.UserNum);
  const isOld = !isSameVersion(data.TaskETag, etag) && !write.isSaving && !does.isSaving;
  const isChanged = Object.keys(changesOf(draft, start, how)).length > 0;
  const [isLeaving, setLeaving] = useState(false);
  useUnsaved((isChanged || hasNotesChanged || note.trim() !== "") && !isDeleted && !isLeaving);
  const readOnly = isDeleted || !May.Change || draft.isReadOnly;
  const about = aboutWords({ Task, About: start.About ?? null });
  const answered = replyTo(data, me.UserNum);
  const answeredName = userName(practice.Userods, answered);
  const known = { Task, TaskETag: etag, About: start.About ?? null };

  const set = (next: Draft, wrong?: Unread) => {
    setDraft(next);
    if (wrong) setUnread(wrong);
    setFault(null);
  };
  /** Notes are saved at once and don't wait for the task. Who had called the task done sees it open again. */
  const noteSaved = () => {
    setNotesChanged(true);
    setDraft((now) => ({ ...now, isDone: now.isDone && !wasDone }));
  };
  /** The version that the task has after it, or null when it wasn't saved. */
  const addNote = async (): Promise<string | null> => {
    if (!note.trim()) return etag;
    const saved = await write.save({ Body: { TaskNum, Note: note, KeepDone: true } }, { screens });
    if (!saved.ok) {
      does.isGood(saved);
      return null;
    }
    setNote("");
    noteSaved();
    // Somebody else's change in between isn't taken for seen: the save is then refused, and says so.
    const isMine = saved.data.Task !== undefined && isUnchanged(Task, saved.data.Task);
    const next = (isMine && saved.data.TaskETag) || etag;
    setEtag(next);
    return next;
  };

  const save = async (sendTo?: number): Promise<boolean> => {
    const isSending = sendTo !== undefined;
    let next: Draft = isSending ? { ...draft, list: sendTo } : draft;
    const wrong = isDeleted
      ? deleted
      : (faultOf(next, unread) ??
        (isOld ? "There have been changes to the task since it has been loaded. Show them before you save." : null));
    setFault(wrong);
    if (wrong) return false;
    if (asksReadOnly(next, start)) {
      const isKept = await ask({ title: "Read only", text: readOnlyQuestion, yes: "Read only", no: "Not any more" });
      next = { ...next, isReadOnly: isKept };
    }
    const hasNote = note.trim() !== "";
    const version = await addNote();
    if (version === null) return false;
    if (hasNote && wasDone) next = { ...next, isDone: false };
    const saving = {
      ...how,
      copyTo: [],
      hasNotesChanged: hasNotesChanged || hasNote,
      isSending,
      isInOthersInbox: isOthers,
    };
    const saved = await does.change({ Task, TaskETag: version }, savingBody(next, start, saving));
    if (!does.isGood(saved, { text: isSending ? "Sent." : "The task is saved." })) return false;
    if (isSending) leave();
    else await onAgain();
    return true;
  };
  const leave = () => setLeaving(true);
  // After the line above with what isn't saved, so that nobody is asked about it.
  useEffect(() => {
    if (isLeaving) router.history.push("/tasks");
  }, [isLeaving, router]);
  useKeys([{ keys: "Ctrl+S", does: "Save", run: () => void save() }]);

  const chooseList = (isSending: boolean) =>
    void open(
      <Panel title={isSending ? "Send to" : "Task List"} onClose={close}>
        <ChooseList
          about={draft.about.type}
          inbox={me.inbox}
          users={practice.Userods}
          button={isSending ? "Send" : "Choose"}
          onChoose={([one]) => {
            if (!one) return;
            close();
            if (isSending) void save(one.number);
            else {
              set({ ...draft, list: one.number });
              setListName(one.name);
            }
          }}
          onCancel={close}
        />
      </Panel>,
    );
  const reply = () => {
    const inbox = answered && inboxOf(practice, answered);
    if (!inbox) return tell({ kind: "warning", text: noInboxOfTheirs });
    if (!note.trim() && !hasNotesChanged && draft.text === first.text)
      return setNoteFault(`Write what you answer ${answeredName}.`);
    void save(inbox);
  };
  const changeAbout = async (next: Draft["about"]) => {
    if (data.Attachments.some(({ DocNum }) => DocNum))
      return setFault(
        "This task has a document of its patient attached. Delete that attachment first, then change whom the task is about.",
      );
    if (next.type === "None" && first.about.type !== "None") {
      const text = "The linked object will no longer be attached. Continue?";
      if (!(await ask({ title: "About nobody?", text, yes: "Continue" }))) return;
    }
    set({ ...draft, about: next });
  };
  const copy = async () => {
    const name = (user: number | null | undefined) => userName(practice.Userods, user);
    await navigator.clipboard.writeText(copyText(data, about, name, dayAndTime));
    tell({ kind: "done", text: "The task is on the clipboard." });
    void log.save({ Path: { TaskNum }, Body: { Action: "Copied" } });
  };
  const showChanges = async () => {
    const text = "The description you typed is then replaced by the stored one: copy it first if you need it.";
    if (!isChanged || (await ask({ title: "Show the changes?", text, yes: "Show" }))) await onAgain();
  };
  const isAboutChanged = draft.about.type !== first.about.type || draft.about.number !== first.about.number;
  const attachWhy = isDeleted
    ? deleted
    : isAboutChanged
      ? "You changed whom this task is about. Save the task first, then open it again to add attachments."
      : draft.isReadOnly
        ? readOnlyWhy
        : attachFault(practice, data);
  const sending = isDeleted ? { why: deleted } : May.Send ? {} : { why: readOnlyWhy };
  const deleting = isDeleted ? { why: deleted } : Task.IsReadOnly ? { why: readOnlyWhy } : missing("TaskDelete");
  const shared = { draft, unread, set, practice, how };
  const readers = data.Readers ?? [];
  return (
    <div className={styles.page}>
      <PageHead
        title="Task"
        actions={
          <>
            <Button
              kind="primary"
              busy={does.isSaving || write.isSaving}
              {...(isDeleted && { why: deleted })}
              onPress={() => void save()}
            >
              Save
            </Button>
            <Button {...sending} onPress={() => chooseList(true)}>
              Send to
            </Button>
            {answered && (
              <Button {...sending} onPress={reply}>
                Reply
              </Button>
            )}
            <MenuButton
              icon="more"
              iconOnly
              iconAfter={undefined}
              entries={[
                { text: "Copy", icon: "letter", onSelect: () => void copy() },
                "line",
                {
                  text: "Delete",
                  icon: "remove",
                  isDanger: true,
                  ...deleting,
                  onSelect: () =>
                    void does
                      .remove(known, {
                        hasDocuments: data.Attachments.some(({ DocNum }) => DocNum),
                        hasNotesChanged,
                      })
                      .then((isGoneNow) => isGoneNow && leave()),
                },
              ]}
            >
              More for this task
            </MenuButton>
          </>
        }
      >
        {wasDone && <Mark kind="good">Done</Mark>}
        {answered && <span className={styles.quiet}>{`Reply goes to ${answeredName}`}</span>}
      </PageHead>
      {isDeleted ? (
        <Bar kind="warning">{deleted}</Bar>
      ) : (
        isOld && (
          <Bar kind="info" actions={<Button onPress={() => void showChanges()}>Show</Button>}>
            Someone else has changed this task just now.
          </Bar>
        )
      )}
      {fault && <Bar kind="danger">{fault}</Bar>}
      <div className={styles.task}>
        <div className={styles.column}>
          <Card title="What to do" icon="tasks">
            <TextPart
              {...shared}
              wasDone={wasDone}
              readOnly={readOnly || !May.EditDescription}
              hasShort
              onAutoNote={compose}
            />
          </Card>
          <Card title="Notes" icon="edit">
            <Notes {...{ data, practice, screens }} onChanged={noteSaved} onAutoNote={compose} />
            <AutoNoteField
              onAutoNote={compose}
              label="Write a note"
              rows={3}
              value={note}
              fault={noteFault}
              readOnly={isDeleted || !May.AddNote}
              onChange={(next) => {
                setNote(next);
                setNoteFault(null);
              }}
            />
            <div className={styles.line}>
              <Button
                icon="add"
                busy={write.isSaving}
                {...(!May.AddNote && { why: readOnlyWhy })}
                onPress={() => (note.trim() ? void addNote() : setNoteFault("Please enter a note."))}
              >
                Add
              </Button>
            </div>
          </Card>
          <Card title="Attachments" icon="attach">
            <Attachments data={data} category={attachmentCategory(practice)} blocked={attachWhy} screens={screens} />
          </Card>
        </div>
        <div className={styles.column}>
          <Card title="Where and when" icon="clock">
            <ListPart
              name={listName ?? start.TaskList?.Descript ?? "In no list"}
              why={May.Send ? undefined : readOnlyWhy}
              onChoose={() => chooseList(false)}
            />
            <MarksPart
              {...shared}
              readOnly={readOnly}
              isNewTask={false}
              mayFinish={!isDeleted && May.Finish}
              mayMarkNew={!readOnly && !isOthers}
            />
            {/* Who may, takes the mark away first and then changes the rest. */}
            {draft.isReadOnly && May.Change && (
              <div className={styles.line}>
                <Button onPress={() => set({ ...draft, isReadOnly: false })}>Not read only any more</Button>
              </div>
            )}
            {how.usesRepeating && <DatedPart {...shared} readOnly={readOnly} isRepeating={Task.IsRepeating === true} />}
          </Card>
          <Card title="About" icon="person">
            <AboutField
              value={draft.about}
              words={about}
              PatNum={start.PatNum}
              blocked={readOnly ? readOnlyWhy : undefined}
              onChange={(next) => void changeAbout(next)}
              onGo={isAboutChanged ? undefined : () => void does.go(known)}
            />
          </Card>
          {!how.usesRepeating && (
            <Card title="Reminder" icon="alert">
              <ReminderPart {...shared} readOnly={readOnly} />
            </Card>
          )}
          <Card title="Who has seen it" icon="history">
            <Facts
              facts={[
                { name: "Task Num", value: String(TaskNum) },
                { name: "Created", value: dayAndTime(Task.DateTimeOriginal || Task.DateTimeEntry) },
                { name: "Read", value: namesOf(readers, false, practice) },
                { name: "Unread", value: namesOf(readers, true, practice) },
              ]}
            />
            <div className={styles.line}>
              <Button
                icon="history"
                {...missing("TaskEdit")}
                onPress={() => void open(<History {...{ TaskNum, practice }} onClose={close} />)}
              >
                History
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

const namesOf = (readers: NonNullable<Data["Readers"]>, isUnread: boolean, { Userods }: Practice): string =>
  readers
    .filter((one) => one.IsUnread === isUnread)
    .map(({ UserNum }) => userName(Userods, UserNum))
    .filter(Boolean)
    .sort()
    .join(", ");
