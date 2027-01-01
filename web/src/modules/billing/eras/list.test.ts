// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { eraClaim, eraRow } from "./invented";
import * as list from "./list";

const first = list.firstFilter("2026-12-31");

test("it opens with the last week and what is still to do", () => {
  expect(list.queryOf(first, { Opened: true })).toEqual({
    DateFrom: "2026-12-24",
    DateTo: "2026-12-31",
    Status: ["Unprocessed", "Partial", "NotFinalized"],
    Opened: true,
  });
  expect(list.queryOf({ ...first, view: "Finalized" })?.Status).toEqual(["Finalized"]);
  expect(list.queryOf({ ...first, view: "All" })).not.toHaveProperty("Status");
});

test("single statuses are taken out of the view, and nothing chosen asks nothing", () => {
  expect(list.queryOf({ ...first, only: ["Partial"] })?.Status).toEqual(["Partial"]);
  expect(list.queryOf({ ...first, only: [] })).toBeNull();
  expect(list.queryOf({ ...first, clinics: [] })).toBeNull();
});

test("any statuses together: what is just one view is that view, and none is every status", () => {
  const chosen = (...some: list.Choosable[]) => list.withStatuses(new Set(some));
  expect(chosen("Partial", "Finalized")).toEqual({ view: "All", only: ["Partial", "Finalized"] });
  expect(list.queryOf({ ...first, ...chosen("Finalized", "Partial") })?.Status).toEqual(["Partial", "Finalized"]);
  expect(chosen("NotFinalized", "Partial", "Unprocessed")).toEqual({ view: "Open", only: null });
  expect(chosen("Finalized")).toEqual({ view: "Finalized", only: null });
  expect(chosen()).toEqual({ view: "All", only: null });
  expect(list.statusesAsked({ ...first, ...chosen() })).toBeUndefined();
});

test("the filters go as they are typed, and an amount below zero is none", () => {
  const asked = list.queryOf({
    ...first,
    carrier: " Sample ",
    trace: "8812",
    controlId: "41",
    amountFrom: 10_050,
    amountTo: -100,
    clinics: [0, 2],
    automatableOnly: true,
  });
  expect(asked).toMatchObject({
    CarrierName: "Sample",
    TransRefNum: "8812",
    ControlId: "41",
    AmountFrom: 100.5,
    ClinicNums: [0, 2],
    AutomatableOnly: true,
  });
  expect(asked).not.toHaveProperty("AmountTo");
});

test("a row names its status and its clinics", () => {
  const abbr = (clinic: number): string => `Clinic ${clinic}`;
  expect(list.patientText(eraRow(1))).toBe("8 claims");
  expect(list.patientText(eraRow(1, { PatientName: "Model, Carla" }))).toBe("Model, Carla");
  expect(list.statusText("FinalizedSomeDetached")).toBe("Finalized*");
  expect(list.isFinalized("FinalizedAllDetached")).toBe(true);
  expect(list.isFinalized("NotFinalized")).toBe(false);
  expect(list.clinicText(eraRow(1), abbr)).toBe("");
  expect(list.clinicText(eraRow(1, { ClinicNums: [0] }), abbr)).toBe("Unassigned");
  expect(list.clinicText(eraRow(1, { ClinicNums: [2] }), abbr)).toBe("Clinic 2");
  expect(list.clinicText(eraRow(1, { ClinicNums: [0, 2] }), abbr)).toBe("(Multiple)");
});

test("the sum leaves out an amount that can't be read, and says so", () => {
  const rows = [eraRow(1), eraRow(2, { InsPaid: 0, UnknownAmounts: ["InsPaid"] }), eraRow(3, { InsPaid: 0.1 })];
  expect(list.togetherOf(rows)).toEqual({ count: 3, amount: 120_550, unread: 1 });
  expect(list.withOlder([eraRow(3)], [eraRow(1), eraRow(3)]).map(({ EtransNum }) => EtransNum)).toEqual([1, 3]);
});

test("each claim that is left says whose it is, as the reasons are the same words", () => {
  const Reason = "The carrier is not set to allow automated ERA processing.";
  const left = [
    { ClpSegmentIndex: 1, ClaimNum: 501, Reason: `One reason.\r\n${Reason}` },
    { ClpSegmentIndex: 2, Reason },
    { ClpSegmentIndex: 99, Reason },
  ];
  const claims = [eraClaim(1), eraClaim(2, { Patient: { ...eraClaim(2).Patient, LName: "Test", FName: "Ben" } })];
  expect(list.leftLines(left, claims)).toEqual([`Model, Carla: One reason. ${Reason}`, `Test, Ben: ${Reason}`, Reason]);
});

test("after several ERAs it says how many payments were made and what is left", () => {
  const all = { Posted: [501, 502], Left: [], ClaimPaymentNum: 88 };
  const some = { Posted: [503], Left: [{ ClpSegmentIndex: 9, Reason: "No claim found" }] };
  expect(list.postedText(all)).toBe("Claims Processed Successfully: 2\nPayment Finalized Successfully.");
  expect(
    list.seriesOf([
      { era: eraRow(1), posting: all },
      { era: eraRow(2), posting: some },
      { era: eraRow(3), refused: "Not authorized" },
    ]),
  ).toEqual({
    finalized: 1,
    left: [
      { era: eraRow(2), why: "Claims Processed Successfully: 1\nLeft for you: 1" },
      { era: eraRow(3), why: "Not authorized" },
    ],
  });
  expect(list.canBePosted("Finalized")).toBe(false);
});
