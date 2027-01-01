// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of layouts: what a copy and a rename send, what uses one, and the page against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { readPaper } from "../../api/client";
import * as letters from "../../app/sheets/letters";
import * as measure from "../../app/sheets/measure";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { service } from "./sheets/editor/offered";
import { asFile } from "./sheets/file";
import { tooLongIn, unknownFontsIn } from "./sheets/fits";
import {
  copyName,
  copyOf,
  holdingText,
  kindName,
  kindsOf,
  languageName,
  languagesOf,
  nameFault,
  nameOf,
  pageOf,
  renamed,
  usesOf,
  type Whole,
} from "./sheets/sheets";
import { openAt } from "./testing";

giveSizes();

const made = {
  SheetDef: { SheetDefNum: 5, Description: "One", SheetType: "Rx", DateTCreated: null, RevID: 4, Width: 450 },
  Fields: [
    { SheetFieldDefNum: 7, SheetDefNum: 5, FieldType: "InputField", FieldName: "a", Language: "" },
    { SheetFieldDefNum: 8, SheetDefNum: 5, FieldType: "SomethingNew", FieldName: "b", Language: "spa", New: 1 },
  ],
} as unknown as Whole;

test("whether consents stand among a patient's forms", async () => {
  const { last } = openAt("/setup/forms?view=options");
  await screen.findByRole("heading", { level: 2, name: "Patient Form Options" });
  fireEvent.click(screen.getByRole("switch", { name: /^Patient Forms window show consent forms/ }));
  await expectNoAxeFaults();
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  await screen.findByText("The preferences are saved.");
  expect(last("POST /api/v1/preferences/Save")?.body?.Items).toMatchObject([
    { PrefName: "PatientFormsShowConsent", ValueString: "1" },
  ]);
});

test("a copy has every field, also of a kind that nobody knows, and stays an old one", () => {
  const copy = copyOf(made);
  expect(copy).toEqual({
    SheetDef: { Description: "One2", SheetType: "Rx", Width: 450 },
    Fields: [
      { FieldType: "InputField", FieldName: "a", Language: "" },
      { FieldType: "SomethingNew", FieldName: "b", Language: "spa", New: 1 },
    ],
    RevID: 4,
    IsCopyWithoutDate: true,
  });
  const young = { ...made, SheetDef: { ...made.SheetDef, DateTCreated: "2026-05-04T09:00:00" } };
  expect(copyOf(young)).not.toHaveProperty("IsCopyWithoutDate");
  expect(copyName("x".repeat(255))).toBe(`${"x".repeat(254)}2`);
});

test("a rename names every field, so that none is deleted, and changes none", () => {
  expect(renamed(made, "Two")).toEqual({
    SheetDefNum: 5,
    SheetDef: { Description: "Two" },
    Fields: [{ SheetFieldDefNum: 7 }, { SheetFieldDefNum: 8 }],
  });
  expect(nameFault(" ", "Rx")).not.toBeNull();
  expect(nameFault("a:b", "Rx")).toBeNull();
  expect(nameFault("a:b", "ExamSheet")).not.toBeNull();
});

test("words for kinds, pages and languages", () => {
  expect(kindName("LabelPatient")).toBe("Label Patient");
  expect(nameOf({ Description: " " })).toBe("(no description)");
  expect(kindName("ERAGridHeader")).toBe("ERA Grid Header");
  expect(pageOf({ Width: 850, Height: 1100, IsLandscape: true })).toBe("11 × 8.5 in");
  expect(languagesOf(made.Fields)).toEqual(["spa"]);
  expect(languageName("spa")).toBe("Spanish");
  expect(languageName("Our own")).toBe("Our own");
  expect(holdingText(kindsOf([{ Kind: "Referral", Count: 2 }, "New"]))).toMatch(/referral sources, New\./);
});

test("everything that names a layout, and what of it holds it", () => {
  type Given = Parameters<typeof usesOf>[1];
  const lists = {
    Prefs: [
      { PrefName: "SheetsDefaultRx", ValueString: "5" },
      { PrefName: "SheetsDefaultInvoice", ValueString: "6" },
      { PrefName: "LabelPatientDefaultSheetDefNum", ValueString: "5" },
    ],
    ClinicPrefs: [{ PrefName: "SheetsDefaultRx", ValueString: "5", ClinicNum: 2 }],
    Clinics: [{ ClinicNum: 2, Abbr: "EX" }],
    Referrals: Array.from({ length: 7 }, (_, at) => ({ Slip: 5, LName: `R${at}`, FName: "" })),
    Automations: [{ SheetDefNum: 5, Description: "Made-up" }],
  } as unknown as Given;
  const uses = usesOf(5, lists, [{ Slip: 5, Description: "Lab" }], [{ SheetDefNum: 5, PayPlanTemplateName: "Plan" }]);
  expect(uses.filter(({ isHolding }) => isHolding).map(({ text }) => text)).toEqual([
    "The practice's default for: prescriptions",
    "A clinic's default for prescriptions: EX",
    "Slip of referral sources: R0, R1, R2, R3, R4 and 2 more",
    "Slip of laboratories: Lab",
    "Automations: Made-up",
  ]);
  expect(uses.filter(({ isHolding }) => !isHolding)).toHaveLength(2);
  expect(usesOf(9, lists, [], [])).toEqual([]);
});

const laboratories = { Items: [{ LaboratoryNum: 1, Description: "Example Lab", Slip: 9504 }] };
/** The laboratories are in the made-up answers of another module. */
function open(has?: readonly string[]) {
  const page = openAt("/setup/forms", has ? { has } : {});
  Object.assign(page.routes, { "GET /api/v1/laboratories": () => laboratories });
  return page;
}
const own = () => screen.findByRole("table", { name: "Sheets" });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const openLayout = async (name: string) => {
  fireEvent.click(within(await own()).getByRole("button", { name }));
  await screen.findByText("In use by");
};

test("both lists by kind, and one kind alone", async () => {
  open();
  const table = await own();
  expect(within(table).getAllByRole("row")).toHaveLength(7);
  expect(within(screen.getByRole("table", { name: "Built-in Sheets" })).getByText("Registration Form")).toBeTruthy();
  await expectNoAxeFaults();
  const kind = screen.getByLabelText<HTMLSelectElement>("Kind");
  const exam = [...kind.options].find(({ text }) => text === "Exam Sheet")?.value;
  fireEvent.change(kind, { target: { value: exam } });
  expect(within(await own()).getAllByRole("row")).toHaveLength(2);
  expect(within(screen.getByRole("table", { name: "Built-in Sheets" })).getAllByRole("row")).toHaveLength(2);
});

test("texts that don't fit are counted once the list stands, and named in the panel", async () => {
  open();
  const row = (await within(await own()).findByText("1 text doesn't fit")).closest("tr") as HTMLElement;
  expect(within(row).getByText("Made-up first visit")).toBeTruthy();
  await openLayout("Made-up first visit");
  expect(await screen.findByText(/^“A made-up sentence that is too long.*”: 3 lines are missing$/)).toBeTruthy();
});

test("only fixed texts that don't grow are too long, and fonts are named that no paper has", () => {
  const text = (more: object) => ({
    FieldType: "StaticText" as const,
    FieldValue: "one\ntwo",
    FontName: "Arial",
    FontSize: 9,
    Width: 100,
    Height: 15,
    ...more,
  });
  const fields = [
    text({}),
    text({ GrowthBehavior: "DownLocal" }),
    text({ Height: 30 }),
    text({ FieldType: "OutputText" }),
    text({ FieldValue: "one", FontName: "Nobody Sans", Language: "spa" }),
  ];
  expect(tooLongIn(measure, {}, fields)).toEqual([{ text: "one\ntwo", language: "", lines: 1 }]);
  expect(unknownFontsIn(letters, {}, fields)).toEqual(["Nobody Sans"]);
});

test("a layout is renamed with the version that was just read", async () => {
  const { last } = open();
  await openLayout("Made-up first visit");
  expect(await screen.findByText("Default, Spanish")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Another name" } });
  press("Save");
  expect(await screen.findByRole("button", { name: "Another name" })).toBeTruthy();
  const sent = last("POST /api/v1/sheetdefs/Save");
  expect(sent?.ifMatch).toBeTruthy();
  expect(sent?.body?.Fields).toHaveLength(8);
});

test("a name that somebody else has changed meanwhile isn't written over", async () => {
  const { routes, last } = open();
  await openLayout("Made-up exam");
  routes["POST /api/v1/sheetdefs/Save"]?.(1, {
    SheetDefNum: 9502,
    SheetDef: { Description: "Theirs" },
    Fields: [{ SheetFieldDefNum: 9611 }],
  });
  fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Mine" } });
  press("Save");
  expect(await screen.findByText(/Someone else has changed this/)).toBeTruthy();
  expect(last("POST /api/v1/sheetdefs/Save")).toBeUndefined();
});

test("a layout is copied from its panel", async () => {
  const { last } = open();
  await openLayout("Made-up exam");
  press("Copy");
  expect(await screen.findByRole("button", { name: "Made-up exam2" })).toBeTruthy();
  expect(last("POST /api/v1/sheetdefs/Save")?.body).toMatchObject({ IsCopyWithoutDate: true, RevID: 1 });
});

test("one that is in use says by what, and can't be deleted", async () => {
  const { last } = open();
  await openLayout("Made-up statement");
  expect(await screen.findByText("The practice's default for: statements, invoices")).toBeTruthy();
  press("Delete");
  expect(screen.queryByRole("dialog", { name: "Delete this layout?" })).toBeNull();
  press("Close");
  await openLayout("Made-up slip");
  expect(await screen.findByText("Slip of laboratories: Example Lab")).toBeTruthy();
  expect(last("DELETE /api/v1/sheetdefs/{}")).toBeUndefined();
});

test("deleting says what comes of it, and a refusal is said in words", async () => {
  const { last } = open();
  await openLayout("Made-up label");
  await screen.findByText(/A patient's usual label/);
  press("Delete");
  const question = await screen.findByRole("dialog", { name: "Delete this layout?" });
  expect(question.textContent).toMatch(/usual label/);
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Made-up label" })).toBeNull());
  expect(last("DELETE /api/v1/sheetdefs/{}")?.ifMatch).toBeTruthy();

  await openLayout("Made-up consent");
  await screen.findByText("No setting names it.");
  press("Delete");
  const again = await screen.findByRole("dialog", { name: "Delete this layout?" });
  fireEvent.click(within(again).getByRole("button", { name: "Delete" }));
  expect(await screen.findByText(/on a shared device\. Choose another/)).toBeTruthy();
});

test("without Setup one can look, and is told what is needed", async () => {
  const { last } = open([]);
  await openLayout("Made-up exam");
  expect(screen.getByLabelText<HTMLInputElement>(/^Description/).readOnly).toBe(true);
  press("Copy");
  expect(last("POST /api/v1/sheetdefs/Save")).toBeUndefined();
});

test("the preview has the address of the web server", async () => {
  const { asked } = open();
  await own();
  await readPaper({ SheetDef: 9501 }).catch(() => {});
  expect(asked.at(-1)?.name).toBe("GET /app/papers/SheetDefs/{}");
  await readPaper({ SheetDef: 9501, Language: "spa" }).catch(() => {});
  expect(asked.at(-1)?.query).toEqual({ Language: "spa" });
});

test("a copy of a built-in layout has its fields, no numbers, and is made today", async () => {
  const SheetDef = {
    Description: "Made-up built-in",
    SheetType: "Consent" as const,
    Width: 850,
    RevID: 1,
    DateTCreated: null,
  };
  const one = { SheetType: "Consent" as const, Name: "Made", Description: "Made-up built-in" };
  service.read = async ({ SheetType }) => ({
    BuiltIn: [SheetType ? { ...one, SheetDef, Fields: [{ FieldType: "SigBox", FieldName: "", Width: 364 }] } : one],
  });
  try {
    const { last } = open();
    await own();
    const row = (await screen.findByText("Made-up built-in")).closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: /What can be done/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Copy/ }));
    await waitFor(() =>
      expect(last("POST /api/v1/sheetdefs/Save")?.body).toEqual({
        SheetDef: { Description: "Made-up built-in", SheetType: "Consent", Width: 850 },
        Fields: [{ FieldType: "SigBox", FieldName: "", Width: 364 }],
      }),
    );
  } finally {
    service.read = null;
  }
});

test("a layout is imported from a file, after one has seen what it is", async () => {
  const page = openAt("/setup/forms");
  await screen.findByRole("table", { name: "Sheets" });
  const input = screen.getByLabelText("File of a layout");
  const give = (text: string) => fireEvent.change(input, { target: { files: [new File([text], "made.xml")] } });
  give("nothing");
  expect(await screen.findByText(/made.xml isn't imported. It is no layout of a sheet/)).toBeTruthy();
  give(
    asFile({
      SheetDef: {
        Description: "From elsewhere",
        SheetType: "Consent",
        FontName: "Arial",
        FontSize: 9,
        Width: 850,
        Height: 1100,
        PageCount: 1,
      },
      Fields: [{ FieldType: "Image", FieldName: "logo.gif", Width: 50, Height: 50 }],
    }),
  );
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toMatch(/Consent with 1 field.*logo.gif/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Import" }));
  expect(await screen.findByText("From elsewhere is imported.")).toBeTruthy();
  // It opens at once.
  await screen.findByText("Properties");
  expect(page.last("POST /api/v1/sheetdefs/Save")?.body).toMatchObject({ SheetDef: { SheetType: "Consent" } });
});

test("the usual layouts: of the practice and of a clinic, saved together, each with what stood there", async () => {
  const page = openAt("/setup/forms", { clinics: { Enabled: true, ClinicNums: [] } });
  page.lists.Prefs?.unshift({ PrefName: "EasyNoClinics", ValueString: "0" });
  const SheetDef = { Description: "Made-up paper", SheetType: "Rx", FontName: "Arial", FontSize: 9 };
  page.routes["POST /api/v1/sheetdefs/Save"]?.(1, { SheetDef, Fields: [] });
  const slip = page.lists.SheetDefs?.find(({ Description }) => Description === SheetDef.Description)?.SheetDefNum;
  await screen.findByRole("table", { name: "Sheets" });
  fireEvent.click(screen.getByRole("button", { name: "Defaults" }));
  const receipts = await screen.findByLabelText<HTMLSelectElement>("Receipts");
  await expectNoAxeFaults();
  const choose = (label: string, text: RegExp) => {
    const field = screen.getByLabelText<HTMLSelectElement>(label);
    const value = [...field.options].find((one) => text.test(one.text))?.value;
    fireEvent.change(field, { target: { value } });
  };
  expect(receipts.selectedOptions[0]?.text).toBe("Built-in");
  choose("Receipts", /^(?!Built-in)/);
  choose("Prescriptions", /^Made-up paper$/);
  choose("Clinic", /^(?!The practice)/);
  choose("Prescriptions", /^Built-in$/);
  // What the practice has is no value of the clinic's own.
  choose("Treatment plans", /^Built-in$/);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("The default layouts are saved.")).toBeTruthy();
  expect(page.last("POST /api/v1/preferences/Save")?.body).toEqual({
    Items: [
      { PrefName: "SheetsDefaultReceipt", ValueString: "9503", ValueOld: null },
      { PrefName: "SheetsDefaultRx", ValueString: String(slip), ValueOld: null },
    ],
  });
  expect(page.last("POST /api/v1/clinicprefs/Set")?.body).toMatchObject({
    Items: [{ PrefName: "SheetsDefaultRx", ValueString: "0", ValueOld: null }],
  });
});

test("a default that somebody else has changed meanwhile isn't written over", async () => {
  const page = openAt("/setup/forms");
  await screen.findByRole("table", { name: "Sheets" });
  fireEvent.click(screen.getByRole("button", { name: "Defaults" }));
  const receipts = await screen.findByLabelText<HTMLSelectElement>("Receipts");
  page.lists.Prefs?.unshift({ PrefName: "SheetsDefaultReceipt", ValueString: "9777" });
  fireEvent.change(receipts, { target: { value: [...receipts.options].at(-1)?.value } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText(/The practice's defaults aren't saved/)).toBeTruthy();
  expect(page.lists.Prefs?.[0]?.ValueString).toBe("9777");
  // What stands there now is said before one puts one's own in its place.
  expect(await screen.findByText(/Stored now: Receipts: \(missing\)\. Save again/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("The default layouts are saved.")).toBeTruthy();
  expect(page.last("POST /api/v1/preferences/Save")?.body).toEqual({
    Items: [{ PrefName: "SheetsDefaultReceipt", ValueString: "9503", ValueOld: "9777" }],
  });
});

test("a built-in layout is opened to look at: nothing of it can be changed, and it is copied from there", async () => {
  const one = { SheetType: "Consent" as const, Name: "Made", Description: "Made-up built-in" };
  const SheetDef = {
    Description: one.Description,
    SheetType: one.SheetType,
    FontName: "Arial",
    FontSize: 9,
    Width: 850,
    Height: 1100,
    PageCount: 1,
  };
  const Fields = [
    {
      FieldType: "StaticText" as const,
      FieldValue: "Words of the program",
      FontName: "Arial",
      FontSize: 9,
      Width: 200,
      Height: 20,
    },
  ];
  service.read = async ({ SheetType }) => ({ BuiltIn: [SheetType ? { ...one, SheetDef, Fields } : one] });
  try {
    const { last } = open();
    await own();
    const row = (await screen.findByText("Made-up built-in")).closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: /What can be done/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Look at it" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Made-up built-in" })).toBeTruthy();
    expect(window.location.pathname + window.location.search).toBe("/setup/forms/sheets/new?kind=Consent&name=Made");
    expect(screen.getByText(/comes with the program and never changes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("option", { name: /Words of the program/ }));
    expect(screen.getByLabelText<HTMLTextAreaElement>("Words").readOnly).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>(/^Description/).readOnly).toBe(true);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    await expectNoAxeFaults();
    press("Copy this layout");
    await waitFor(() =>
      expect(last("POST /api/v1/sheetdefs/Save")?.body).toMatchObject({ SheetDef: { SheetType: "Consent" } }),
    );
  } finally {
    service.read = null;
  }
});
