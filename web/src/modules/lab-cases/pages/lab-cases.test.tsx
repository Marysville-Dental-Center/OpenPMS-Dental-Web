// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages in the frame: the list with its steps, one case, the panel that other pages open, and the laboratories.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { colleague, open, refuse } from "../testing";

giveSizes();
afterEach(() => vi.unstubAllGlobals());

type Inside = ReturnType<typeof within>;
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const press = (name: string | RegExp, inside: Inside = screen as never) => click(inside.getByRole("button", { name }));
const rowOf = (patient: string) =>
  within(screen.getByRole("gridcell", { name: patient }).closest("[role=row]") as HTMLElement);
const panel = async (name: string | RegExp) => within(await screen.findByRole("complementary", { name }));
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const sent = (one: { body: unknown } | undefined) => one?.body;

test("the list: what is open, which case should be here, and when each is due", async () => {
  const { of } = open("/lab-cases");
  await screen.findByRole("grid", { name: "Lab cases" });
  const [asked] = of("GET /labcases/ByAppointment");
  expect(asked?.query.get("WithUnattached")).toBe("true");
  expect(asked?.query.get("WithCompleted")).toBe("false");
  // The one of no visit isn't hidden: it is counted.
  expect(screen.getByRole("radio", { name: "Without a visit 1" })).toBeTruthy();
  expect(screen.queryByRole("gridcell", { name: "Test, Gina" })).toBeNull();
  const late = rowOf("Specimen, Gina");
  expect(late.getByText("Not here")).toBeTruthy();
  await waitFor(() => expect(late.getByRole("gridcell", { name: "12/31/2026" })).toBeTruthy());
  await expectNoAxeFaults();
  await click(screen.getByRole("radio", { name: "All" }));
  expect(await screen.findByRole("gridcell", { name: "Test, Gina" })).toBeTruthy();
  expect(location.search).toBe("?view=all");
});

test("Received in one click: with the version of this moment, every product named, and Undo", async () => {
  const { of } = open("/lab-cases");
  await screen.findByRole("grid", { name: "Lab cases" });
  await press("Received", rowOf("Specimen, Gina"));
  await screen.findByText("Specimen, Gina: Received.");
  const [save] = of("POST /labcases/Save");
  expect(save?.headers.get("If-Match")).toBe('"c1"');
  expect(save?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(sent(save)).toEqual({ LabCaseNum: 2, DateTimeRecd: "2026-12-31T09:08:00-08:00", Products: [] });
  await waitFor(() => expect(rowOf("Specimen, Gina").queryByText("Not here")).toBeNull());
  await press("Undo");
  await screen.findByText("Specimen, Gina: taken back.");
  expect(sent(of("POST /labcases/Save")[1])).toMatchObject({ LabCaseNum: 2, DateTimeRecd: null });
});

test("on an upright tablet the steps stand beside the patient", async () => {
  const heads = () => screen.getAllByRole("columnheader").map((one) => one.textContent);
  open("/lab-cases");
  await screen.findByRole("grid", { name: "Lab cases" });
  expect(heads().slice(0, 4)).toEqual(["Appt Date Time", "Patient", "Procedures", "Due"]);
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  open("/lab-cases");
  await screen.findByRole("grid", { name: "Lab cases" });
  expect(heads().slice(0, 4)).toEqual(["Appt Date Time", "Patient", "Status", "Next step"]);
});

test("a step that somebody else has marked already isn't written over", async () => {
  const { of } = open("/lab-cases", {
    instead: ({ name }) =>
      name === "GET /labcases/2/Edit"
        ? { LabCase: { LabCaseNum: 2, DateTimeRecd: "2026-12-31T08:00:00-08:00", Products: [], ETag: '"x"' } }
        : undefined,
  });
  await screen.findByRole("grid", { name: "Lab cases" });
  await press("Received", rowOf("Specimen, Gina"));
  await screen.findByText(/somebody else has marked this already/);
  expect(of("POST /labcases/Save")).toHaveLength(0);
});

test("Print puts the list on paper as it stands, without the buttons, once the audit trail has a line", async () => {
  const printed = vi.fn();
  vi.stubGlobal("print", printed);
  const { of } = open("/lab-cases");
  await screen.findByRole("grid", { name: "Lab cases" });
  await press("Print");
  await waitFor(() => expect(printed).toHaveBeenCalledTimes(1));
  expect(sent(of("POST /audit/trail/Printing")[0])).toEqual({ Kind: "LabCases", Action: "Previewed" });
  expect(document.querySelectorAll("[data-paper] tbody tr")).toHaveLength(4);
  const heads = [...document.querySelectorAll("[data-paper] th")].map((one) => one.textContent);
  expect(heads).toContain("Patient");
  expect(heads).not.toContain("Next step");
  act(() => void window.dispatchEvent(new Event("afterprint")));
  expect(document.querySelector("[data-paper]")).toBeNull();
});

test("one case: a step with Now, the due date by turnaround, Detach, and only that is saved", async () => {
  const { of } = open("/lab-cases/1");
  const tracking = within(await screen.findByRole("region", { name: "Tracking" }));
  expect(tracking.getByText("One day before the visit. It came in time.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Ines Demo" }).getAttribute("href")).toBe("/patients/912");
  await expectNoAxeFaults();
  await press("Now for Quality Checked", tracking);
  expect(tracking.getByRole("button", { name: "12/31/2026 9:08 AM" })).toBeTruthy();
  const turnaround = (await tracking.findByLabelText("Set Due Date")) as HTMLSelectElement;
  type(turnaround, [...turnaround.options].find((one) => one.text === "Sample crown, 7")?.value ?? "");
  await waitFor(() => expect((tracking.getByLabelText("Date Due") as HTMLInputElement).value).toBe("01/11/2027"));
  await press("Detach Planned Appt");
  await press("Save");
  await screen.findByText("The lab case is saved.");
  const [save] = of("POST /labcases/Save");
  expect(sent(save)).toEqual({
    LabCaseNum: 1,
    DateTimeChecked: "2026-12-31T09:08:00-08:00",
    DateTimeDue: "2027-01-11T17:00:00-08:00",
    PlannedAptNum: null,
    Products: [{ LabCaseProductNum: expect.any(Number) }],
  });
  // The next save goes with the new version.
  await press("Detach Appointment");
  await press("Save");
  await waitFor(() => expect(of("POST /labcases/Save")).toHaveLength(2));
  expect(of("POST /labcases/Save")[1]?.headers.get("If-Match")).toBe('"c2"');
});

test("a new product begins with the teeth of the visit, and From Procedures brings them back", async () => {
  const Items = [
    { ProcNum: 1, ToothNum: "14", ProcStatus: "TP" },
    { ProcNum: 2, ToothRange: "8,9,10", ProcStatus: "C" },
    { ProcNum: 3, ToothNum: "3", ProcStatus: "D" },
  ];
  const { of } = open("/lab-cases/1", {
    instead: ({ name }) => (name === "GET /procedurelogs" ? { Items, Offset: 0, Limit: 1000 } : undefined),
  });
  await press("Add product", within(await screen.findByRole("region", { name: "Products" })));
  const teeth = screen.getByLabelText("Teeth") as HTMLInputElement;
  await waitFor(() => expect(teeth.value).toBe("8-10,14"));
  expect(of("GET /procedurelogs")[0]?.query.get("AptNum")).toBe("7001");
  type(teeth, "14");
  await press("From Procedures");
  expect(teeth.value).toBe("8-10,14");
});

test("where the visit has no teeth, From Procedures says so, and what was typed stays", async () => {
  open("/lab-cases/1", { instead: ({ name }) => (name === "GET /procedurelogs" ? { Items: [] } : undefined) });
  await press("Add product", within(await screen.findByRole("region", { name: "Products" })));
  const teeth = screen.getByLabelText("Teeth") as HTMLInputElement;
  type(teeth, "30");
  await press("From Procedures");
  expect(await screen.findByText("The lab case's appointment has no procedures with teeth.")).toBeTruthy();
  expect(teeth.value).toBe("30");
});

test("a product that was added isn't added again by the next save", async () => {
  const { of } = open("/lab-cases/1");
  await press("Add product", within(await screen.findByRole("region", { name: "Products" })));
  await press("Take over");
  expect(screen.getByText("Enter the material, shade, teeth or notes of the product.")).toBeTruthy();
  type(screen.getByLabelText("Material"), "Made-up metal");
  await press("Take over");
  await press("Save");
  await waitFor(() => expect(of("POST /labcases/Save")).toHaveLength(1));
  expect(of("POST /labcases/Save")[0]?.body.Products[1]).toMatchObject({ Material: "Made-up metal" });
  await screen.findByText("The lab case is saved.");
  type(screen.getByLabelText("Invoice Number"), "MU-1");
  await press("Save");
  await waitFor(() => expect(of("POST /labcases/Save")).toHaveLength(2));
  expect(of("POST /labcases/Save")[1]?.body.Products).toEqual([
    { LabCaseProductNum: expect.any(Number) },
    { LabCaseProductNum: expect.any(Number) },
  ]);
});

test("somebody else changed it: what one typed stays, and a person saves again", async () => {
  let count = 0;
  const { of } = open("/lab-cases/2", {
    instead: ({ name }) => {
      if (name !== "POST /labcases/Save" || count++ > 0) return undefined;
      throw refuse(412, "precondition_failed");
    },
  });
  await screen.findByRole("region", { name: "Order" });
  type(screen.getByLabelText("Instructions"), "Mine");
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Someone else changed this just now");
  expect((screen.getByLabelText("Instructions") as HTMLTextAreaElement).value).toBe("Mine");
  await press("Save");
  await screen.findByText("The lab case is saved.");
  expect(of("POST /labcases/Save")).toHaveLength(2);
});

test("a case that was read again while one typed is saved with the version over which one began", async () => {
  const { of } = open("/lab-cases/2");
  await screen.findByRole("region", { name: "Order" });
  const { LabCase } = await (await fetch("/api/v1/labcases/2/Edit", {})).json();
  type(screen.getByLabelText("Instructions"), "Mine");
  const headers = { "If-Match": LabCase.ETag };
  const Products = LabCase.Products.map(({ LabCaseProductNum }: { LabCaseProductNum: number }) => ({
    LabCaseProductNum,
  }));
  const body = JSON.stringify({ LabCaseNum: 2, Instructions: "Theirs", Products });
  expect((await fetch("/api/v1/labcases/Save", { method: "POST", headers, body })).ok).toBe(true);
  const reads = of("GET /labcases/2/Edit").length;
  colleague("labcase.updated", LabCase.PatNum);
  await waitFor(() => expect(of("GET /labcases/2/Edit").length).toBeGreaterThan(reads));
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Someone else changed the same thing just now");
  expect(of("POST /labcases/Save")[1]?.headers.get("If-Match")).toBe(LabCase.ETag);
  expect((screen.getByLabelText("Instructions") as HTMLTextAreaElement).value).toBe("Mine");
  await press("Save");
  await screen.findByText("The lab case is saved.");
});

test("Delete: refused beforehand with a slip, asked about without one", async () => {
  const { of } = open("/lab-cases/4");
  await screen.findByRole("region", { name: "Order" });
  await press("More for this lab case");
  expect(screen.getByRole("menuitem", { name: /Delete/ }).textContent).toContain("lab slip is still attached");
  const other = open("/lab-cases/3");
  await screen.findByRole("region", { name: "Order" });
  await press("More for this lab case");
  await click(screen.getByRole("menuitem", { name: /Delete/ }));
  await press("Delete", within(await screen.findByRole("dialog", { name: "Delete Lab Case?" })));
  await screen.findByRole("grid", { name: "Lab cases" });
  expect(other.of("DELETE /labcases/3")[0]?.headers.get("If-Match")).toBe('"c1"');
  expect(of("DELETE /labcases/4")).toHaveLength(0);
});

test("without the patient, or without a permission, one can only look", async () => {
  open("/lab-cases/2", { has: ["Setup"] });
  expect(await screen.findByText(/You need the permission/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  open("/lab-cases/99");
  expect(await screen.findByText("Lab case no longer exists.")).toBeTruthy();
});

test("the laboratories: a service is added with its days, and the whole goes back", async () => {
  const { of } = open("/lists/laboratories");
  await screen.findByRole("grid", { name: "Laboratories" });
  fireEvent.doubleClick(screen.getByRole("gridcell", { name: "Example Lab" }));
  const edit = await panel("Edit Laboratory");
  await press("Add", edit);
  await press("Save", edit);
  expect(edit.getByText("Actual Days cannot be zero.")).toBeTruthy();
  type(edit.getAllByLabelText("Service Description").at(-1) as HTMLElement, "Made-up repair");
  type(edit.getAllByLabelText("Actual Days").at(-1) as HTMLElement, "2");
  await expectNoAxeFaults();
  await press("Save", edit);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  const [save] = of("POST /laboratories/Save");
  expect(save?.headers.get("If-Match")).toBe('"l1"');
  expect(save?.body).toEqual({
    LaboratoryNum: 1,
    Turnarounds: [
      { LabTurnaroundNum: 1, Description: "Sample crown", DaysPublished: 5, DaysActual: 7 },
      { LabTurnaroundNum: 2, Description: "Made-up night guard", DaysPublished: 0, DaysActual: 3 },
      { Description: "Made-up repair", DaysPublished: 0, DaysActual: 2 },
    ],
  });
});

test("a step whose answer was lost is the very same save when one presses again, and is done once", async () => {
  let isFirst = true;
  const { of } = open("/lab-cases", {
    instead: ({ name }) => {
      if (name !== "POST /labcases/Save" || !isFirst) return undefined;
      isFirst = false;
      throw refuse(409, "idempotency_in_progress");
    },
  });
  await screen.findByRole("grid", { name: "Lab cases" });
  await press("Received", rowOf("Specimen, Gina"));
  await waitFor(() => expect(of("POST /labcases/Save")).toHaveLength(1));
  // A later minute: it would have another time.
  vi.setSystemTime(new Date("2026-12-31T09:12:00-08:00"));
  await waitFor(() =>
    expect(rowOf("Specimen, Gina").getByRole("button", { name: "Received" }).getAttribute("aria-busy")).not.toBe(
      "true",
    ),
  );
  await press("Received", rowOf("Specimen, Gina"));
  await screen.findByText("Specimen, Gina: Received.");
  const [first, second] = of("POST /labcases/Save");
  expect(second?.body).toEqual(first?.body);
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
});

test("a step brings the list with it: nothing is read for it", async () => {
  const { of } = open("/lab-cases");
  await screen.findByRole("grid", { name: "Lab cases" });
  const before = of("GET /labcases/ByAppointment").length;
  await press("Received", rowOf("Specimen, Gina"));
  await screen.findByText("Specimen, Gina: Received.");
  expect(of("POST /labcases/Save")[0]?.headers.get("Openpms-Screen")).toMatch(/^listLabCasesShown/);
  expect(rowOf("Specimen, Gina").queryByText("Not here")).toBeNull();
  expect(of("GET /labcases/ByAppointment")).toHaveLength(before);
});

test("New Slip: what was typed is saved first, then it opens filled for the case; one that is there opens as it is stored", async () => {
  const { of } = open("/lab-cases/2");
  type(await screen.findByLabelText("Instructions"), "Made-up words");
  // Once it is known that its patient may be opened.
  await screen.findByRole("button", { name: "More for this lab case" });
  await press("More for this lab case");
  await click(await screen.findByRole("menuitem", { name: /^New Slip/ }));
  await waitFor(() => expect(location.pathname).toBe("/forms/0"));
  expect(of("POST /labcases/Save")).toHaveLength(1);
  const search = new URLSearchParams(location.search);
  expect(search.get("PatNum")).toBe("871");
  expect(search.get("LabCaseNum")).toBe("2");
  expect(search.has("BuiltIn")).not.toBe(search.has("SheetDefNum"));
  open("/lab-cases/4");
  await screen.findByRole("button", { name: "More for this lab case" });
  await press("More for this lab case");
  await click(await screen.findByRole("menuitem", { name: /^Edit Slip/ }));
  await waitFor(() => expect(location.pathname).toBe("/forms/9201"));
  expect(location.search).toBe("?PatNum=655");
});

test("a server that says in the list when a case is due isn't asked for it once more", async () => {
  const row = { LabCaseNum: 2, PatNum: 871, LName: "Specimen", FName: "Gina", AptNum: null, DateTimeDue: null };
  const late = { ...row, LabCaseNum: 3, LName: "Model", FName: "Carla", DateTimeDue: "2027-01-08T12:00:00-08:00" };
  const { of } = open("/lab-cases?view=none", {
    instead: ({ name }) =>
      name === "GET /labcases/ByAppointment" ? { Items: [row, late], Next: null, Covers: { PatNums: [] } } : undefined,
  });
  await screen.findByRole("grid", { name: "Lab cases" });
  expect(rowOf("Model, Carla").getByRole("gridcell", { name: "01/08/2027" })).toBeTruthy();
  expect(of("GET /labcases")).toHaveLength(0);
});
