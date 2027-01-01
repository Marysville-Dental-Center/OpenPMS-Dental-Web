// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of a text that has no room: the cases that the page and the web server have in common.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { SheetField } from "./drawing";
import type { Whole } from "./measure";
import { shorterNames, wholeOf } from "./whole";

const folder = "../crates/web-server/src/papers/filled";
const cases: readonly { kind: string; field: SheetField; whole: Whole }[] = JSON.parse(
  readFileSync(`${folder}/whole.json`, "utf8"),
);

test.each(cases)("as the web server: $whole.name on $kind", ({ kind, field, whole }) => {
  expect(wholeOf(field, kind)).toEqual(whole);
});

const names: readonly [string, string, readonly string[]][] = JSON.parse(readFileSync(`${folder}/names.json`, "utf8"));
test.each(names)("a name gives way but for its last one: %s", (name, last, shorter) => {
  expect(shorterNames(name, last)).toEqual(shorter);
});
