// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schemas } from "../../../api/types";

export interface Session {
  user: { has: readonly string[] };
}
export interface Asked {
  query: URLSearchParams;
  // biome-ignore lint/suspicious/noExplicitAny: what a page sends is looked at member by member
  body: any;
  session: Session;
}
export const lists: Readonly<Record<string, readonly object[]>>;
export function makePlans(world: {
  needs: (session: Session, ...permissions: string[]) => void;
  refuse: (status: number, code: string, title: string, more?: object) => Error;
  count?: number;
  people?: readonly { PatNum: number; LName: string; FName: string }[];
}): {
  read: (query: URLSearchParams) => object;
  plans: () => readonly Schemas["InsPlanShown"][];
  discounts: () => readonly Schemas["DiscountPlan"][];
  one: (method: string, number: string, asked: Pick<Asked, "body" | "session">) => object;
  patients: (number: string) => object;
  routes: Readonly<Record<string, (asked: Asked) => object>>;
};
