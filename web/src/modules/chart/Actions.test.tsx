// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done with rows of the progress notes, through the page, against a made-up server.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Schemas } from "../../api/types";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { other as another, codes, makeChart, makeReference, PatNum, procedure } from "./testing";
import { closeChart, openChart, TestServer } from "./testServer";

giveSizes();

const everyRight = [
  "ProcedureNoteFull",
  "ProcedureNoteUser",
  "ProcCompleteNote",
  "ProcCompleteEdit",
  "ProcCompleteStatusEdit",
  "ProcComplCreate",
  "ProcExistingEdit",
  "ProcDelete",
  "GroupNoteEditSigned",
  "ChartViewsEdit",
];
const grants = (...but: string[]) =>
  everyRight
    .filter((one) => !but.includes(one))
    .map((PermType) => ({ PermType }) as Partial<Schemas["AuthPermission"]>);

const note = (ProcNoteNum: number, Note: string) => ({
  ProcNoteNum,
  EntryDateTime: "2026-05-04T10:00:00",
  UserNum: 1,
  Note,
});
const done = procedure(codes.filling, "C", { ToothNum: "3", Surf: "MO" }, { ObjectNum: 11 });
const planned = procedure(codes.crown, "TP", { ToothNum: "14", ETag: '"p12"' }, { ObjectNum: 12 });
const other = procedure(codes.cleaning, "TP", { ETag: '"p13"' }, { ObjectNum: 13 });
const group = procedure(
  codes.group,
  "EC",
  { GroupProcNums: [11], Notes: [note(501, "One visit")] },
  { ObjectNum: 14, Date: "2026-05-05" },
);
const groupWindow = (more = {}) => ({
  ProcNum: 14,
  PatNum,
  ProcNums: [11],
  ProcDate: "2026-05-05",
  ProvNum: 1,
  IsLocked: false,
  Note: "One visit",
  ProcNoteNum: 501,
  UserNum: 1,
  EntryDateTime: "2026-05-05T10:00:00",
  IsSigned: false,
  IsSigned2: false,
  ETag: '"g1"',
  ProcStatus: "EC",
  DateEntryC: "2026-05-05",
  Procedures: [{ ProcNum: 11, ProcStatus: "C" }],
  ...more,
});
const readNote = "GET /procedurelogs/14/GroupNote";
const saveNote = "POST /procedurelogs/14/Note";
const savedNote = { body: { Saved: true, ProcNote: null } };

let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  server.permissions = grants();
  server.chart = makeChart({ ProgressNotes: [done, planned, other, group] });
  server.answer(readNote, { body: groupWindow() });
});
afterEach(closeChart);

const list = () => screen.getByRole("treegrid", { name: "Progress Notes" });
const cell = (text: string) => within(list()).getByText(text);
const mark = (text: string, more = {}) =>
  fireEvent.pointerDown(cell(text), { pointerType: "mouse", button: 0, ...more });
const press = (name: string | RegExp, place: HTMLElement = document.body) =>
  fireEvent.click(within(place).getByRole("button", { name }));
const choose = (row: string, entry: string) => {
  fireEvent.contextMenu(cell(row));
  fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: entry }));
};
const bar = () => screen.getByRole("region", { name: "Selected rows" });
const panel = (name: string) => screen.findByRole("complementary", { name });
const bodies = () => server.saves.map(({ body }) => body);
const asks = (code: string, text = "") =>
  server.refuse("question", {
    question: {
      code,
      text,
      choices: [
        { value: "Yes", label: "Yes" },
        { value: "No", label: "No" },
      ],
    },
  });

// ---- Statuses, deleting, Edit All ------------------------------------------------------------------------------------------------------

test("Set Complete goes for all marked rows in one request, by their versions", async () => {
  server.lists = { prefs: { AllowSettingProcsComplete: "1" } };
  server.answer("POST /procedurelogs/ChangeStatus", { body: { Items: [{}, {}], Warnings: ["No claim yet."] } });
  await openChart(server);
  mark("Treatment 2");
  mark("Treatment 5", { ctrlKey: true });
  press("Set Complete", bar());
  expect(await screen.findByText("Set Complete: 2 procedures. No claim yet.")).toBeTruthy();
  expect(bodies()[0]).toMatchObject({
    ProcNums: [12, 13],
    ProcStatus: "C",
    Source: "Chart",
    ETags: { "12": '"p12"', "13": '"p13"' },
  });
});

test("a missing right stands in the menu with its name, and nothing is sent", async () => {
  server.permissions = grants("ProcDelete");
  await openChart(server);
  const entry = () => within(screen.getByRole("menu")).getByRole("menuitem", { name: /^Delete/ });
  await waitFor(() => {
    fireEvent.contextMenu(cell("Treatment 2"));
    expect(entry().textContent).toContain("You need the permission");
  });
  fireEvent.click(entry());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(server.saves).toEqual([]);
});

test("deleting asks first, and says what stayed for which reason", async () => {
  server.answer("POST /procedurelogs/Remove", {
    body: { Deleted: [12], Skipped: [{ ProcNum: 13, Reason: "Payments", Detail: "" }], AptNumsDeleted: [] },
  });
  await openChart(server);
  mark("Treatment 2");
  mark("Treatment 5", { ctrlKey: true });
  press("Delete", bar());
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("Delete the 2 selected items?");
  press("Cancel", dialog);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(server.saves).toEqual([]);
  press("Delete", bar());
  press("Delete", await screen.findByRole("dialog"));
  expect(await screen.findByText("1 item deleted. 1 skipped: has payments.")).toBeTruthy();
});

test("Edit All sends only what is changed, and the answer to a question goes along", async () => {
  server.lists = {
    Providers: [
      { ProvNum: 1, Abbr: "DOC1", ItemOrder: 0, IsHidden: false },
      { ProvNum: 2, Abbr: "HYG1", ItemOrder: 1, IsHidden: false },
    ],
  };
  server.answer("POST /procedurelogs/EditAll", asks("provider_fee", "Change the fees too?"), {
    body: { Items: [{}], Warnings: [] },
  });
  await openChart(server);
  choose("Treatment 2", "Edit All");
  const edit = await panel("Edit All Procs");
  await expectNoAxeFaults(edit);
  const provider = within(edit).getByRole("combobox", { name: "Provider" }) as HTMLSelectElement;
  const at = [...provider.options].findIndex((one) => one.text === "HYG1");
  fireEvent.change(provider, { target: { value: String(at) } });
  press("Save", edit);
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("Change the fees too?");
  press("Yes", dialog);
  await screen.findByText("Changed: 1 procedure.");
  expect(bodies()[0]).toMatchObject({ ProcNums: [12], ProvNum: 2, Source: "EditAll" });
  expect(bodies()[0]).not.toHaveProperty("ProcDate");
  expect(bodies()[1]).toMatchObject({ Answers: { provider_fee: "Yes" } });
});

test("Edit All: a colleague changes one of them meanwhile, and only what one chose goes, by the versions one began with", async () => {
  await openChart(server);
  mark("Treatment 2");
  mark("Treatment 5", { ctrlKey: true });
  press("Edit All", bar());
  const open = await panel("Edit All Procs");
  fireEvent.change(within(open).getByLabelText("Date"), { target: { value: "05/20/2026" } });
  const theirs = { ...planned, Procedure: { ...planned.Procedure, ETag: '"p12b"' }, ProvNum: 2 } as typeof planned;
  server.chart = makeChart({ ProgressNotes: [done, theirs, other, group] });
  const before = server.asked.length;
  server.tells("procedure.updated");
  await waitFor(() =>
    expect(server.asked.slice(before).some(({ path }) => path.startsWith("/chartmodules"))).toBe(true),
  );
  server.answer("POST /procedurelogs/EditAll", { body: { Items: [{}, {}], Warnings: [] } });
  press("Save", open);
  await within(open).findByText(/Nothing was saved yet: somebody else has changed one of them/);
  expect(server.saves).toHaveLength(0);
  press("Save", open);
  await waitFor(() => expect(server.saves).toHaveLength(1));
  expect(server.saves[0]?.body).toMatchObject({ ProcDate: "2026-05-20", ETags: { "12": '"p12b"', "13": '"p13"' } });
  expect(server.saves[0]?.body).not.toHaveProperty("ProvNum");
});

test("a group note's day: a colleague's newer provider isn't written back, and the save goes by the version one began with", async () => {
  const change = "POST /procedurelogs/14/GroupNote";
  const open = await openNote();
  fireEvent.change(within(open).getByLabelText("Date"), { target: { value: "05/06/2026" } });
  server.answer(readNote, { body: groupWindow({ ProvNum: 2, ETag: '"g2"' }) });
  const before = server.asked.length;
  server.tells("procedure.updated");
  await waitFor(() => expect(server.asked.slice(before).some(({ path }) => path.endsWith("/GroupNote"))).toBe(true));
  server.answer(change, server.refuse("changed", {}, 412), { body: {} });
  press("Save", open);
  await waitFor(() => expect(server.saves).toHaveLength(1));
  expect(server.saves[0]?.body).toEqual({ ProcDate: "2026-05-06", ProcNoteNumSeen: 501, ETags: { "14": '"g1"' } });
  await waitFor(() =>
    expect(within(open).getByRole("button", { name: "Save" }).getAttribute("aria-busy")).not.toBe("true"),
  );
  press("Save", open);
  await waitFor(() => expect(server.saves).toHaveLength(2));
  expect(server.saves[1]?.body).toEqual({ ProcDate: "2026-05-06", ProcNoteNumSeen: 501, ETags: { "14": '"g2"' } });
});

test("a routing slip is filled from what the records say now, by the practice's first layout for it", async () => {
  const visit = another("Appointment", {
    ObjectNum: 77,
    Appointment: { AptStatus: "Scheduled", ProcDescript: "Slip visit" },
  });
  server.chart = makeChart({ ProgressNotes: [visit] });
  server.lists = {
    SheetDefs: [
      { SheetDefNum: 31, SheetType: "RoutingSlip", Description: "Second" },
      { SheetDefNum: 32, SheetType: "RoutingSlip", Description: "First" },
      { SheetDefNum: 33, SheetType: "Consent", Description: "A consent" },
    ],
  } as never;
  await openChart(server);
  fireEvent.contextMenu(within(list()).getByText(/Slip visit/));
  fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /Routing Slip/ }));
  await panel("Routing Slip");
  const paper = await waitFor(() => {
    const found = server.asked.find(({ path }) => path === "/app/papers/Sheets");
    expect(found).toBeDefined();
    return found;
  });
  expect(paper?.body).toEqual({ SheetDefNum: 32, PatNum, AptNum: 77 });
});

test("a consent form opens with the marked procedures, where it has a table of them", async () => {
  server.lists = {
    SheetDefs: [
      { SheetDefNum: 33, SheetType: "Consent", Description: "A consent" },
      { SheetDefNum: 34, SheetType: "Consent", Description: "With a table" },
    ],
    SheetFieldDefs: [{ SheetFieldDefNum: 1, SheetDefNum: 34, FieldType: "Grid", FieldName: "ProcsNoFee" }],
  } as never;
  await openChart(server);
  mark("Treatment 2");
  fireEvent.click(screen.getByRole("button", { name: "More for the Chart" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Consent" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "With a table" }));
  await waitFor(() => expect(location.pathname).toBe("/forms/0"));
  expect(new URLSearchParams(location.search).get("ProcNums")).toBe("12");
});

test("Add Procedure opens the list of codes, for what is chosen in Enter Treatment", async () => {
  await openChart(server);
  fireEvent.click(screen.getByRole("radio", { name: "Draw" }));
  choose("Treatment 2", "Add Procedure...");
  await panel("Procedure List");
  expect(screen.getByRole("radio", { name: "Enter Treatment" }).getAttribute("aria-checked") ?? "true").toBe("true");
});

test("in Canada a lab fee is attached to the procedure beside it, and taken off again", async () => {
  const fee = procedure(codes.cleaning, "TP", {}, { ObjectNum: 21 });
  const attached = procedure(codes.cleaning, "TP", { ProcNumLab: 12 }, { ObjectNum: 22, Date: "2026-05-06" });
  server.chart = makeChart({ ProgressNotes: [planned, fee, attached] });
  const ProcedureCodes = (makeReference().Items.find(({ Name }) => Name === "ProcedureCodes")?.Rows ?? []).map((one) =>
    one.CodeNum === codes.cleaning ? { ...one, IsCanadianLab: true } : one,
  );
  server.lists = { prefs: { LanguageAndRegion: "en-CA" }, ProcedureCodes } as never;
  server.answer("POST /procedurelogs/12/AttachLab", { body: { Warnings: [] } });
  await openChart(server);
  const rows = () => within(list()).getAllByText(/Treatment 5/);
  mark("Treatment 2");
  fireEvent.pointerDown(rows()[0] as Element, { pointerType: "mouse", button: 0, ctrlKey: true });
  choose("Treatment 2", "Attach Lab Fee");
  await screen.findByText("Attached: 1 lab fee.");
  fireEvent.contextMenu(rows()[1] as Element);
  fireEvent.click(screen.getByRole("menuitem", { name: "Detach Lab Fee" }));
  await screen.findByText("The lab fee is detached.");
  expect(server.saves.map(({ path, body }) => [path, body])).toEqual([
    ["/procedurelogs/12/AttachLab", { ProcNums: [21] }],
    ["/procedurelogs/22/DetachLab", undefined],
  ]);
});

test("Patient Info: each field leads to where it is changed, and a masked birth date is shown on request", async () => {
  server.permissions = [...grants(), { PermType: "PatientDOBView" }, { PermType: "PatientEdit" }];
  server.lists = {
    DisplayFields: ["Birthdate", "Broken Appts", "Med Urgent", "Payor Types"].map((InternalName, ItemOrder) => ({
      ...{
        DisplayFieldNum: ItemOrder + 1,
        Category: "ChartPatientInformation",
        InternalName,
        Description: "",
        ItemOrder,
      },
    })),
  } as never;
  server.answer("POST /patients/912/ShowField", { body: { Birthdate: "1985-03-09" } });
  await openChart(server);
  press("Patient Info");
  const info = within(await panel("Patient Info"));
  expect(info.queryByRole("button", { name: "Broken Appts" })).toBeNull();
  fireEvent.click(info.getByRole("button", { name: "View DOB" }));
  await info.findByText(/03\/09\/1985/);
  expect(bodies()).toEqual([{ Field: "Birthdate", Place: "ChartModule" }]);
  fireEvent.click(info.getByRole("button", { name: "Hide" }));
  info.getByText(/xx\/xx\/xxxx/);
  fireEvent.click(info.getByRole("button", { name: "Payor Types" }));
  await panel("Payor types");
  expect(location.pathname).toBe("/patients/912/chart");
  fireEvent.click(within(await panel("Payor types")).getByRole("button", { name: "Close" }));
  fireEvent.click(within(await panel("Patient Info")).getByRole("button", { name: "Med Urgent" }));
  await waitFor(() => expect(location.pathname).toBe("/patients/912/medical"));
});

test("the plans in the Chart: brought in step, a priority for marked procedures, each opens, and a new plan", async () => {
  const plan = (Priority: number | null) => ({
    TreatPlans: [
      {
        TreatPlanNum: 1,
        TPStatus: "Active" as const,
        Heading: "First way",
        Note: "",
        Rows: [{ ProcNum: 12, Priority }],
      },
    ],
  });
  server.chart = makeChart({ ProgressNotes: [planned], ...plan(null) } as never);
  server.permissions = [...grants(), { PermType: "ChartModule" }];
  server.answer("POST /treatplans/Synchronize", { body: { Changed: false } });
  server.answer("POST /treatplans/Priorities", { body: { Changed: true } });
  await openChart(server);
  fireEvent.click(screen.getByRole("radio", { name: /^Treatment Plans/ }));
  const grid = await screen.findByRole("grid", { name: "Procedures of the marked treatment plans" });
  await waitFor(() => expect(bodies()).toEqual([{ PatNum }]));
  fireEvent.pointerDown(within(grid).getByText("Treatment 2"), { pointerType: "mouse", button: 0 });
  press("Set Priority");
  fireEvent.click(screen.getByRole("menuitem", { name: "1" }));
  await screen.findByText("1 procedure: 1");
  expect(bodies()[1]).toEqual({ PatNum, Priority: 401, Plans: [{ TreatPlanNum: 1, ProcNums: [12] }] });
  fireEvent.doubleClick(within(grid).getByText("Treatment 2"));
  await panel("Edit Procedure");
  press("New TP");
  await screen.findByRole("complementary", { name: /Treatment Plan/ });
});

test("Is TP View and Show Auto Commlogs, the second for this user everywhere", async () => {
  const automatic = another("Commlog", {
    Note: "Made by itself",
    Commlog: { CommType: 421, CommSource: "ApptReminder" },
  });
  server.chart = makeChart({ ProgressNotes: [done, automatic] });
  await openChart(server);
  screen.getByRole("radio", { name: /^Treatment Plans/ });
  cell("Made by itself");
  press("Boxes");
  fireEvent.click(screen.getByText("Several at once..."));
  const shows = within(await panel("What shows"));
  fireEvent.click(shows.getByLabelText("Is TP View"));
  await waitFor(() => expect(screen.queryByRole("radio", { name: /^Treatment Plans/ })).toBeNull());
  fireEvent.click(shows.getByLabelText("Show Auto Commlogs"));
  await waitFor(() => expect(within(list()).queryByText("Made by itself")).toBeNull());
  expect(bodies()).toEqual([{ Items: [{ FkeyType: "ShowAutomatedCommlog", ValueString: "0" }] }]);
});

test("what the toolbar leads to as the practice has it: EHR, medical labs, and the sending by HL7, which waits", async () => {
  server.lists = {
    prefs: { ShowFeatureEhr: "1" },
    HL7Defs: [
      { Description: "Made-up sender", IsEnabled: true, InternalType: "eCWTight" },
      { Description: "Made-up labs", IsEnabled: true, InternalType: "MedLabv2_3" },
    ],
  } as never;
  await openChart(server);
  const entry = (name: RegExp) => within(screen.getByRole("menu")).getByRole("menuitem", { name });
  press("More for the Chart");
  expect(entry(/^Made-up sender/).getAttribute("aria-disabled")).toBe("true");
  entry(/^EHR$/);
  fireEvent.click(entry(/^Made-up labs/));
  await waitFor(() => expect(location.pathname).toBe(`/patients/${PatNum}/labs`));
});

test("Exam Sheet leads to those of the patient", async () => {
  await openChart(server);
  fireEvent.click(screen.getByRole("button", { name: "More for the Chart" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Exam Sheet" }));
  await waitFor(() => expect(location.pathname).toBe(`/patients/${PatNum}/exam-sheets`));
});

test("who is kept to some clinics chooses among those, and the one that is set stays there", async () => {
  const clinic = (ClinicNum: number, Abbr: string) => ({ ClinicNum, Abbr, ItemOrder: ClinicNum, IsHidden: false });
  server.chart = makeChart({ ProgressNotes: [procedure(codes.crown, "TP", {}, { ObjectNum: 12, ClinicNum: 3 })] });
  server.lists = {
    prefs: { EasyNoClinics: "0" },
    Clinics: [clinic(1, "ONE"), clinic(2, "TWO"), clinic(3, "THREE")],
    Userods: [{ UserNum: 1, UserName: "Front Desk", ClinicIsRestricted: true }],
    UserClinics: [{ UserClinicNum: 1, UserNum: 1, ClinicNum: 1 }],
  };
  await openChart(server);
  choose("Treatment 2", "Edit All");
  const edit = await panel("Edit All Procs");
  const field = within(edit).getByRole("combobox", { name: "Clinic" }) as HTMLSelectElement;
  expect([...field.options].map((one) => one.text)).toEqual(["THREE", "ONE"]);
  expect(field.selectedOptions[0]?.text).toBe("THREE");
});

// ---- Notes -----------------------------------------------------------------------------------------------------------------------------

const field = (place: HTMLElement) => within(place).getByRole("textbox", { name: "Notes" }) as HTMLTextAreaElement;
const type = (place: HTMLElement, value: string) => fireEvent.change(field(place), { target: { value } });
const openNote = async () => {
  await openChart(server);
  fireEvent.doubleClick(cell("Group Note"));
  await screen.findByText("Procedures");
  return panel("Group Note");
};

test("a group note is typed in its row: Ctrl and Enter save it with the version it began from", async () => {
  server.answer(saveNote, savedNote);
  await openChart(server);
  const row = cell("Group Note").closest<HTMLElement>("[role=row]");
  const opens = row?.querySelector("[data-opens]");
  if (!opens) throw new Error("the row doesn't open");
  fireEvent.click(opens);
  await within(list()).findByRole("textbox", { name: "Notes" });
  type(list(), "One visit, and more");
  expect(screen.getByText("1 draft not saved")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.keyDown(field(list()), { key: "Enter", ctrlKey: true });
  await screen.findByText("Note: saved.");
  expect(bodies()).toEqual([{ Note: "One visit, and more", ProcNoteNumSeen: 501 }]);
  expect(server.saves[0]?.headers.get("Idempotency-Key")).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("1 draft not saved")).toBeNull());
  type(list(), "Another");
  fireEvent.keyDown(field(list()), { key: "Escape" });
  expect(screen.queryByText("1 draft not saved")).toBeNull();
  expect(server.saves).toHaveLength(1);
});

test("a draft outlives its panel, and is the same one in the row", async () => {
  const open = await openNote();
  await expectNoAxeFaults(open);
  type(open, "One visit, and more");
  expect(within(open).getByText("Unsaved")).toBeTruthy();
  press("Close", open);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(screen.getByText("1 draft not saved")).toBeTruthy();
  fireEvent.doubleClick(cell("Group Note"));
  await screen.findByText("Unsaved");
  const again = await panel("Group Note");
  expect(field(again).value).toBe("One visit, and more");
});

test("when somebody else has saved meanwhile, one sees both and the joined note", async () => {
  server.answer(saveNote, asks("note_merge"), savedNote);
  const open = await openNote();
  type(open, "One visit\nMine");
  server.answer(readNote, { body: groupWindow({ Note: "One visit\r\nTheirs", ProcNoteNum: 502, UserNum: 2 }) });
  press("Save Notes", open);
  const merge = await panel("Procedure Note Merge");
  await expectNoAxeFaults(merge);
  const merged = `One visit\nTheirs\n${"-".repeat(54)}\nMine`;
  expect((within(merge).getByRole("textbox", { name: "Merged note" }) as HTMLTextAreaElement).value).toBe(merged);
  press("Save Merged", merge);
  await screen.findByText("Note: saved.");
  expect(bodies()[1]).toEqual({
    Note: "One visit\nMine",
    ProcNoteNumSeen: 501,
    MergeChoice: "SaveMerged",
    ProcNoteNumMerged: 502,
    NoteMerged: merged,
  });
  // The note is there again, without a draft.
  await panel("Group Note");
  expect(screen.queryByText("1 draft not saved")).toBeNull();
});

const autoNotes = {
  AutoNotes: [
    { AutoNoteNum: 1, AutoNoteName: "Crown", MainText: 'Shade [Prompt:"Shade"].', Category: null, ProcCodes: "" },
    {
      AutoNoteNum: 2,
      AutoNoteName: "Done",
      MainText: 'Did [Prompt:"Completed Procedures"].',
      Category: null,
      ProcCodes: "",
    },
  ],
  AutoNoteControls: [
    { AutoNoteControlNum: 1, Descript: "Shade", ControlType: "Text", ControlLabel: "Shade", ControlOptions: "A2" },
  ],
};
const pickAutoNote = async (name: string) => {
  fireEvent.click(await screen.findByLabelText("Select Auto Note"));
  fireEvent.click(await screen.findByRole("option", { name }));
};

test("the page reads a colleague's note while one types: it says so, and the save still goes by the note one began with", async () => {
  server.answer(saveNote, asks("note_merge"));
  const open = await openNote();
  type(open, "One visit\nMine");
  server.answer(readNote, {
    body: groupWindow({ Note: "One visit\nTheirs", ProcNoteNum: 502, UserNum: 2, ETag: '"g2"' }),
  });
  server.tells("procnote.created");
  await within(open).findByText(/saved by somebody since you began/);
  press("Save Notes", open);
  await panel("Procedure Note Merge");
  expect(bodies()).toEqual([{ Note: "One visit\nMine", ProcNoteNumSeen: 501 }]);
});

test("what one's own work has added to the note goes to the end of the draft, and nobody is asked", async () => {
  server.answer(saveNote, asks("note_merge"), savedNote);
  const open = await openNote();
  type(open, "One visit, and more");
  server.answer(readNote, { body: groupWindow({ Note: "One visit\r\nDefault note", ProcNoteNum: 502 }) });
  press("Save Notes", open);
  await screen.findByText("Note: saved.");
  expect(screen.queryByRole("complementary", { name: "Procedure Note Merge" })).toBeNull();
  expect(bodies()[1]).toEqual({ Note: "One visit, and more\nDefault note", ProcNoteNumSeen: 502 });
});

test("an appointment whose procedures were changed meanwhile isn't set complete", async () => {
  const Appointment = { AptStatus: "Scheduled" as const, ProcDescript: "Ex", Pattern: "XX" };
  server.chart = makeChart({ ProgressNotes: [another("Appointment", { Appointment, ObjectNum: 21 })] });
  server.answer("GET /appointments/21", { body: { AptNum: 21, ProcDescript: "Ex, #3-MO" } });
  server.permissions = [...grants(), { PermType: "AppointmentEdit" }];
  await openChart(server);
  const row = within(list()).getAllByRole("row").at(-1) as HTMLElement;
  fireEvent.contextMenu(within(row).getByText(/Appointment/));
  fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Set Complete" }));
  press("Set Complete", await screen.findByRole("dialog"));
  await screen.findByText(/changed meanwhile, so it was not set complete\. Shown here: Ex\. Now: Ex, #3-MO\./);
  expect(server.saves).toHaveLength(0);
});

test("an auto note goes into the note where the cursor was, as a draft; the panel keeps what else was changed", async () => {
  server.lists = autoNotes;
  const open = await openNote();
  const text = field(open);
  text.setSelectionRange(3, 3);
  fireEvent.select(text);
  press("Auto Note", open);
  await pickAutoNote("Done");
  press("Insert");
  // The completed procedures of this group note are there already.
  expect(field(await panel("Group Note")).value).toBe("OneDid #3-MO-Tr1. visit");
  expect(screen.getByText("1 draft not saved")).toBeTruthy();
});

test("Edit Auto Note in the menu of the row goes through what is still open", async () => {
  server.lists = autoNotes;
  const Note = 'Shade [Prompt:"Shade"], done.';
  server.chart = makeChart({
    ProgressNotes: [done, { ...group, Procedure: { ...group.Procedure, Notes: [note(501, Note)] } } as typeof group],
  });
  server.answer(readNote, { body: groupWindow({ Note }) });
  await openChart(server);
  choose("Group Note", "Edit Auto Note");
  const shade = await screen.findByRole("textbox", { name: "Shade" });
  fireEvent.keyDown(shade, { key: "Enter" });
  expect(field(await panel("Group Note")).value).toBe("Shade A2, done.");
});

test("another user's signature goes only when one says so", async () => {
  server.answer(saveNote, asks("signature_cleared"), savedNote);
  const open = await openNote();
  type(open, "Changed");
  press("Save Notes", open);
  press("Go back", await screen.findByRole("dialog"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(server.saves).toHaveLength(1);
  expect(screen.getByText("1 draft not saved")).toBeTruthy();
});

test("without an answer the draft stays and says so; it isn't sent again by itself", async () => {
  server.answer(saveNote, "lost");
  const open = await openNote();
  type(open, "Changed");
  press("Save Notes", open);
  expect(await within(open).findByText("Maybe saved")).toBeTruthy();
  expect(server.saves).toHaveLength(1);
});

test("a locked note is only added to", async () => {
  server.answer(readNote, { body: groupWindow({ IsLocked: true }) });
  server.answer(saveNote, savedNote);
  const open = await openNote();
  const addition = await within(open).findByRole("textbox", { name: "Appended Note" });
  expect(within(open).queryByRole("textbox", { name: "Notes" })).toBeNull();
  fireEvent.change(addition, { target: { value: "Called, no pain." } });
  press("Save", open);
  await screen.findByText("Addition: saved.");
  expect(bodies()).toEqual([{ Note: "Called, no pain.", AppendNote: true, ProcNoteNumSeen: 501 }]);
});

test("a new group note is for the marked procedures", async () => {
  server.answer("POST /procedurelogs/GroupNote", { status: 201, body: groupWindow() });
  await openChart(server);
  mark("Filling");
  mark("Treatment 2", { ctrlKey: true });
  press("Group Note", bar());
  const open = await panel("Group Note");
  type(open, "Both in one visit");
  press("Save", open);
  await screen.findByText("Group note: saved.");
  expect(bodies()).toEqual([
    { PatNum, ProcNums: [12, 11], ProcNumsAtOpen: [12, 11], Note: "Both in one visit", ProcNumsJoined: [] },
  ]);
});

test("Sign Note says which will be signed and why others aren't", async () => {
  await openChart(server);
  mark("Group Note");
  press("Sign Note...", bar());
  const sign = await panel("Sign Note");
  await waitFor(() => expect(sign.textContent).toContain("Will be signed"));
  expect(sign.textContent).toContain("Has no note");
  await expectNoAxeFaults(sign);
});

// ---- Views -----------------------------------------------------------------------------------------------------------------------------

test("the chart views are put in another order, one step at a time", async () => {
  const ChartViews = ["Usual", "Planned", "Everything"].map((Description, ItemOrder) => ({
    ...{ ChartViewNum: 71 + ItemOrder, Description, ItemOrder, ProcStatuses: [], ObjectTypes: [] },
    ...{ ShowProcNotes: true, IsAudit: false, SelectedTeethOnly: false, DatesShowing: "All", IsTpCharting: false },
  }));
  server.lists = { ChartViews } as never;
  server.answer("POST /chartviews/SetOrder", { body: {} });
  await openChart(server);
  press("More for the progress notes");
  fireEvent.click(screen.getByRole("menuitem", { name: "Edit Chart Views..." }));
  const views = await panel("Chart Views");
  // The first can't go up, and the last not down.
  const why = (name: string) => within(views).getByRole("button", { name }).getAttribute("aria-disabled");
  expect([why("Move Usual up"), why("Move Everything down"), why("Move Planned up")]).toEqual(["true", "true", null]);
  press("Move Everything up", views);
  await screen.findByText("Chart views: in their new order.");
  expect(bodies()).toEqual([{ ChartViewNums: [71, 73, 72], MovedChartViewNum: 73 }]);
});

test("a new chart view begins with what shows, and is saved as a whole", async () => {
  server.answer("POST /chartviews/Save", { body: { ChartViewNum: 77 } });
  await openChart(server);
  press("More for the progress notes");
  fireEvent.click(screen.getByRole("menuitem", { name: "Edit Chart Views..." }));
  press("Add", await panel("Chart Views"));
  const edit = await panel("Chart View Edit");
  await expectNoAxeFaults(edit);
  press("Save", edit);
  expect(server.saves).toEqual([]);
  fireEvent.change(within(edit).getByRole("textbox", { name: "Description" }), { target: { value: "Mine" } });
  press("Save", edit);
  await waitFor(() => expect(server.saves).toHaveLength(1));
  expect(bodies()[0]).toMatchObject({ Description: "Mine", IsAudit: false, DatesShowing: "All" });
});

test("problems that wait on a form stand beside the teeth by count, and in Patient Info by name", async () => {
  server.permissions = [...grants(), { PermType: "ChartModule" }];
  server.features = ["HealthWaiting"];
  const Problems = [{ Reason: "by_hand", Name: "Made-up asthma" }];
  const Forms = [
    { EFormNum: 31, Description: "Made-up", DateTimeShown: null, Allergies: [], Problems, Medications: [] },
  ];
  const HealthWaiting = { Allergies: 0, Problems: 1, Medications: 0, Forms };
  server.answer("GET /chartmodules/912/HealthHistory", {
    body: { PatNum: 912, Allergies: [], Problems: [], Medications: [], HealthWaiting },
  });
  await openChart(server);
  await screen.findByText("From a form, to be looked at: 1 problem");
  press("Patient Info, 1 from a form");
  const info = within(await panel("Patient Info"));
  info.getByText("Made-up asthma");
  info.getByRole("button", { name: "Look at the form" });
});
