// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Block } from "../blocks";

export interface Asked {
  query: URLSearchParams;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
  ifMatch: string | null;
  session: { user: { has: readonly string[] } };
}
export function makeSchedules(world: {
  today: string;
  providers: readonly number[];
  employees: readonly number[];
  needs: (session: Asked["session"], ...permissions: string[]) => void;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  change?: (event: object) => void;
}): {
  etag: () => string;
  blocks: () => readonly (Omit<Block, "times"> & { SchedDate: string; StartTime: string; StopTime: string })[];
  routes: Readonly<Record<string, (asked: Asked) => unknown>>;
};
