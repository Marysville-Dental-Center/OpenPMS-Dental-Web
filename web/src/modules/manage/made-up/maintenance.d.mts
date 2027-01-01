// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the area Manage.
import type { Given } from "./clock.mjs";

type Rows = Record<string, unknown>[];
type Routes = Record<string, (asked: Given) => unknown>;
export function makeMaintenance(world: {
  now: () => string;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  change?: (event: object) => void;
  file?: (type: string, bytes: unknown) => unknown;
}): {
  items: Rows;
  records: Rows;
  files: Map<number, { MaintItemNum: number; body: FormData }>;
  values: () => Rows;
  steps: () => Rows;
  weekdays: () => number;
  routes: Routes;
  settings: Routes;
  etagFor: (name: string, body: unknown) => string | undefined;
};
