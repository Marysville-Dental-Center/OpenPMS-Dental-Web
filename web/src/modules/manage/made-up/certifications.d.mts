// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the area Manage.
import type { Given } from "./clock.mjs";

type Rows = Record<string, unknown>[];
export function makeCertifications(world: {
  now: () => string;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  change?: (event: object) => void;
}): {
  certs: Rows;
  completed: Rows;
  lists: { Defs: readonly object[] };
  routes: Record<string, (asked: Given) => unknown>;
  etagFor: (name: string, body: unknown) => string | undefined;
};
