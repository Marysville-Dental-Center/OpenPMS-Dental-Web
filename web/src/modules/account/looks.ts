// SPDX-License-Identifier: AGPL-3.0-or-later
// How what the rules say looks: a meaning becomes a color here and nowhere else, and each color is made readable.
import { contrast, fromArgb, mix, selectedColor, token } from "../../ui/colors";
import type { Look } from "../../ui/grid/arrange";
import { windowsColors } from "./windows-colors";

const enough = 4.5;
const known = new Map<string, string>();

/** The color, as much darker as it must be to be read on its ground, selected or not. */
export function readable(color: string, ground: string = windowsColors.paper): string {
  const key = `${color} ${ground}`;
  const before = known.get(key);
  if (before) return before;
  const all = [ground, selectedColor(ground, token("--accent-subtle"))];
  const canBeRead = (one: string) => all.every((under) => contrast(one, under) >= enough);
  let ink = color;
  if (!canBeRead(color)) {
    // Between black, which can be read, and the color, which can't: as near to the color as it goes.
    let light = color;
    ink = windowsColors.darkest;
    for (let step = 0; step < 6; step++) {
      const between = mix(ink, light);
      if (canBeRead(between)) ink = between;
      else light = between;
    }
  }
  known.set(key, ink);
  return ink;
}

/** Letters in a color that the practice has chosen; nothing where it has none. */
export function inkOf(argb: number): Look | undefined {
  const color = fromArgb(argb);
  return color ? { ink: readable(color) } : undefined;
}

export const groundOf = (argb: number): Look => {
  const color = fromArgb(argb);
  return color ? { ground: color } : {};
};

const groundOfPlan = (isOvercharged: boolean) => (isOvercharged ? windowsColors.overchargedPlan : undefined);

export function planLook({ isClosed, isOvercharged }: { isClosed: boolean; isOvercharged: boolean }): Look | undefined {
  const ground = groundOfPlan(isOvercharged);
  if (!isClosed && !ground) return undefined;
  return { ...(ground && { ground }), ...(isClosed && { ink: readable(windowsColors.closedPlan, ground) }) };
}
export const due = ({ isOvercharged = false } = {}): Look => ({
  ink: readable(windowsColors.due, groundOfPlan(isOvercharged)),
  isBold: true,
});
export const headOfSuperFamily = (): Look => ({ ink: readable(windowsColors.headOfSuperFamily), isBold: true });
export const fieldWithoutDefinition = (): Look => ({ ink: readable(windowsColors.fieldWithoutDefinition) });
export const orthoHeading: Look = { ground: windowsColors.orthoHeading, isBold: true };
