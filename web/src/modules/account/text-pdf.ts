// SPDX-License-Identifier: AGPL-3.0-or-later
// A text as a PDF, line by line in letters of one width: a strip for a receipt, or pages.

/** Points to the inch. */
export const inch = 72;
/** Of Courier, in parts of its size. */
const letterWidth = 0.6;

export interface Paper {
  width: number;
  margin: number;
  size: number;
  lineHeight: number;
  /** Without it the paper is as long as the text: a strip. */
  height?: number;
}
export const lettersOn = ({ width, margin, size }: Paper): number =>
  Math.floor((width - 2 * margin) / (size * letterWidth));

/** What is longer than the paper is wide goes on in the next line; `byWords`: at a space where there is one. */
export const linesOn = (text: string, paper: Paper, { byWords = false } = {}): readonly string[] => {
  const most = lettersOn(paper);
  const piece = byWords ? `.{1,${most}}(?:\\s+|$)|.{1,${most}}` : `.{1,${most}}`;
  return text
    .replace(/\r\n?/g, "\n")
    .trimEnd()
    .split("\n")
    .flatMap((line) =>
      line ? (line.match(new RegExp(piece, "gu")) ?? []).map((one) => (byWords ? one.trimEnd() : one)) : [""],
    );
};

/** The font has the letters of Western Europe. */
const has = (one: string) => /[ -~\u00a0-\u00ff]/.test(one);
/** Letters of the text that it doesn't have, each once. */
export const notWritten = (text: string): readonly string[] => [
  ...new Set([...text].filter((one) => !has(one) && !/\s/.test(one))),
];

/** A question mark stands for a letter that the font doesn't have. Brackets and the backslash mean something in a PDF. */
const written = (line: string) => [...line].map((one) => (has(one) ? one : "?").replace(/[()\\]/, "\\$&")).join("");

export function textPdf(lines: readonly string[], paper: Paper): Blob {
  const { width, margin, size, lineHeight } = paper;
  const height = paper.height ?? lineHeight * lines.length + 0.56 * inch;
  const each = paper.height ? Math.max(1, Math.floor((height - 2 * margin) / lineHeight)) : Math.max(1, lines.length);
  const pages = Array.from({ length: Math.max(1, Math.ceil(lines.length / each)) }, (_, at) =>
    lines.slice(at * each, (at + 1) * each),
  );
  // 1 the catalog, 2 the pages, 3 the font, then two for each page.
  const numberOf = (at: number) => 4 + 2 * at;
  const parts = [
    "<</Type/Catalog/Pages 2 0 R>>",
    `<</Type/Pages/Kids[${pages.map((_, at) => `${numberOf(at)} 0 R`).join(" ")}]/Count ${pages.length}>>`,
    "<</Type/Font/Subtype/Type1/BaseFont/Courier/Encoding/WinAnsiEncoding>>",
    ...pages.flatMap((own, at) => {
      const words = [
        `BT /F1 ${size} Tf ${lineHeight.toFixed(2)} TL ${margin} ${(height - margin - size).toFixed(2)} Td`,
        ...own.map((line) => `(${written(line)}) Tj T*`),
        "ET",
      ].join("\n");
      return [
        `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height.toFixed(2)}]/Contents ${numberOf(at) + 1} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`,
        `<</Length ${words.length}>>\nstream\n${words}\nendstream`,
      ];
    }),
  ];
  let text = "%PDF-1.4\n";
  const starts = parts.map((part, at) => {
    const start = text.length;
    text += `${at + 1} 0 obj\n${part}\nendobj\n`;
    return `${String(start).padStart(10, "0")} 00000 n \n`;
  });
  const table = text.length;
  text += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${starts.join("")}trailer\n<</Size ${parts.length + 1}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  // One byte for each letter, as the places above count them.
  return new Blob([Uint8Array.from(text, (one) => one.charCodeAt(0))], { type: "application/pdf" });
}
