// SPDX-License-Identifier: AGPL-3.0-or-later
// The claim form editor: what stands at a field, how fields move, and the page against the made-up form.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { fieldNames } from "./claim-form/fields.data";
import {
  bodyOf,
  common,
  dayAs,
  formFault,
  formOf,
  type Item,
  inventedAt,
  isRight,
  movedBy,
  shownAs,
  withNew,
} from "./claim-form/form";
import { openAt } from "./testing";

giveSizes();

const item = (more: Partial<Item>): Item => ({
  key: 1,
  picture: "",
  field: "GroupNum",
  format: "",
  x: 10,
  y: 20,
  width: 0,
  height: 0,
  ...more,
});
const form = formOf({ Description: "Own form", Width: 850, Height: 1100 });

test("all the fields of the old window are there, the single ones by name and then those of the procedures", () => {
  expect(new Set(fieldNames).size).toBe(fieldNames.length);
  for (const name of ["Miss32", "MedConditionCode28", "MedValAmount41d", "DiagnosisL", "P1Code", "P15UnitQtyOrCount"])
    expect(fieldNames).toContain(name);
  expect(fieldNames).not.toContain("P16Code");
  expect(fieldNames.slice(-450)[0]).toBe("P1Area");
});

test("what stands at a field: its kind, or its name", () => {
  const shown = (field: string, format = "") => shownAs(item({ field, format }), [2026, 12, 3]);
  expect(shown("FixedText", "Own words")).toBe("Own words");
  expect(shown("Miss7")).toBe("X");
  expect(shown("IsOrtho")).toBe("X");
  expect(shown("P3Fee")).toBe("1234.00");
  expect(shown("MedValAmount40b")).toBe("1234.00");
  expect(shown("PatientDOB")).toBe("");
  expect(shown("PatientDOB", "MM/dd/yyyy")).toBe("12/03/2026");
  expect(shown("P2Date", "M d yy")).toBe("12 3 26");
  expect(shown("P2IsEmergency")).toBe("Y");
  expect(shown("PriInsST")).toBe("ST");
  expect(shown("MedConditionCode20")).toBe("01");
  expect(shown("PatientLastFirst")).toBe("PatientLastFirst");
  expect(["P1Fee", "TotalFee", "ICDindicatorAB", "P10Lab", "P11Lab", "P1Code"].map(isRight)).toEqual([
    true,
    true,
    true,
    true,
    false,
    false,
  ]);
  expect(dayAs("MMM d, yyyy", 2026, 2, 9)).toBe("Feb 9, 2026");
  expect(inventedAt(item({ field: "P1Date", format: "MMddyyyy" }))).toBe("12102026");
  expect(inventedAt(item({ field: "P9Code" }))).toBe("");
});

test("fields move together, and none leaves the form", () => {
  const three = { ...form, items: [item({}), item({ key: 2, x: 845 }), item({ key: 3 })] };
  const moved = movedBy(three, [1, 2], 10, -30).items;
  expect(moved.map(({ x, y }) => [x, y])).toEqual([
    [20, 0],
    [850, 0],
    [10, 20],
  ]);
  expect(common(three.items, "y")).toBe(20);
  expect(common(three.items, "x")).toBeNull();
});

test("what is saved: a new field has no number, and a picture has no field", () => {
  const more = withNew(withNew({ ...form, items: [item({ key: 31 })] }).form);
  expect(more.key).toBe(-2);
  const body = bodyOf({ ...more.form, items: [...more.form.items, item({ key: 4, picture: "own.png" })] }, 7);
  expect(body.Items?.[0]).toMatchObject({ ClaimFormItemNum: 31, FieldName: "GroupNum" });
  expect(body.Items?.[1]).not.toHaveProperty("ClaimFormItemNum");
  expect(body.Items?.[3]).toMatchObject({ ImageFileName: "own.png", FieldName: "" });
  expect(formFault(form)).toBeNull();
  expect(formFault({ ...form, Description: " " })).toBe("You must enter a description first.");
  expect(formFault({ ...form, Width: 0 })).toMatch(/width/);
  expect(formFault({ ...form, items: [item({ field: "" })] })).toMatch(/Choose a field/);
});

const address = "/setup/insurance/claim-forms/5601";
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const drawn = () => within(screen.getByRole("region", { name: "The form" }));

test("mark, move with the keys, and save everything at once", async () => {
  const { last } = openAt(address);
  const sheet = await screen.findByRole("application", { name: "Fields on the form" });
  const field = within(sheet).getByTitle("PatientLastFirst");
  await expectNoAxeFaults();
  fireEvent.keyDown(sheet, { key: "ArrowUp" });
  fireEvent.pointerDown(field, { button: 0 });
  fireEvent.pointerUp(field);
  fireEvent.keyDown(sheet, { key: "ArrowRight", shiftKey: true });
  fireEvent.keyDown(sheet, { key: "ArrowUp" });
  expect(screen.getByLabelText("X Pos")).toHaveProperty("value", "70");
  expect(screen.getByLabelText("Y Pos")).toHaveProperty("value", "197");
  fireEvent.pointerDown(within(sheet).getByTitle("PatientAddressComplete"), { button: 0, ctrlKey: true });
  screen.getByRole("heading", { name: "2 selected items" });
  expect(screen.getByLabelText("X Pos")).toHaveProperty("value", "");
  fireEvent.change(screen.getByLabelText("X Pos"), { target: { value: "65" } });
  fireEvent.click(button("Add"));
  fireEvent.change(screen.getByLabelText("Text"), { target: { value: "Own words" } });
  fireEvent.click(button("Save"));
  await waitFor(() => expect(last("POST /api/v1/claimforms/Save")).toBeDefined());
  const body = last("POST /api/v1/claimforms/Save")?.body as { Items: { FieldName: string; XPos: number }[] };
  expect(body).toMatchObject({ ClaimFormNum: 5601, Description: "Sample form 2024" });
  expect(body.Items.filter(({ XPos }) => XPos === 65).map(({ FieldName }) => FieldName)).toEqual([
    "PatientLastFirst",
    "PatientAddressComplete",
  ]);
  expect(body.Items.at(-1)).toMatchObject({ FieldName: "FixedText", FormatString: "Own words", YPos: 540 });
  await waitFor(() => expect(button("Save").getAttribute("aria-disabled")).toBe("true"));
});

test("with a claim it shows what will be printed, and the print is noted", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  const { last } = openAt(address);
  fireEvent.click(await screen.findByRole("radio", { name: "With a claim" }));
  await waitFor(() => drawn().getByText("277.00"));
  expect(drawn().queryByRole("application")).toBeNull();
  fireEvent.click(button("Print"));
  await waitFor(() => expect(print).toHaveBeenCalled());
  expect(last("POST /api/v1/audit/trail/Printing")?.body).toMatchObject({ Kind: "ClaimForm", ClaimFormNum: 5601 });
  expect(document.querySelector("[data-paper]")?.textContent).toContain("Made-up claim form");
  fireEvent(window, new Event("afterprint"));
  await waitFor(() => expect(document.querySelector("[data-paper]")).toBeNull());
});

test("without the permission one looks at it only", async () => {
  openAt(address, { has: [] });
  await waitFor(() => drawn().getByTitle("TotalFee"));
  expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
  expect(screen.getByLabelText(/^Description/)).toHaveProperty("readOnly", true);
  expect(button("Save").getAttribute("aria-disabled")).toBe("true");
});

test("a new one has no number, and opens under the one it gets", async () => {
  const { last } = openAt("/setup/insurance/claim-forms");
  fireEvent.click(await screen.findByRole("button", { name: "Add" }));
  await screen.findByRole("application");
  fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Own form" } });
  fireEvent.click(button("Save"));
  await waitFor(() => expect(last("POST /api/v1/claimforms/Save")?.body).toMatchObject({ Description: "Own form" }));
  expect(last("POST /api/v1/claimforms/Save")?.body).not.toHaveProperty("ClaimFormNum");
  await screen.findByText(/> Own form$/);
});

test("as printed: the web server's drawing, which is noted as a print", async () => {
  const { last, asked } = openAt(address);
  fireEvent.click(await screen.findByRole("radio", { name: "As printed" }));
  await waitFor(() => expect(asked.some(({ name }) => name === "GET /app/papers/ClaimForms/{}")).toBe(true));
  expect(last("POST /api/v1/claimforms/Save")).toBeUndefined();
  // One that isn't saved yet has no paper.
  openAt("/setup/insurance/claim-forms/0");
  await screen.findByRole("radio", { name: "With a claim" });
  expect(screen.queryByRole("radio", { name: "As printed" })).toBeNull();
});
