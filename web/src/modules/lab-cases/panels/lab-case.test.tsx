// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel as other pages open it: with a patient, with an appointment, or with one case.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type PanelInputs, useOpenPanel } from "../../../app/panels";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { type Asked, open } from "../testing";

giveSizes();
let inputs: PanelInputs["lab-case"];
// Another page that opens the panel, in the place of the list.
vi.mock("../LabCases", () => ({
  LabCases: function Other() {
    const openPanel = useOpenPanel();
    const isOpened = useRef(false);
    useEffect(() => {
      if (!isOpened.current) void openPanel("lab-case", inputs);
      isOpened.current = true;
    });
    return <h1>Another page</h1>;
  },
}));
beforeEach(() => {
  inputs = { PatNum: 912 };
});
afterEach(() => vi.unstubAllGlobals());

type Inside = ReturnType<typeof within>;
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const press = (name: string | RegExp, inside: Inside) => click(inside.getByRole("button", { name }));
/** Once something of it is there: until then another panel of the same name says that it is being read. */
const panel = async (name: string, shown: string | RegExp) => {
  await screen.findByRole("button", { name: shown });
  return within(screen.getByRole("complementary", { name }));
};
const body = (one: Asked | undefined) => one?.body;

test("a new one: the patient's provider and the time stand there, the lab is asked for, and nothing is stored before Save", async () => {
  const { of } = open("/lab-cases");
  const add = await panel("New Lab Case", "Save");
  expect(add.getByText("Demo, Ines")).toBeTruthy();
  await expectNoAxeFaults();
  await press("Save", add);
  expect(add.getByText("Please select a lab first.")).toBeTruthy();
  expect(of("POST /labcases/Save")).toHaveLength(0);
  await click(add.getByRole("combobox", { name: /^Lab/ }));
  expect(screen.queryByRole("option", { name: /Old Trial Lab/ })).toBeNull();
  await click(screen.getByRole("option", { name: /Example Lab/ }));
  await press("Save", add);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(body(of("POST /labcases/Save")[0])).toMatchObject({
    PatNum: 912,
    LaboratoryNum: 1,
    ProvNum: 1,
    AptNum: null,
    DateTimeCreated: "2026-12-31T09:08:00-08:00",
    Products: [],
  });
});

test("for an appointment: the cases that belong to no visit, of which several can be attached", async () => {
  inputs = { PatNum: 871, AptNum: 7003 };
  const { of } = open("/lab-cases");
  const choose = await panel("Select Lab Case", "Attach");
  expect(choose.getByRole("heading", { name: "Attached already" })).toBeTruthy();
  const box = choose.getByRole("checkbox", { name: /Sample Ceramics/ }) as HTMLInputElement;
  expect(box.checked).toBe(true);
  await expectNoAxeFaults();
  await click(box);
  await press("Attach", choose);
  expect(choose.getByText("Please select an item first.")).toBeTruthy();
  await click(box);
  await press("Attach", choose);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(body(of("POST /labcases/Attach")[0])).toEqual({ LabCaseNums: [6], AptNum: 7003 });
});

test("for a planned appointment it is attached as the planned one, and New begins one for it", async () => {
  inputs = { PatNum: 871, AptNum: 7007 };
  const { of } = open("/lab-cases");
  const choose = await panel("Select Lab Case", "Attach");
  expect(choose.getByText("For the planned appointment")).toBeTruthy();
  // The one that belongs to a scheduled visit isn't offered here.
  expect(choose.getAllByRole("checkbox")).toHaveLength(1);
  await press("New", choose);
  const add = await panel("New Lab Case", "Save");
  await click(add.getByRole("combobox", { name: /^Lab/ }));
  await click(screen.getByRole("option", { name: /Example Lab/ }));
  await press("Save", add);
  await waitFor(() => expect(of("POST /labcases/Save")).toHaveLength(1));
  expect(body(of("POST /labcases/Save")[0])).toMatchObject({ AptNum: null, PlannedAptNum: 7007 });
});

test("one that is there closes with Save, and has a page of its own", async () => {
  inputs = { LabCaseNum: 2 };
  const { of } = open("/lab-cases");
  const edit = await panel("Lab Case", "Save");
  fireEvent.change(edit.getByLabelText("Instructions"), { target: { value: "Mine" } });
  await press("Save", edit);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(body(of("POST /labcases/Save")[0])).toEqual({ LabCaseNum: 2, Instructions: "Mine", Products: [] });
  open("/lab-cases");
  await press("Open as page", await panel("Lab Case", "Save"));
  await waitFor(() => expect(location.pathname).toBe("/lab-cases/2"));
  expect(await screen.findByRole("region", { name: "Tracking" })).toBeTruthy();
});
