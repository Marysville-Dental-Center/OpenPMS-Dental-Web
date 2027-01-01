// SPDX-License-Identifier: AGPL-3.0-or-later
// Dictations: what was recorded and is in no note yet, one's own and those of the providers for whom one may review.
import { useState } from "react";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { shortDate } from "../../ui/dates";
import { ChoiceField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Empty, Failed, Loading } from "../../ui/States";
import { useInPractice } from "../clock";
import { useApi } from "../data";
import { useLists } from "../lists";
import { useTell } from "../notice";
import { nameOf, usePatients } from "../patient";
import { troubleOf } from "../problems";
import { useRights } from "../rights";
import { useSession } from "../session";
import styles from "./Dictation.module.css";
import {
  deletedWords,
  failureOf,
  isClosed,
  isMine,
  isVisit,
  type Job,
  placeKey,
  stateWords,
  transcriberWords,
  whereOf,
} from "./jobs";
import { useOpenNotes } from "./places";
import { lengthText } from "./sound";
import { useJobEnds, useOpenJobs, useTranscriber } from "./use";
import { VisitReview } from "./VisitReview";
import { Words } from "./Words";

const title = "Dictations";

export function DictationsPanel({ onClose }: { onClose: () => void }) {
  const { missing } = useRights();
  const [opened, setOpened] = useState<{ job: Job; patient: string } | null>(null);
  const back = () => setOpened(null);
  const notes = useOpenNotes();
  const blocked = missing("SpeechDictate");
  if (blocked.needs)
    return (
      <Panel title={title} onClose={onClose}>
        <Bar kind="info">You need the permission "Dictate".</Bar>
      </Panel>
    );
  if (!opened) return <Waiting onClose={onClose} onOpen={(job, patient) => setOpened({ job, patient })} />;
  const { job, patient } = opened;
  if (isVisit(job)) return <VisitReview JobNum={job.JobNum} patient={patient} onClose={back} />;
  const key = placeKey(job.PatNum, job.Place);
  const note = notes.find((one) => one.key === key);
  return (
    <Words JobNum={job.JobNum} onInsert={note ? note.insert : null} onClose={back} review={note?.review}>
      {({ body, buttons }) => (
        <Panel title="Dictation" about={`${patient}, ${note?.where ?? whereOf(job)}`} onClose={back} buttons={buttons}>
          {body}
        </Panel>
      )}
    </Words>
  );
}

function Waiting({ onClose, onOpen }: { onClose: () => void; onOpen: (job: Job, patient: string) => void }) {
  const read = useOpenJobs();
  const transcriber = useTranscriber();
  const { User } = useSession().session;
  const { lists } = useLists("Providers", "Userods");
  const assistants = useApi("listSpeechReviewAssistants", {}).data?.data.Items;
  const own = lists?.Userods.find((one) => one.UserNum === User.UserNum)?.ProvNum ?? null;
  const others = (assistants?.find((one) => one.UserNum === User.UserNum)?.ProvNums ?? []).filter((one) => one !== own);
  const [ProvNum, setProvNum] = useState(0);
  const jobs = (read.data?.data.Items ?? [])
    // A text that is being written from the chart is no dictation: whoever asked for it has it open.
    .filter((one) => one.Kind !== "Document" && !isClosed(one))
    .filter((one) => (ProvNum === 0 ? isMine(one, User.UserNum, own) : one.ProvNum === ProvNum))
    .toSorted((one, other) => other.DateTimeCreated.localeCompare(one.DateTimeCreated) || other.JobNum - one.JobNum);
  const { rows: patients } = usePatients([...new Set(jobs.map(({ PatNum }) => PatNum))]);
  const words = transcriberWords(transcriber);
  return (
    <Panel title={title} about="What was recorded and is in no note yet" onClose={onClose}>
      {others.length > 0 && (
        <ChoiceField
          label="Show"
          value={ProvNum}
          choices={[
            { value: 0, text: "Mine" },
            ...others.map((one) => ({
              value: one,
              text: lists?.Providers.find((provider) => provider.ProvNum === one)?.Abbr ?? `#${one}`,
            })),
          ]}
          onChange={setProvNum}
        />
      )}
      {words && <Bar kind="info">{words}</Bar>}
      {!read.data ? (
        read.error ? (
          <Failed title={troubleOf(read.error).title} onRetry={() => void read.refetch()}>
            <p>{troubleOf(read.error).text}</p>
          </Failed>
        ) : (
          <Loading>Reading the dictations</Loading>
        )
      ) : jobs.length === 0 ? (
        <Empty title="No dictation waits">
          <p>One that you record and don't add to its note at once stands here.</p>
        </Empty>
      ) : (
        <ul className={styles.list}>
          {jobs.map((job) => {
            const row = patients?.find((one) => one.PatNum === job.PatNum);
            return <Row key={job.JobNum} job={job} patient={row ? nameOf(row) : `#${job.PatNum}`} onOpen={onOpen} />;
          })}
        </ul>
      )}
    </Panel>
  );
}

function Row({ job, patient, onOpen }: { job: Job; patient: string; onOpen: (job: Job, patient: string) => void }) {
  const inPractice = useInPractice();
  const ends = useJobEnds();
  const ask = useAsk();
  const tell = useTell();
  const dayOf = (moment: string) => inPractice(moment).day;
  const isFailed = job.State === "Failed";
  const throwAway = async () => {
    const isSure = await ask({
      title: isVisit(job) ? "Throw this recording and its note away?" : "Throw this dictation away?",
      text: "Its text and recording are deleted. This cannot be undone.",
      yes: "Throw Away",
      isDanger: true,
    });
    if (!isSure) return;
    const done = await ends.discard(job.JobNum);
    if (!done.ok) tell({ kind: "danger", text: troubleOf(done.error).title });
  };
  const about = [
    whereOf(job),
    shortDate(dayOf(job.DateTimeCreated)),
    job.AudioSeconds != null && lengthText(job.AudioSeconds),
  ].filter(Boolean);
  return (
    <li>
      <span className={styles.grow}>
        <strong>{patient}</strong>
        <br />
        {about.join(", ")}
        <br />
        <span className={styles.quiet}>
          {[stateWords(job), deletedWords(job, Date.now(), dayOf)].filter(Boolean).join(". ")}
        </span>
      </span>
      {isFailed && failureOf(job.Failure?.Reason).canRetry && (
        <Button busy={ends.isBusy} onPress={() => void ends.retry(job.JobNum)}>
          Retry
        </Button>
      )}
      <Button onPress={() => onOpen(job, patient)}>Open</Button>
      <Button kind="subtle" icon="delete" iconOnly busy={ends.isBusy} onPress={() => void throwAway()}>
        {`Throw Away ${patient}, ${whereOf(job)}`}
      </Button>
    </li>
  );
}
