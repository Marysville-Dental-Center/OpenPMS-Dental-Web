// SPDX-License-Identifier: AGPL-3.0-or-later
// Adds the procedures of Add Procs in one save: all of them or none. Where the practice's auto codes know a better code, the API asks, and
// the same goes out again with the answer.
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { Operations, Schemas } from "../../api/types";
import { readAgain } from "../../app/data";
import { useTell } from "../../app/notice";
import type { Entry, Picked, PickProblem } from "../../app/picking/server";
import { namedBeside } from "../../app/recordNames";
import { isInDoubt, useSave } from "../../app/saving";
import { useChoose } from "../../ui/Dialog";
import { rowsRefused } from "./adding";
import type { Lists } from "./lists";
import { type NotDone, notDone, screensOf } from "./sending";

type Body = Operations["createProcedures"]["Body"];
/** With the feature `ProcedurePicks` the answer names the priorities that were made for it. */
type Written = Schemas["ProceduresWritten"] & { PrioritiesAdded?: readonly unknown[] };

export type Added = { is: "added" } | { is: "not"; rows: ReadonlyMap<number, string>; trouble: NotDone | null };

export function useAdding(PatNum: number, lists: Lists) {
  const memory = useQueryClient();
  const tell = useTell();
  const choose = useChoose();
  const { save } = useSave("createProcedures", { record: "the treatment" });
  const isBusy = useRef(false);
  const [isAdding, setAdding] = useState(false);

  const send = async (
    Picks: readonly Picked[],
    of: readonly number[],
    { Priority, TreatPlanNum }: { Priority: number | null; TreatPlanNum: number | null },
  ): Promise<Added> => {
    let Entries: readonly Entry[] | undefined;
    for (;;) {
      const body = {
        PatNum,
        Source: "TreatmentPlan",
        // Without a plan the API makes the active one.
        ...(TreatPlanNum !== null && { TreatPlanNums: [TreatPlanNum] }),
        Picks,
        Common: { ProcStatus: "TP", Priority },
        ...(Entries && { Entries }),
      };
      const screens = screensOf(memory, PatNum);
      const saved = await save({ Body: body as unknown as Body }, { screens });
      if (saved.ok) {
        const { Items, Warnings, PrioritiesAdded = [] } = saved.data as Written;
        const words = Items.length === 1 ? "1 procedure added" : `${Items.length} procedures added`;
        const more = [
          ...Warnings,
          ...(PrioritiesAdded.length > 0 ? ["Priorities were added to the practice's list for the visits."] : []),
        ];
        tell({ kind: more.length > 0 ? "warning" : "done", text: [words, ...more].join("\n") });
        return { is: "added" };
      }
      const { error } = saved;
      const nobody: ReadonlyMap<number, string> = new Map();
      // Somebody has left the question whether to send it again (app/doubt).
      if (isInDoubt(error)) {
        readAgain(memory, ...screens.map((one) => [one.name, one.inputs]));
        return { is: "not", rows: nobody, trouble: notDone(error, "what you added") };
      }
      const problem = error instanceof ApiError ? (error.problem as PickProblem) : null;
      const at = problem?.Entry;
      const isAsked = problem?.code === "question" && problem.question?.code === "auto_code";
      if (problem?.Entries && isAsked && typeof at === "number") {
        const better = lists.code(problem.CodeNum ?? 0);
        const answer = await choose({
          title: "Change Code?",
          text: namedBeside(problem, problem.question?.text),
          choices: [
            { value: "Yes", label: better ? `Yes, ${better.ProcCode}` : "Yes" },
            ...(lists.needsAutoCode ? [] : [{ value: "No", label: "No" }]),
          ],
          usual: "Yes",
        });
        // Nothing is entered as long as it isn't answered. Where the practice leaves no choice, it is said what one can do.
        if (answer !== "Yes" && answer !== "No") {
          const own = lists.code(problem.Entries[at]?.CodeNum ?? 0)?.ProcCode;
          const text = `The practice requires the recommended code${own ? ` in place of ${own}` : ""}. Take it, or remove that row and add the others.`;
          const why: NotDone = {
            ...notDone(error),
            is: "refused",
            title: "Nothing was added",
            text,
            request: undefined,
          };
          return { is: "not", rows: nobody, trouble: lists.needsAutoCode ? why : null };
        }
        Entries = problem.Entries.map((entry, place) => (place === at ? { ...entry, AutoCode: answer } : entry));
        continue;
      }
      const rows = problem ? rowsRefused(problem, of) : nobody;
      return { is: "not", rows, trouble: rows.size > 0 ? null : notDone(error) };
    }
  };
  const add = async (...given: Parameters<typeof send>): Promise<Added | null> => {
    if (isBusy.current) return null;
    isBusy.current = true;
    setAdding(true);
    try {
      return await send(...given);
    } finally {
      isBusy.current = false;
      setAdding(false);
    }
  };
  return { add, isAdding };
}
