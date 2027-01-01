// SPDX-License-Identifier: AGPL-3.0-or-later
// A before and after as the patient sees it: two pictures of exactly the same size, one over the other, and a line that one moves between them.
import { type CSSProperties, type PointerEvent, useCallback, useRef, useState } from "react";
import { shortDate } from "../../../ui/dates";
import { usePicture } from "../picture";
import styles from "./Compare.module.css";
import { type Comparison, loadSide, type Side } from "./server";

/** What a screen reader says of where the line is. */
export function saidOf(at: number, before: string, after: string): string {
  if (at <= 0) return `Only ${after}`;
  if (at >= 100) return `Only ${before}`;
  return `${before} on the left ${at} percent, ${after} on the rest`;
}

/** "Before · 11/03/2026" */
export const labelOf = ({ Label, DateCreated }: Pick<Side, "Label" | "DateCreated">, showsDates: boolean): string =>
  showsDates && DateCreated ? `${Label} · ${shortDate(DateCreated.slice(0, 10))}` : Label;

/** What the picture of a side is made of. Another frame is another picture, and gets an element of its own. */
export const keyOfSide = (side: Side, aspect: number): string =>
  [side.DocNum, aspect, side.X, side.Y, side.Width, side.Degrees, side.IsFlipped].join(" ");

/** As many pixels as show, also on a screen with fine ones; in steps, so that a window that grows a little asks for nothing. */
const LONGEST = 1280;

export function Compare({
  comparison,
  onStart,
}: {
  comparison: Comparison;
  /** Where the line was left. */
  onStart?: (at: number) => void;
}) {
  const { Before, After, AspectRatio, ShowsDates, StartAt } = comparison;
  const [at, setAt] = useState(StartAt);
  const box = useRef<HTMLDivElement>(null);
  const isHeld = useRef(false);
  const put = (next: number) => {
    const now = Math.round(Math.min(100, Math.max(0, next)));
    setAt(now);
    onStart?.(now);
  };
  const follow = ({ clientX }: PointerEvent) => {
    const { left, width } = (box.current as HTMLDivElement).getBoundingClientRect();
    if (width > 0) put(((clientX - left) / width) * 100);
  };
  const letGo = () => {
    isHeld.current = false;
  };
  return (
    <div className={styles.compare}>
      <div className={styles.labels}>
        <span>{labelOf(Before, ShowsDates)}</span>
        <span>{labelOf(After, ShowsDates)}</span>
      </div>
      <div
        ref={box}
        className={styles.box}
        style={{ aspectRatio: AspectRatio, "--at": `${at}%` } as CSSProperties}
        // On some phones a range only follows when one begins exactly on its knob, so the picture takes the finger as well.
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          isHeld.current = true;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          follow(event);
        }}
        onPointerMove={(event) => isHeld.current && follow(event)}
        onPointerUp={letGo}
        onPointerCancel={letGo}
      >
        <div className={styles.side}>
          <SidePicture key={keyOfSide(After, AspectRatio)} side={After} aspect={AspectRatio} />
        </div>
        <div className={`${styles.side} ${styles.before}`}>
          <SidePicture key={keyOfSide(Before, AspectRatio)} side={Before} aspect={AspectRatio} />
        </div>
        <div className={styles.line}>
          <div className={styles.knob}>
            <svg width="24" height="14" viewBox="0 0 26 16" aria-hidden="true">
              <path
                d="M9 2 3 8l6 6M17 2l6 6-6 6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={at}
          aria-label={`Slide between ${Before.Label} and ${After.Label}`}
          aria-valuetext={saidOf(at, Before.Label, After.Label)}
          onChange={({ target }) => put(Number(target.value))}
        />
      </div>
    </div>
  );
}

/** One side as the server draws it. It fills its place whatever its size is, so a rounded pixel can't push the two apart. */
function SidePicture({ side, aspect }: { side: Side; aspect: number }) {
  const place = useRef<HTMLDivElement>(null);
  const load = useCallback(
    (signal: AbortSignal) => loadSide(side.DocNum, { frame: side, aspect, longest: LONGEST }, signal),
    [side, aspect],
  );
  const picture = usePicture(load, place);
  return (
    <div ref={place} className={styles.side}>
      {picture.is === "here" ? (
        <img src={picture.address} alt="" draggable={false} />
      ) : (
        <span className={styles.none}>
          {picture.is === "waiting" ? "Loading picture" : `${side.Label}: the picture can't be shown`}
        </span>
      )}
    </div>
  );
}
