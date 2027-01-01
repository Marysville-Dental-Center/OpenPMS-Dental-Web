// SPDX-License-Identifier: AGPL-3.0-or-later
// Review Visit Note: the draft in its sections, beside what is unsure and what was really said. It goes into the note only when each section has its
// tick, or is left out. The sections are the API's, and not those of the first picture of this page.
import { useEffect, useId, useMemo, useState } from "react";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { CheckField, NoteField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { Link } from "../Link";
import { useTell } from "../notice";
import { useUnsaved } from "../panel";
import { troubleOf } from "../problems";
import { useSession } from "../session";
import styles from "./Dictation.module.css";
import {
  marked,
  markWords,
  questionsOf,
  type Section,
  type SectionKind,
  type Sentence,
  sectionsOf,
  sectionText,
  visitText,
  whyNotAdd,
  withRight,
  withState,
  withText,
  withUnmarkedTicked,
} from "./draft";
import { closedWords, failureOf, isClosed, type Job, plain, transcriberWords } from "./jobs";
import { Missing, Said, Sentences } from "./Marked";
import { useOpenNotes } from "./places";
import { useDraft, useJob, useJobEnds, useTranscriber } from "./use";
import { useNumbering } from "./Words";

const title = "Review Visit Note";

export function VisitReview({ JobNum, patient, onClose }: { JobNum: number; patient: string; onClose: () => void }) {
  const { job, error, retry } = useJob(JobNum);
  const transcriber = useTranscriber(job?.State !== "Ready");
  const ends = useJobEnds();
  const ask = useAsk();
  const tell = useTell();
  const throwAway = async () => {
    const isSure = await ask({
      title: "Throw this recording and its note away?",
      text: "This cannot be undone.",
      yes: "Throw Away",
      isDanger: true,
    });
    if (!isSure) return;
    const done = await ends.discard(JobNum);
    if (done.ok) onClose();
    else tell({ kind: "danger", text: troubleOf(done.error).title });
  };
  const away = (
    <Button kind="danger" busy={ends.isBusy} onPress={() => void throwAway()}>
      Throw Away
    </Button>
  );
  if (job?.State === "Ready") return <Ready job={job} patient={patient} onClose={onClose} away={away} />;
  const isFailed = job?.State === "Failed";
  const failure = isFailed ? failureOf(job.Failure?.Reason) : null;
  return (
    <Panel
      title={title}
      about={patient}
      isWide
      onClose={onClose}
      buttons={
        job &&
        !isClosed(job) && (
          <>
            {failure?.canRetry && (
              <Button kind="primary" busy={ends.isBusy} onPress={() => void ends.retry(JobNum)}>
                Retry
              </Button>
            )}
            {away}
          </>
        )
      }
    >
      {!job ? (
        error ? (
          <Failed title={troubleOf(error).title} onRetry={retry}>
            <p>{troubleOf(error).text}</p>
          </Failed>
        ) : (
          <Loading>Opening the recording</Loading>
        )
      ) : isClosed(job) ? (
        <Bar kind="info">{closedWords(job).replace("This dictation", "This recording")}</Bar>
      ) : failure ? (
        <Bar kind="danger">{`${failure.text.replace(" Dictate it again.", "")} Write the visit's note by hand, then throw this away.`}</Bar>
      ) : (
        <>
          <Loading>
            {transcriberWords(transcriber) ||
              "The recording is being written out. An hour of it takes a minute or two."}
          </Loading>
          <p className={styles.quiet}>You can close this panel. The recording then waits in Dictations.</p>
        </>
      )}
    </Panel>
  );
}

function Ready({
  job,
  patient,
  onClose,
  away,
}: {
  job: Job;
  patient: string;
  onClose: () => void;
  away: React.ReactNode;
}) {
  const { draft, isMaking, problem, make } = useDraft(job, "AmbientNote", { ToothNumbering: useNumbering() }, true);
  const made = useMemo(() => (draft ? sectionsOf(draft) : null), [draft]);
  const [sections, setSections] = useState<readonly Section[] | null>(made);
  useEffect(() => setSections(made), [made]);
  const { User } = useSession().session;
  const tell = useTell();
  // The visit's group note, when one of this patient is open on the page.
  const notes = useOpenNotes().filter((one) => one.PatNum === job.PatNum && one.place.Window === "FormProcGroup");
  const [note] = notes;
  useUnsaved(sections !== null && sections !== made);
  const text = sections && visitText(sections, User.UserName);
  const why = sections ? (whyNotAdd(sections) ?? undefined) : "There is no note yet.";
  const add = () => {
    if (!text || !note) return;
    note.insert({ JobNum: job.JobNum, DraftKind: "AmbientNote", text });
    onClose();
  };
  const copy = async () => {
    await navigator.clipboard.writeText(text ?? "");
    tell({ kind: "done", text: "The text was copied. Paste it where it belongs, then throw this recording away." });
  };
  return (
    <Panel
      title={title}
      about={patient}
      isWide
      isUnsaved={sections !== null && sections !== made}
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" why={why ?? (note ? undefined : "Open the visit's group note first.")} onPress={add}>
            Add to Note
          </Button>
          {sections && (
            <Button onPress={() => setSections(withUnmarkedTicked(sections))}>Tick What Is Not Marked</Button>
          )}
          {!note && sections && (
            <Button why={why} onPress={() => void copy()}>
              Copy Text
            </Button>
          )}
          <span className={styles.space} />
          {away}
        </>
      }
    >
      {isMaking && <Loading>Writing the note. This can take a minute or two.</Loading>}
      {problem && (
        <Bar kind="danger" actions={problem.canTryAgain && <Button onPress={make}>Try Again</Button>}>
          {`${problem.text} What was said is below.`}
        </Bar>
      )}
      <Missing JobNum={job.JobNum} />
      {sections && !note && (
        <Bar kind="info">
          The visit's group note isn't open on this page. Open it in the{" "}
          <Link to={`/patients/${job.PatNum}/chart`}>Chart</Link>, then press Add to Note; or copy the text.
        </Bar>
      )}
      {note && <p className={styles.quiet}>{`Goes into ${note.where}.`}</p>}
      {sections ? (
        <VisitNote
          sections={sections}
          questions={draft ? questionsOf(draft) : []}
          transcript={plain(job.Transcript)}
          onChange={setSections}
        />
      ) : (
        problem && <Said transcript={plain(job.Transcript)} quotes={[]} isVisit />
      )}
    </Panel>
  );
}

/** The note under review, by itself: also for /dev/parts. */
export function VisitNote({
  sections,
  questions,
  transcript,
  onChange,
}: {
  sections: readonly Section[];
  questions: readonly string[];
  transcript: string;
  onChange: (sections: readonly Section[]) => void;
}) {
  const ask = useAsk();
  const id = useId();
  const [chosen, setChosen] = useState<{ kind: SectionKind; sentence: Sentence } | null>(null);
  const all = sections
    .filter(({ state }) => state !== "leftOut")
    .flatMap((section) => marked(section).map((sentence) => ({ section, sentence })));
  const tick = async (section: Section, is: boolean) => {
    const count = marked(section).length;
    const isSure =
      !is ||
      count === 0 ||
      (await ask({
        title: section.heading,
        text: `${count === 1 ? "1 sentence of this section is" : `${count} sentences of this section are`} still marked to check. Is the section right as it stands?`,
        yes: "It Is Right",
        no: "Look again",
        isCareful: true,
      }));
    if (isSure) onChange(withState(sections, section.kind, is ? "ticked" : "open"));
  };
  const right = (kind: SectionKind, sentence: Sentence) => {
    onChange(withRight(sections, kind, sentence));
    setChosen(null);
  };
  return (
    <div className={styles.review}>
      <div>
        {sections.map((section) => (
          <SectionCard
            key={section.kind}
            section={section}
            chosen={chosen?.kind === section.kind ? chosen.sentence : null}
            onChoose={(sentence) => setChosen({ kind: section.kind, sentence })}
            onTick={(is) => void tick(section, is)}
            onText={(text) => onChange(withText(sections, section.kind, text))}
            onLeaveOut={(is) => onChange(withState(sections, section.kind, is ? "leftOut" : "open"))}
          />
        ))}
      </div>
      <div>
        <section aria-labelledby={id}>
          <p>
            <strong id={id}>To Check</strong>{" "}
            <span className={styles.quiet} role="status">
              {all.length === 0 ? "nothing is marked" : `${all.length} left`}
            </span>
          </p>
          <ul className={styles.list}>
            {all.map(({ section, sentence }, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the same sentence can be marked twice
              <li key={at}>
                <span className={styles.grow}>
                  <button
                    type="button"
                    className={styles.sentence}
                    aria-current={sentence === chosen?.sentence}
                    onClick={() => setChosen({ kind: section.kind, sentence })}
                  >
                    {sentence.text}
                  </button>
                  <br />
                  <small
                    className={styles.quiet}
                  >{`${section.heading}. ${sentence.mark ? markWords[sentence.mark] : ""}`}</small>
                </span>
                <Button onPress={() => right(section.kind, sentence)}>It Is Right</Button>
              </li>
            ))}
          </ul>
        </section>
        <Said transcript={transcript} quotes={chosen?.sentence.quotes ?? []} isVisit />
        {questions.length > 0 && (
          <section aria-label="The Note's Own Questions">
            <strong>The Note's Own Questions</strong>
            <p className={styles.quiet}>To answer in the note, or not.</p>
            <ul className={styles.list}>
              {questions.map((one) => (
                <li key={one}>{one}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function SectionCard({
  section,
  chosen,
  onChoose,
  onTick,
  onText,
  onLeaveOut,
}: {
  section: Section;
  chosen: Sentence | null;
  onChoose: (sentence: Sentence) => void;
  onTick: (is: boolean) => void;
  onText: (text: string) => void;
  onLeaveOut: (is: boolean) => void;
}) {
  const { heading, sentences, state, kind } = section;
  const [draft, setDraft] = useState<string | null>(null);
  const isOut = state === "leftOut";
  return (
    <section className={`${styles.section} ${isOut ? styles.leftOut : ""}`} aria-label={heading}>
      <div className={styles.sectionHead}>
        <CheckField label={heading} checked={state === "ticked"} readOnly={isOut || draft !== null} onChange={onTick} />
        <span className={styles.space} />
        {draft === null && !isOut && (
          <Button kind="subtle" icon="edit" iconOnly onPress={() => setDraft(sectionText(section))}>
            {`Edit ${heading}`}
          </Button>
        )}
        <Button kind="subtle" onPress={() => onLeaveOut(!isOut)}>
          {isOut ? "Put Back" : "Leave Out"}
        </Button>
      </div>
      {draft === null ? (
        <Sentences
          sentences={sentences}
          between={kind === "PatientQuestions" ? "\n" : " "}
          chosen={chosen}
          onChoose={onChoose}
        />
      ) : (
        <>
          <NoteField label={heading} labelHidden value={draft} rows={4} onChange={setDraft} />
          <div>
            <Button
              kind="primary"
              onPress={() => {
                onText(draft);
                setDraft(null);
              }}
            >
              Done
            </Button>{" "}
            <Button onPress={() => setDraft(null)}>Cancel</Button>
          </div>
        </>
      )}
    </section>
  );
}
