// SPDX-License-Identifier: AGPL-3.0-or-later
// The colors of this module that no practice chooses, and how they are made readable. The practice's own come from its lists.
import { contrast, fromArgb, selectedColor, textOn, token } from "../../ui/colors";
import type { Look } from "../../ui/grid/arrange";

const named = {
  Red: "#ff0000",
  Firebrick: "#b22222",
  OrangeRed: "#ff4500",
  DarkSlateGray: "#2f4f4f",
  Gray: "#808080",
  LightSalmon: "#ffa07a",
};

const darker = (color: string): string =>
  `#${[1, 3, 5]
    .map((at) => Math.trunc(Number.parseInt(color.slice(at, at + 2), 16) * 0.94))
    .map((part) => part.toString(16).padStart(2, "0"))
    .join("")}`;

const enough = 4.5;
const known = new Map<string, string>();

/** The color, as much darker as it must be to be read on its ground, selected or not. */
export function ink(name: Exclude<keyof typeof named, "LightSalmon">, ground = "#ffffff"): string {
  const key = `${name} ${ground}`;
  const before = known.get(key);
  if (before) return before;
  const grounds = [ground, selectedColor(ground, token("--accent-subtle"))];
  const canBeRead = (color: string) => grounds.every((one) => contrast(color, one) >= enough);
  let color = named[name];
  for (let step = 0; step < 40 && !canBeRead(color); step++) color = darker(color);
  if (!canBeRead(color)) color = textOn(ground);
  known.set(key, color);
  return color;
}

/** The ground that the practice has chosen; nothing where it has none. */
export const ground = (argb: number): Look | undefined => {
  const color = fromArgb(argb);
  return color ? { ground: color } : undefined;
};

/** Before today: a recall that is due. */
export const overdue = (): Look => ({ ink: ink("Firebrick"), isBold: true });
export const note = (): Look => ({ ink: ink("Red"), isBold: true });
export const head = (): Look => ({ ink: ink("OrangeRed"), isBold: true });
export const pending = (ground?: string): Look => ({ ink: ink("Gray", ground) });
export const ended: Look = { ground: named.LightSalmon, isBold: true };
