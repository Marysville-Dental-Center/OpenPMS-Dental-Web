// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { check, claim, openSend } from "./invented";
import {
  type Checks,
  checkOf,
  chosenOf,
  countByClinic,
  countStates,
  countToSend,
  factsOf,
  factsText,
  nextUnsent,
  ordinalText,
  shownOf,
  takeChecks,
} from "./waiting";

const clock = { today: "2027-01-04" };
const none: Checks = new Map();
const say = (one: ReturnType<typeof claim>, checks = none) => factsText(factsOf(one, checks, clock));

test("a claim that nobody checked says that it is checked when it is sent", () => {
  expect(say(claim(1))).toBe("Checked when it is sent");
});

test("what a check found goes when the claim was changed since", () => {
  const before = claim(1);
  const checks = takeChecks(none, [before], [check(1)]);
  expect(say(before, checks)).toBe("Ready");
  expect(checkOf({ ...before, SecDateTEdit: "2026-12-29T10:00:00-08:00" }, checks)).toBeUndefined();
});

test("a check of some claims leaves those of the others", () => {
  const claims = [claim(1), claim(2)];
  const checks = takeChecks(takeChecks(none, claims, [check(1), check(2)]), claims, [
    check(2, { CanSend: false, MissingData: ["Birthdate"] }),
    check(9),
  ]);
  expect([...checks.keys()]).toEqual([1, 2]);
  expect(claims.map((one) => say(one, checks))).toEqual(["Ready", "Missing: Birthdate"]);
});

test("a claim that can't go says why, also when nothing of it is missing", () => {
  const sayOf = (more: object) => say(claim(1), takeChecks(none, [claim(1)], [check(1, { CanSend: false, ...more })]));
  expect(sayOf({ AttachmentsIncompleteProcNums: [4, 5] })).toBe(
    "Missing: Attachments not completed by the provider: 2 procedures",
  );
  expect(sayOf({})).toBe("Missing: This claim can't be sent.");
});

test("records stand in the words by the names that staff know", () => {
  const found = check(1, {
    Warnings: ["Provider 7 has no license number"],
    References: [{ Kind: "Provider", Num: 7, Text: "Provider 7", Name: "Dr. Example" }],
  });
  expect(say(claim(1), takeChecks(none, [claim(1)], [found]))).toBe("Warning: Dr. Example has no license number");
});

test("a claim on paper has no findings, and one that is on its way says only that", () => {
  const checks = takeChecks(none, [claim(1)], [check(1, { Warnings: ["Look"] })]);
  expect(factsOf(claim(1, { CanSendElect: false }), checks, clock)).toMatchObject({ state: "paper", warnings: [] });
  expect(say(claim(1, { LegacySend: openSend("Sending") }), checks)).toBe(
    "Being sent since 9:05 AM by K. Pattern on DESK-EXAMPLE",
  );
  expect(say(claim(1, { LegacySend: openSend("Unknown") }), checks)).toContain("Settle it before sending again.");
});

test("a send without an answer is the first warning", () => {
  const one = claim(1, { UnconfirmedSend: "2027-01-03T16:10:00-08:00" });
  const facts = factsOf(one, takeChecks(none, [one], [check(1, { Warnings: ["Look"] })]), clock);
  expect(facts.warnings[0]).toMatch(/^May have been sent .*4:10 PM\. Ask the clearinghouse/);
  expect(facts.warnings[1]).toBe("Look");
});

const names = { provider: (n: number | null) => (n === 7 ? "EXA" : "SAM"), clinic: String, clearinghouse: String };

test("the filters look for a part of the word, whatever its case", () => {
  const claims = [
    claim(1, { ProcCodes: ["EX001", "EX002"] }),
    claim(2, { CarrierName: "Pattern Mutual", ProvTreat: 8, ClinicNum: 5, CustomTracking: 30 }),
  ];
  const nums = (filter: object) => shownOf(claims, filter, names).map(({ ClaimNum }) => ClaimNum);
  expect(nums({})).toEqual([1, 2]);
  expect(nums({ carrier: " mutual " })).toEqual([2]);
  expect(nums({ provider: "ex" })).toEqual([1]);
  expect(nums({ procedure: "ex002" })).toEqual([1]);
  expect(nums({ clinics: [0] })).toEqual([1]);
  expect(nums({ clinics: [] })).toEqual([1, 2]);
  expect(nums({ tracking: 30 })).toEqual([2]);
});

test("Next Unsent goes to the next clinic with claims and begins again at the top", () => {
  const counts = countByClinic([claim(1, { ClinicNum: 2 }), claim(2, { ClinicNum: 4 }), claim(3)]);
  expect(nextUnsent([0, 2, 3, 4], [], counts)).toBe(2);
  expect(nextUnsent([0, 2, 3, 4], [2], counts)).toBe(4);
  expect(nextUnsent([0, 2, 3, 4], [4], counts)).toBe(2);
  expect(nextUnsent([0, 2, 3, 4], [2, 4], counts)).toBeUndefined();
});

test("the line under the list counts each claim once, and paper is ready", () => {
  const claims = [claim(1), claim(2), claim(3, { CanSendElect: false }), claim(4, { LegacySend: openSend("Sending") })];
  const checks = takeChecks(none, claims, [check(1), check(2, { CanSend: false })]);
  expect(countStates(claims, checks, clock)).toEqual({
    ready: 2,
    paper: 1,
    missing: 1,
    warning: 0,
    unchecked: 0,
    open: 1,
  });
});

test("nothing marked: all electronic claims go with Send, all on paper with Print", () => {
  const claims = [claim(1), claim(2, { CanSendElect: false }), claim(3, { LegacySend: openSend("Unknown") })];
  const nums = (doing: "send" | "print") => chosenOf(claims, new Set(), doing).claims.map(({ ClaimNum }) => ClaimNum);
  expect(nums("send")).toEqual([1]);
  expect(nums("print")).toEqual([2]);
  expect(chosenOf(claims, new Set(), "send").isAll).toBe(true);
});

test("marked: those go, without one that is already on its way", () => {
  const claims = [claim(1), claim(2), claim(3, { LegacySend: openSend("Unknown") })];
  const chosen = chosenOf(claims, new Set([1, 3]), "send");
  expect(chosen.claims.map(({ ClaimNum }) => ClaimNum)).toEqual([1]);
  expect(chosen.stopped.map(({ ClaimNum }) => ClaimNum)).toEqual([3]);
  expect(chosen.isAll).toBe(false);
});

test("Send says how many go: those that miss something don't", () => {
  const claims = [claim(1), claim(2), claim(3)];
  const checks = takeChecks(none, claims, [check(1), check(2, { CanSend: false })]);
  expect(countToSend(chosenOf(claims, new Set(), "send"), checks)).toBe(2);
});

test("the coverage's place", () => {
  expect([0, 1, 2, 3, 4].map(ordinalText)).toEqual(["", "Pri", "Sec", "Ter", "4th"]);
});
