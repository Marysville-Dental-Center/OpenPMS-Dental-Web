// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests that use the made-up tasks.
import type { Task } from "../answers";

type Given = Record<string, unknown>;
export function referenceData(names: readonly string[]): readonly object[];
export function makeTasks(how: { today: string; offset?: string; patients?: readonly object[] }): {
  routes: Record<string, (user: number, given: Given, number?: number, ifMatch?: string | null) => unknown>;
  byOthers: (user: number, number: number, given: Given) => unknown;
  taskOf: (number: number) => Task;
  etagOf: (name: string, number: number | undefined) => string | undefined;
};
