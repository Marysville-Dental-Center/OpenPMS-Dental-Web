// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of the page and its panels: what is asked before, what is sent, and what is said afterwards. What a save couldn't do is said
// where one is, with the words of `sending.ts`; nothing here decides what is allowed.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Answer, ApiError, ask } from "../../api/client";
import { useTell } from "../../app/notice";
import { useAsk } from "../../ui/Dialog";
import { isSaved, type Plan, type SavedRow, type Screen } from "./answers";
import {
  deletePlanQuestion,
  deleteRowQuestion,
  isPlanChanged,
  isSigned,
  newPlanBody,
  type PlanDraft,
  planSave,
  type RowDraft,
  rowBody,
  type SavedPlanDraft,
  savedPlanBody,
} from "./editing";
import {
  deleteBody,
  deleteQuestion,
  discountBody,
  feesQuestion,
  type InsuranceChoice,
  insurancesOf,
  preAuthBody,
  priorityBack,
  priorityBody,
  prioritySaid,
  savePlanBody,
  skippedLines,
} from "./requests";
import type { ProcedureRow } from "./rows";
import { type NotDone, notDone, type Outcome, screensOf, useSend, versionOf } from "./sending";

/** Nothing was changed, so nothing was sent; or the person said no. */
export type Nothing = { is: "nothing" };
const nothing: Nothing = { is: "nothing" };

/** Says what a save couldn't do. It stays until somebody closes it. */
export function useReport(): (outcome: NotDone) => void {
  const tell = useTell();
  return useCallback(
    ({ is, title, text }) => {
      if (is !== "cancelled")
        tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ").replace("..", ".") });
    },
    [tell],
  );
}

/** What is done with the procedures that are selected, or with a whole plan. */
export function useRowSaves(PatNum: number) {
  const memory = useQueryClient();
  const tell = useTell();
  const askFirst = useAsk();
  const report = useReport();
  const priorities = useSend("setTreatPlanPriorities", PatNum);
  const discounts = useSend("discountProcedures", PatNum);
  const fees = useSend("updateTreatPlanFees", PatNum);
  const deletion = useSend("deleteProcedures", PatNum);
  const savedRows = useSend("deleteProcTP", PatNum);
  const saving = useSend("saveTreatPlan", PatNum);
  const claims = useSend("createClaimsFromProcedures", PatNum);

  /** The plan as the page shows it at this moment, which the save's own answer has brought anew. */
  const planNow = (TreatPlanNum: number): Plan | undefined =>
    screensOf(memory, PatNum)
      .flatMap(({ name, inputs }) =>
        name === "getTreatPlanModule"
          ? (memory.getQueryData<Answer<Screen>>([name, inputs])?.data.TreatPlans ?? [])
          : [],
      )
      .find((plan) => plan.TreatPlanNum === TreatPlanNum && !plan.IsRowsLeftOut);

  /** Saved at once, with a way back for ten seconds. */
  const setPriority = async (
    plan: Plan,
    rows: readonly ProcedureRow[],
    Priority: number | null,
    name: string,
  ): Promise<void> => {
    const Body = priorityBody(PatNum, plan, rows, Priority);
    if (!Body) return;
    const done = await priorities.send({ Body });
    if (done.is !== "done") return report(done);
    const undo = async () => {
      for (const back of priorityBack(PatNum, plan, rows, Priority, planNow(plan.TreatPlanNum))) {
        const undone = await priorities.send({ Body: back });
        if (undone.is !== "done") return report(undone);
      }
      tell({ kind: "done", text: "The priorities are as they were." });
    };
    tell({ kind: "done", text: prioritySaid(Body, name), undo: () => void undo() });
  };

  /** `percent` as `readPercent` gives it. Whether a discount that is there is overwritten the API asks. */
  const discount = async (plan: Plan, rows: readonly ProcedureRow[], percent: string): Promise<Outcome<unknown>> => {
    const about = [plan.TreatPlanNum, rows.map((row) => row.key), percent];
    const done = await discounts.send((answers) => ({ Body: discountBody(plan, rows, percent, answers) }), { about });
    if (done.is === "done") {
      const { Warnings } = done.data;
      if (Warnings.length > 0) tell({ kind: "warning", text: Warnings.join(" ") });
      else tell({ kind: "done", text: Number(percent) === 0 ? "Discounts cleared" : `Discount of ${percent}%` });
    }
    return done;
  };

  /** `onToday`: today's estimates show first, so that what one sees is what is stored. */
  const updateFees = async (plan: Plan, onToday: () => void): Promise<void> => {
    if (!(await askFirst({ title: "Update Fees", text: feesQuestion, yes: "Update Fees" }))) return;
    onToday();
    const done = await fees.send({ Body: { PatNum, TreatPlanNum: plan.TreatPlanNum } });
    if (done.is !== "done") return report(done);
    const { Warnings } = done.data;
    tell(
      Warnings.length > 0
        ? { kind: "warning", text: Warnings.join(" ") }
        : { kind: "done", text: "Fees and estimates updated" },
    );
  };

  /** From the active plan the procedures themselves. True when something was deleted. */
  const deleteProcedures = async (plan: Plan, rows: readonly ProcedureRow[]): Promise<boolean> => {
    // As the question names them: what somebody changes while it waits is refused by its version.
    const Body = deleteBody(plan, rows);
    if (Body.ProcNums.length === 0) return false;
    if (!(await askFirst({ title: "Delete", text: deleteQuestion(rows), yes: "Delete", isDanger: true }))) return false;
    const done = await deletion.send({ Body });
    if (done.is !== "done") {
      report(done);
      return false;
    }
    const lines = skippedLines(done.data.Skipped, rows);
    const count = done.data.Deleted.length;
    if (lines.length > 0) tell({ kind: "warning", text: lines.join("\n") });
    else tell({ kind: "done", text: count === 1 ? "1 procedure deleted" : `${count} procedures deleted` });
    return count > 0;
  };

  /** A row of a saved plan is taken out of the copy. One after the other, as each has a version of its own; the first refusal ends it. */
  const deleteRows = async (
    screen: Pick<Screen, "ETags">,
    rows: readonly Pick<ProcedureRow, "key">[],
  ): Promise<boolean> => {
    const text =
      rows.length === 1
        ? deleteRowQuestion
        : `Delete these ${rows.length} rows of the saved plan? The procedures themselves stay as they are.`;
    if (rows.length === 0 || !(await askFirst({ title: "Delete", text, yes: "Delete", isDanger: true }))) return false;
    if (rows.some(({ key }) => key <= 0)) {
      report(numberless());
      return false;
    }
    for (const { key } of rows) {
      const done = await savedRows.send({ Path: { ProcTPNum: key } }, { etag: versionOf(screen, "proctps", key) });
      if (done.is !== "done") {
        report(done);
        return false;
      }
    }
    return true;
  };

  /** The number of the new plan, or what went wrong. After `plan_changed` the new amounts show, and it waits for another click. */
  const savePlan = async (
    plan: Pick<Plan, "TreatPlanNum">,
    rows: readonly ProcedureRow[],
    heading: string,
    shown?: Parameters<typeof savePlanBody>[2],
  ): Promise<Outcome<number>> => {
    const done = await saving.send(
      { Path: { TreatPlanNum: plan.TreatPlanNum }, Body: savePlanBody(rows, heading, shown) },
      { makes: "the saved plan" },
    );
    return done.is === "done" ? { ...done, data: done.data.TreatPlanNum ?? 0 } : done;
  };

  /** Which insurance a preauthorization can go to. `only`: nobody needs to be asked. */
  const insurances = async (): Promise<ReturnType<typeof insurancesOf> | NotDone> => {
    try {
      return insurancesOf((await ask("getInsPlansToChoose", { Path: { PatNum } })).data);
    } catch (error) {
      return { ...notDone(error), is: "refused" };
    }
  };

  /** `hasWords`: the API has said something about it, which shows. */
  const preAuthorize = async (
    rows: readonly Pick<ProcedureRow, "ProcNum" | "ownerNum">[],
    insurance: Pick<InsuranceChoice, "PlanNum" | "InsSubNum" | "relationship">,
  ): Promise<Outcome<{ ClaimNum: number | null; hasWords: boolean }>> => {
    const done = await claims.send((answers) => ({ Body: preAuthBody(PatNum, rows, insurance, answers) }), {
      makes: "the preauthorization",
    });
    if (done.is !== "done") return done;
    const { Claims, Messages = [], ErrorText } = done.data;
    const said = [...Messages, ErrorText].filter(Boolean);
    if (said.length > 0) tell({ kind: "warning", text: said.join("\n") });
    return { ...done, data: { ClaimNum: Claims[0]?.ClaimNum ?? null, hasWords: said.length > 0 } };
  };

  return {
    setPriority,
    discount,
    updateFees,
    deleteProcedures,
    deleteRows,
    savePlan,
    insurances,
    preAuthorize,
    isSaving: [priorities, discounts, fees, deletion, savedRows, saving, claims].some((one) => one.isSaving),
  };
}

// ---- The plans themselves ---------------------------------------------------------------------------------------------------------

export type NoteConflict = {
  is: "conflict";
  /** The note as somebody else has saved it, and the version with which one's own takes its place. */
  theirs: string;
  etag: string | null;
};

export type DraftConflict = { is: "conflict" } & Exclude<ReturnType<typeof planSave>, { conflict: null }>["conflict"];

export function usePlanSaves(PatNum: number) {
  const askFirst = useAsk();
  const updates = useSend("updateTreatPlan", PatNum);
  const edits = useSend("saveTreatPlanEdit", PatNum);
  const news = useSend("createTreatPlan", PatNum);
  const deletion = useSend("deleteTreatPlan", PatNum);
  const row = useSend("updateProcTP", PatNum);

  /**
   * The note, when one leaves its field, and before Print, Email, Sign and Save TP. Where somebody else has changed something else of the plan
   * only, both stay. Where it was the note, both stand beside each other, and one chooses.
   */
  const saveNote = async (
    TreatPlanNum: number,
    { before, text, etag }: { before: string; text: string; etag: string | null | undefined },
  ): Promise<Outcome<unknown> | Nothing | NoteConflict> => {
    if (text === before) return nothing;
    const save = (version: string | null | undefined) =>
      updates.send({ Path: { TreatPlanNum }, Body: { Note: text } }, { etag: version });
    const done = await save(etag);
    if (done.is !== "refused" || !done.isStale) return done;
    let now: Answer<Awaited<ReturnType<typeof readPlan>>["data"]>;
    try {
      now = await readPlan(TreatPlanNum);
    } catch (error) {
      return { ...notDone(error), is: "refused" };
    }
    const theirs = now.data.Note ?? "";
    if (theirs === text) return nothing;
    if (isSigned(now.data)) return notDone(signedMeanwhile());
    return theirs === before ? save(now.etag) : { is: "conflict", theirs, etag: now.etag };
  };

  /** An active or inactive plan, read once more right before. */
  const saveDraft = async (
    TreatPlanNum: number,
    opened: PlanDraft,
    draft: PlanDraft,
  ): Promise<Outcome<unknown> | Nothing | DraftConflict> => {
    if (!isPlanChanged(opened, draft)) return nothing;
    const about = [TreatPlanNum, draft];
    const again = edits.again({ about });
    if (again) return again;
    try {
      const { data: now } = await ask("getTreatPlanEdit", { Path: { PatNum }, Query: { TreatPlanNum } });
      const made = planSave(opened, draft, now);
      if (made.conflict) return { is: "conflict", ...made.conflict };
      return await edits.send({ Path: { TreatPlanNum }, Body: made.Body }, { etag: made.etag, about });
    } catch (error) {
      // Only the read throws: nothing was sent yet.
      return { ...notDone(error), is: "refused" };
    }
  };

  /** The number of the new plan. */
  const createPlan = async (draft: PlanDraft): Promise<Outcome<number>> => {
    const sending = { makes: "the new plan", about: draft };
    const make = async () => {
      const { data: now } = await ask("getTreatPlanEdit", { Path: { PatNum } });
      return news.send({ Body: newPlanBody(PatNum, draft, now) }, sending);
    };
    try {
      const done = await (news.again(sending) ?? make());
      return done.is === "done" ? { ...done, data: done.data.TreatPlanNum ?? 0 } : done;
    } catch (error) {
      return { ...notDone(error), is: "refused" };
    }
  };

  const deletePlan = async (
    plan: Pick<Plan, "TreatPlanNum" | "Heading" | "TPStatus">,
    etag: string | null | undefined,
  ): Promise<Outcome<unknown> | Nothing> => {
    if (!(await askFirst({ ...deletePlanQuestion(plan.Heading, isSaved(plan)), yes: "Delete", isDanger: true })))
      return nothing;
    const { TreatPlanNum } = plan;
    const deletes = [
      { name: "getTreatPlan", inputs: { Path: { TreatPlanNum } } },
      { name: "getTreatPlanEdit", inputs: { Path: { PatNum }, Query: { TreatPlanNum } } },
    ] as const;
    return deletion.send({ Path: { TreatPlanNum } }, { etag, deletes });
  };

  const saveSaved = async (
    { data: plan, etag }: Pick<Awaited<ReturnType<typeof readPlan>>, "data" | "etag">,
    draft: SavedPlanDraft,
  ): Promise<Outcome<unknown> | Nothing> => {
    const Body = savedPlanBody(plan, draft);
    const TreatPlanNum = plan.TreatPlanNum ?? 0;
    return Body ? updates.send({ Path: { TreatPlanNum }, Body }, { etag, about: [TreatPlanNum, Body] }) : nothing;
  };

  const saveRow = async (
    screen: Pick<Screen, "ETags">,
    stored: SavedRow,
    draft: RowDraft,
  ): Promise<Outcome<unknown> | Nothing> => {
    const Body = rowBody(stored, draft);
    const { ProcTPNum } = stored;
    if (!Body) return nothing;
    if (!ProcTPNum) return numberless();
    const etag = versionOf(screen, "proctps", ProcTPNum);
    return row.send({ Path: { ProcTPNum }, Body }, { etag, about: [ProcTPNum, Body] });
  };

  return {
    saveNote,
    saveDraft,
    createPlan,
    deletePlan,
    saveSaved,
    saveRow,
    isSaving: [updates, edits, news, deletion, row].some((one) => one.isSaving),
  };
}

const readPlan = (TreatPlanNum: number) => ask("getTreatPlan", { Path: { TreatPlanNum } });
/** A row of a saved plan that the server can't be asked about (`savedRow`). */
export const numberless = () =>
  notDone(new ApiError({ type: "", title: "No number", status: 0, code: "no_number" }, null));
const signedMeanwhile = () =>
  new ApiError({ type: "", title: "The plan is signed", status: 409, code: "plan_signed" }, null);

/**
 * Brings the plans in step, once for each opening: the API makes and orders them, and stores the estimates of the active one. Only as of today,
 * for it stores those of today. Whatever becomes of it, the page shows what the API answers. Gives back why the estimates could not be stored.
 */
export function useInStep(
  PatNum: number,
  screen: Pick<Screen, "PatNum" | "IsInStep" | "AsOf"> | undefined,
  today: string,
): string | null {
  const [problem, setProblem] = useState<{ PatNum: number; text: string } | null>(null);
  const { send } = useSend("synchronizeTreatPlans", PatNum);
  const last = useRef<number | null>(null);
  const isRead = screen?.PatNum === PatNum;
  const isDue = isRead && !screen.IsInStep && screen.AsOf === today;
  useEffect(() => {
    if (last.current === PatNum || !isRead) return;
    last.current = null;
    if (!isDue) return;
    last.current = PatNum;
    void send({ Body: { PatNum, StoreEstimates: true } }).then((done) => {
      if (done.is === "done" && done.data.EstimatesProblem) setProblem({ PatNum, text: done.data.EstimatesProblem });
    });
  }, [isRead, isDue, PatNum, send]);
  return problem?.PatNum === PatNum ? problem.text : null;
}
