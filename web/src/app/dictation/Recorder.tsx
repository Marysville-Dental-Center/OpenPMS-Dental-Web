// SPDX-License-Identifier: AGPL-3.0-or-later
// How a recording looks while it runs: that it does, how long, how loud, and what stands in its way.
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import styles from "./Dictation.module.css";
import type { Recording, State } from "./recording";
import { warned } from "./recording";
import { pauseWords } from "./Sign";
import { lengthText } from "./sound";

/** The last seconds, the newest at the right. A picture only: the words beside it say the same. */
function Levels({ levels }: { levels: readonly number[] }) {
  const width = 60;
  return (
    <div className={styles.levels}>
      <svg viewBox={`0 0 ${width * 8} 40`} preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: width }, (_, at) => {
          const height = 2 + (levels[at - (width - levels.length)] ?? 0) * 34;
          // biome-ignore lint/suspicious/noArrayIndexKey: each line has its place and nothing else
          return <line key={at} x1={at * 8 + 4} x2={at * 8 + 4} y1={20 - height / 2} y2={20 + height / 2} />;
        })}
      </svg>
    </div>
  );
}

const phaseWords: Partial<Record<State["phase"], string>> = {
  starting: "Starting the microphone",
  on: "Recording",
  paused: "Paused",
  ending: "Sending the recording",
};

export function Recorder({ state, recording }: { state: State; recording: Recording }) {
  const { phase, seconds, maxSeconds, isSilent, isOffline, canRetry, says, pause, isLong, levels, canKeep } = state;
  const left = maxSeconds - seconds;
  return (
    <>
      <div className={styles.recorder}>
        <div className={styles.now}>
          <span className={`${styles.dot} ${phase === "on" ? "" : styles.still}`} />
          <strong role="status">{phaseWords[phase] ?? ""}</strong>
          <time>{lengthText(seconds)}</time>
        </div>
        <Levels levels={levels} />
      </div>
      {phase === "paused" && pause && <Bar kind="info">{pauseWords[pause]}</Bar>}
      {isLong && (
        <Bar kind="warning" actions={<Button onPress={recording.stay}>Yes, Wait</Button>}>
          Is anybody still there? In a minute it is stopped and sent.
        </Bar>
      )}
      {phase === "on" && isSilent && (
        <Bar kind="warning">No sound from the microphone. Check that it is on, and the one that the browser uses.</Bar>
      )}
      {isOffline && !canRetry && (
        <Bar kind="warning">
          The server can't be reached. What you say waits on this page until it can, 5 minutes at most.
        </Bar>
      )}
      {(phase === "on" || phase === "paused") && left <= warned && (
        <Bar kind="warning">{`The recording stops by itself at ${Math.round(maxSeconds / 60)} minutes: ${lengthText(left)} left.`}</Bar>
      )}
      {canRetry && (
        <Bar kind="danger" actions={<Button onPress={() => void recording.retry()}>Retry</Button>}>
          {`${says ?? ""} Retry sends the same; it never makes a second one.`}
        </Bar>
      )}
      {(phase === "on" || phase === "paused" || phase === "starting") && (
        <p className={styles.quiet}>
          {canKeep
            ? "When you leave or lock this page the recording stops. What was said is kept on the practice's server for 30 minutes, for you alone: go on, or finish it. Then it is deleted. Nothing of it is written to this computer."
            : "This recording is thrown away when you leave or lock this page before it is sent. Nothing of it is kept in the browser."}
        </p>
      )}
    </>
  );
}
