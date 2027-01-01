// SPDX-License-Identifier: AGPL-3.0-or-later
// Record Visit: the patient has agreed once, everybody in the room is asked each time, and only then the recording goes on. The panel can be closed while
// it runs; the red line over every page stays.
import { type ReactNode, useEffect, useState } from "react";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { useNow } from "../clock";
import { troubleOf } from "../problems";
import { useAsking, useConsent, useConsentWords } from "./Consent";
import styles from "./Dictation.module.css";
import { Recorder } from "./Recorder";
import { type Recording, recording as usual } from "./recording";
import { useRecording } from "./Sign";
import { type Settings, useDictationSettings, useWhyNotRecord, type VisitAppointment, whyNotVisit } from "./settings";
import { lengthText } from "./sound";
import { VisitReview } from "./VisitReview";

export interface VisitProps {
  appointment: VisitAppointment;
  /** "Demo, Ines" */
  patient: string;
  onClose: () => void;
  recording?: Recording;
}
const title = "Record Visit";

export function VisitPanel(props: VisitProps) {
  const { appointment, patient, onClose, recording = usual } = props;
  const { settings, error, retry } = useDictationSettings({ version: true });
  const blocked = useWhyNotRecord();
  const state = useRecording(recording);
  const [JobNum, setJobNum] = useState<number | null>(null);
  const [isReviewing, setReviewing] = useState(false);
  const isOwn = state.aim?.visit !== undefined && state.aim.ending.AptNum === appointment.AptNum;
  useEffect(() => {
    if (isOwn && state.phase === "sent" && state.JobNum !== null) setJobNum(state.JobNum);
  }, [isOwn, state.phase, state.JobNum]);
  const plain = (children: ReactNode, buttons?: ReactNode) => (
    <Panel title={title} about={patient} onClose={onClose} buttons={buttons}>
      {children}
    </Panel>
  );

  if (isReviewing && JobNum !== null) return <VisitReview JobNum={JobNum} patient={patient} onClose={onClose} />;
  if (JobNum !== null && !recording.isGoing)
    return plain(
      <>
        {state.says && <Bar kind="info">{state.says}</Bar>}
        <p>
          The recording was sent. It is written out and made into a note in a few minutes. Review Note opens it; until
          then it waits in Dictations, under "..." of the notes.
        </p>
      </>,
      <>
        <Button kind="primary" onPress={() => setReviewing(true)}>
          Review Note
        </Button>
        <Button onPress={onClose}>Close</Button>
      </>,
    );
  if (recording.isGoing && !isOwn)
    return plain(
      <Bar kind="info">Another recording is under way on this page. Stop it first, in the red line above.</Bar>,
    );
  if (isOwn && state.phase === "kept")
    return plain(
      <Bar kind="info">
        {state.says ? `${state.says} ` : ""}This recording was interrupted. Go on with it, or finish it, in the line
        above the page.
      </Bar>,
    );
  if (isOwn && recording.isGoing && settings) return <Running {...props} recording={recording} settings={settings} />;
  if (!settings)
    return plain(
      error ? (
        <Failed title={troubleOf(error).title} onRetry={retry}>
          <p>The practice's settings could not be read, so nothing is recorded.</p>
        </Failed>
      ) : (
        <Loading>Checking the appointment and the patient's answer</Loading>
      ),
    );
  const why = blocked.why ?? whyNotVisit(settings.visits, settings.hasDrafts, appointment);
  if (why) return plain(<Bar kind="info">{why}</Bar>);
  if (blocked.needs) return plain(<Bar kind="info">You need the permission "Dictate".</Bar>);
  return (
    <Begin
      {...props}
      recording={recording}
      settings={settings}
      says={isOwn && state.phase === "over" ? state.says : null}
    />
  );
}

/** First the answer of the patient, read now: it may have been given on another computer a moment ago. */
function Begin({
  appointment: { AptNum, PatNum },
  patient,
  onClose,
  recording = usual,
  settings: { visits },
  says,
}: VisitProps & { settings: Settings; says: string | null }) {
  const { consent, error, retry } = useConsent(PatNum, visits.consentVersion);
  const words = useConsentWords();
  const { day, minutes } = useNow();
  const two = (number: number) => String(number).padStart(2, "0");
  const start = () => {
    const DateTimeRecorded = Number(`${day.replaceAll("-", "")}${two(Math.floor(minutes / 60))}${two(minutes % 60)}`);
    // The names are those of the Windows app, which finds the visit's note by them.
    const Place = { Window: "VisitRecording", Field: "Note", Keys: { AptNum, DateTimeRecorded } };
    // The time that the announcement takes to read isn't taken off the answer.
    const reading = Math.ceil(visits.announcement.split(/\s+/).length / 2.5);
    void recording.start({
      ending: { Kind: "Ambient", PatNum, AptNum, Place },
      ...{ where: "Recorded visit", patient },
      visit: {
        ...{ agreeSeconds: visits.agreeSeconds + reading, maxSeconds: visits.maxMinutes * 60 },
        resumeLine: visits.resumeLine,
      },
    });
  };
  const { body, buttons } = useAsking(PatNum, () => {});
  const plain = (children: ReactNode, more?: ReactNode) => (
    <Panel title={title} about={patient} onClose={onClose} buttons={more}>
      {says && <Bar kind="info">{says}</Bar>}
      {children}
    </Panel>
  );
  if (!consent)
    return plain(
      error ? (
        <Failed title={troubleOf(error).title} onRetry={retry}>
          <p>The patient's answer is not known, so nothing is recorded.</p>
        </Failed>
      ) : (
        <Loading>Checking the patient's answer</Loading>
      ),
    );
  if (consent.is === "unusable")
    return plain(<Bar kind="danger">The patient's answer could not be read, so nothing is recorded.</Bar>);
  if (consent.is === "declined")
    return plain(
      <Bar kind="info">{`This patient has ${words(consent)}. They can be recorded only after a new answer is saved in Medical.`}</Bar>,
    );
  if (consent.is === "agreed")
    return plain(
      <>
        <p>{`The patient has ${words(consent)}.`}</p>
        <p>
          The recording starts at once. Read the announcement aloud, and ask everyone in the room, also whoever came
          with the patient. Nothing leaves this page before everyone has agreed.
        </p>
      </>,
      <>
        <Button kind="primary" onPress={start}>
          Start Recording
        </Button>
        <Button onPress={onClose}>Not Now</Button>
      </>,
    );
  return plain(
    <>
      {consent.is === "textChanged" && (
        <Bar kind="info">The practice's text has changed since the patient agreed. Read it with them again.</Bar>
      )}
      {body}
    </>,
    buttons(onClose),
  );
}

function Running({ patient, onClose, recording = usual, settings: { visits } }: VisitProps & { settings: Settings }) {
  const state = useRecording(recording);
  const ask = useAsk();
  const { phase, hasAgreed, agreeLeft } = state;
  /** After a pause the practice's line is said. */
  const [hasPaused, setPaused] = useState(false);
  useEffect(() => {
    if (phase === "paused") setPaused(true);
  }, [phase]);
  const away = async () => {
    const isSure = await ask({
      title: "Stop and delete this recording?",
      text: "Nothing of it is kept. This cannot be undone.",
      yes: "Stop and Delete",
      isDanger: true,
    });
    if (isSure) recording.cancel();
  };
  const isOn = phase === "on" || phase === "paused";
  if (hasAgreed === null)
    return (
      <Panel
        title={title}
        about={patient}
        onClose={onClose}
        isUnsaved
        buttons={
          <>
            <Button
              kind="primary"
              why={phase === "on" ? undefined : "The recording has to run for it."}
              onPress={() => void recording.answer(true)}
            >
              Yes, Everyone Agreed
            </Button>
            <Button kind="danger" onPress={() => void recording.answer(false)}>
              No, Stop and Delete
            </Button>
          </>
        }
      >
        <div className={styles.aloud}>
          <strong>Recording. Read this aloud:</strong>
          <p>{visits.announcement}</p>
        </div>
        <p>
          <strong>Did everyone agree?</strong> No deletes the recording now. Nothing of it was sent anywhere.
        </p>
        {agreeLeft !== null && (
          <p
            className={styles.quiet}
          >{`${lengthText(agreeLeft)} left to answer. Without an answer the recording is deleted.`}</p>
        )}
        <Recorder state={state} recording={recording} />
      </Panel>
    );
  return (
    <Panel
      title={title}
      about={patient}
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            icon="check"
            busy={phase === "ending" && !state.canRetry}
            onPress={() => void recording.stop()}
          >
            Stop
          </Button>
          {phase === "on" && <Button onPress={() => recording.pause()}>Pause</Button>}
          {phase === "paused" && <Button onPress={() => void recording.resume()}>Resume</Button>}
          <span className={styles.space} />
          <Button kind="danger" onPress={() => void away()}>
            Stop and Delete
          </Button>
        </>
      }
    >
      <Recorder state={state} recording={recording} />
      {phase === "on" && hasPaused && <Bar kind="info">{`Say: ${state.aim?.visit?.resumeLine ?? ""}`}</Bar>}
      {isOn && (
        <p className={styles.quiet}>
          You can close this panel. The red line stays over every page until the recording stops.
        </p>
      )}
    </Panel>
  );
}
