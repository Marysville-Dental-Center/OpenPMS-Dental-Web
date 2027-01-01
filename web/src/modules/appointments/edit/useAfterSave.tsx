// SPDX-License-Identifier: AGPL-3.0-or-later
// What is said after the save of an appointment, and what the practice has set up to happen by itself then.
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Step } from "../../../app/automations/steps";
import { useAutomations } from "../../../app/automations/useAutomations";
import { useTell } from "../../../app/notice";
import { screensOf } from "../saved";
import { type Draft, type EditLists, numbersIn, type Window } from "./draft";
import type { Placed } from "./useEdit";

const placements: Partial<Record<Placed["Placement"], string>> = {
  Shortened:
    "Appointment is too long and would overlap another appointment or blockout. Automatically shortened to fit.",
  Unscheduled: "It could not stay at this time and is on the Unscheduled List.",
  Deleted: "It was deleted instead.",
};
export const placedText = ({ Placement, PlacementReason }: Placed): string =>
  Placement === "Kept"
    ? PlacementReason === "StartTaken"
      ? "Another appointment begins at the same time."
      : ""
    : (placements[Placement] ?? "");

/** The procedures that the save put on it, for an automation about what is scheduled. */
export function stepsAfter(
  placed: Placed,
  mine: Draft,
  before: Draft,
  procedures: Window["Procedures"],
  lists: Pick<EditLists, "ProcedureCodes">,
  isNew: boolean,
): readonly Step[] {
  const codesOf = (numbers: Iterable<number>) => [
    ...new Set(
      [...numbers].flatMap((number) => {
        const CodeNum = procedures.find((one) => one.ProcNum === number)?.CodeNum;
        return lists.ProcedureCodes.find((one) => one.CodeNum === CodeNum)?.ProcCode ?? [];
      }),
    ),
  ];
  const old = numbersIn(before.procedures);
  const added = [...numbersIn(mine.procedures)].filter((number) => !old.has(number));
  const status = placed.Appointment?.AptStatus;
  return [
    ...(isNew && mine.IsNewPatient ? [{ Trigger: "ApptNewPatCreate" as const }] : []),
    ...(isNew ? [{ Trigger: "ApptCreate" as const }] : []),
    ...(placed.ProcNumsCompleted.length > 0 && status === "Complete"
      ? [{ Trigger: "ProcedureComplete" as const, ProcCodes: codesOf(placed.ProcNumsCompleted) }]
      : []),
    ...(status === "Scheduled" && added.length > 0
      ? [{ Trigger: "ProcSchedule" as const, ProcCodes: codesOf(added) }]
      : []),
  ];
}

export function useAfterSave(): {
  after: (name: string, placed: Placed, PatNum: number, steps: readonly Step[], isNew: boolean) => void;
  dialog: ReactNode;
} {
  const memory = useQueryClient();
  const tell = useTell();
  const automations = useAutomations({
    screens: () => screensOf(memory),
    readAgain: () => {
      for (const { name, inputs } of screensOf(memory))
        void memory.invalidateQueries({ queryKey: [name, inputs], exact: true });
    },
  });
  return {
    after: (name, placed, PatNum, steps, isNew) => {
      const text = placedText(placed);
      const said = [`${name}: ${isNew ? "the appointment is made" : "saved"}`, text, ...placed.Warnings].filter(
        Boolean,
      );
      tell({
        kind: text || placed.Warnings.length > 0 ? "warning" : "done",
        text: said.map((one) => one.replace(/\.$/, "")).join(". "),
      });
      if (steps.length > 0) void automations.run(PatNum, steps);
    },
    dialog: automations.dialog,
  };
}
