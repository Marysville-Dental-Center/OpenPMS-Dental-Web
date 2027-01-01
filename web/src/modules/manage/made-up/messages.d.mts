// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the area Manage.
import type { Given } from "./clock.mjs";

export const elements: readonly { SigElementDefNum: number; Sound: string }[];
export const buttons: readonly object[];
export function makeMessages(world: {
  now: () => string;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  change?: (event: object) => void;
}): { all: Record<string, unknown>[]; routes: Record<string, (asked: Given) => unknown> };
