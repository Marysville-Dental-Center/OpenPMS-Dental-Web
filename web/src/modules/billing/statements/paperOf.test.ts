// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { paperOf } from "./paperOf";

test("a filed statement is shown as it was filed, any other is drawn now and says so", () => {
  const sent = { IsSent: true, DateSent: "2026-12-03", IsInvoice: false };
  expect(paperOf(8, { ...sent, DocNum: 5 })).toEqual({
    paper: { Statement: 8 },
    note: "As it was filed on 12/03/2026.",
  });
  const lost = paperOf(8, { ...sent, DocNum: 0 });
  expect(lost.paper).toEqual({ Statement: 8, Fresh: true });
  expect(lost.note).toMatch(/^There was no archived image of this statement\. Drawn now/);
  // A document from before the last change is not what will be sent.
  expect(paperOf(8, { ...sent, IsSent: false, DocNum: 5 }).paper).toEqual({ Statement: 8, Fresh: true });
  expect(paperOf(8, { ...sent, IsInvoice: true, DocNum: 5 }).paper).toEqual({ Statement: 8, Fresh: true });
});
