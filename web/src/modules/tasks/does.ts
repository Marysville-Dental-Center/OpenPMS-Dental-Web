// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done to a task from its row, its panel or its page: one save each, and a word about it.
import { useRouter } from "@tanstack/react-router";
import type { Operations } from "../../api/types";
import { useMayOpen } from "../../app/mayOpen";
import { useTell } from "../../app/notice";
import { usePatient } from "../../app/patient";
import { addressFor, openingOf } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { type Saved, type Screen, useSave } from "../../app/saving";
import { useAsk } from "../../ui/Dialog";
import type { Task, TaskRow } from "./answers";
import { codeOf } from "./reading";
import { dayOf } from "./times";

/** What can be told apart by its number and version: a row, or the task of a panel. */
export type Known = Pick<TaskRow, "Task" | "TaskETag" | "About">;

const linked =
  "This task has linked document(s). The task attachments have been deleted and the documents can be deleted via the imaging module, if desired.";

/** A mark that is taken away already, or that isn't ours to take: nothing has gone wrong. */
const nothingToDo: ReadonlySet<string> = new Set(["future_reminder", "others_inbox"]);

/** `screens`: what shows the task now, and shall be right after the save. */
export function useDoes(screens: readonly Screen[]) {
  const tell = useTell();
  const ask = useAsk();
  const router = useRouter();
  const { select } = usePatient();
  const mayOpen = useMayOpen();
  const update = useSave("updateTask");
  const markRead = useSave("markTaskRead");
  const erase = useSave("deleteTask");
  const note = useSave("createTaskNote");

  /** Says what went wrong. True when it went well. */
  const isGood = <N extends keyof Operations>(saved: Saved<N>, done?: { text: string; undo?: () => void }): boolean => {
    if (saved.ok) {
      if (done) tell({ kind: "done", ...done });
      return true;
    }
    const { title, text } = troubleOf(saved.error);
    tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
    return false;
  };
  const change = (
    { Task: { TaskNum = 0 }, TaskETag }: Pick<Known, "Task" | "TaskETag">,
    Body: Operations["updateTask"]["Body"],
  ) => update.save({ Path: { TaskNum }, Body }, { etag: TaskETag, screens });

  const setDone = async (one: Known, isDone: boolean): Promise<boolean> => {
    const saved = await change(one, { TaskStatus: isDone ? "Done" : "Viewed" });
    if (!saved.ok || !isDone) return isGood(saved);
    const { data, etag } = saved;
    // Of a reminder that comes again the next one is there by now. That isn't taken back.
    const undo = () =>
      void change({ Task: one.Task, TaskETag: etag ?? "" }, { TaskStatus: "Viewed" }).then((back) => isGood(back));
    return isGood(saved, { text: "Done. It is done for all users.", ...(etag && !data.NextTaskNum && { undo }) });
  };

  const go = async ({ Task, About }: Pick<Known, "Task" | "About">): Promise<void> => {
    const PatNum = About?.PatNum ?? (Task.ObjectType === "Patient" ? Task.KeyNum : null);
    if (!PatNum) {
      const what = Task.ObjectType === "Appointment" ? "Appointment" : "Patient";
      tell({ kind: "warning", text: `${what} has been deleted or is not available.` });
      return;
    }
    if (!(await mayOpen(PatNum))) return;
    await select(PatNum);
    const appointment = About?.Appointment;
    const isInBook = appointment?.AptDateTime && !["UnschedList", "Planned"].includes(appointment.AptStatus);
    const address = isInBook
      ? `/appointments/book?date=${dayOf(appointment.AptDateTime)}`
      : appointment
        ? addressFor("patient-appointments", "", PatNum)
        : openingOf(PatNum);
    router.history.push(address ?? openingOf(PatNum));
  };

  return {
    isSaving: update.isSaving || markRead.isSaving || erase.isSaving || note.isSaving,
    isGood,
    change,
    setDone,
    go,
    setPriority: async (one: Known, PriorityDefNum: number) => isGood(await change(one, { PriorityDefNum })),
    /** Into one's own inbox, without telling anybody. */
    toMe: async (one: Known, inbox: number) =>
      isGood(await change(one, { TaskListNum: inbox, Reason: "SentToMe" }), { text: "It is in your inbox now." }),
    /** Takes it, goes to the patient, and writes down that one has called. */
    toMeAndGo: async (one: Known, inbox: number) => {
      if (!isGood(await change(one, { TaskListNum: inbox, Reason: "SentToMe" }))) return;
      const { TaskNum = 0 } = one.Task;
      isGood(await note.save({ Body: { TaskNum, Note: "Returned call. ", Reason: "ReturnedCall" } }, { screens }));
      await go(one);
    },
    markRead: async ({ TaskNum = 0 }: Task, Only?: "Mark" | "Status") => {
      const saved = await markRead.save({ Path: { TaskNum }, Body: Only ? { Only } : {} }, { screens });
      if (!saved.ok && nothingToDo.has(codeOf(saved.error))) return true;
      return isGood(saved);
    },
    remove: async (
      { Task: { TaskNum = 0 }, TaskETag }: Known,
      { hasDocuments, hasNotesChanged = false }: { hasDocuments: boolean; hasNotesChanged?: boolean },
    ): Promise<boolean> => {
      const isSure = await ask({
        title: "Delete this task?",
        text: "It goes with its notes, for all users. Its history stays.",
        yes: "Delete",
        isDanger: true,
      });
      if (!isSure) return false;
      const saved = await erase.save(
        { Path: { TaskNum }, ...(hasNotesChanged && { Query: { NotesChanged: true } }) },
        { etag: TaskETag, screens },
      );
      return isGood(saved, { text: hasDocuments ? linked : "The task is deleted." });
    },
  };
}
export type Does = ReturnType<typeof useDoes>;
