// SPDX-License-Identifier: AGPL-3.0-or-later
// Break, Send to Unscheduled List, Mark as ASAP, Set Complete, Delete and Copy to Pinboard: the question, the save, what follows from it,
// and the way back where there is one.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import type { Step } from "../../../app/automations/steps";
import { useAutomations } from "../../../app/automations/useAutomations";
import { isPrefOn, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { pin, unpin } from "../../../app/pins";
import { troubleOf } from "../../../app/problems";
import { type Answers, isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt, useSave } from "../../../app/saving";
import { isSameVersion } from "../../../app/version";
import type { Blocked } from "../../../ui/Button";
import { useToday } from "../../../ui/dates";
import { isShown } from "../book/selected";
import { screensOf } from "../saved";
import { type ActAnswer, type ActAsked, ActQuestion } from "./ActQuestion";
import type { ToDo } from "./asked";
import {
  type Act,
  brokenOf,
  commlogOf,
  type Kind,
  kindsCharted,
  kindsRequired,
  kindText,
  mustBreak,
  type Next,
  nextsOf,
  type Subject,
  whenText,
  whyNot,
} from "./rules";

/** The way back asks nothing again. */
const back: Answers = {
  frequency: "Yes",
  specialty: "Yes",
  prospective: "No",
  not_prospective: "No",
  provider_fee: "No",
};
const elsewhere = "This appointment was moved or changed on another computer, so nothing was done.";

export function useDoing() {
  const memory = useQueryClient();
  const tell = useTell();
  const today = useToday();
  const rights = useRights();
  const { lists, error } = useLists("Prefs", "ProcedureCodes", "Providers", "Operatories");
  const openPanel = useOpenPanel();
  const panel = useSidePanel();
  const saveAsking = useSaveAsking();
  const breaking = useSave("breakAppointment");
  const unscheduling = useSave("unscheduleAppointment");
  const completing = useSave("completeAppointment");
  const deleting = useSave("deleteAppointments");
  const marking = useSave("setAppointmentsPriority");
  const moving = useSave("moveAppointment");
  const commlogs = useSave("createCommlogs");
  const [asked, setAsked] = useState<(ActAsked & { answer: (answer: ActAnswer | null) => void }) | null>(null);
  const screens = () => screensOf(memory);
  const readAgain = () => {
    for (const { name, inputs } of screens()) void memory.invalidateQueries({ queryKey: [name, inputs], exact: true });
  };
  const automations = useAutomations({ screens, readAgain });

  const blocked = (act: Act, one: Subject): Blocked => (lists ? whyNot(act, one, rights, lists, today) : {});

  const question = (asking: ActAsked) =>
    new Promise<ActAnswer | null>((resolve) =>
      setAsked({
        ...asking,
        answer: (answer) => {
          setAsked(null);
          resolve(answer);
        },
      }),
    );
  const codesOf = (numbers: readonly number[]) =>
    numbers.flatMap((number) => lists?.ProcedureCodes.find(({ CodeNum }) => CodeNum === number)?.ProcCode ?? []);
  const aboutOf = (one: Subject) => {
    const place = lists?.Operatories.find(({ OperatoryNum }) => OperatoryNum === one.Op)?.OpName;
    return [one.name, whenText(one), place].filter(Boolean).join(", ");
  };
  const refused = (one: Subject, error: unknown, because = "") => {
    readAgain();
    if (isCancelled(error)) return;
    if (because) {
      tell({ kind: "danger", text: `${one.name} stays as it was: ${because}` });
      return;
    }
    const { title, text } = troubleOf(error);
    tell({
      kind: "danger",
      text: `${one.name}${isInDoubt(error) ? "" : " stays as it was"}: ${title}. ${text}`.trim(),
    });
  };
  const said = (text: string, warnings: readonly string[] = [], undo?: () => void) =>
    tell({
      kind: warnings.length > 0 ? "warning" : "done",
      text: [text, ...warnings].join(". "),
      ...(undo && { undo }),
    });
  /**
   * Set Complete completes, and charges, the procedures that are stored. When it was refused because they are others than one sees here, both
   * are said, as the Windows app does (AppointmentCompletion.ThrowIfProceduresChanged).
   */
  const otherProcedures = async (one: Subject, error: unknown): Promise<string> => {
    if (!(error instanceof ApiError && error.status === 412)) return "";
    const now = await read("getAppointmentEdit", { Path: { AptNum: one.AptNum }, Query: { Parts: [] } }).catch(
      () => null,
    );
    const stored = now?.data.Appointment?.ProcDescript ?? one.ProcDescript;
    if (stored === one.ProcDescript) return "";
    return `The procedures of this appointment were changed in another window or on another computer, so it was not set complete. This screen showed: ${one.ProcDescript || "none"}. The appointment has now: ${stored || "none"}. Please look at it, and set it complete again.`;
  };
  const closeIfShown = (one: Subject) => {
    if (isShown(one.AptNum)) panel.close();
  };

  /** The commlog, the adjustment and what the practice has set up, once it is broken. What was done is said before. */
  const afterBroken = async (one: Subject, hasCommlog: boolean) => {
    if (!lists) return;
    if (hasCommlog) {
      const saved = await commlogs.save({ Body: { Origin: "Appointment", Items: [commlogOf(one)] } });
      if (!saved.ok) {
        const { title, text } = troubleOf(saved.error);
        tell({ kind: "danger", text: `${one.name} is broken, but the commlog wasn't written: ${title}. ${text}` });
      }
    }
    if (isPrefOn(lists.Prefs, "BrokenApptAdjustment"))
      await openPanel("adjustment", {
        PatNum: one.PatNum,
        AdjType: Number(prefOf(lists.Prefs, "BrokenAppointmentAdjustmentType")) || undefined,
        ProvNum: one.ProvNum ?? undefined,
        ClinicNum: one.ClinicNum ?? undefined,
      });
    await automations.run(one.PatNum, [{ Trigger: "ApptBreak" }]);
  };

  const brokenIn = (answer: ActAnswer): { Broken?: Schemas["AppointmentBroken"] } =>
    answer.breaking && lists ? { Broken: brokenOf(answer.breaking, lists) } : {};
  const wordOf = (answer: ActAnswer) => {
    const kind = answer.breaking?.kind;
    return kind ? `broken (${kindText[kind].toLowerCase()})` : "broken";
  };

  const breakIt = async (one: Subject, choice: { kind?: Kind; next?: Next }) => {
    if (!lists) return;
    const kinds = kindsCharted(lists.Prefs);
    const answer = await question({
      one,
      title: kinds.length > 0 ? "Break this appointment" : "Break appointment?",
      about: aboutOf(one),
      yes: "Break",
      kinds,
      kind: choice.kind,
      // Without missed and canceled it only says that it was broken.
      ...(kinds.length > 0 && { nexts: nextsOf(one, blocked), next: choice.next }),
      hasCommlog: isPrefOn(lists.Prefs, "BrokenApptCommLog"),
    });
    if (!answer) return;
    const { next } = answer;
    const isDeleted = next === "Delete";
    const given: Answers = isDeleted ? { recall_unscheduled: "Yes" } : {};
    const { saved } = await saveAsking<"breakAppointment">((more) =>
      breaking.save(
        {
          Path: { AptNum: one.AptNum },
          Body: { ...brokenIn(answer), Then: isDeleted ? "Unscheduled" : next, Answers: { ...given, ...more } },
        },
        { etag: one.ETag, screens: screens() },
      ),
    );
    if (!saved.ok) {
      refused(one, saved.error);
      return;
    }
    const { Placement, Warnings } = saved.data;
    const where =
      Placement === "Deleted"
        ? ", and deleted"
        : Placement === "Unscheduled"
          ? ", now on the Unscheduled List"
          : next === "Pinboard"
            ? ", now on the pinboard"
            : "";
    if (Placement === "Deleted") {
      unpin(one.AptNum);
      closeIfShown(one);
    } else if (next === "Pinboard") pin(one.AptNum);
    said(`${one.name}: ${wordOf(answer)}${where}`, Warnings);
    await afterBroken(one, answer.hasCommlog);
  };

  const unschedule = async (one: Subject) => {
    if (!lists) return;
    const isBroken = mustBreak(one, lists.Prefs);
    const answer = await question({
      one,
      title: "Send Appointment to Unscheduled List?",
      about: aboutOf(one),
      yes: "Send",
      kinds: isBroken ? kindsRequired(lists.Prefs) : [],
      hasCommlog: isBroken && isPrefOn(lists.Prefs, "BrokenApptCommLog"),
    });
    if (!answer) return;
    const Path = { AptNum: one.AptNum };
    const { saved } = await saveAsking<"unscheduleAppointment">((Answers) =>
      unscheduling.save({ Path, Body: { ...brokenIn(answer), Answers } }, { etag: one.ETag, screens: screens() }),
    );
    if (!saved.ok) {
      refused(one, saved.error);
      return;
    }
    const { Placement, Warnings } = saved.data;
    const isGone = Placement === "Deleted";
    if (isGone) {
      unpin(one.AptNum);
      closeIfShown(one);
    }
    const { AptDateTime, Op } = one;
    const undo = async () => {
      try {
        const now = (await read("getAppointmentEdit", { Path })).data.Appointment;
        // Somebody else has given it another time meanwhile.
        if (now?.AptStatus !== "UnschedList" || !AptDateTime || !Op) {
          tell({ kind: "warning", text: `${one.name}: ${elsewhere}` });
          return;
        }
        const Body: Operations["moveAppointment"]["Body"] = { AptDateTime, Op, Source: "Schedule", Answers: back };
        const again = await moving.save({ Path, Body }, { etag: now.ETag, screens: screens() });
        if (again.ok) said(`${one.name}: back at ${whenText(one)}`, again.data.Warnings);
        else refused(one, again.error);
      } catch (error) {
        refused(one, error);
      }
    };
    said(
      `${one.name}: ${isGone ? "deleted" : "on the Unscheduled List"}`,
      Warnings,
      // What was charged for a broken one doesn't go away by putting it back.
      !isGone && !answer.breaking && one.AptStatus === "Scheduled" ? () => void undo() : undefined,
    );
    if (answer.breaking) await afterBroken(one, answer.hasCommlog);
  };

  const mark = async (one: Subject, Priority: Schemas["ApptPriority"]) => {
    const send = (to: Schemas["ApptPriority"]) =>
      marking.save({ Body: { AptNums: [one.AptNum], Priority: to, Source: "Schedule" } }, { screens: screens() });
    const saved = await send(Priority);
    if (!saved.ok) {
      refused(one, saved.error);
      return;
    }
    const words = (to: Schemas["ApptPriority"]) => (to === "ASAP" ? "on the ASAP list" : "not on the ASAP list");
    const undo = async () => {
      const again = await send(one.Priority);
      if (again.ok) said(`${one.name}: ${words(one.Priority)}`);
      else refused(one, again.error);
    };
    said(`${one.name}: ${words(Priority)}`, [], () => void undo());
  };

  const complete = async (one: Subject) => {
    if (!lists) return;
    const { saved } = await saveAsking<"completeAppointment">(({ completed_provider }) =>
      completing.save(
        {
          Path: { AptNum: one.AptNum },
          Body: completed_provider ? { ChangeCompletedProviders: completed_provider === "Yes" } : {},
        },
        { etag: one.ETag, screens: screens() },
      ),
    );
    if (!saved.ok) {
      const others = await otherProcedures(one, saved.error);
      refused(one, saved.error, others);
      return;
    }
    const { Appointment, Procedures, Warnings } = saved.data;
    const isNote = one.AptStatus === "PtNote";
    said(`${one.name}: ${isNote ? "patient note completed" : "complete"}`, Warnings);
    const steps: Step[] = [];
    if (one.AptStatus !== "Complete" && Appointment.AptStatus === "Complete") steps.push({ Trigger: "ApptComplete" });
    if (!isNote)
      steps.push({
        Trigger: "ProcedureComplete",
        ProcCodes: codesOf(Procedures.flatMap(({ CodeNum }) => CodeNum ?? [])),
        ProcNums: Procedures.flatMap(({ ProcNum }) => ProcNum ?? []),
      });
    await automations.run(one.PatNum, steps);
  };

  const remove = async (one: Subject) => {
    if (!lists) return;
    const isNote = one.AptStatus.startsWith("PtNote");
    const isBroken = mustBreak(one, lists.Prefs);
    const answer = await question({
      one,
      title: isNote ? "Delete Patient Note?" : "Delete Appointment?",
      about: aboutOf(one),
      yes: "Delete",
      isDanger: true,
      kinds: isBroken ? kindsRequired(lists.Prefs) : [],
      hasCommlog: isBroken && isPrefOn(lists.Prefs, "BrokenApptCommLog"),
      note: one.Note,
    });
    if (!answer) return;
    try {
      // The deletion itself asks for no version, as it can be for many at once.
      const { data } = await read("getAppointmentEdit", { Path: { AptNum: one.AptNum } });
      if (data.Appointment && !isSameVersion(data.Appointment.ETag, one.ETag)) {
        readAgain();
        tell({ kind: "warning", text: `${one.name}: ${elsewhere}` });
        return;
      }
    } catch (error) {
      refused(one, error);
      return;
    }
    const saved = await deleting.save(
      {
        Body: {
          AptNums: [one.AptNum],
          Source: "Schedule",
          SaveNotesInCommlog: answer.keepsNote,
          ...brokenIn(answer),
        },
      },
      // Its own window has nothing to show any more.
      { screens: screens().filter(({ name }) => name !== "getAppointmentEdit") },
    );
    if (!saved.ok) {
      refused(one, saved.error);
      return;
    }
    unpin(one.AptNum);
    closeIfShown(one);
    said(`${one.name}: ${isNote ? "patient note" : "appointment"} deleted`);
    if (answer.breaking) await afterBroken(one, answer.hasCommlog);
  };

  /** It stays where it is until it gets its new place, unless the practice wants it broken first. */
  const copyToPinboard = async (one: Subject) => {
    if (!lists) return;
    if (mustBreak(one, lists.Prefs)) {
      const answer = await question({
        one,
        title: "Break this appointment",
        about: aboutOf(one),
        yes: "Break",
        kinds: kindsRequired(lists.Prefs),
        hasCommlog: isPrefOn(lists.Prefs, "BrokenApptCommLog"),
      });
      if (!answer) return;
      const { saved } = await saveAsking<"breakAppointment">((Answers) =>
        breaking.save(
          { Path: { AptNum: one.AptNum }, Body: { ...brokenIn(answer), Then: "Pinboard", Answers } },
          { etag: one.ETag, screens: screens() },
        ),
      );
      if (!saved.ok) {
        refused(one, saved.error);
        return;
      }
      pin(one.AptNum);
      said(`${one.name}: ${wordOf(answer)}, now on the pinboard`, saved.data.Warnings);
      await afterBroken(one, answer.hasCommlog);
      return;
    }
    pin(one.AptNum);
    said(`${one.name}: on the pinboard`, [], () => unpin(one.AptNum));
  };

  const run = (wanted: ToDo): Promise<void> => {
    const { one } = wanted;
    switch (wanted.act) {
      case "break":
        return breakIt(one, wanted);
      case "asap":
        return mark(one, wanted.to);
      case "unschedule":
        return unschedule(one);
      case "complete":
        return complete(one);
      case "delete":
        return remove(one);
      case "pin":
        return copyToPinboard(one);
      case "wasBroken":
        return afterBroken(one, wanted.hasCommlog);
      case "wasScheduled":
        return automations.run(one.PatNum, [{ Trigger: "ProcSchedule", ProcCodes: codesOf(one.CodeNums) }]);
    }
  };

  return {
    /** Once the lists are there. */
    run: lists && run,
    error,
    dialogs: (
      <>
        {asked && lists && <ActQuestion asked={asked} lists={lists} onAnswer={asked.answer} />}
        {automations.dialog}
      </>
    ),
  };
}
