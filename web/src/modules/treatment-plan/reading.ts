// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page and its panels read, and what they say when it can't be read.
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { ApiError, ask } from "../../api/client";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";
import { useLists as useAppLists } from "../../app/lists";
import { troubleOf } from "../../app/problems";
import { permissionName } from "../../app/rights";
import { type Day, useToday } from "../../ui/dates";
import type { Decided, Plan, Predetermination, Screen } from "./answers";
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

export interface Reading {
  /** What shows. Never another patient's; for a moment that of another day (`isOld`). */
  screen: Screen | undefined;
  isOld: boolean;
  /** Today in the practice. */
  today: Day;
  /** When it was read, or read again. */
  readAt: number;
  error: unknown;
  retry: () => void;
}

/**
 * Everything the page shows of a patient. `asOf`: another day than today. To enter the page is to open the patient; `isBeside` is for what
 * reads the same beside the page, a panel.
 */
export function useScreen(
  PatNum: number,
  asOf: Day | null,
  { isOn = true, isBeside = false }: { isOn?: boolean; isBeside?: boolean } = {},
): Reading {
  const today = useToday();
  const inputs = inputsOf(PatNum, asOf);
  const answer = useApi("getTreatPlanModule", inputs, {
    isOn,
    keepsLast: true,
    ...(isBeside ? { isReread: true } : { opens: PatNum }),
  });
  const screen = answer.data?.data;
  // The answer before is kept on the screen while another day is read, but never while another patient is.
  const isOwn = screen?.PatNum === PatNum;
  return {
    screen: isOwn ? screen : undefined,
    isOld: isOwn && answer.isPlaceholderData,
    today,
    readAt: answer.dataUpdatedAt,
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
  const answer = useApi("getTreatPlanModule", inputs, { isOn, isReread: true });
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

/**
 * The predeterminations of a patient, by procedure. `undefined` as long as nobody knows, also when they can't be read or the permission is
 * missing: then the marks are as they were without any decision.
 */
export function usePredeterminations(
  PatNum: number,
  isOn: boolean,
  readAt: number,
): { states: ReadonlyMap<number, Predetermination> | undefined; error: unknown; retry: () => void } {
  const { data, error, refetch } = useQuery({
    queryKey: ["listWorkflowPredeterminations", PatNum],
    enabled: isOn,
    // The specification names no events for this operation. A decision has one of its own; that a claim went out or was answered makes the
    // patient's screen old, and with it this.
    meta: { types: ["workflow.predetermination.updated"] },
    queryFn: ({ signal }) => ask("listWorkflowPredeterminations", { Query: { PatNum } }, { signal, background: true }),
  });
  const last = useRef(readAt);
  useEffect(() => {
    if (last.current === readAt) return;
    last.current = readAt;
    if (isOn) void refetch();
  }, [readAt, isOn, refetch]);
  const states = useMemo(() => data && new Map(data.data.Items.map((one) => [one.ProcNum, one])), [data]);
  return { states, error, retry: () => void refetch() };
}

/** Only where each is. */
export function useDecided(PatNum: number, isOn: boolean, readAt: number): ReadonlyMap<number, Decided> | undefined {
  const { states } = usePredeterminations(PatNum, isOn, readAt);
  return useMemo(() => states && new Map([...states].map(([ProcNum, one]) => [ProcNum, one.State])), [states]);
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
