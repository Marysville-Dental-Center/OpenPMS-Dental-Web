// SPDX-License-Identifier: AGPL-3.0-or-later
// A dictation that was sent: why it waits, and then its words, as dictated, as a summary or in a template. Nothing of it is in the note before
// somebody has read it.
import { useId, useMemo, useState } from "react";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { NoteField } from "../../ui/Field";
import { PickField } from "../../ui/PickField";
import { Segments } from "../../ui/Segments";
import { Failed, Loading } from "../../ui/States";
import { bookOf, listed, read } from "../autoNotes";
import { useLists } from "../lists";
import { useTell } from "../notice";
import { useUnsaved } from "../panel";
import { troubleOf } from "../problems";
import styles from "./Dictation.module.css";
import {
  filledOf,
  gapText,
  markWords,
  promptsOf,
  questionsOf,
  type Sentence,
  summaryOf,
  textOf,
  withGaps,
} from "./draft";
import {
  closedWords,
  failureOf,
  type Insert,
  isClosed,
  isList,
  type Job,
  type ListKind,
  plain,
  transcriberWords,
} from "./jobs";
import { Missing, Said, Sentences } from "./Marked";
import type { Review } from "./places";
import { recording } from "./recording";
import { useDictationCan, useDictationSettings } from "./settings";
import { useDraft, useJob, useJobEnds, useTranscriber } from "./use";

/** `children` gets what stands below it at the left: the buttons of the panel. */
export interface WordsProps {
  JobNum: number;
  /** Puts it into the note. Null: that note isn't open here. False: it was closed just now, and the text stays here. */
  onInsert: ((insert: Insert) => boolean) | null;
  onClose: () => void;
  onAgain?: (() => void) | undefined;
  /** Of a list: what shows once it is written out. */
  review?: Review | undefined;
  children: (parts: { body: React.ReactNode; buttons: React.ReactNode }) => React.ReactNode;
}

export function Words(props: WordsProps) {
  const { job, error, retry } = useJob(props.JobNum);
  const transcriber = useTranscriber(job?.State !== "Ready");
  const ends = useJobEnds();
  const ask = useAsk();
  const tell = useTell();
  const throwAway = async () => {
    const isSure = await ask({
      title: "Throw this dictation away?",
      text: "Its text and recording are deleted. This cannot be undone.",
      yes: "Throw Away",
      isDanger: true,
    });
    if (!isSure) return false;
    const done = await ends.discard(props.JobNum);
    if (done.ok) return true;
    tell({ kind: "danger", text: troubleOf(done.error).title });
    return false;
  };
  const leave = async () => {
    if (await throwAway()) props.onClose();
  };
  const away = (
    <Button kind="danger" busy={ends.isBusy} onPress={() => void leave()}>
      Throw Away
    </Button>
  );
  const again = props.onAgain && (
    <Button onPress={async () => (await throwAway()) && props.onAgain?.()}>Dictate Again</Button>
  );
  if (!job) {
    const { title, text } = troubleOf(error);
    const body = error ? (
      <Failed title={title} onRetry={retry}>
        <p>{text}</p>
      </Failed>
    ) : (
      <Loading>Opening the dictation</Loading>
    );
    return props.children({ body, buttons: null });
  }
  if (isClosed(job)) return props.children({ body: <Bar kind="info">{closedWords(job)}</Bar>, buttons: null });
  if (job.State === "Failed") {
    const { text, canRetry } = failureOf(job.Failure?.Reason);
    return props.children({
      body: <Bar kind="danger">{text}</Bar>,
      buttons: (
        <>
          {canRetry && (
            <Button kind="primary" busy={ends.isBusy} onPress={() => void ends.retry(job.JobNum)}>
              Retry
            </Button>
          )}
          {again}
          {away}
        </>
      ),
    });
  }
  if (job.State !== "Ready")
    return props.children({
      body: (
        <>
          <Loading>{transcriberWords(transcriber) || "Transcribing. This can take a few seconds."}</Loading>
          <p className={styles.quiet}>
            You can close this panel. The dictation then waits for you in Dictations, under "..." of the notes.
          </p>
        </>
      ),
      buttons: away,
    });
  if (props.review) return props.review(job, props.onClose);
  return <Ready {...props} job={job} again={again} away={away} />;
}

type Show = "said" | "summary" | "template";

function Ready({
  job,
  onInsert,
  onClose,
  children,
  again,
  away,
}: WordsProps & { job: Job; again: React.ReactNode; away: React.ReactNode }) {
  const { settings } = useDictationSettings();
  const can = useDictationCan();
  const ask = useAsk();
  const tell = useTell();
  const transcript = plain(job.Transcript);
  const [show, setShow] = useState<Show>("said");
  const [chosen, setChosen] = useState<Sentence | null>(null);
  /** As somebody has changed them, each for itself. */
  const [texts, setTexts] = useState<Partial<Record<Show, string>>>({});
  const summary = useSummary(job, show === "summary");
  const template = useTemplate(job, show === "template");
  const now = show === "summary" ? summary : show === "template" ? template : null;
  const made = now ? now.text : withGaps(job, recording.missingIn(job.JobNum));
  const text = texts[show] ?? made ?? "";
  // A place that somebody has changed is their own, and marked no more.
  const places: readonly Sentence[] = now ? now.marks : [{ text: gapText, mark: "missing", quotes: [] }];
  const marks = places.filter((one) => one.mark && text.includes(one.text));
  useUnsaved(Object.values(texts).some((one) => one !== undefined));

  const drafts = settings?.hasDrafts ?? false;
  const canTemplate = can.template || job.Kind === "Template";
  const add = async () => {
    if (!onInsert) return;
    const isSure =
      marks.length === 0 ||
      (await ask({
        title: "Add to Note?",
        text:
          marks.length === 1
            ? "1 place is still marked to check."
            : `${marks.length} places are still marked to check.`,
        yes: "Add to Note",
        no: "Look again",
        isCareful: true,
      }));
    if (!isSure) return;
    const DraftKind = show === "said" ? null : show === "summary" ? "Summary" : "Template";
    if (onInsert({ JobNum: job.JobNum, DraftKind, text })) onClose();
  };
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    tell({ kind: "done", text: "The text was copied. Paste it where it belongs, then throw this dictation away." });
  };
  const isThere = made !== null;
  const id = useId();
  return children({
    body: (
      <>
        {drafts ? (
          <Segments<Show>
            label="Show"
            value={show}
            segments={[
              { value: "said", text: "As Dictated" },
              { value: "summary", text: "Summary" },
              ...(canTemplate ? [{ value: "template" as const, text: "Filled Template" }] : []),
            ]}
            onChange={(next) => {
              setShow(next);
              setChosen(null);
            }}
          />
        ) : (
          <p className={styles.quiet}>
            As dictated. A summary or a filled template needs drafts, which the practice has not turned on.
          </p>
        )}
        <Missing JobNum={job.JobNum} />
        {show === "template" && template.pick}
        {now?.isMaking && <Loading>Writing the draft. This can take a minute or two.</Loading>}
        {now?.problem && (
          <Bar kind="danger" actions={now.problem.canTryAgain && <Button onPress={now.make}>Try Again</Button>}>
            {now.problem.text}
          </Bar>
        )}
        {isThere && (
          <NoteField
            label="Text"
            value={text}
            rows={8}
            onChange={(next) => setTexts({ ...texts, [show]: next === made ? undefined : next })}
          />
        )}
        {(marks.length > 0 || (now?.questions.length ?? 0) > 0) && (
          <section aria-labelledby={id}>
            <strong id={id}>To Check</strong>
            <ul className={styles.list}>
              {marks.map((one, at) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the same words can be marked twice
                <li key={at}>
                  <span className={styles.grow}>
                    <Sentences sentences={[one]} chosen={chosen} onChoose={setChosen} />
                    <small className={styles.quiet}>{one.mark && markWords[one.mark]}</small>
                  </span>
                </li>
              ))}
              {now?.questions.map((one) => (
                <li key={one}>{one}</li>
              ))}
            </ul>
          </section>
        )}
        {show !== "said" && <Said transcript={transcript} quotes={chosen?.quotes ?? []} isVisit={false} />}
        {!onInsert && (
          <Bar kind="info">
            {isList(job.Kind)
              ? whereRead[job.Kind]
              : "The note it was dictated for isn't open on this page. Open it in the Chart, then press Add to Note; or copy the text."}
          </Bar>
        )}
      </>
    ),
    buttons: (
      <>
        <Button
          kind="primary"
          why={!isThere ? "There is no text yet." : !onInsert ? "Open the note first." : undefined}
          onPress={() => void add()}
        >
          Add to Note
        </Button>
        {!onInsert && isThere && <Button onPress={() => void copy()}>Copy Text</Button>}
        {again}
        <span className={styles.space} />
        {away}
      </>
    ),
  });
}

interface Drafted {
  text: string | null;
  marks: readonly Sentence[];
  questions: readonly string[];
  isMaking: boolean;
  problem: { text: string; canTryAgain: boolean } | null;
  make: () => void;
}

/** The numbers of the teeth as this practice writes them. */
const whereRead: Readonly<Record<ListKind, string>> = {
  MedHistory: "Its lines are read on the page Medical of this patient. Go there, then open this dictation again.",
  LabSlip: "It is read beside the lab case that it is for. Open that case, then open this dictation again.",
  NextSteps: "Its lines are read beside the Chart of this patient. Go there, then open this dictation again.",
};

export function useNumbering() {
  const { lists } = useLists("Prefs");
  const which = lists?.Prefs.find((one) => one.PrefName === "UseInternationalToothNumbers")?.ValueString;
  return (["Universal", "FDI", "Haderup", "Palmer"] as const)[Number(which ?? 0)] ?? "Universal";
}

function useSummary(job: Job, isWanted: boolean): Drafted {
  const { draft, ...more } = useDraft(job, "Summary", { ToothNumbering: useNumbering() }, isWanted);
  const sentences = useMemo(() => (draft ? summaryOf(draft) : null), [draft]);
  return {
    ...more,
    text: sentences && textOf(sentences),
    marks: sentences ?? [],
    questions: draft ? questionsOf(draft) : [],
  };
}

function useTemplate(job: Job, isWanted: boolean): Drafted & { pick: React.ReactNode } {
  const { lists } = useLists("AutoNotes", "AutoNoteControls", "Defs");
  const [number, setNumber] = useState<number | null>(null);
  const book = useMemo(() => lists && bookOf(lists.AutoNotes, lists.AutoNoteControls), [lists]);
  const note = lists?.AutoNotes.find((one) => one.AutoNoteNum === number);
  const pieces = useMemo(() => (note && book ? read(note.MainText, "0", book, null) : null), [note, book]);
  const ToothNumbering = useNumbering();
  const { draft, ...more } = useDraft(
    job,
    "Template",
    { ToothNumbering, TemplatePrompts: pieces ? promptsOf(pieces) : [] },
    isWanted && pieces !== null,
    // One that the job has may be of another template, and its answers would stand in the wrong blanks.
    false,
  );
  const filled = useMemo(() => (draft && pieces && book ? filledOf(draft, pieces, book) : null), [draft, pieces, book]);
  return {
    ...more,
    text: filled?.text ?? null,
    marks: filled?.marks ?? [],
    questions: [...(filled?.unclear ?? []), ...(draft && filled ? questionsOf(draft) : [])],
    pick: lists && (
      <PickField
        label="Choose Template"
        value={number}
        none="Choose"
        readOnly={number !== null}
        choices={listed(lists.AutoNotes, lists.Defs)}
        onChange={setNumber}
      />
    ),
  };
}
