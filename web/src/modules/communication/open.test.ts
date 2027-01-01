// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { OpenSend } from "./open";

test("only the same is no other message", () => {
  const open = new OpenSend();
  expect(open.isAnother("A")).toBe(false);
  open.went("A", true);
  expect(open.isAnother("A")).toBe(false);
  expect(open.isAnother("B")).toBe(true);
  // B is refused. Nobody knows more about A, and its key still stands.
  open.went("B", false);
  expect(open.isAnother("A")).toBe(false);
  expect(open.isAnother("B")).toBe(true);
});

test("the answer to the same settles it", () => {
  const open = new OpenSend();
  open.went("A", true);
  open.went("A", true);
  open.went("A", false);
  expect(open.isAnother("B")).toBe(false);
});
