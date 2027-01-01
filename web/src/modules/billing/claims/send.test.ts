// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { check, claim } from "./invented";
import {
  afterRecheck,
  batchesOf,
  hasProblems,
  namesOf,
  problemsOf,
  refusedOf,
  sendButtons,
  sentText,
  sortChecked,
  sortedText,
} from "./send";
import { takeChecks } from "./waiting";

const refusal = (code: string, more: Partial<Schemas["Problem"]> = {}, status = 409) =>
  new ApiError({ type: "", title: "Refused", status, code, ...more }, null);

test("each finding says where it is and how it is corrected", () => {
  const found = check(1, {
    CanSend: false,
    MissingData: ["Subscriber ID"],
    Findings: [
      {
        Kind: "Missing",
        IsWarning: false,
        Text: "Subscriber ID",
        Place: "Subscriber",
        HowToFix: "Enter it in the plan.",
      },
      { Kind: "Connection", IsWarning: true, Text: "A long text", Message: "Short" },
    ],
  });
  expect(problemsOf(found)).toEqual([
    {
      severity: "Error",
      text: "Subscriber ID",
      place: "Subscriber",
      howToFix: "Enter it in the plan.",
      isConnection: false,
    },
    { severity: "Warning", text: "Short", isConnection: true },
  ]);
});

test("without findings the texts alone are shown", () => {
  const { Findings: _, ...found } = check(1, { CanSend: false, MissingData: ["Birthdate"], Warnings: ["Look", " "] });
  expect(problemsOf(found).map(({ severity, text }) => [severity, text])).toEqual([
    ["Error", "Birthdate"],
    ["Warning", "Look"],
  ]);
});

const warned = { Findings: [{ Kind: "Connection", IsWarning: true, Text: "Look" }] };
const five = [1, 2, 3, 4, 5].map((n) => claim(n));
const checks = takeChecks(new Map(), five, [
  check(1),
  check(2),
  check(3, { Warnings: ["Of the claim"], Findings: [{ Kind: "Other", IsWarning: true, Text: "Of the claim" }] }),
  check(4, warned),
  check(5, { CanSend: false, MissingData: ["Birthdate"] }),
]);

test("what was corrected stays in the panel and says so", () => {
  const problem = (text: string) => ({ severity: "Error" as const, text, isConnection: false });
  const first = afterRecheck([], [problem("Birthdate"), problem("Address")]);
  const second = afterRecheck(first, [problem("Address")]);
  expect(second.map(({ text, isResolved }) => [text, isResolved])).toEqual([
    ["Address", false],
    ["Birthdate", true],
  ]);
  const again = afterRecheck(second, [problem("Birthdate")]);
  expect(again.filter(({ isResolved }) => !isResolved).map(({ text }) => text)).toEqual(["Birthdate"]);
});

test("errors stay, warnings of the connection ask, and others go", () => {
  const sorted = sortChecked(five, checks);
  expect(hasProblems(sorted)).toBe(true);
  expect(sortedText(sorted)).toBe("5 claims checked. 3 can go, 1 has an error, 1 has a warning.");
  const { all, good } = sendButtons(sorted);
  expect([all?.label, good?.label]).toEqual(["Send 4, with the warning", "Send only the 3"]);
  expect(all?.claims).toHaveLength(4);
});

test("a claim that nobody checked doesn't go", () => {
  expect(sortChecked([claim(9)], checks).kept).toHaveLength(1);
});

test("the buttons when nothing warns, and when nothing can go", () => {
  expect(sendButtons({ good: [claim(1)], warned: [], kept: [claim(5)] })).toMatchObject({
    all: { label: "Send 1 claim" },
  });
  expect(sendButtons({ good: [], warned: [claim(4)], kept: [] }).all?.label).toBe("Send anyway");
  expect(sendButtons({ good: [], warned: [], kept: [claim(5)] })).toEqual({});
});

test("a batch is of one clinic, one clearinghouse and one kind", () => {
  const claims = [
    claim(1, { ClinicNum: 2 }),
    claim(2, { ClinicNum: 3 }),
    claim(3, { ClinicNum: 2 }),
    claim(4, { ClinicNum: 2, MedType: "Medical" }),
  ];
  const nums = (hasClinics: boolean) =>
    batchesOf(claims, { hasClinics }).map((batch) => batch.map(({ ClaimNum }) => ClaimNum));
  expect(nums(true)).toEqual([[1, 3], [2], [4]]);
  expect(nums(false)).toEqual([[1, 2, 3], [4]]);
});

test("a claim that was sent meanwhile leaves the marks, and the others stay", () => {
  const error = refusal("already_sent", {
    detail: "Claim 2 was already sent.",
    references: [{ kind: "Claim", num: 2, text: "Claim 2", name: "Ines Demo's claim" }],
  });
  expect(refusedOf(error, [claim(1), claim(2)])).toEqual({
    off: [2],
    isUnknown: false,
    isToCheck: false,
    text: "Ines Demo's claim was already sent. Nothing was sent. The other claims are still marked.",
  });
});

test("a claim that waits for its pictures stays marked", () => {
  const references = [{ kind: "Claim" as const, num: 1, text: "Claim 1" }];
  const error = refusal("claim_attachments_owed", { detail: "Claim 1 waits.", references });
  expect(refusedOf(error, [claim(1)])).toMatchObject({ off: [], text: "Claim 1 waits." });
});

test("a lost answer says that nobody knows, and never that nothing was sent", () => {
  for (const error of [refusal("save_in_doubt", {}, 504), new TypeError("gone")]) {
    const refused = refusedOf(error, [claim(1), claim(2)]);
    expect(refused.isUnknown).toBe(true);
    expect(refused.text).toContain("Do not send again yet.");
  }
  expect(refusedOf(refusal("api_unreachable", {}, 502), [claim(1)]).isUnknown).toBe(false);
});

test("sent, but the clearinghouse's answer can't be read: none of them goes again", () => {
  const refused = refusedOf(refusal("acknowledgement_unavailable", {}, 503), [claim(1), claim(2)]);
  expect(refused.off).toEqual([1, 2]);
  expect(refused.text).toMatch(/^The claims were sent/);
});

test("something missing has the claims checked again", () => {
  expect(refusedOf(refusal("claims_invalid", {}, 422), [claim(1)]).isToCheck).toBe(true);
});

test("words afterwards, and a long list cut short", () => {
  expect(sentText(1, 0)).toBe("1 claim sent.");
  expect(sentText(4, 1)).toBe("4 claims sent. 1 stays in the list.");
  expect(namesOf(five, 3).at(-1)).toBe("and 2 more");
  expect(namesOf(five, 5)).toHaveLength(5);
});
