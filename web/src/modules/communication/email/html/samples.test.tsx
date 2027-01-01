// SPDX-License-Identifier: AGPL-3.0-or-later
// Both programs make the same of the same text, and say the same where it can't become an e-mail. The samples are plain data, one list for both.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { MarkupFault, toHtml } from "./translate";

interface Sample {
  id: string;
  markup: string;
  master: boolean;
  /** "fault", and then `words`: what is said. */
  html: string;
  words?: string;
}
const { master, cases } = JSON.parse(
  readFileSync("src/modules/communication/email/html/markup-samples.json", "utf8"),
) as { master: string; cases: Sample[] };

test.each(cases)("$id", ({ markup, master: isWithin, html, words }) => {
  let now: [string, string?];
  try {
    now = [toHtml(markup, isWithin ? master : null)];
  } catch (error) {
    if (!(error instanceof MarkupFault)) throw error;
    now = ["fault", error.message];
  }
  expect(now).toEqual(words === undefined ? [html] : [html, words]);
});
