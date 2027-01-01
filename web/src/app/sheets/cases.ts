// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: crates/paper/tests/cases.json as the page reads it. The same file is worked out by crates/paper/tests/cases.rs, which also writes what
// is expected.
import { readFileSync } from "node:fs";
import type { Align } from "./letters";
import { type Content, type Growth, type Layout, type Page, type Placed, pagesOf } from "./measure";

interface Given {
  x: number;
  y: number;
  width: number;
  height: number;
  growth?: Growth;
  /** With these a text, otherwise one of the kinds. */
  text?: string;
  font?: string;
  size?: number;
  bold?: boolean;
  align?: Align;
  kind?: "line" | "emptyTable" | "signature";
}
export interface Case {
  name: string;
  width: number;
  height: number;
  onePage?: boolean;
  /** Who can't do it yet: "crate". */
  waits?: string;
  fields: readonly Given[];
  /** For each page its marks, each a line of words: "text X BASELINE SIZE whole: words", "line X Y X Y". */
  pages: readonly (readonly string[])[];
}

export const casesFile = "../crates/paper/tests/cases.json";
export const readCases = (): readonly Case[] => JSON.parse(readFileSync(casesFile, "utf8")).cases;

const contentOf = ({ text, font = "", size = 0, bold = false, align = "Left", kind }: Given): Content => {
  if (text !== undefined) return { kind: "text", text, font: { family: font, size, isBold: bold }, align };
  if (kind === "emptyTable") return { kind: "table", heightAt: () => 0, mayVanish: true };
  return { kind: kind === "signature" ? "strokes" : "line" };
};
export const layoutOf = ({ width, height, onePage = false, fields }: Case): Layout<Given["kind"]> => ({
  width,
  height,
  isOnePage: onePage,
  fields: fields.map(
    (given): Placed<Given["kind"]> => ({
      key: given.kind,
      x: given.x,
      y: given.y,
      width: given.width,
      height: given.height,
      growth: given.growth ?? "None",
      content: contentOf(given),
      isSignature: given.kind === "signature",
    }),
  ),
});

const number = (value: number) => value.toFixed(4);
const marksOf = ({ fields }: Page<Given["kind"]>): readonly string[] =>
  fields.flatMap(({ key, x, y, width, height, pieces, letters }) => {
    if (key === "line") return [`line ${[x, y, x + width, y + height].map(number).join(" ")}`];
    if (key === "signature") return [`signature ${[x, y, x + width, y + height].map(number).join(" ")}`];
    return pieces.map(
      (one) =>
        `text ${[one.x, one.baseline, letters?.size ?? 0].map(number).join(" ")} ${one.cut ? "cut" : "whole"}: ${one.text}`,
    );
  });
export const workedOut = (one: Case): readonly (readonly string[])[] => pagesOf(layoutOf(one)).map(marksOf);
