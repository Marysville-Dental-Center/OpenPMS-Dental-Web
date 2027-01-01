// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { SaveKeys, textOf } from "./saving";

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
