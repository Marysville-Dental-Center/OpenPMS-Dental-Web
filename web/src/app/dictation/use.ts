// SPDX-License-Identifier: AGPL-3.0-or-later
// What the panels read and do: a dictation as it is now, its drafts, and its end.
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../data";
import { troubleOf } from "../problems";
import { useSave } from "../saving";
import { draftOf, draftProblem } from "./draft";
import type { Job } from "./jobs";
import { useDictationCan } from "./settings";

const ofJobs = { types: ["speech.job.*"] };
/** The stream says when something changes. Should it be silent, it is looked at so often. */
const lookAgain = 20_000;

export function useJob(JobNum: number) {
  const read = useApi("getSpeechJob", { Path: { JobNum } }, { old: ofJobs });
  const job = read.data?.data;
  const { refetch } = read;
  const isWaiting = job?.State === "Waiting" || job?.State === "Transcribing";
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(() => void refetch(), lookAgain);
    return () => clearInterval(timer);
  }, [isWaiting, refetch]);
  return { job, error: read.error, retry: () => void refetch() };
}

export const useTranscriber = (isOn = true) =>
  useApi("getSpeechTranscriber", {}, { isOn, old: { types: ["speech.transcriber.changed"] } }).data?.data;

export const useOpenJobs = () => useApi("listSpeechJobs", { Query: { Limit: 200 } }, { old: ofJobs });

type Kind = Schemas["SpeechDraftKind"];
export interface Drafting {
  draft: Schemas["SpeechDraft"] | undefined;
  isMaking: boolean;
  problem: { text: string; canTryAgain: boolean } | null;
  make: () => void;
}

/** The draft that the job has already, or one that is made now. It is asked for once; after a failure only a person asks again. */
export function useDraft(
  job: Job,
  kind: Kind,
  Context: Omit<Schemas["SpeechDraftContext"], "Placeholders">,
  isWanted: boolean,
  takesKept = true,
): Drafting {
  const { save, isSaving } = useSave("createSpeechDraft");
  const can = useDictationCan();
  const [made, setMade] = useState<Schemas["SpeechDraft"]>();
  const [problem, setProblem] = useState<Drafting["problem"]>(null);
  const draft = made ?? (takesKept ? draftOf(job, kind) : undefined);
  const isAsked = useRef(false);
  const make = async () => {
    isAsked.current = true;
    setProblem(null);
    const Body = { Kind: kind, Context: { ...Context, ...(can.kinds && { Placeholders: "Kinds" as const }) } };
    const done = await save({ Path: { JobNum: job.JobNum }, Body });
    if (done.ok) return setMade(done.data);
    const { title, text } = troubleOf(done.error);
    setProblem(draftProblem(done.error instanceof ApiError ? done.error.code : "", `${title}. ${text}`));
  };
  const last = useRef(make);
  last.current = make;
  const isDue = isWanted && !draft && job.State === "Ready";
  useEffect(() => {
    if (isDue && !isAsked.current) void last.current();
  }, [isDue]);
  return { draft, isMaking: isSaving, problem, make: () => void make() };
}

/** To throw one away, to try one again, and to say that its words are in a saved note: then its text and its recording are deleted. */
export function useJobEnds() {
  const discard = useSave("discardSpeechJob");
  const retry = useSave("retrySpeechJob");
  const accept = useSave("acceptSpeechJob");
  const screens = [{ name: "listSpeechJobs", inputs: { Query: { Limit: 200 } } }] as const;
  const of = (JobNum: number) => [...screens, { name: "getSpeechJob", inputs: { Path: { JobNum } } } as const];
  return {
    discard: (JobNum: number) => discard.save({ Path: { JobNum } }, { screens: of(JobNum) }),
    retry: (JobNum: number) => retry.save({ Path: { JobNum } }, { screens: of(JobNum) }),
    accept: (JobNum: number, DraftKind: Kind | null) =>
      accept.save({ Path: { JobNum }, Body: { DraftKind } }, { screens: of(JobNum) }),
    isBusy: discard.isSaving || retry.isSaving || accept.isSaving,
  };
}
