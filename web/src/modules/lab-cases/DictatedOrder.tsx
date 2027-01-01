// SPDX-License-Identifier: AGPL-3.0-or-later
// A dictated order, read before any of it is in the lab case (FormLabCaseEdit.Dictated in the Windows app): the words for the instructions, and the day
// on which it is due, with its weekday. Each goes into its field only with a person's tick, and is stored by the page's own Save.
import { type ReactNode, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { useInPractice, useTimeAt } from "../../app/clock";
import { markWords, questionsOf } from "../../app/dictation/draft";
import { type Job, listPlace, plain } from "../../app/dictation/jobs";
import { Missing, Said } from "../../app/dictation/Marked";
import { useDictationSettings } from "../../app/dictation/settings";
import { useDraft, useJobEnds } from "../../app/dictation/use";
import { useDictation } from "../../app/dictation/useDictation";
import { useNumbering } from "../../app/dictation/Words";
import { useTell } from "../../app/notice";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { type Day, longDate, useToday } from "../../ui/dates";
import { CheckField, NoteField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import { momentOf } from "./cases";
import { below, orderOf } from "./dictated";
import type { Case } from "./useCase";

interface Taken {
  instructions: string | null;
  due: Day | null;
}

/**
 * Dictate at a lab case. `isInPanel`: then `panel` stands in the place of the fields as long as there is one. `saved` after each save: what was put into
 * the fields is stored then, and the dictation is done.
 */
export function useDictatedOrder(
  one: Case,
  { PatNum, patient, isInPanel }: { PatNum: number | null; patient: string; isInPanel: boolean },
): { button: ReactNode; panel: ReactNode; saved: () => void } {
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const { accept } = useJobEnds();
  const taken = useRef(new Set<number>());
  // What is typed while one reads is there when the words come.
  const last = useRef(one);
  last.current = one;
  const take = (job: Job, { instructions, due }: Taken) => {
    const { mine, set } = last.current.form;
    set({
      ...(instructions !== null && { Instructions: below(mine.Instructions, instructions) }),
      ...(due !== null && { DateTimeDue: timeAt(due, 0) }),
    });
    taken.current.add(job.JobNum);
  };
  const dictation = useDictation({
    PatNum: PatNum ?? 0,
    place: listPlace("LabSlip"),
    where: "the lab case",
    patient,
    text: "",
    onInsert: () => {},
    isInPanel,
    ...(one.why && { why: one.why }),
    list: {
      kind: "LabSlip",
      review: (job, onClose) => (
        <DictatedOrder
          key={job.JobNum}
          job={job}
          patient={patient}
          before={last.current.form.mine.Instructions}
          due={momentOf(last.current.form.mine.DateTimeDue, inPractice)?.day ?? null}
          onTake={(what) => take(job, what)}
          onClose={onClose}
        />
      ),
    },
  });
  return {
    button: dictation.isOffered && PatNum && !one.why && (
      <Button kind="subtle" {...dictation.button}>
        Dictate
      </Button>
    ),
    panel: dictation.panel,
    saved: () => {
      // One that can't be told now waits in Dictations, where it can be thrown away.
      for (const JobNum of taken.current) void accept(JobNum, "LabSlip");
      taken.current.clear();
    },
  };
}

function DictatedOrder({
  job,
  patient,
  before,
  due,
  onTake,
  onClose,
}: {
  job: Job;
  patient: string;
  /** What stands in the fields now. */
  before: string;
  due: Day | null;
  onTake: (what: Taken) => void;
  onClose: () => void;
}) {
  const today = useToday();
  const { settings } = useDictationSettings();
  const isWanted = settings?.hasDrafts ?? false;
  const { draft, isMaking, problem, make } = useDraft(job, "LabSlip", { ToothNumbering: useNumbering() }, isWanted);
  const order = draft && orderOf(draft.Content as Schemas["SpeechDraftLabSlip"], today);
  const transcript = plain(job.Transcript);
  const ends = useJobEnds();
  const ask = useAsk();
  const tell = useTell();
  const [text, setText] = useState<string | null>(null);
  const [day, setDay] = useState<Day | null | undefined>(undefined);
  const [fault, setFault] = useState<string | null>(null);
  const [isShown, setShown] = useState(false);
  const [ticked, setTicked] = useState({ instructions: false, due: false });

  const instructions = text ?? order?.instructions ?? "";
  const now = day === undefined ? (order?.due ?? null) : day;
  const mayText = instructions.trim() !== "";
  const mayDay = now !== null && fault === null;
  const takes = { instructions: ticked.instructions && mayText, due: ticked.due && mayDay };
  const put = () => {
    onTake({ instructions: takes.instructions ? instructions : null, due: takes.due ? now : null });
    tell({ kind: "done", text: "It is in the fields. Save the lab case to keep it." });
    onClose();
  };
  const throwAway = async () => {
    const isSure = await ask({
      title: "Throw this dictation away?",
      text: "Its text and recording are deleted. This cannot be undone.",
      yes: "Throw Away",
      isDanger: true,
    });
    if (isSure && (await ends.discard(job.JobNum)).ok) onClose();
  };
  const quotes = order?.rests.quotes ?? [];
  const heard = quotes.map(({ at, length }) => transcript.slice(at, at + length)).filter(Boolean);
  return (
    <Panel
      title="Dictated Lab Case"
      about={patient}
      onClose={onClose}
      isUnsaved={takes.instructions || takes.due || text !== null}
      buttons={
        <>
          <Button
            kind="primary"
            why={takes.instructions || takes.due ? undefined : "Tick what is right first."}
            onPress={put}
          >
            Put into the Fields
          </Button>
          <Button kind="danger" busy={ends.isBusy} onPress={() => void throwAway()}>
            Throw Away
          </Button>
        </>
      }
    >
      {settings && !isWanted && (
        <Bar kind="info">
          Drafts are turned off for the practice, so nothing is made from this dictation. Below is what was said.
        </Bar>
      )}
      {isMaking && <Loading>Writing the order. This can take a minute or two.</Loading>}
      {problem && (
        <Bar kind="danger" actions={problem.canTryAgain && <Button onPress={make}>Try Again</Button>}>
          {problem.text}
        </Bar>
      )}
      {order && (
        <>
          <Section title="Instructions">
            {order.rests.mark && <Bar kind="warning">{markWords[order.rests.mark]}</Bar>}
            <NoteField
              label="As dictated"
              hint={before.trim() ? "It comes below the instructions that stand there." : undefined}
              rows={6}
              value={instructions}
              onChange={(next) => {
                setText(next);
                setTicked({ ...ticked, instructions: false });
              }}
            />
            <CheckField
              label="Put these into the instructions"
              checked={takes.instructions}
              readOnly={!mayText}
              onChange={(is) => setTicked({ ...ticked, instructions: is })}
            />
            {heard.length > 0 && (
              <p>
                {"Heard: "}
                <q>{heard.join(" … ")}</q>{" "}
                <Button kind="link" pressed={isShown} onPress={() => setShown(!isShown)}>
                  Show it in the text
                </Button>
              </p>
            )}
          </Section>
          <Section title="When It Is Due">
            {/* As a date it stands in the field. */}
            {!order.dueSaid && <p>Nothing was said about it.</p>}
            {order.dueSaid && !order.due && <p>{`Said: "${order.dueSaid}"`}</p>}
            {order.hasPassed && <Bar kind="warning">That day has passed. Enter the one that is meant.</Bar>}
            {order.dueSaid && !order.due && !order.hasPassed && (
              <Bar kind="warning">No day can be made of it for sure. Enter the one that is meant.</Bar>
            )}
            <DateField
              label="Date Due"
              value={now}
              fault={fault}
              onChange={(next, wrong) => {
                setDay(next);
                setFault(wrong);
                setTicked({ ...ticked, due: false });
              }}
            />
            {now && <strong>{longDate(now)}</strong>}
            {due && now && due !== now && (
              <Bar kind="warning">{`The lab case is due on ${longDate(due)} now. A tick puts this day in its place.`}</Bar>
            )}
            <CheckField
              label={now ? `Due on ${longDate(now)}` : "Put this day into the lab case"}
              checked={takes.due}
              readOnly={!mayDay}
              onChange={(is) => setTicked({ ...ticked, due: is })}
            />
          </Section>
          {draft && questionsOf(draft).length > 0 && (
            <Section title="To Check">
              {questionsOf(draft).map((one) => (
                <p key={one}>{one}</p>
              ))}
            </Section>
          )}
        </>
      )}
      <Missing JobNum={job.JobNum} />
      <Said transcript={transcript} quotes={isShown ? quotes : []} isVisit={false} />
    </Panel>
  );
}
