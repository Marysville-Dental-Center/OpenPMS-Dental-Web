// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the area Manage.
import type { Given } from "./clock.mjs";

export function makeKiosks(world: {
  now: () => string;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  change?: (event: object) => void;
}): {
  kiosks: { KioskNum: number; PatNum: number | null }[];
  waiting: Record<number, object[]>;
  office: { password: string };
  routes: Record<string, (asked: Given) => unknown>;
};
