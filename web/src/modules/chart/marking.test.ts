// SPDX-License-Identifier: AGPL-3.0-or-later
// Marked rows, where they lead, what their panel says, and the pictures. Expected from NoteRow_SelectGroupWithProcedures and FillImages of
// the Windows app, and from docs/pages/chart.md.
import { expect, test } from "vitest";
import { columnsOf } from "./columns";
import { linesMarked, placeFor, whyNotAny, whyNotOne, withProcedures } from "./marking";
import { categoriesOf, type Picture, picturesOf } from "./pictures";
import { plansMarked, proceduresOn } from "./plans";
import { factsOfLine, groupOf, headOf, kindOf, longText, wholeNote } from "./rowFacts";
import type { Line, Row } from "./rows";
import { codes, linesOf, makeLists, other, procedure } from "./testing";
import { textsShown } from "./useLines";

const filling = procedure(codes.filling, "C", { ToothNum: "3", Surf: "MO", ProcFee: 10 });
const hidden = procedure(codes.crown, "C");
const group = procedure(codes.group, "EC", { GroupProcNums: [filling.ObjectNum, hidden.ObjectNum] });
const call = other("Commlog", { Note: "Sent\nall of it", Commlog: { CommType: 421, CommSource: "ApptReminder" } });
const visit = other("Appointment", { Appointment: { AptStatus: "Scheduled", ProcDescript: "Ex" } });
const byKey = (rows: readonly Row[]): ReadonlyMap<string, Line> =>
  new Map(linesOf(rows).map((line) => [line.key, line]));
const key = ({ ObjectType, ObjectNum }: Row) => `${ObjectType} ${ObjectNum}`;
const only = (row: Row) => linesOf([row])[0] as Line;

test("a group note marked alone marks its procedures that show, but not in audit", () => {
  const shown = byKey([filling, group, call]);
  const marked = new Set([key(group)]);
  expect([...withProcedures(marked, shown, false)]).toEqual([key(group), key(filling)]);
  expect(withProcedures(marked, shown, true)).toBe(marked);
  const two = new Set([key(group), key(call)]);
  expect(withProcedures(two, shown, false)).toBe(two);
  expect(withProcedures(new Set([key(filling)]), shown, false)).toEqual(new Set([key(filling)]));
});

test("marked rows that no longer show don't count, and why a button is grey", () => {
  expect(linesMarked(new Set([key(hidden), key(call)]), byKey([filling, call])).map((line) => line.key)).toEqual([
    key(call),
  ]);
  expect([0, 1, 2].map(whyNotOne)).toEqual(["Mark a row first.", undefined, "Mark only one row."]);
  expect([whyNotAny(0, false), whyNotAny(2, false), whyNotAny(0, true)]).toEqual([
    "Mark a row first.",
    undefined,
    "Not allowed in audit mode.",
  ]);
});

test("each kind leads to its own place, and the panel of the row comes back", () => {
  const opened: unknown[] = [];
  const open = (row: Row) =>
    placeFor(
      only(row),
      async (...given) => opened.push(given) > 0,
      912,
      (path) => opened.push(path),
    )?.();
  const lab = other("LabCase", { LabCase: { LaboratoryNum: 1, LaboratoryName: "Example" } });
  const rx = other("Rx");
  const letter = other("ChartLetter");
  const [task, email, sheet, form, old] = (["Task", "Email", "Sheet", "EForm", "Questionnaire"] as const).map((one) =>
    other(one),
  ) as [Row, Row, Row, Row, Row];
  for (const row of [filling, visit, call, lab, rx, letter, task, email, sheet, form, old]) open(row);
  const back = { comesBack: true };
  expect(opened).toEqual([
    ["procedure", { ProcNum: filling.ObjectNum }, back],
    ["appointment", { AptNum: visit.ObjectNum }, back],
    ["commlog", { CommlogNum: call.ObjectNum }, back],
    ["lab-case", { LabCaseNum: lab.ObjectNum }, back],
    ["prescriptions", { PatNum: 912, RxNum: rx.ObjectNum }, back],
    ["letters", { DocNum: letter.ObjectNum }, back],
    ["task", { TaskNum: task.ObjectNum }, back],
    ["email-compose", { EmailMessageNum: email.ObjectNum }, back],
    `/forms/${sheet.ObjectNum}?PatNum=912`,
    `/forms/${form.ObjectNum}?Is=eForm&PatNum=912`,
    "/patients/912/forms",
  ]);
  const nowhere =
    placeFor(
      only(group),
      async () => true,
      912,
      () => {},
    ) ??
    placeFor(
      only(other("Sheet", { Sheet: { SheetType: "Consent", IsDeleted: true } })),
      async () => true,
      912,
      () => {},
    );
  expect(nowhere).toBeUndefined();
});

test("what the panel of a row says", () => {
  expect([filling, group, other("Rx"), other("Email")].map((row) => kindOf(only(row)))).toEqual([
    "Procedure",
    "Group Note",
    "Prescription",
    "E-mail",
  ]);
  expect(headOf(only(filling))).toBe("05/04/2026 Filling");
  expect(headOf(only(group))).toBe("05/04/2026");
  expect(factsOfLine(only(filling))).toEqual([
    ["Tooth", "3"],
    ["Surfaces", "MO"],
    ["Quadrant", "UR"],
    ["Status", "C"],
    ["Amount", "10.00"],
    ["Code", "EX001"],
  ]);
  expect(longText(only(visit))).toBe("Appointment - 12:00 AM\nEx");
  expect(longText(only(filling))).toBeUndefined();
  expect([only(call).note, wholeNote(only(call))]).toEqual(["Sent(...)", "Sent\nall of it"]);
  expect(groupOf(only(group), byKey([filling])).map((line) => line.key)).toEqual([key(filling)]);
});

test("the search looks into the columns that show", () => {
  const texts = (isNarrow: boolean) => textsShown(columnsOf(undefined, makeLists(), isNarrow))(only(filling));
  expect(texts(false)).toContain("EX001");
  expect(texts(true)).toEqual(["05/04/2026", "3", "MO", "Filling", "C"]);
});

test("at first the plan on top is marked, and the teeth show what is on the marked ones", () => {
  const plan = (TreatPlanNum: number, ...numbers: number[]) => ({
    TreatPlanNum,
    TPStatus: "Active" as const,
    Heading: "",
    Note: "",
    Rows: numbers.map((ProcNum) => ({ ProcNum, Priority: null })),
  });
  const plans = [plan(1, 11, 12), plan(2, 12, 13)];
  expect([...plansMarked(plans, null)]).toEqual([1]);
  expect([...plansMarked(plans, new Set())]).toEqual([]);
  expect([...plansMarked(null, null)]).toEqual([]);
  expect([...proceduresOn(plans, new Set([1, 2]))]).toEqual([11, 12, 13]);
  expect([...proceduresOn(plans, plansMarked(plans, null))]).toEqual([11, 12]);
});

test("pictures: of the categories with an X, by their day, without those in a mount", () => {
  const def = (DefNum: number, ItemValue: string, IsHidden = false) => ({
    DefNum,
    Category: "ImageCats",
    ItemOrder: DefNum,
    ItemName: `Category ${DefNum}`,
    ItemValue,
    ItemColor: 0,
    IsHidden,
  });
  const lists = makeLists({ Defs: [def(1, "X"), def(2, "M"), def(3, "PX"), def(4, "X", true)] });
  expect(categoriesOf(lists).map((one) => one.DefNum)).toEqual([1, 3]);
  const picture = (DocNum: number, DocCategory: number, day: string, more: Partial<Picture> = {}): Picture => ({
    DocNum,
    DocCategory,
    Description: "",
    DateCreated: `${day}T10:00:00`,
    ...more,
  });
  const all = [
    picture(1, 1, "2026-05-04"),
    picture(2, 2, "2026-01-01"),
    picture(3, 3, "2025-05-04"),
    picture(4, 1, "2024-01-01", { MountItemNum: 7 }),
    picture(5, 4, "2024-01-01"),
  ];
  expect(picturesOf(all, lists, "all").map((one) => one.DocNum)).toEqual([3, 1]);
  expect(picturesOf(all, lists, 1).map((one) => one.DocNum)).toEqual([1]);
});
