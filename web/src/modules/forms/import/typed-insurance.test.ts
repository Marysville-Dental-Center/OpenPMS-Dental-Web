// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance that a patient typed: whose it is, what waits in the chart afterwards, and when the form is done.
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { pendingOf } from "./eform-rows";
import { type Around, type Edits, rowsOf } from "./rows";
import { insuranceLeft, subscriberNamed, withPending } from "./typed-insurance";

const person = (PatNum: number, FName: string, LName = "Demo") => ({
  ...{ PatNum, FName, LName, MiddleI: "", Preferred: "", PatStatus: "Patient" },
});
const field = (FieldType: "InputField" | "CheckBox", FieldName: string, FieldValue: string, more = {}) => ({
  ...{ FieldType, FieldName, FieldValue, ...more },
});
const form = (place: 1 | 2, more: Record<string, string> = {}) =>
  Object.entries({
    ...{ SubscriberNameF: "Jon", SubscriberID: "EX-47 11", CarrierName: "Made-up Dental", CarrierPhone: "5555550143" },
    ...{ EmployerName: "Sample Works", GroupName: "", GroupNum: "G9", ...more },
  }).map(([name, value]) => field("InputField", `ins${place}${name}`, value));
const relat = (RadioButtonValue: string) => field("CheckBox", "ins1Relat", "X", { RadioButtonValue });

const aroundOf = (fields: object[], chart: object = {}): Around =>
  ({
    sheet: { SheetType: "PatientForm", IsWebForm: false },
    fields,
    chart: {
      ...{ PatNum: 912, Patient: {}, Note: {}, IsAddressSameForFamily: true, InsuranceCards: [], ReferredFrom: null },
      ...{ Members: [person(912, "Ines"), person(911, "Jon")], OtherPatients: [], Coverages: [], InsPendings: [] },
      ...{ Allergies: [], Problems: [], Medications: [], ...chart },
    },
    lists: { Referrals: [], Medications: [], allergies: [], DiseaseDefs: [] },
    ...{ known: { allergies: [], problems: [] }, region: "en-US", today: "2026-12-31" },
  }) as unknown as Around;
const linesOf = (around: Around, edits: Edits = {}) => withPending(rowsOf(around, edits), around, edits);
const lineOf = (around: Around, edits: Edits = {}, key = "pending 1") =>
  linesOf(around, edits).find((row) => row.key === key);

test("with a subscriber of the family and a relationship it is set for import, as an entry that waits", () => {
  const around = aroundOf([...form(1), relat("Spouse")]);
  const rows = linesOf(around);
  const line = rows.find(({ key }) => key === "pending 1");
  expect([line?.valueText, line?.isTicked, line?.given]).toEqual(["Spouse", true, "Made-up Dental, ID: EX4711"]);
  expect(pendingOf(rows).map(({ body }) => body)).toEqual([
    {
      ...{ PatNum: 912, PatNumSubscriber: 911, Ordinal: 1, Relationship: "Spouse", SubscriberID: "EX4711" },
      ...{ CarrierName: "Made-up Dental", GroupNum: "G9", Employer: "Sample Works", Phone: "(555)555-0143" },
    },
  ]);
  expect(insuranceLeft(rows)).toBe(false);
  // Left out by somebody: then it is still to be done.
  expect(insuranceLeft(linesOf(around, { "pending 1": { isTicked: false } }))).toBe(true);
});

test("who the subscriber is a person says where the name doesn't tell, and then how they are related", () => {
  const around = aroundOf([...form(1, { SubscriberNameF: "Grandma" })]);
  expect(lineOf(around)?.hint).toMatch(/^Choose the subscriber first/);
  expect(insuranceLeft(linesOf(around))).toBe(true);
  const chosen: Edits = { "pending 1 subscriber": { value: "911" } };
  expect(lineOf(around, chosen)).toMatchObject({ kind: "relation", value: "", isTicked: false });
  const both: Edits = { ...chosen, "pending 1": { value: "Child" } };
  expect(pendingOf(linesOf(around, both))[0]?.body).toMatchObject({ PatNumSubscriber: 911, Relationship: "Child" });
  // Then it is the patient himself: what was chosen before isn't meant any more.
  const own: Edits = { ...both, "pending 1 subscriber": { value: "912" } };
  expect(pendingOf(linesOf(around, own))[0]?.body).toMatchObject({ PatNumSubscriber: 912, Relationship: "Self" });
  // The line of the subscriber is never sent or counted.
  expect(lineOf(around, chosen, "pending 1 subscriber")?.isTicked).toBe(false);
});

test("a name is somebody only when there is one of that name", () => {
  const people = [person(1, "Ines"), person(2, "Jon"), person(3, "Jon", "Sample")] as Schemas["PatientNames"][];
  const named = ["ines", "Ines Demo", " demo,  ines", "Jon", "Jon Sample", "Nobody", ""];
  expect(named.map((name) => subscriberNamed(name, people))).toEqual([1, 1, 1, null, 3, null, null]);
});

test("what the patient has already, what waits already, and what lacks its ID", () => {
  const coverage = {
    Subscriber: 911,
    SubscriberID: "ex4711",
    CarrierName: "Made-up dental",
    CarrierPhone: "",
    EmployerName: "",
  };
  const has = aroundOf([...form(1), relat("Spouse")], {
    Coverages: [{ ...coverage, GroupName: "", GroupNum: "G8", Relationship: "Spouse" }],
  });
  expect(lineOf(has)).toMatchObject({ isTicked: false, kind: "relation" });
  expect(lineOf(has)?.hint).toMatch(/has this insurance already/);

  const waits = aroundOf([...form(1), relat("Spouse")], {
    InsPendings: [{ PatNumSubscriber: 911, SubscriberID: "EX4711", CarrierName: "Made-up Dental" }],
  });
  expect(lineOf(waits)?.hint).toMatch(/waits already/);
  expect(insuranceLeft(linesOf(waits))).toBe(false);
  expect(pendingOf(linesOf(waits))).toEqual([]);

  expect(lineOf(aroundOf(form(1, { SubscriberID: " - " })))?.hint).toMatch(/subscriber ID is blank/);
});

test("the second place has lines of its own, and a form without new insurance has none", () => {
  const two = linesOf(aroundOf([...form(1), relat("Spouse"), ...form(2, { CarrierName: "Another Dental" })]));
  expect(two.map(({ key }) => key).filter((key) => key.startsWith("pending"))).toEqual([
    ...["pending 1 subscriber", "pending 1", "pending 2 subscriber", "pending 2"],
  ]);
  const empty = Object.fromEntries(
    ["SubscriberNameF", "SubscriberID", "CarrierName", "CarrierPhone", "EmployerName", "GroupNum"].map((one) => [
      one,
      "",
    ]),
  );
  expect(linesOf(aroundOf(form(1, empty))).some(({ key }) => key.startsWith("pending"))).toBe(false);
});
