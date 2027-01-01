// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { receiptLines, receiptPdf } from "./receipt";

test("each line of the receipt is one on the paper, and a long one goes on below", () => {
  expect(receiptLines("Made-up practice\r\n\r\nAmount: 12.00\r\n")).toEqual(["Made-up practice", "", "Amount: 12.00"]);
  expect(receiptLines("x".repeat(40)).map((one) => one.length)).toEqual([37, 3]);
});

test("the places in the file are right, and what the font doesn't have is a question mark", async () => {
  const bytes = new Uint8Array(await receiptPdf("Total (USD) 5.00\nJosé ✓").arrayBuffer());
  const text = Array.from(bytes, (one) => String.fromCharCode(one)).join("");
  expect(text).toContain("(Total \\(USD\\) 5.00) Tj");
  expect(text).toContain("(José ?) Tj");
  const table = Number(/startxref\n(\d+)/.exec(text)?.[1]);
  expect(text.slice(table, table + 4)).toBe("xref");
  const starts = [...text.slice(table).matchAll(/^(\d{10}) 00000 n/gm)].map(([, at]) => Number(at));
  expect(starts.map((at, index) => text.slice(at, at + 7) === `${index + 1} 0 obj`)).toEqual(starts.map(() => true));
  const [, length] = /<<\/Length (\d+)>>/.exec(text) ?? [];
  const begin = text.indexOf("stream\n") + 7;
  expect(text.indexOf("\nendstream") - begin).toBe(Number(length));
});
