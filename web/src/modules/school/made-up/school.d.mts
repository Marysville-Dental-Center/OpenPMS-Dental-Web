// SPDX-License-Identifier: AGPL-3.0-or-later
export interface Given {
  query: URLSearchParams;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
  ifMatch?: string | null;
}
export const lists: Readonly<Record<string, readonly object[]>>;
export function makeSchool(world: { today: string; refuse: (status: number, code: string, title: string) => Error }): {
  lists: () => Record<string, readonly object[]>;
  answer: (name: string, given: Given) => { body?: object; etag?: string } | undefined;
};
