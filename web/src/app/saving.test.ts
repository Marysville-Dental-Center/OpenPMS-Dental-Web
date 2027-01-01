// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../api/client";
import { SaveKeys, textOf } from "./saving";

const said = (status: number, code: string) => new ApiError({ type: "", title: "", status, code }, null);

test("a save without an answer keeps its key, also when another one was tried in between", () => {
  const keys = new SaveKeys();
  const [first, other] = [textOf({ Amount: 50 }), textOf({ Amount: 60 })];
  const key = keys.for(first);
  expect(keys.for(first)).toBe(key);
  expect(keys.for(other)).not.toBe(key);
  // The other one is refused: that says nothing about the first.
  keys.settled(other);
  expect(keys.for(first)).toBe(key);
  keys.settled(first);
  expect(keys.for(first)).not.toBe(key);
});

test("once lost, a save keeps its key until it is done, whatever comes back in between", () => {
  const keys = new SaveKeys();
  const save = textOf({ Amount: 50 });
  const key = keys.for(save);
  keys.failed(save, new TypeError("Failed to fetch"));
  // The first try still runs; then the sign-in has ended; then the API doesn't take this one.
  for (const error of [said(409, "idempotency_in_progress"), said(401, "session_ended"), said(422, "not_now")]) {
    expect(keys.for(save)).toBe(key);
    keys.failed(save, error);
  }
  expect(keys.for(save)).toBe(key);
  keys.settled(save);
  const next = keys.for(save);
  expect(next).not.toBe(key);
  // One that never was lost is another save after a plain no.
  keys.failed(save, said(422, "not_now"));
  expect(keys.for(save)).not.toBe(next);
});

test("another file is another save", () => {
  const form = (name: string) => {
    const form = new FormData();
    form.append("File", new Blob([name]), name);
    return form;
  };
  const one = form("a.pdf");
  expect(textOf({ Body: one })).toBe(textOf({ Body: one }));
  expect(textOf({ Body: one })).not.toBe(textOf({ Body: form("b.pdf") }));
  const blob = new Blob(["a"]);
  expect(textOf([blob])).toBe(textOf([blob]));
  expect(textOf([blob])).not.toBe(textOf([new Blob(["a"])]));
});
