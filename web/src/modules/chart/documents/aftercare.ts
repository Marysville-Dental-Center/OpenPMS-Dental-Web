// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's own aftercare, by procedure code: kept word for word with "Use This Next Time", and used in place of what the language model writes. The
// Windows app keeps it the same way (AftercareTexts.cs): one of the program's own settings for each code, whose value has the codes and the text.
import type { Code } from "./sources";

export interface OwnText {
  CodeNums: readonly number[];
  Text: string;
}
/** One save takes so many settings, and one of them so much. */
export const mostCodes = 20;
const longestValue = 4000;
export const keyOf = (CodeNum: number): string => `VisitAftercare${CodeNum}`;

function parsed(value: string | undefined): OwnText | null {
  if (!value) return null;
  try {
    const { CodeNums, Text } = JSON.parse(value) as Partial<OwnText>;
    return Array.isArray(CodeNums) && typeof Text === "string" && Text.trim() ? { CodeNums, Text } : null;
  } catch {
    // Not one of these.
    return null;
  }
}

/**
 * Those whose codes the visit all had, the one for the most codes first; one whose every code another already covers is left out. `setting`: the value of
 * one of the program's own settings.
 */
export function ownTexts(codes: readonly Code[], setting: (key: string) => string | undefined): OwnText[] {
  const visit = new Set(codes.map((one) => one.CodeNum));
  const all = codes
    .flatMap(({ CodeNum }) => parsed(setting(keyOf(CodeNum))) ?? [])
    .filter(({ CodeNums }) => CodeNums.length > 0 && CodeNums.every((one) => visit.has(one)))
    .toSorted((one, other) => other.CodeNums.length - one.CodeNums.length);
  const chosen: OwnText[] = [];
  for (const one of all) {
    const isCovered = one.CodeNums.every((code) => chosen.some(({ CodeNums }) => CodeNums.includes(code)));
    if (!isCovered) chosen.push(one);
  }
  return chosen;
}

/** As a setting holds it, with the new lines of Windows. */
export const settingValue = ({ CodeNums, Text }: OwnText): string =>
  JSON.stringify({
    CodeNums: [...CodeNums].sort((one, other) => one - other),
    Text: Text.trim().replace(/\r?\n/g, "\r\n"),
  });

export function whyNotKeepFor(own: OwnText): string | undefined {
  if (own.CodeNums.length === 0) return "Tick at least one procedure the text is for.";
  if (own.CodeNums.length > mostCodes) return `One text can be kept for at most ${mostCodes} procedures.`;
  const over = settingValue(own).length - longestValue;
  return over > 0 ? `The text is about ${over} characters too long to keep. Shorten it.` : undefined;
}
