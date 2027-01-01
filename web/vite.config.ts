// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdirSync, writeFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { loadEnv, type Plugin } from "vite";
import { configDefaults, defineConfig } from "vitest/config";
import type { Reporter } from "vitest/node";
import { headersOfDevelopment } from "./dev/headers.mjs";

// The tests run where it is another day than in the practice, so that a page shows if it takes the computer's day for the practice's.
if (process.env.VITEST) process.env.TZ = "Pacific/Auckland";

/** What the frame is made of, for tools/size.mjs. */
const partsOfFrame: Plugin = {
  name: "parts-of-frame",
  apply: "build",
  generateBundle(_, bundle) {
    const parts = Object.values(bundle).flatMap((one) =>
      one.type === "chunk" && one.isEntry
        ? Object.entries(one.modules).map(([name, { code }]) => ({ name, code: code ?? "" }))
        : [],
    );
    mkdirSync("node_modules/.cache", { recursive: true });
    writeFileSync("node_modules/.cache/frame.json", JSON.stringify(parts));
  },
};

/** A unit test that wants a page before its first test begins is told where it belongs; within a test src/app/tests-unit.ts says so. */
const saysWhereItBelongs: Reporter = {
  onTestModuleEnd: (file) => {
    if (file.project.name !== "unit") return;
    if (
      file
        .errors()
        .some(({ message }) => /\b(document|window|DOMParser|\w+Storage|HTML\w*Element) is not defined/.test(message))
    )
      console.error(
        `\nA unit test has no page: name the file ${file.relativeModuleId}x, then it is in the suite of the pages.`,
      );
  },
};

export default defineConfig(({ mode }) => {
  // Where the development server gets its answers: made up by dev/pretend.mjs, or a real web server by OPENPMS_SERVER=http://...
  const server = loadEnv(mode, ".", "OPENPMS_").OPENPMS_SERVER ?? "http://127.0.0.1:5272";
  return {
    plugins: [react(), partsOfFrame],
    // What the web server would stop is to stop here too. The license texts are beside this folder (app/licenses.ts).
    server: {
      proxy: { "/app/": server, "/api/": server },
      headers: headersOfDevelopment(),
      fs: { allow: [".."] },
    },
    // Nothing is written into the page itself, so that the security policy can forbid inline scripts and styles.
    build: { assetsInlineLimit: 0, modulePreload: { polyfill: false } },
    // The colors are checked for contrast, so the tests get to see them.
    test: {
      css: { include: /\.css\?raw/ },
      testTimeout: 30_000,
      reporters: ["default", saysWhereItBelongs],
      // A test's name says its suite: one.test.ts needs nothing around it, and everything else is a page's test. So none can be in neither.
      projects: [
        {
          extends: true,
          test: {
            name: "unit",
            include: ["src/**/*.test.ts"],
            environment: "node",
            isolate: false,
            setupFiles: "./src/app/tests-unit.ts",
          },
        },
        {
          extends: true,
          test: {
            name: "page",
            exclude: [...configDefaults.exclude, "src/**/*.test.ts"],
            environment: "happy-dom",
            setupFiles: "./src/app/tests.ts",
          },
        },
      ],
    },
  };
});
