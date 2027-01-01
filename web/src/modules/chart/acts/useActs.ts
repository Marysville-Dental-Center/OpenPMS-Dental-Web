// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done with marked rows: another status, delete, Edit All, groups of visits. Each is one request where the API has one for it.
import { ask as read } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { troubleOf } from "../../../app/problems";
import { questionOf, textOf, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import type { Lists } from "../lists";
import { isLabFee } from "../rowMenu";
import { clock, type Line } from "../rows";
import { counted, useAskingOnce, useChartSaves } from "../saves";
import { toldOf } from "../told";
import { deleteQuestion, etagsOf, outcomeText, toDelete } from "./deleting";

export type NewStatus = "C" | "EC" | "EO";
const statusWords: Readonly<Record<NewStatus, string>> = {
  C: "Set Complete",
  EC: "Set Existing Current",
  EO: "Set Existing Other",
};

const numbersOf = (lines: readonly Line[]) => lines.map(({ row }) => row.ObjectNum);

export function useActs() {
  const { screens, refused, done, readAgain } = useChartSaves();
  const saveAsking = useAskingOnce();
  const ask = useAsk();
  const statuses = useSave("changeProcedureStatuses");
  const appointments = useSave("completeAppointment");
  const tasks = useSave("finishTask");
  const removing = useSave("deleteProcedures");
  const prescriptions = useSave("deleteRxPat");
  const sheets = useSave("deleteSheet");
  const editing = useSave("updateProcedures");
  const grouping = useSave("groupProcMultiVisits");
  const ungrouping = useSave("ungroupProcMultiVisits");
  const attaching = useSave("attachProcedureLab");
  const detaching = useSave("detachProcedureLab");

  /** All or none; the answer has the procedures as they are now. `day`: the one that is chosen in Enter Treatment, for what is on no appointment. */
  const setStatus = async (
    lines: readonly Line[],
    ProcStatus: NewStatus,
    day: Day | null,
    lists: Lists,
  ): Promise<readonly Schemas["Procedure"][] | null> => {
    const body = {
      ProcNums: numbersOf(lines),
      ProcStatus,
      ...(day && { ProcDate: day }),
      Source: "Chart" as const,
      ETags: etagsOf(lines),
    };
    const { saved } = await saveAsking<"changeProcedureStatuses">(textOf(body), (Answers) =>
      statuses.save({ Body: { ...body, Answers } }, { screens: screens() }),
    );
    if (!saved.ok) {
      refused(statusWords[ProcStatus], saved.error);
      return null;
    }
    done(`${statusWords[ProcStatus]}: ${toldOf(saved.data.Items, lists)}.`, saved.data.Warnings);
    return saved.data.Items;
  };

  /** The one Set Complete of an appointment, as in the schedule. */
  const completeAppointment = async ({ row }: Line): Promise<boolean> => {
    const isYes = await ask({
      title: "Set appointment complete?",
      text: `${row.Time ? `${clock(row.Time)}. ` : ""}${row.Appointment?.ProcDescript ?? ""}`,
      yes: "Set Complete",
    });
    if (!isYes) return false;
    const Path = { AptNum: row.ObjectNum };
    try {
      const { data, etag } = await read("getAppointment", { Path });
      // What is stored is completed and charged. So it has to be what the person has looked at.
      const [shown, now] = [row.Appointment?.ProcDescript, data.ProcDescript].map((text) => text || "none");
      if (shown !== now) {
        readAgain();
        const why = "The procedures of this appointment were changed meanwhile, so it was not set complete.";
        done(`${why} Shown here: ${shown}. Now: ${now}. Please look at it, and set it complete again.`, [], true);
        return false;
      }
      const send = (Body: Operations["completeAppointment"]["Body"]) =>
        appointments.save({ Path, Body }, { etag, screens: screens() });
      let saved = await send({});
      const question = saved.ok ? undefined : questionOf(saved.error);
      if (question?.code === "completed_provider") {
        const isChanged = await ask({
          title: "One question",
          text: question.text,
          yes: "Change the provider",
          no: "Leave them as they are",
        });
        saved = await send({ ChangeCompletedProviders: isChanged });
      }
      if (!saved.ok) throw saved.error;
      done(
        `Appointment complete, with ${counted(saved.data.ProcNumsCompleted.length, "procedure")}.`,
        saved.data.Warnings,
      );
      return true;
    } catch (error) {
      refused("Set Complete", error);
      return false;
    }
  };

  const finishTask = async ({ row }: Line): Promise<boolean> => {
    const isYes = await ask({
      title: "Task done?",
      text: "The task will be marked Done and will affect all users.",
      yes: "Mark as done",
    });
    if (!isYes) return false;
    const saved = await tasks.save({ Path: { TaskNum: row.ObjectNum }, Body: {} }, { screens: screens() });
    if (!saved.ok) refused("Task", saved.error);
    else done(`Task done.${saved.data.NextTaskNum ? " The next reminder is made." : ""}`);
    return saved.ok;
  };

  /** First the procedures: when they are refused, nothing else goes. */
  const remove = async (lines: readonly Line[]): Promise<boolean> => {
    if (lines.length === 0) return false;
    if (!(await ask({ title: "Delete", text: deleteQuestion(lines.length), yes: "Delete", isDanger: true })))
      return false;
    const all = toDelete(lines);
    let deleted = 0;
    let skipped: Schemas["ProceduresDeleted"]["Skipped"] = [];
    const faults: string[] = [];
    if (all.procedures.length > 0) {
      const body = {
        ProcNums: numbersOf(all.procedures),
        Source: "Chart" as const,
        ETags: etagsOf(all.procedures),
      };
      const { saved } = await saveAsking<"deleteProcedures">(textOf(body), (Answers) =>
        removing.save({ Body: { ...body, Answers } }, { screens: screens() }),
      );
      if (!saved.ok) {
        refused("Delete", saved.error);
        return false;
      }
      deleted += saved.data.Deleted.length;
      skipped = saved.data.Skipped;
    }
    // One after the other, each by the version that it has now.
    const removeOne = async (what: string, send: () => Promise<{ ok: boolean; error?: unknown }>) => {
      try {
        const saved = await send();
        if (!saved.ok) throw saved.error;
        deleted += 1;
      } catch (error) {
        const { title, text } = troubleOf(error);
        faults.push(`${what}: ${title}. ${text}`.trim());
      }
    };
    for (const { row } of all.prescriptions)
      await removeOne(`Prescription ${row.Rx?.Drug ?? ""}`.trim(), async () => {
        const Path = { RxNum: row.ObjectNum };
        const { etag } = await read("getRxPat", { Path });
        return prescriptions.save({ Path }, { etag, screens: screens() });
      });
    for (const { row } of all.sheets)
      await removeOne(row.Sheet?.Description ?? "Sheet", async () => {
        const Path = { SheetNum: row.ObjectNum };
        const { etag } = await read("getSheet", { Path });
        return sheets.save({ Path }, { etag, screens: screens() });
      });
    const outcome = { deleted, skipped, others: all.others.length, faults };
    const isWhole = skipped.length === 0 && faults.length === 0 && all.others.length === 0;
    done(outcomeText(outcome), [], !isWhole);
    return deleted > 0;
  };

  const editAll = async (body: Operations["updateProcedures"]["Body"]): Promise<boolean> => {
    const { saved } = await saveAsking<"updateProcedures">(textOf(body), (Answers) =>
      editing.save({ Body: { ...body, Answers } }, { screens: screens() }),
    );
    if (!saved.ok) refused("Edit All", saved.error);
    else done(`Changed: ${counted(saved.data.Items.length, "procedure")}.`, saved.data.Warnings);
    return saved.ok;
  };

  const groupVisits = async (lines: readonly Line[]): Promise<boolean> => {
    const saved = await grouping.save({ Body: { ProcNums: numbersOf(lines) } }, { screens: screens() });
    if (!saved.ok) refused("Group for Multiple Visits", saved.error);
    else done(`Grouped: ${counted(lines.length, "procedure")} of several visits.`);
    return saved.ok;
  };

  /** When one would be left alone, all go. */
  const ungroupVisits = async (group: readonly Line[], taken: readonly Line[]): Promise<boolean> => {
    const all = group.length - taken.length === 1 ? group : taken;
    const saved = await ungrouping.save({ Body: { ProcNums: numbersOf(all) } }, { screens: screens() });
    if (!saved.ok) refused("Ungroup", saved.error);
    else done(all.length === group.length ? "All procedures removed from the group." : "Removed from the group.");
    return saved.ok;
  };

  /** Canada: one procedure, and the one or two lab fees that belong to it. */
  const attachLabFee = async (lines: readonly Line[], lists: Lists): Promise<void> => {
    const fees = lines.filter((line) => isLabFee(line, lists));
    const owner = lines.find((line) => !fees.includes(line));
    if (!owner || fees.length === 0) return;
    const saved = await attaching.save(
      { Path: { ProcNum: owner.row.ObjectNum }, Body: { ProcNums: numbersOf(fees) } },
      { screens: screens() },
    );
    if (!saved.ok) refused("Attach Lab Fee", saved.error);
    else done(`Attached: ${counted(fees.length, "lab fee")}.`, saved.data.Warnings);
  };
  const detachLabFee = async ({ row }: Line): Promise<void> => {
    const saved = await detaching.save({ Path: { ProcNum: row.ObjectNum } }, { screens: screens() });
    if (!saved.ok) refused("Detach Lab Fee", saved.error);
    else done("The lab fee is detached.");
  };

  return {
    attachLabFee,
    detachLabFee,
    setStatus,
    completeAppointment,
    finishTask,
    remove,
    editAll,
    groupVisits,
    ungroupVisits,
    isSaving:
      statuses.isSaving ||
      appointments.isSaving ||
      tasks.isSaving ||
      removing.isSaving ||
      prescriptions.isSaving ||
      sheets.isSaving ||
      editing.isSaving ||
      grouping.isSaving ||
      ungrouping.isSaving ||
      attaching.isSaving ||
      detaching.isSaving,
  };
}
