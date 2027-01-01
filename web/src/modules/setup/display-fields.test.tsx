// SPDX-License-Identifier: AGPL-3.0-or-later
// Display fields: what may be chosen, when a list follows the program, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { available, usual } from "./display-fields/columns.data";
import {
  allColumns,
  categories,
  columnsFault,
  fieldFault,
  isNeeded,
  isUsual,
  joinedOrtho,
  leastWidth,
  type Ortho,
  orthoBody,
  orthoFault,
  orthoOf,
  shownColumns,
  type Uses,
  usualColumns,
  widthFault,
  withField,
  withLineMoved,
  without,
} from "./display-fields/rules";
import { openAt } from "./testing";

giveSizes();

const uses: Uses = { clinics: false, hospitals: false, ehr: false, medical: false, ecw: false };

test("each list has its columns, and those that show usually are among them", () => {
  for (const { value } of categories.filter((one) => one.value !== "OrthoChart"))
    for (const all of [uses, { clinics: true, hospitals: true, ehr: true, medical: true, ecw: true }]) {
      const known = allColumns(value, all, []);
      expect(known.length, value).toBeGreaterThan(0);
      expect(without(usualColumns(value, all), known), value).toEqual([]);
    }
  expect(Object.keys(usual).every((name) => name in available)).toBe(true);
});

test("what belongs to a feature that isn't used isn't offered, and goes", () => {
  const names = (one: Uses) => allColumns("ChartPatientInformation", one, []).map(({ InternalName }) => InternalName);
  expect(names(uses)).not.toContain("Tobacco Use");
  expect(names({ ...uses, ehr: true })).toContain("Tobacco Use");
  const rows = [{ InternalName: "Tobacco Use" }, { InternalName: "Age" }];
  expect(shownColumns("ChartPatientInformation", rows, uses)).toHaveLength(1);
  expect(shownColumns("ChartPatientInformation", rows, { ...uses, ehr: true })).toHaveLength(2);
  expect(allColumns("SuperFamilyGridCols", uses, ["School"]).at(-1)).toMatchObject({
    InternalName: "",
    Description: "School",
  });
});

test("a list follows the program only while nothing of it is another", () => {
  const all = usualColumns("AccountModule", uses);
  expect(isUsual("AccountModule", all, uses)).toBe(true);
  expect(isUsual("AccountModule", all.slice(1), uses)).toBe(false);
  expect(
    isUsual(
      "AccountModule",
      all.map((one, at) => (at ? one : { ...one, ColumnWidth: 1 })),
      uses,
    ),
  ).toBe(false);
  const called = (Description: string, at = 0) =>
    all.map((one, place) => (place === at ? { ...one, Description } : one));
  expect(isUsual("AccountModule", called("Day"), uses)).toBe(false);
  expect(columnsFault(called("Day"))).toBeNull();
  expect(columnsFault(called("Patient"))).toMatch(/duplicate/);
  expect(widthFault("0")).not.toBeNull();
  expect(widthFault("2000")).toBeNull();
  const [recd] = usualColumns("ERA", uses);
  expect(recd && isNeeded("ERA", recd)).toBe(true);
});

const row = (DisplayFieldNum: number, Description: string, InternalName = "") => ({
  DisplayFieldNum,
  Description,
  InternalName,
  ItemOrder: DisplayFieldNum,
  ColumnWidth: 100,
  Category: "OrthoChart",
  PickList: "",
  DescriptionOverride: "",
});
const link = (OrthoChartTabNum: number, DisplayFieldNum: number) => ({
  OrthoChartTabNum,
  DisplayFieldNum,
  ItemOrder: DisplayFieldNum,
  ColumnWidthOverride: 0,
});
const made = (): Ortho =>
  orthoOf(
    [row(1, "Wire"), row(2, "Sign", "Signature"), row(3, "Old")] as never,
    [{ OrthoChartTabNum: 10 }, { OrthoChartTabNum: 11 }] as never,
    [link(10, 2), link(10, 1), link(11, 1), link(12, 3)] as never,
    ["Wire", "Gone"],
  );

test("the fields of the ortho chart: on several tabs, and deleted once no tab has them", () => {
  const ortho = made();
  expect(ortho.fields.map(({ Description }) => Description)).toEqual(["Wire", "Sign", "Old", "Gone", "Signature"]);
  expect(ortho.tabs[10]).toEqual([
    { field: 1, width: 0 },
    { field: 2, width: 0 },
  ]);
  expect(orthoBody(ortho, [10, 11])).toMatchObject({
    Fields: [{ DisplayFieldNum: 1 }, { DisplayFieldNum: 2, InternalName: "Signature" }],
    DeletedFields: [3],
    Tabs: [{ Columns: [{ Description: "Wire" }, { Description: "Sign" }] }, { Columns: [{ Description: "Wire" }] }],
  });
  expect(withField(ortho, 10, "Wire").fault).toMatch(/already displaying/);
  const known = withField(ortho, 11, "Gone").ortho;
  expect(known?.fields).toHaveLength(5);
  const fresh = withField(ortho, 11, "New").ortho as Ortho;
  expect(orthoBody(fresh, [10, 11]).Fields.at(-1)).toMatchObject({ Description: "New", ColumnWidth: 100 });
  expect(orthoBody(fresh, [10, 11]).Fields.at(-1)).not.toHaveProperty("DisplayFieldNum");
  const two = {
    ...ortho,
    fields: ortho.fields.map((one) => (one.key === 1 ? { ...one, InternalName: "Signature" } : one)),
  };
  expect(orthoFault(two)).toMatch(/Wire, Sign/);
  const [wire] = ortho.fields;
  if (!wire) throw new Error("no field");
  expect(fieldFault({ ...wire, Description: "Sign" }, false, ortho.fields)).toMatch(/already exists/);
  expect(fieldFault(wire, true, ortho.fields)).toMatch(/Pick list values/);
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const write = (button: RegExp, name: string, value: string) => {
  press(button);
  const field = screen.getByRole("textbox", { name });
  fireEvent.change(field, { target: { value } });
  fireEvent.keyDown(field, { key: "Enter" });
};

test("one more column, another heading, and back to the usual ones", async () => {
  const { last } = openAt("/setup/display-fields?view=LimitedCustomStatement");
  await screen.findByRole("heading", { name: "Fields Showing" });
  press("Charges");
  write(/^New Descript of Date/, "New Descript of Date", "Patient");
  await waitFor(() => expect(screen.queryByRole("textbox", { name: "New Descript of Date" })).toBeNull());
  press("Save");
  await screen.findByText(/cannot have duplicate/);
  await expectNoAxeFaults();
  write(/^New Descript of Date/, "New Descript of Date", "Day");
  await waitFor(() => expect(screen.queryByRole("textbox", { name: "New Descript of Date" })).toBeNull());
  press("Save");
  const name = "PUT /api/v1/displayfields/Categories/LimitedCustomStatement";
  await waitFor(() =>
    expect(last(name)?.body).toMatchObject({
      IsDefault: false,
      Items: [{ Description: "Day" }, { Description: "Who" }, { InternalName: "Credits" }, { InternalName: "Charges" }],
    }),
  );
  await waitFor(() => expect(screen.getByRole("button", { name: "Save" }).getAttribute("aria-disabled")).toBe("true"));
  press("Set to Default");
  press("Save");
  await waitFor(() => expect(last(name)?.body).toEqual({ IsDefault: true }));
});

test("two people at the ortho chart's fields: each keeps what they changed, and what both changed is named", () => {
  const base = made();
  const names = { 10: "Exam", 11: "Wires" };
  const wire = base.fields[0]?.key as number;
  const nameOn = ({ fields, tabs }: Ortho, tab: number) =>
    tabs[tab]?.map(({ field }) => fields.find(({ key }) => key === field)?.Description);
  const mine = withField(base, 11, "Mine").ortho as Ortho;
  // They took everything off the first tab, and stored a field of their own.
  const stored = { ...base.fields[0], key: 77, Description: "Theirs", InternalName: "" } as Ortho["fields"][number];
  const theirs: Ortho = {
    fields: [...base.fields.map((one) => (one.key === wire ? { ...one, ColumnWidth: 55 } : one)), stored],
    tabs: { ...base.tabs, 10: [{ field: 77, width: 0 }] },
  };
  const { ortho, both } = joinedOrtho(base, mine, theirs, names);
  expect(both).toEqual([]);
  expect(nameOn(ortho, 10)).toEqual(["Theirs"]);
  expect(nameOn(ortho, 11)).toEqual(nameOn(mine, 11));
  expect(ortho.fields.find(({ key }) => key === wire)?.ColumnWidth).toBe(55);
  // Joined once more with the same, nothing changes.
  expect(joinedOrtho(theirs, ortho, theirs, names)).toEqual({ ortho, both: [] });
  // Both on one tab: one's own stays, and it is said.
  const same = withField(theirs, 11, "Other").ortho as Ortho;
  const clash = joinedOrtho(base, mine, same, names);
  expect(clash.both).toEqual(["Wires"]);
  expect(nameOn(clash.ortho, 11)).toEqual(nameOn(mine, 11));
  // A field of the same name that they have stored is that one, and not a second.
  const stored2 = { ...stored, key: 78, Description: "Mine" };
  const twin = joinedOrtho(base, mine, { ...base, fields: [...base.fields, stored2] }, names).ortho;
  expect(twin.fields.filter(({ Description }) => Description === "Mine").map(({ key }) => key)).toEqual([78]);
  // One that they deleted, and that stands on a tab here, is made anew.
  const gone = { fields: base.fields.filter(({ key }) => key !== wire), tabs: { 10: [], 11: [] } };
  const kept = withField({ ...base, tabs: { ...base.tabs, 11: [] } }, 11, "Wire").ortho as Ortho;
  const again = joinedOrtho({ ...base, tabs: { ...base.tabs, 11: [] } }, kept, gone, names).ortho;
  expect(nameOn(again, 11)).toEqual(["Wire"]);
  expect(again.tabs[11]?.[0]?.field).toBeLessThan(0);
});

test("the ortho chart: a field's width on one tab, and one that patients use is asked about", async () => {
  const { last } = openAt("/setup/display-fields?view=OrthoChart");
  fireEvent.click(await screen.findByRole("button", { name: "What was done" }));
  fireEvent.change(await screen.findByLabelText(/^Column Width/), { target: { value: "300" } });
  await expectNoAxeFaults();
  const panel = screen.getByRole("complementary", { name: /Edit Ortho Display Field/ });
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await screen.findByText("300");
  press("What can be done with Wire up");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Take it away" }));
  fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "What can be done with Wire up" })).toBeNull());
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/orthocharttabs/SaveColumns")?.body).toMatchObject({
      DeletedFields: [7621],
      Tabs: [{ Columns: [{ Description: "What was done", ColumnWidthOverride: 300 }] }, {}],
    }),
  );
});

test("the tabs of the ortho chart: one always shows", async () => {
  const { last } = openAt("/setup/display-fields?view=OrthoChart");
  fireEvent.click(await screen.findByRole("button", { name: "Ortho Chart Tabs" }));
  fireEvent.click(await screen.findByRole("switch", { name: "Hidden: Visits" }));
  fireEvent.click(screen.getByRole("switch", { name: "Hidden: Records" }));
  const save = () => fireEvent.click(screen.getAllByRole("button", { name: "Save" }).at(-1) as HTMLElement);
  save();
  await screen.findByText("At least one tab must not be hidden.");
  fireEvent.click(screen.getByRole("switch", { name: "Hidden: Records" }));
  save();
  await waitFor(() =>
    expect(last("POST /api/v1/orthocharttabs/Replace")?.body).toMatchObject({
      Known: [7651, 7652, 7653],
      Items: [{ IsHidden: true }, { OrthoChartTabNum: 7652, IsHidden: false }, { IsHidden: true }],
    }),
  );
});

test("a line of a pick list goes up and down, and the cursor with it", () => {
  const text = "One\nTwo\nThree";
  const up = withLineMoved(text, 6, -1);
  expect(up).toEqual({ text: "Two\nOne\nThree", at: 2 });
  expect(withLineMoved(up.text, up.at, 1)).toEqual({ text, at: 6 });
  expect(withLineMoved(text, 1, -1)).toEqual({ text, at: 1 });
  expect(withLineMoved(text, text.length, 1)).toEqual({ text, at: text.length });
  // In the letters of the Windows app's lists, which are the same on all computers.
  expect(leastWidth("")).toBe(0);
  expect(leastWidth("Upper Wire")).toBeGreaterThan(leastWidth("Wire"));
});
