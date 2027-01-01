// SPDX-License-Identifier: AGPL-3.0-or-later
// What of the chart a claim's narrative and a letter at a referral are written from. Every name and number is invented.
import { expect, test } from "vitest";
import { codes, makeChart, makeLists, procedure } from "../testing";
import { withoutGreeting } from "./greeting";
import { type Names, requestOf } from "./request";
import { claimSources, namesOf, needsPerio, readingsOf, referralSources, teethNamed, teethOn } from "./sources";

const note = (Note: string) => [{ ProcNoteNum: 1, EntryDateTime: "2026-05-04T10:00:00-07:00", Note }];
const lists = makeLists();
const crown = procedure(codes.crown, "C", { ToothNum: "3", Dx: 411, Notes: note("Cusp broken.") }, { ObjectNum: 11 });
const quadrant = procedure(codes.quadrant, "C", { Surf: "UR" }, { ObjectNum: 12 });
const group = procedure(codes.group, "EC", { GroupProcNums: [11], Notes: note("Numb.") }, { ObjectNum: 13 });
const finding = procedure(codes.watch, "Cn", { ToothNum: "3", Notes: note("Crack") }, { ObjectNum: 14 });
const elsewhere = procedure(codes.watch, "Cn", { ToothNum: "30" }, { ObjectNum: 15 });
const planned = procedure(codes.crown, "TP", { ToothNum: "30", Priority: 401 }, { ObjectNum: 16 });
const planned3 = procedure(codes.crown, "TP", { ToothNum: "3" }, { ObjectNum: 17 });
const gone = procedure(codes.crown, "D", { ToothNum: "3" }, { ObjectNum: 18 });
const rows = [crown, quadrant, group, finding, elsewhere, planned, planned3, gone];

const reading = (SequenceType: string, IntTooth: number, values: readonly number[], more: object = {}) => {
  const [MBvalue, Bvalue, DBvalue, MLvalue, Lvalue, DLvalue] = values;
  return { SequenceType, IntTooth, MBvalue, Bvalue, DBvalue, MLvalue, Lvalue, DLvalue, ...more } as never;
};
const exam = (ExamDate: string, Measures: unknown[]) => ({ ExamDate, Measures, SkippedTeeth: [], ETag: "" }) as never;

test("a claim: its procedures with their diagnosis, their notes and the visit's, and the findings on their teeth", () => {
  const sources = claimSources(rows, [11, 18], [], lists);
  expect(sources.map(({ heading, what }) => [heading, what.replace(/^\S+ /, "")])).toEqual([
    ["Procedures of the claim", expect.stringContaining("tooth 3")],
    ["Notes", expect.stringContaining("of ")],
    ["Notes", "visit's note"],
    ["Findings on the chart", expect.stringContaining("tooth 3")],
  ]);
  expect(sources[0]?.text).toMatch(/^May 4, 2026: .*, tooth 3, completed; diagnosis: Caries$/);
  expect(sources[3]?.text).toMatch(/; Crack$/);
});

test("the readings of a tooth in words, and none without a probing depth", () => {
  const depths = reading("Probing", 3, [4, 3, 5, -1, 3, 6]);
  const margin = reading("GingMargin", 3, [1, 0, 102, -1, 0, 0]);
  const marks = reading("BleedSupPlaqCalc", 3, [1, 0, 0, 0, 6, 0]);
  const furcation = reading("Furcation", 3, [-1, 2, -1, -1, -1, -1]);
  const mobility = reading("Mobility", 3, [-1, -1, -1, -1, -1, -1], { ToothValue: 1 });
  expect(readingsOf([depths, margin, marks, furcation, mobility])).toBe(
    "probing depths 4 3 5 / - 3 6; recession 1 0 0 / - 0 0; bleeding on probing; suppuration; furcation 2; mobility 1",
  );
  expect(readingsOf([reading("Probing", 3, [-1, -1, -1, -1, -1, -1]), marks])).toBe("");
});

test("gum treatment goes with the readings of its teeth, from the last exam until then", () => {
  const own = makeLists();
  const code = own.code(codes.quadrant);
  if (code) code.ProcCode = "D4EX1";
  expect([needsPerio([code?.ProcCode]), needsPerio(["EX001", undefined])]).toEqual([true, false]);
  const depths = (depth: number) => [3, 30].map((tooth) => reading("Probing", tooth, [depth, 3, 3, 3, 3, 3]));
  const exams = [exam("2026-06-01", depths(7)), exam("2026-04-01", depths(5)), exam("2026-01-01", depths(4))];
  const perio = (all: never[]) =>
    claimSources(rows, [12], all, own).filter(({ heading }) => heading === "Perio readings");
  expect(perio(exams)).toHaveLength(1);
  expect(perio(exams)[0]?.text).toMatch(/^Exam of April 1, 2026, .*\nTooth 3: probing depths 5 3 3 \/ 3 3 3$/);
  expect(perio(exams.slice(0, 1))[0]?.text).toContain("Exam of June 1, 2026");
  expect(perio([])).toEqual([]);
});

test("the teeth of a procedure, and those that a note names", () => {
  expect(teethOn({ ToothNum: "A" })).toEqual(["A"]);
  expect(teethOn({ ToothRange: "3,4" })).toEqual(["3", "4"]);
  expect(teethOn({ Surf: "UR" })).toHaveLength(8);
  expect(teethOn({})).toEqual([]);
  expect(teethNamed("Please see #30 and tooth 14, also #30; 2 visits, #99", "universal")).toEqual(["30", "14"]);
  expect(teethNamed("tooth 26", "fdi")).toEqual(["14"]);
});

const referral = (more: object) =>
  ({
    RefAttachNum: 2,
    ReferralNum: 192,
    RefDate: "2026-05-10",
    RefType: "RefTo",
    Note: "",
    ETag: "",
    ...more,
  }) as never;

test("a referral: its reason, the last visit before it, and the findings and plans of its teeth", () => {
  const referred = { ProcNum: 16, CodeNum: codes.crown, ToothNum: "30", Surf: "", ToothRange: "" } as never;
  const sources = referralSources(rows, referral({ Note: "Pain when chewing" }), referred, lists, "2027-01-12");
  expect(sources[0]?.text).toMatch(/^Referred on May 10, 2026\nReason: Pain when chewing\nFor: .*tooth 30$/);
  const of = (heading: string) => sources.filter((one) => one.heading === heading).map(({ text }) => text);
  expect(of("Notes")).toHaveLength(2);
  expect(of("Findings on the chart")).toEqual([expect.stringContaining("tooth 30")]);
  expect(of("Planned treatment")).toEqual([expect.stringMatching(/tooth 30, priority 1$/)]);
  // No tooth is named: then it is about all of them. Nothing was done before that day.
  const all = referralSources(rows, referral({ RefDate: "2026-01-01" }), undefined, lists, "2027-01-12");
  expect(all.map(({ heading }) => heading)).toEqual([
    "Referral",
    "Findings on the chart",
    "Findings on the chart",
    "Planned treatment",
    "Planned treatment",
  ]);
});

test("others read the patient's whole name, and a letter says what its layout has", () => {
  expect(namesOf(makeChart({}, { Preferred: "Annie" }), 1, lists, false).patient).toBe("Anna Sample");
  expect(namesOf(makeChart({}, { Preferred: "Annie" }), 1, lists).patient).toBe("Annie");
  expect(requestOf([], true).chart).toContain("The practice's letter prints the address");
  expect(requestOf([]).chart).not.toContain("letter");
});

const names: Names = {
  patient: "Anna Sample",
  all: ["Anna Sample"],
  doctor: "Dora Example, DDS",
  practice: "Example Dental",
  phone: "(555)555-0100",
};
const left = (...texts: string[]) =>
  withoutGreeting(
    texts.map((text) => ({ text })),
    names,
  ).map(({ text }) => text);

test("the greeting and the signature that a model writes all the same are taken off, and nothing of the letter", () => {
  const body = "Thank you for seeing Anna Sample.";
  expect(left("Dear Dr. Pattern,", body, "Sincerely,\nDora Example, DDS\nExample Dental")).toEqual([body]);
  expect(left("Dear Doctor", body, "Kind regards,", "Dora Example, DDS")).toEqual([body]);
  expect(left(body, "Thank you, and please send us your findings.")).toHaveLength(2);
  expect(left("Dear me, this is a sentence of the letter.", body)).toHaveLength(2);
  expect(left("Sincerely,")).toEqual(["Sincerely,"]);
});
