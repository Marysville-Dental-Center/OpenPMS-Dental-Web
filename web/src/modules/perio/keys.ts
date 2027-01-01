// SPDX-License-Identifier: AGPL-3.0-or-later
// The keys of the perio chart, the old ones, and what each does. The buttons of the number pad do the same.
import type { KeyBinding } from "../../ui/keys";
import type { Flag } from "./chart";
import {
  cleared,
  type Digit,
  type Entering,
  flagged,
  type Side,
  tenPressed,
  typed,
  undone,
  wentAside,
  wentBack,
  wentToRow,
} from "./entering";
import type { Measured } from "./places";

export type Act =
  | { do: "number"; key: Digit }
  | { do: "ten" }
  | { do: "flag"; flag: Flag }
  | { do: "row"; kind: Measured }
  | { do: "go"; side: Side }
  | { do: "back" }
  | { do: "clear" }
  | { do: "undo" };

export function acted(now: Entering, act: Act): Entering {
  switch (act.do) {
    case "number":
      return typed(now, act.key);
    case "ten":
      return tenPressed(now);
    case "flag":
      return flagged(now, act.flag);
    case "row":
      return wentToRow(now, act.kind);
    case "go":
      return wentAside(now, act.side);
    case "back":
      return wentBack(now);
    case "clear":
      return cleared(now);
    case "undo":
      return undone(now);
  }
}

const digits = Array.from({ length: 10 }, (_, digit) => digit);
const fixed: readonly (readonly [keys: string, does: string, act: Act])[] = [
  ["B", "Bleeding; also the space bar", { do: "flag", flag: "bleeding" }],
  ["S", "Suppuration", { do: "flag", flag: "suppuration" }],
  ["P", "Plaque", { do: "flag", flag: "plaque" }],
  ["C", "Calculus", { do: "flag", flag: "calculus" }],
  [".", "To the row Probing", { do: "row", kind: "Probing" }],
  ["G", "To the row Ging Marg", { do: "row", kind: "GingMargin" }],
  ["J", "To the row MGJ", { do: "row", kind: "MGJ" }],
  ["F", "To the row Furc", { do: "row", kind: "Furcation" }],
  ["M", "To the row Mobility", { do: "row", kind: "Mobility" }],
  ["Backspace", "Back, and take out the number there", { do: "back" }],
  ["Delete", "Take out the number", { do: "clear" }],
  ["ArrowLeft", "One place to the left", { do: "go", side: "left" }],
  ["ArrowRight", "One place to the right", { do: "go", side: "right" }],
  ["ArrowUp", "One row up", { do: "go", side: "up" }],
  ["ArrowDown", "One row down", { do: "go", side: "down" }],
  ["Ctrl+Z", "Undo the last number or mark", { do: "undo" }],
];

/** The space bar marks bleeding too, but only in the chart itself: on a button it presses the button. */
export const spaceBar: Act = { do: "flag", flag: "bleeding" };

/** For `useKeys`. Not while a note is typed: there Ctrl+Z belongs to the note. */
export const bindingsOf = (run: (act: Act) => void): readonly KeyBinding[] => [
  ...digits.map((digit) => ({
    keys: String(digit),
    does: `Enter ${digit}`,
    run: () => run({ do: "number", key: { digit } }),
  })),
  ...digits.map((digit) => ({
    keys: `Ctrl+${digit}`,
    does: `Enter ${10 + digit}; in the row Ging Marg +${digit}`,
    run: () => run({ do: "number", key: { digit, withControl: true } }),
  })),
  ...fixed.map(([keys, does, act]) => ({ keys, does, run: () => run(act) })),
];
