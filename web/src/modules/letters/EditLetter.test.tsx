// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Letter Merge: a letter's name, its template and its fields, from Letter Merge and back.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { begunTemplate } from "./docx/begun";
import { mergedLetter, openTemplate } from "./docx/merge";
import { inOrder, inTemplate } from "./letterFields";
import Letters from "./panels/letters";
import { open, savedByColleague } from "./testing";

giveSizes();
let downloads: string[];
beforeEach(() => {
  downloads = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:made-up", revokeObjectURL: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const start = () =>
  open(({ open: show, close }) => void show(<Letters inputs={{ PatNum: 912, tab: "merge" }} onClose={close} />));
const press = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
/** A star behind it says that it is needed. */
const field = (label: string) =>
  screen.getByLabelText((text) => text.replace(/\s*\*$/, "") === label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const give = (label: string, name: string, text = "changed") =>
  fireEvent.change(field(label), { target: { files: [new File([text], name)] } });

test("a letter is changed: only that is sent, its fields by their rows, and one comes back to it", async () => {
  const { of } = await start();
  await press("Edit this letter");
  await screen.findByText("Patient Fields");
  expect(field("Description").value).toBe("An older one");
  expect(field("FName").checked).toBe(true);
  expect(field("RefLName").checked).toBe(true);
  await expectNoAxeFaults(document.body);
  type("Description", "An older one, new");
  fireEvent.click(field("NextSchedAppt"));
  fireEvent.click(field("Age"));
  await press("Save");
  await waitFor(() => expect(of("POST /lettermerges/Save")).toHaveLength(1));
  const [save] = of("POST /lettermerges/Save");
  expect(save?.headers.get("If-Match")).toBe('"1"');
  expect(save?.body).toMatchObject({ LetterMergeNum: 772, Description: "An older one, new" });
  expect(save?.body).not.toHaveProperty("Category");
  // Five rows stay, one has gone, one is new.
  expect(save?.body.Fields.filter((one: object) => "FieldNum" in one)).toHaveLength(5);
  expect(save?.body.Fields.filter((one: object) => "FieldName" in one)).toEqual([{ FieldName: "Age" }]);
  expect(await screen.findByLabelText("Letters")).toBeTruthy();
});

test("a new one says what is missing, and begins its template from the fields", async () => {
  const { of } = await start();
  await press("Add");
  await screen.findByRole("heading", { name: "New Letter Merge" });
  await press("Save");
  for (const words of ["Please enter a description", "Filenames cannot be left blank."])
    expect(await screen.findByText(words)).toBeTruthy();
  expect(screen.getByText("Please select at least one field of the patient or the referral.")).toBeTruthy();
  type("Description", "Made-up greeting");
  fireEvent.click(field("LName"));
  fireEvent.click(field("FName"));
  await press("New template");
  await waitFor(() => expect(field("Template File Name").value).toBe("Made-up greeting.docx"));
  const [put] = of("POST /practicefiles/Files");
  expect(put?.body.About).toMatchObject({ Folder: "LetterTemplates", Name: "Made-up greeting.docx" });
  expect((await openTemplate(put?.body.File, "x.docx")).fields.map(({ name }) => name)).toEqual(["LName", "FName"]);
  await press("Save");
  await waitFor(() => expect(of("POST /lettermerges/Save")).toHaveLength(1));
  expect(of("POST /lettermerges/Save")[0]?.body).toEqual({
    Description: "Made-up greeting",
    TemplateName: "Made-up greeting.docx",
    DataFileName: "Made-up greeting.txt",
    Category: expect.any(Number),
    ImageFolder: null,
    Fields: [{ FieldName: "LName" }, { FieldName: "FName" }],
  });
});

test("a template that was taken from here is put back over the one it began with; another file asks first", async () => {
  const { of } = await start();
  await press("Edit this letter");
  await screen.findByText("Patient Fields");
  await screen.findByLabelText("In the folder");
  // Not taken from here.
  give("The changed template", "other.docx");
  const question = within(await screen.findByRole("dialog"));
  fireEvent.click(question.getByRole("button", { name: /Cancel|Keep|No/ }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(of("POST /practicefiles/Files")).toHaveLength(0);

  await press("Word File");
  await waitFor(() => expect(downloads).toEqual(["older.doc"]));
  await waitFor(() => expect(screen.getByRole("button", { name: "Word File" }).getAttribute("aria-busy")).toBeNull());
  give("The changed template", "older.doc");
  await waitFor(() => expect(of("POST /practicefiles/Files")).toHaveLength(1));
  expect(of("POST /practicefiles/Files")[0]?.body.About).toMatchObject({
    Name: "older.doc",
    Replaces: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  expect(await screen.findByText(/is changed. The next letters are made with it./)).toBeTruthy();
});

test("a name that is in use in the folder is said, and nothing is written over", async () => {
  await start();
  await press("Add");
  await screen.findByLabelText("In the folder");
  give("A template from this computer", "welcome.docx");
  expect(await screen.findByText(/A file with that name already exists/)).toBeTruthy();
  expect(field("Template File Name").value).toBe("");
});

test("somebody else was faster: what both have is kept, and nothing is deleted that was changed meanwhile", async () => {
  const { of } = await start();
  await press("Edit this letter");
  await screen.findByText("Patient Fields");
  const row = { FieldNum: 8000 };
  await savedByColleague(
    "/lettermerges/772/Whole",
    "/lettermerges/Save",
    { LetterMergeNum: 772, Description: "Theirs", Fields: [row] },
    "POST",
  );
  await press("Delete");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  expect(await screen.findByText(/Someone else changed this just now/)).toBeTruthy();
  expect(of("DELETE /lettermerges/772")).toHaveLength(1);
  expect(field("Description").value).toBe("Theirs");
});

test("a new template has the heading and a line for each field, and is filled as any other", async () => {
  expect(inOrder(["Age", "referral.ST", "old", "FName", "LName"])).toEqual([
    "LName",
    "FName",
    "referral.ST",
    "Age",
    "old",
  ]);
  const file = await begunTemplate("Made-up & more", inTemplate(["FName", "referral.LName"]));
  const template = await openTemplate(file, "x.docx");
  const { lines } = await mergedLetter(
    template,
    new Map([
      ["fname", "Ines"],
      ["reflname", "Pattern"],
    ]),
  );
  expect(lines).toEqual(["Made-up & more", "FName: Ines", "RefLName: Pattern"]);
});
