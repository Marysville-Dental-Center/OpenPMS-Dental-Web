// SPDX-License-Identifier: AGPL-3.0-or-later
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  // Where the development server gets its answers: made up by dev/pretend.mjs, or a real web server by OPENPMS_SERVER=http://...
  const server = loadEnv(mode, ".", "OPENPMS_").OPENPMS_SERVER ?? "http://127.0.0.1:5272";
  return {
    plugins: [react()],
    server: { proxy: { "/app/": server, "/api/": server } },
    // Nothing is written into the page itself, so that the security policy can forbid inline scripts and styles.
    build: { assetsInlineLimit: 0, modulePreload: { polyfill: false } },
    // The colors are checked for contrast, so the tests get to see them.
    test: {
      environment: "happy-dom",
      css: { include: /tokens\.css/ },
      setupFiles: "./src/app/tests.ts",
      testTimeout: 30_000,
    },
  };
});
