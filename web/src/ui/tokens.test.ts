// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { contrast } from "./colors";
import css from "./tokens.css?raw";

const colors = Object.fromEntries(
  [...css.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((match) => [match[1], match[2]]),
);
const color = (name: string) => colors[name] ?? expect.fail(`tokens.css has no color ${name}`);

test.each([
  [
    "text",
    ["surface", "surface-raised", "surface-subtle", "subtle-hover", "subtle-pressed", "accent-subtle", "row-hover"],
  ],
  ["text", ["danger-subtle", "warning-subtle", "success-subtle"]],
  ["text-secondary", ["surface", "surface-raised", "surface-subtle", "subtle-hover", "accent-subtle", "row-hover"]],
  ["text-on-accent", ["accent", "accent-hover", "accent-pressed", "danger"]],
  ["danger", ["surface", "surface-raised", "surface-subtle", "danger-subtle"]],
  ["warning-text", ["surface-raised", "surface", "warning-subtle"]],
  ["accent", ["surface", "surface-raised", "surface-subtle", "accent-subtle"]],
])("%s can be read on %s (4.5 to 1)", (text, grounds) => {
  for (const ground of grounds) expect(contrast(color(text), color(ground)), ground).toBeGreaterThanOrEqual(4.5);
});

test("outlines one must find stand out (3 to 1)", () => {
  for (const line of ["stroke-strong", "accent", "danger", "warning", "success"])
    for (const ground of ["surface", "surface-raised"])
      expect(contrast(color(line), color(ground)), line).toBeGreaterThanOrEqual(3);
});
