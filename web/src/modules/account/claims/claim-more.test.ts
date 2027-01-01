// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { listsOf, rowsOf } from "../testing";
import {
  flagsText,
  hasMedical,
  placesBack,
  procedureChanges,
  prosthesisOf,
  valueBody,
  valueCodes,
  valuePlaces,
  wayOf,
} from "./claim-more";
import { dataOf } from "./testing";

// A made-up crown and a filling.
const ProcedureCodes = (rowsOf().ProcedureCodes ?? []).map((one) => ({ ...one, IsProsth: one.CodeNum === 1 }));
const lists = listsOf({ ProcedureCodes });
const of = (crown: object = {}, claim: object = {}) => {
  const data = dataOf({ claim });
  return { ...data, Procedures: data.Procedures.map((one) => (one.ProcNum === 11 ? { ...one, ...crown } : one)) };
};

test("Crown, Bridge, or Denture comes from the procedures, and from the claim's own box where none has chosen", () => {
  expect(prosthesisOf(of(), lists)).toEqual({ code: "", prior: null, has: true });
  expect(prosthesisOf(of({ Prosthesis: "I" }), lists).code).toBe("I");
  const replaced = { Prosthesis: "R", DateOriginalProsth: "2015-03-01" };
  expect(prosthesisOf(of(replaced), lists)).toEqual({ code: "R", prior: "2015-03-01", has: true });
  const old = { IsProsthesis: "R", PriorDate: "2012-01-05" };
  expect(prosthesisOf(of({}, old), lists)).toEqual({ code: "R", prior: "2012-01-05", has: true });
  const filling = of();
  expect(prosthesisOf({ ...filling, ClaimProcs: filling.ClaimProcs.slice(1) }, lists).has).toBe(false);
});

test("what the claim's procedures get, and only where it is another", () => {
  const home = { Source: "EditClaim", PlaceService: "PatientsHome" };
  const data = of({ PlaceService: "PatientsHome" });
  expect(procedureChanges(data, {}, lists)).toEqual([]);
  const changes = procedureChanges(data, { PlaceService: "PatientsHome" }, lists);
  expect(changes).toEqual([{ ...home, ProcNums: [12] }]);
  // A claim that wasn't taken: it is as it was.
  expect(placesBack(data, changes)).toEqual([{ Source: "EditClaim", PlaceService: "Office", ProcNums: [12] }]);

  const crown = { Source: "EditClaim", ProcNums: [11] };
  const prior = { IsProsthesis: "R", PriorDate: "2015-03-01" };
  expect(procedureChanges(of(), prior, lists)).toEqual([
    { ...crown, Prosthesis: "R", DateOriginalProsth: "2015-03-01" },
  ]);
  const replaced = of({ Prosthesis: "R", DateOriginalProsth: "2015-03-01" });
  expect(procedureChanges(replaced, prior, lists)).toEqual([]);
  expect(procedureChanges(replaced, { IsProsthesis: "I", PriorDate: null }, lists)).toEqual([
    { ...crown, Prosthesis: "I", DateOriginalProsth: null },
  ]);
});

test("how attachments go: the boxes, a number that is Misc too, and the words of others stay", () => {
  const data = dataOf();
  const given = { kinds: new Set(["Perio"]), way: "Mail" as const, AttachmentID: "" };
  expect(wayOf(data, [])).toBe("Mail");
  expect(flagsText(data, "EoB,Elect,Submitted", given)).toBe("Perio,Mail,Submitted");
  expect(flagsText(data, "", { ...given, AttachmentID: "NEA#1" })).toBe("Perio,Misc,Mail");
  // Where the files go with the claim, they do unless somebody says otherwise.
  const ours = { ...data, Sending: { ...data.Sending, CommBridge: "OpenPmsApi" as const } };
  expect(wayOf(ours, [])).toBe("Elect");
  expect(wayOf(ours, ["Mail"])).toBe("Mail");
});

test("value codes stand at their places, and those that are empty are not sent", () => {
  const data = { ...dataOf(), ValueCodes: [{ ValCode: "A1", ValAmount: 12.5, Ordinal: 3 }] };
  const all = valueCodes(data);
  expect(valuePlaces.slice(0, 4)).toEqual(["39a", "40a", "41a", "39b"]);
  expect(all[0]).toEqual({ ValCode: "A1", amount: 1250 });
  const typed = all.map((one, at) => (at === 4 ? { ValCode: "B2", amount: 300 } : one));
  expect(valueBody(data, typed)).toEqual([
    { ValCode: "A1", ValAmount: 12.5, Ordinal: 3 },
    { ValCode: "B2", ValAmount: 3, Ordinal: 4 },
  ]);
  expect(hasMedical(dataOf(), "Dental")).toBe(false);
  expect(hasMedical(dataOf(), "Medical")).toBe(true);
  expect(hasMedical(data, "Dental")).toBe(true);
});
