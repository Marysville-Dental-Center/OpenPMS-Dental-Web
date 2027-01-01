// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of a contact's page: details, texts, history, the chart.
import { expect, test } from "vitest";
import { ApiError } from "../../api/client";
import { detailsOf, faultsIn, followUpFault, updateOf } from "./details";
import { callWithoutNote, type Entry, linesOf } from "./history";
import { around, contact, now } from "./invented";
import { correctionsOf, patientLine } from "./status";
import { lengthOf, mayText, outcomeOf, refusalOf, type Text } from "./texts";

const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

test("only what was changed is sent, and what was emptied as nothing", () => {
  const nils = contact(83, { FName: "Nils", City: "Sampletown", State: "OR", Birthdate: "1988-05-22" });
  const details = detailsOf(nils);
  expect(updateOf(details, details)).toEqual({});
  expect(updateOf({ ...details, FName: " Nils ", City: " ", State: "wa", Birthdate: null }, details)).toEqual({
    City: null,
    State: "WA",
    Birthdate: null,
  });
});

test("what can't be entered", () => {
  const details = detailsOf(contact(83));
  const today = "2026-12-31";
  const wrong = (more: object) => Object.keys(faultsIn({ ...details, ...more }, today));
  expect(wrong({ Email: "nils@example.com", State: "or", Zip: "97000-1234", Birthdate: today })).toEqual([]);
  for (const Email of ["nils", "a@b@example.com", "nils@example", "nils@.com", "nils@example.", "n ils@example.com"])
    expect(wrong({ Email })).toEqual(["Email"]);
  expect(wrong({ State: "Oregon", Zip: "9700", Birthdate: "2027-01-01", LName: "x".repeat(101) })).toEqual([
    "LName",
    "Birthdate",
    "State",
    "Zip",
  ]);
  expect(followUpFault(ago(1), now)).toBeTruthy();
  expect(followUpFault(ago(-60), now)).toBeUndefined();
  expect(followUpFault(ago(-3 * 366 * 24 * 60), now)).toBeTruthy();
});

test("how long a text is, and how it goes", () => {
  expect(lengthOf("Hello {Nils}").words).toBe("14 of 160: one text");
  expect(lengthOf("x".repeat(161)).words).toBe("161 characters: goes as one picture message (MMS)");
  expect(lengthOf("Bis später ☺").words).toBe("12 of 70: one text (it has characters outside the basic set)");
  expect(lengthOf("one\r\ntwo")).toMatchObject({ words: "7 of 160: one text", isProblem: false });
  expect(lengthOf("a\u0007b").isProblem).toBe(true);
  expect(lengthOf("x".repeat(2049)).words).toBe("Too long: 2,049 of 2,048 characters.");
  expect(lengthOf(" \n")).toMatchObject({ isEmpty: true, words: "" });
});

test("whether a text may go", () => {
  expect(mayText(undefined)).toEqual({});
  expect(mayText({ Allowed: false, Code: "opted_out" }).reason).toContain("They replied STOP");
  expect(mayText({ Allowed: false, Code: "no_text_consent" }).isInChart).toBe(true);
  expect(mayText({ Allowed: true, NeedsQuietHoursConfirmation: true }).isQuiet).toBe(true);
  expect(mayText({ Allowed: true, RemainingToday: 1 }).message).toBe("1 text left today.");
  expect(mayText({ Allowed: true, RemainingToday: 11 })).toEqual({});
  expect(mayText({ Allowed: true }, "daily_limit").isBlocked).toBe(true);
});

const text = (more: Partial<Text> = {}): Text => ({
  TextNum: 71,
  Direction: "Outbound",
  Channel: "Sms",
  Phone: "+15035550183",
  Body: "Hello",
  State: "Sent",
  DateTime: ago(1),
  ...more,
});
const problem = (status: number, code: string) =>
  new ApiError({ type: "about:blank", title: "No", status, code }, null);

test("what came of a text", () => {
  expect(outcomeOf(text(), around)).toMatchObject({ message: "Sent at 9:11 AM.", isDone: true });
  expect(outcomeOf(text({ State: "Unknown" }), around)).toMatchObject({ isDone: true, isProblem: false });
  expect(outcomeOf(text({ State: "Failed", ErrorCode: "no_answer" }), around)).toEqual({
    message: "Not sent: the text service did not answer.",
    isProblem: true,
    isDone: false,
  });
  expect(refusalOf(problem(409, "opted_out")).refused).toBe("opted_out");
  expect(refusalOf(problem(409, "quiet_hours"))).toMatchObject({ refused: "quiet_hours", message: "" });
  // It may have gone: what was written stays, and is sent once at most.
  expect(refusalOf(problem(502, "")).message).toContain("the text may have gone");
  expect(refusalOf(problem(429, "")).message).toContain("the most texts it sends in a day");
});

const entry = (Kind: Entry["Kind"], minutes: number, more: Partial<Entry> = {}): Entry => ({
  Kind,
  DateTime: ago(minutes),
  Resource: `/${Kind}/${more.Key ?? minutes}`,
  ...more,
});

test("the history: who, what, and the text that isn't in it yet", () => {
  const nils = contact(83);
  const entries = [
    entry("Call", 60, { Key: 44, Direction: "Inbound", UserNum: 2, Summary: "3:12" }),
    entry("Text", 90, { Key: 70, Direction: "Inbound", Summary: "Hi" }),
    entry("Change", 120, { UserNum: 1, Change: { Action: "Classified", To: "Lead" } }),
    entry("Change", 130, { Change: { Action: "StatusChanged", From: "NewPatient", To: "Lead" } }),
  ];
  const texts = [
    text({ SentBy: "Staff", SentByUserNum: 1, State: "Delivered", DateTimeDelivered: ago(1) }),
    text({ TextNum: 70, Direction: "Inbound", DateTime: ago(90), Body: "Hi", Keyword: "Stop" }),
  ];
  const lines = linesOf(entries, texts, nils, around);
  expect(lines.map(({ title, about }) => [title, about])).toEqual([
    ["Text out", "Fran: Hello · Delivered 9:11 AM"],
    ["Call in, answered by Lena", "3:12"],
    ["Text in", "Them (STOP: no more texts): Hi"],
    ["Fran marked as Lead", ""],
    ["No longer booked: back to Lead", ""],
  ]);
  // On an older page it has no place.
  expect(linesOf(entries, texts, nils, around, false)).toHaveLength(4);
});

test("the call that waits for a note", () => {
  const waits = contact(47, { OpenInboxReasons: ["CallNote"] });
  const call = entry("Call", 60, { Key: 44, Direction: "Inbound", UserNum: 2, Notes: [] });
  expect(callWithoutNote(waits, [call])).toBe(call);
  expect(callWithoutNote(contact(47), [call])).toBeUndefined();
  expect(linesOf([call], [], waits, around)[0]?.about).toBe("No note yet");
});

test("whose chart it is, and what can be put right", () => {
  const known = contact(47, {
    Stage: "ExistingPatient",
    PatNum: 912,
    PatientName: "Demo, Ines",
    LinkedHow: "AutoMatched",
  });
  expect(patientLine(known)).toBe("Already a patient: this number is on Demo, Ines's chart (found automatically).");
  expect(correctionsOf(known).map(({ stage }) => stage)).toEqual(["NewPatient", "Lead"]);
  expect(patientLine(contact(71, { Stage: "NewPatient" }))).toBe("New patient (no chart linked yet).");
  expect(correctionsOf(contact(83))).toEqual([]);
});
