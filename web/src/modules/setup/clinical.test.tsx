// SPDX-License-Identifier: AGPL-3.0-or-later
// Problems, medications and allergies: their rules, and what the pages send.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import {
  type Allergy,
  allergyFault,
  fitsMedication,
  type Medication,
  medicationsFile,
  type Problem,
  problemFault,
  readMedications,
  rxNormAsked,
} from "./clinical/clinical";
import { openAt } from "./testing";

const problem = (DiseaseDefNum: number, more: Partial<Problem> = {}): Problem => ({
  DiseaseDefNum,
  DiseaseName: `Example ${DiseaseDefNum}`,
  ItemOrder: DiseaseDefNum,
  IsHidden: false,
  DateTStamp: null,
  ICD9Code: "",
  SnomedCode: "",
  Icd10Code: "",
  ...more,
});
const drug = (MedicationNum: number, MedName: string, more: Partial<Medication> = {}): Medication => ({
  MedicationNum,
  MedName,
  GenericNum: MedicationNum,
  Notes: "",
  DateTStamp: null,
  RxCui: null,
  IsHidden: false,
  ...more,
});

test("a problem needs words, and a code that no other has", () => {
  const all = [problem(1, { Icd10Code: "I10" }), problem(2)];
  expect(problemFault(problem(2, { DiseaseName: " " }), all[1], all)).toMatch(/description/);
  expect(problemFault(problem(2, { Icd10Code: "I10" }), all[1], all)).toBe(
    "ICD-10 code already exists in the problems list: Example 1.",
  );
  expect(problemFault(problem(1, { Icd10Code: "I10" }), all[0], all)).toBeNull();
});

test("an allergy has a medication or a UNII code, and never both", () => {
  const allergy = (more: Partial<Allergy>) =>
    allergyFault({
      Description: "Dust",
      SnomedType: "None",
      MedicationNum: null,
      UniiCode: "",
      IsHidden: false,
      ...more,
    });
  expect(allergy({ Description: "" })).toMatch(/blank/);
  expect(allergy({ UniiCode: "ABCDE12345" })).toBeNull();
  expect(allergy({ UniiCode: "ABCDE12345", MedicationNum: 5 })).toMatch(/Only one code/);
  expect(allergy({ UniiCode: "ABCDE-123x" })).toBe("UNII code has invalid characters: -x");
  expect(allergy({ UniiCode: "ABC" })).toMatch(/10 characters/);
});

test("a medication is found by words in any order, by its generic, and by the beginning of its code", () => {
  const brand = drug(2, "Sample Tabs", { GenericNum: 1, RxCui: 900002 });
  expect(fitsMedication(brand, "Samplium", "samplium tabs")).toBe(true);
  expect(fitsMedication(brand, "Samplium", "9000")).toBe(true);
  expect(fitsMedication(brand, "Samplium", "0002")).toBe(false);
  expect(fitsMedication(brand, "Samplium", "")).toBe(true);
});

test("the file of medications: what is written can be read, and generics come first", () => {
  const all = [drug(2, "Sample Tabs", { GenericNum: 1, RxCui: 900002 }), drug(1, "Samplium", { Notes: "Two a day" })];
  expect(readMedications(`\uFEFF${medicationsFile(all)}`)).toEqual([
    { MedName: "Samplium", GenericName: "Samplium", Notes: "Two a day" },
    { MedName: "Sample Tabs", GenericName: "Samplium", RxCui: 900002 },
  ]);
  expect(readMedications("Sample Tabs\tSamplium\t\t900002\r\nSamplium\t\tTwo a day\t0\r\n")).toEqual([
    { MedName: "Samplium", Notes: "Two a day" },
    { MedName: "Sample Tabs", GenericName: "Samplium", RxCui: 900002 },
  ]);
  expect(readMedications("just some words")).toBeNull();
  expect(readMedications('{"MedName":"Samplium"}')).toBeNull();
  expect(readMedications(" ")).toEqual([]);
});

const press = (name: string | RegExp, area: HTMLElement = document.body) =>
  fireEvent.click(within(area).getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("problems: a code is searched at the server, and one that another problem has is refused", async () => {
  const { asked } = openAt("/lists/clinical", { has: ["Setup", "ProblemDefEdit"] });
  fireEvent.click(await screen.findByRole("button", { name: "Made-up fainting" }));
  const panel = await screen.findByRole("complementary", { name: "Edit Problem" });
  fireEvent.click(within(panel).getByLabelText("ICD-10 Code"));
  await screen.findByRole("listbox");
  fireEvent.change(document.activeElement as HTMLElement, { target: { value: "diabetes" } });
  fireEvent.click(await screen.findByRole("option", { name: /Example diabetes\b.*E11\.9/ }));
  press("Save", panel);
  await screen.findByText(/already exists in the problems list: Made-up diabetes/);
  expect(asked.some(({ name }) => name.startsWith("PUT"))).toBe(false);
  await expectNoAxeFaults();
});

test("problems: Alphabetize asks first, and keeps the hidden ones", async () => {
  const { last } = openAt("/lists/clinical?view=problems", { has: ["Setup", "ProblemDefEdit"] });
  await screen.findByRole("button", { name: "Made-up fainting" });
  press("Alphabetize");
  press("Alphabetize", await screen.findByRole("dialog"));
  await waitFor(() => expect(last("PUT /api/v1/diseasedefs")?.ifMatch).toBeTruthy());
  const sent = last("PUT /api/v1/diseasedefs")?.body?.Items as { DiseaseDefNum: number }[];
  // The server refuses the whole list when a row has another member, as its place or its time.
  const members = ["DiseaseDefNum", "DiseaseName", "ICD9Code", "Icd10Code", "IsHidden", "SnomedCode"];
  for (const row of sent) expect(Object.keys(row).toSorted()).toEqual(members);
  expect(sent.map(({ DiseaseDefNum }) => DiseaseDefNum)).toEqual([5102, 5101, 5103, 5104]);
});

test("a problem in use stays, with the reason", async () => {
  openAt("/lists/clinical?view=problems", { has: ["Setup", "ProblemDefEdit"] });
  fireEvent.click(await screen.findByRole("button", { name: "Made-up high blood pressure" }));
  press("Delete", await screen.findByRole("complementary", { name: "Edit Problem" }));
  press("Delete", await screen.findByRole("dialog"));
  expect(await screen.findByText(/This problem is in use/)).toBeTruthy();
});

test("the SNOMED CT codes of problems are filled from ICD-9 after a question", async () => {
  const { last } = openAt("/lists/clinical?view=problems", { has: ["Setup", "ProblemDefEdit"] });
  fireEvent.click(await screen.findByRole("button", { name: "Map to ICD-9" }));
  press("Add Codes", await screen.findByRole("dialog"));
  expect(await screen.findByText(/SNOMED CT codes added: 2/)).toBeTruthy();
  expect(last("POST /api/v1/diseasedefs/FillSnomedCodes")).toBeTruthy();
});

test("medications: a brand under its generic, with a warning where there is no RxNorm code", async () => {
  const { last } = openAt("/lists/clinical?view=medications", { has: ["Setup", "MedicationDefEdit"] });
  await screen.findByRole("button", { name: "Sample Tabs" });
  expect(screen.getAllByText("In use")).toHaveLength(1);
  expect(screen.queryByText("Made-up old pills")).toBeNull();
  await expectNoAxeFaults();
  press("What can be done with Samplium");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Add Brand" }));
  const panel = await screen.findByRole("complementary", { name: "Add Brand" });
  type(/^Drug Name/, "Sample Drops");
  press("Save", panel);
  press("Save without it", await screen.findByRole("dialog"));
  await waitFor(() =>
    expect(last("POST /api/v1/medications")?.body).toEqual({
      MedName: "Sample Drops",
      IsHidden: false,
      RxCui: null,
      GenericNum: 5201,
    }),
  );
});

test("hiding a generic says which brands are still offered", async () => {
  const { last } = openAt("/lists/clinical?view=medications", { has: ["Setup", "MedicationDefEdit"] });
  fireEvent.click(await screen.findByRole("switch", { name: "Hidden: Samplium" }));
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toMatch(/still be offered: Sample Tabs/);
  press("Hide the generic", question);
  await waitFor(() => expect(last("PUT /api/v1/medications/{}")?.body).toEqual({ IsHidden: true }));
});

test("medications from a file, and as a file once the audit trail has it", async () => {
  const { last } = openAt("/lists/clinical?view=medications", { has: ["Setup", "MedicationDefEdit"] });
  await screen.findByRole("button", { name: "Samplium" });
  const text = "Sample Tabs\tSamplium\t\t900002\nNew one\t\t\t0";
  fireEvent.change(screen.getByLabelText("A file of medications"), {
    target: { files: [new File([text], "list.txt", { type: "text/plain" })] },
  });
  expect(await screen.findByText(/1 medication imported\. 1 were there already/)).toBeTruthy();
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
  press("File");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Export" }));
  await waitFor(() => expect(click).toHaveBeenCalled());
  expect(last("POST /api/v1/audit/trail/Lines")?.body).toEqual({ Lines: [{ Kind: "MedicationsExported", Count: 4 }] });
  click.mockRestore();
});

test("allergies can be looked at without the right to change them", async () => {
  openAt("/lists/clinical?view=allergies", { has: ["Setup"] });
  fireEvent.click(await screen.findByRole("button", { name: "Made-up dust" }));
  const panel = await screen.findByRole("complementary", { name: "Edit Allergy" });
  expect(within(panel).queryByRole("button", { name: "Save" })).toBeNull();
  expect(within(panel).getByLabelText<HTMLInputElement>(/^UNII/).value).toBe("ABCDE12345");
  await expectNoAxeFaults();
});

test("an allergy and a problem go to the merges in Tools", async () => {
  for (const [view, name, right] of [
    ["allergies", "Made-up dust", "AllergyMerge"],
    ["problems", "Made-up high blood pressure", "ProblemDefEdit"],
  ] as const) {
    openAt(`/lists/clinical?view=${view}`, { has: [right] });
    fireEvent.click(await screen.findByRole("button", { name: `What can be done with ${name}` }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Merge into another one..." }));
    await waitFor(() => expect(location.pathname).toBe(`/tools/merge/${view}`));
    expect(location.search).toMatch(/^\?from=\d+$/);
  }
});

test("a search in RxNorm leaves out names with a strength until a number is typed", () => {
  expect(rxNormAsked("")).toEqual({});
  expect(rxNormAsked("samplium")).toEqual({ SearchBy: "Words", HasMmslCode: false, HasDigits: false });
  expect(rxNormAsked("samplium 20")).toEqual({ SearchBy: "Words", HasMmslCode: false });
});
