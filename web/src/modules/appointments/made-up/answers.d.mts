// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests that use the made-up practice.
export const rights: string[];
export const lists: { Prefs: { PrefName: string; ValueString: string }[] };
export function begin(world: object): (asked: object) => Promise<{ body: unknown } | undefined>;
