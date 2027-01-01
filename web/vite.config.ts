// SPDX-License-Identifier: AGPL-3.0-or-later
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // Nothing is written into the page itself, so that the security policy can forbid inline scripts and styles.
  build: { assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  // The colors are checked for contrast, so the tests get to see them.
  test: { environment: "happy-dom", css: { include: /tokens\.css/ } },
});
