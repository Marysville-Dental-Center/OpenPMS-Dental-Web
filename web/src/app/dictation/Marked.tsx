// SPDX-License-Identifier: AGPL-3.0-or-later
// A text in its sentences, each of which shows the words that it rests on, and beside it what was said.
import { useEffect, useRef } from "react";
import { Bar } from "../../ui/Bar";
import styles from "./Dictation.module.css";
import { markWords, type Quote, type Sentence } from "./draft";
import { recording } from "./recording";
import { lengthText } from "./sound";

export function Sentences({
  sentences,
  between = " ",
  chosen,
  onChoose,
}: {
  sentences: readonly Sentence[];
  between?: string;
  chosen: Sentence | null;
  onChoose: (sentence: Sentence) => void;
}) {
  return (
    <p className={styles.text}>
      {sentences.map((one, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the same sentence can stand there twice
        <span key={at}>
          {at > 0 && between}
          <button
            type="button"
            className={`${styles.sentence} ${one.mark ? styles.marked : ""}`}
            aria-current={one === chosen}
            title={one.mark ? markWords[one.mark] : undefined}
            onClick={() => onChoose(one)}
          >
            {one.text}
            {one.mark && <span className="only-read">{` (${markWords[one.mark]})`}</span>}
          </button>
        </span>
      ))}
    </p>
  );
}

/** That it was interrupted, and where. Nothing for any other. */
export function Missing({ JobNum }: { JobNum: number }) {
  const gaps = recording.missingIn(JobNum);
  if (gaps.length === 0) return null;
  return (
    <Bar kind="warning">
      {`The recording was interrupted at ${gaps.map((one) => lengthText(one)).join(" and ")}. Up to 10 seconds may be missing there.`}
    </Bar>
  );
}

/** What was said, as it was written out, with the words of the chosen sentence marked. The service doesn't tell who of several people spoke. */
export function Said({
  transcript,
  quotes,
  isVisit,
}: {
  transcript: string;
  quotes: readonly Quote[];
  isVisit: boolean;
}) {
  const box = useRef<HTMLElement>(null);
  const [first] = quotes;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another quote is another place
  useEffect(() => {
    box.current?.querySelector("mark")?.scrollIntoView?.({ block: "nearest" });
  }, [first]);
  const places = quotes
    .filter(({ at, length }) => at >= 0 && length > 0 && at + length <= transcript.length)
    .toSorted((one, other) => one.at - other.at);
  const parts: { text: string; isQuote: boolean; at: number }[] = [];
  let done = 0;
  for (const { at, length } of places) {
    if (at < done) continue;
    parts.push({ text: transcript.slice(done, at), isQuote: false, at: done });
    parts.push({ text: transcript.slice(at, at + length), isQuote: true, at });
    done = at + length;
  }
  parts.push({ text: transcript.slice(done), isQuote: false, at: done });
  return (
    <section ref={box} aria-label="What was said">
      <p className={styles.quiet}>
        <strong>What was said</strong>
        {first?.start != null && ` ${lengthText(first.start)}`}
        {isVisit && ". Who spoke isn't told: the recording is written out without names."}
      </p>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long text is scrolled with the keys too */}
      <section className={styles.said} tabIndex={0} aria-label="The text">
        {parts.map(({ text, isQuote, at }) =>
          isQuote ? <mark key={`${at} marked`}>{text}</mark> : <span key={at}>{text}</span>,
        )}
      </section>
    </section>
  );
}
