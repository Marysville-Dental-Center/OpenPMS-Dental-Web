// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { shortDate, useToday } from "../ui/dates";
import { NoteField } from "../ui/Field";
import { NoteHelp, type NoteKind } from "../ui/noteHelp";
import { expectNoAxeFaults } from "../ui/testing";
import { newMemory } from "./data";
import { NoteTools } from "./NoteTools";
import { inOtherCase } from "./noteTyping";
import { expansionIn, foundIn, type QuickLists, shelvesFor, shelvesOf } from "./quickTexts";

const category = (QuickPasteCatNum: number, ItemOrder: number, Description: string, DefaultForTypes: string) => ({
  QuickPasteCatNum,
  ItemOrder,
  Description,
  DefaultForTypes,
});
const note = (QuickPasteNoteNum: number, QuickPasteCatNum: number, Abbreviation: string, Note: string) => ({
  QuickPasteNoteNum,
  QuickPasteCatNum,
  ItemOrder: QuickPasteNoteNum,
  Abbreviation,
  Note,
});
const lists: QuickLists = {
  QuickPasteCats: [category(2, 1, "Calls", "3,13"), category(1, 0, "Visits", "")],
  QuickPasteNotes: [
    note(3, 2, "cb", "Asked to be\r\ncalled back"),
    note(1, 1, "nc", "No changes ?nc since the last visit"),
    note(2, 1, "", "Nothing to note"),
    note(4, 2, "x$1", "All & sundry $1"),
  ],
};

test("the first category counts where none is chosen for a kind, and a number is found as a whole", () => {
  const shelves = shelvesOf(lists);
  expect(shelves.map((one) => one.category.Description)).toEqual(["Visits", "Calls"]);
  const names = (kind?: NoteKind) => shelvesFor(shelves, kind).map((one) => one.category.Description);
  expect(names("CommLog")).toEqual(["Calls"]);
  // 1 stands in "13" and isn't meant.
  expect(names("Procedure")).toEqual(["Visits"]);
  expect(names()).toEqual(["Visits"]);
});

test("an abbreviation stands by itself, also before a full stop, and its capitals count", () => {
  const { QuickPasteNotes: notes } = lists;
  expect(expansionIn("Today ?cb.", notes)).toEqual({ from: 6, to: 9, words: "Asked to be\r\ncalled back" });
  expect(expansionIn("(?x$1)", notes)?.words).toBe("All & sundry $1");
  for (const text of ["example.com/a?cb", "?cbs", "?CB", "cb", "?", "é?cb"])
    expect(expansionIn(text, notes)).toBeNull();
});

test("the search looks into the abbreviation and the text", () => {
  expect(foundIn(lists.QuickPasteNotes, "back ASKED").map((one) => one.QuickPasteNoteNum)).toEqual([3]);
  expect(foundIn(lists.QuickPasteNotes, "?nc").map((one) => one.QuickPasteNoteNum)).toEqual([1]);
});

test("Shift+F3: capitals, small letters, Each Word", () => {
  expect(inOtherCase("FIRST one")).toBe("first one");
  expect(inOtherCase("first o'clock")).toBe("First O'clock");
  expect(inOtherCase("First one")).toBe("FIRST ONE");
  expect(inOtherCase(" ")).toBeNull();
});

// ---- At a note --------------------------------------------------------------------------------------------------------------------------

let asked: string[] = [];
beforeEach(() => {
  asked = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const address = new URL(input instanceof Request ? input.url : input, "http://localhost");
    asked.push(address.pathname);
    const Items = (address.searchParams.get("Lists") ?? "")
      .split(",")
      .map((Name) => ({ Name, Version: "1", Rows: lists[Name as keyof QuickLists] ?? [] }));
    return Response.json({ Items });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Page({ kind = "CommLog", isInHand = false }: { kind?: NoteKind | null; isInHand?: boolean }) {
  const [text, setText] = useState("Before after");
  return (
    <QueryClientProvider client={newMemory()}>
      <NoteHelp value={isInHand ? null : NoteTools}>
        <NoteField label="Note" kind={kind} value={text} onChange={setText} />
        <output>{text}</output>
        <Today />
      </NoteHelp>
    </QueryClientProvider>
  );
}
const Today = () => <time>{shortDate(useToday())}</time>;
const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Note" });
const shown = () => document.querySelector("output")?.textContent;
const today = () => document.querySelector("time")?.textContent;
const cursor = (from: number, to = from) => {
  field().focus();
  field().setSelectionRange(from, to);
};
const type = (value: string) => fireEvent.input(field(), { target: { value } });

test("Ctrl+D puts the day in where the cursor is, in place of what is selected, and nothing is read for it", () => {
  render(<Page />);
  cursor(7, 12);
  fireEvent.keyDown(field(), { key: "d", ctrlKey: true });
  expect(shown()).toBe(`Before ${today()}`);
  expect(field().selectionStart).toBe(shown()?.length);
  expect(asked).toEqual([]);
});

test("the menu at the field does the same, at the end where nobody was in it yet", () => {
  render(<Page />);
  fireEvent.click(screen.getByRole("button", { name: /^Insert/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: /^Insert Date/ }));
  expect(shown()).toBe(`Before after${today()}`);
});

test("a typed abbreviation becomes its text once; the text's own question mark doesn't go on for ever", async () => {
  render(<Page kind="Procedure" />);
  cursor(0);
  type("?nc. Well");
  await waitFor(() => expect(shown()).toBe("No changes ?nc since the last visit. Well"));
  await act(async () => {
    fireEvent.input(field(), { target: { value: "?nc" }, inputType: "historyUndo" });
  });
  expect(shown()).toBe("?nc");
});

test("Ctrl+Q opens them at the category of the field; Enter puts one in at the cursor", async () => {
  render(<Page />);
  cursor(7);
  fireEvent.keyDown(field(), { key: "q", ctrlKey: true });
  const box = await screen.findByRole("dialog", { name: "Quick Paste Notes" });
  const search = await within(box).findByRole("combobox", { name: "Search Quick Paste Notes" });
  expect(document.activeElement).toBe(search);
  const list = within(box).getByRole("listbox");
  expect(within(list).getAllByRole("option")).toHaveLength(2);
  await expectNoAxeFaults();
  // The search is in all categories.
  fireEvent.change(search, { target: { value: "nothing" } });
  expect(within(list).getByRole("option").textContent).toContain("Visits");
  fireEvent.change(search, { target: { value: "" } });
  fireEvent.keyDown(search, { key: "Enter" });
  expect(shown()).toBe("Before Asked to be\ncalled backafter");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(field());
});

test("Escape closes them and nothing else, and one is back in the note", async () => {
  const outside = vi.fn();
  document.addEventListener("keydown", outside);
  render(<Page />);
  cursor(0);
  fireEvent.keyDown(field(), { key: "q", ctrlKey: true });
  const search = await screen.findByRole("combobox", { name: "Search Quick Paste Notes" });
  outside.mockClear();
  fireEvent.keyDown(search, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(field());
  document.removeEventListener("keydown", outside);
});

test("nothing of it in a patient's hands, nor at a field that is no note", () => {
  const { rerender } = render(<Page isInHand />);
  expect(screen.queryByRole("button")).toBeNull();
  rerender(<Page kind={null} />);
  expect(screen.queryByRole("button")).toBeNull();
});
