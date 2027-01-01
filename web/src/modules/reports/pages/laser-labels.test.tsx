// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { labelPeople } from "../made-up/own-lists.mjs";
import { type Answers, type Asked, serve } from "../testing";

giveSizes();

let asked: Asked[];
let answers: Answers;
const people = "POST /patients/ForLabels";
const sent = (name: string) => asked.filter((one) => one.name === name).map(({ body }) => body);
const carrier = (CarrierNum: number, CarrierName: string) => ({
  CarrierNum,
  CarrierName,
  Address: `${CarrierNum} Plan Road`,
  Address2: "",
  City: "Sampletown",
  State: "OR",
  Zip: "97000",
});

beforeEach(() => {
  cleanup();
  answers = { [people]: () => ({ Items: labelPeople, HasMore: false }) };
  asked = serve(
    () => [{ PermType: "Reports" }],
    () => answers,
    { Carriers: [carrier(1, "Sample Insurance"), carrier(2, "Example Dental Plan"), carrier(3, "Trial Benefits")] },
  );
});

const start = async (address: string) => {
  history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: "Laser Labels" });
};
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** What is missing, below the choices. */
const says = (words: string) =>
  waitFor(() => expect(screen.getAllByRole("status").some(({ textContent }) => textContent === words)).toBe(true));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("patients from one name to another, and the paper begins at the first label that is left", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  await start("/reports/labels");
  await says("Enter the name to end with.");
  type("Start Name (L, F)", "Demo");
  type("End Name (L, F)", "Stencil, Dan");
  expect(await screen.findByText("Ada Mockup")).toBeTruthy();
  expect(sent(people)).toEqual([
    { PatStatuses: ["Patient"], NameFrom: "Demo", NameTo: "Stencil, Dan", ByFamily: true, Offset: 0, Limit: 1000 },
  ]);
  expect(location.search).toBe("");
  press("Label 5");
  expect(await screen.findByRole("button", { name: "Label 5: Ada Mockup" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Label 4, stays free" })).toBeTruthy();
  expect(screen.getByText("3 labels, 1 sheet")).toBeTruthy();
  await expectNoAxeFaults();
  await act(async () => press("Print"));
  await waitFor(() => expect(print).toHaveBeenCalled());
  expect(sent("POST /audit/trail/Printing")).toEqual([{ Kind: "LaserLabels", Action: "Previewed" }]);
  const lines = [...document.querySelectorAll("[data-paper] text")].slice(0, 3);
  expect(lines.map((line) => line.textContent)).toEqual(["Ada Mockup", "66 Sample Street", "Sampletown, OR   97000"]);
  // Its place begins 1.75 inches below the edge, and the letters stand on a line below that.
  const baseline = Number(lines[0]?.getAttribute("y"));
  expect(baseline).toBeGreaterThan(175);
  expect(baseline).toBeLessThan(195);
  act(() => void window.dispatchEvent(new Event("afterprint")));
});

test("without a status nothing is asked", async () => {
  await start("/reports/labels?tab=birthdays");
  expect(screen.getByLabelText<HTMLInputElement>("From").value).toBe("02/01");
  fireEvent.click(screen.getByRole("switch", { name: "Only Active Patients" }));
  await says("At least one patient status must be selected.");
  fireEvent.click(screen.getByLabelText("Inactive"));
  await screen.findByText("Ada Mockup");
  expect(sent(people)).toEqual([
    { PatStatuses: ["Inactive"], BirthdayFrom: "02-01", BirthdayTo: "02-29", Offset: 0, Limit: 1000 },
  ]);
  type("To", "1/5");
  await says("To date cannot be before From date.");
});

test("insurance companies: one several times, or from one to another", async () => {
  await start("/reports/labels?tab=insurance");
  const choose = async (label: string, name: RegExp) => {
    fireEvent.click(await screen.findByLabelText(label));
    fireEvent.click(await screen.findByRole("option", { name }));
  };
  await choose("Name", /Example Dental Plan/);
  type("Label Count", "3");
  expect(await screen.findByText("3 labels, 1 sheet")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Range of Companies" }));
  await choose("End Name", /Sample Insurance/);
  expect(await screen.findByText("2 labels, 1 sheet")).toBeTruthy();
  await expectNoAxeFaults();
});

test("labels that one types, and a second sheet", async () => {
  await start("/reports/labels?tab=custom");
  press("Add");
  expect(await screen.findByText("Enter a name or an address.")).toBeTruthy();
  type("Name", "Front desk");
  type("Label Count", "31");
  press("Add");
  expect(await screen.findByText("Sheet 1 of 2")).toBeTruthy();
  press("Next sheet");
  expect(within(screen.getByRole("list", { name: "The sheet" })).getAllByText("Front desk")).toHaveLength(1);
  press("Remove Front desk");
  expect(await screen.findByText("0 labels, 0 sheets")).toBeTruthy();
});
