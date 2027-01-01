// SPDX-License-Identifier: AGPL-3.0-or-later
// A fee in a list: one types over it. It is saved when one leaves it; Enter goes to the next one, Escape brings back what was there.
import { type KeyboardEvent, useState } from "react";
import styles from "./ProcedureCodes.module.css";

export function FeeCell({
  name,
  text,
  color,
  title,
  why,
  cell,
  onDone,
  onMove,
}: {
  /** "EX001, Standard" */
  name: string;
  text: string;
  /** #rrggbb of whose fee it is. */
  color?: string | undefined;
  title?: string | undefined;
  /** Why it can't be typed over. */
  why?: string | undefined;
  /** Its name for `onMove`. */
  cell: string;
  /** False when the field is to show again what was there. */
  onDone: (text: string) => Promise<boolean>;
  onMove: (by: 1 | -1) => void;
}) {
  const [typed, setTyped] = useState(text);
  const [given, setGiven] = useState(text);
  if (text !== given) {
    setGiven(text);
    setTyped(text);
  }
  const done = async () => {
    if (typed.trim() === text || why) return setTyped(text);
    if (!(await onDone(typed))) setTyped(text);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const by = event.key === "Enter" || event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : null;
    if (by) {
      event.preventDefault();
      onMove(by);
    }
    if (event.key !== "Escape" || typed === text) return;
    // Only what was typed is given up, and not the page or panel around it.
    event.stopPropagation();
    event.nativeEvent.stopImmediatePropagation();
    setTyped(text);
  };
  return (
    <span className={styles.fee} title={why ?? title}>
      <input
        data-cell={cell}
        aria-label={name}
        aria-description={why ?? title}
        inputMode="decimal"
        autoComplete="off"
        readOnly={why !== undefined}
        value={typed}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={() => void done()}
        onKeyDown={onKeyDown}
      />
      {color && <span className={styles.dot} style={{ backgroundColor: text ? color : "transparent" }} />}
    </span>
  );
}
