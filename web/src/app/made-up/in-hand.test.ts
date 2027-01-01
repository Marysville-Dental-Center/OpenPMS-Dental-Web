// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { handOf, isInHandsOf } from "./in-hand.mjs";

/** As in operations.tsv, which dev/pretend.mjs gives. */
const list = [
  ["GET", "/documents/{DocNum}/File", "getDocumentFile", "read"],
  ["POST", "/patients/Search", "searchPatients", "read"],
  ["POST", "/treatplans/{TreatPlanNum}/Sign", "signTreatPlan", "save"],
]
  .map((line) => line.join("\t"))
  .join("\n");
const Save = { Method: "POST", Address: "/treatplans/4/Sign" };
const Reads = ["/documents/7/File?Attachment=false"];

test("only one save and reads of the page are handed over", () => {
  expect(handOf({ Save, Reads }, list)).not.toBeNull();
  expect(handOf({ Reads }, list)).toBeNull();
  // A read in the place of the save, a save among the reads, and what the page doesn't know.
  expect(handOf({ Save: { Method: "POST", Address: "/patients/Search" } }, list)).toBeNull();
  expect(handOf({ Save, Reads: ["/treatplans/4/Sign"] }, list)).toBeNull();
  expect(handOf({ Save, Reads: ["/nothing/4"] }, list)).toBeNull();
  expect(handOf({ Save, Reads: Array<string>(21).fill("/documents/7/File") }, list)).toBeNull();
});

test("in hand it answers just these, and the way back", () => {
  const hand = handOf({ Save, Reads }, list);
  if (!hand) throw new Error("It wasn't handed over");
  const answers = (name: string, headers = {}) => isInHandsOf(hand, name, headers);
  expect(answers("POST /api/v1/treatplans/4/Sign")).toBe(true);
  expect(answers("POST /api/v1/treatplans/4/Sign", { "openpms-screen": "getTreatPlanModule?PatNum=9" })).toBe(false);
  expect(answers("POST /api/v1/treatplans/4/Sign", { "openpms-sign-as": "k1" })).toBe(false);
  expect(answers("POST /api/v1/treatplans/5/Sign")).toBe(false);
  expect(answers("GET /api/v1/documents/7/File?Attachment=false")).toBe(true);
  expect(answers("GET /api/v1/documents/7/File")).toBe(false);
  expect(answers("POST /app/signout")).toBe(true);
  for (const name of ["GET /app/events", "POST /app/active", "GET /app/signin/windows", "POST /app/hand"])
    expect(answers(name)).toBe(false);
  expect(isInHandsOf({ ...hand, save: null }, "POST /api/v1/treatplans/4/Sign", {})).toBe(false);
});
