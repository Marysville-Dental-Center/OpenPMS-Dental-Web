// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../../api/client";
import {
  classesOf,
  filterFault,
  firstFilter,
  isMailable,
  isPriceGood,
  type Order,
  outcomeText,
  type Patient,
  postcardWords,
  questionOf,
  recipientNotes,
  safeAddress,
  statusOf,
} from "./postcards";

const patient = (more: Partial<Patient>): Patient =>
  ({
    Address: "1 Example Street",
    Address2: "",
    City: "Sampletown",
    State: "OR",
    Zip: "97000",
    Country: "",
    ...more,
  }) as Patient;

test("only a whole address in the United States gets a card", () => {
  expect(isMailable(patient({}))).toBe(true);
  expect(isMailable(patient({ Address: "", Address2: "Box 5" }))).toBe(true);
  expect(isMailable(patient({ Zip: " " }))).toBe(false);
  expect(isMailable(patient({ Country: "United  States" }))).toBe(true);
  expect(isMailable(patient({ Country: "Canada" }))).toBe(false);
});

test("the choices: what is asked, and what can't be", () => {
  const filter = firstFilter("2024-01-12");
  expect(questionOf(filter)).toEqual({
    PatStatuses: ["Patient"],
    AgeFrom: 1,
    AgeTo: 110,
    WithoutNextAppointment: false,
    SeenSince: "2024-01-12",
  });
  expect(questionOf({ ...filter, contact: "Email", seenSince: null, notSeenSince: "2026-01-01" })).toMatchObject({
    PreferContactMethod: "Email",
    NotSeenSince: "2026-01-01",
  });
  expect(filterFault({ ...filter, ageFrom: "50", ageTo: "40" })).toMatch(/cannot be greater/);
  expect(filterFault({ ...filter, ageFrom: "x" })).toMatch(/ages/);
  expect(filterFault({ ...filter, statuses: new Set() })).toMatch(/status/);
  expect(filterFault(filter)).toBeNull();
});

test("a price isn't used in its last five minutes", () => {
  const estimate = { ExpiresAt: "2027-01-12T10:00:00Z" } as Parameters<typeof isPriceGood>[0];
  expect(isPriceGood(estimate, Date.parse("2027-01-12T09:54:00Z"))).toBe(true);
  expect(isPriceGood(estimate, Date.parse("2027-01-12T09:56:00Z"))).toBe(false);
  expect(isPriceGood(null, 0)).toBe(false);
});

test("what became of an order: what isn't known is in doubt and never not placed", () => {
  const order = (State: string) => ({ State, OrderID: 7, BatchID: null, Recipients: 2, Message: "No money" }) as Order;
  expect(outcomeText(order("Placed"))).toMatch(/^Placed: order 7, 2 recipients/);
  expect(outcomeText(order("Refused"))).toMatch(/Nothing was bought. No money/);
  expect(outcomeText(order("Something new"))).toMatch(/may have been placed. Don't order this mailing again/);
  expect(statusOf(order("Something new"))).toEqual({ text: "Not known", kind: "attention" });
});

test("words, notes, and addresses that may be opened", () => {
  const error = (code: string, detail = "") => new ApiError({ type: "", title: "No", status: 409, code, detail }, null);
  expect(postcardWords(error("estimate_ended"))).toMatch(/Get a new estimate/);
  expect(postcardWords(error("vendor_refused", "No such size"))).toBe(
    "The postcard service refused this: No such size",
  );
  const refused = error("vendor_refused", "No address for patient #912");
  refused.problem.references = [{ kind: "Patient", num: 912, text: "patient #912", name: "Ines Demo" }];
  expect(postcardWords(refused)).toBe("The postcard service refused this: No address for Ines Demo");
  expect(recipientNotes({ OutsideUS: 0, IncompleteAddress: 3, SharedCard: 21 })).toBe(
    "3 with an incomplete address skipped; 21 share a household card",
  );
  expect(safeAddress("https://www.example.com/a")).toBe("https://www.example.com/a");
  expect(safeAddress("http://www.example.com/a")).toBeNull();
  expect(safeAddress("javascript:alert(1)")).toBeNull();
  expect(classesOf(undefined)).toEqual(["FirstClass", "Standard"]);
});
