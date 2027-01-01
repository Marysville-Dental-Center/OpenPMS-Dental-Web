// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../api/client";
import { AskProvider } from "../ui/Dialog";
import { expectNoAxeFaults } from "../ui/testing";
import { AutoNotePanel, type AutoNoteProps } from "./AutoNote";
import { newMemory } from "./data";

const control = (Descript: string, ControlType: string, ControlOptions: string) => ({
  AutoNoteControlNum: 1,
  Descript,
  ControlType,
  ControlLabel: Descript,
  ControlOptions,
});
const note = (AutoNoteNum: number, AutoNoteName: string, MainText: string, Category: number | null = null) => ({
  AutoNoteNum,
  AutoNoteName,
  MainText,
  Category,
  ProcCodes: "",
});
let prefs: Record<string, string>;
const rows: Record<string, () => object[]> = {
  AutoNotes: () => [
    note(1, "Sample crown note", 'Kept dry with [Prompt:"Dry"]. Shade [Prompt:"Shade"]. Next: [Prompt:"Visit"].', 11),
    note(2, "Small filling", 'One surface, [Prompt:"Shade"]'),
    note(3, "Plain", "No prompts."),
  ],
  AutoNoteControls: () => [
    control("Dry", "MultiResponse", "Cotton rolls\r\nSuction"),
    control("Shade", "Text", "A2"),
    control("Visit", "OneResponse", "Nothing\r\nFilling: {Small filling}"),
  ],
  Defs: () => [
    { DefNum: 11, Category: "AutoNoteCats", ItemName: "Crowns", ItemOrder: 0, ItemValue: "", IsHidden: false },
  ],
  Prefs: () => Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
};
const insert = vi.fn<(words: string) => void>();
const close = vi.fn<() => void>();
beforeEach(() => {
  prefs = {};
  insert.mockClear();
  close.mockClear();
  vi.stubGlobal("fetch", async (address: string) => {
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    const Items = names.map((Name) => ({ Name, Version: "1", Rows: rows[Name]?.() ?? [] }));
    return new Response(JSON.stringify({ Items, ServerDateTime: "" }), {
      headers: { "Content-Type": "application/json" },
    });
  });
  setSession({ SessionId: "s", CsrfToken: "secret", User: { UserNum: 1, UserName: "Fran Dummy" } } as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

const start = async (props: Partial<AutoNoteProps> = {}) => {
  render(
    <QueryClientProvider client={newMemory()}>
      <AskProvider>
        <AutoNotePanel onInsert={insert} onClose={close} {...props} />
      </AskProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: "Exit" });
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const pick = async (name: string) => {
  const field = screen.getByLabelText("Select Auto Note");
  fireEvent.click(field);
  fireEvent.click(await screen.findByRole("option", { name }));
};
const text = () => screen.getByRole("region", { name: "Note Text" }).textContent;
const enter = (element: HTMLElement) => fireEvent.keyDown(element, { key: "Enter" });

test("one picks a note, answers its prompts, and sees it grow; Insert comes in place of Next at the end", async () => {
  await start();
  await pick("Crowns / Sample crown note");
  expect(text()).toContain("0 of 3 answered");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("checkbox", { name: "Suction" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Cotton rolls" }));
  press("Next");
  expect(text()).toContain("Kept dry with Cotton rolls, Suction. Shade Shade.");
  const shade = screen.getByRole("textbox", { name: "Shade" }) as HTMLTextAreaElement;
  expect(shade.value).toBe("A2");
  fireEvent.change(shade, { target: { value: "A3" } });
  enter(shade);
  fireEvent.click(screen.getByRole("radio", { name: "Nothing" }));
  press("Insert");
  expect(insert.mock.calls).toEqual([["Kept dry with Cotton rolls, Suction. Shade A3. Next: Nothing."]]);
  expect(close).toHaveBeenCalledTimes(1);
});

test("an answer that brings in another note: its prompts are asked before the end", async () => {
  await start();
  await pick("Crowns / Sample crown note");
  press("Skip For Now");
  press("Next");
  const filling = screen.getByRole("radio", { name: /^Filling/ });
  fireEvent.click(filling);
  expect(screen.queryByRole("button", { name: "Insert" })).toBeNull();
  fireEvent.doubleClick(filling);
  enter(screen.getByRole("textbox", { name: "Shade" }));
  // What was passed over stays as a prompt, for Edit Auto Note.
  expect(insert).toHaveBeenCalledWith('Kept dry with [Prompt:"Dry"]. Shade A2. Next: Filling\nOne surface, A2.');
});

test("Back shows what was answered, and a click in the text goes to any prompt", async () => {
  await start();
  await pick("Crowns / Sample crown note");
  fireEvent.click(screen.getByRole("checkbox", { name: "Suction" }));
  press("Next");
  press("Back");
  expect((screen.getByRole("checkbox", { name: "Suction" }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(within(screen.getByRole("region", { name: "Note Text" })).getByRole("button", { name: "Visit" }));
  expect(screen.getByRole("radio", { name: "Nothing" })).toBeTruthy();
});

test("the words of a choice can be changed by hand, and a prompt removed unless the practice wants it answered", async () => {
  await start();
  await pick("Crowns / Sample crown note");
  fireEvent.click(screen.getByRole("checkbox", { name: "Suction" }));
  press("More for this prompt");
  fireEvent.click(screen.getByRole("menuitem", { name: "Preview" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Dry" }), { target: { value: "suction only" } });
  press("Next");
  expect(text()).toContain("Kept dry with suction only.");
  press("More for this prompt");
  fireEvent.click(screen.getByRole("menuitem", { name: "Remove Prompt" }));
  expect(text()).toContain("2 of 3 answered");
  cleanup();
  prefs = { ProcNoteSigsBlockedAutoNoteIncomplete: "1" };
  await start();
  await pick("Crowns / Sample crown note");
  press("More for this prompt");
  expect(screen.getByRole("menuitem", { name: /^Remove Prompt/ }).getAttribute("aria-disabled")).toBe("true");
});

test("Edit Auto Note goes through what is still open in a note and gives the whole of it back", async () => {
  await start({ text: 'Done before. Shade [Prompt:"Shade"]\r\nEnd' });
  expect(screen.queryByLabelText("Select Auto Note")).toBeNull();
  enter(screen.getByRole("textbox", { name: "Shade" }));
  expect(insert).toHaveBeenCalledWith("Done before. Shade A2\nEnd");
});

test("a note without prompts is inserted at once, and a second one goes behind it", async () => {
  await start();
  press("Insert");
  expect(insert).not.toHaveBeenCalled();
  await pick("Plain");
  await pick("Small filling");
  enter(screen.getByRole("textbox", { name: "Shade" }));
  expect(insert).toHaveBeenCalledWith("No prompts.\nOne surface, A2");
});

test("Exit asks when something was answered", async () => {
  await start();
  await pick("Crowns / Sample crown note");
  fireEvent.click(screen.getByRole("checkbox", { name: "Suction" }));
  press("Next");
  press("Exit");
  const dialog = await screen.findByRole("dialog", { name: "Abort autonote entry?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(close).not.toHaveBeenCalled();
  press("Exit");
  fireEvent.click(await screen.findByRole("button", { name: "Leave without the auto note" }));
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(insert).not.toHaveBeenCalled();
});
