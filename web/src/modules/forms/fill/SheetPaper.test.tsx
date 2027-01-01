// SPDX-License-Identifier: AGPL-3.0-or-later
// A sheet on its paper: the lines are those of the measure, and the text is still one, as it was typed.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../../ui/testing";
import type { Opened } from "./draft";
import { type Field, fieldOf, paperOf } from "./paper";
import { SheetPaper } from "./SheetPaper";

const text = { FontName: "Arial", FontSize: 10, GrowthBehavior: "DownGlobal" } as const;
const words = "Some words that go over more lines than one in a field of this width, and more of them.";
const story = fieldOf(
  { ...text, FieldType: "InputField", ReportableName: "Your story", XPos: 10, YPos: 40, Width: 100, Height: 30 },
  "story",
);
const fixed = fieldOf(
  { ...text, FieldType: "StaticText", FieldValue: words, XPos: 200, YPos: 40, Width: 100, Height: 30 },
  "fixed",
);
const below = fieldOf({ FieldType: "CheckBox", ReportableName: "Below", XPos: 10, YPos: 90, Width: 10 }, "below");
let now: readonly Field[] = [];
function Sheet({ begun, isLocked = false }: { begun: readonly Field[]; isLocked?: boolean }) {
  const [fields, setFields] = useState(begun);
  now = fields;
  return (
    <SheetPaper
      opened={{ fields: begun, grids: [], pictures: new Map(), sheet: {} } as unknown as Opened}
      fields={fields}
      paper={paperOf({ Width: 850, Height: 1100 })}
      isLocked={isLocked}
      areTextsOpen={false}
      tool="type"
      box={() => null}
      onChange={setFields}
      onText={() => {}}
      onPrompt={() => {}}
    />
  );
}
const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your story" });
/** What is drawn for a text: its lines, beside the text itself. */
const drawn = (of: Element) => [...(of.nextElementSibling?.querySelectorAll("text") ?? [])];
const stored = () => now.find(({ key }) => key === "story")?.FieldValue;
const down = () => screen.getByRole("checkbox").parentElement?.style.top;

test("what is stored is what was typed: the ends of the paper's lines are in neither the field nor the sheet", async () => {
  render(<Sheet begun={[story, fixed, below]} />);
  const begun = down();
  const typed = `${words}\nA line of one's own.  Two spaces, and one at the end `;
  fireEvent.change(field(), { target: { value: typed } });
  expect(drawn(field()).length).toBeGreaterThan(5);
  expect(stored()).toBe(typed);
  // So it is copied too, and read aloud.
  expect(field().value).toBe(typed);
  expect(down()).not.toBe(begun);
  await expectNoAxeFaults();
});

test("one text to mark, to copy and to hear, and its lines are only drawn", () => {
  const { container } = render(<Sheet begun={[story, fixed]} />);
  const paragraph = container.querySelector("p") as HTMLParagraphElement;
  expect(paragraph.childNodes).toHaveLength(1);
  expect(paragraph.textContent).toBe(words);
  const lines = drawn(paragraph);
  expect(lines.length).toBeGreaterThan(4);
  expect(lines.every((line) => line.closest("[aria-hidden=true]"))).toBe(true);
  // A browser that has neither font makes each line as long as it was measured.
  expect(lines.every((line) => Number(line.getAttribute("textLength")) > 0)).toBe(true);
  expect(lines[0]?.getAttribute("lengthAdjust")).toBe("spacingAndGlyphs");
  expect(lines[0]?.closest("g")?.style.fontFamily).toContain("Liberation Sans");
  expect(paragraph.style.fontFamily).toContain("Arial");
});

test("while one types the field stays the same one, with the caret where it is, and a touch keyboard loses no letter", () => {
  render(<Sheet begun={[story, below]} />);
  const typing = field();
  act(() => typing.focus());
  fireEvent.change(typing, { target: { value: words } });
  typing.setSelectionRange(5, 5);
  fireEvent.change(typing, { target: { value: `Some more${words.slice(4)}`, selectionStart: 9, selectionEnd: 9 } });
  expect(field()).toBe(typing);
  expect(document.activeElement).toBe(typing);
  expect(typing.selectionStart).toBe(9);
  // A word that is still being put together, letter by letter, and then another in its place.
  const before = typing.value;
  fireEvent.compositionStart(typing);
  for (const part of ["h", "ho", "hou", "hous"]) {
    fireEvent.compositionUpdate(typing, { data: part });
    fireEvent.input(typing, { target: { value: `${before} ${part}` }, isComposing: true });
    expect(field()).toBe(typing);
    expect(typing.value).toBe(`${before} ${part}`);
  }
  fireEvent.input(typing, { target: { value: `${before} house` }, isComposing: true });
  fireEvent.compositionEnd(typing, { data: "house" });
  expect(typing.value).toBe(`${before} house`);
  expect(stored()).toBe(`${before} house`);
});

test("a locked sheet has the same lines, and its text can still be marked", () => {
  const filled = { ...story, FieldValue: words };
  render(<Sheet begun={[filled]} isLocked />);
  expect(field().readOnly).toBe(true);
  expect(
    drawn(field())
      .map(({ textContent }) => textContent?.trim())
      .join(" "),
  ).toBe(words);
});
