// SPDX-License-Identifier: AGPL-3.0-or-later
// Every save of this page and its panels goes this way: with the page's screen, which comes anew with the answer, and with words for what
// became of it. A save whose answer was lost is never sent again by the page.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import { troubleOf } from "../../app/problems";
import { type Answers, isCancelled, useSaveAsking } from "../../app/questions";
import { isInDoubt, type Saved, type SaveOptions, type Screen, useSave } from "../../app/saving";

type Name = keyof Operations;
type Inputs<N extends Name> = Omit<Operations[N], "Answer">;

export interface NotDone {
  /**
   * `refused`: nothing was saved. `inDoubt`: nobody knows. `cancelled`: the person said no to a question, and there is nothing to say about it.
   */
  is: "refused" | "inDoubt" | "cancelled";
  /** The API's word for it, where the page does something else with it than to show it. */
  code: string;
  /** Somebody else has changed the record since it was read. */
  isStale: boolean;
  title: string;
  text: string;
  request: string | undefined;
}
export type Outcome<T> = { is: "done"; data: T; etag: string | null } | NotDone;

/** Refusals that say more in the words of this page than in the API's. */
const words: Readonly<Record<string, readonly [title: string, text: string]>> = {
  plan_signed: ["The plan is signed", "Nothing is saved. Clear the signature first."],
  plan_changed: [
    "The amounts have changed",
    "Nothing is saved. The amounts that show now are the new ones. Look at them, then save again.",
  ],
  signature_changed: [
    "Someone else signed or changed this plan just now",
    "Nothing is signed. Look at the plan as it is now, then sign again.",
  ],
  active_plan: ["The active plan can't be deleted", "Make another plan active first."],
  unassigned_plan: ["This plan is only for procedures on no other plan", "It can't be renamed or deleted."],
  saved_plan: ["A saved plan is a record and does not change", "Select the active plan."],
  plan_saved: ["A saved plan is a record and does not change", "Select the active plan."],
  patient_missing: ["Selected patient has been deleted by another workstation.", ""],
  on_appointment: [
    "A procedure on an appointment stays on the active plan",
    "Nothing is saved. Take it off the appointment first.",
  ],
  not_planned: [
    "A procedure isn't planned any more",
    "Nothing is saved. Somebody has completed or deleted it meanwhile. Look at the plan as it is now.",
  ],
};

/** `makes`: what a save makes anew, as "the saved plan". Then a second one is easily made when the answer was lost. */
export function notDone(error: unknown, makes?: string): NotDone {
  const { title, text, request } = troubleOf(error);
  const code = error instanceof ApiError ? error.code : "";
  const isStale = error instanceof ApiError && error.status === 412;
  const what = { code, isStale, request };
  if (isCancelled(error)) return { is: "cancelled", ...what, title, text };
  if (isInDoubt(error))
    return {
      is: "inDoubt",
      ...what,
      title: "It may have been saved",
      text: makes
        ? `The answer was lost. Look whether ${makes} is there before you save again.`
        : "The answer was lost. Look at what shows now before you save again.",
    };
  const own = words[code];
  return { is: "refused", ...what, title: own?.[0] ?? title, text: own?.[1] ?? text };
}

/** What can be another than it shows, when a save was refused or nobody knows: somebody else has changed it, or this save did. */
const isOld = (error: unknown): boolean =>
  isInDoubt(error) || (error instanceof ApiError && [404, 409, 412].includes(error.status));

/** The reads of this patient's plans that are on the screen. The page's own comes first: it is the one that comes with a save's answer. */
export function screensOf(memory: QueryClient, PatNum: number): readonly Screen[] {
  const active = (name: Name) =>
    memory
      .getQueryCache()
      .findAll({ queryKey: [name], type: "active" })
      .map(({ queryKey }) => ({ name, inputs: queryKey[1] }) as Screen);
  type Of = { Path?: { PatNum?: number }; Query?: { TreatPlanNum?: number } };
  const ofPatient = ({ inputs }: Screen) => (inputs as Of).Path?.PatNum === PatNum;
  const isOnePlan = ({ inputs }: Screen) => (inputs as Of).Query?.TreatPlanNum !== undefined;
  const pages = active("getTreatPlanModule").filter(ofPatient);
  return [
    ...pages.filter((screen) => !isOnePlan(screen)),
    ...pages.filter(isOnePlan),
    ...active("getTreatPlanEdit").filter(ofPatient),
    ...active("getTreatPlan"),
  ];
}

export interface Sending {
  /** The version that was read. */
  etag?: string | null | undefined;
  makes?: string;
  /** Who signs in the first and the second box, where it is somebody else. */
  signers?: SaveOptions["signers"];
}

/**
 * `const { send, isSaving } = useSend("updateTreatPlan", PatNum)`. It doesn't throw. What the API asks before it saves is asked in a dialog, when
 * `inputs` is a function that takes the answers.
 */
export function useSend<N extends Name>(
  name: N,
  PatNum: number,
): {
  send: (
    inputs: Inputs<N> | ((answers: Answers) => Inputs<N>),
    sending?: Sending,
  ) => Promise<Outcome<Operations[N]["Answer"]>>;
  isSaving: boolean;
} {
  const memory = useQueryClient();
  const saveAsking = useSaveAsking();
  const { save, isSaving } = useSave(name);
  const send = useCallback(
    async (
      inputs: Inputs<N> | ((answers: Answers) => Inputs<N>),
      { etag, makes, signers }: Sending = {},
    ): Promise<Outcome<Operations[N]["Answer"]>> => {
      const screens = screensOf(memory, PatNum);
      const once = (now: Inputs<N>) => save(now, { screens, etag, ...(signers && { signers }) });
      const saved: Saved<N> =
        typeof inputs === "function"
          ? (await saveAsking<N>((answers) => once((inputs as (answers: Answers) => Inputs<N>)(answers)))).saved
          : await once(inputs);
      if (saved.ok) return { is: "done", data: saved.data, etag: saved.etag };
      if (isOld(saved.error) && !isCancelled(saved.error))
        for (const one of screens) void memory.invalidateQueries({ queryKey: [one.name, one.inputs], exact: true });
      return notDone(saved.error, makes);
    },
    [memory, PatNum, save, saveAsking],
  );
  return { send, isSaving };
}

/** The version of a plan, or of a row of a saved one, as the screen was read. */
export const versionOf = (
  screen: { ETags: readonly { Resource: string; Key: number; ETag: string }[] },
  resource: "treatplans" | "proctps",
  number: number,
): string | undefined => screen.ETags.find((one) => one.Resource === resource && one.Key === number)?.ETag;
