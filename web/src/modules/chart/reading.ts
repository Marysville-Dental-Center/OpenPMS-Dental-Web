// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads the screen: what is shown at once, and behind it the older rows.
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { troubleOf } from "../../app/problems";
import { merged } from "./filters";
import { useRest } from "./rest";

type Part = Schemas["ChartModulePart"];

export function useChart(
  PatNum: number,
  parts: readonly Part[] | null,
  { isAudit, hasSuperFamily }: { isAudit: boolean; hasSuperFamily: boolean },
) {
  const which = { ...(isAudit && { Audit: true }), ...(hasSuperFamily && { SuperFamilyCommlogs: true }) };
  const shown = { PatNums: [PatNum] };
  const Query = { Parts: [...(parts ?? [])].sort(), ...which };
  const first = useApi(
    "getChartModule",
    { Path: { PatNum }, Query },
    { shown, isOn: parts !== null, keepsLast: true, opens: PatNum },
  );
  const answer = first.data?.data;
  // The last answer stays while another part is read. It is never that of another patient.
  const chart = answer?.PatNum === PatNum ? answer : null;
  // What is in memory shows at once. The older rows are asked for only when the API has entered that the patient was opened this time.
  const [isOpened, setOpened] = useState(false);
  const isAnswered = first.isSuccess && first.isFetchedAfterMount && !first.isPlaceholderData;
  useEffect(() => {
    if (isAnswered) setOpened(true);
  }, [isAnswered]);

  const before = (NotesBefore: string) => ({
    Path: { PatNum },
    Query: { Parts: ["ProgressNotes" as const], NotesBefore, ...which },
  });
  const next = chart?.NotesNext ?? null;
  const isWaiting = !isOpened || first.isPlaceholderData;
  const start = isWaiting ? null : next;
  const older = useRest(
    start === null ? null : before(start),
    (last) => (last.NotesNext ? before(last.NotesNext) : null),
    shown,
  );
  const { retry } = older;
  const again = useRef(retry);
  again.current = retry;
  useEffect(() => {
    if (!older.isError) return;
    const timer = setInterval(() => again.current(), 10_000);
    return () => clearInterval(timer);
  }, [older.isError]);

  const rows = useMemo(() => (chart ? merged(chart, older.parts) : []), [chart, older.parts]);
  const state = olderState(next !== null, isWaiting, older);
  return {
    chart,
    rows,
    /** Another question is under way, and what stands there is the answer to the one before. */
    isChanging: first.isPlaceholderData,
    error: first.error,
    retry: () => void first.refetch(),
    older: state,
    /** Before this day only procedures are here. Null: everything is. */
    olderFrom: state === "here" ? null : ((older.parts.at(-1)?.NotesNext ?? next)?.slice(0, 10) ?? null),
    retryOlder: retry,
  };
}

export type Older = "here" | "coming" | "failed";

export function olderState(
  hasOlder: boolean,
  isWaiting: boolean,
  { isError, isDone }: { isError: boolean; isDone: boolean },
): Older {
  if (!hasOlder) return "here";
  if (isError) return "failed";
  return isWaiting || !isDone ? "coming" : "here";
}

export interface Refusal {
  title: string;
  text: string;
  request: string | undefined;
  /** It stays so, whatever is on the screen from before: nothing of the patient may be seen. */
  isFinal: boolean;
}

export function refusalOf(error: unknown): Refusal {
  const { title, text, request } = troubleOf(error);
  if (error instanceof ApiError) {
    if (error.code === "patient_archived")
      return {
        title: "This patient is archived",
        text: `${text} Choose another one with Select Patient, above.`.trim(),
        request,
        isFinal: true,
      };
    if (error.status === 403) return { title: "You may not open the Chart", text, request, isFinal: true };
    if (error.status === 404)
      return {
        title: "This patient isn't there any more",
        text: "Choose another one with Select Patient, above.",
        request,
        isFinal: true,
      };
  }
  return { title, text, request, isFinal: false };
}
