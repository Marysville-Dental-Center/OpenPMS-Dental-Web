// SPDX-License-Identifier: AGPL-3.0-or-later
// Before every test file. A test waits for what it looks for; a computer that is busy with something else makes no test fail.
import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach, expect } from "vitest";
import { loadTables } from "../api/tables";

import { refuseAsTheServer, takeRefused } from "./tests-server";

// What doesn't fit the specification is refused in every test. Saves without a version module by module, as each made-up server has to give the versions that
// it is asked for. A module that is free of it is written down here.
refuseAsTheServer({
  hasVersions: () =>
    /\/(app|modules\/(account|billing|chart|imaging|manage|schedules|setup|tasks|workflow))\//.test(
      expect.getState().testPath ?? "",
    ),
});
// A test sees what a page asks for at once, as on a page that has been open for a moment.
await loadTables();
configure({ asyncUtilTimeout: 8_000 });
// No page stays behind with its timers when the file is done, also where a test has no cleanup of its own.
afterEach(cleanup);
afterEach(() => {
  const faults = [...new Set(takeRefused())];
  if (faults.length > 0) throw new Error(faults.join("\n"));
});

// A list with two rows of one key: the grid keeps them apart, but selecting, opening and deleting still mean both. So that is a fault of the page,
// and its test is red, also where it looked at something else.
const told: string[] = [];
// React says it of two children with one key, and then draws one of them twice or not at all. Modules that are free of it stay so.
const isStrict = () => /\/modules\/(crm|reports|setup|workflow)\//.test(expect.getState().testPath ?? "");
const write = console.error;
console.error = (...words: unknown[]) => {
  const [text, key] = words;
  if (typeof text === "string") {
    if (text.endsWith("has rows with the same key.")) told.push(text);
    if (text.startsWith("Encountered two children with the same key") && isStrict())
      told.push(`Two children have the same key: ${key}`);
  }
  write(...words);
};
beforeEach(() => void told.splice(0));
afterEach(() => {
  const [first] = told.splice(0);
  if (first) throw new Error(first);
});
