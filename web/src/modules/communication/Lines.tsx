// SPDX-License-Identifier: AGPL-3.0-or-later
// The lines of Communication: what, its words, when and who. A recording is fetched when somebody wants to hear it, as each time is entered
// in the audit trail.
import { useEffect, useState } from "react";
import { ask } from "../../api/client";
import { useInPractice } from "../../app/clock";
import { useOpenPanel } from "../../app/panels";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { dayWords, timeText, useToday } from "../../ui/dates";
import { Status, Tile } from "../../ui/Mark";
import { Loading } from "../../ui/States";
import styles from "./Communication.module.css";
import type { Line } from "./line";

export function Lines({ lines }: { lines: readonly Line[] }) {
  /** One at a time: another one takes the place of the one that is heard. */
  const [heard, setHeard] = useState<string | null>(null);
  return (
    <ul className={styles.lines} aria-label="Communication, the newest first">
      {lines.map((line) => (
        <One
          key={line.key}
          line={line}
          isHeard={heard === line.key}
          onHear={() => setHeard(heard === line.key ? null : line.key)}
        />
      ))}
    </ul>
  );
}

function One({ line, isHeard, onHear }: { line: Line; isHeard: boolean; onHear: () => void }) {
  const { icon, title, about, at, aside, state, opens, sound, notes } = line;
  const openPanel = useOpenPanel();
  const zone = useInPractice();
  const today = useToday();
  const { day, minutes } = zone(at);
  const open = () => {
    if (!opens) return;
    if ("commlog" in opens) void openPanel("commlog", { CommlogNum: opens.commlog });
    else void openPanel("email-compose", { EmailMessageNum: opens.email });
  };
  return (
    <li className={styles.line}>
      <Tile icon={icon} />
      <div className={styles.words}>
        {opens ? (
          <button type="button" className={styles.opens} onClick={open}>
            {title}
          </button>
        ) : (
          <strong>{title}</strong>
        )}
        {about && <span className={styles.about}>{about}</span>}
        {notes.map(({ key, text, who }) => (
          <span key={key} className={styles.about}>
            {`Note${who && ` by ${who}`}: ${text}`}
          </span>
        ))}
        {sound && <Sound sound={sound} isOpen={isHeard} onPress={onHear} />}
      </div>
      <div className={styles.aside}>
        <span>{`${dayWords(day, today)}, ${timeText(minutes)}`}</span>
        {aside && <span>{aside}</span>}
        {state && <Status kind={state.kind}>{state.text}</Status>}
      </div>
    </li>
  );
}

function Sound({
  sound,
  isOpen,
  onPress,
}: {
  sound: NonNullable<Line["sound"]>;
  isOpen: boolean;
  onPress: () => void;
}) {
  const { missing } = useRights();
  const isCall = sound.of === "call";
  return (
    <div className={styles.sound}>
      <Button aria={{ "aria-expanded": isOpen }} {...(isCall && missing("CallRecordingListen"))} onPress={onPress}>
        {isCall ? "Recording" : "Listen"}
      </Button>
      {isOpen && <Player {...sound} />}
    </div>
  );
}

/** A player that is taken off the page would play on, and keep the sound. */
const letGo = (player: HTMLAudioElement | null) => () => {
  player?.pause();
  player?.removeAttribute("src");
};

function Player({ of, number }: NonNullable<Line["sound"]>) {
  const [address, setAddress] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    let made: string | null = null;
    const fetched =
      of === "call"
        ? ask("getCommCallRecording", { Path: { CallNum: number } }, { signal: stop.signal })
        : ask("getCommVoicemailAudio", { Path: { VoicemailNum: number } }, { signal: stop.signal });
    fetched.then(
      ({ data }) => {
        if (stop.signal.aborted) return;
        made = URL.createObjectURL(data as Blob);
        setAddress(made);
      },
      (error: unknown) => {
        if (stop.signal.aborted) return;
        const { title, text } = troubleOf(error);
        setWrong(`${title}. ${text}`);
      },
    );
    return () => {
      stop.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [of, number]);
  if (wrong) return <p role="alert">{wrong}</p>;
  if (!address) return <Loading />;
  return (
    // biome-ignore lint/a11y/useMediaCaption: nobody has written down what was said
    <audio
      ref={letGo}
      controls
      autoPlay
      src={address}
      aria-label={of === "call" ? "Recording of the call" : "Voicemail"}
      onError={() => setWrong("This browser couldn't play it.")}
    />
  );
}
