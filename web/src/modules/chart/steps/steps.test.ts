// SPDX-License-Identifier: AGPL-3.0-or-later
// How dictated next steps are read. Every name, code and number is invented.
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { codes, makeLists, procedure } from "../testing";
import { contextOf, countsOf, noteOf, proceduresFor, referralSaid, stepsOf } from "./steps";

const lists = makeLists();
const codeOf = (number: number) => lists.code(number)?.ProcCode ?? "";
type Given = Schemas["SpeechDraftNextSteps"]["Steps"][number];
const said = "Crown on tooth 30 in two weeks with the doctor. Call about the payment. Refill the made-up rinse.";
const step = (Kind: Given["Kind"], Text: string, heard: string, more: Partial<Given> = {}): Given => {
  const at = said.indexOf(heard);
  const Quotes = at < 0 ? [] : [{ Text: heard, Verified: true, Offset: at, Length: heard.length, Start: null }];
  return { Kind, Text, ProcCodes: [], When: null, ProvNum: null, Question: null, Quotes, Verified: at >= 0, ...more };
};
const read = (...Steps: Given[]) => stepsOf({ Steps, Questions: [] }, said, lists);

test("codes and providers that aren't the practice's are left out and said, and what wasn't heard is marked", () => {
  const ProcCodes = [codeOf(codes.crown).toLowerCase(), "NOTOURS"];
  const [crown, call] = read(
    step("Appointment", "Crown on 30", "Crown on tooth 30", { ProcCodes, ProvNum: 99, When: "in two weeks" }),
    step("Task", "Call about something", "not there"),
  );
  expect(crown).toMatchObject({ kind: "Appointment", CodeNums: [codes.crown], ProvNum: 0, when: "in two weeks" });
  expect(crown?.marks).toEqual([
    "The draft named a code that is not one of the practice's.",
    "The draft's provider is not one of the practice's.",
  ]);
  expect(call?.marks).toEqual(["Not found in what was said: check."]);
});

test("a prescription never opens anything, and one that the draft left out is listed", () => {
  const rinse = "Refill the made-up rinse.";
  const [asTask, ...none] = read(step("Task", "Order the rinse", rinse));
  expect([asTask?.kind, none]).toEqual(["Prescription", []]);
  expect(read().map(({ kind, text }) => [kind, text])).toEqual([["Prescription", rinse]]);
});

test("the note has when, in the words said, and from which day they count", () => {
  expect(noteOf({ text: "Crown in two weeks", when: "in two weeks" }, null)).toBe("Crown in two weeks");
  expect(noteOf({ text: "Crown", when: "in two weeks" }, null)).toBe("Crown\nWhen: in two weeks");
  expect(noteOf({ text: "Crown in two weeks", when: "in two weeks" }, "2027-01-10")).toBe(
    "Crown in two weeks\nWhen: in two weeks (said on 01/10/2027)",
  );
});

test("an appointment takes what is planned with its codes, on the teeth that were said, and on no other appointment", () => {
  const at = (ToothNum: string, more: object = {}) => procedure(codes.crown, "TP", { ToothNum, ...more });
  const right = at("30");
  const rows = [
    right,
    at("30", { AptNum: 5 }),
    at("30", { PlannedAptNum: 6 }),
    at("3"),
    procedure(codes.crown, "C", { ToothNum: "30" }),
  ];
  const [crown] = read(step("Appointment", "Crown", "Crown on tooth 30", { ProcCodes: [codeOf(codes.crown)] }));
  if (!crown) throw new Error("no line");
  const found = proceduresFor(crown, said, rows, "universal");
  expect(found).toEqual([right]);
  expect(countsOf(crown.CodeNums, found, lists)).toEqual([]);
  expect(countsOf(crown.CodeNums, [], lists)[0]).toMatch(/^Nothing planned/);
  // No place was said: all of them, and a person looks which.
  const all = proceduresFor({ ...crown, quotes: [] }, said, rows, "universal");
  expect(all).toHaveLength(2);
  expect(countsOf(crown.CodeNums, all, lists)[0]).toMatch(/^2 planned procedures/);
  const quadrant = procedure(codes.quadrant, "TP", { Surf: "LR" });
  const scaling = { CodeNums: [codes.quadrant], quotes: [] };
  expect(proceduresFor({ ...scaling, text: "Lower right" }, said, [quadrant], "universal")).toHaveLength(1);
  expect(proceduresFor({ ...scaling, text: "Upper left" }, said, [quadrant], "universal")).toEqual([]);
});

test("to whom: only one whose name was said for sure", () => {
  const referrals = [
    { ReferralNum: 1, LName: "Pattern", FName: "Dan" },
    { ReferralNum: 2, LName: "Pattern", FName: "Alma" },
    { ReferralNum: 3, LName: "Model", FName: "Ute" },
    { ReferralNum: 4, LName: "", FName: "", BusinessName: "Sample Oral Surgery" },
    { ReferralNum: 5, LName: "Hidden", FName: "", IsHidden: true },
    { ReferralNum: 6, LName: "Patient", FName: "Ann", PatNum: 7 },
  ];
  const whom = (text: string) => referralSaid(text, referrals);
  expect(whom("Send her to Dr. Model.")).toBe(3);
  expect(whom("Send her to Dan Pattern.")).toBe(1);
  expect(whom("Send her to Dr. Pattern.")).toBeNull();
  expect(whom("Sample Oral Surgery for the extraction")).toBe(4);
  expect(whom("Dr. Model or Sample Oral Surgery")).toBeNull();
  expect(whom("a model of the jaw, Dr. Hidden, Ann Patient")).toBeNull();
});

test("what is sent along: the practice's codes without the program's own, and its people", () => {
  const { ProcedureCodes, Providers } = contextOf(lists);
  expect(ProcedureCodes?.some((one) => one.ProcCode.startsWith("~"))).toBe(false);
  expect(ProcedureCodes?.find((one) => one.CodeNum === codes.group)).toBeUndefined();
  expect(Providers).toEqual([
    { ProvNum: 1, Abbr: "DOC1" },
    { ProvNum: 2, Abbr: "HYG2" },
  ]);
});
