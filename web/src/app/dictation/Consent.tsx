// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient's answer on recording their visits. The newest is the one in force: a no stands until a new answer, a yes stands for the text that it was
// given to. An answer that can't be read is no yes.
import { useState } from "react";
import type { Schemas } from "../../api/types";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { useInPractice } from "../clock";
import { useApi } from "../data";
import { useLists } from "../lists";
import { useSidePanel } from "../panel";
import { troubleOf } from "../problems";
import { useRights } from "../rights";
import { useSave } from "../saving";
import styles from "./Dictation.module.css";
import { useDictationSettings } from "./settings";

type Answer = Schemas["SpeechConsent"];
export type Consent =
  { is: "missing" } | { is: "agreed" | "declined" | "textChanged"; answer: Answer } | { is: "unusable" };

/** `version`: the practice's text now, null when it isn't known, which no yes is for. */
export function consentOf(answers: readonly Answer[], PatNum: number, version: number | null): Consent {
  // Another patient's answer never counts.
  if (answers.some((one) => one.PatNum !== PatNum)) return { is: "unusable" };
  const [answer] = answers.toSorted((one, other) => other.ConsentNum - one.ConsentNum);
  if (!answer) return { is: "missing" };
  if (!answer.Agreed) return { is: "declined", answer };
  return { is: version !== null && answer.ConsentTextVersion === version ? "agreed" : "textChanged", answer };
}

export function useConsent(PatNum: number, version: number | null) {
  const inputs = { Query: { PatNum } };
  const read = useApi("listSpeechConsents", inputs, { old: { types: ["speech.consent.recorded"], PatNum } });
  const { save, isSaving } = useSave("recordSpeechConsent");
  const record = (Agreed: boolean, ConsentTextVersion: number) =>
    save({ Body: { PatNum, Agreed, ConsentTextVersion } }, { screens: [{ name: "listSpeechConsents", inputs }] });
  return {
    consent: read.data ? consentOf(read.data.data.Items, PatNum, version) : undefined,
    error: read.error,
    retry: () => void read.refetch(),
    record,
    isSaving,
  };
}

/** "agreed, 12/21/2026, asked by Fran Dummy" */
export function useConsentWords(): (consent: Consent) => string {
  const { lists } = useLists("Userods");
  const inPractice = useInPractice();
  return (consent) => {
    if (consent.is === "missing") return "not asked yet";
    if (consent.is === "unusable") return "not known: the answer could not be read";
    const { UserNum, DateTimeRecorded } = consent.answer;
    const name = lists?.Userods.find((one) => one.UserNum === UserNum)?.UserName;
    const what = { agreed: "agreed", declined: "declined", textChanged: "agreed to an earlier text" }[consent.is];
    return [what, shortDate(inPractice(DateTimeRecorded).day), name && `asked by ${name}`].filter(Boolean).join(", ");
  };
}

/**
 * The practice's text, to be read with the patient, and their answer. `onAnswered` after it was saved. Nothing is recorded by it. When the practice
 * changes the text meanwhile nothing is saved, and the new one shows.
 */
export function useAsking(PatNum: number, onAnswered: (isAgreed: boolean) => void) {
  const { settings, error, retry } = useDictationSettings({ version: true });
  const version = settings?.visits.consentVersion ?? null;
  const { record, isSaving } = useConsent(PatNum, version);
  const [says, setSays] = useState<string | null>(null);
  const answer = async (isAgreed: boolean) => {
    if (version === null) return;
    const done = await record(isAgreed, version);
    if (done.ok && done.data.Agreed === isAgreed) return onAnswered(isAgreed);
    if (done.ok) return setSays("The answer that was saved is not the one given. Ask again.");
    const { title, text } = troubleOf(done.error);
    const isChanged = (done.error as { code?: string }).code === "consent_text_changed";
    if (isChanged) retry();
    setSays(
      isChanged
        ? "The practice changed this text a moment ago, so nothing was saved. Read the new one with the patient."
        : `The answer was not saved. ${title}. ${text}`,
    );
  };
  const consentText = settings?.visits.consentText;
  const canAsk = Boolean(consentText) && version !== null;
  const body = (
    <>
      {says && <Bar kind="danger">{says}</Bar>}
      {error && !settings ? (
        <Failed title={troubleOf(error).title} onRetry={retry}>
          <p>{troubleOf(error).text}</p>
        </Failed>
      ) : !settings ? (
        <Loading>Reading the practice's text</Loading>
      ) : canAsk ? (
        <>
          <p>Read this with the patient. Do they agree to being recorded?</p>
          <div className={styles.consent}>{consentText}</div>
          <p className={styles.quiet}>
            Nothing is recorded until they agree. Declined is saved, and recording is then not offered to this patient
            until a new answer is.
          </p>
        </>
      ) : (
        <Bar kind="info">
          The practice has not written its consent text yet (Setup, Chart, Dictation, Practice), so nobody can be asked.
        </Bar>
      )}
    </>
  );
  const buttons = (onNotNow: () => void) => (
    <>
      <Button
        kind="primary"
        busy={isSaving}
        why={canAsk ? undefined : "There is no text to agree to."}
        onPress={() => void answer(true)}
      >
        Agreed
      </Button>
      <Button
        busy={isSaving}
        why={canAsk ? undefined : "There is no text to agree to."}
        onPress={() => void answer(false)}
      >
        Declined
      </Button>
      <Button onPress={onNotNow}>Not Now</Button>
    </>
  );
  return { body, buttons };
}

function ConsentPanel({ PatNum, patient, onClose }: { PatNum: number; patient: string; onClose: () => void }) {
  const { body, buttons } = useAsking(PatNum, onClose);
  return (
    <Panel title="Recording visits" about={patient} onClose={onClose} buttons={buttons(onClose)}>
      {body}
    </Panel>
  );
}

/** For the patient's Medical: the answer, and a new one. Nothing where the practice doesn't record visits. */
export function ConsentLine({ PatNum, patient }: { PatNum: number; patient: string }) {
  const { settings } = useDictationSettings({ version: true });
  const isOn = settings?.visits.isOn ?? false;
  return isOn ? <Line PatNum={PatNum} patient={patient} version={settings?.visits.consentVersion ?? null} /> : null;
}
function Line({ PatNum, patient, version }: { PatNum: number; patient: string; version: number | null }) {
  const { consent, error } = useConsent(PatNum, version);
  const words = useConsentWords();
  const { open, close } = useSidePanel();
  const { missing } = useRights();
  return (
    <p>
      {`Recording visits: ${consent ? words(consent) : error ? "not known, since the server did not answer" : "..."} `}
      <Button
        {...missing("SpeechDictate")}
        onPress={() =>
          void open(<ConsentPanel {...{ PatNum, patient }} onClose={close} />, { name: `consent ${PatNum}` })
        }
      >
        Record a New Answer
      </Button>
    </p>
  );
}
