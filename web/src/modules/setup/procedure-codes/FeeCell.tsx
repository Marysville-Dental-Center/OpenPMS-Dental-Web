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
  onDone: (text: string) => Promise<boolean>;
  onMove: (by: 1 | -1) => void;
}) {
  /** What is typed, and the fee over which it is typed: with that it is saved, also when a colleague's came meanwhile. */
  const [now, setNow] = useState<{ typed: string; over: string; save: typeof onDone } | null>(null);
  const typed = now?.typed ?? text;
  const done = async () => {
    if (now && now.typed.trim() !== now.over && !why) await now.save(now.typed);
    setNow(null);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const by = event.key === "Enter" || event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : null;
    if (by) {
      event.preventDefault();
      onMove(by);
    }
    if (event.key !== "Escape" || !now) return;
    // Only what was typed is given up, and not the page or panel around it.
    event.stopPropagation();
    event.nativeEvent.stopImmediatePropagation();
    setNow(null);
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
        onChange={(event) => setNow({ typed: event.target.value, over: now?.over ?? text, save: now?.save ?? onDone })}
        onBlur={() => void done()}
        onKeyDown={onKeyDown}
      />
      {color && <span className={styles.dot} style={{ backgroundColor: text ? color : "transparent" }} />}
    </span>
  );
}
