// SPDX-License-Identifier: AGPL-3.0-or-later
// What is known of each operation: its path, what makes its answer old, which screens a save can bring along. These tables grow with each page, and the
// frame can be drawn without them. So they come beside it, from the first moment on: whoever asks the server waits for them, and no part of a module
// is there before them.
export type Tables = typeof import("./tables.data");

let now: Tables | undefined;
let coming: Promise<Tables> | undefined;

/** A file of the page didn't come. Mostly the web server has a newer version by now, which has others. Nothing was sent to the API. */
export class PartMissing extends Error {
  override readonly name = "PartMissing";
}

export function loadTables(): Promise<Tables> {
  coming ??= import("./tables.data").then(
    (all) => {
      now = all;
      return all;
    },
    (cause: unknown) => {
      // The next one who asks tries again. It is no lost answer of the server, which the same error of a request would be.
      coming = undefined;
      throw new PartMissing("The tables of the operations are missing.", { cause });
    },
  );
  return coming;
}

/** `undefined` in the first moment. */
export const tables = (): Tables | undefined => now;

/** Only within a request, after `loadTables`, and in parts of modules, which are never there before the tables (built.ts). */
export function tablesNow(): Tables {
  if (!now) throw new PartMissing("The tables of the operations aren't there yet.");
  return now;
}
