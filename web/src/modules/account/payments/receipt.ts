// SPDX-License-Identifier: AGPL-3.0-or-later
// The receipt of a card payment on a strip of paper 3 inches wide, as a PDF: its text line by line, in letters of one width.

import type { Operations } from "../../../api/types";

/** Points to the inch. */
const inch = 72;
const width = 3 * inch;
const margin = 0.25 * inch;
const size = 8;
const lineHeight = 0.181 * inch;
/** Of Courier, in parts of its size. */
const letterWidth = 0.6;
const perLine = Math.floor((width - 2 * margin) / (size * letterWidth));

/** What is longer than the paper is wide goes on in the next line. */
export const receiptLines = (receipt: string): readonly string[] =>
  receipt
    .replace(/\r\n?/g, "\n")
    .trimEnd()
    .split("\n")
    .flatMap((line) => (line ? (line.match(new RegExp(`.{1,${perLine}}`, "gu")) ?? []) : [""]));

/** The letters that the font has, and a question mark for any other. Brackets and the backslash mean something in a PDF. */
const written = (line: string) =>
  [...line].map((one) => (/[ -~\u00a0-\u00ff]/.test(one) ? one : "?").replace(/[()\\]/, "\\$&")).join("");

export function receiptPdf(receipt: string): Blob {
  const lines = receiptLines(receipt);
  const height = lineHeight * lines.length + 0.56 * inch;
  const words = [
    `BT /F1 ${size} Tf ${lineHeight.toFixed(2)} TL ${margin} ${(height - margin - size).toFixed(2)} Td`,
    ...lines.map((line) => `(${written(line)}) Tj T*`),
    "ET",
  ].join("\n");
  const parts = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height.toFixed(2)}]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>`,
    `<</Length ${words.length}>>\nstream\n${words}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Courier/Encoding/WinAnsiEncoding>>",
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

export const receiptName = "Receipt.pdf";

/** As `uploadEmailAttach` takes it. */
export async function receiptForm(receipt: string): Promise<Operations["uploadEmailAttach"]["Body"]> {
  const file = receiptPdf(receipt);
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const Sha256 = Array.from(sum, (one) => one.toString(16).padStart(2, "0")).join("");
  const attach = { DisplayedFileName: receiptName, FileKey: crypto.randomUUID(), Sha256 };
  const form = new FormData();
  form.append("Attach", new Blob([JSON.stringify(attach)], { type: "application/json" }));
  form.append("File", new File([file], receiptName, { type: "application/pdf" }));
  return form;
}
