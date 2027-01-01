// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { doubtsOf, likelyOf, linesOf, titleOf } from "./choice";
import { choice, eraClaim, procedure } from "./invented";

const ours = (ClaimProcNum: number, SegmentIndex: number | null, FeeBilled = 60) => ({
  ClaimProcNum,
  ProcNum: ClaimProcNum + 100,
  Status: "NotReceived" as const,
  CodeSent: "EX003",
  FeeBilled,
  SegmentIndex,
});

test("one likely claim is marked, two aren't", () => {
  expect(likelyOf([choice(1), choice(2, { IsLikely: true })])).toBe(2);
  expect(likelyOf([choice(1, { IsLikely: true }), choice(2, { IsLikely: true })])).toBeNull();
  expect(titleOf(eraClaim(1, { IsReversal: true }))).toMatch(/Claim Reversal/);
  expect(titleOf(eraClaim(1, { SplitWith: [2] }))).toMatch(/Split Claim/);
});

test("the payer's procedures without one of ours stand first, then what fits, then ours alone", () => {
  const claim = eraClaim(1, { Procedures: [procedure(10), procedure(11, { CodeBilled: "EX004", Fee: 35 })] });
  const lines = linesOf(claim, choice(1, { Procedures: [ours(1, 10), ours(2, null, 20)] }));
  expect(lines.map(({ code, isMatch, eraCode }) => [code, isMatch, eraCode])).toEqual([
    ["", false, "EX004"],
    ["EX003", true, "EX003"],
    ["EX003", false, ""],
  ]);
});

test("a claim that fits asks nothing", () => {
  expect(doubtsOf(eraClaim(1), choice(1))).toEqual([]);
  expect(
    doubtsOf(eraClaim(1, { UnknownAmounts: ["Fee"], DateServiceFrom: null, DateServiceTo: null }), choice(1)),
  ).toEqual([]);
});

test("another fee and another date are each asked about", () => {
  const doubts = doubtsOf(eraClaim(1), choice(1, { ClaimFee: 90, DateService: "2026-12-20" }));
  expect(doubts).toHaveLength(2);
  expect(doubts[0]).toContain("Claim fee on claim: 90.00\nExpected from ERA: 95.00");
  expect(doubts[1]).toContain("Date of service on claim: 12/20/2026\nExpected from ERA: 12/16/2026");
});

test("a payment taken back has the fee with a minus, and a preauthorization no date", () => {
  expect(doubtsOf(eraClaim(1, { IsReversal: true, Fee: -95 }), choice(1))).toEqual([]);
  const old = eraClaim(1, { DateServiceFrom: "1900-01-01", DateServiceTo: "1900-01-01" });
  expect(doubtsOf(old, choice(1, { ClaimType: "PreAuth" }))).toEqual([]);
  expect(doubtsOf(old, choice(1))).toHaveLength(1);
});

test("of a split claim the procedures have to fit, not the claim's fee", () => {
  const claim = eraClaim(1, { Fee: 60, SplitWith: [2], Procedures: [procedure(10)] });
  expect(doubtsOf(claim, choice(1, { Procedures: [ours(1, 10), ours(2, null)] }))).toEqual([]);
  expect(doubtsOf(claim, choice(1, { Procedures: [ours(2, null)] }))[0]).toMatch(/do not match this split/);
});
