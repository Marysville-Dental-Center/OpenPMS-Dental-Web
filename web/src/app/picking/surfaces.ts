// SPDX-License-Identifier: AGPL-3.0-or-later
// The surfaces as one clicks or types them, and as they are stored: M, O or I, D, B or F, V for the band at the gum line of the cheek's side, L;
// the band at the tongue's side is L with a mark of its own (UpdateSurf and SurfFromDisplayCharting in the Windows app).
import { isFront, type ToothId } from "../../ui/tooth-chart/teeth";

export type SurfaceButton = "M" | "OI" | "D" | "BF" | "L" | "B5" | "L5";
export type Pressed = ReadonlySet<SurfaceButton>;

export const surfaceButtons: readonly SurfaceButton[] = ["M", "OI", "D", "BF", "L", "B5", "L5"];
export const noSurfaces: Pressed = new Set();

/** As stored. `isLingualClassV` marks its L. */
export interface Surfaces {
  letters: string;
  isLingualClassV: boolean;
}

/** What stands on a button: the first of the selected teeth decides between O and I, B and F. */
export function surfaceLabel(button: SurfaceButton, tooth: ToothId | undefined, isCanada = false): string {
  const isAtFront = tooth !== undefined && isFront(tooth);
  if (button === "OI") return tooth === undefined ? "O/I" : isAtFront ? "I" : "O";
  const cheek = tooth === undefined ? (isCanada ? "B/V" : "B/F") : isAtFront ? (isCanada ? "V" : "F") : "B";
  if (button === "BF") return cheek;
  return button === "B5" ? (isCanada ? "5" : `${isAtFront ? "F" : "B"}5`) : button;
}

/** One is clicked. L and L5 put each other out. */
export function pressed(now: Pressed, button: SurfaceButton): Pressed {
  const next = new Set(now);
  if (next.delete(button)) return next;
  if (button === "L") next.delete("L5");
  if (button === "L5") next.delete("L");
  return next.add(button);
}

/** Null when none is pressed. */
export function storedOf(now: Pressed, tooth: ToothId | undefined): Surfaces | null {
  if (now.size === 0) return null;
  const isAtFront = tooth !== undefined && isFront(tooth);
  const letter: Readonly<Record<SurfaceButton, string>> = {
    M: "M",
    OI: isAtFront ? "I" : "O",
    D: "D",
    BF: isAtFront ? "F" : "B",
    B5: "V",
    L: "L",
    L5: "L",
  };
  const letters = surfaceButtons.filter((button) => now.has(button)).map((button) => letter[button]);
  return { letters: letters.join(""), isLingualClassV: now.has("L5") };
}

/** The buttons that stand for what was typed, so that one sees it on them. */
export function buttonsOf({ letters, isLingualClassV }: Surfaces): Pressed {
  const button: Readonly<Record<string, SurfaceButton>> = {
    M: "M",
    O: "OI",
    I: "OI",
    D: "D",
    B: "BF",
    F: "BF",
    V: "B5",
    L: isLingualClassV ? "L5" : "L",
  };
  return new Set([...letters].flatMap((letter) => button[letter] ?? []));
}

/** "mo", "b5", "mol5". Null for a word that is something else. A 5 alone is the band of the cheek's side, as in Canada. */
export function readSurfaces(word: string): Surfaces | null {
  const found = word.toUpperCase().match(/^(?:[BF]5|L5|[MOIDBFVL]|5$)+$/);
  if (!found) return null;
  const parts: readonly string[] = word.toUpperCase().match(/[BFL]5|[MOIDBFVL5]/g) ?? [];
  const letters = new Set(parts.map((part) => (/^([BF]?5|V)$/.test(part) ? "V" : (part[0] ?? ""))));
  // Twice the same is a slip of the finger and not a surface.
  if (letters.size !== parts.length) return null;
  // No tooth has both.
  if ((letters.has("O") && letters.has("I")) || (letters.has("B") && letters.has("F"))) return null;
  return { letters: [...letters].join(""), isLingualClassV: parts.includes("L5") };
}
