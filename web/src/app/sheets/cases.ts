// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: crates/paper/tests/cases.json as the page reads it. The same file is worked out by crates/paper/tests/cases.rs, which also writes what
// is expected.
import { readFileSync } from "node:fs";
import type { Align } from "./letters";
import { type Content, type Growth, type Layout, laidOut, type Page, type Placed, type Whole } from "./measure";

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
  whole?: Whole;
  kind?: "line" | "emptyTable" | "signature";
}
export interface Case {
  name: string;
  width: number;
  height: number;
  onePage?: boolean;
  landscape?: boolean;
  prescribed?: "One" | "Several";
  fields: readonly Given[];
  /** For each page its marks, each a line of words: "text X BASELINE SIZE whole: words", "line X Y X Y". */
  pages: readonly (readonly string[])[];
  /** Texts without room: without these there is no paper, and no pages here. "apart": a prescription on two papers. */
  refused?: readonly string[];
  /** And these are cut. */
  cut?: readonly string[];
}

export const casesFile = "../crates/paper/tests/cases.json";
export const readCases = (): readonly Case[] => JSON.parse(readFileSync(casesFile, "utf8")).cases;

const contentOf = ({ text, font = "", size = 0, bold = false, align = "Left", whole, kind }: Given): Content => {
  if (text !== undefined)
    return { kind: "text", text, font: { family: font, size, isBold: bold }, align, ...(whole && { whole }) };
  if (kind === "emptyTable") return { kind: "table", heightAt: () => 0, mayVanish: true };
  return { kind: kind === "signature" ? "signature" : "line" };
};
export const layoutOf = ({
  width,
  height,
  onePage = false,
  landscape = false,
  prescribed,
  fields,
}: Case): Layout<Given["kind"]> => ({
  width,
  height,
  isOnePage: onePage,
  isLandscape: landscape,
  prescribed,
  fields: fields.map(
    (given): Placed<Given["kind"]> => ({
      key: given.kind,
      x: given.x,
      y: given.y,
      width: given.width,
      height: given.height,
      growth: given.growth ?? "None",
      content: contentOf(given),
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
export function workedOut(one: Case): Required<Pick<Case, "pages" | "refused" | "cut">> {
  const { pages, refused, isApart, cut } = laidOut(layoutOf(one));
  if (isApart) return { pages: [], refused: ["apart"], cut: [] };
  return refused.length > 0 ? { pages: [], refused, cut: [] } : { pages: pages.map(marksOf), refused, cut };
}
