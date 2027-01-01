// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the area Manage.
import type { Given } from "./clock.mjs";

type Rows = Record<string, unknown>[];
type Routes = Record<string, (asked: Given) => unknown>;
export function makeAccounting(world: {
  now: () => string;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  change?: (event: object) => void;
}): {
  accounts: Rows;
  entries: () => Rows;
  reconciles: Rows;
  transactions: Rows;
  lock: () => string | null;
  setup: () => Record<string, unknown>;
  lists: { Defs: readonly object[] };
  routes: Routes;
  shared: Routes;
  etagFor: (name: string, body: unknown) => string | undefined;
};
