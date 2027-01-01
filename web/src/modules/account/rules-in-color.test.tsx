// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of the lists that answer with a color of the page, which only a page has. The others are in rules.test.ts.
import { describe, expect, test } from "vitest";
import { autoOrthoRows } from "./ortho";
import { type PayPlan, payPlanColumns } from "./pay-plans";
import { accountOf, day, listsOf } from "./testing";
import { peopleOf } from "./words";

const lists = listsOf();
const answer = accountOf();
const people = peopleOf(answer);

describe("payment plans", () => {
  const plan = (PayPlanNum: number, more: Partial<PayPlan> = {}): PayPlan => ({
    Type: "Patient",
    PayPlanNum,
    PatNum: 1,
    Guarantor: 1,
    Date: day,
    IsClosed: false,
    Balance: 100,
    Due: 10,
    ...more,
  });
  const cell = (id: string, prefs: Record<string, string> = {}) =>
    payPlanColumns(listsOf({ prefs }), people, 1).find((column) => column.id === id);

  test("what is due stands out only where plans don't age", () => {
    const due = (PayPlansVersion: string, more?: Partial<PayPlan>) =>
      cell("Due", { PayPlansVersion })?.look?.(plan(1, more))?.isBold;
    expect(["1", "2", "3", "4"].map((version) => due(version))).toEqual([true, undefined, true, true]);
    expect(due("1", { Type: "Insurance" })).toBeUndefined();
    expect(cell("Due", { PayPlanHideDueNow: "1" })?.head).toBe("Closed");
  });
});

describe("ortho", () => {
  test("says what is missing", () => {
    expect(autoOrthoRows(answer, lists, day).map(({ label, value }) => label || value)).toEqual([
      "Patient has no insurance.",
      "Pat Ortho Info",
      "No ortho procedures charted.",
    ]);
  });
  test("a plan paid in installments says when and how much", () => {
    const Insurance = [
      {
        PatNum: 1,
        Items: [
          {
            PatPlan: { PatPlanNum: 1, OrthoAutoFeeBilledOverride: -1 },
            InsSub: {},
            InsPlan: { OrthoType: "InitialPlusPeriodic", OrthoAutoProcFreq: "Monthly", OrthoAutoFeeBilled: 110 },
            Carrier: {},
          },
        ],
      },
    ] as never;
    expect(
      autoOrthoRows(accountOf({ Insurance }), lists, day)
        .slice(0, 6)
        .map(({ label, value }) => `${label} ${value}`),
    ).toEqual([
      "Primary Ins ",
      "ClaimType InitialPlusPeriodic",
      "Frequency Monthly",
      "FeeBilled 110.00",
      "LastClaim None Sent",
      "NextClaim Stopped",
    ]);
  });
});
