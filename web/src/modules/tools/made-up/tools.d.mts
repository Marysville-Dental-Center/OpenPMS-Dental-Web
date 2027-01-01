// SPDX-License-Identifier: AGPL-3.0-or-later
export const people: readonly { PatNum: number; LName: string; FName: string; Birthdate: string }[];
/** The practice's lists, which the merges change. */
export function makeLists(): Record<string, Record<string, unknown>[]>;
export interface Asked {
  query: URLSearchParams;
  nums: number[];
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
  session: { user: { UserNum: number; UserName: string; has: readonly string[] } };
  pass: unknown;
}
/** By "GET /audit/trail"; {} is a number. */
export function makeTools(world: {
  today: string;
  needs: (session: Asked["session"], ...permissions: string[]) => void;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  lists?: Record<string, Record<string, unknown>[]>;
}): Readonly<Record<string, (asked: Asked) => unknown>>;
