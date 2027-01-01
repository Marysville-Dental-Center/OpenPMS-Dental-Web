// SPDX-License-Identifier: AGPL-3.0-or-later
// Texts of the API name a record by its number. Where it says too how staff know the record, that takes the number's place.
import type { Schemas } from "../../api/types";

export type Reference = Schemas["RecordReference"];

const letters = /[\p{L}\p{N}]/u;
const isEdge = (text: string, at: number): boolean => at < 0 || at >= text.length || !letters.test(text[at] ?? "");

/** The references in the order in which they take their place: "claim 12" must not be found within "claim 123", nor in a name put in. */
export function named(text: string, references: readonly Reference[] | undefined): string {
  const names = (references ?? [])
    .filter(({ Name, Text }) => Name !== undefined && Text !== "")
    .toSorted((a, b) => b.Text.length - a.Text.length);
  let result = "";
  for (let at = 0; at < text.length; ) {
    const found = names.find(
      ({ Text }) => text.startsWith(Text, at) && isEdge(text, at - 1) && isEdge(text, at + Text.length),
    );
    result += found?.Name ?? text[at];
    at += found?.Text.length ?? 1;
  }
  return result;
}

/** The detail of a refusal, its records by their names. */
export const namedOfProblem = ({ detail, references }: Schemas["Problem"]): string =>
  named(
    detail ?? "",
    references?.map(({ kind, num, text, name }) => ({
      Kind: kind,
      Num: num,
      Text: text,
      ...(name !== undefined && { Name: name }),
    })),
  );
