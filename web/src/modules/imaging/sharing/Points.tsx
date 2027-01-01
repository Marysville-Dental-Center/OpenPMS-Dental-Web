// SPDX-License-Identifier: AGPL-3.0-or-later
// The same two to four places marked in both pictures; the server then lays the one on the other.
import { type KeyboardEvent, type MouseEvent, useState } from "react";
import { Button } from "../../../ui/Button";
import styles from "./Adjust.module.css";

/** In parts of the picture's width and height. */
export interface Mark {
  x: number;
  y: number;
}
export const MOST = 4;

export function Points({
  names,
  pictures,
  isBusy,
  onDone,
  onCancel,
}: {
  names: { Before: string; After: string };
  pictures: { Before: string; After: string };
  isBusy: boolean;
  onDone: (before: readonly Mark[], after: readonly Mark[]) => void;
  onCancel: () => void;
}) {
  const [before, setBefore] = useState<readonly Mark[]>([]);
  const [after, setAfter] = useState<readonly Mark[]>([]);
  const why =
    before.length !== after.length
      ? "Mark the same places in both pictures."
      : before.length < 2
        ? "Mark at least two places in both pictures."
        : undefined;
  return (
    <>
      <div className={styles.tools}>
        <p role="status">
          Click the tips of the same two teeth in both pictures, in the same order. Up to {MOST} places.
        </p>
      </div>
      <div className={`${styles.dark} ${styles.two}`}>
        <Pane name={names.Before} picture={pictures.Before} marks={before} onMarks={setBefore} />
        <Pane name={names.After} picture={pictures.After} marks={after} onMarks={setAfter} />
      </div>
      <div className={styles.tools}>
        <Button kind="primary" why={why} busy={isBusy} onPress={() => onDone(before, after)}>
          Line up
        </Button>
        <Button
          onPress={() => {
            setBefore([]);
            setAfter([]);
          }}
        >
          Begin again
        </Button>
        <Button kind="subtle" onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </>
  );
}

const moves: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const between = (value: number) => Math.min(1, Math.max(0, value));

function Pane({
  name,
  picture,
  marks,
  onMarks,
}: {
  name: string;
  picture: string;
  marks: readonly Mark[];
  onMarks: (marks: readonly Mark[]) => void;
}) {
  /** Where the keys are; null until somebody uses them. */
  const [aim, setAim] = useState<Mark | null>(null);
  const add = (mark: Mark) => marks.length < MOST && onMarks([...marks, mark]);
  const onClick = ({ clientX, clientY, currentTarget }: MouseEvent) => {
    const { left, top, width, height } = currentTarget.getBoundingClientRect();
    if (width > 0 && height > 0) add({ x: between((clientX - left) / width), y: between((clientY - top) / height) });
  };
  const onKey = (event: KeyboardEvent) => {
    const step = moves[event.key];
    const from = aim ?? { x: 0.5, y: 0.5 };
    const by = event.shiftKey ? 0.05 : 0.005;
    if (step) setAim({ x: between(from.x + step[0] * by), y: between(from.y + step[1] * by) });
    else if (event.key === "Enter") add(from);
    else if (event.key === "Backspace") onMarks(marks.slice(0, -1));
    else return;
    event.preventDefault();
  };
  return (
    <div>
      <p className={styles.name}>
        {name}: {marks.length} marked
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: a picture on which one chooses a place */}
      <div
        className={styles.pane}
        role="group"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the keys choose a place
        tabIndex={0}
        aria-label={`${name}: arrow keys move the mark, Enter sets it, Backspace takes the last one away`}
        onClick={onClick}
        onKeyDown={onKey}
        onBlur={() => setAim(null)}
      >
        <img src={picture} alt="" draggable={false} />
        {marks.map((mark, at) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: the first stays the first
            key={at}
            className={styles.mark}
            style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%` }}
          >
            {at + 1}
          </span>
        ))}
        {aim && (
          <span className={styles.mark} style={{ left: `${aim.x * 100}%`, top: `${aim.y * 100}%` }}>
            +
          </span>
        )}
      </div>
    </div>
  );
}
