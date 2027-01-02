// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody sees while charting by voice: whether it listens, what was heard last with the places where it went, and then where the next numbers go,
// or what has to be said first. A wrong number is taken back with the button beside it.

import { useEffect, useRef } from "react";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import type { Numbering } from "../../../ui/tooth-chart/teeth";
import { numberAt, numberText } from "../chart";
import type { Entering } from "../entering";
import { type Cell, type GingMarginTerm, isFacial, type Kind, siteOf, toothName, toothOf } from "../places";
import { type Mark, type PerioVoice, type Shown, words } from "./session";
import { useShown } from "./useVoice";
import styles from "./VoicePanel.module.css";

const sideOf = (cell: Cell, numbering: Numbering) =>
  `${toothName(toothOf(cell), numbering)} ${isFacial(cell.section) ? "facial" : "lingual"}`;
const listed = (texts: readonly string[]) => {
  const all = [...new Set(texts)];
  return all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
};
const rows: Partial<Record<Kind, string>> = {
  Probing: "Probing",
  MGJ: "MGJ",
  Furcation: "Furcation",
  Mobility: "Mobility",
};
const placeOf = (cell: Cell) =>
  cell.kind === "Mobility" ? "" : ({ D: "distal", M: "mesial" }[siteOf(cell).slice(0, -1)] ?? "middle");

/** "14 facial: 3 2 3", by side and row. */
function writtenText(
  written: readonly Cell[],
  { chart }: Entering,
  numbering: Numbering,
  term: GingMarginTerm,
): string {
  const sides = new Map<string, string[]>();
  for (const cell of written) {
    const row = cell.kind === "Probing" ? "" : `, ${rows[cell.kind] ?? term}`;
    const name = `${sideOf(cell, numbering)}${row}`;
    sides.set(name, [...(sides.get(name) ?? []), numberText(cell.kind, numberAt(chart, cell)) || "–"]);
  }
  return [...sides].map(([name, numbers]) => `${name}: ${numbers.join(" ")}`).join("; ");
}

/** What somebody has to look at, two at a time. */
export function marksText(marks: readonly Mark[], numbering: Numbering): string {
  const sides = ({ readings }: Pick<Mark, "readings">) => listed(readings.map(({ cell }) => sideOf(cell, numbering)));
  const numbers = ({ readings }: Mark) => readings.map(({ cell, number }) => numberText(cell.kind, number)).join(" ");
  const of = (kind: Mark["kind"]) => marks.filter((one) => one.kind === kind);
  const checks = of("Check").flatMap(({ readings }) => readings);
  const all = [
    ...of("MaybeTooth").map(
      (one) => `Tooth ${toothName(one.tooth ?? 0, numbering)}? Heard as ${numbers(one)} at ${sides(one)}.`,
    ),
    ...of("High").map((one) => `${numbers(one)} at ${sides(one)}: is that right?`),
    ...(checks.length > 0 ? [`Check ${sides({ readings: checks })}: a number may have been missed.`] : []),
  ];
  const more = all.length > 2 ? ` And ${all.length - 2} more, marked in the chart.` : "";
  return all.slice(0, 2).join(" ") + more;
}

function stateOf({ state, isPausedByVoice }: Shown): string {
  if (state === "listening") return isPausedByVoice ? "Paused" : "Listening";
  return {
    off: "Off",
    starting: "Starting the microphone",
    paused: "Paused",
    speaking: "Speaking: not listening",
    finishing: "Reading the last words",
  }[state];
}

export function VoicePanel({
  voice,
  entering,
  numbering,
  term,
}: {
  voice: PerioVoice;
  entering: Entering | null;
  numbering: Numbering;
  term: GingMarginTerm;
}) {
  const shown = useShown(voice);
  const { state, end, notice, heard, isEntered, written, marks, skippedQuestion, isPausedByVoice, waiting } = shown;
  const question = state === "finishing" ? null : shown.question;
  const place = useRef<HTMLDivElement>(null);
  // The keyboard begins at the answer that loses nothing, but for who types in a field.
  useEffect(() => {
    if (question && !document.activeElement?.matches("textarea, input, select, [contenteditable]"))
      place.current?.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
  }, [question]);
  const isOff = state === "off";
  if (isOff && !end && marks.length === 0) return null;
  const isListening = state === "listening" && !isPausedByVoice;
  const isPaused = state === "paused" || isPausedByVoice;
  const cell = entering?.cells.length === 1 ? entering.cells[0] : undefined;
  const wanted = shown.say ?? (cell ? null : "Say the tooth and side");
  const next = () => {
    if (isOff) return { large: "Not listening", more: "Nothing you say is entered." };
    if (question) {
      const byVoice = isListening ? 'Say "go on" or "new one", or press it. ' : "";
      return { large: question, more: `${byVoice}Until then no number that is said is entered.` };
    }
    if (isPausedByVoice) return { large: "Paused", more: 'Say "start listening", or press Resume.' };
    if (isPaused) return { large: "Paused", more: "Nothing is heard until you press Resume." };
    if (state !== "listening") return { large: "Wait", more: "" };
    if (wanted) return { large: wanted, more: "Nothing is entered until then. You can also click a place." };
    if (!cell || shown.isAtEnd) return { large: "The end of the chart", more: "" };
    const more = [rows[cell.kind] ?? term, placeOf(cell)].filter(Boolean).join(", ");
    return { large: sideOf(cell, numbering), more };
  };
  const { large, more } = next();
  return (
    <div ref={place} className={styles.place}>
      <Card
        title="Voice Charting"
        actions={
          <span className={`${styles.state} ${isListening ? styles.on : ""}`}>
            <i style={{ "--level": shown.level } as React.CSSProperties} aria-hidden="true" />
            {stateOf(shown)}
          </span>
        }
      >
        <div className={styles.talk}>
          <div className={styles.told}>
            {heard && !isOff && (
              <div className={styles.heard}>
                <p>
                  <span className={styles.quiet}>Heard: </span>
                  {heard.slice(0, 120)}
                </p>
                {isEntered && entering && written.length > 0 && (
                  <p className={styles.written}>
                    <strong>{writtenText(written, entering, numbering, term)}</strong>
                    <Button kind="link" onPress={() => voice.press("undo")}>
                      Undo
                    </Button>
                  </p>
                )}
              </div>
            )}
            {notice && !isOff && <p className={styles.notice}>{notice}</p>}
            <p className={`${styles.next} ${question || wanted || isOff ? styles.alarm : ""}`} role="status">
              <strong>{large}</strong>
              <span>{more}</span>
            </p>
            {question && (
              <div className={styles.buttons}>
                <Button kind="primary" isFirst onPress={() => voice.reply("goOn")}>
                  Go On with Today's
                </Button>
                <Button onPress={() => voice.reply("new")}>New One</Button>
              </div>
            )}
            {waiting > 2 && <p className={styles.quiet}>{`${waiting} phrases are still being read.`}</p>}
          </div>
          {/* Before the questions, so that they stay in sight however long those are. */}
          {!isOff && (
            <div className={styles.buttons}>
              {isPaused ? (
                <Button kind="primary" onPress={() => void voice.resume()}>
                  Resume
                </Button>
              ) : (
                <Button onPress={() => voice.pause()}>Pause</Button>
              )}
              {!question && <Button onPress={() => voice.press("back")}>Back</Button>}
              {!question && <Button onPress={() => voice.press("next tooth")}>Next Tooth</Button>}
              <Button onPress={() => voice.press("repeat")}>Repeat</Button>
              <Button onPress={() => voice.stop()}>Stop</Button>
            </div>
          )}
        </div>
        {end && isOff && (
          <Bar
            kind="warning"
            actions={
              <>
                <Button onPress={() => void voice.start()}>Start again</Button>
                <Button onPress={() => voice.dismiss()}>Close</Button>
              </>
            }
          >
            {end === words.offline || end === words.busy ? `${end} Until it is back, type the numbers.` : end}
          </Bar>
        )}
        {skippedQuestion && !isOff && (
          <Bar kind="warning" actions={<Button onPress={() => voice.skippedTeethConfirmed()}>They Are Right</Button>}>
            {skippedQuestion}
          </Bar>
        )}
        {marks.length > 0 && (
          <Bar kind="warning" actions={<Button onPress={() => voice.marksChecked()}>Checked</Button>}>
            {marksText(marks, numbering)}
          </Bar>
        )}
      </Card>
    </div>
  );
}
