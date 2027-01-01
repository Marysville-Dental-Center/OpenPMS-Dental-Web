// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page and its panels read, and what they say when it can't be read.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { type Answer, ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";
import { useLists as useAppLists } from "../../app/lists";
import { troubleOf } from "../../app/problems";
import { permissionName } from "../../app/rights";
import { type Day, useToday } from "../../ui/dates";
import type { Plan, Screen } from "./answers";
import { type Lists, listNames, listsOf } from "./lists";

/** What this page looks up in the practice's lists. */
export function useLists(): { lists: Lists | undefined; error: unknown; retry: () => void } {
  const { lists: all, error, refetch } = useAppLists(...listNames);
  const lists = useMemo(() => all && listsOf(all), [all]);
  return { lists, error, retry: refetch };
}

type Asked = Operations["getTreatPlanModule"];

const inputsOf = (PatNum: number, asOf: Day | null): Omit<Asked, "Answer"> => ({
  Path: { PatNum },
  Query: { Parts: ["Summary", "PreAuths", "SavedRows"], ...(asOf && { AsOf: asOf }) },
});

/** Everybody whose claims count toward a limit of the family: what changes at theirs changes here. */
function useShown(PatNum: number, inputs: Omit<Asked, "Answer">) {
  const memory = useQueryClient();
  const before = memory.getQueryData<Answer<Screen>>(["getTreatPlanModule", inputs]);
  return { PatNums: before?.data.Covers.PatNums ?? [PatNum] };
}

/** Whether the patient's screen was read already: another day, or the rows of one more plan, is then no second opening of the patient. */
function useIsOpen(PatNum: number): boolean {
  const memory = useQueryClient();
  return memory
    .getQueriesData<Answer<Screen>>({ queryKey: ["getTreatPlanModule"] })
    .some(([, answer]) => answer?.data.PatNum === PatNum);
}

export interface Reading {
  /** What shows. Never another patient's; for a moment that of another day (`isOld`). */
  screen: Screen | undefined;
  isOld: boolean;
  /** Today in the practice. */
  today: Day;
  error: unknown;
  retry: () => void;
}

/** Everything the page shows of a patient. `asOf`: another day than today. */
export function useScreen(PatNum: number, asOf: Day | null, isOn = true): Reading {
  const today = useToday();
  const inputs = inputsOf(PatNum, asOf);
  const answer = useApi("getTreatPlanModule", inputs, {
    shown: useShown(PatNum, inputs),
    isOn,
    keepsLast: true,
    isReread: useIsOpen(PatNum),
  });
  const screen = answer.data?.data;
  // The answer before is kept on the screen while another day is read, but never while another patient is.
  const isOwn = screen?.PatNum === PatNum;
  return {
    screen: isOwn ? screen : undefined,
    isOld: isOwn && answer.isPlaceholderData,
    today,
    error: answer.error,
    retry: () => void answer.refetch(),
  };
}

/** A plan with its rows. The first answer leaves them out when a patient has very many. */
export function usePlanRows(
  PatNum: number,
  asOf: Day | null,
  plan: Plan | undefined,
): { plan: Plan | undefined; isReading: boolean; error: unknown; retry: () => void } {
  const isOn = plan?.IsRowsLeftOut ?? false;
  const inputs: Omit<Asked, "Answer"> = {
    Path: { PatNum },
    Query: { TreatPlanNum: plan?.TreatPlanNum ?? 0, Parts: ["SavedRows"], ...(asOf && { AsOf: asOf }) },
  };
  const answer = useApi("getTreatPlanModule", inputs, { shown: useShown(PatNum, inputs), isOn, isReread: true });
  if (!plan || !isOn) return { plan, isReading: false, error: null, retry: () => {} };
  const own = answer.data?.data.TreatPlans.find((one) => one.TreatPlanNum === plan.TreatPlanNum);
  // Only the rows are taken: everything else is in the first answer, and may be newer there.
  const whole = own && {
    ...plan,
    IsRowsLeftOut: false,
    ...(own.Rows && { Rows: own.Rows }),
    ...(own.SavedRows && { SavedRows: own.SavedRows }),
  };
  return {
    plan: whole ?? plan,
    isReading: !whole && !answer.error,
    error: whole ? null : answer.error,
    retry: () => void answer.refetch(),
  };
}

export interface Refusal {
  title: string;
  text: string;
  request: string | undefined;
  /** What was read before may not be shown any more. */
  isFinal: boolean;
}

/** Why there is nothing to see. */
export function refusalOf(error: unknown): Refusal {
  const { title, text, request } = troubleOf(error);
  const status = error instanceof ApiError ? error.status : 0;
  const refusal = { title, text, request, isFinal: status === 403 || status === 404 };
  if (error instanceof ApiError && error.code === "patient_archived")
    return {
      ...refusal,
      title: "This patient is archived",
      text: `You need the permission "${permissionName("ArchivedPatientSelect")}".`,
    };
  if (status === 404)
    return { ...refusal, title: "There is no such patient", text: "The number in the address may be wrong." };
  return refusal;
}
