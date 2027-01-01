// SPDX-License-Identifier: AGPL-3.0-or-later
export type Route = (asked: { nums: number[]; given: Record<string, unknown> }) => unknown;
/** By "POST /workflow/runs/{}/Cancel". */
export function makeWorkflow(how: {
  start?: number;
  people: readonly { PatNum: number; LName: string; FName: string }[];
  refuse: (status: number, code: string, title: string, more?: object) => unknown;
}): {
  routes: Readonly<Record<string, Route>>;
  catalog: () => unknown;
  values: () => unknown;
  setValues: (values: unknown) => unknown;
  names: (records: unknown) => unknown;
};
