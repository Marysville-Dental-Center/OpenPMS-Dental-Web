// SPDX-License-Identifier: AGPL-3.0-or-later
// Students and instructors with a user of their own, the colors of several, and what a requirement that goes was done by.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { lost, open } from "./testing";

giveSizes();
type At = Pick<typeof screen, "getByRole" | "getByLabelText">;
const school = {
  prefs: { EasyHideDentalSchools: "0", SecurityGroupForStudents: "21", SecurityGroupForInstructors: "22" },
  has: ["Setup", "ProviderAdd", "ProviderEdit", "AdminDentalStudents", "AdminDentalInstructors"],
};
const at = "/school?part=students";
const press = (name: string | RegExp, where: At = screen) => fireEvent.click(where.getByRole("button", { name }));
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));
const type = (label: RegExp, value: string, where: At) =>
  fireEvent.change(where.getByLabelText(label), { target: { value } });
const pick = (field: RegExp, option: string, where: At) => {
  fireEvent.click(where.getByRole("combobox", { name: field }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const grid = async (name: string) => within(await screen.findByRole("grid", { name }, { timeout: 15_000 }));
const show = async (words: string, name: string) =>
  fireEvent.doubleClick((await (await grid(name)).findByText(words)).closest("[role=gridcell]") as HTMLElement);

test("a new student needs class, names and user; the abbreviation follows the names", async () => {
  const { of } = open(at, school);
  await grid("Students");
  await expectNoAxeFaults();
  press("Add");
  await screen.findByLabelText(/^Last Name/);
  const made = await panel("New Student");
  press("Save", made);
  for (const fault of ["Please fill in a last name.", "A class must be selected.", "Please fill in a user name."])
    await made.findByText(fault);
  type(/^Last Name/, "Specimen", made);
  type(/^First Name/, "Gil", made);
  expect((made.getByLabelText(/^Abbr/) as HTMLInputElement).value).toBe("SpecG");
  pick(/^Class/, "2028 - Dental", made);
  type(/^User Name/, "gspecimen", made);
  await expectNoAxeFaults();
  press("Save", made);
  await waitFor(() => expect(of("POST /providers/Save")).toHaveLength(1));
  expect(of("POST /providers/Save")[0]?.body).toEqual({
    Provider: { LName: "Specimen", FName: "Gil", Abbr: "SpecG", FeeSched: null, SchoolClassNum: 1 },
    User: { UserName: "gspecimen" },
  });
}, 20_000);

test("of a stored one only what was changed goes, with its version", async () => {
  const { of } = open(at, school);
  await show("Sample", "Students");
  await screen.findByLabelText(/^Last Name/);
  const one = await panel("Student");
  pick(/^Class/, "2027 - Hygiene", one);
  // The abbreviation of a stored one stays.
  type(/^First Name/, "Stuart", one);
  press("Save", one);
  await waitFor(() => expect(of("POST /providers/Save")).toHaveLength(1));
  const [sent] = of("POST /providers/Save");
  expect(sent?.body).toEqual({ ProvNum: 9011, Provider: { FName: "Stuart", SchoolClassNum: 2 } });
  expect(sent?.headers.get("If-Match")).toBe('"1"');
});

test("an instructor has no class, and needs the group for instructors", async () => {
  const { of } = open(at, school);
  await grid("Students");
  fireEvent.click(screen.getByRole("radio", { name: "Instructors" }));
  await (await grid("Instructors")).findByText("Teacher");
  press("Add");
  await screen.findByLabelText(/^Last Name/);
  const made = await panel("New Instructor");
  expect(made.queryByRole("combobox", { name: /^Class/ })).toBeNull();
  type(/^Last Name/, "Model", made);
  type(/^First Name/, "Mo", made);
  type(/^User Name/, "mmodel", made);
  press("Save", made);
  await waitFor(() => expect(of("POST /providers/Save")[0]?.body.Provider.IsInstructor).toBe(true));
});

test("the colors of several students go in one request; without an answer that is said, and nothing is sent again", async () => {
  let isLost = true;
  const { of } = open(at, {
    ...school,
    instead: ({ name }) => (name === "POST /providers/SetColors" && isLost ? lost() : undefined),
  });
  const list = await grid("Students");
  for (const name of ["Sample", "Example"])
    fireEvent.pointerDown(list.getByText(name).closest("[role=gridcell]") as HTMLElement, {
      pointerType: "mouse",
      button: 0,
      ctrlKey: true,
    });
  fireEvent.click(await screen.findByRole("button", { name: "Colors" }));
  const colors = await panel("Colors of Students");
  await expectNoAxeFaults();
  press("Save", colors);
  await waitFor(() => expect(of("POST /providers/SetColors").length).toBeGreaterThan(0));
  expect(of("POST /providers/SetColors")[0]?.body).toMatchObject({ ProvNums: [9011, 9012], ProvColor: -1 });
  const keys = new Set(of("POST /providers/SetColors").map(({ headers }) => headers.get("Idempotency-Key")));
  expect(keys.size).toBe(1);
  isLost = false;
});

test("before a requirement goes, who has completed it is named; unread, nothing is deleted", async () => {
  let isBroken = true;
  const { of } = open("/school?part=needed", {
    ...school,
    instead: ({ name, query }) => (name === "GET /reqstudents" && query.ReqNeededNum && isBroken ? lost() : undefined),
  });
  await show("Five fillings", "Requirements Needed");
  await screen.findByLabelText(/^Description/);
  const one = await panel("Requirement");
  press("Delete", one);
  await waitFor(() => expect(one.queryByRole("button", { name: "Delete" })).not.toBeNull());
  isBroken = false;
  await waitFor(() => expect(of("GET /reqstudents").length).toBeGreaterThan(0));
  expect(of("DELETE /reqneededs/12")).toHaveLength(0);
  press("Delete", one);
  const question = await screen.findByRole("dialog", {}, { timeout: 5_000 });
  expect(question.textContent).toContain("Completed by: Sample, Stu.");
  press("Delete", within(question));
  await waitFor(() => expect(of("DELETE /reqneededs/12")).toHaveLength(1));
});
