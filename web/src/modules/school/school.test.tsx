// SPDX-License-Identifier: AGPL-3.0-or-later
// The parts of the dental school against a made-up one, and two people at one record.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { open, Refusal, today } from "./testing";

giveSizes();
type At = Pick<typeof screen, "getByRole" | "getByLabelText">;
const press = (name: string | RegExp, at: At = screen) => fireEvent.click(at.getByRole("button", { name }));
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));
const type = (label: RegExp, value: string, at: At) => {
  const field = at.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const pick = (field: RegExp, option: string | RegExp, at: At = screen) => {
  fireEvent.click(at.getByRole("combobox", { name: field }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const show = async (words: string, grid: string) => {
  const list = within(await screen.findByRole("grid", { name: grid }));
  fireEvent.doubleClick((await list.findByText(words)).closest("[role=gridcell]") as HTMLElement);
};

test("a class in a course, one student, and one requirement: only what was changed goes", async () => {
  const { of } = open("/school", { ProvNum: 9001 });
  await screen.findByRole("heading", { name: "Student Requirements" });
  await expectNoAxeFaults();
  await show("Sample", "Student Requirements");
  await show("Two crowns", "Requirements of the student");
  await screen.findByLabelText(/^Date Completed/);
  const one = await panel("Student Requirement");
  press("Now", one);
  pick(/^Instructor/, "Teacher, Tess", one);
  press("Save", one);
  await screen.findByText("The requirement is saved.");
  const [sent] = of("PUT /reqstudents/51");
  expect(sent?.body).toEqual({ DateCompleted: today, InstructorNum: 9001 });
  expect(sent?.headers.get("If-Match")).toBe('"1"');
});

test("a student sees their own requirements, and can't say that they are done", async () => {
  open("/school", { ProvNum: 9011, has: [] });
  await show("Two crowns", "Requirements of the student");
  const field = await screen.findByLabelText(/^Date Completed/);
  expect((field as HTMLInputElement).readOnly).toBe(true);
  const one = await panel("Student Requirement");
  expect(one.queryByRole("button", { name: "Delete" })).toBeNull();
  expect(one.queryByRole("button", { name: "Now" })).toBeNull();
});

test("a class needs its year, and a colleague's description isn't written over", async () => {
  const { of, colleague } = open("/school?part=classes");
  await screen.findByText("Dental");
  press("Add");
  await screen.findByLabelText(/^Graduation Year/);
  const made = await panel("New Dental School Class");
  press("Save", made);
  await made.findByText("Please enter a graduation year.");
  expect(of("POST /schoolclasses")).toHaveLength(0);
  type(/^Graduation Year/, "2030", made);
  press("Save", made);
  await waitFor(() =>
    expect(of("POST /schoolclasses").map(({ body }) => body)).toEqual([{ GradYear: 2030, Descript: "" }]),
  );
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  await show("Hygiene", "Dental School Classes");
  await screen.findByLabelText(/^Graduation Year/);
  const one = await panel("Dental School Class");
  type(/^Graduation Year/, "2029", one);
  colleague("PUT /schoolclasses/2", { Descript: "Theirs" });
  press("Save", one);
  await one.findByText(/What you typed still stands here beside it/);
  expect((one.getByLabelText(/^Description/) as HTMLInputElement).value).toBe("Theirs");
  type(/^Description/, "Mine", one);
  colleague("PUT /schoolclasses/2", { Descript: "Theirs again" });
  press("Save", one);
  await one.findByText(/Someone else changed the same thing just now/);
  press("Save", one);
  await waitFor(() => expect(of("PUT /schoolclasses/2")).toHaveLength(3));
  expect(of("PUT /schoolclasses/2").map(({ body }) => body)).toEqual([
    { GradYear: 2029 },
    { GradYear: 2029, Descript: "Mine" },
    { GradYear: 2029, Descript: "Mine" },
  ]);
});

test("a class that a colleague changes while one is asked isn't deleted: the version is that of the question", async () => {
  const { of, colleague } = open("/school?part=classes");
  await show("Hygiene", "Dental School Classes");
  await screen.findByLabelText(/^Graduation Year/);
  const one = await panel("Dental School Class");
  press("Delete", one);
  const question = within(await screen.findByRole("dialog"));
  colleague("PUT /schoolclasses/2", { Descript: "Theirs" });
  press("Delete", question);
  await one.findByText(/Someone else changed this just now/);
  expect(of("DELETE /schoolclasses/2")[0]?.headers.get("If-Match")).toBe('"1"');
  // What they made of it stands there now, and can be looked at before one asks again.
  await waitFor(() => expect((one.getByLabelText(/^Description/) as HTMLInputElement).value).toBe("Theirs"));
  press("Delete", one);
  press("Delete", within(await screen.findByRole("dialog")));
  await waitFor(() => expect(of("DELETE /schoolclasses/2")).toHaveLength(2));
  expect(of("DELETE /schoolclasses/2")[1]?.headers.get("If-Match")).toBe('"2"');
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
});

test("a course is added, changed and deleted", async () => {
  const { of } = open("/school?part=courses");
  await screen.findByText("Sample Clinic I");
  press("Add");
  await screen.findByLabelText(/^Course ID/);
  const made = await panel("New Dental School Course");
  type(/^Course ID/, "EX 303", made);
  type(/^Description/, "Sample Clinic III", made);
  press("Save", made);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(of("POST /schoolcourses").map(({ body }) => body)).toEqual([
    { CourseID: "EX 303", Descript: "Sample Clinic III" },
  ]);
  await show("Sample Clinic II", "Dental School Courses");
  await screen.findByLabelText(/^Course ID/);
  const one = await panel("Dental School Course");
  type(/^Course ID/, "EX 203", one);
  press("Save", one);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(of("PUT /schoolcourses/2").map(({ body }) => body)).toEqual([{ CourseID: "EX 203" }]);
  await show("Sample Clinic II", "Dental School Courses");
  await screen.findByLabelText(/^Course ID/);
  press("Delete", await panel("Dental School Course"));
  press("Delete", within(await screen.findByRole("dialog", { name: "Delete this Course?" })));
  await waitFor(() => expect(of("DELETE /schoolcourses/2")).toHaveLength(1));
  const versions = [...of("PUT /schoolcourses/2"), ...of("DELETE /schoolcourses/2")].map((each) =>
    each.headers.get("If-Match"),
  );
  // Each with the version that was read for it.
  expect(versions[0]).toBeTruthy();
  expect(versions[1]).toBeTruthy();
  expect(versions[1]).not.toBe(versions[0]);
});

test("requirements are copied beside what is there, never twice, with the version of the list", async () => {
  const { of, colleague } = open("/school?part=needed");
  await screen.findByText("Two crowns");
  colleague("POST /reqneededs", { Descript: "Two crowns", SchoolClassNum: 2, SchoolCourseNum: 1 });
  press("Copy to another class");
  const copy = await panel("Copy requirements");
  pick(/^To class/, "2027 - Hygiene", copy);
  press("Copy", copy);
  // Somebody added one since the list was read: it isn't written over.
  await waitFor(() => expect(of("PUT /reqneededs")).toHaveLength(1));
  expect(of("PUT /reqneededs")[0]?.headers.get("If-Match")).toBe('"1"');
  await screen.findByText(/changed/i, { selector: "[role=alert] *, [role=status] *" });
  // The list is read again. What is there already isn't copied, and all others stay.
  await waitFor(() => expect(of("GET /reqneededs/All").length).toBeGreaterThan(1));
  press("Copy", await panel("Copy requirements"));
  await waitFor(() => expect(of("PUT /reqneededs")).toHaveLength(2));
  const again = of("PUT /reqneededs")[1];
  expect(again?.headers.get("If-Match")).toBe('"2"');
  expect(
    again?.body.Items.map(({ ReqNeededNum, Descript }: { ReqNeededNum: number | null; Descript: string }) => [
      ReqNeededNum,
      Descript,
    ]),
  ).toEqual([
    [11, "Two crowns"],
    [12, "Five fillings"],
    [expect.any(Number), "Two crowns"],
    [null, "Five fillings"],
  ]);
});

test("a scale that an evaluation uses is only to read; a new pick list needs numbers", async () => {
  const { of } = open("/school?part=scales");
  await show("A to F", "Grading Scales");
  await screen.findByText(/currently in use by an evaluation/);
  const used = await panel("Grading Scale");
  expect(used.queryByRole("button", { name: "Save" })).toBeNull();
  press(/^Close/, used);
  press("Add");
  await screen.findByLabelText(/^Description/);
  const made = await panel("New Grading Scale");
  type(/^Description/, "Pass or fail", made);
  press("Add a grade", made);
  press("Save", made);
  await made.findByText("Each grade needs a number.");
  type(/^Number/, "1", made);
  type(/^Shown/, "Pass", made);
  await expectNoAxeFaults();
  press("Save", made);
  await waitFor(() => expect(of("POST /gradingscales/Save")).toHaveLength(1));
  expect(of("POST /gradingscales/Save")[0]?.body).toEqual({
    Description: "Pass or fail",
    ScaleType: "PickList",
    Items: [{ GradeShowing: "Pass", GradeNumber: 1, Description: "" }],
  });
});

test("the criteria of a form: their order, and all rows by their numbers", async () => {
  const { of } = open("/school?part=forms");
  await show("Crown preparation", "Evaluation Definitions");
  await screen.findByText("Criteria: 2");
  const form = await panel("Evaluation Definition");
  press("Down: Margins", form);
  await expectNoAxeFaults();
  press("Save", form);
  await screen.findByText("The evaluation definition is saved.");
  expect(of("POST /evaluationdefs/Save")[0]?.body).toEqual({
    EvaluationDefNum: 31,
    Criterions: [{ EvaluationCriterionDefNum: 312 }, { EvaluationCriterionDefNum: 311 }],
  });
});

test("one evaluation: a grade changes the overall one, and only both go", async () => {
  const { of } = open("/school?part=evaluations", { ProvNum: 9001 });
  await show("Crown preparation", "Evaluations");
  await screen.findByText("Overall grade: A");
  const one = await panel("Crown preparation");
  await expectNoAxeFaults();
  pick(/^Margins/, "F: Failed", one);
  await one.findByText("Overall grade: B");
  press("Save", one);
  await screen.findByText("The evaluation is saved.");
  const [sent] = of("POST /evaluations/Save");
  expect(sent?.body).toEqual({
    EvaluationNum: 41,
    OverallGradeNumber: 3,
    OverallGradeShowing: "B",
    Criterions: [{ EvaluationCriterionNum: 411, GradeNumber: 0, GradeShowing: "F" }, { EvaluationCriterionNum: 412 }],
  });
  expect(sent?.headers.get("If-Match")).toBe('"1"');
});

test("a new one is a copy of its form, needs a student, and only an instructor makes it", async () => {
  const { of } = open("/school?part=evaluations", { ProvNum: 9001 });
  await screen.findByRole("grid", { name: "Evaluations" });
  press("Add");
  await show("Crown preparation", "Forms");
  await screen.findByText(/^Overall grade/);
  const one = await panel("Crown preparation");
  press("Save", one);
  await one.findByText("Please attach a student to this evaluation.");
  pick(/^Student/, "Example, Eli", one);
  pick(/^Margins/, "A: Excellent", one);
  pick(/^Reduction/, "B: Good", one);
  press("Save", one);
  await screen.findByText("The evaluation is saved.");
  expect(of("POST /evaluations/Save")[0]?.body).toEqual({
    DateEval: today,
    StudentNum: 9012,
    Notes: "",
    EvalTitle: "Crown preparation",
    SchoolCourseNum: 1,
    GradingScaleNum: 21,
    OverallGradeNumber: 4,
    OverallGradeShowing: "A",
    Criterions: [
      expect.objectContaining({ CriterionDescript: "Margins", GradeNumber: 4, GradeShowing: "A", ItemOrder: 0 }),
      expect.objectContaining({ CriterionDescript: "Reduction", GradeNumber: 3, GradeShowing: "B", ItemOrder: 1 }),
    ],
  });
  open("/school?part=evaluations");
  await screen.findByRole("grid", { name: "Evaluations" });
  await waitFor(() => expect(screen.getByRole("button", { name: /^Add/ }).getAttribute("aria-disabled")).toBe("true"));
});

test("the group of students: first how many would move, then the save, as one chooses", async () => {
  const { of } = open("/school?part=groups");
  await screen.findByRole("combobox", { name: /^User group of new students/ });
  pick(/^User group of new students/, "Trainees");
  press("Save for students");
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/user groups they have: 3/);
  press(/^No, only for new students/, question);
  await screen.findByText("Saved for new ones.");
  expect(of("POST /usergroups/SetDentalSchool").map(({ body }) => body)).toEqual([
    { IsInstructor: false, UserGroupNum: 21, MoveUsers: true, IsDryRun: true },
    { IsInstructor: false, UserGroupNum: 21, MoveUsers: false },
  ]);
});

test("what was given to a student", async () => {
  open("/school?part=dispensary");
  await screen.findByText("Choose a student to see what was given to them.");
  pick(/^Student/, /^Sample, Stu/);
  await screen.findByText("Sample burs");
  await expectNoAxeFaults();
});

test("the report: all pages are read, and the students are chosen from them", async () => {
  const printed = vi.fn();
  vi.stubGlobal("print", printed);
  const { of } = open("/school?part=report", {
    ProvNum: null,
    has: ["AdminDentalEvaluations"],
    // As the server does: each Kind has its own members.
    instead: ({ name, body }) => {
      if (name !== "POST /audit/trail/Printing") return;
      if (body.Kind !== "CustomReport" || !body.Name) throw new Refusal(422, "validation_failed", "Invalid");
      return {};
    },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Make the report" }));
  const report = within(await screen.findByRole("grid", { name: "Report of Evaluations" }));
  const row = (await report.findByText("Crown preparation")).closest("[role=row]");
  expect(row?.textContent).toMatch(/Sample, Stu.*EX 101.*Teacher, Tess.*Pick list.*A.*4/);
  expect(of("GET /evaluations").map(({ query }) => query)).toEqual([
    { DateStart: "2026-09-12", DateEnd: today, Offset: "0", Limit: "1000" },
  ]);
  await expectNoAxeFaults();
  press("Print");
  await waitFor(() => expect(printed).toHaveBeenCalledTimes(1));
  // The audit trail takes a report that isn't one of Reports by its name.
  expect(of("POST /audit/trail/Printing").map(({ body }) => body)).toEqual([
    { Kind: "CustomReport", Name: "Evaluations", Action: "Previewed" },
  ]);
  fireEvent(window, new Event("afterprint"));
  fireEvent.click(screen.getByRole("combobox", { name: /^Students/ }));
  fireEvent.click(screen.getByRole("option", { name: "Example, Eli" }));
  // What was made stays until it is made again.
  report.getByText("Crown preparation");
  press("Make the report");
  await screen.findByText("No evaluations.");
});
