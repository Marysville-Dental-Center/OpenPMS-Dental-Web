// SPDX-License-Identifier: AGPL-3.0-or-later
// Before every test file of the unit suite (one.test.ts). A unit test needs nothing around it, so all of them run together in seconds: no page, no
// network, and nothing of another file. A test that needs a page is a page's test, and its name says so: one.test.tsx.
import { afterAll, afterEach, beforeEach, expect, vi } from "vitest";
import { loadTables } from "../api/tables";
import { refuseAsTheServer, takeRefused } from "./tests-server";

const file = () => expect.getState().testPath?.replace(/^.*\/src\//, "src/") ?? "this file";
// Libraries ask whether there is a page, so nothing stands in its place here. A test that wanted one is told where it belongs.
const ofPage =
  /\b(document|window|getComputedStyle|localStorage|sessionStorage|DOMParser|HTML\w*Element) is not defined/;
beforeEach(({ onTestFailed }) => {
  onTestFailed(({ task }) => {
    for (const error of task.result?.errors ?? [])
      if (ofPage.test(error.message ?? ""))
        error.message += `\nA unit test has no page. Test the rule without it, or name the file ${file()}x: then it is in the suite of the pages.`;
  });
});
vi.stubGlobal("fetch", (address: unknown) => {
  throw new Error(`${file()} asks the network for ${address}: a unit test gives its own answers.`);
});

// As for the pages (tests.ts): what is asked goes out at once, also where a test holds the clock.
await loadTables();
// As there: what the server refuses is refused here too, whatever server a test puts in.
refuseAsTheServer({ hasVersions: () => /\/(app|modules\/(billing|manage|setup|tasks|workflow))\//.test(file()) });

afterEach(() => {
  const faults = [...new Set(takeRefused())];
  if (faults.length > 0) throw new Error(faults.join("\n"));
});

// The files share their modules, which is what makes them quick. What one puts in the place of something goes with it.
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
