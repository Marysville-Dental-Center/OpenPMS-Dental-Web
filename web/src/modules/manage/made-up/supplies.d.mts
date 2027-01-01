// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the area Manage.
import type { Given } from "./clock.mjs";

type Rows = Record<string, unknown>[];
export const categories: readonly object[];
export function makeSupplies(world: {
  now: () => string;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  change?: (event: object) => void;
  isTracking?: boolean;
}): {
  supplies: Rows;
  orders: Rows;
  items: Rows;
  ledger: Rows;
  lots: Rows;
  pending: Rows;
  equipment: Rows;
  suppliers: Rows;
  needed: Rows;
  counting: () => { count: object | null; lines: Rows };
  lists: { Defs: readonly object[]; ForkSettings: readonly object[] };
  routes: Record<string, (asked: Given) => unknown>;
  etagFor: (name: string, body: unknown) => string | undefined;
};
