// SPDX-License-Identifier: AGPL-3.0-or-later
// Before every test file. A test waits for what it looks for; a computer that is busy with something else makes no test fail.
import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

configure({ asyncUtilTimeout: 8_000 });
// No page stays behind with its timers when the file is done, also where a test has no cleanup of its own.
afterEach(cleanup);

// A list with two rows of one key: the grid keeps them apart, but selecting, opening and deleting still mean both. So that is a fault of the page,
// and its test is red, also where it looked at something else.
const told: string[] = [];
const write = console.error;
console.error = (...words: unknown[]) => {
  if (typeof words[0] === "string" && words[0].endsWith("has rows with the same key.")) told.push(words[0]);
  write(...words);
};
beforeEach(() => void told.splice(0));
afterEach(() => {
  const [first] = told.splice(0);
  if (first) throw new Error(first);
});
