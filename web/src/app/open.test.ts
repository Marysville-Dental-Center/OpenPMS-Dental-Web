// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../api/client";
import { OpenSend } from "./open";

const lost = new TypeError("Failed to fetch");
const said = (status: number, code: string) => new ApiError({ type: "", title: "", status, code }, null);

test("only the same is no other message", () => {
  const open = new OpenSend();
  expect(open.isAnother("A")).toBe(false);
  open.went("A", lost);
  expect(open.isAnother("A")).toBe(false);
  expect(open.isAnother("B")).toBe(true);
  // B is refused. Nobody knows more about A, and its key still stands.
  open.went("B", said(422, "not_textable"));
  expect(open.isAnother("A")).toBe(false);
  expect(open.isAnother("B")).toBe(true);
});

test("the answer to the same settles it", () => {
  const open = new OpenSend();
  open.went("A", lost);
  open.went("A", lost);
  open.went("A", null);
  expect(open.isAnother("B")).toBe(false);
  open.went("B", lost);
  open.went("B", said(409, "opted_out"));
  expect(open.isAnother("C")).toBe(false);
});

test("a no that is for the last try alone says nothing of the one that was lost", () => {
  const open = new OpenSend();
  open.went("A", lost);
  for (const error of [
    said(409, "idempotency_in_progress"),
    said(401, "session_ended"),
    said(429, "too_many"),
    said(502, "api_unreachable"),
  ])
    open.went("A", error);
  expect(open.isAnother("B")).toBe(true);
});
