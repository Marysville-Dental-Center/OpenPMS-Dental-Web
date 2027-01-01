// SPDX-License-Identifier: AGPL-3.0-or-later
/** For tests: the answers as the made-up web server gives them (dev/world.mjs). A refusal is thrown, with its `problem`. */
export function begin(
  world: { patients: readonly { PatNum: number }[]; change: (event: object) => void },
  how?: { pause?: number },
): (asked: object) => Promise<{ body?: unknown; bytes?: Uint8Array<ArrayBuffer>; type?: string } | undefined>;
