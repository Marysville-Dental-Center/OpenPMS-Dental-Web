// SPDX-License-Identifier: AGPL-3.0-or-later
// The predetermination of each procedure: what the provider decided, where it is, what the payer answered, and what can be done. The words are
// those of the column Predet of the Windows app. Who wants one the API says (`PreAuthNeed`), and where it is too.
import { useQueryClient } from "@tanstack/react-query";
import type { Answer } from "../../api/client";
import type { Operations, Schemas } from "../../api/types";
import { type Day, shortDate } from "../../ui/dates";
import { toCents } from "../../ui/money";
import { isSaved, type Plan, type PlannedRow, type Predetermination } from "./answers";
import type { Lists } from "./lists";
import { dayOf } from "./plans";
import { predeterminationsOf } from "./reading";
import { type Outcome, useSend } from "./sending";
import { toothShown } from "./teeth";

type Need = PlannedRow["PreAuthNeed"];

export type PredetKind =
  | "none"
  | "candidate"
  | "yes"
  | "no"
  | "byHand"
  | "inDoubt"
  | "sent"
  | "answered"
  | "lapsed"
  | "declinedOption"
  | "unknown";

export function kindOf(need: Need, state: Predetermination | undefined): PredetKind {
  switch (state?.State) {
    case undefined:
      return need ? "candidate" : "none";
    case "Waiting":
      // Without a decision it is in a preauthorization that somebody made by hand and hasn't sent.
      return state.MayHaveBeenSent ? "inDoubt" : state.Decision === "Yes" ? "yes" : "byHand";
    case "Declined":
      return "no";
    case "Sent":
      return "sent";
    case "Answered":
      return "answered";
    case "Lapsed":
      return "lapsed";
    case "DeclinedOption":
      return need || state.Decision ? "declinedOption" : "none";
    default:
      return "unknown";
  }
}

// ---- Words ------------------------------------------------------------------------------------------------------------------------

/** What a mark is about. Which color that has is the look's. */
export type MarkKind = "wanted" | "onItsWay" | "sent" | "answered" | "lapsed" | "inDoubt";
export interface PredetMark {
  kind: MarkKind;
  text: string;
  hint: string;
}

/** 12/18. With its year where that is another one. */
function monthDay(moment: string | null, today: Day): string {
  const day = dayOf(moment);
  if (!day) return "";
  return day.slice(0, 4) === today.slice(0, 4) ? shortDate(day).split("/").slice(0, 2).join("/") : shortDate(day);
}
const on = (moment: string | null): string => (moment ? ` on ${shortDate(dayOf(moment))}` : "");

/** The sentences that say where it is. */
export function predetHint(need: Need, state: Predetermination | undefined): string {
  switch (kindOf(need, state)) {
    case "candidate":
      return need === "Carrier"
        ? "The patient's carrier lists this code for a predetermination."
        : "The practice lists this code for a predetermination.";
    case "yes":
      return "A predetermination will be sent for this procedure.";
    case "byHand":
      return "This procedure is in a preauthorization that was made by hand and is not sent yet. Send it from Insurance Claims.";
    case "inDoubt":
      return "This predetermination may have been sent: nobody knows whether it arrived. Open PMS does not send it again by itself. Ask the payer or the clearinghouse before you send it again.";
    case "no":
      return "No predetermination for this procedure.";
    case "sent":
      return `Predetermination sent${on(state?.DateSent ?? null)}${
        state?.DateExpected ? `; the answer is expected about ${shortDate(dayOf(state.DateExpected))}` : ""
      }.`;
    case "answered":
      return `The payer answered${on(state?.DateAnswered ?? null)}.`;
    case "lapsed":
      return `The payer's estimate lapsed${on(state?.DateLapses ?? null)}.`;
    case "declinedOption":
      return `The patient declined the treatment options that hold this procedure, so no predetermination is sent for it. It counts again once a saved option the patient has not declined holds it${
        state?.Decision ? ", with the provider's decision kept" : ""
      }.`;
    case "unknown":
      return `This version does not know the predetermination state ${state?.State}.`;
    case "none":
      return "";
  }
}

/** The mark at a procedure's name. Nothing for one that nobody wants, or that the provider said no to. */
export function predetMark(need: Need, state: Predetermination | undefined): PredetMark | null {
  const hint = predetHint(need, state);
  const mark = (kind: MarkKind, text: string): PredetMark => ({ kind, text, hint });
  switch (kindOf(need, state)) {
    case "candidate":
      return mark("wanted", "PreAuth");
    case "yes":
    case "byHand":
      return mark("onItsWay", "PreAuth on its way");
    case "inDoubt":
      return mark("inDoubt", "PreAuth sent?");
    case "sent":
      return mark("sent", "PreAuth sent");
    case "answered":
      return mark("answered", "PreAuth answered");
    case "lapsed":
      return mark("lapsed", "PreAuth lapsed");
    default:
      return null;
  }
}

// ---- Deciding ---------------------------------------------------------------------------------------------------------------------

export type Decision = Schemas["WorkflowPredeterminationDecision"];

/**
 * What a switch does; null where it is none any more. A lapsed one has been decided already: asking the payer again is a new preauthorization,
 * which the API doesn't make from a decision.
 */
export function decisionFor(kind: PredetKind): Decision | null {
  if (kind === "none" || kind === "candidate" || kind === "no") return "Yes";
  return kind === "yes" || kind === "byHand" || kind === "inDoubt" ? "No" : null;
}

/** For several at once: yes, unless all of them have it already. Only those that it changes are sent. */
export function decisionForAll(
  procedures: readonly { ProcNum: number; kind: PredetKind }[],
): { Decision: Decision; ProcNums: number[] } | null {
  const open = procedures.flatMap(({ ProcNum, kind }) => {
    const Decision = decisionFor(kind);
    return Decision ? [{ ProcNum, Decision }] : [];
  });
  if (open.length === 0) return null;
  const Decision = open.some((one) => one.Decision === "Yes") ? "Yes" : "No";
  return { Decision, ProcNums: open.filter((one) => one.Decision === Decision).map((one) => one.ProcNum) };
}

// ---- The panel --------------------------------------------------------------------------------------------------------------------

export interface PredetRow {
  ProcNum: number;
  kind: PredetKind;
  tooth: string;
  name: string;
  code: string;
  /** On which plan, where that isn't the one that shows, and who wants it. */
  about: readonly string[];
  hint: string;
  isOn: boolean;
  /** It is on a plan that isn't a saved one. */
  isPlanned: boolean;
  /** null: it can be switched. Otherwise why not. */
  why: string | null;
  /** "Sent 12/18", "Answered", "Lapsed 12/1" */
  badge: string;
  /** What the payer said, in cents. */
  planPays: number | null;
  patientPays: number | null;
  lapses: Day | null;
  payerNotes: string;
}
export interface PredetLists {
  /** What one can decide. First what somebody wants or has decided, then all the rest. */
  toSend: readonly PredetRow[];
  sent: readonly PredetRow[];
  answered: readonly PredetRow[];
}

const badges: Partial<Record<PredetKind, string>> = {
  yes: "On its way",
  byHand: "On its way",
  inDoubt: "Sent?",
  answered: "Answered",
  declinedOption: "Declined option",
};

export function predetLists(
  plans: readonly Plan[],
  shown: Pick<Plan, "TreatPlanNum"> | undefined,
  states: ReadonlyMap<number, Predetermination>,
  lists: Lists,
  today: Day,
): PredetLists {
  const current = plans.filter((plan) => !isSaved(plan));
  // The plan that shows comes first, so a procedure on several plans is named there.
  const inOrder = [
    ...current.filter((plan) => plan.TreatPlanNum === shown?.TreatPlanNum),
    ...current.filter((plan) => plan.TreatPlanNum !== shown?.TreatPlanNum),
  ];
  const found = new Map<number, PredetRow>();
  const add = (
    ProcNum: number,
    need: Need,
    words: Pick<PredetRow, "tooth" | "name" | "code" | "isPlanned">,
    where: string,
  ) => {
    if (found.has(ProcNum)) return;
    const state = states.get(ProcNum);
    const kind = kindOf(need, state);
    const day = kind === "sent" ? state?.DateSent : kind === "lapsed" ? state?.DateLapses : undefined;
    const said = kind === "sent" ? "Sent" : kind === "lapsed" ? "Lapsed" : (badges[kind] ?? "");
    found.set(ProcNum, {
      ProcNum,
      kind,
      ...words,
      about: [where, wanted(need, kind)].filter(Boolean),
      hint: predetHint(need, state),
      isOn: decisionFor(kind) === "No",
      why: decisionFor(kind) ? null : predetHint(need, state),
      badge: [said, day && monthDay(day, today)].filter(Boolean).join(" "),
      planPays: state?.PlanPays == null ? null : toCents(state.PlanPays),
      patientPays: state?.PatientPays == null ? null : toCents(state.PatientPays),
      lapses: dayOf(state?.DateLapses),
      payerNotes: state?.PayerNotes?.trim() ?? "",
    });
  };
  for (const plan of inOrder) {
    const where = plan.TreatPlanNum === shown?.TreatPlanNum ? "" : `on the plan ${plan.Heading || plan.TPStatus}`;
    for (const row of plan.Rows ?? []) {
      if (row.ProcNumLab) continue;
      const code = lists.code(row.CodeNum);
      const name = code?.LaymanTerm || code?.Descript || "";
      add(
        row.ProcNum,
        row.PreAuthNeed,
        { tooth: toothShown(row.ToothNum, lists.numbering), name, code: code?.ProcCode ?? "", isPlanned: true },
        where,
      );
    }
  }
  // What was asked for and is on no current plan any more: a saved plan may still have its name.
  for (const plan of plans)
    for (const row of plan.SavedRows ?? []) {
      if (!row.ProcNumOrig || !states.has(row.ProcNumOrig)) continue;
      const [name = ""] = (row.Descript ?? "").split(/\r?\n/);
      add(
        row.ProcNumOrig,
        null,
        { tooth: row.ToothNumTP ?? "", name, code: row.ProcCode ?? "", isPlanned: false },
        "on no plan now",
      );
    }
  const all = [...found.values()];
  const isOpen = (row: PredetRow) => !["sent", "answered", "lapsed"].includes(row.kind);
  const open = all.filter(isOpen);
  return {
    toSend: [...open.filter((row) => row.kind !== "none"), ...open.filter((row) => row.kind === "none")],
    sent: all.filter((row) => row.kind === "sent"),
    answered: all.filter((row) => row.kind === "answered" || row.kind === "lapsed"),
  };
}

const wanted = (need: Need, kind: PredetKind): string => {
  if (need === "Carrier") return "the carrier's list names it";
  if (need === "Practice") return "the practice's list names it";
  return kind === "none" ? "nobody asks for one" : "";
};

/** The words of the task by which a person withdraws it with the payer. Numbers and codes only. */
export const withdrawText = (row: Pick<PredetRow, "code" | "tooth">, state: Predetermination): string =>
  `Withdraw the predetermination of ${row.code}${row.tooth && ` #${row.tooth}`} with the payer${
    state.DateSent ? ` (sent ${shortDate(dayOf(state.DateSent))})` : ""
  }, then delete preauthorization #${state.ClaimNum ?? 0} in the patient's Account (the provider asked to withdraw it in the Treatment Plan module).`;

export const withdrawBody = (
  PatNum: number,
  TaskListNum: number,
  Descript: string,
): Operations["createTask"]["Body"] => ({
  TaskListNum,
  Descript,
  ObjectType: "Patient",
  KeyNum: PatNum,
});

/** The lists in which such a task can be, by their whole path; those for patients first. Lists of a day or a week, and old ones, take none. */
export function taskLists(items: Schemas["TaskListTree"]["Items"]): { value: number; text: string }[] {
  const all = new Map(items.map((one) => [one.TaskListNum, one]));
  const path = (number: number): string => {
    const names: string[] = [];
    const seen = new Set<number>();
    for (let one = all.get(number); one && !seen.has(one.TaskListNum); one = all.get(one.Parent ?? 0)) {
      seen.add(one.TaskListNum);
      names.unshift(one.Descript);
    }
    return names.join(" / ");
  };
  return items
    .filter((one) => !one.IsArchived && one.DateType === "None" && !one.IsRepeating)
    .map((one) => ({ value: one.TaskListNum, text: path(one.TaskListNum), isFirst: one.ObjectType === "Patient" }))
    .sort((one, other) => Number(other.isFirst) - Number(one.isFirst) || one.text.localeCompare(other.text))
    .map(({ value, text }) => ({ value, text }));
}

type List = Operations["listWorkflowPredeterminations"]["Answer"];

/** Decides, and puts what the API answers in the place of what was read. */
export function useDecide(PatNum: number) {
  const memory = useQueryClient();
  const { send, isSaving } = useSend("decideWorkflowPredeterminations", PatNum);
  const queryKey = ["listWorkflowPredeterminations", predeterminationsOf(PatNum)];
  const decide = async (Decision: Decision, ProcNums: readonly number[]): Promise<Outcome<unknown>> => {
    const done = await send({ Body: { PatNum, ProcNums: [...ProcNums], Decision } });
    if (done.is !== "done") {
      // It went out meanwhile, or nobody knows: what there is now shows.
      if (done.is !== "cancelled") void memory.invalidateQueries({ queryKey });
      return done;
    }
    // A read that is on its way may be from before.
    await memory.cancelQueries({ queryKey });
    const now = done.data.Items.filter((one) => one.PatNum === PatNum);
    memory.setQueryData<Answer<List>>(
      queryKey,
      (before) =>
        before && {
          ...before,
          data: {
            ...before.data,
            Items: [...before.data.Items.filter((one) => !now.some((other) => other.ProcNum === one.ProcNum)), ...now],
          },
        },
    );
    return done;
  };
  return { decide, isSaving };
}
