// SPDX-License-Identifier: AGPL-3.0-or-later
// Medical Labs in the frame: orders with their results, Lab Order Edit, images, and the reports of a laboratory.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { colleague, open, refuse, savedByColleague } from "../testing";
import { bodyOf } from "../useOrder";

giveSizes();
afterEach(() => vi.unstubAllGlobals());

type Inside = ReturnType<typeof within>;
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const press = (name: string | RegExp, inside: Inside = screen as never) => click(inside.getByRole("button", { name }));
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const panel = async (name: string | RegExp) => within(await screen.findByRole("complementary", { name }));
const dialog = async (name: string | RegExp) => within(await screen.findByRole("dialog", { name }));
const textIn = (field: HTMLElement) => (field as HTMLInputElement).value;
const cell = (name: string | RegExp) => screen.findByRole("gridcell", { name });
const openRow = async (name: string | RegExp) => {
  const found = await cell(name);
  await act(async () => void fireEvent.doubleClick(found));
};
/** Lab Order Edit, once the order has been read. */
const openOrder = async (test: string) => {
  await openRow(test);
  await screen.findByLabelText("Test Performed");
  return panel("Lab Order");
};
const openReport = async (tests: RegExp) => {
  open("/patients/912/labs?view=reports");
  await openRow(tests);
  await screen.findByRole("button", { name: "More for this lab" });
  return panel("Medical Lab");
};

test("the chart is opened first; the results of the newest order stand below, and what is out of range says so", async () => {
  const { asked } = open("/patients/912/labs");
  const results = within(await screen.findByRole("table", { name: "Results of Sample blood count" }));
  const names = asked.map((one) => one.name);
  expect(names.indexOf("GET /chartmodules/912")).toBeGreaterThan(-1);
  expect(names.indexOf("GET /chartmodules/912")).toBeLessThan(names.indexOf("GET /ehrlabs"));
  const high = within(results.getByRole("rowheader", { name: "Sample value B" }).closest("tr") as HTMLElement);
  expect(high.getByText("High")).toBeTruthy();
  expect(high.getByText("11.8").className).toContain("outside");
  expect(results.getByText("13.9").className).not.toContain("outside");
  expect(results.getByText("A little above, look again in 3 months")).toBeTruthy();
  expect(
    screen.getByText(/Collected 11\/12\/2026 11:30 AM · reported 11\/14\/2026 4:05 PM · Sample Medical/),
  ).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Lab Orders 4" })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Lab Reports 2" })).toBeTruthy();
  await expectNoAxeFaults();
});

test("another order, one that waits, and results of 2011 that are only to read", async () => {
  open("/patients/912/labs");
  await click(await cell("Sample clotting test"));
  fireEvent.click(await cell("Sample clotting test"), { detail: 1 });
  expect(await screen.findByText("No results have come in yet.")).toBeTruthy();
  fireEvent.click(await cell("Sample fats of 2011"), { detail: 1 });
  const results = within(await screen.findByRole("table", { name: "Results of Sample fats of 2011" }));
  expect(results.getByText("Low")).toBeTruthy();
  expect(screen.getByText(/only to read/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
});

test("Edit: only what is changed goes, with the version, and every result keeps its place", async () => {
  const { of } = open("/patients/912/labs");
  const edit = await openOrder("Sample blood count");
  type(edit.getByLabelText("Test Performed"), "Sample count, corrected");
  await press("Sample value B", edit);
  const result = await panel("Lab Result");
  type(result.getByLabelText("Value"), "x");
  await press("Take over", result);
  expect(result.getByText("Please fix data entry errors first.")).toBeTruthy();
  type(result.getByLabelText("Value"), "11.2");
  type(result.getByLabelText("Add Note"), "Typed | twice");
  await press("Take over", result);
  const again = await panel("Lab Order");
  expect(again.getByText("11.2")).toBeTruthy();
  await press("Save", again);
  await waitFor(() => expect(of("POST /ehrlabs/Save")).toHaveLength(1));
  const [save] = of("POST /ehrlabs/Save");
  expect(save?.headers.get("If-Match")).toBe('"o1"');
  expect(save?.headers.get("Idempotency-Key")).toBeTruthy();
  const { Results, UsiText, Notes } = save?.body ?? {};
  expect(UsiText).toBe("Sample count, corrected");
  expect(Notes).toEqual([{ EhrLabNoteNum: 890 }]);
  expect(Results).toHaveLength(4);
  expect(Results[0]).toEqual({ EhrLabResultNum: expect.any(Number), Notes: [] });
  expect(Results[1]).toEqual({
    EhrLabResultNum: expect.any(Number),
    ObservationValueNumeric: 11.2,
    Notes: [{ EhrLabNoteNum: expect.any(Number) }, { Comments: "Typed  twice" }],
  });
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(await screen.findByRole("table", { name: /Results of/ })).toBeTruthy();
});

test("a new order gets the next number, or needs one of its own", async () => {
  const { of } = open("/patients/912/labs");
  await cell("Sample blood count");
  await press("Add");
  await screen.findByLabelText("Test Performed");
  const edit = await panel("New Lab Order");
  type(edit.getByLabelText("Test Performed"), "Sample new test");
  await click(edit.getByLabelText("Give it the next order number"));
  await press("Save", edit);
  await edit.findByText("Order must have valid placer or filler order number with universal ID.");
  expect(of("POST /ehrlabs/Save")).toHaveLength(0);
  await click(edit.getByLabelText("Give it the next order number"));
  await expectNoAxeFaults();
  await press("Save", edit);
  await waitFor(() => expect(of("POST /ehrlabs/Save")).toHaveLength(1));
  expect(of("POST /ehrlabs/Save")[0]?.body).toEqual({
    PatNum: 912,
    IsNewOrder: true,
    AutoOrderNumber: true,
    UsiText: "Sample new test",
    Notes: [],
    Results: [],
    CopyTos: [],
    ClinicalInfos: [],
    Specimens: [],
  });
});

test("somebody else was faster: what one typed stays, and a person saves again", async () => {
  let count = 0;
  const { of } = open("/patients/912/labs", {
    instead: ({ name }) => {
      if (name !== "POST /ehrlabs/Save" || count++ > 0) return undefined;
      throw refuse(412, "precondition_failed");
    },
  });
  const edit = await openOrder("Sample blood count");
  type(edit.getByLabelText("Test Performed"), "Mine");
  await press("Save", edit);
  await edit.findByText(/Someone else changed this just now/);
  expect(textIn(edit.getByLabelText("Test Performed"))).toBe("Mine");
  expect(of("POST /ehrlabs/Save")).toHaveLength(1);
  await press("Save", edit);
  await waitFor(() => expect(of("POST /ehrlabs/Save")).toHaveLength(2));
});

test("an order that was read again while one typed isn't saved over theirs without a word", async () => {
  const { of } = open("/patients/912/labs");
  const edit = await openOrder("Sample blood count");
  type(edit.getByLabelText("Test Performed"), "Mine");
  const order = await (await fetch("/api/v1/ehrlabs/1/Whole", {})).json();
  const theirs = {
    order: { RelevantClinicalInfo: "Theirs" },
    notes: [],
    results: new Map(),
    added: [],
    deleted: new Set(),
  };
  const body = bodyOf(order, theirs as never, { PatNum: 912, isAuto: false });
  await savedByColleague("/ehrlabs/1/Whole", "/ehrlabs/Save", body, "POST");
  const reads = of("GET /ehrlabs/1/Whole").length;
  colleague("ehrlab.updated");
  await waitFor(() => expect(of("GET /ehrlabs/1/Whole").length).toBeGreaterThan(reads));
  await edit.findByText(/Someone else has changed this order meanwhile/);
  const before = of("POST /ehrlabs/Save").length;
  await press("Save", edit);
  await edit.findByText(/Not saved yet/);
  expect(of("POST /ehrlabs/Save")).toHaveLength(before);
  await press("Save", edit);
  await waitFor(() => expect(of("POST /ehrlabs/Save")).toHaveLength(before + 1));
});

test("images that a colleague has attached meanwhile stay, as the list is saved whole", async () => {
  let rows = [{ EhrLabImageNum: 1, EhrLabNum: 1, DocNum: 5021 }];
  const image = (DocNum: number) => ({ DocNum, DocCategory: 135, Description: `Photo ${DocNum}`, DateCreated: null });
  const { of } = open("/patients/912/labs", {
    instead: ({ name }) => {
      if (name === "GET /documents") return { Items: [5021, 5022, 5023].map(image) };
      if (name === "POST /ehrlabs/1/Images") return { EhrLabNum: 1, IsWaiting: false, DocNums: [] };
      return name === "GET /ehrlabimages" ? { Items: rows } : undefined;
    },
  });
  await cell("Sample blood count");
  await click(await screen.findByRole("button", { name: "Images 1" }));
  const images = await panel("Lab Images");
  await click(await images.findByLabelText(/Photo 5022/));
  rows = [...rows, { EhrLabImageNum: 2, EhrLabNum: 1, DocNum: 5023 }];
  await press("Save", images);
  await waitFor(() => expect(of("POST /ehrlabs/1/Images")).toHaveLength(1));
  expect(of("POST /ehrlabs/1/Images")[0]?.body).toEqual({
    ...{ IsWaiting: false, DocNums: [5021, 5023, 5022] },
    ...{ IsWaitingOld: false, DocNumsOld: [5021, 5023] },
  });
});

test("images attached between the read and the save: the server says so, and mine goes over theirs by itself", async () => {
  let rows = [{ EhrLabImageNum: 1, EhrLabNum: 1, DocNum: 5021 }];
  let isFirst = true;
  const image = (DocNum: number) => ({ DocNum, DocCategory: 135, Description: `Photo ${DocNum}`, DateCreated: null });
  const answers = { isOlder: false };
  const look = async () => {
    const { of } = open("/patients/912/labs", {
      instead: ({ name, body }) => {
        if (name === "GET /documents") return { Items: [5021, 5022, 5023].map(image) };
        if (name === "GET /ehrlabimages") return { Items: rows };
        if (name !== "POST /ehrlabs/1/Images") return undefined;
        if (answers.isOlder && "DocNumsOld" in body) {
          const errors = ["DocNumsOld", "IsWaitingOld"].map((field) => ({ field, code: "not_allowed" }));
          throw refuse(400, "validation_failed", "The request is not valid", errors);
        }
        if (!answers.isOlder && isFirst) {
          isFirst = false;
          rows = [...rows, { EhrLabImageNum: 2, EhrLabNum: 1, DocNum: 5023 }];
          throw refuse(409, "changed_elsewhere", "Changed");
        }
        return { EhrLabNum: 1, IsWaiting: false, DocNums: [] };
      },
    });
    await cell("Sample blood count");
    await click(await screen.findByRole("button", { name: /^Images \d/ }));
    const images = await panel("Lab Images");
    await click(await images.findByLabelText(/Photo 5022/));
    await press("Save", images);
    await waitFor(() => expect(of("POST /ehrlabs/1/Images")).toHaveLength(2));
    return of("POST /ehrlabs/1/Images")[1]?.body;
  };
  expect(await look()).toMatchObject({ DocNums: [5021, 5023, 5022], DocNumsOld: [5021, 5023] });
  // 1.0.0 refuses these members: then it goes without them, as before.
  answers.isOlder = true;
  expect(await look()).toEqual({ IsWaiting: false, DocNums: [5021, 5023, 5022] });
});

test("a number that another order has is refused in the old window's words", async () => {
  open("/patients/912/labs");
  const edit = await openOrder("Sample clotting test");
  await press("Show Numbers and Codes", edit);
  const number = within(edit.getByRole("region", { name: "Placer Order Number" }));
  type(number.getByLabelText("ID"), "1003");
  await press("Save", edit);
  expect(await edit.findByText(/Another lab order already has this order number/)).toBeTruthy();
});

test("decision support is asked before a result is saved, and one can go back", async () => {
  const { of } = open("/patients/912/labs", {
    instead: ({ name }) => {
      if (name === "GET /cdspermissions") return { Items: [{ ShowCDS: true, LabTestCDS: true }] };
      if (name !== "POST /ehrtriggers/Match") return undefined;
      const EhrTrigger = { EhrTriggerNum: 1, Instructions: "Made-up advice", Bibliography: "" };
      return { Items: [{ Rules: [{ EhrTrigger, InterventionMessage: "Made-up rule" }] }] };
    },
  });
  const edit = await openOrder("Sample blood count");
  await press("Add Result", edit);
  const result = await panel("New Lab Result");
  type(result.getByLabelText("Test Performed"), "Sample value E");
  await press("Take over", result);
  const again = await panel("Lab Order");
  await press("Save", again);
  const question = await dialog("Decision support");
  expect(question.getByText("Made-up advice")).toBeTruthy();
  await press("Go back", question);
  expect(of("POST /ehrlabs/Save")).toHaveLength(0);
  expect(of("POST /ehrtriggers/Match")[0]?.body.Items).toHaveLength(1);
  await press("Save", again);
  await press("Save", await dialog("Decision support"));
  await waitFor(() => expect(of("POST /ehrlabs/Save")).toHaveLength(1));
});

test("the parent of an order is only to read, and Delete is asked about", async () => {
  const { of } = open("/patients/912/labs");
  const edit = await openOrder("Sample sugar test");
  await press("More for this order", edit);
  await click(screen.getByRole("menuitem", { name: "View Parent" }));
  const parent = await panel("Parent Lab Order");
  await waitFor(() => expect(textIn(screen.getByLabelText("Test Performed"))).toBe("Sample blood count"));
  expect(parent.queryByRole("button", { name: "Save" })).toBeNull();
  await press("Back", await panel("Parent Lab Order"));
  await press("More for this order", await panel("Lab Order"));
  await click(screen.getByRole("menuitem", { name: "Delete" }));
  await press("Delete", await dialog("Delete this lab order?"));
  await waitFor(() => expect(of("DELETE /ehrlabs/3")[0]?.headers.get("If-Match")).toBe('"o1"'));
});

test("images: attached or waiting, but not both", async () => {
  const { of } = open("/patients/912/labs", {
    instead: ({ name }) =>
      name === "GET /documents"
        ? {
            Items: [
              {
                DocNum: 5021,
                DocCategory: 135,
                Description: "Made-up photo",
                DateCreated: "2026-11-12T10:00:00-08:00",
              },
            ],
          }
        : undefined,
  });
  await cell("Sample blood count");
  await click(await screen.findByRole("button", { name: "Images 1" }));
  await screen.findByLabelText("11/12/2026 · Made-up photos · Made-up photo");
  // A DICOM X-ray belongs to them too.
  expect(of("GET /documents").some(({ query }) => query.get("Extensions")?.split(",").includes("dcm"))).toBe(true);
  const images = await panel("Lab Images");
  await click(images.getByLabelText("Waiting for Images"));
  await press("Save", images);
  await images.findByText(/only allowed if there are no images currently attached/);
  await click(images.getByLabelText("11/12/2026 · Made-up photos · Made-up photo"));
  await press("Save", images);
  await waitFor(() => expect(of("POST /ehrlabs/1/Images")[0]?.body).toMatchObject({ IsWaiting: true, DocNums: [] }));
  expect(await screen.findByRole("button", { name: "Waiting for Images" })).toBeTruthy();
});

test("a report: its results by test, its laboratories, the history of a result and the message", async () => {
  const report = await openReport(/Sample blood count, Sample sugar test/);
  const results = within(report.getByRole("table", { name: "Results" }));
  expect(results.getByText("Alert High")).toBeTruthy();
  expect(results.queryByText("Sample value never done")).toBeNull();
  expect(report.getByText("Trial Laboratory")).toBeTruthy();
  expect(report.getByText("Made-up remark of the laboratory.")).toBeTruthy();
  await expectNoAxeFaults();
  await press("More for Sample value B", report);
  await click(screen.getByRole("menuitem", { name: "Result History" }));
  const history = await panel("Result History");
  expect(await history.findByText("16.9 g/dL")).toBeTruthy();
  await press("Back", history);
  const again = await panel("Medical Lab");
  await press("More for this lab", again);
  await click(screen.getByRole("menuitem", { name: "Show HL7" }));
  expect(await (await panel("Show HL7")).findByText(/MSH\|/)).toBeTruthy();
});

test("a report whose message names somebody else says so, and can be moved", async () => {
  const report = await openReport(/^Sample clotting test$/);
  expect(report.getByRole("alert").textContent).toContain("It has another birth date than this chart.");
  await press("More for this lab", report);
  await click(screen.getByRole("menuitem", { name: "Move to Another Patient" }));
  await press("Move", report);
  expect(report.getByText("Please attach to patient first.")).toBeTruthy();
});

test("a report of nobody is attached from the foot of the page, and nobody is proposed", async () => {
  const { of } = open("/patients/912/labs");
  expect(await screen.findByText("1 lab report is not attached to a patient yet.")).toBeTruthy();
  await press("Attach");
  await screen.findByRole("button", { name: "More for this lab" });
  const report = await panel("Medical Lab");
  expect(report.getByText("The laboratory's message is for Nobody, Made Up, born 06/06/1966.")).toBeTruthy();
  await press("Attach", report);
  expect(report.getByText("Please attach to patient first.")).toBeTruthy();
  expect(of("POST /medlabs/14/Patient")).toHaveLength(0);
  await click(report.getByRole("combobox", { name: "Patient" }));
  await click(await screen.findByRole("option", { name: /Demo, Ines/ }));
  await press("Attach", report);
  await waitFor(() => expect(of("POST /medlabs/14/Patient")[0]?.body).toEqual({ PatNum: 912 }));
  expect(await screen.findByText(/The lab is attached to Demo, Ines/)).toBeTruthy();
});

test("the ordering provider is changed for the whole specimen, and Delete says what goes", async () => {
  const { of } = open("/patients/912/labs?view=reports");
  await openRow(/Sample blood count, Sample sugar test/);
  await screen.findByRole("button", { name: "More for this lab" });
  const report = await panel("Medical Lab");
  await press("More for this lab", report);
  await click(screen.getByRole("menuitem", { name: "Change Provider" }));
  await click(report.getByRole("combobox", { name: "Ordering Physician" }));
  await click(screen.getByRole("option", { name: /Sam Sample/ }));
  await press("Update all", await dialog("Change the ordering provider?"));
  await waitFor(() => expect(of("POST /medlabs/11/Provider")[0]?.body).toEqual({ ProvNum: 2 }));
  await press("More for this lab", report);
  await click(screen.getByRole("menuitem", { name: "Delete" }));
  const question = await dialog("Delete this MedLab?");
  expect(question.getByText(/all orders, results, and specimens/)).toBeTruthy();
  await press("Delete", question);
  await waitFor(() => expect(of("POST /medlabs/11/DeleteReport")).toHaveLength(1));
});

test("a report with results that came in while the question was open isn't deleted", async () => {
  let more: object | undefined;
  const { of } = open("/patients/912/labs?view=reports", {
    instead: ({ name }) => (name === "GET /medlabs/11/Report" ? more : undefined),
  });
  await openRow(/Sample blood count, Sample sugar test/);
  await screen.findByRole("button", { name: "More for this lab" });
  const report = await panel("Medical Lab");
  await press("More for this lab", report);
  await click(screen.getByRole("menuitem", { name: "Delete" }));
  const question = await dialog("Delete this MedLab?");
  const now = await (await fetch("/api/v1/medlabs/11/Report", {})).json();
  more = { ...now, Reports: now.Reports.map((one: object) => ({ ...one, NotePat: "Came in just now" })) };
  await press("Delete", question);
  await report.findByText(/This report has changed just now/);
  expect(of("POST /medlabs/11/DeleteReport")).toHaveLength(0);
  expect(await report.findAllByText(/Came in just now/)).toBeTruthy();
});

test("an order is deleted with the version about which one was asked", async () => {
  const { of } = open("/patients/912/labs");
  const edit = await openOrder("Sample sugar test");
  await press("More for this order", edit);
  await click(screen.getByRole("menuitem", { name: "Delete" }));
  const question = await dialog("Delete this lab order?");
  const order = await (await fetch("/api/v1/ehrlabs/3/Whole", {})).json();
  const theirs = { order: { PlacerOrderNum: "EX-9" }, notes: [], results: new Map(), added: [], deleted: new Set() };
  const body = bodyOf(order, theirs as never, { PatNum: 912, isAuto: false });
  await savedByColleague("/ehrlabs/3/Whole", "/ehrlabs/Save", body, "POST");
  const reads = of("GET /ehrlabs/3/Whole").length;
  colleague("ehrlab.updated");
  await waitFor(() => expect(of("GET /ehrlabs/3/Whole").length).toBeGreaterThan(reads));
  await press("Delete", question);
  await edit.findByText(/Someone else changed this just now/);
  expect(of("DELETE /ehrlabs/3")[0]?.headers.get("If-Match")).toBe('"o1"');
});

test("nothing else is read when the chart may not be opened", async () => {
  const { of } = open("/patients/912/labs", {
    instead: ({ name }) => {
      if (name === "GET /chartmodules/912") throw refuse(403, "permission_denied", "Not permitted");
      return undefined;
    },
  });
  expect(await screen.findByRole("heading", { name: "Not permitted" })).toBeTruthy();
  expect(of("GET /ehrlabs")).toHaveLength(0);
  expect(of("GET /medlabs/Orders")).toHaveLength(0);
});

test("the reports of all patients: by days, and with those of nobody", async () => {
  const { asked } = open("/patients/912/labs");
  await click(await screen.findByRole("radio", { name: "All Patients" }));
  expect(await cell("Sample, Otto")).toBeTruthy();
  const last = () => asked.findLast(({ name }) => name === "GET /medlabs/Orders")?.query;
  // Three months, as the program begins, and no patient.
  expect(last()?.get("DateFrom")).toBe("2026-09-30");
  expect(last()?.get("PatNum")).toBeNull();
  expect(last()?.get("Unmatched")).toBeNull();
  expect(screen.queryByRole("gridcell", { name: "Not attached" })).toBeNull();
  await expectNoAxeFaults();

  const which = screen.getByLabelText<HTMLSelectElement>("Reports");
  const nobody = [...which.options].find((one) => one.textContent === "Only unattached labs");
  await act(async () => void fireEvent.change(which, { target: { value: nobody?.value } }));
  expect(await cell("Not attached")).toBeTruthy();
  expect(screen.queryByRole("gridcell", { name: "Sample, Otto" })).toBeNull();

  // An empty day is any day.
  const from = screen.getByLabelText("From");
  await act(async () => void fireEvent.change(from, { target: { value: "" } }));
  await act(async () => void fireEvent.blur(from));
  await waitFor(() => expect(last()?.get("DateFrom")).toBeNull());
  await openRow("Not attached");
  await screen.findByRole("button", { name: "More for this lab" });
  expect((await panel("Medical Lab")).getByText(/message is for Nobody, Made Up/)).toBeTruthy();
});

test("without a patient the labs are the reports of all", async () => {
  open("/patients/0/labs");
  expect(await cell("Sample, Otto")).toBeTruthy();
});

test("old messages are read again once, and what came of it is said after the setting has changed too", async () => {
  const { of } = open("/patients/912/labs?view=all", {
    more: { Prefs: [{ PrefName: "MedLabReconcileDone", ValueString: "0" }] },
    instead: ({ name }) =>
      name === "POST /medlabs/Reconcile"
        ? {
            OrdersRead: 3,
            OrdersMade: 3,
            MessagesFailed: 1,
            MessagesDiffering: 0,
            FilesNotDeleted: 0,
            FilesNotStored: 0,
          }
        : undefined,
  });
  expect(await screen.findByText("1 lab has no patient. Its message has to be read again once.")).toBeTruthy();
  await press("Read them again");
  expect(of("POST /medlabs/Reconcile")).toHaveLength(0);
  await press("Read them again", await dialog("Read the messages of these reports again?"));
  expect(
    await screen.findByText("3 labs were read again. Number failed: 1. Their labs are as they were."),
  ).toBeTruthy();
  expect(of("POST /medlabs/Reconcile")).toHaveLength(1);
});
