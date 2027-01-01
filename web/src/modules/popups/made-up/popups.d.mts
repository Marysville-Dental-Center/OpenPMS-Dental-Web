// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests that use the made-up popups.
export function makePopups(how: { today: string; offset?: string; people: readonly object[] }): {
  routes: Record<
    string,
    (user: number, given: Record<string, unknown>, number?: number, ifMatch?: string | null) => unknown
  >;
};
