// SPDX-License-Identifier: AGPL-3.0-or-later
// Has a document written: a job with the text that it is written from, and its draft. Each time is a job of its own, and the one before is closed when
// the new draft is there, so that one that fails leaves the text before it. A job is closed whatever happens: as used, or thrown away with its text,
// also when its answer comes after nobody waits for it any more.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { draftProblem } from "../../../app/dictation/draft";
import { useDictationCan } from "../../../app/dictation/settings";
import { useNumbering } from "../../../app/dictation/Words";
import { troubleOf } from "../../../app/problems";
import { isInDoubt, useSave } from "../../../app/saving";
import type { Request } from "./request";

const Kind = "Document" as const;
const asked = { hasOwnRule: true, isAside: true } as const;

export interface Wanted {
  PatNum: number;
  type: NonNullable<Schemas["SpeechDraftContext"]["DocumentType"]>;
  /** What it is written for, as the Windows app keeps it with the job. */
  place: Schemas["SpeechPlace"];
  /** Null: the visit is another one than that of the appointment from which this was opened. */
  AptNum: number | null;
  request: Request;
  /** One line of what to change in `before`, both without the patient's names. */
  change: string;
  before: string;
  wantsAftercare: boolean;
}

/** Nobody waits for its text: it is deleted on the server. What doesn't get through expires there after the practice's days. */
const throwAway = (JobNum: number) =>
  void ask("discardSpeechJob", { Path: { JobNum } }, { idempotencyKey: crypto.randomUUID() }).catch(() => {});

export function useWriting(): {
  isWriting: boolean;
  problem: string | null;
  /** The draft, or null when there is none: then `problem` says why, unless somebody has stopped it. */
  write: (wanted: Wanted) => Promise<Schemas["SpeechDraftDocument"] | null>;
  stop: () => void;
  /** The text went out: its job is closed as used. */
  used: () => void;
} {
  const can = useDictationCan();
  const ToothNumbering = useNumbering();
  const { save: begin } = useSave("createSpeechJob", asked);
  const { save: draft } = useSave("createSpeechDraft", asked);
  const { save: accept } = useSave("acceptSpeechJob", asked);
  const [isWriting, setWriting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** That of the text on the screen. */
  const job = useRef<number | null>(null);
  /** One more with each, so that what comes for an earlier one is left aside. */
  const round = useRef(0);

  useEffect(
    () => () => {
      round.current += 1;
      if (job.current) throwAway(job.current);
      job.current = null;
    },
    [],
  );

  const write = async ({ PatNum, type, place, AptNum, request, change, before, wantsAftercare }: Wanted) => {
    const own = ++round.current;
    const isOver = () => round.current !== own;
    setWriting(true);
    setProblem(null);
    const failed = (error: unknown, JobNum?: number) => {
      if (JobNum) throwAway(JobNum);
      if (isOver()) return null;
      const { title, text } = troubleOf(error);
      setWriting(false);
      setProblem(
        isInDoubt(error)
          ? "The server did not answer. Try again."
          : draftProblem(error instanceof ApiError ? error.code : "", `${title}. ${text}`).text,
      );
      return null;
    };
    const made = await begin({
      Body: { Kind, PatNum, ...(AptNum && { AptNum }), Place: place, SourceText: request.chart },
    });
    if (!made.ok) return failed(made.error);
    const { JobNum } = made.data;
    if (isOver()) {
      throwAway(JobNum);
      return null;
    }
    const Context: Schemas["SpeechDraftContext"] = {
      ToothNumbering,
      DocumentType: type,
      ...(wantsAftercare && { Aftercare: true }),
      ...(change && { Change: change, ...(before && { Previous: before }) }),
      ...(can.kinds && { Placeholders: "Kinds" }),
    };
    const answer = await draft({ Path: { JobNum }, Body: { Kind, Context } });
    if (!answer.ok) return failed(answer.error, JobNum);
    if (isOver()) {
      throwAway(JobNum);
      return null;
    }
    // The draft before.
    if (job.current) throwAway(job.current);
    job.current = JobNum;
    setWriting(false);
    return answer.data.Content as Schemas["SpeechDraftDocument"];
  };
  return {
    isWriting,
    problem,
    write,
    stop: useCallback(() => {
      round.current += 1;
      setWriting(false);
    }, []),
    used: () => {
      const JobNum = job.current;
      job.current = null;
      if (JobNum) void accept({ Path: { JobNum }, Body: { DraftKind: Kind } });
    },
  };
}
