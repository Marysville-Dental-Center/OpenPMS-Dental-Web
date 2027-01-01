// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves another place or another length, asks what has to be asked, and offers the way back.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Operations } from "../../../api/types";
import { useTimeAt } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { type Answers, isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt, useSave } from "../../../app/saving";
import { blockedText } from "../../../ui/Button";
import { type Day, timeText, weekDay } from "../../../ui/dates";
import {
  type Appointment,
  type Block,
  type BookLists,
  isNote,
  lengthOf,
  minutesOf,
  type Patient,
} from "../book/answers";
import { nameIn } from "../book/facts";
import { dayOf, type Held, type Kind } from "../book/useHold";
import { screensOf, versionAfter } from "../saved";
import { type Choice, type MoveAsked, MoveQuestion } from "./MoveQuestion";
import { atTime, broughtBy, isWhereItWas, longest, patternOfLength } from "./rules";

type MoveBody = Operations["moveAppointment"]["Body"];

/** Going back asks nothing again, and changes nothing but the place: what was a question on the way there is answered so. */
const back: Answers = {
  frequency: "Yes",
  specialty: "Yes",
  prospective: "No",
  not_prospective: "No",
  reset_confirmation: "No",
  provider_fee: "No",
};
/** What was changed with these isn't put right by moving it back. */
const lasting = ["prospective", "not_prospective", "provider_fee"] as const;

const elsewhere =
  "This appointment was moved or changed on another computer, so nothing was done. The schedule now shows where it is.";

export interface MoverOptions {
  appointments: readonly Appointment[];
  patients: ReadonlyMap<number, Patient>;
  blocks: readonly Block[];
  lists: BookLists;
  step: number;
}

export function useMover({ appointments, patients, blocks, lists, step }: MoverOptions) {
  const memory = useQueryClient();
  const tell = useTell();
  const { missing, may } = useRights();
  const timeAt = useTimeAt();
  const saveAsking = useSaveAsking();
  const { save: saveMove } = useSave("moveAppointment");
  const { save: saveLength } = useSave("resizeAppointment");
  const [asked, setAsked] = useState<(MoveAsked & { answer: (choice: Choice | null) => void }) | null>(null);

  const nameOf = (one: Appointment) => nameIn(patients.get(one.PatNum ?? 0));
  const refused = (name: string, error: unknown) => {
    // The schedule shows what is true now.
    for (const { name: operation, inputs } of screensOf(memory))
      void memory.invalidateQueries({ queryKey: [operation, inputs], exact: true });
    if (isCancelled(error)) return;
    const { title, text } = troubleOf(error);
    tell({ kind: "danger", text: `${name}${isInDoubt(error) ? "" : " stays as it was"}: ${title}. ${text}`.trim() });
  };

  const whyNot = (one: Appointment, kind: Kind): string | null => {
    const needed = [
      missing(kind === "move" ? "AppointmentMove" : "AppointmentResize"),
      ...(kind === "move" && one.AptStatus === "Complete" ? [missing("AppointmentCompleteEdit")] : []),
    ].find((each) => each.needs || each.why);
    if (needed) return blockedText(needed) ?? null;
    if (kind === "move" && patients.get(one.PatNum ?? 0)?.IsSchedulingRestricted)
      return "Not allowed due to patient restriction: Appointment Scheduling.";
    return null;
  };

  const askMove = (question: MoveAsked) =>
    new Promise<Choice | null>((resolve) => {
      const answer = (choice: Choice | null) => {
        setAsked(null);
        resolve(choice);
      };
      setAsked({ ...question, answer });
    });

  const move = async (before: Appointment, operatory: BookLists["Operatories"][number], day: Day, start: number) => {
    const name = nameOf(before);
    const isOther = day !== dayOf(before);
    // The day is said only where it is another one.
    const placeOf = (minutes: number, op: string, of: Day) =>
      `${isOther ? `${weekDay(of)}, ` : ""}${timeText(minutes)}, ${op}`;
    const wasIn = lists.Operatories.find((one) => one.OperatoryNum === before.Op)?.OpName ?? "";
    const was = placeOf(minutesOf(before.AptDateTime), wasIn, dayOf(before));
    const to = placeOf(start, operatory.OpName, day);
    const brings = broughtBy(
      before,
      patients.get(before.PatNum ?? 0),
      { operatory, start },
      blocks.filter((one) => one.SchedDate === day),
      lists,
    );
    const choice: Choice | null = isNote(before)
      ? { hasArrival: false, hasProviders: false }
      : await askMove({
          appointment: before,
          name,
          from: was,
          to,
          brings,
          mayChangeLength: may("AppointmentResize") && !before.TimeLocked,
        });
    if (!choice) return;

    const { arrival, providers } = brings;
    const time = before.AptDateTime ?? "";
    // Another day may be another distance from Greenwich.
    const at = (minutes: number) => (isOther ? timeAt(day, minutes) : atTime(time, minutes));
    const body: MoveBody = { AptDateTime: at(start), Op: operatory.OperatoryNum, Source: "Schedule" };
    // What goes back is exactly what is changed here.
    const old: MoveBody = { AptDateTime: time, Op: before.Op ?? 0, Source: "Schedule" };
    if (choice.hasProviders && providers?.ProvNum !== undefined) {
      body.ProvNum = providers.ProvNum;
      old.ProvNum = before.ProvNum;
    }
    if (choice.hasProviders && providers?.ProvHyg !== undefined) {
      // 0 takes the hygienist off; null would leave them.
      body.ProvHyg = providers.ProvHyg ?? 0;
      old.ProvHyg = before.ProvHyg ?? 0;
    }
    if (choice.Pattern) {
      body.Pattern = choice.Pattern;
      old.Pattern = before.Pattern;
    }
    if (choice.hasArrival && arrival) {
      body.DateTimeAskedToArrive = arrival.time === null ? null : at(arrival.time);
      old.DateTimeAskedToArrive = before.DateTimeAskedToArrive;
    }
    const Path = { AptNum: before.AptNum };
    const { saved, answers } = await saveAsking<"moveAppointment">((given) =>
      saveMove({ Path, Body: { ...body, Answers: given } }, { etag: before.ETag, screens: screensOf(memory) }),
    );
    if (!saved.ok) {
      refused(name, saved.error);
      return;
    }
    const after = saved.data.Appointment;
    const version = versionAfter(memory, after);
    const canUndo =
      version !== null &&
      after?.AptStatus === before.AptStatus &&
      after.Confirmed === before.Confirmed &&
      old.ProvNum !== null &&
      !lasting.some((code) => answers[code] === "Yes");
    const undo = async () => {
      const again = await saveMove(
        { Path, Body: { ...old, Answers: back } },
        { etag: version, screens: screensOf(memory) },
      );
      if (again.ok) tell({ kind: "done", text: `${name}: back at ${was}` });
      else refused(name, again.error);
    };
    const { Warnings } = saved.data;
    tell({
      kind: Warnings.length > 0 ? "warning" : "done",
      text: [`${name}: ${to}`, ...Warnings].join(". "),
      ...(canUndo && { undo: () => void undo() }),
    });
  };

  const resize = async (before: Appointment, minutes: number) => {
    const name = nameOf(before);
    const send = (Pattern: string, etag: string) =>
      saveLength({ Path: { AptNum: before.AptNum }, Body: { Pattern } }, { etag, screens: screensOf(memory) });
    const saved = await send(patternOfLength(before.Pattern, minutes, step), before.ETag);
    if (!saved.ok) {
      refused(name, saved.error);
      return;
    }
    const version = versionAfter(memory, saved.data);
    const length = lengthOf({ Pattern: saved.data.Pattern ?? "" });
    const undo = async (etag: string) => {
      const again = await send(before.Pattern, etag);
      if (again.ok) tell({ kind: "done", text: `${name}: ${lengthOf(before)} minutes again` });
      else refused(name, again.error);
    };
    tell({
      kind: "done",
      text: `${name}: ${length} minutes${length < minutes ? ", as far as there is room" : ""}`,
      // An old one may be longer than the program allows today.
      ...(version && lengthOf(before) <= longest && { undo: () => void undo(version) }),
    });
  };

  const onDrop = async (held: Held): Promise<void> => {
    const now = appointments.find((one) => one.AptNum === held.appointment.AptNum);
    if (!isWhereItWas(now, held.appointment)) {
      tell({ kind: "warning", text: elsewhere });
      return;
    }
    if (now.AptStatus === "Complete" && held.day !== dayOf(now)) {
      tell({ kind: "warning", text: "Not allowed to move completed appointments to a different day." });
      return;
    }
    const operatory = lists.Operatories.find((one) => one.OperatoryNum === held.operatory);
    if (held.kind === "length") await resize(now, held.length);
    else if (operatory) await move(now, operatory, held.day, held.start);
  };

  return {
    whyNot,
    onDrop,
    onRefused: (text: string) => tell({ kind: "warning", text }),
    question: asked && <MoveQuestion asked={asked} lists={lists} step={step} onAnswer={asked.answer} />,
  };
}
