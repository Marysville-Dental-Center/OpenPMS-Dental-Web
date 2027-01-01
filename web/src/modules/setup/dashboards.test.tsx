// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Forms and Notes > Patient Dashboards: who may open which, and making, copying and deleting one.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { grantsOf, groupOf } from "./sheets/Dashboards";
import { openAt } from "./testing";

giveSizes();
// Of the made-up practice: "Front desk" and "Hygiene".
const hygiene = 9508;
const grant = (UserGroupNum: number, FKey: number, PermType = "DashboardWidget") => ({
  GroupPermNum: UserGroupNum * 10_000 + FKey,
  UserGroupNum,
  PermType,
  FKey,
});

function open({ has = ["Setup", "SecurityAdmin"] } = {}) {
  const made = openAt("/setup/forms?view=dashboards", { has });
  const of = (name: string) => made.asked.filter((one) => one.name === name.replace(" /", " /api/v1/"));
  const groups = () => of("POST /grouppermissions/SetItems").map(({ body }) => body?.Groups);
  return { ...made, of, groups };
}
const allowed = (name: string) => screen.getByRole("switch", { name: `Allowed: ${name}` }) as HTMLInputElement;
const choose = async (row: string, entry: string) => {
  fireEvent.click(await screen.findByRole("button", { name: `What can be done with ${row}` }));
  fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
};

test("what a group may open, and what the API is told that it had", () => {
  const all = [grant(21, 61), grant(21, 62), grant(22, 0), grant(21, 9, "Reports")] as never;
  expect(grantsOf(all, 21)).toEqual({ isAll: false, nums: [61, 62] });
  expect(grantsOf(all, 22)).toEqual({ isAll: true, nums: [] });
  expect(groupOf(22, grantsOf(all, 22), { isAll: false, nums: [61] })).toEqual({
    UserGroupNum: 22,
    FKeys: [61],
    IsAll: false,
    FKeysOld: [],
    IsAllOld: true,
  });
});

test("one is allowed, then all, then one taken away again: each save says what the group had before it", async () => {
  const { groups } = open();
  // The first page of this file brings the code of Setup along.
  await screen.findByText("Front desk", {}, { timeout: 10_000 });
  expect(screen.queryByText("Made-up exam")).toBeNull();
  await expectNoAxeFaults();
  const group = expect.any(Number);
  fireEvent.click(allowed("Hygiene"));
  await waitFor(() => expect(allowed("Hygiene").checked).toBe(true));
  const all = screen.getByRole("switch", { name: /^This group may open all/ }) as HTMLInputElement;
  await waitFor(() => expect(all.disabled || all.getAttribute("aria-disabled") === "true").toBe(false));
  fireEvent.click(all);
  await waitFor(() => expect(allowed("Front desk").checked).toBe(true));
  await waitFor(() => expect(screen.queryByText("It is being saved.")).toBeNull());
  fireEvent.click(allowed("Front desk"));
  await waitFor(() => expect(allowed("Front desk").checked).toBe(false));
  expect(groups()).toEqual([
    [{ UserGroupNum: group, FKeys: [hygiene], IsAll: false, FKeysOld: [], IsAllOld: false }],
    [{ UserGroupNum: group, FKeys: [], IsAll: true, FKeysOld: [hygiene], IsAllOld: false }],
    [{ UserGroupNum: group, FKeys: [hygiene], IsAll: false, FKeysOld: [], IsAllOld: true }],
  ]);
});

test("a copy has every field, and the group may open it, also with Setup alone", async () => {
  const { of, groups } = open({ has: ["Setup"] });
  await screen.findByText("Hygiene");
  expect(screen.getAllByText(/You need the permission/).length).toBeGreaterThan(0);
  await choose("Hygiene", "Duplicate");
  await screen.findByText("Copied as Hygiene2.");
  const body = of("POST /sheetdefs/Save")[0]?.body as { SheetDef: object; Fields: object[] };
  expect(body.SheetDef).toMatchObject({ SheetType: "PatientDashboardWidget", Description: "Hygiene2", Width: 400 });
  expect(body.Fields).toEqual([expect.objectContaining({ FieldType: "StaticText", FieldValue: "[nameLF]" })]);
  await waitFor(() => expect(groups()).toHaveLength(1));
  expect(groups()[0]).toEqual([expect.objectContaining({ FKeys: [expect.any(Number)], FKeysOld: [], IsAll: false })]);
});

test("a new one begins as large as in the Windows app, and then the editor opens", async () => {
  const { of } = open();
  await screen.findByText("Hygiene");
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  const panel = within(await screen.findByRole("complementary", { name: "New Dashboard" }));
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await panel.findByText("A description is needed.");
  fireEvent.change(panel.getByLabelText(/^Description/), { target: { value: "Recall" } });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(location.pathname).toMatch(/^\/setup\/forms\/sheets\/\d+$/));
  expect(of("POST /sheetdefs/Save")[0]?.body).toEqual({
    SheetDef: expect.objectContaining({
      SheetType: "PatientDashboardWidget",
      Description: "Recall",
      Width: 400,
      Height: 800,
      FontSize: 9,
    }),
    Fields: [],
  });
});

test("one is deleted after a question, with the version that was read before it", async () => {
  const { of } = open();
  await choose("Front desk", "Delete");
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/for everybody who has it open/);
  expect(of("GET /sheetdefs/{}/Whole")).toHaveLength(1);
  fireEvent.click(question.getByRole("button", { name: "Delete" }));
  await screen.findByText("Front desk is deleted.");
  expect(of("GET /sheetdefs/{}/Whole")).toHaveLength(1);
  expect(of("DELETE /sheetdefs/{}")[0]?.ifMatch).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("Front desk")).toBeNull());
});

test("one from a file: what no dashboard can have is named and stays out, and the group may open it", async () => {
  const { of, groups } = open();
  await screen.findByRole("switch", { name: "Allowed: Hygiene" });
  const field = (kind: string, name: string) =>
    `<SheetFieldDef><FieldType>${kind}</FieldType><FieldName>${name}</FieldName><Width>50</Width><Height>20</Height></SheetFieldDef>`;
  const file = (kind: string) =>
    new File(
      [
        `<SheetDef><Description>Made-up from a file</Description><SheetType>${kind}</SheetType><Width>400</Width><Height>800</Height><SheetFieldDefs>${field("Grid", "ApptsGrid")}${field("InputField", "LName")}</SheetFieldDefs></SheetDef>`,
      ],
      "made-up.xml",
    );
  const give = (kind: string) =>
    fireEvent.change(screen.getByLabelText("File of a layout"), { target: { files: [file(kind)] } });
  give("Consent");
  expect(await screen.findByText(/no dashboard. Import it at Sheets/)).toBeTruthy();
  give("PatientDashboardWidget");
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toMatch(/No dashboard can have these, and they stay out: .*LName/);
  await expectNoAxeFaults();
  fireEvent.click(within(dialog).getByRole("button", { name: "Import" }));
  await waitFor(() => expect(of("POST /sheetdefs/Save")).toHaveLength(1));
  expect(of("POST /sheetdefs/Save")[0]?.body?.Fields).toMatchObject([{ FieldType: "Grid", FieldName: "ApptsGrid" }]);
  await waitFor(() => expect(groups()).toHaveLength(1));
});
