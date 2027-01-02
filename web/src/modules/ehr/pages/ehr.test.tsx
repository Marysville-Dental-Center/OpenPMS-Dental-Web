// SPDX-License-Identifier: AGPL-3.0-or-later
// EHR in the frame: each part of the list, what is saved from it, and what a refused save says.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { type Asked, colleague, open, refuse, savedByColleague } from "../testing";

giveSizes();
afterEach(() => vi.unstubAllGlobals());

type Inside = ReturnType<typeof within>;
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const press = (name: string | RegExp, inside: Inside = screen as never) => click(inside.getByRole("button", { name }));
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
/** One of a list's choices, by its words. */
const choose = (field: HTMLElement, text: string) => {
  const option = [...(field as HTMLSelectElement).options].find((one) => one.textContent === text);
  type(field, option?.value ?? "missing");
};
const chosen = (field: HTMLElement) => (field as HTMLSelectElement).selectedOptions[0]?.textContent;
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));
const table = async (name: string) => within(await screen.findByRole("table", { name }));
const at = (part: string) => `/patients/912/ehr?part=${part}`;
/** Opens the record in the row whose button begins so, once its fields are there. */
const openRecord = async (name: RegExp, title: string, field: string) => {
  await click(await screen.findByRole("button", { name }));
  await screen.findByLabelText(field);
  return panel(title);
};
const addNew = async (title: string, field: string) => {
  await click(await screen.findByRole("button", { name: "Add" }));
  await screen.findByLabelText(field);
  return panel(title);
};
const sayYes = async () => press("Delete", within(await screen.findByRole("dialog")));
const find = async (inside: Inside, label: string, text: string, option: RegExp) => {
  const box = inside.getByRole("combobox", { name: label });
  await click(box);
  type(document.activeElement as HTMLElement, text);
  await click(await screen.findByRole("option", { name: option }));
};

test("the chart is opened first; the page opens with Vaccines and keeps the chosen part in the address", async () => {
  const { asked } = open("/patients/912/ehr");
  const vaccines = await table("Vaccines");
  const names = asked.map((one) => one.name);
  expect(names.indexOf("GET /chartmodules/912")).toBeGreaterThan(-1);
  expect(names.indexOf("GET /chartmodules/912")).toBeLessThan(names.indexOf("GET /vaccinepats"));
  expect(vaccines.getByText("Sample flu vaccine")).toBeTruthy();
  expect(vaccines.getByText("Not administered: Made-up reason: had it elsewhere")).toBeTruthy();
  expect(screen.getByText("Provider for this patient: EXAM - Example")).toBeTruthy();
  await expectNoAxeFaults();
  await press("Encounters");
  expect(await table("Encounters")).toBeTruthy();
  expect(location.search).toBe("?part=encounters");
});

test("what waits says where it is, and no measure is called met", async () => {
  open(at("summary-of-care"));
  expect(await screen.findByText(/are made, sent, read and compared with the chart in the Windows app/)).toBeTruthy();
  await press("Education Resources");
  await press("Open");
  expect(await panel("Decision support")).toBeTruthy();
  await press("Measures");
  const measures = await table("Measures");
  expect(measures.getByRole("link", { name: "Enter problems" }).getAttribute("href")).toBe("/patients/912/medical");
  expect(measures.getByRole("link", { name: "Lab Orders" }).getAttribute("href")).toBe("/patients/912/labs");
  expect(measures.queryByText("Met")).toBeNull();
});

test("a new vaccine needs its vaccine, and begins with now and the practice's city", async () => {
  const { of } = open("/patients/912/ehr");
  const edit = await addNew("Vaccine Edit", "Lot Number");
  await press("Save", edit);
  expect(edit.getByText("Please select a vaccine.")).toBeTruthy();
  expect(of("POST /vaccinepats/Save")).toHaveLength(0);
  choose(edit.getByLabelText("Vaccine Def"), "EX002 - Sample tetanus vaccine");
  expect((edit.getByLabelText("Manufacturer") as HTMLInputElement).value).toBe("SAB - Sample Biologics");
  type(edit.getByLabelText("Amount"), "0.5");
  await press("Save", edit);
  await waitFor(() => expect(of("POST /vaccinepats/Save")).toHaveLength(1));
  const [sent] = of("POST /vaccinepats/Save");
  expect(sent?.body).toMatchObject({
    PatNum: 912,
    VaccineDefNum: 2,
    AdministeredAmt: 0.5,
    DateTimeStart: "2026-12-31T09:08:00-08:00",
    FilledCity: "Sampletown",
    FilledST: "OR",
    Observations: [],
  });
  expect(sent?.headers.get("Idempotency-Key")).toBeTruthy();
  const vaccines = await table("Vaccines");
  expect(await vaccines.findByText("Sample tetanus vaccine")).toBeTruthy();
});

test("one that isn't administered needs a note and has no vaccine", async () => {
  const { of } = open("/patients/912/ehr");
  const edit = await openRecord(/Sample flu vaccine/, "Vaccine Edit", "Lot Number");
  choose(edit.getByLabelText("Completion Status"), "Not Administered");
  expect(edit.queryByLabelText("Vaccine Def")).toBeNull();
  await press("Save", edit);
  expect(edit.getByText("Please enter documentation in the note.")).toBeTruthy();
  type(edit.getByLabelText("Note"), "Made-up reason");
  await press("Save", edit);
  await waitFor(() => expect(of("POST /vaccinepats/Save")).toHaveLength(1));
  const [sent] = of("POST /vaccinepats/Save");
  expect(sent?.headers.get("If-Match")).toBe('"vaccinepats 1 v1"');
  const { Observations, ...fields } = sent?.body ?? {};
  expect(fields).toEqual({
    VaccinePatNum: 1,
    CompletionStatus: "NotAdministered",
    Note: "Made-up reason",
    VaccineDefNum: null,
  });
  // Every observation is named, so that none is deleted, and the two of a group stay together.
  expect(Observations).toEqual([
    { VaccineObsNum: 11, Group: 0 },
    { VaccineObsNum: 12, Group: 0 },
    { VaccineObsNum: 13, Group: 2 },
  ]);
});

test("observations: what is missing, a new one, grouped, and what was typed in the vaccine stays", async () => {
  const { of } = open("/patients/912/ehr");
  const edit = await openRecord(/Sample flu vaccine/, "Vaccine Edit", "Lot Number");
  type(edit.getByLabelText("Lot Number"), "EX-78");
  await press("Add", edit);
  await press("Keep", edit);
  expect(edit.getByText("Missing value.")).toBeTruthy();
  choose(edit.getByLabelText("Value Type"), "Dated");
  type(edit.getByLabelText("Value"), "soon");
  await press("Keep", edit);
  expect(edit.getByText("Value must be a valid date.")).toBeTruthy();
  await press("Save", edit);
  expect(edit.getByText("Finish the observation first.")).toBeTruthy();
  type(edit.getByLabelText("Value"), "1/15/2027");
  await press("Keep", edit);
  await press("Group", edit);
  expect(edit.getByText("Two or more observations must be selected.")).toBeTruthy();
  await click(edit.getByLabelText("Select Dose Number: 1 {score}"));
  await click(edit.getByLabelText("Select Date Published: 1/15/2027"));
  await press("Group", edit);
  expect(edit.getAllByText("Group 2")).toHaveLength(2);
  await press("Save", edit);
  await waitFor(() => expect(of("POST /vaccinepats/Save")).toHaveLength(1));
  const { LotNumber, Observations } = of("POST /vaccinepats/Save")[0]?.body ?? {};
  expect(LotNumber).toBe("EX-78");
  expect(Observations).toHaveLength(4);
  expect(Observations[3]).toMatchObject({ ValType: "Dated", ValReported: "1/15/2027" });
  expect(Observations[3].Group).toBe(Observations[2].Group);
  expect(Observations[3].VaccineObsNum).toBeUndefined();
});

test("a save that comes too late keeps what was typed, and goes with the new version", async () => {
  let isFirst = true;
  const { of } = open("/patients/912/ehr", {
    instead: ({ name }) => {
      if (name !== "POST /vaccinepats/Save" || !isFirst) return undefined;
      isFirst = false;
      throw refuse(412, "precondition_failed");
    },
  });
  const edit = await openRecord(/Sample flu vaccine/, "Vaccine Edit", "Lot Number");
  type(edit.getByLabelText("Lot Number"), "EX-79");
  await press("Save", edit);
  expect(await edit.findByText(/Someone else changed/)).toBeTruthy();
  expect((edit.getByLabelText("Lot Number") as HTMLInputElement).value).toBe("EX-79");
  await press("Save", edit);
  await waitFor(() => expect(of("POST /vaccinepats/Save")).toHaveLength(2));
});

test("a vaccine that was read again while one typed is saved with the version over which one began", async () => {
  const { of } = open("/patients/912/ehr");
  const edit = await openRecord(/Sample flu vaccine/, "Vaccine Edit", "Lot Number");
  type(edit.getByLabelText("Lot Number"), "EX-80");
  const [first] = of("GET /vaccinepats/1/Whole");
  expect(first).toBeTruthy();
  const { VaccinePatNum, Observations } = await (await fetch("/api/v1/vaccinepats/1/Whole", {})).json();
  const kept = Observations.map(({ VaccineObsNum }: { VaccineObsNum: number }) => ({ VaccineObsNum }));
  const theirs = { VaccinePatNum, Note: "Theirs", Observations: kept };
  await savedByColleague("/vaccinepats/1/Whole", "/vaccinepats/Save", theirs, "POST");
  const reads = of("GET /vaccinepats/1/Whole").length;
  colleague("vaccinepat.updated");
  await waitFor(() => expect(of("GET /vaccinepats/1/Whole").length).toBeGreaterThan(reads));
  await press("Save", edit);
  await edit.findByText(/Someone else changed this just now/);
  expect((edit.getByLabelText("Lot Number") as HTMLInputElement).value).toBe("EX-80");
  await press("Save", edit);
  await waitFor(() => expect(of("POST /vaccinepats/Save")).toHaveLength(3));
  expect(of("POST /vaccinepats/Save")[2]?.body.Note).toBeUndefined();
});

test("whether the patient allows exporting is saved with its version", async () => {
  const { of } = open("/patients/912/ehr");
  const field = await screen.findByLabelText("Patient allows exporting to other EHRs");
  await waitFor(() => expect(chosen(field)).toBe("Unknown"));
  await act(async () => choose(field, "Yes"));
  await waitFor(() => expect(of("PUT /ehrpatients/912")).toHaveLength(1));
  expect(of("PUT /ehrpatients/912")[0]?.body).toEqual({ VacShareOk: "Yes" });
  expect(of("PUT /ehrpatients/912")[0]?.headers.get("If-Match")).toBeTruthy();
});

test("an encounter: its code is found in the chosen system", async () => {
  const { of } = open(at("encounters"));
  const edit = await addNew("Encounter Info", "Note");
  await press("Save", edit);
  expect(edit.getByText("You must select a code")).toBeTruthy();
  choose(edit.getByLabelText("Code System"), "CPT");
  await find(edit, "Code", "office", /Made-up office visit/);
  await press("Save", edit);
  await waitFor(() => expect(of("POST /encounters")).toHaveLength(1));
  expect(of("POST /encounters")[0]?.body).toEqual({
    PatNum: 912,
    ProvNum: 1,
    CodeSystem: "CPT",
    CodeValue: "EX201",
    Note: "",
    DateEncounter: "2026-12-31",
  });
  expect(within(screen.getByRole("table", { name: "Encounters" })).getAllByText("EX201 (CPT)")).toHaveLength(2);
});

test("an encounter is deleted after one is asked", async () => {
  const { of } = open(at("encounters"));
  const edit = await openRecord(/Made-up office visit|8\/|9\//, "Encounter Info", "Note");
  await press("Delete", edit);
  expect(of("DELETE /encounters/1")).toHaveLength(0);
  await sayYes();
  await waitFor(() => expect(of("DELETE /encounters/1")).toHaveLength(1));
});

test("Care Plans without SNOMED CT say so before anything is typed", async () => {
  open(at("care-plans"), {
    instead: ({ name }) => (name === "GET /snomeds" ? { Items: [], Next: null } : undefined),
  });
  expect(await screen.findByText(/It is imported in Setup/)).toBeTruthy();
  expect(screen.getByRole("button", { name: /Add/ }).getAttribute("aria-disabled")).toBe("true");
  // What is there can still be read.
  expect((await table("Care Plans")).getByText(/Soft brush, two minutes/)).toBeTruthy();
});

test("a care plan needs a goal", async () => {
  const { of } = open(at("care-plans"));
  expect((await table("Care Plans")).getByText("Instructions")).toBeTruthy();
  expect(await screen.findByText("Made-up goal: brushing twice a day")).toBeTruthy();
  const edit = await addNew("Care Plan Edit", "Instructions");
  await press("Save", edit);
  expect(edit.getByText("Missing SNOMED CT goal")).toBeTruthy();
  await find(edit, "SNOMED CT Goal", "weight", /healthy weight/);
  await press("Save", edit);
  await waitFor(() => expect(of("POST /ehrcareplans")).toHaveLength(1));
  expect(of("POST /ehrcareplans")[0]?.body).toMatchObject({ SnomedEducation: "EX101", DatePlanned: "2026-12-31" });
});

test("a care plan that is there: only its new instructions go, and it is deleted after a question", async () => {
  const { of } = open(at("care-plans"));
  const row = { name: /, open (Made-up goal: brushing|care plan)/ };
  await click(await screen.findByRole("button", row));
  await screen.findByLabelText("Instructions");
  const edit = await panel("Care Plan Edit");
  type(edit.getByLabelText("Instructions"), "Soft brush, three minutes.");
  await press("Save", edit);
  await waitFor(() => expect(of("PUT /ehrcareplans/1")).toHaveLength(1));
  expect(of("PUT /ehrcareplans/1")[0]?.body).toEqual({ Instructions: "Soft brush, three minutes." });
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  await click(await screen.findByRole("button", row));
  await screen.findByLabelText("Instructions");
  await press("Delete", await panel("Care Plan Edit"));
  await sayYes();
  await waitFor(() => expect(of("DELETE /ehrcareplans/1")).toHaveLength(1));
  for (const one of [...of("PUT /ehrcareplans/1"), ...of("DELETE /ehrcareplans/1")])
    expect(one.headers.get("If-Match")).toBeTruthy();
});

test("an amendment: what is missing, without dates of its own, and its scan after it", async () => {
  const { of } = open(at("amendments"));
  const edit = await addNew("Edit Amendment", "Source Name");
  await press("Save", edit);
  expect(edit.getByText("Please input a source name.")).toBeTruthy();
  type(edit.getByLabelText("Source Name"), "Ines Demo");
  type(edit.getByLabelText("Description/Location"), "Made-up request");
  const file = new File(["%PDF-1.4 made up"], "request.PDF", { type: "application/pdf" });
  await act(
    async () => void fireEvent.change(edit.getByLabelText("File of the request"), { target: { files: [file] } }),
  );
  await press("Save", edit);
  await waitFor(() => expect(of("POST /ehramendments/901/File")).toHaveLength(1));
  expect(of("POST /ehramendments")[0]?.body).toEqual({
    PatNum: 912,
    Source: "Patient",
    SourceName: "Ines Demo",
    Description: "Made-up request",
    IsAccepted: "Unknown",
  });
  const scan = of("POST /ehramendments/901/File")[0];
  expect(scan?.headers.get("If-Match")).toBe('"ehramendments 901 v2"');
  const about = JSON.parse(await (scan as Asked).body.get("Scan").text());
  expect(about.Extension).toBe(".pdf");
  expect(about.Sha256).toMatch(/^[0-9a-f]{64}$/);
});

test("a scan goes with the version to which it was chosen, and not over a colleague's", async () => {
  const { of } = open(at("amendments"));
  const edit = await openRecord(/Made-up addition/, "Edit Amendment", "Source Name");
  const file = new File(["%PDF-1.4 made up"], "request.pdf");
  await act(
    async () => void fireEvent.change(edit.getByLabelText("File of the request"), { target: { files: [file] } }),
  );
  await savedByColleague("/ehramendments/2", "/ehramendments/2", { Description: "Theirs" });
  const reads = of("GET /ehramendments/2").length;
  colleague("ehramendment.updated");
  await waitFor(() => expect(of("GET /ehramendments/2").length).toBeGreaterThan(reads));
  await press("Save", edit);
  await screen.findByText(/The amendment is saved, but not its scan/);
  const [one] = of("POST /ehramendments/2/File");
  await press("Save", edit);
  await waitFor(() => expect(of("POST /ehramendments/2/File")).toHaveLength(2));
  expect(of("POST /ehramendments/2/File")[1]?.headers.get("If-Match")).not.toBe(one?.headers.get("If-Match"));
  // The fields had nothing of one's own: what the colleague wrote isn't sent as if it were.
  expect(of("PUT /ehramendments/2")).toHaveLength(1);
});

test("pressed while a colleague's change is still being read, Save sends the scan only over what one was told of", async () => {
  const { of } = open(at("amendments"));
  const edit = await openRecord(/Made-up addition/, "Edit Amendment", "Source Name");
  const file = new File(["%PDF-1.4 made up"], "request.pdf");
  const input = edit.getByLabelText("File of the request");
  await act(async () => void fireEvent.change(input, { target: { files: [file] } }));
  await savedByColleague("/ehramendments/2", "/ehramendments/2", { Description: "Theirs" });
  // A slow server: the read that the colleague's change begins is answered only when somebody says so.
  const quick = fetch;
  let answerNow = () => {};
  const isHeld = new Promise<void>((done) => {
    answerNow = done;
  });
  let held = 0;
  vi.stubGlobal("fetch", async (url: string, how: RequestInit = {}) => {
    if (String(url).endsWith("/ehramendments/2") && (how.method ?? "GET") === "GET" && held++ === 0) await isHeld;
    return quick(url, how);
  });
  colleague("ehramendment.updated");
  await waitFor(() => expect(held).toBe(1));
  await press("Save", edit);
  await screen.findByText(/The amendment is saved, but not its scan/);
  await act(async () => answerNow());
  await press("Save", edit);
  await waitFor(() => expect(of("POST /ehramendments/2/File")).toHaveLength(2));
  const [one, two] = of("POST /ehramendments/2/File").map(({ headers }) => headers.get("If-Match"));
  expect(two).not.toBe(one);
  expect(of("PUT /ehramendments/2")).toHaveLength(1);
});

test("pressed just as a colleague's change has come, Save sends the scan, and nothing of theirs as one's own", async () => {
  const { of } = open(at("amendments"));
  const edit = await openRecord(/Made-up addition/, "Edit Amendment", "Source Name");
  const file = new File(["%PDF-1.4 made up"], "request.pdf");
  await savedByColleague("/ehramendments/2", "/ehramendments/2", { Description: "Theirs", FileName: "theirs.pdf" });
  const input = edit.getByLabelText("File of the request");
  await act(async () => void fireEvent.change(input, { target: { files: [file] } }));
  // Theirs is on the page, and the form has not taken it in yet: the button for the stored scan shows that.
  const save = edit.getByRole("button", { name: "Save" });
  const isPressed = new Promise<void>((done) => {
    const watch = new MutationObserver(() => {
      if (!edit.queryByRole("button", { name: "View" })) return;
      watch.disconnect();
      fireEvent.click(save);
      done();
    });
    watch.observe(save.closest("aside") as HTMLElement, { childList: true, subtree: true });
  });
  colleague("ehramendment.updated");
  await waitFor(() => isPressed);
  await screen.findByText(/The amendment is saved, but not its scan/);
  await press("Save", edit);
  await waitFor(() => expect(of("POST /ehramendments/2/File")).toHaveLength(2));
  expect(of("PUT /ehramendments/2")).toHaveLength(1);
});

test("when only the scan fails the amendment isn't made twice", async () => {
  let isFirst = true;
  const { of } = open(at("amendments"), {
    instead: ({ name }) => {
      if (!/^POST .*File$/.test(name) || !isFirst) return undefined;
      isFirst = false;
      throw refuse(422, "file_type", "This kind of file can't be stored");
    },
  });
  const edit = await addNew("Edit Amendment", "Source Name");
  type(edit.getByLabelText("Source Name"), "Ines Demo");
  type(edit.getByLabelText("Description/Location"), "Made-up request");
  const file = new File(["%PDF-1.4 made up"], "request.pdf");
  await act(
    async () => void fireEvent.change(edit.getByLabelText("File of the request"), { target: { files: [file] } }),
  );
  await press("Save", edit);
  expect(await screen.findByText(/The amendment is saved, but not its scan/)).toBeTruthy();
  await press("Save", await panel("Edit Amendment"));
  await waitFor(() => expect(of("POST /ehramendments/901/File")).toHaveLength(2));
  expect(of("POST /ehramendments")).toHaveLength(1);
});

test("a stored scan opens, and is deleted without its amendment", async () => {
  const { of } = open(at("amendments"));
  await openRecord(/open Made-up correction/, "Edit Amendment", "Source Name");
  await press("View");
  expect(await screen.findByTitle("Scan of the amendment")).toBeTruthy();
  await press("Back");
  await press("Delete the scan", await panel("Edit Amendment"));
  await sayYes();
  await waitFor(() => expect(of("DELETE /ehramendments/1/File")).toHaveLength(1));
  expect(await screen.findByText("Nothing is scanned yet.")).toBeTruthy();
});

test("Provided records the request too where there is none in the last 5 days", async () => {
  const { of } = open(at("electronic-copy"));
  await table("Electronic Copy for Patient");
  await press("Provided");
  await waitFor(() => expect(of("POST /ehrmeasureevents")).toHaveLength(2));
  expect(of("POST /ehrmeasureevents").map((one) => [one.body.EventType, one.body.DateTEvent])).toEqual([
    ["ElectronicCopyRequested", "2026-12-31T09:07:00-08:00"],
    ["ElectronicCopyProvidedToPt", "2026-12-31T09:08:00-08:00"],
  ]);
  await waitFor(() => expect(screen.getAllByText("Provided to patient")).toHaveLength(2));
  await press("Provided");
  await waitFor(() => expect(of("POST /ehrmeasureevents")).toHaveLength(3));
});

test("a record that isn't stored stops there and says so", async () => {
  const { of } = open(at("electronic-copy"), {
    instead: ({ name }) => {
      if (name === "POST /ehrmeasureevents") throw refuse(409, "conflict", "The record is locked");
      return undefined;
    },
  });
  await table("Electronic Copy for Patient");
  await press("Provided");
  expect(await screen.findByText(/The record is locked/)).toBeTruthy();
  expect(of("POST /ehrmeasureevents")).toHaveLength(1);
});

test("reminders by their criterion, recorded as sent; to delete one needs its permission", async () => {
  const { of } = open(at("reminders"), { has: ["ChartModule"] });
  const reminders = await table("Reminders");
  expect(await reminders.findByText("Problem = Example condition")).toBeTruthy();
  expect(await reminders.findByText("Medication = Sample tablets (Samplium)")).toBeTruthy();
  expect(reminders.getByText("Age >40")).toBeTruthy();
  expect(await screen.findByText("Wk Phone")).toBeTruthy();
  await click(reminders.getAllByRole("button", { name: "Record as sent" })[2] as HTMLElement);
  await waitFor(() => expect(of("POST /ehrmeasureevents")).toHaveLength(1));
  expect(of("POST /ehrmeasureevents")[0]?.body).toMatchObject({
    EventType: "ReminderSent",
    MoreInfo: "Time for a made-up checkup",
  });
  const sent = await table("Reminders Sent");
  await click(sent.getAllByRole("button", { name: /^More for reminder/ })[0] as HTMLElement);
  const entry = await screen.findByRole("menuitem", { name: /Delete/ });
  expect(entry.getAttribute("aria-disabled")).toBe("true");
  expect(entry.textContent).toContain("EHR Measure Event Edit");
});

test("interventions and what was not performed are shown and deleted, not added", async () => {
  const { of } = open(at("interventions"));
  expect((await table("Interventions")).getByText("Made-up advice about nutrition")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
  await press("Not Performed");
  const items = await table("Not Performed");
  expect(await items.findByText("Made-up finding: patient declined")).toBeTruthy();
  await press(/^More for/, items);
  await click(await screen.findByRole("menuitem", { name: "Delete" }));
  await sayYes();
  await waitFor(() => expect(of("DELETE /ehrnotperformeds/1")).toHaveLength(1));
  expect(await screen.findByText("Nothing is entered as not performed.")).toBeTruthy();
});

test("a row that a colleague has changed isn't asked about, and one that changes while the question stands isn't deleted", async () => {
  let isChanged = true;
  const { of } = open(at("interventions"), {
    instead: ({ name }) => {
      if (isChanged && name === "GET /interventions/1") return { InterventionNum: 1, Note: "Theirs" };
      // The version of before the question goes, and it isn't that one any more.
      if (name === "DELETE /interventions/1") throw refuse(412, "precondition_failed", "Changed meanwhile");
      return undefined;
    },
  });
  const items = await table("Interventions");
  await press(/^More for/, items);
  await click(await screen.findByRole("menuitem", { name: "Delete" }));
  expect(await screen.findByText(/Someone else has changed this just now, so nothing was done/)).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  isChanged = false;
  await press(/^More for/, items);
  await click(await screen.findByRole("menuitem", { name: "Delete" }));
  await screen.findByRole("dialog");
  const reads = of("GET /interventions/1").length;
  await sayYes();
  await waitFor(() => expect(of("DELETE /interventions/1")).toHaveLength(1));
  expect(of("DELETE /interventions/1")[0]?.headers.get("If-Match")).toBeTruthy();
  expect(of("GET /interventions/1")).toHaveLength(reads);
  expect(items.getByText("Made-up advice about nutrition")).toBeTruthy();
});

test("the orders of 2011, without the discontinued ones until one asks", async () => {
  open(at("orders-2011"), {
    instead: ({ name }) =>
      name === "GET /labpanels"
        ? { Items: [{ LabPanelNum: 1, MedicalOrderNum: 1, ServiceName: "Made-up panel" }], Next: null }
        : undefined,
  });
  const orders = await table("2011 Lab and Radiology Orders");
  expect(orders.queryByText("Made-up chest picture")).toBeNull();
  expect(await orders.findByText("Made-up panel")).toBeTruthy();
  await click(screen.getByLabelText("Show discontinued orders"));
  expect(orders.getByText("Made-up chest picture")).toBeTruthy();
});

test("Edit Events: this patient's or all, changed with the right, and only tobacco deleted here", async () => {
  const { of } = open("/patients/912/ehr");
  await table("Vaccines");
  await press("More about the EHR");
  await click(await screen.findByRole("menuitemradio", { name: "Edit Events" }));
  const events = await table("Edit Events");
  expect(events.queryByText("Online Access Provided")).toBeNull();
  await click(screen.getByLabelText("For All Patients"));
  expect(await screen.findByText("Online Access Provided")).toBeTruthy();
  const edit = await openRecord(/^Tobacco Use Assessed/, "EhrMeasureEvent Edit", "Tobacco Use Desire to Quit");
  expect(edit.getByText("12y 3m")).toBeTruthy();
  type(edit.getByLabelText("Tobacco Use Desire to Quit"), "8");
  expect(edit.getByRole("button", { name: "Delete" })).toBeTruthy();
  await press("Save", edit);
  await waitFor(() => expect(of("PUT /ehrmeasureevents/4")).toHaveLength(1));
  expect(of("PUT /ehrmeasureevents/4")[0]?.body).toEqual({ TobaccoCessationDesire: 8 });
  const other = await openRecord(/^Reminder Sent/, "EhrMeasureEvent Edit", "Date Time: day");
  expect(other.queryByRole("button", { name: "Delete" })).toBeNull();
});

test("without the right an event is only to read", async () => {
  open(at("events"), { has: ["ChartModule"] });
  const edit = await openRecord(/^Reminder Sent/, "EhrMeasureEvent Edit", "Date Time: day");
  expect(edit.getByText(/EHR Measure Event Edit/)).toBeTruthy();
  expect(edit.queryByRole("button", { name: "Save" })).toBeNull();
});

test("what was lost is recorded again as the very same, also in a later minute", async () => {
  let isFirst = true;
  const { of } = open(at("electronic-copy"), {
    instead: ({ name }) => {
      if (name !== "POST /ehrmeasureevents" || !isFirst) return undefined;
      isFirst = false;
      throw refuse(504, "save_in_doubt");
    },
  });
  await table("Electronic Copy for Patient");
  await press("Requested");
  await waitFor(() => expect(of("POST /ehrmeasureevents")).toHaveLength(1));
  vi.setSystemTime(new Date("2026-12-31T09:15:00-08:00"));
  await screen.findByText(/^No answer came, so it may be saved already\./);
  await press("Save again");
  await waitFor(() => expect(of("POST /ehrmeasureevents")).toHaveLength(2));
  const [first, second] = of("POST /ehrmeasureevents");
  expect(second?.body).toEqual(first?.body);
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
});

test("the confidential way of contact is changed in Reminders; refused, the stored one stays and the reason is there", async () => {
  let isRefused = true;
  const { of } = open(at("reminders"), {
    instead: ({ name }) => {
      if (name !== "PUT /patients/912") return undefined;
      if (isRefused) throw refuse(412, "precondition_failed", "Changed meanwhile");
      return { PatNum: 912 };
    },
  });
  const field = () => screen.findByLabelText("Confidential Communication Preference");
  await waitFor(async () => expect(chosen(await field())).toBe("Wk Phone"));
  await act(async () => choose(await field(), "Mail"));
  await waitFor(() => expect(of("PUT /patients/912")).toHaveLength(1));
  expect(of("PUT /patients/912")[0]?.body).toEqual({ PreferContactConfidential: "Mail" });
  expect(await screen.findByText(/changed/i)).toBeTruthy();
  await waitFor(async () => expect(chosen(await field())).toBe("Wk Phone"));
  isRefused = false;
  await act(async () => choose(await field(), "Email"));
  await waitFor(() => expect(of("PUT /patients/912")).toHaveLength(2));
});

test("summaries: when one was given, sent and received, and a received one is deleted", async () => {
  const { of } = open(at("summary-of-care"));
  const received = await table("Received from Doctor");
  expect(received.getByText("An e-mail")).toBeTruthy();
  await expectNoAxeFaults();
  await click(received.getByRole("button", { name: /summary of/ }));
  await click(await screen.findByRole("menuitem", { name: "Delete" }));
  await sayYes();
  await waitFor(() => expect(of("DELETE /ehrsummaryccds/1")).toHaveLength(1));
  expect(await screen.findByText("No summary of care was received.")).toBeTruthy();
  await press("Clinical Summ.");
  expect(await screen.findByText("No clinical summary is recorded as given to the patient.")).toBeTruthy();
});

test("for the medication reconcile a referring doctor is added, and nobody else", async () => {
  const source = (ReferralNum: number, LName: string, IsDoctor: boolean) => ({
    ...{ ReferralNum, LName, IsDoctor, FName: "", MName: "", Title: "", BusinessName: "", Note: "", PatNum: null },
    ...{ Specialty: null, IsHidden: false, IsPreferred: false },
  });
  const { of } = open(at("measures"), {
    more: { Referrals: [source(5, "Website", false), source(6, "Specimen", true)], Clinics: [], SheetDefs: [] },
    instead: ({ name }) => {
      if (name === "POST /refattaches") return { RefAttachNum: 1 };
      if (name !== "GET /auth/me") return undefined;
      const Permissions = ["ChartModule", "RefAttachAdd"].map((PermType) => ({ PermType }));
      return { User: { UserNum: 1 }, Clinics: { Enabled: false, ClinicNums: [] }, Permissions };
    },
  });
  await press("Enter referring doctor", await table("Measures"));
  const list = await panel("Select Referral");
  const mark = async (text: string) =>
    act(
      async () =>
        void fireEvent.pointerDown(await list.findByText(text), { pointerType: "mouse", button: 0, pointerId: 1 }),
    );
  await mark("Website");
  await press("OK", list);
  expect(list.getByText("Please select a doctor referral.")).toBeTruthy();
  expect(of("POST /refattaches")).toHaveLength(0);
  await mark("Specimen");
  await press("OK", list);
  await waitFor(() => expect(of("POST /refattaches")).toHaveLength(1));
  expect((of("POST /refattaches")[0] as Asked).body).toEqual({
    ...{ PatNum: 912, ReferralNum: 6, RefType: "RefFrom", RefDate: "2026-12-31", IsTransitionOfCare: true },
  });
});

test("an explanation for the measures begins with the last one's words, and belongs to no patient", async () => {
  const { of } = open(at("measures"));
  const measures = await table("Measures");
  expect(measures.getByRole("link", { name: "Medication Reconcile" }).getAttribute("href")).toBe(
    "/patients/912/medical?reconcile=1",
  );
  const explain = async () => {
    await press("Edit Explanation of Protect Elect Health Info", measures);
    return screen.findByLabelText<HTMLTextAreaElement>(/^Have you performed your security risk analysis\?/);
  };
  type(await explain(), "Made-up analysis of January");
  const edit = await panel("EhrMeasureEvent Edit");
  await press("Save", edit);
  await waitFor(() => expect(of("POST /ehrmeasureevents")).toHaveLength(1));
  const { body } = of("POST /ehrmeasureevents")[0] as Asked;
  expect(body).toMatchObject({ EventType: "ProtectElectHealthInfo", MoreInfo: "Made-up analysis of January" });
  expect(body.PatNum).toBeUndefined();
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "EhrMeasureEvent Edit" })).toBeNull());
  expect((await explain()).value).toBe("Made-up analysis of January");
});
