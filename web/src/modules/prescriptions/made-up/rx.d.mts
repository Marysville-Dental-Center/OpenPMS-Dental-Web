// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the prescriptions.
interface Asked {
  query: URLSearchParams;
  body: unknown;
  request: { headers: Record<string, string> };
  number?: number;
}
type Route = (asked: Asked) => { body: unknown; etag?: string } | undefined;
export const lists: Record<string, object[]>;
export function makeRx(world: {
  today: string;
  patients: readonly object[];
  refuse: (status: number, code: string, title: string) => Error;
  change: (event: object) => void;
  screen: (request: Asked["request"], name: string, read: () => unknown) => object;
}): Record<string, Route>;
export function routeOf(
  routes: Record<string, Route>,
  method: string,
  path: string,
): { route: Route; number: number } | undefined;
