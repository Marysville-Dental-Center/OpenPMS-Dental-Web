// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the EHR page.
interface Asked {
  query: URLSearchParams;
  body: unknown;
  request: { headers: Record<string, string> };
  number?: number;
}
type Route = (asked: Asked) => { body: unknown; etag?: string; file?: string } | undefined;
export const ehrLists: Record<string, object[]>;
export function makeEhr(world: {
  today: string;
  refuse: (status: number, code: string, title: string) => Error;
  change: (event: object) => void;
}): Record<string, Route>;
export function routeOf(
  routes: Record<string, Route>,
  method: string,
  path: string,
): { route: Route; number: number } | undefined;
