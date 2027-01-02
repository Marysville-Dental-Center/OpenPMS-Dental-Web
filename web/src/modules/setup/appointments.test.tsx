// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Appointments beside Operatories: rules, types and fields, against the made-up settings.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { ruleFault } from "./AppointmentRules";
import { itemOf, withRequired } from "./AppointmentTypes";
import { type Code, codesIn, codeWords, findCodes } from "./codes";
import { fieldFault, linesOf } from "./FieldDefs";
import { fromFives, mostSteps, stepOf, toFives, turned, withLength } from "./pattern";
import { openAt } from "./testing";

giveSizes();

const code = (CodeNum: number, ProcCode: string, Descript: string, LaymanTerm = "") =>
  ({ CodeNum, ProcCode, Descript, LaymanTerm }) as Code;
const codes = [
  code(1, "EX001", "Sample filling"),
  code(2, "EX002", "Sample crown", "Crown"),
  code(4, "EX004", "Sample cleaning"),
  code(12, "EX012", "Sample exam"),
];
const lists = { ProcedureCodes: codes };
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const panel = () => within(screen.getByRole("complementary"));

test("a pattern in the steps of the book", () => {
  expect(fromFives("//XXXX//", 10)).toBe("/XX/");
  expect(fromFives("///XXX", 15)).toBe("/X");
  expect(toFives("/X", 15)).toBe("///XXX");
  expect(toFives(fromFives("//XX", 10), 10)).toBe("//XX");
  expect(withLength("/X", 4)).toBe("/X//");
  expect(withLength("/X", 1)).toBe("/");
  expect(withLength("", 99)).toHaveLength(mostSteps);
  expect(turned("/X/", 1)).toBe("///");
  expect([stepOf("10"), stepOf("15"), stepOf("7")]).toEqual([10, 15, 5]);
});

test("codes by their beginning, then by words", () => {
  expect(findCodes(codes, "ex00").map(({ ProcCode }) => ProcCode)).toEqual(["EX001", "EX002", "EX004"]);
  expect(findCodes(codes, "crown").map(({ ProcCode }) => ProcCode)).toEqual(["EX002"]);
  expect(codeWords(codes, "EX002")).toBe("EX002 Crown");
  expect(codeWords(codes, "EX099")).toBe("EX099 (missing code)");
  expect(codesIn("EX001,,EX002")).toEqual(["EX001", "EX002"]);
});

test("what a rule, a field and a type refuse", () => {
  const rule = { RuleDesc: "One", CodeStart: "ex001", CodeEnd: "EX002" };
  expect(ruleFault(rule, codes)).toBeNull();
  expect(ruleFault({ ...rule, RuleDesc: " " }, codes)).toMatch(/blank/);
  expect(ruleFault({ ...rule, CodeEnd: "EX099" }, codes)).toMatch(/valid procedure codes/);
  const field = { FieldName: "Ride", FieldType: "Text", PickList: "" } as const;
  expect(fieldFault(field, [{ FieldName: "RIDE" }])).toBe("Field name currently being used.");
  expect(fieldFault({ ...field, FieldType: "PickList" }, [])).toBe("List cannot be blank.");
  expect(linesOf("Yes\r\n\r\nNo")).toEqual(["Yes", "No"]);
  const item = itemOf({ AppointmentTypeName: "A" });
  expect(withRequired(item, ["EX001"])).toMatchObject({ CodeStrRequired: "EX001", RequiredProcCodesNeeded: "All" });
  expect(withRequired({ ...item, RequiredProcCodesNeeded: "AtLeastOne" }, ["EX001"]).RequiredProcCodesNeeded).toBe(
    "AtLeastOne",
  );
  expect(withRequired({ ...item, RequiredProcCodesNeeded: "All" }, []).RequiredProcCodesNeeded).toBe("None");
});

test("rules are changed in their row", async () => {
  const { last } = openAt("/setup/appointments/appointment-rules", { lists });
  await screen.findByRole("table", { name: "Appointment Rules" });
  await expectNoAxeFaults();
  press(/^End Code of One laser/);
  const field = screen.getByRole("textbox", { name: "End Code of One laser" });
  fireEvent.change(field, { target: { value: "EX099" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await screen.findByText("Start and end codes must be valid procedure codes.");
  fireEvent.change(field, { target: { value: "EX004" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => expect(last("PUT /api/v1/appointmentrules/{}")?.body).toEqual({ CodeEnd: "EX004" }));
  fireEvent.click(screen.getByRole("switch", { name: "Enabled: One scanner" }));
  await waitFor(() => expect(last("PUT /api/v1/appointmentrules/{}")?.body).toEqual({ IsEnabled: true }));
  press("What can be done with One scanner");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.queryByText("One scanner")).toBeNull());
});

test("a field with its list of values", async () => {
  const { last } = openAt("/setup/appointments/appointment-field-defs", {
    lists: {
      ...lists,
      FieldDefLinks: [
        { FieldDefLinkNum: 1, FieldDefNum: 62, FieldDefType: "Appointment", FieldLocation: "AppointmentEdit" },
      ],
    },
  });
  await screen.findByRole("table", { name: "Appointment Field Defs" });
  expect(screen.getByText("Yes, No")).toBeTruthy();
  // By Field Display.
  expect(screen.getAllByRole("cell", { name: "Hidden" })).toHaveLength(1);
  press("Interpreter");
  await screen.findByRole("heading", { name: "Edit Appointment Field Def" });
  expect(panel().queryByLabelText("The values")).toBeNull();
  fireEvent.change(panel().getByLabelText("Field Type"), { target: { value: "1" } });
  fireEvent.change(panel().getByLabelText("The values"), { target: { value: "One\nTwo" } });
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(last("PUT /api/v1/apptfielddefs/{}")?.body).toEqual({ FieldType: "PickList", PickList: "One\r\nTwo" });
  fireEvent.keyDown(screen.getByRole("button", { name: /^Move Interpreter/ }), { key: "ArrowUp", altKey: true });
  await waitFor(() =>
    expect(last("POST /api/v1/apptfielddefs/Reorder")?.body).toEqual({
      Items: [
        { ApptFieldDefNum: 62, ItemOrder: 0 },
        { ApptFieldDefNum: 61, ItemOrder: 1 },
      ],
    }),
  );
  press("Add");
  await screen.findByRole("heading", { name: "New Appointment Field Def" });
  fireEvent.change(panel().getByLabelText(/^Field Name/), { target: { value: "Ride" } });
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/apptfielddefs")?.body).toEqual({ FieldName: "Ride", FieldType: "Text", ItemOrder: 2 }),
  );
});

test("a type with its time, its procedures and its color", async () => {
  const { last } = openAt("/setup/appointments/appointment-types", { lists });
  await screen.findByRole("table", { name: "Appointment Types" });
  await expectNoAxeFaults();
  press("New patient");
  await screen.findByRole("heading", { name: "Appointment Type Edit" });
  expect(panel().getByText("60 minutes")).toBeTruthy();
  press("10 minutes longer");
  press("Minute 60: without the provider");
  expect(panel().getByText("70 minutes")).toBeTruthy();
  const add = panel().getByLabelText("Add to Required Procedures");
  fireEvent.change(add, { target: { value: "crown" } });
  fireEvent.click(await panel().findByRole("button", { name: "EX002 Crown" }));
  fireEvent.click(panel().getByRole("radio", { name: "At Least One" }));
  const color = panel().getByLabelText("Color");
  fireEvent.change(color, { target: { value: "#112233" } });
  fireEvent.blur(color);
  await expectNoAxeFaults();
  press("Save");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Update them" }));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  const { body, ifMatch } = last("PUT /api/v1/appointmenttypes") ?? {};
  expect(ifMatch).toMatch(/^"/);
  const Items = body?.Items as object[];
  expect(Items).toHaveLength(3);
  expect(Items[0]).toMatchObject({
    AppointmentTypeNum: 81,
    Pattern: "//XXXXXXXXXXXX",
    CodeStrRequired: "EX002",
    RequiredProcCodesNeeded: "AtLeastOne",
    UpdateFutureAppointmentColor: true,
  });
  fireEvent.click(screen.getByRole("switch", { name: /^New appointments prompt/ }));
  await waitFor(() =>
    expect(last("PUT /api/v1/appointmenttypes")?.body).toMatchObject({ AppointmentTypeShowPrompt: true }),
  );
});

test("proc colors: a range needs its codes, and only what changed is saved", async () => {
  const { last } = openAt("/setup/appointments/proc-colors");
  fireEvent.click(await screen.findByRole("button", { name: "EX700-EX799" }));
  const panel = within(await screen.findByRole("complementary"));
  const range = panel.getByLabelText(/^Code Range/);
  fireEvent.change(range, { target: { value: " " } });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await panel.findByText("Code range cannot be blank.");
  await expectNoAxeFaults();
  fireEvent.change(range, { target: { value: "EX700-EX750" } });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("PUT /api/v1/procapptcolors/{}")?.body).toEqual({ CodeRange: "EX700-EX750" }));
  await screen.findByRole("button", { name: "EX700-EX750" });
});
