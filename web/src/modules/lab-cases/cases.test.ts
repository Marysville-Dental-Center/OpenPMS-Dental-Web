// SPDX-License-Identifier: AGPL-3.0-or-later
// A lab case in words, and what is sent of it.
import { expect, test } from "vitest";
import { changesOf, merged } from "../../app/form";
import {
  dueWords,
  inView,
  isMissing,
  momentOf,
  momentText,
  nextStep,
  type Shown,
  stateOf,
  visitText,
  wayToVisit,
} from "./cases";
import { fieldsOfLab, labFaults, serviceFault, servicesBody } from "./laboratory";
import { keptBecause } from "./useActs";
import { bodyOf, caseFaults, fieldsOf } from "./useCase";

const zoned = () => ({ day: "2026-12-30", minutes: 1 });
const today = "2026-12-31";

test("a time keeps the practice's own clock; only one in UTC is brought into its zone", () => {
  expect(momentText(momentOf("2026-12-14T16:10:00-08:00", zoned))).toBe("12/14/2026 4:10 PM");
  expect(momentOf("2026-12-31T08:01:00Z", zoned)).toEqual(zoned());
  expect([momentOf(null, zoned), momentOf("", zoned), momentText(null)]).toEqual([null, null, ""]);
});

test("the last step that has a time says how far it is, whatever is missing before it", () => {
  const time = "2026-12-30T10:20:00-08:00";
  expect(stateOf({}).text).toBe("Not Sent");
  expect(stateOf({ DateTimeSent: time }).text).toBe("Sent");
  expect(stateOf({ DateTimeRecd: time }).text).toBe("Received");
  expect(stateOf({ DateTimeChecked: time, DateTimeSent: time }).text).toBe("Quality Checked");
  expect(
    [nextStep({}), nextStep({ DateTimeSent: time }), nextStep({ DateTimeRecd: time })].map((one) => one?.name),
  ).toEqual(["Sent", "Received", "Checked"]);
  expect(nextStep({ DateTimeChecked: time })).toBeNull();
});

test("the visit in words", () => {
  const visit = {
    AptNum: 1,
    AptStatus: "Scheduled" as const,
    AptDateTime: "2026-12-31T09:00:00-08:00",
    ProcDescript: "",
  };
  expect(visitText(visit, today, zoned)).toBe("Today, 12/31/2026, 9:00 AM");
  expect(visitText(visit, "2026-12-30", zoned)).toBe("12/31/2026, 9:00 AM");
  expect(visitText({ ...visit, AptStatus: "UnschedList" }, today, zoned)).toBe("Unscheduled");
  expect(visitText({ ...visit, AptDateTime: null }, today, zoned)).toBe("No date");
});

test("when it is due against the visit, and whether it came in time", () => {
  const at = (day: string, minutes = 720) => ({ day, minutes });
  const now = at(today, 548);
  const words = (due: string, visit: string | null, received: string | null) =>
    dueWords({ due: at(due), visit: visit ? at(visit) : null, received: received ? at(received, 620) : null, now });
  expect(words("2026-12-30", "2026-12-31", "2026-12-30")).toBe("One day before the visit. It came in time.");
  expect(words("2026-12-28", "2026-12-31", "2026-12-30")).toBe("3 days before the visit. It came late.");
  expect(words("2026-12-31", "2026-12-31", null)).toBe("On the day of the visit.");
  expect(words("2026-12-30", "2026-12-29", null)).toBe("Later than the visit. It isn't here yet.");
  expect(words("2027-01-04", null, null)).toBe("");
  expect(dueWords({ due: null, visit: at(today), received: null, now })).toBe("");
});

const row = (more: Partial<Shown>): Shown => ({
  LabCaseNum: 1,
  ETag: "",
  PatNum: 912,
  LName: "Demo",
  FName: "Ines",
  MiddleI: "",
  Preferred: "",
  AptNum: 7,
  AptStatus: "Scheduled",
  AptDateTime: "2027-01-02T09:00:00-08:00",
  AptClinicNum: null,
  Op: null,
  ProcDescript: "",
  LaboratoryNum: 1,
  LaboratoryName: "",
  LaboratoryPhone: "",
  DateTimeSent: "2026-12-15T09:00:00-08:00",
  DateTimeRecd: null,
  DateTimeChecked: null,
  Instructions: "",
  ...more,
});

test("a mark when the visit is near and the case isn't here", () => {
  expect(isMissing(row({}), today)).toBe(true);
  expect(isMissing(row({ AptDateTime: "2027-01-04T09:00:00-08:00" }), today)).toBe(false);
  expect(isMissing(row({ DateTimeRecd: "2026-12-30T09:00:00-08:00" }), today)).toBe(false);
  expect(isMissing(row({ AptStatus: "Broken" }), today)).toBe(false);
  expect(isMissing(row({ AptNum: null, AptStatus: null, AptDateTime: null }), today)).toBe(false);
});

test("the views, and where Go to Appointment leads", () => {
  const rows = [row({}), row({ LabCaseNum: 2, AptNum: null })];
  expect(inView(rows, "Open").map((one) => one.LabCaseNum)).toEqual([1]);
  expect(inView(rows, "All")).toHaveLength(2);
  expect(inView(rows, "Without a visit").map((one) => one.LabCaseNum)).toEqual([2]);
  expect(wayToVisit(row({}))).toEqual({ to: "/appointments/book?date=2027-01-02" });
  expect(wayToVisit(row({ AptNum: null }))).toEqual({ why: "There are no appointments for unattached lab cases." });
  expect(wayToVisit(row({ AptStatus: "UnschedList" }))).toEqual({ why: "Cannot go to an unscheduled appointment." });
});

test("only what changed is sent, but every product is named", () => {
  const before = {
    LabCaseNum: 1,
    LaboratoryNum: 1,
    ProvNum: 1,
    LabFee: 185,
    Products: [{ LabCaseProductNum: 5, Material: "A" }],
  };
  const fields = fieldsOf(before);
  const mine = { ...fields, LabFee: 19_050, AptNum: null, Products: [...fields.Products, { Material: "B" }] };
  expect(bodyOf(changesOf(fields, mine) ?? {}, mine, before.Products)).toEqual({
    LabFee: 190.5,
    Products: [{ LabCaseProductNum: 5 }, { Material: "B", Shade: "", ToothRange: "", Notes: "" }],
  });
  expect(caseFaults(fieldsOf({}))).toEqual({
    LaboratoryNum: "Please select a lab first.",
    ProvNum: "Please select a provider first.",
  });
  // Lists are compared by what is in them, as they come anew with each answer.
  const theirs = { ...fieldsOf(structuredClone(before)), InvoiceNum: "7" };
  expect(merged(fields, mine, theirs)).toEqual({ mine: { ...mine, InvoiceNum: "7" }, clashes: [] });
});

test("one with a slip, or that was sent online, can't be deleted", () => {
  expect(keptBecause({ window: undefined })).toBeUndefined();
  expect(keptBecause({ window: { LabSlipSheetNum: 3 } as never })).toContain("lab slip is still attached");
  expect(keptBecause({ window: { Glidewell: { Sent: {} } } as never })).toContain("sent to Glidewell");
});

test("a laboratory's services, in the words of the old windows", () => {
  const one = { LabTurnaroundNum: 3, Description: "Crown", DaysPublished: "", DaysActual: "7" };
  expect(serviceFault(one)).toBeNull();
  expect(serviceFault({ ...one, DaysActual: "0" })).toBe("Actual Days cannot be zero.");
  expect(serviceFault({ ...one, Description: " " })).toBe("Please enter a description.");
  expect(serviceFault({ ...one, DaysActual: "x" })).toBe("Days are whole numbers.");
  expect(servicesBody([one, { ...one, LabTurnaroundNum: null }])).toEqual([
    { LabTurnaroundNum: 3, Description: "Crown", DaysPublished: 0, DaysActual: 7 },
    { Description: "Crown", DaysPublished: 0, DaysActual: 7 },
  ]);
  expect(labFaults(fieldsOfLab({})).Description).toBe("Description cannot be blank.");
});
