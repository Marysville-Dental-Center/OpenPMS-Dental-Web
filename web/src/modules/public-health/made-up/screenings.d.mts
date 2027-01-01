// SPDX-License-Identifier: AGPL-3.0-or-later
export interface Given {
  query: URLSearchParams;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
  /** Checked only where it is given: the made-up web server of the frame checks for itself. */
  ifMatch?: string | null;
}
export const lists: Readonly<Record<string, readonly object[]>>;
export function makeScreenings(world: {
  today: string;
  people: readonly { PatNum: number; LName: string; FName: string; MiddleI?: string; Preferred?: string }[];
  refuse: (status: number, code: string, title: string) => Error;
}): (name: string, given: Given) => { body?: object; etag?: string } | undefined;
