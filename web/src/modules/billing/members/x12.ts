// SPDX-License-Identifier: AGPL-3.0-or-later
// An X12 file as its segments. Which characters divide it stands in its first line.

export interface Segment {
  id: string;
  /** From 1, as the standard counts them. Empty for what isn't there. */
  get: (element: number) => string;
}
export interface Group {
  /** GS01: what kind of message it is. */
  kind: string;
  transactions: Segment[][];
}
export interface Interchange {
  groups: Group[];
  /** "yyMMdd" and "HHmm", as the sender wrote them. */
  sent: string;
}

const headerLength = 106;
const isHeader = (text: string, at: number): boolean =>
  text.length >= at + headerLength &&
  text.startsWith("ISA", at) &&
  !/[A-Za-z0-9]/.test(text[at + 3] ?? "") &&
  text[at + 103] === text[at + 3];

/** Null: it is no X12. */
export function readX12(raw: string): Interchange | null {
  const text = raw.replace(/^\uFEFF/, "").replace(/[\r\n]/g, "");
  if (!isHeader(text, 0)) return null;
  const groups: Group[] = [];
  let sent = "";
  let [element, end] = ["", ""];
  for (let at = 0; at < text.length; ) {
    // Each interchange in the file names its own characters.
    if (isHeader(text, at)) [element, end] = [text[at + 3] ?? "", text[at + 105] ?? ""];
    const next = text.indexOf(end, at);
    const line = text.slice(at, next < 0 ? text.length : next);
    at = next < 0 ? text.length : next + 1;
    const parts = line.split(element);
    const segment: Segment = { id: (parts[0] ?? "").trim(), get: (which) => parts[which] ?? "" };
    const group = groups.at(-1);
    if (segment.id === "ISA") sent ||= `${segment.get(9)}${segment.get(10)}`;
    else if (segment.id === "GS") groups.push({ kind: segment.get(1), transactions: [] });
    else if (segment.id === "ST") {
      if (!group) return null;
      group.transactions.push([]);
    } else if (!["", "IEA", "GE", "SE", "TA1"].includes(segment.id)) {
      const transaction = group?.transactions.at(-1);
      if (!transaction) return null;
      transaction.push(segment);
    }
  }
  return { groups, sent };
}
