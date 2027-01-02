// SPDX-License-Identifier: AGPL-3.0-or-later
// Dictation, for every note: one speaks, sees that it records and where it goes, and reads the text before any of it is in the note.
import { useEffect, useRef, useState } from "react";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { ChoiceField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { useLists } from "../lists";
import { useUnsaved } from "../panel";
import styles from "./Dictation.module.css";
import { type Insert, type ListKind, type Place, placeKey } from "./jobs";
import { type Review, useNoteAt } from "./places";
import { Recorder } from "./Recorder";
import { type Recording, recording as usual } from "./recording";
import { useRecording } from "./Sign";
import { useDictationCan } from "./settings";
import { Words } from "./Words";

export interface DictationProps {
  PatNum: number;
  AptNum?: number | null | undefined;
  /** Who speaks, when that is known. Else who is signed in. */
  ProvNum?: number | null | undefined;
  /** `notePlace("GroupNote", ProcNum)` */
  place: Place;
  /** "Group note, 11/12/2026" */
  where: string;
  /** "Demo, Ines" */
  patient: string;
  /** What stands in the note already. */
  note: string;
  /** Of the note that asked. Where that is closed by then, the words go into the one that is open again, or stay here. */
  onInsert: (insert: Insert) => void;
  /** A list and no note: its kind, and the panel in which its lines are read. */
  list?: { kind: ListKind; review: Review } | undefined;
  onClose: () => void;
  recording?: Recording;
}

export function DictationPanel(props: DictationProps) {
  const { recording = usual, onClose } = props;
  const state = useRecording(recording);
  const [JobNum, setJobNum] = useState<number | null>(null);
  const into = useNoteAt(placeKey(props.PatNum, props.place), props.onInsert);
  const isRunning = ["starting", "on", "paused", "ending"].includes(state.phase);
  // One that runs is thrown away when this closes, so it asks as for anything that isn't saved.
  useUnsaved(isRunning);
  const ProvNum = useRef(props.ProvNum ?? null);
  const begin = () => {
    setJobNum(null);
    const { PatNum, AptNum, place, where, patient, list } = props;
    const ending = {
      ...{ Kind: list?.kind ?? ("Note" as const), PatNum, Place: place },
      ...(AptNum && { AptNum }),
      ...(ProvNum.current && { ProvNum: ProvNum.current }),
    };
    void recording.start({ ending, where, patient });
  };
  const last = useRef(begin);
  last.current = begin;
  // Who pressed Dictate speaks at once. Another recording that runs is not ended for it.
  const [isOther] = useState(recording.isGoing);
  useEffect(() => {
    if (!isOther) last.current();
    return () => {
      if (!isOther) recording.cancel();
    };
  }, [isOther, recording]);
  const { phase, JobNum: made, says } = state;
  useEffect(() => {
    if (phase !== "sent" || made === null || isOther) return;
    setJobNum(made);
    if (says === null) recording.clear();
  }, [phase, made, says, isOther, recording]);

  const title = "Dictation";
  if (isOther)
    return (
      <Panel title={title} onClose={onClose}>
        <Bar kind="info">Another recording is under way on this page. Stop it first, in the red line above.</Bar>
      </Panel>
    );
  if (JobNum !== null)
    return (
      <Words
        JobNum={JobNum}
        onInsert={into?.insert ?? null}
        onClose={onClose}
        onAgain={begin}
        review={props.list?.review}
      >
        {({ body, buttons }) => (
          <Panel title={title} about={`${props.patient}, ${props.where}`} onClose={onClose} buttons={buttons}>
            {body}
          </Panel>
        )}
      </Words>
    );
  return (
    <Running
      {...props}
      recording={recording}
      state={state}
      onProv={(next) => (ProvNum.current = next)}
      onAgain={begin}
    />
  );
}

function Running({
  PatNum: _,
  ProvNum,
  where,
  patient,
  note,
  list,
  onClose,
  recording = usual,
  state,
  onProv,
  onAgain,
}: DictationProps & {
  state: ReturnType<typeof useRecording>;
  onProv: (ProvNum: number | null) => void;
  onAgain: () => void;
}) {
  const ask = useAsk();
  const { phase, says } = state;
  const isRunning = phase === "on" || phase === "paused";
  if (phase === "kept")
    return (
      <Panel title="Dictation" about={patient} onClose={onClose} buttons={<Button onPress={onClose}>Close</Button>}>
        <Bar kind="info">
          {says ? `${says} ` : ""}This dictation was interrupted. Go on with it, or finish it, in the line above the
          page.
        </Bar>
      </Panel>
    );
  const cancel = async () => {
    const isSure =
      state.seconds < 2 ||
      (await ask({
        title: "Throw this recording away?",
        text: "Nothing of it is kept. This cannot be undone.",
        yes: "Throw Away",
        no: "Go On",
        isDanger: true,
      }));
    if (!isSure) return;
    recording.cancel();
    onClose();
  };
  return (
    <Panel
      title="Dictation"
      about={patient}
      onClose={onClose}
      isUnsaved={isRunning || phase === "ending"}
      buttons={
        phase === "over" || phase === "off" ? (
          <>
            <Button kind="primary" onPress={onAgain}>
              Dictate Again
            </Button>
            <Button onPress={onClose}>Close</Button>
          </>
        ) : (
          <>
            <Button
              kind="primary"
              icon="check"
              busy={phase === "ending" && !state.canRetry}
              why={isRunning || phase === "ending" ? undefined : "The microphone is being started."}
              onPress={() => void recording.stop()}
            >
              Stop and Send
            </Button>
            {phase === "on" && <Button onPress={() => recording.pause()}>Pause</Button>}
            {phase === "paused" && <Button onPress={() => void recording.resume()}>Resume</Button>}
            <span className={styles.space} />
            <Button onPress={() => void cancel()}>Cancel</Button>
          </>
        )
      }
    >
      <Speaking value={ProvNum ?? null} onChange={onProv} recording={recording} />
      {phase === "over" && says && <Bar kind="danger">{says}</Bar>}
      {phase !== "over" && phase !== "off" && <Recorder state={state} recording={recording} />}
      {note.trim() && (
        <section aria-label="In the note already">
          <strong>In the note already</strong>
          <p className={styles.before}>{note}</p>
        </section>
      )}
      <div className={styles.goesInto}>
        <p>
          Goes into <strong>{where}</strong>. When it is written out you read it first:{" "}
          {list ? "nothing is entered before you tick its line." : "nothing is in the note before you add it."}
        </p>
      </div>
    </Panel>
  );
}

/** The doctor speaks, and often somebody else is signed in. */
function Speaking({
  value,
  onChange,
  recording,
}: {
  value: number | null;
  onChange: (ProvNum: number | null) => void;
  recording: Recording;
}) {
  const can = useDictationCan();
  const { lists } = useLists("Providers");
  const [chosen, setChosen] = useState(value);
  if (!can.speaker || !lists) return null;
  return (
    <ChoiceField
      label="Speaking"
      value={chosen ?? 0}
      choices={[
        { value: 0, text: "Who is signed in" },
        ...lists.Providers.filter((one) => !one.IsHidden).map((one) => ({ value: one.ProvNum, text: one.Abbr })),
      ]}
      onChange={(next) => {
        setChosen(next || null);
        onChange(next || null);
        recording.speaks(next || null);
      }}
    />
  );
}
