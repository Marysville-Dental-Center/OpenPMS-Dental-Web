// SPDX-License-Identifier: AGPL-3.0-or-later
// What is known of each operation: its path, what makes its answer old, which screens a save can bring along. These tables grow with each page, and the
// frame can be drawn without them. So they come beside it, from the first moment on: whoever asks the server waits for them, and no part of a module
// is there before them.
export type Tables = typeof import("./tables.data");

let now: Tables | undefined;
let coming: Promise<Tables> | undefined;

export function loadTables(): Promise<Tables> {
  coming ??= import("./tables.data").then(
    (all) => {
      now = all;
      return all;
    },
    (error: unknown) => {
      // The next one who asks tries again.
      coming = undefined;
      throw error;
    },
  );
  return coming;
}

/** `undefined` in the first moment. */
export const tables = (): Tables | undefined => now;

/** For who comes after them: a part of a module, and what runs when a page is left. */
export function tablesNow(): Tables {
  if (!now) throw new Error("The tables of the operations aren't there yet.");
  return now;
}
