// SPDX-License-Identifier: AGPL-3.0-or-later
// The license texts of the repository, for About. The one file that may read above src (tools/check_imports.py); each text is a file of its own in
// the build and comes only when somebody asks for it.

const text = (file: Promise<{ default: string }>): Promise<string> => file.then((one) => one.default);

/** What was taken from others, with its licenses; the license of this program; and the one of the program that parts come from. */
export const licenses = {
  NOTICE: () => text(import("../../../NOTICE?raw")),
  LICENSE: () => text(import("../../../LICENSE?raw")),
  "LICENSE-GPL-3.0.txt": () => text(import("../../../LICENSE-GPL-3.0.txt?raw")),
} as const;
