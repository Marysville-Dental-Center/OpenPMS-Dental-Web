// SPDX-License-Identifier: AGPL-3.0-or-later
export interface Claims {
  rows: (body: object) => readonly object[];
  usualTo: string;
  notBilled: () => readonly (readonly unknown[])[];
  overcharged: () => readonly (readonly unknown[])[];
  /** By "POST /claims/ZeroOut". */
  routes: Readonly<Record<string, (asked: { given: Record<string, unknown> }) => unknown>>;
}
export const claimLists: Readonly<Record<"Defs" | "GroupPermissions" | "UserGroupAttaches", object[]>>;
export function makeClaims(today: string): Claims;
