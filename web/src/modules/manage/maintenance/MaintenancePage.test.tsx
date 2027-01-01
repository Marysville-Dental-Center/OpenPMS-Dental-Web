// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { isPanelGone, Lost, openAt } from "../testing";

giveSizes();
vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:made-up", revokeObjectURL: () => {} }));
const has = ["MaintenanceSetup", "MaintenanceRecord"];
const grid = (name = "Maintenance") => screen.findByRole("grid", { name });
const rowOf = async (text: string | RegExp, name?: string) =>
  (await within(await grid(name)).findByText(text)).closest('[role="row"]') as HTMLElement;
const mark = async (text: string | RegExp, name?: string) =>
  fireEvent.pointerDown((await rowOf(text, name)).children[1] as Element, { pointerType: "mouse", button: 0 });
const panel = async (name: string) => {
  await waitFor(() => within(screen.getByRole("complementary", { name })).getByRole("button", { name: "Save" }));
  return within(screen.getByRole("complementary", { name }));
};
type Within = ReturnType<typeof within>;
const type = (of: Within, name: string | RegExp, value: string) =>
  fireEvent.change(of.getByRole("textbox", { name }), { target: { value } });
const choose = (of: Within, name: string | RegExp, text: string) => {
  const field = of.getByRole("combobox", { name }) as HTMLSelectElement;
  const at = [...field.options].find((one) => one.text === text)?.value;
  fireEvent.change(field, { target: { value: at } });
};
const press = (of: Within, name: string) => fireEvent.click(of.getByRole("button", { name }));
const answer = async (name: string) => press(within(await screen.findByRole("dialog")), name);
/** The sterilizer: done on January 3 for the 4th, and due on the 11th, which is yesterday. */
const record = async () => {
  await mark("Steam sterilizer spore test");
  press(within(document.body), "Record");
  return panel("Record Maintenance");
};

test("the board: overdue first, hidden ones on request, and an item from a reminder", async () => {
  openAt("/maintenance", { has });
  expect((await rowOf("Steam sterilizer spore test")).textContent).toMatch(/Overdue01\/11\/20271 overdue/);
  screen.getByText(/1 overdue, 1 due soon. Today is 01\/12\/2027/);
  expect(screen.queryByText("Old compressor drain")).toBeNull();
  await expectNoAxeFaults(document.body);
  fireEvent.click(screen.getByRole("switch", { name: "Mine only" }));
  await waitFor(() => expect(screen.queryByText("Emergency kit check")).toBeNull());

  openAt("/maintenance?item=5", { has });
  expect((await rowOf("Old compressor drain")).textContent).toContain("Hidden");
  expect(screen.getByRole("button", { name: "Record" }).getAttribute("aria-disabled")).toBe("true");
});

test("recording: what lacks is said at its line, a failed check wants its corrective actions, and it is saved once", async () => {
  const { of } = openAt("/maintenance", { has });
  const entry = await record();
  entry.getByText(/Closes the due date 01\/11\/2027/);
  await expectNoAxeFaults(document.body);
  press(entry, "Save");
  await entry.findByText("A value is required.");
  press(entry, "Tick All");
  choose(entry, /Indicator result/, "Pass");
  type(entry, /Chamber temperature/, "129");
  entry.getByText("Out of range");
  press(entry, "Save");
  await entry.findByText("A check failed. Please describe the corrective actions.");
  expect(of("POST /maintrecords")).toHaveLength(0);
  type(entry, /Corrective actions/, "Second cycle reached 133");
  press(entry, "Save");
  await answer("Record it");
  await screen.findByText("Steam sterilizer spore test is recorded.");
  await isPanelGone();
  const sent = of("POST /maintrecords").map(({ body }) => body);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    MaintItemNum: 1,
    DateDone: "2027-01-12",
    DateDue: "2027-01-11",
    CorrectiveActions: "Second cycle reached 133",
  });
  expect(sent[0].Values.map((one: { ValueText: string }) => one.ValueText)).toEqual(["1", "1", "1", "129", "", ""]);
  await waitFor(async () => expect((await rowOf("Steam sterilizer spore test")).textContent).not.toContain("Overdue"));
});

test("steps that aren't ticked are asked about, and a day ahead is refused", async () => {
  const { of } = openAt("/maintenance", { has });
  const entry = await record();
  choose(entry, /Indicator result/, "Pass");
  type(entry, "Date done", "01/13/2027");
  press(entry, "Save");
  await entry.findByText("The date done cannot be later than today.");
  type(entry, "Date done", "01/11/2027");
  press(entry, "Save");
  within(await screen.findByRole("dialog")).getByText("2 checklist steps are not ticked.");
  await answer("Go back");
  expect(of("POST /maintrecords")).toHaveLength(0);
});

test("an answer is lost: saved again it is the same one, with the same file", async () => {
  const { of, office, maintenance } = openAt("/maintenance", { has });
  const entry = await record();
  press(entry, "Tick All");
  choose(entry, /Indicator result/, "Pass");
  const file = new File(["abc"], "strip.jpg", { type: "image/jpeg" });
  fireEvent.change(entry.getByLabelText("File for Photo of the strip"), { target: { files: [file] } });
  entry.getByText("strip.jpg");
  office.instead = ({ name }) => {
    if (name === "POST /maintrecords") throw new Lost(false);
  };
  press(entry, "Save");
  await screen.findByText(/^No answer came, so the completion may be saved already\./);
  office.instead = () => undefined;
  fireEvent.click(screen.getByRole("button", { name: "Save again" }));
  await screen.findByText("Steam sterilizer spore test is recorded.");
  await isPanelGone();
  const [first, second] = of("POST /maintrecords");
  expect(second?.body).toEqual(first?.body);
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  const about = [...maintenance.files.values()].map(({ body }) => body.get("File") as File);
  expect(new Set(about.map(({ name }) => name)).size).toBe(1);
  expect(first?.body.Values.at(-1).ValueText).toBe(about[0]?.name);
});

test("the history of all, the results of one, and a correction that says what it changes", async () => {
  const { of } = openAt("/maintenance", { has: ["MaintenanceRecord"] });
  await grid();
  press(within(document.body), "All History");
  const row = await rowOf(/Both lines/, "Maintenance History");
  expect(row.textContent).toMatch(/Suction line, deep clean.*3/);
  await within(await grid("Maintenance History")).findByText(/1 of 2, not done: Run a standard cycle/);
  await expectNoAxeFaults(document.body);
  // Somebody else's.
  await mark(/Both lines/, "Maintenance History");
  expect(screen.getByRole("button", { name: "Correct" }).getAttribute("aria-disabled")).toBe("true");
  await mark(/Corrective actions: Door seal/, "Maintenance History");
  within(await screen.findByRole("region", { name: /Checklist and results/ })).getByText("Not done");
  press(within(document.body), "Correct");
  const correct = await panel("Correct Maintenance Completion");
  await expectNoAxeFaults(document.body);
  press(correct, "Save");
  await correct.findByText("Nothing was changed.");
  choose(correct, /Indicator result/, "Pass");
  press(correct, "Save");
  const question = within(await screen.findByRole("dialog"));
  question.getByText("Indicator result: Fail → Pass");
  question.getByText("The completion will no longer be flagged.");
  press(question, "Save the corrections");
  await screen.findByText("The corrections are saved.");
  await isPanelGone();
  const [sent] = of("POST /maintrecords/31/Correct");
  expect(sent?.body.Values).toHaveLength(4);
  expect(sent?.body.Values[2]).toMatchObject({ MaintFieldNum: 21, ValueText: "1", IsFlagged: false });
});

test("an item is set up with its checklist and results, with the version that was read", async () => {
  const { asked, maintenance } = openAt("/maintenance", { has });
  await mark("Emergency kit check");
  press(within(document.body), "Edit Item");
  const edit = await panel("Maintenance Item");
  await expectNoAxeFaults(document.body);
  press(edit, "Add a step");
  type(edit, "Step 2", "Count the syringes");
  press(edit, "Move step 2 up");
  press(edit, "Add a result");
  press(edit, "Save");
  await edit.findByText("Please enter a field name.");
  type(within(edit.getByRole("group", { name: "Result 1" })), "Name", "All there?");
  choose(within(edit.getByRole("group", { name: "Result 1" })), "Type", "Yes/No");
  press(edit, "Save");
  await screen.findByText("Emergency kit check is saved.");
  await isPanelGone();
  const sent = asked.filter(({ name }) => name === "POST /maintitems/2/Setup");
  expect(sent).toHaveLength(1);
  expect(sent[0]?.headers.get("If-Match")).toMatch(/^"\d+"$/);
  expect(sent[0]?.body).toMatchObject({
    Item: { ItemName: "Emergency kit check", UserNumAssigned: 2 },
    Steps: [{ Description: "Count the syringes" }, { MaintStepNum: 13 }],
    Fields: [{ FieldName: "All there?", FieldType: "YesNo", FailingAnswer: "No" }],
  });
  expect(maintenance.steps().filter(({ MaintItemNum }) => MaintItemNum === 2)).toHaveLength(2);
});

test("an item with completions isn't deleted, and one without only after a question", async () => {
  const { asked } = openAt("/maintenance", { has });
  await mark("Steam sterilizer spore test");
  press(within(document.body), "Edit Item");
  press(await panel("Maintenance Item"), "Delete");
  await screen.findByText(/recorded completions, so it cannot be deleted/);
  await mark("Fire extinguisher inspection");
  press(within(document.body), "Edit Item");
  await screen.findByDisplayValue("Fire extinguisher inspection");
  press(await panel("Maintenance Item"), "Delete");
  await answer("Delete");
  await waitFor(() => expect(screen.queryByText("Fire extinguisher inspection")).toBeNull());
  expect(asked.filter(({ name }) => name.startsWith("DELETE "))).toHaveLength(1);
});

test("the work days are a setting of the practice", async () => {
  const { of, maintenance } = openAt("/maintenance", { has });
  await grid();
  press(within(screen.getByRole("main")), "More");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Work Days..." }));
  const days = await panel("Maintenance Work Days");
  await expectNoAxeFaults(document.body);
  fireEvent.click(days.getByRole("checkbox", { name: "Sat" }));
  press(days, "Save");
  await screen.findByText("The work days are saved.");
  await isPanelGone();
  expect(maintenance.weekdays()).toBe(62 + 64);
  expect(of("PUT /settings/values")[0]?.headers.get("If-Match")).toMatch(/^"\d+"$/);
});
