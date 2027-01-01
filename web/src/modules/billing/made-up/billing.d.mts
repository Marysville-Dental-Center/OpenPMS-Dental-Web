// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the pages of Billing.
export const lists: Record<string, object[]>;
export class Refusal extends Error {
  constructor(status: number, code: string, title: string, more?: object);
  problem: { status: number; code: string };
}
export function begin(
  today: string,
  more?: object[],
): (method: string, path: string, query: URLSearchParams, body: unknown) => { body: unknown } | undefined;
