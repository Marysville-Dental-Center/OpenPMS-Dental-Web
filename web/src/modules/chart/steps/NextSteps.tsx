// SPDX-License-Identifier: AGPL-3.0-or-later
// The next steps that were dictated, each as a line. A line opens what it is about, filled: a planned appointment, a task, or the patient's referrals.
// Nothing is made here: only Save there makes it, and then the line is done. After the Chart's Dictation tab of the Windows app.
import { useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { questionsOf } from "../../../app/dictation/draft";
import { type Job, plain } from "../../../app/dictation/jobs";
import { Missing, Said } from "../../../app/dictation/Marked";
import { useDictationSettings } from "../../../app/dictation/settings";
import { useDraft, useJobEnds } from "../../../app/dictation/use";
import { useNumbering } from "../../../app/dictation/Words";
import { NotRead } from "../../../app/NotRead";
import { useTell } from "../../../app/notice";
import { useOpenPanel } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Panel, Section } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { type Lists, useChartLists } from "../lists";
import { useChart } from "../reading";
import type { Row } from "../rows";
import { numberingOf } from "../teeth";
import styles from "./NextSteps.module.css";
import { contextOf, countsOf, noteOf, placeOf, proceduresFor, referralSaid, type Step, stepsOf } from "./steps";

const title = "Dictated Next Steps";

/** For `useDictation`: the panel in which the lines are read. */
export const reviewOf = (PatNum: number, patient: string) => (job: Job, onClose: () => void) => (
  <NextSteps key={job.JobNum} {...{ job, PatNum, patient, onClose }} />
);

interface Given {
  job: Job;
  PatNum: number;
  patient: string;
  onClose: () => void;
}
function NextSteps(given: Given) {
  const { lists, error, refetch } = useChartLists();
  const chart = useChart(given.PatNum, ["ProgressNotes"], { isAudit: false, hasSuperFamily: false });
  if (lists && chart.chart) return <Lines {...given} lists={lists} rows={chart.rows} />;
  return (
    <Panel title={title} about={given.patient} onClose={given.onClose}>
      {(error ?? chart.error) ? (
        <NotRead
          error={error ?? chart.error}
          onRetry={() => {
            refetch();
            chart.retry();
          }}
        />
      ) : (
        <Loading>Reading the chart</Loading>
      )}
    </Panel>
  );
}

const names: Readonly<Record<Step["kind"], { name: string; open: string }>> = {
  Appointment: { name: "Appointment", open: "New Planned Appointment" },
  Task: { name: "Task", open: "New Task" },
  Referral: { name: "Referral", open: "Refer To" },
  Prescription: { name: "Prescription", open: "" },
};

function Lines({ job, PatNum, patient, lists, rows, onClose }: Given & { lists: Lists; rows: readonly Row[] }) {
  const today = useToday();
  const inPractice = useInPractice();
  const openPanel = useOpenPanel();
  const ask = useAsk();
  const tell = useTell();
  const ends = useJobEnds();
  const { settings } = useDictationSettings();
  const isWanted = settings?.hasDrafts ?? false;
  const ToothNumbering = useNumbering();
  const context = useMemo(() => contextOf(lists), [lists]);
  const drafting = useDraft(job, "NextSteps", { ToothNumbering, ...context }, isWanted);
  const { draft } = drafting;
  const transcript = plain(job.Transcript);
  const steps = useMemo(
    () => (draft ? stepsOf(draft.Content as Schemas["SpeechDraftNextSteps"], transcript, lists) : null),
    [draft, transcript, lists],
  );
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const day = inPractice(job.DateTimeCreated).day;
  const saidOn = day < today ? day : null;
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const mark = (key: string, is: boolean) =>
    setDone((before) => new Set(is ? [...before, key] : [...before].filter((one) => one !== key)));
  const left = (steps ?? []).filter((one) => one.kind !== "Prescription" && !done.has(one.key)).length;

  const show = (step: Step) => {
    const how = { comesBack: true } as const;
    const onMade = () => mark(step.key, true);
    const Note = noteOf(step, saidOn);
    if (step.kind === "Appointment") {
      const ProcNums = proceduresFor(step, transcript, rows, numbering).map((one) => one.ObjectNum);
      return void openPanel("appointment", { PatNum, IsPlanned: true, ProcNums }, how);
    }
    if (step.kind === "Task") return void openPanel("task", { PatNum, Descript: Note, onMade }, how);
    const heard = step.quotes.map(({ at, length }) => transcript.slice(at, at + length)).join(" ");
    const ReferralNum = referralSaid(`${step.text} ${heard}`, lists.referrals);
    const start = { ReferralNum, Note, ...(step.ProvNum && { ProvNum: step.ProvNum }) };
    void openPanel("referrals-patient", { PatNum, start, onMade }, how);
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      tell({ kind: "done", text: "Copied." });
    } catch {
      tell({ kind: "danger", text: "The text could not be copied. Select it, and copy it with the keyboard." });
    }
  };

  /** Its words have served: they and the recording are deleted. */
  const finish = async () => {
    const isSure =
      (left === 0 && done.size > 0) ||
      (await ask({
        title: "Done with this dictation?",
        text: [
          left > 0 && (left === 1 ? "1 step is not done." : `${left} steps are not done.`),
          "Its text and its recording are deleted. What was made of it stays.",
        ]
          .filter(Boolean)
          .join(" "),
        yes: "Done",
        no: "Look again",
        isCareful: true,
      }));
    if (!isSure) return;
    const ended = await (done.size > 0 ? ends.accept(job.JobNum, "NextSteps") : ends.discard(job.JobNum));
    if (ended.ok) return onClose();
    tell({ kind: "danger", text: troubleOf(ended.error).title });
  };

  return (
    <Panel
      title={title}
      about={[patient, "Each line opens what it is about. Only Save there makes it."].filter(Boolean).join(" · ")}
      isWide
      onClose={onClose}
      buttons={
        <Button kind="primary" busy={ends.isBusy} onPress={() => void finish()}>
          Done
        </Button>
      }
    >
      {settings && !isWanted && (
        <Bar kind="info">
          Drafts are turned off for the practice, so no lines are made from this dictation. Below is what was said. The
          dictation waits for you in Dictations.
        </Bar>
      )}
      {drafting.isMaking && <Loading>Writing the lines. This can take a minute or two.</Loading>}
      {drafting.problem && (
        <Bar kind="danger" actions={drafting.problem.canTryAgain && <Button onPress={drafting.make}>Try Again</Button>}>
          {drafting.problem.text}
        </Bar>
      )}
      {steps?.length === 0 && <Bar kind="info">No next step was found in this dictation.</Bar>}
      {steps && steps.length > 0 && (
        <ul className={styles.lines} aria-label="Next steps">
          {steps.map((step) => {
            const found = step.kind === "Appointment" ? proceduresFor(step, transcript, rows, numbering) : [];
            const isDone = done.has(step.key);
            const heard = step.quotes.map(({ at, length }) => transcript.slice(at, at + length)).filter(Boolean);
            const marks = [
              ...step.marks,
              ...(step.kind === "Appointment" ? countsOf(step.CodeNums, found, lists) : []),
              ...(saidOn && step.when ? [`Dictated on ${shortDate(saidOn)}: when it is to be counts from then.`] : []),
            ];
            const { name, open } = names[step.kind];
            return (
              <li key={step.key}>
                <div className={styles.head}>
                  <Mark>{name}</Mark>
                  <strong className={styles.text}>{step.text}</strong>
                  {isDone && <Mark kind="good">Done</Mark>}
                </div>
                {step.when && <p>{`When: "${step.when}"`}</p>}
                {found.length > 0 && (
                  <p>
                    {`With ${found
                      .map(({ Procedure: one }) =>
                        `${placeOf(one, numbering)} ${lists.code(one.CodeNum)?.ProcCode ?? ""}`.trim(),
                      )
                      .join("; ")}`}
                  </p>
                )}
                {step.ProvNum > 0 && <p>{`Provider: ${lists.provider(step.ProvNum)?.Abbr ?? ""}`}</p>}
                {heard.length > 0 && (
                  <p className={styles.text}>
                    {"Heard: "}
                    <q>{heard.join(" … ")}</q>{" "}
                    <Button
                      kind="link"
                      pressed={chosen === step.key}
                      onPress={() => setChosen(chosen === step.key ? null : step.key)}
                    >
                      Show it in the text
                    </Button>
                  </p>
                )}
                {step.question && <p>{step.question}</p>}
                {marks.map((text) => (
                  <Bar key={text} kind="warning">
                    {text}
                  </Bar>
                ))}
                {step.kind !== "Prescription" && (
                  <div className={styles.head}>
                    <Button kind={isDone ? "plain" : "primary"} onPress={() => show(step)}>
                      {`${open}...`}
                    </Button>
                    {step.kind === "Appointment" && (
                      <Button onPress={() => void copy(noteOf(step, saidOn))}>Copy for Its Note</Button>
                    )}
                    <CheckField label="It is done" checked={isDone} onChange={(is) => mark(step.key, is)} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {draft && questionsOf(draft).length > 0 && (
        <Section title="To Check">
          <ul>
            {questionsOf(draft).map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
        </Section>
      )}
      <Missing JobNum={job.JobNum} />
      <Said transcript={transcript} quotes={steps?.find(({ key }) => key === chosen)?.quotes ?? []} isVisit={false} />
    </Panel>
  );
}
