// SPDX-License-Identifier: AGPL-3.0-or-later
// The words for a text of a layout that needs more room than its field has. It ends at the foot of the field, so its end isn't on the paper; whoever prints is asked
// before (usePrintSheets.tsx), and a prescription that lacks a part of what is prescribed isn't printed at all.

const counted = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`);

/** In a list, for so many texts of a layout. */
export const markOf = (texts: number): string => counted(texts, "text doesn't fit", "texts don't fit");

/** Over the names of these texts, and of each how many lines. */
export const words = {
  title: "Texts that don't fit",
  about: "Their place is too low, so their end isn't on the paper.",
  of: (lines: number): string => counted(lines, "line is missing", "lines are missing"),
};

/** For whoever prints, in the browser or the web server's PDF: fonts that nobody has. */
export const fontWords = (fonts: readonly string[]): string =>
  `The layout asks for ${fonts.length === 1 ? "a font" : "fonts"} that the web app doesn't have: ${fonts.join(", ")}. The nearest one is printed instead, so lines can end elsewhere than in the Windows app.`;
