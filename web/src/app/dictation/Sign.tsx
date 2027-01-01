// SPDX-License-Identifier: AGPL-3.0-or-later
// That the microphone is on, over every page and over the cover of the sign-in, as long as it is. Without this sign nothing is recorded.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "../../ui/Button";
import styles from "./Dictation.module.css";
import { type Recording, type State, recording as usual } from "./recording";
import { lengthText } from "./sound";

export const useRecording = (recording: Recording = usual): State =>
  useSyncExternalStore(recording.watch, recording.now);

const isGoing = ({ phase }: State) => ["starting", "on", "paused", "ending"].includes(phase);

export const pauseWords: Readonly<Record<NonNullable<State["pause"]>, string>> = {
  person: "Paused: not recording.",
  unseen: "Paused: this page could not be seen, so nobody would have known that it records.",
  lost: "The microphone is gone: it was disconnected, or something else took it, as a call does. Send what was recorded, or go on once it is there again.",
  otherPatient: "Paused: another patient is open. Stop, or go on with this patient's visit.",
};

/** What stands on the sign: "Recording this visit: Demo, Ines, 12:41". */
export function signWords({ phase, aim, seconds }: State): string {
  const visit = aim?.visit !== undefined;
  const what = visit ? "this visit" : (aim?.where ?? "");
  const of = `${what}, ${aim?.patient ?? ""}`;
  if (phase === "ending") return `Sending the recording: ${of}`;
  if (phase === "paused")
    return `Paused, not recording ${visit ? `this visit: ${aim?.patient ?? ""}` : of}, ${lengthText(seconds)}`;
  return `Recording${visit ? ` this visit: ${aim?.patient ?? ""}` : `: ${of}`}, ${lengthText(seconds)}`;
}

/**
 * `PatNum`: who is selected now. While a visit is recorded and somebody else is opened, one is asked; without an answer it is paused.
 * `isCover`: in the cover of the sign-in, which has a place of its own for it.
 */
export function RecordingSign({
  PatNum,
  otherPatientSeconds = 60,
  isCover = false,
  recording = usual,
}: {
  PatNum?: number | null;
  otherPatientSeconds?: number;
  isCover?: boolean;
  recording?: Recording;
}) {
  const state = useRecording(recording);
  const going = isGoing(state);
  const { showSign, pause, resume, stop, clear } = recording;
  useEffect(() => (going ? showSign() : undefined), [going, showSign]);

  const own = state.aim?.visit ? state.aim.ending.PatNum : null;
  const isOther = going && own !== null && PatNum != null && PatNum !== own;
  /** Somebody said that it goes on, as long as this other patient is open. */
  const [keptFor, setKeptFor] = useState<number | null>(null);
  const asks = isOther && keptFor !== PatNum && state.phase === "on";
  const last = useRef(pause);
  last.current = pause;
  useEffect(() => {
    if (!asks) return;
    const timer = setTimeout(() => last.current("otherPatient"), otherPatientSeconds * 1000);
    return () => clearTimeout(timer);
  }, [asks, otherPatientSeconds]);

  // What became of it is said where one is, also when the session has ended.
  const isOver = state.says !== null && (state.phase === "over" || state.phase === "sent");
  if (!going && !isOver) return null;
  return (
    <section className={`${styles.sign} ${isCover ? "" : styles.onPage}`} aria-label="Recording">
      <span className={`${styles.dot} ${state.phase === "on" ? "" : styles.still}`} />
      {isOver ? (
        <p role="status">{state.says}</p>
      ) : (
        <p>
          <strong>{signWords(state)}</strong> {asks && " Another patient is open now. Stop this recording?"}
          {state.isLong && " Is anybody still there?"}
        </p>
      )}
      {!isCover && state.phase === "on" && !asks && <Button onPress={() => pause()}>Pause</Button>}
      {asks && <Button onPress={() => setKeptFor(PatNum ?? null)}>Keep Recording</Button>}
      {!isCover && state.phase === "paused" && (
        <>
          {state.isLong && <Button onPress={recording.stay}>Yes, Wait</Button>}
          <Button onPress={() => void resume()}>Resume</Button>
        </>
      )}
      {!isCover && (state.phase === "on" || state.phase === "paused") && (
        <Button onPress={() => void stop()}>Stop</Button>
      )}
      {isOver && <Button onPress={clear}>OK</Button>}
    </section>
  );
}
