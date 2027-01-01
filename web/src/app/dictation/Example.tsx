// SPDX-License-Identifier: AGPL-3.0-or-later
// For /dev/parts: how a recording looks and the review of a visit, with an invented sound and an invented draft. No microphone is used.
import { useEffect, useState } from "react";
import { Button } from "../../ui/Button";
import styles from "./Dictation.module.css";
import { type Section, sectionsOf } from "./draft";
import { Recorder } from "./Recorder";
import { Recording } from "./recording";
import { RecordingSign, useRecording } from "./Sign";
import type { SpeechRecording } from "./sending";
import { rate } from "./sound";
import { VisitNote } from "./VisitReview";

const begun = (NextPiece: number): SpeechRecording => ({
  ...{ RecordingNum: 1, Kind: "Note", PatNum: 912, AptNum: null, MaxSeconds: 1800, MaxPieceBytes: 400_000 },
  ...{ NextPiece, Seconds: 0, DateTimeBegun: "", DateTimeExpires: "2099-01-01T00:00:00Z" },
});
/** Hears nobody and sends nothing. */
const invented = () =>
  new Recording({
    listen: async (onSound) => {
      let at = 0;
      const timer = setInterval(() => {
        at += 1;
        const loud = 0.03 + 0.12 * Math.abs(Math.sin(at / 2) * Math.sin(at / 11));
        onSound(new Float32Array(rate / 10).fill(loud));
      }, 100);
      return { stop: () => clearInterval(timer) };
    },
    server: {
      begin: async () => begun(0),
      sendPiece: async (_, number) => begun(number + 1),
      finish: async () => ({ JobNum: 1 }) as never,
      discard: async () => {},
      unfinished: async () => [],
    },
  });

const transcript =
  "And up here, on three, the filling has opened a little at the front. We do the crown before the new year.";
const sentence = (Section: string, Text: string, words: string | null) => ({
  ...{ Section, Text, Verified: words !== null },
  Quotes: words ? [{ Verified: true, Offset: transcript.indexOf(words), Length: words.length, Start: 378 }] : [],
});
const draft = {
  Kind: "AmbientNote",
  Content: {
    ...{ Complaint: null, History: null, FindingsDiscussed: null, PlanDiscussed: null, Questions: [] },
    PatientQuestions: [],
    Sentences: [
      sentence("FindingsDiscussed", "Filling on 3 has opened at the front edge.", "on three, the filling has opened"),
      sentence("PlanDiscussed", "Crown before the new year.", "the crown before the new year"),
      sentence("PlanDiscussed", "Cost after insurance was explained.", null),
    ],
  },
} as never;

export function DictationExample() {
  const [recording] = useState(invented);
  const state = useRecording(recording);
  const [sections, setSections] = useState<readonly Section[]>(() => sectionsOf(draft));
  useEffect(() => () => recording.cancel(), [recording]);
  const start = () =>
    void recording.start({
      ending: { Kind: "Note", PatNum: 912, Place: { Window: "Example" } },
      ...{ where: "Group note, 12/31/2026", patient: "Demo, Ines" },
    });
  return (
    <>
      <RecordingSign isCover recording={recording} />
      {recording.isGoing ? (
        <Recorder state={state} recording={recording} />
      ) : (
        <p className={styles.quiet}>An invented sound: the microphone isn't used.</p>
      )}
      <div>
        {recording.isGoing ? (
          <>
            {state.phase === "paused" ? (
              <Button onPress={() => void recording.resume()}>Resume</Button>
            ) : (
              <Button onPress={() => recording.pause()}>Pause</Button>
            )}{" "}
            <Button onPress={recording.cancel}>Cancel</Button>
          </>
        ) : (
          <Button onPress={start}>Dictate</Button>
        )}
      </div>
      <VisitNote
        sections={sections}
        questions={["Was the blood pressure taken?"]}
        transcript={transcript}
        onChange={setSections}
      />
    </>
  );
}
