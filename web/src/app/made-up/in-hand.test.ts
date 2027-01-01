// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { handOf, isInHandsOf } from "./in-hand.mjs";

/** As in operations.tsv, which dev/pretend.mjs gives. */
const list = [
  ["GET", "/documents/{DocNum}/File", "getDocumentFile", "read"],
  ["POST", "/patients/Search", "searchPatients", "read"],
  ["POST", "/treatplans/{TreatPlanNum}/Sign", "signTreatPlan", "save"],
  ["POST", "/sheets/Save", "saveSheet", "save"],
]
  .map((line) => line.join("\t"))
  .join("\n");
const save = (number: number) => ({ Method: "POST", Address: `/treatplans/${number}/Sign` });
const Saves = [save(4), save(6)];
const Reads = ["/documents/7/File?Attachment=false"];

test("only saves and reads of the page are handed over", () => {
  expect(handOf({ Saves, Reads }, list)).not.toBeNull();
  expect(handOf({ Reads }, list)).toBeNull();
  expect(handOf({ Saves: [1, 2, 3, 4, 5, 6].map(save) }, list)).toBeNull();
  // A read in the place of the save, a save among the reads, and what the page doesn't know.
  expect(handOf({ Saves: [save(4), { Method: "POST", Address: "/patients/Search" }] }, list)).toBeNull();
  expect(handOf({ Saves, Reads: ["/treatplans/4/Sign"] }, list)).toBeNull();
  expect(handOf({ Saves, Reads: ["/nothing/4"] }, list)).toBeNull();
  expect(handOf({ Saves, Reads: Array<string>(21).fill("/documents/7/File") }, list)).toBeNull();
});

test("a save whose address doesn't name its record names it in its body", () => {
  const sheet = { Method: "POST", Address: "/sheets/Save" };
  expect(handOf({ Saves: [sheet] }, list)).toBeNull();
  expect(handOf({ Saves: [{ ...sheet, Body: { SheetNum: 71 } }] }, list)).not.toBeNull();
});

test("in hand it answers just these, and the way back", () => {
  const hand = handOf({ Saves, Reads }, list);
  if (!hand) throw new Error("It wasn't handed over");
  const answers = (name: string, headers = {}) => isInHandsOf(hand, name, headers);
  expect(answers("POST /api/v1/treatplans/4/Sign")).toBe(true);
  expect(answers("POST /api/v1/treatplans/4/Sign", { "openpms-screen": "getTreatPlanModule?PatNum=9" })).toBe(false);
  expect(answers("POST /api/v1/treatplans/4/Sign", { "openpms-sign-as": "k1" })).toBe(false);
  expect(answers("POST /api/v1/treatplans/5/Sign")).toBe(false);
  expect(answers("GET /api/v1/documents/7/File?Attachment=false")).toBe(true);
  expect(answers("GET /api/v1/documents/7/File")).toBe(false);
  expect(answers("POST /api/v1/treatplans/6/Sign")).toBe(true);
  for (const name of ["POST /app/signout", "POST /app/active"]) expect(answers(name)).toBe(true);
  for (const name of ["GET /app/events", "GET /app/signin/windows", "POST /app/hand"])
    expect(answers(name)).toBe(false);
  expect(isInHandsOf({ ...hand, saves: new Set<string>() }, "POST /api/v1/treatplans/4/Sign", {})).toBe(false);
});
