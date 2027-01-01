// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests that use the made-up settings.
type Given = Record<string, unknown>;
export function makeSetup(): {
  lists: Record<string, Record<string, unknown>[]>;
  routes: Record<
    string,
    (user: number, given: Given, number?: number, ifMatch?: string | null, query?: Record<string, string>) => unknown
  >;
  etagOf: (name: string, number: number | undefined) => string | undefined;
};
