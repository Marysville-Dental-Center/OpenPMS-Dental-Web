// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { fromAddress, requestOf, toAddress } from "./choices";
import { ageOf, briefDay, claimOf, deliveriesOf, putIn, usersFor } from "./claims";
import { definitionList, run as madeUp } from "./made-up/runs.mjs";
import type { Run } from "./run";

const today = "2027-01-12";
const run = (body = {}) => madeUp("OutstandingInsClaims", body, today) as Run;
const claimsOf = ({ Tables: [table] }: Run) => (table ? table.Rows.map((cells) => claimOf(table, { cells })) : []);
const withRows = (from: Run, change: (rows: unknown[][]) => unknown[][]): Run => ({
  ...from,
  Tables: from.Tables.map((table) => ({
    ...table,
    Rows: change(table.Rows.map((row) => [...(row as unknown[])])),
  })) as never,
});

test("a claim's delivery: held before to mail, to mail before failed, nothing when it was mailed", () => {
  const all = deliveriesOf(
    [{ ClaimNum: 1 }],
    [{ ClaimNum: 1 }, { ClaimNum: 2, FailReason: "Busy." }, { ClaimNum: 3 }, { ClaimNum: null }],
    [
      { ClaimNum: 1, State: "Waiting" },
      { ClaimNum: 3, State: "Printed" },
      { ClaimNum: 4, State: "Mailed" },
    ],
  );
  expect([...all]).toEqual([
    [1, { text: "Held" }],
    [2, { text: "Failed", why: "Busy." }],
    [3, { text: "To mail" }],
  ]);
});

test("a claim goes only to somebody who may change a sent claim", () => {
  const users = [1, 2, 3].map((number) => ({ number, name: `User ${number}` }));
  const rights = [
    { PermType: "ClaimSentEdit" as const, UserGroupNum: 7 },
    { PermType: "ClaimView" as const, UserGroupNum: 8 },
  ];
  const groups = [
    { UserNum: 1, UserGroupNum: 8 },
    { UserNum: 2, UserGroupNum: 7 },
  ];
  expect(usersFor(users, rights, groups)).toEqual([users[1]]);
});

test("days old in the address, and what is asked with them", () => {
  const definition = definitionList().Items.find(({ Report }) => Report === "OutstandingInsClaims");
  if (!definition) throw new Error("no report");
  const opening = { report: "OutstandingInsClaims", title: "" };
  const ask = (old: string | undefined) => requestOf(definition, opening, fromAddress(definition, { old }), today);
  expect(ask(undefined)).toEqual({});
  expect(ask("30-90")).toEqual({ DateFrom: "2026-10-14", DateTo: "2026-12-13" });
  expect(ask("60-")).toEqual({ DateTo: "2026-11-13" });
  // Both blank shows all.
  expect(ask("-")).toEqual({ DateTo: today });
  expect(ask("x-1")).toEqual({});
  expect(toAddress(definition, { old: { min: 30 }, range: { from: today, to: today }, options: {} })).toMatchObject({
    old: "30-",
    from: undefined,
  });
  expect(ageOf("2026-12-13", today)).toBe(30);
  expect(ageOf(today, today)).toBeUndefined();
  expect(["01/05/2027", "12/30/2026", ""].map((day) => briefDay(day, today))).toEqual(["01/05", "12/30/26", ""]);
});

test("after a save each claim of the patient stays in its place, or goes, and the sum goes with it", () => {
  const before = run();
  const all = claimsOf(before);
  const patient = new Set([912]);
  const own = all.filter(({ PatNum }) => PatNum === 912);
  expect(own).toHaveLength(2);
  const gone = own[0]?.ClaimNum;
  const part = withRows(run({ PatNums: [912] }), (rows) =>
    rows.filter(([ClaimNum]) => ClaimNum !== gone).map((row) => row.with(5, 2)),
  );
  const now = putIn(before, part, patient);
  expect(claimsOf(now).map(({ ClaimNum }) => ClaimNum)).toEqual(
    all.map(({ ClaimNum }) => ClaimNum).filter((one) => one !== gone),
  );
  expect(claimsOf(now).find(({ ClaimNum }) => ClaimNum === own[1]?.ClaimNum)?.UserNum).toBe(2);
  expect(now.Tables[0]?.Count).toBe(all.length - 1);
  expect(now.Tables[0]?.Sums.Amount).toBe(Number(before.Tables[0]?.Sums.Amount) - Number(own[0]?.Amount));
});

test("a claim that is new stands by its carrier and day", () => {
  const all = run();
  const [first] = claimsOf(all);
  const without = withRows(all, (rows) => rows.slice(1));
  const now = putIn(without, run({ PatNums: [first?.PatNum] }), new Set([Number(first?.PatNum)]));
  const places = claimsOf(now).map(({ Carrier, DateService }) => `${Carrier} ${DateService}`);
  expect(claimsOf(now)).toHaveLength(claimsOf(all).length);
  expect(places.filter((one) => one.startsWith("Example"))).toEqual(
    places.filter((one) => one.startsWith("Example")).toSorted(),
  );
});
