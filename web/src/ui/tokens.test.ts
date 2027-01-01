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
  ["success", ["surface-raised", "surface", "success-subtle"]],
  ["text-secondary", ["subtle-pressed"]],
  ["header-text", ["header", "header-field"]],
  ["header-text-strong", ["header", "header-field"]],
  ["text-on-header-chosen", ["header-chosen", "face"]],
  ["text-on-face", ["face"]],
  ["accent", ["surface", "surface-raised", "subtle-hover", "accent-subtle"]],
  ["accent-strong", ["surface-raised", "accent-subtle"]],
  ["text-secondary", ["quiet-subtle", "danger-subtle", "warning-subtle", "success-subtle"]],
  ["text", ["block", "closed"]],
  ["text-secondary", ["block", "closed"]],
  ["text-on-notice", ["notice"]],
  ["link-on-notice", ["notice"]],
  ["mail-text", ["mail-paper"]],
  ["mail-link", ["mail-paper"]],
])("%s can be read on %s (4.5 to 1)", (text, grounds) => {
  for (const ground of grounds) expect(contrast(color(text), color(ground)), ground).toBeGreaterThanOrEqual(4.5);
});

test("outlines one must find stand out (3 to 1)", () => {
  for (const line of ["stroke-strong", "accent", "danger", "warning", "success"])
    for (const ground of ["surface", "surface-raised"])
      expect(contrast(color(line), color(ground)), line).toBeGreaterThanOrEqual(3);
});

test("only tokens.css names a color by its number", () => {
  // X-rays and mounts lie on black with marks that stand out on any picture, in any theme.
  // A formatted message stands as on its reader's page: dark on white, in any theme.
  const exempt =
    /(tokens|image-viewer\/ImageViewer\.module|imaging\/MountLayout\.module|app\/FormattedText\.module)\.css$/;
  const files = import.meta.glob("../**/*.css", { query: "?raw", import: "default", eager: true }) as Record<
    string,
    string
  >;
  expect(files["./Button.module.css"]).toContain(".button");
  const named = Object.entries(files)
    .filter(([path]) => !exempt.test(path) && !/\/tokens\.css$/.test(path))
    .flatMap(([path, text]) =>
      [...text.matchAll(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\(/gi)].map(([one]) => `${path}: ${one}`),
    );
  expect(named).toEqual([]);
});
