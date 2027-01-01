// SPDX-License-Identifier: AGPL-3.0-or-later
export type Route = (asked: { nums: number[]; given: Record<string, unknown>; user: number }) => unknown;
/** By "POST /comm/inbox/{}/Handle". */
export function makeCrm(how: {
  start?: number;
  refuse: (status: number, code: string, title: string, more?: object) => unknown;
  sound: () => unknown;
}): { routes: Readonly<Record<string, Route>> };
