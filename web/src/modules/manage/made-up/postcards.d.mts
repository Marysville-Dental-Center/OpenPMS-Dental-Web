// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the area Manage.
import type { Given } from "./clock.mjs";

export function makePostcards(world: {
  now: () => string;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
}): {
  made: object[];
  open: Record<string, unknown>[];
  state: { next: "Placed" | "Refused" | "InDoubt" };
  routes: Record<string, (asked: Given) => unknown>;
};
