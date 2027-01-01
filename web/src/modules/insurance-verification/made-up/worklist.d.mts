// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Row } from "../rows";

export interface Session {
  user: { has: readonly string[] };
}
export interface Asked {
  query: URLSearchParams;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
  session: Session;
}
export const statuses: readonly object[];
export const prefs: Readonly<Record<string, string>>;
export function makeWorklist(world: {
  today: string;
  people: readonly { PatNum: number; LName: string; FName: string; Birthdate: string }[];
  needs: (session: Session, ...permissions: string[]) => void;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  change?: (event: object) => void;
}): {
  read: (query: URLSearchParams) => { Items: readonly Row[] };
  rows: () => readonly Row[];
  routes: Readonly<Record<string, (asked: Asked) => unknown>>;
  verify: (session: Session, InsVerifyNum: number) => object;
};
