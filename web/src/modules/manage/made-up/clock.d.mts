// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the area Manage.
export interface Given {
  body?: unknown;
  given: Record<string, unknown>;
  nums: number[];
  ifMatch?: string | undefined;
}
export const employees: readonly { EmployeeNum: number; FName: string; LName: string; ClockStatus: string }[];
export function makeClock(world: {
  now: () => string;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  change?: (event: object) => void;
}): {
  rows: { EmployeeNum: number; ClockStatus: string }[];
  events: Record<string, unknown>[];
  cards: {
    periods: { PayPeriodNum: number; DateStart: string; DateStop: string; DatePaycheck: string }[];
    adjusts: Record<string, unknown>[];
  };
  routes: Record<string, (asked: Given) => unknown>;
};
