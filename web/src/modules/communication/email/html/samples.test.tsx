// SPDX-License-Identifier: AGPL-3.0-or-later
// The samples stand in markup-samples.json as plain data, so that the Windows app can be held against the very same ones.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { MarkupFault, toHtml } from "./translate";

const { master, cases } = JSON.parse(
  readFileSync("src/modules/communication/email/html/markup-samples.json", "utf8"),
) as { master: string; cases: { id: string; markup: string; master: boolean; html: string }[] };

test.each(cases)("$id", ({ markup, master: isWithin, html }) => {
  let now: string;
  try {
    now = toHtml(markup, isWithin ? master : null);
  } catch (error) {
    if (!(error instanceof MarkupFault)) throw error;
    now = "fault";
  }
  expect(now).toBe(html);
});
