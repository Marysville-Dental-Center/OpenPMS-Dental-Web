// SPDX-License-Identifier: AGPL-3.0-or-later
// biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
type Any = any;
export const lists: Readonly<Record<string, readonly object[]>>;
export function makeEhr(how?: { isMine?: boolean }): {
  routes: Readonly<Record<string, (body: Any, number?: number) => object | undefined>>;
  tables: Readonly<Record<string, { rows: readonly Record<string, Any>[] }>>;
  permissions: readonly Record<string, Any>[];
};
