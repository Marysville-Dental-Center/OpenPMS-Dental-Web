// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  type Answer,
  type Answers,
  type Blank,
  blanksOf,
  bookOf,
  chosenIn,
  hasPrompts,
  insertAt,
  joined,
  listed,
  noteIn,
  read,
  show,
  textOf,
} from "./autoNotes";

const note = (AutoNoteNum: number, AutoNoteName: string, MainText: string, Category: number | null = null) => ({
  AutoNoteNum,
  AutoNoteName,
  MainText,
  Category,
  ProcCodes: "",
});
const control = (Descript: string, ControlType: string, ControlOptions: string) => ({
  AutoNoteControlNum: 1,
  Descript,
  ControlType,
  ControlLabel: `${Descript}?`,
  ControlOptions,
});
const notes = [
  note(1, "Crown", 'Crown. Shade [Prompt:"Shade"], dry with [Prompt:"Dry"].\r\nNext: [Prompt:"Next"]'),
  note(2, "Filling {small}", 'One surface, [Prompt:"Shade"].\r\n'),
];
const controls = [
  control("Shade", "Text", "A2"),
  control("Dry", "MultiResponse", "Cotton rolls\r\nSuction\r\nClamp, small\r\n"),
  control("Next", "OneResponse", "Nothing\r\nFilling: {Filling {small}}\r\nCheck: {No such note}"),
  control("Old", "ListBox", ""),
];
const book = bookOf(notes, controls);
const pieces = (text: string, procedures: readonly string[] | null = null) => read(text, "1", book, procedures);
const crown = pieces(notes[0]?.MainText ?? "");
const look = (answers: Answers = new Map()) => show(crown, answers, book, null);
const ids = (answers?: Answers) => blanksOf(look(answers)).map(({ id }) => id);

test("prompts are found in their places; one that the practice doesn't have stays as text", () => {
  expect(blanksOf(look()).map(({ prompt }) => prompt.name)).toEqual(["Shade", "Dry", "Next"]);
  expect(pieces('A [Prompt:"Unknown"] b [Prompt:"Old"] c')).toEqual(['A [Prompt:"Unknown"] b [Prompt:"Old"] c']);
  expect(hasPrompts(textOf(look()))).toBe(true);
  expect(hasPrompts("[Prompt: none]")).toBe(false);
});

test("an answer takes the place of its prompt; what is passed over stays, what is removed goes", () => {
  const [shade = "", dry = "", next = ""] = ids();
  const answers: Answers = new Map<string, Answer>([
    [shade, { words: "A3" }],
    [dry, "open"],
    [next, "removed"],
  ]);
  expect(textOf(look(answers))).toBe('Crown. Shade A3, dry with [Prompt:"Dry"].\nNext: ');
});

test("the words of an answer are never read for prompts again", () => {
  const [shade = ""] = ids();
  expect(blanksOf(look(new Map([[shade, { words: '[Prompt:"Dry"]' }]])))).toHaveLength(3);
});

test("an answer can bring in another auto note, whose prompts are asked next", () => {
  const next = ids()[2] ?? "";
  const answers: Answers = new Map([[next, { words: "Filling: {Filling {small}}" }]]);
  const shown = look(answers);
  expect(textOf(shown)).toMatch(/Next: Filling\nOne surface, \[Prompt:"Shade"\]\.$/);
  expect(blanksOf(shown).map(({ prompt }) => prompt.name)).toEqual(["Shade", "Dry", "Next", "Shade"]);
  // Another place, another answer.
  expect(new Set(ids(answers)).size).toBe(4);
});

test("the name of a note in an answer, also with braces in it", () => {
  expect(noteIn("Filling: {Filling {small}}", book)).toBe("Filling {small}");
  expect(noteIn("{Crown}", book)).toBe("Crown");
  expect(noteIn("Check: {No such note}", book)).toBe("");
  expect(noteIn("} {", book)).toBe("");
});

test("several answers stand in the order of the list, and are chosen again when one comes back", () => {
  const { prompt } = blanksOf(look())[1] as Blank;
  const words = joined(prompt, new Set(["Suction", "Cotton rolls"]));
  expect(words).toBe("Cotton rolls, Suction");
  expect([...chosenIn(prompt, words)]).toEqual(["Cotton rolls", "Suction"]);
  expect([...chosenIn(prompt, "Clamp, small")]).toEqual(["Clamp, small"]);
});

test("Completed Procedures answers itself, waits while nothing is completed, and goes where there are no procedures", () => {
  const text = 'Done:\n[Prompt:"Completed Procedures"]';
  expect(pieces(text, ["#4-MO-Fil", "Cl"])).toEqual(["Done:\n#4-MO-Fil\nCl"]);
  expect(pieces(text, [])).toEqual([text]);
  expect(pieces(text, null)).toEqual(["Done:\n"]);
  // A name with $ is no pattern.
  expect(pieces(text, ["$& x"])).toEqual(["Done:\n$& x"]);
  const own = bookOf(notes, [...controls, control("Completed Procedures", "Text", "")]);
  expect(read(text, "1", own, ["Cl"])).toHaveLength(2);
});

test("all auto notes by their folders, those without one last; a folder that is hidden or in itself does no harm", () => {
  const folder = (DefNum: number, ItemName: string, ItemOrder: number, ItemValue = "", IsHidden = false) =>
    ({ DefNum, Category: "AutoNoteCats", ItemName, ItemOrder, ItemValue, IsHidden }) as Parameters<
      typeof listed
    >[1][number];
  const all = [
    note(1, "B", "", 11),
    note(2, "A", "", 11),
    note(3, "Free", ""),
    note(4, "C", "", 12),
    note(5, "D", "", 13),
  ];
  const folders = [folder(11, "Crowns", 2), folder(12, "Small", 1, "11"), folder(13, "Gone", 3, "", true)];
  expect(listed(all, folders).map(({ text }) => text)).toEqual([
    "Crowns / Small / C",
    "Crowns / A",
    "Crowns / B",
    "D",
    "Free",
  ]);
  expect(listed(all, [folder(11, "Round", 1, "11")]).map(({ text }) => text)).toEqual(
    ["A", "B", "C", "D", "Free"].toSorted(),
  );
});

test("words go in where the cursor was", () => {
  expect(insertAt("ac", "b", 1)).toBe("abc");
  expect(insertAt("ab", "c")).toBe("abc");
  expect(insertAt("ab", "c", 99)).toBe("abc");
});
