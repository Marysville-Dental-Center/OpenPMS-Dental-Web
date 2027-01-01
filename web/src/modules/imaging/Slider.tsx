// SPDX-License-Identifier: AGPL-3.0-or-later
import { type CSSProperties, useEffect, useId, useRef } from "react";
import styles from "./Slider.module.css";

/** So long the arrow keys must rest before it counts as let go, in milliseconds. */
const REST = 300;

/**
 * A slider with its name and its value above it. `onValue` hears each step with isSettled false, and once with true when the slider is let go:
 * save then. With the keys it is let go when they rest, or when somebody leaves it.
 */
export function Slider({
  name,
  low,
  high,
  step,
  value,
  text,
  isFixed,
  describedBy,
  isQuiet = false,
  onValue,
}: {
  name: string;
  low: number;
  high: number;
  step: number;
  value: number;
  /** The value in words: "+12", "Low". */
  text: string;
  /** It can be reached, and `describedBy` names the words that say why it doesn't move. */
  isFixed: boolean;
  describedBy?: string | undefined;
  /** It moves by itself, and each step of that isn't read out. */
  isQuiet?: boolean;
  onValue: (value: number, isSettled: boolean) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onValue);
  latest.current = onValue;
  const isHeld = useRef(false);
  /** What was tried and not yet saved, and the clock that waits for more of it. */
  const open = useRef<{ value: number; rest?: ReturnType<typeof setTimeout> | undefined } | null>(null);

  useEffect(() => {
    const element = input.current;
    const settle = () => {
      const now = open.current;
      if (!now) return;
      clearTimeout(now.rest);
      open.current = null;
      latest.current(now.value, true);
    };
    // React's onChange is the browser's "input" and comes for each step. The browser's "change" comes when the mouse lets go, but with the
    // keys after each step.
    const change = () => {
      if (isHeld.current || !open.current) settle();
      else {
        clearTimeout(open.current.rest);
        open.current.rest = setTimeout(settle, REST);
      }
      isHeld.current = false;
    };
    element?.addEventListener("change", change);
    element?.addEventListener("blur", settle);
    return () => {
      element?.removeEventListener("change", change);
      element?.removeEventListener("blur", settle);
      // Who goes to the next image at once doesn't lose it.
      settle();
    };
  }, []);

  return (
    <div className={styles.slider}>
      <label htmlFor={id}>{name}</label>
      <output htmlFor={id} aria-live={isQuiet ? "off" : undefined}>
        {text}
      </output>
      <input
        ref={input}
        id={id}
        type="range"
        min={low}
        max={high}
        step={step}
        value={value}
        style={{ "--part": (value - low) / (high - low) } as CSSProperties}
        aria-valuetext={text}
        aria-disabled={isFixed || undefined}
        aria-describedby={describedBy}
        onPointerDown={() => {
          isHeld.current = true;
        }}
        onChange={(event) => {
          if (isFixed) return;
          const next = event.target.valueAsNumber;
          clearTimeout(open.current?.rest);
          open.current = { value: next };
          onValue(next, false);
        }}
      />
    </div>
  );
}
