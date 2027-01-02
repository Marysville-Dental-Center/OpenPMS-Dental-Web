// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { amountText } from "./amounts";
import * as one from "./era";
import { era, eraClaim, matched, message, procedure } from "./invented";

const entered = eraClaim(1, { IsEntered: true, MatchKind: "Attached", Claim: matched(501, { ClaimStatus: "R" }) });
const detached = eraClaim(2, { MatchKind: "Detached", Claim: null, DoNamesDiffer: null });
const unmatched = eraClaim(3, { MatchKind: "None", Claim: null, DoNamesDiffer: null });
const open = eraClaim(4);

test("the payment is in balance when it is the claims less the adjustments", () => {
  expect(one.balanceOf(message())).toEqual({
    claims: 123_040,
    adjustments: 2500,
    calculated: 120_540,
    payment: 120_540,
    isEven: true,
  });
  expect(one.balanceOf(message({ Amount: 1000 })).isEven).toBe(false);
  expect(one.balanceOf(message({ IsCredit: false })).payment).toBe(-120_540);
  expect(one.balanceOf(message({ UnknownAmounts: ["Amount"] }))).toMatchObject({ payment: null, isEven: null });
});

test("an amount that can't be read stays empty", () => {
  expect(amountText(eraClaim(1, { Paid: 0, UnknownAmounts: ["Paid"] }), "Paid")).toBe("");
  expect(amountText(eraClaim(1, { Paid: 0 }), "Paid")).toBe("0.00");
  expect(one.totalText([open, eraClaim(5, { UnknownAmounts: ["Paid"] })], "Paid")).toBe("");
  expect(one.totalText([open, eraClaim(5)], "Paid")).toBe("152.00");
});

test("the columns are those that were set up, with Recd and Patient always there", () => {
  expect(one.columnsOf([])).toHaveLength(11);
  expect(one.columnsOf(["InsPaid", "Something else"])).toEqual(["Recd", "Patient", "InsPaid"]);
  expect(one.columnsOf(["Patient", "Recd", "Allowed"])).toEqual(["Patient", "Recd", "Allowed"]);
});

test("each claim says how far it is", () => {
  expect([entered, detached, unmatched, open].map(one.enteredOf)).toEqual(["yes", "detached", "unmatched", "no"]);
  expect(one.stepsText(one.stepsOf([entered, entered, detached, unmatched, open]))).toBe(
    "2 received, 1 to enter, 1 without a match, 1 detached",
  );
  const part = eraClaim(6, { NotEnteredPaid: 28 });
  expect(one.enteredOf(part)).toBe("part");
  expect(one.enteredHint(part)).toMatch(/^\$28\.00 of this payment isn't entered yet/);
  expect(one.enteredHint(eraClaim(6, { UnknownAmounts: ["NotEnteredPaid"] }))).toMatch(/also when it is 0/);
  const maybe = eraClaim(7, { MayBeEntered: true });
  expect(one.enteredOf(maybe)).toBe("maybe");
  expect(one.enteredHint(maybe)).toMatch(/was not entered from this ERA/);
  expect(one.enteredHint({ ...maybe, UnknownAmounts: ["Paid"] })).toMatch(/can't be read/);
  expect(one.enteredHint(open)).toBe("");
});

test("Enter goes to the next step of a claim", () => {
  expect([entered, detached, unmatched, open].map(one.openingOf)).toEqual(["claim", "pick", "pick", "payment"]);
  expect(one.openingOf(eraClaim(6, { NotEnteredPaid: 28 }))).toBe("claim");
});

test("the next claim is below, then from the top, and never one that is done", () => {
  const claims = [open, entered, detached, unmatched];
  expect(one.nextToEnter(claims, 4)?.ClpSegmentIndex).toBe(3);
  expect(one.nextToEnter(claims, 3)?.ClpSegmentIndex).toBe(4);
  expect(one.nextToEnter([entered, detached], 1)).toBeUndefined();
});

test("a claim keeps its place when the ERA is read again", () => {
  const places = one.inOrder([eraClaim(1), eraClaim(2), eraClaim(3)], [3, 1]);
  expect(places.map(({ ClpSegmentIndex }) => ClpSegmentIndex)).toEqual([3, 1, 2]);
});

test("the parts that the payer made of one claim go together, and only a claim picked by hand takes the number", () => {
  const parts = [
    eraClaim(1, { SplitWith: [2, 3] }),
    eraClaim(2, { SplitWith: [1, 3] }),
    eraClaim(3, { SplitWith: [1, 2], MatchKind: "Detached" }),
  ];
  const [main = open] = parts;
  expect(one.attachesOf(parts, main, 501, false)).toEqual([
    { ClpSegmentIndex: 1, ClaimNum: 501 },
    { ClpSegmentIndex: 2, ClaimNum: 501 },
  ]);
  expect(one.attachesOf(parts, main, 777, true)).toEqual([
    { ClpSegmentIndex: 1, ClaimNum: 777, ClaimIdentifier: "48809" },
    { ClpSegmentIndex: 2, ClaimNum: 777 },
  ]);
  expect(one.attachesOf([open], { ...open, ControlNumber: "0" }, 777, true)).toEqual([
    { ClpSegmentIndex: 4, ClaimNum: 777 },
  ]);
  expect(one.attachesOf([entered], entered, 501, false)).toEqual([]);
});

test("Detach warns of a received claim and of several", () => {
  expect(one.detachOf([])).toHaveProperty("refused");
  expect(one.detachOf([detached])).toHaveProperty("refused");
  expect(one.detachOf([open])).toEqual({ chosen: [open], question: "" });
  expect(one.detachOf([unmatched, detached])).toEqual({ chosen: [unmatched], question: "" });
  const both = one.detachOf([entered, open]);
  expect(both).toMatchObject({ question: expect.stringMatching(/will not reverse any payment.*\n.*at once/) });
});

test("Find Claim Matches is for claims that aren't attached", () => {
  expect(one.findAgainOf([])).toHaveProperty("refused");
  expect(one.findAgainOf([detached, entered])).toEqual({ refused: "Only manually detached rows can be selected." });
  expect(one.findAgainOf([detached, open])).toEqual({ chosen: [2], question: "" });
  expect(one.foundAgain([eraClaim(2), unmatched, eraClaim(9)], [2, 3])).toEqual([{ claim: eraClaim(2), num: 501 }]);
});

test("money of the payer's message that isn't on the claim is told, also of a claim that counts as entered", () => {
  const sums = (InsPayAmt: number) => ({ InsPayEst: 0, InsPayAmt, WriteOffEst: 0, WriteOff: 0 });
  const less = eraClaim(1, { IsEntered: true, MatchKind: "Attached", Paid: 113.6, Sums: sums(80) });
  expect(one.notOnClaim([less], less)).toEqual({ paid: 11360, has: 8000, missing: 3360 });
  expect(one.linesToLook([less])).toEqual([
    "Model, Carla: 33.60 not on this claim. The payer's message says 113.60, the claim has 80.00.",
  ]);
  const nothing = (more: object) => {
    const claim = { ...less, ...more };
    expect(one.notOnClaim([claim], claim)).toBeNull();
  };
  nothing({ Sums: sums(113.6) });
  // More is on it than this payment: others go on top of each other.
  nothing({ Sums: sums(200) });
  nothing({ IsEntered: false });
  nothing({ Sums: null });
  nothing({ IsReversal: true });
  nothing({ UnknownAmounts: ["Paid"] });
  // Of two parts that the payer made of one claim, both count, and it is said once.
  const parts = [
    { ...less, Paid: 50, SplitWith: [2] },
    { ...less, ClpSegmentIndex: 2, Paid: 63.6, SplitWith: [1] },
  ];
  expect(one.linesToLook(parts)).toHaveLength(1);
  expect(one.linesToLook(parts.map((part) => ({ ...part, Sums: sums(113.6) })))).toEqual([]);
});

test("a claim on which this payment isn't entered says what insurance has paid on it already", () => {
  const Sums = { InsPayEst: 0, InsPayAmt: 165.2, WriteOffEst: 0, WriteOff: 0 };
  const typed = eraClaim(1, { MatchKind: "Attached", Paid: 183.2, Sums });
  const line =
    "Model, Carla: 165.20 was entered on this claim already. The payer's message says 183.20. It may be this payment.";
  expect(one.linesToLook([typed])).toEqual([line]);
  expect(one.linesToLook([{ ...typed, MayBeEntered: true }])).toEqual([line]);
  expect(one.linesToLook([{ ...typed, Sums: { ...Sums, InsPayAmt: 0 } }])).toEqual([]);
  expect(one.linesToLook([{ ...typed, IsReversal: true }])).toEqual([]);
  expect(one.linesToLook([{ ...typed, MatchKind: "Detached" }])).toEqual([]);
});

test("what is still to enter is said before the ERA is finalized", () => {
  const sums = (InsPayAmt: number) => ({ InsPayEst: 0, InsPayAmt, WriteOffEst: 0, WriteOff: 0 });
  const typed = eraClaim(11, { MatchKind: "Attached", Paid: 105.6, Sums: sums(94.6) });
  const amounts = "The payer's message says 105.60, the claim has 94.60.";
  expect(one.stillToEnter([entered])).toEqual([]);
  expect(one.stillToEnter([entered, typed])).toEqual([
    "1 claim is still to enter.",
    `Model, Carla: 11.00 not on this claim. ${amounts}`,
  ]);
  // What is on it may be another ERA's: then how much of this one is missing can't be told.
  const onTop = { ...typed, ClpSegmentIndex: 12, IsSupplemental: true };
  expect(one.stillToEnter([typed, onTop, { ...typed, ClpSegmentIndex: 13, Sums: null }])).toEqual([
    "3 claims are still to enter.",
    `Model, Carla: 11.00 not on this claim. ${amounts}`,
    `Model, Carla: ${amounts}`,
  ]);
});

test("a button that is off says why", () => {
  expect(one.finalizeOff(era())).toBeNull();
  // Each claim has a row on some payment then, which may be an earlier check's.
  for (const Status of ["NotFinalized", "Finalized", "FinalizedSomeDetached"])
    expect(one.finalizeOff(era({ Summary: { Status } as never }))).toBeNull();
  const claims = message({ Claims: [entered, open, unmatched] });
  expect(one.finalizeOff(era({ BatchRefusal: "ClaimsNotReceived", Message: claims }))).toBe(
    "Enter or detach each claim first: 1 to enter, 1 without a match.",
  );
  expect(one.autoProcessOff(era({ AutoProcessRefusal: "Status" }))).toMatch(/Unprocessed, Partial, or NotFinalized/);
  expect(one.deleteOff(era({ DeleteRefusal: "ReceivedClaims" }))).toMatch(/received claims/);
});

test("the fee of a procedure less its adjustments is what is paid", () => {
  const adjustment = (Code: string, Amount: number) => ({
    Group: { Code, Descript: null },
    Reason: null,
    Amount,
    IsDeductible: false,
    UnknownAmounts: [],
  });
  const paid = procedure(1, {
    Fee: 100,
    Adjustments: [adjustment("PR", 20), adjustment("CO", 10), adjustment("OA", 5)],
  });
  expect(one.procedureSums(paid)).toEqual({ patient: 2000, contract: 1000, payer: 0, other: 500, calculated: 6500 });
  expect(one.claimCalculated(eraClaim(1, { Fee: 100, Procedures: [paid], Adjustments: [adjustment("CO", 1)] }))).toBe(
    6400,
  );
});

test("names, dates and codes read as staff know them", () => {
  expect(one.nameText(open.Patient)).toBe("Model, Carla");
  expect(one.datesText(open)).toBe("12/16/2026");
  expect(one.datesText(eraClaim(1, { DateServiceTo: "2026-12-18" }))).toBe("12/16/2026 to 12/18/2026");
  expect(one.datesText(eraClaim(1, { DateServiceFrom: null, DateServiceTo: null }))).toBe("");
  expect(one.codeText({ Code: "CHK", Descript: "Check" })).toBe("CHK - Check");
  expect(one.patientsOf([open, entered, detached])).toEqual([912]);
});

test("what the payer says of a claim's adjustments, as a note has it", () => {
  const amount = { Amount: 5, IsDeductible: false, UnknownAmounts: [] };
  const Adjustments = [
    { ...amount, Group: { Code: "CO", Descript: "Contract" }, Reason: { Code: "45", Descript: "Above the fee" } },
    { ...amount, Group: { Code: "PR", Descript: "Patient" }, Reason: null },
  ];
  expect(one.remarksOf({ Adjustments })).toBe("Contract - Above the fee\nPatient - ");
});

test("what can't be read is said once, and a missing end always", () => {
  const unreadable = (Place: string, Leaves: "Claim" | "Era" | "Nothing", Words: string) =>
    ({
      Kind: "Missing",
      Place,
      SegmentIndex: 0,
      ClpSegmentIndex: null,
      SvcSegmentIndex: null,
      Text: null,
      Leaves,
      Words,
    }) as const;
  const Unreadable = [
    unreadable("CLP", "Claim", "An amount can't be read."),
    unreadable("CLP", "Claim", "An amount can't be read."),
    unreadable("DTM", "Nothing", "A date can't be read."),
    unreadable("IEA", "Nothing", "The end of the file (IEA) is missing."),
  ];
  expect(one.unreadOf({ Unreadable })).toEqual(["An amount can't be read.", "The end of the file (IEA) is missing."]);
});

test("a payment that stands on the claim already wants a look, and its rest is entered where the API says", () => {
  const before = {
    Paid: 50,
    PaidWithoutEra: 50,
    PaidFromEras: 0,
    EraPays: 76,
    PaidAfter: 126,
    Missing: 26,
    WhyNotTheSame: null,
    TypedMore: [],
  };
  const look = eraClaim(1, { MayBeEntered: true, PaymentBefore: before });
  expect(one.enteredOf(look)).toBe("maybe");
  expect(one.enteredHint(look)).toMatch(
    /^50\.00 stands on this claim already.*This ERA pays 76\.00\. Enter the payment/,
  );
  expect(one.openingOf(look)).toBe("payment");
  const part = (EnterRestIn?: "PaymentWindow" | "Claim") =>
    eraClaim(2, { NotEnteredPaid: 26, ...(EnterRestIn && { EnterRestIn }) });
  expect([part("PaymentWindow"), part("Claim"), part()].map(one.openingOf)).toEqual(["payment", "claim", "claim"]);
  expect(one.enteredHint(part("PaymentWindow"))).toMatch(/^\$26\.00 of this payment isn't entered yet/);
  expect(one.enteredHint(part("Claim"))).toMatch(/a person has to say for which procedure/);
  expect(one.enteredHint(part())).toMatch(/Type it in that claim, not from this ERA\./);
});

test("the parts of one split claim name their rest once", () => {
  const parts = [
    eraClaim(1, { NotEnteredPaid: 26, SplitWith: [2] }),
    eraClaim(2, { NotEnteredPaid: 26, SplitWith: [1] }),
  ];
  expect(one.withRest([...parts, eraClaim(3)]).map(({ ClpSegmentIndex }) => ClpSegmentIndex)).toEqual([1]);
});
