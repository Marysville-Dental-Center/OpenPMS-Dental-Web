// SPDX-License-Identifier: AGPL-3.0-or-later
// Auto notes and quick paste notes: the tree, how a note reads, the files, the whole list, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { bookOf } from "../../app/autoNotes";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { entryAt, groupAt } from "./entries";
import { makeSetup } from "./made-up/setup.mjs";
import {
  type AutoNote,
  type Control,
  controlOf,
  foldersOf,
  fromFile,
  notesIn,
  promptDraftOf,
  promptFault,
  promptsIn,
  sampleOf,
  toFile,
  treeOf,
} from "./notes/autoNote";
import {
  alphabetized,
  type Category,
  categoriesOf,
  inOrder,
  movedCategory,
  noteFault,
  requestOf,
  types,
  withNote,
  withoutNote,
} from "./notes/quick";
import { openAt } from "./testing";

giveSizes();

const made = makeSetup().lists as unknown as {
  AutoNotes: readonly AutoNote[];
  AutoNoteControls: readonly Control[];
  Defs: Parameters<typeof treeOf>[1];
};
const [filling] = made.AutoNotes as [AutoNote];

test("the tree of the notes, and what is found in it", () => {
  const tree = treeOf(made.AutoNotes, made.Defs, "");
  expect(tree.folders.map(({ name }) => name)).toEqual(["Fillings"]);
  expect(tree.folders[0]?.folders[0]?.notes.map(({ AutoNoteName }) => AutoNoteName)).toEqual(["Made-up large filling"]);
  expect(tree.notes).toHaveLength(1);
  expect(notesIn(treeOf(made.AutoNotes, made.Defs, "large"))).toHaveLength(1);
  expect(treeOf(made.AutoNotes, made.Defs, "visit").folders).toEqual([]);
  expect(foldersOf(made.Defs).map(({ text }) => text)).toEqual(["Fillings", "Fillings / Large ones"]);
});

test("how a note reads, also with an answer that brings in another one", () => {
  const read = (text: string, controls = made.AutoNoteControls) =>
    sampleOf(text, bookOf(made.AutoNotes, controls))
      .map((one) => (one.kind === "missing" ? `<${one.text}>` : one.text))
      .join("");
  expect(read(filling.MainText)).toBe("Filled tooth 3.\r\nShade A1. Bite checked, Polished");
  const other = made.AutoNoteControls.map((one) =>
    one.Descript === "Sample shade" ? { ...one, ControlOptions: "Another : {Made-up visit}" } : one,
  );
  expect(read('Shade [Prompt:"Sample shade"]', other)).toBe("Shade Nothing to note.");
  expect(read('[Prompt:"Nobody knows"]')).toBe("<Nobody knows>");
  expect(promptsIn(filling.MainText)).toEqual(["Sample tooth", "Sample shade", "Sample end"]);
});

test("prompts: what can't be saved, and their answers line by line", () => {
  const draft = promptDraftOf(made.AutoNoteControls[1]);
  expect(draft.responses).toEqual(["A1", "A2", "Another : {Made-up visit}"]);
  expect(controlOf(draft).ControlOptions).toBe("A1\r\nA2\r\nAnother : {Made-up visit}");
  expect(promptFault(draft, null)).toBeNull();
  expect(promptFault({ ...draft, Descript: "" }, null)).toMatch(/not blank/);
  expect(promptFault({ ...draft, Descript: "What?" }, null)).toMatch(/letters, numbers/);
  expect(promptFault({ ...draft, Descript: "completed procedures" }, null)).toMatch(/built-in/);
  expect(promptFault({ ...draft, Descript: "Completed Procedures" }, "Completed Procedures")).toBeNull();
});

test("the file has the notes with the prompts that they ask for", () => {
  const read = fromFile(toFile([filling], made.AutoNoteControls));
  expect(read?.AutoNotes).toEqual([{ AutoNoteName: "Made-up filling", MainText: filling.MainText }]);
  expect(read?.AutoNoteControls).toHaveLength(3);
  expect(fromFile(toFile([], made.AutoNoteControls))?.AutoNoteControls).toEqual([]);
  expect([fromFile("no"), fromFile("{}"), fromFile('{"AutoNotes":[null],"AutoNoteControls":[]}')]).toEqual([
    null,
    null,
    null,
  ]);
});

const quick: readonly Category[] = categoriesOf({
  Items: [
    {
      QuickPasteCatNum: 1,
      Description: "One",
      DefaultForTypes: "2,3",
      Notes: [
        { QuickPasteNoteNum: 11, Abbreviation: "b", Note: "A" },
        { QuickPasteNoteNum: 12, Abbreviation: "a", Note: "B" },
      ],
    },
    { QuickPasteCatNum: 2, Description: "Two", DefaultForTypes: "", Notes: [] },
  ],
});

test("the whole list of quick paste notes after a change", () => {
  const keys = (all: readonly Category[]) => all.map(({ notes }) => notes.map(({ key }) => key));
  const note = { key: 11, abbreviation: "c", text: "C" };
  expect(keys(withNote(quick, 1, note))).toEqual([[11, 12], []]);
  expect(keys(withNote(quick, 2, note))).toEqual([[12], [11]]);
  expect(keys(withNote(quick, 2, { ...note, key: 0 }))).toEqual([[11, 12], [0]]);
  expect(keys(withoutNote(quick, 12))).toEqual([[11], []]);
  expect(keys(inOrder(quick, 1, [12, 11]))[0]).toEqual([12, 11]);
  expect(keys(alphabetized(quick, 1, "abbreviation"))[0]).toEqual([12, 11]);
  expect(keys(alphabetized(quick, 1, "text"))[0]).toEqual([11, 12]);
  expect(movedCategory(quick, 2, -1).map(({ name }) => name)).toEqual(["Two", "One"]);
  const sent = requestOf(withNote(quick, 2, { key: 0, abbreviation: "", text: "x\ny" }));
  expect(sent.Items[1]).toEqual({
    QuickPasteCatNum: 2,
    Description: "Two",
    DefaultForTypes: "",
    Notes: [{ Note: "x\r\ny", Abbreviation: "" }],
  });
  expect(noteFault({ abbreviation: "?a" })).toMatch(/Question mark/);
  expect(noteFault({ abbreviation: "a*" })).toMatch(/Asterisk/);
  expect(types.find(({ text }) => text === "Sheets")?.value).toBe(43);
});

test("an entry that is a part of a page stands with its own group", () => {
  expect(groupAt("/setup/notes?view=quick")?.title).toBe("Forms and Notes");
  expect(groupAt("/setup/notes")?.title).toBe("Chart");
  const entries = groupAt("/setup/fees")?.entries ?? [];
  expect(entryAt(entries, "/setup/fees?view=tools")?.name).toBe("Fee Schedules");
  expect(entryAt(entries, "/setup/fees?view=groups")?.name).toBe("Fee Schedule Groups");
});

const has = ["Setup", "AutoNoteQuickNoteEdit"];
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("an auto note gets a prompt and is saved", async () => {
  const { last } = openAt("/setup/notes", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Made-up visit" }));
  expect(await screen.findByLabelText(/^Name/)).toHaveProperty("value", "Made-up visit");
  await expectNoAxeFaults();
  press("Insert Sample tooth");
  press("Save");
  await waitFor(() =>
    expect(last("PUT /api/v1/autonotes/{}")?.body).toEqual({ MainText: 'Nothing to note.[Prompt:"Sample tooth"]' }),
  );
  await screen.findByText("Made-up visit is saved.");
  press("Edit the prompt Sample shade");
  await screen.findByText("Auto Note Prompt Edit");
  fireEvent.change(screen.getByLabelText("Add a response"), { target: { value: "A3" } });
  fireEvent.keyDown(screen.getByLabelText("Add a response"), { key: "Enter" });
  await expectNoAxeFaults();
  fireEvent.click(screen.getAllByRole("button", { name: "Save" }).at(-1) as HTMLElement);
  await waitFor(() =>
    expect(last("PUT /api/v1/autonotecontrols/{}")?.body).toEqual({
      ControlOptions: "A1\r\nA2\r\nAnother : {Made-up visit}\r\nA3",
    }),
  );
});

test("an auto note's codes are picked from the list, and the categories close all at once", async () => {
  const { last } = openAt("/setup/notes", { has });
  const tree = await screen.findByRole("navigation", { name: "Auto notes" });
  const folders = () => [...tree.querySelectorAll("details")];
  expect(folders().length > 0 && folders().every(({ open }) => open)).toBe(true);
  fireEvent.click(screen.getByLabelText("Collapse All"));
  expect(folders().some(({ open }) => open)).toBe(false);
  fireEvent.click(screen.getByLabelText("Collapse All"));
  fireEvent.click(screen.getByRole("button", { name: "Made-up visit" }));
  const codes = await screen.findByLabelText<HTMLInputElement>(/^Procedure codes/);
  const before = codes.value;
  fireEvent.click(await screen.findByRole("combobox", { name: "Add a procedure code" }));
  fireEvent.click(await screen.findByRole("option", { name: /^EX501/ }));
  expect(codes.value).toBe(before ? `${before},EX501` : "EX501");
  press("Save");
  await waitFor(() => expect(last("PUT /api/v1/autonotes/{}")?.body).toEqual({ ProcCodes: codes.value }));
});

test("a quick paste note with an abbreviation that another one has is asked about", async () => {
  const { last } = openAt("/setup/notes?view=quick", { has });
  await screen.findByRole("table", { name: "Notes of Front desk" });
  await expectNoAxeFaults();
  press("?cb");
  fireEvent.change(await screen.findByLabelText("Abbreviation"), { target: { value: "nc" } });
  press("Save");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(last("PUT /api/v1/quickpastecats")?.query).toEqual({ Confirm: "abbreviation_in_use" }));
  await waitFor(() => expect(screen.getAllByRole("button", { name: "?nc" })).toHaveLength(2));
});
