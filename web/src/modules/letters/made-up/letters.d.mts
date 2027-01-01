// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the letters.
interface Asked {
  query: URLSearchParams;
  body: unknown;
  request: { headers: Record<string, string> };
  number?: number;
}
type Answer = { body: unknown; etag?: string } | { bytes: Uint8Array<ArrayBuffer>; type: string } | undefined;
type Route = (asked: Asked) => Answer;
export const lists: Record<string, object[]>;
export const template: Uint8Array<ArrayBuffer>;
export function makeLetters(world: {
  today: string;
  refuse: (status: number, code: string, title: string) => Error;
  change: (event: object) => void;
}): Record<string, Route>;
export function routeOf(
  routes: Record<string, Route>,
  method: string,
  path: string,
): { route: Route; number: number } | undefined;
