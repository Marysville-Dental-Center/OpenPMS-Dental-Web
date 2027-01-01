// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout while one works on it: what is sent, what is undone, two people at once, and that no stored field is ever lost without a word.
import { expect, test } from "vitest";
import {
  afterSave,
  beginning,
  bodyOf,
  type Draft,
  deletedIn,
  draftOf,
  type FieldDef,
  isUnsaved,
  lostIn,
  settled,
  step,
  stepsTogether,
  together,
  undone,
  type Whole,
  wholeOf,
} from "./draft";

const field = (EFormFieldDefNum: number | undefined, ValueLabel: string, more: object = {}) =>
  ({
    ...(EFormFieldDefNum && { EFormFieldDefNum }),
    FieldType: "TextField",
    ValueLabel,
    Translations: [],
    ...more,
  }) as FieldDef;
const base: Whole = {
  def: { EFormDefNum: 5, Description: "One", MaxWidth: 450, RevID: 3, DateTCreated: "2026-01-01T00:00:00" },
  fields: [field(1, "a"), field(2, "b", { Newer: { x: 1 } }), field(3, "c"), field(4, "d")],
};
const start = draftOf(base);
const words = ({ items }: Draft) => items.map((one) => one.field.ValueLabel).join("");
const withField = (draft: Draft, key: string, change: object): Draft => ({
  ...draft,
  items: draft.items.map((one) => (one.key === key ? { key, field: { ...one.field, ...change } } : one)),
});
const inOrder = (draft: Draft, order: string): Draft => ({
  ...draft,
  items: [...order].map((letter) => {
    const found = draft.items.find((one) => one.field.ValueLabel === letter);
    if (!found) throw new Error(letter);
    return found;
  }),
});

test("read and sent again nothing changes: each field is there with its number alone", () => {
  const stored = {
    EFormDef: base.def,
    Fields: base.fields.map((one, ItemOrder) => ({ ...one, EFormDefNum: 5, ItemOrder })),
  } as never;
  expect(wholeOf(stored)).toEqual(base);
  expect(isUnsaved(base, start)).toBe(false);
  expect(bodyOf(base, start)).toEqual({
    EFormDefNum: 5,
    // The API wants one member at least: as it is stored.
    EFormDef: { Description: "One" },
    Fields: [1, 2, 3, 4].map((EFormFieldDefNum) => ({ EFormFieldDefNum })),
  });
});

test("another order is a change; of a changed field only what has changed goes, and a new one goes whole", () => {
  const moved = inOrder(start, "bacd");
  expect(isUnsaved(base, moved)).toBe(true);
  expect(bodyOf(base, moved).Fields.map((one) => one.EFormFieldDefNum)).toEqual([2, 1, 3, 4]);
  const changed = withField(start, "#2", { Width: 50 });
  const fresh = { ...changed, items: [...changed.items, { key: "new", field: field(undefined, "e") }] };
  expect(bodyOf(base, fresh).Fields.slice(1)).toEqual([
    { EFormFieldDefNum: 2, Width: 50 },
    { EFormFieldDefNum: 3 },
    { EFormFieldDefNum: 4 },
    { FieldType: "TextField", ValueLabel: "e", Translations: [] },
  ]);
  // A layout that somebody else has deleted is made anew, without the numbers.
  const anew = bodyOf(null, start);
  expect(anew).not.toHaveProperty("EFormDefNum");
  expect(anew.EFormDef).toEqual({ Description: "One", MaxWidth: 450 });
  expect(anew.Fields[1]).toEqual({ FieldType: "TextField", ValueLabel: "b", Translations: [], Newer: { x: 1 } });
});

test("a stored field that nobody has taken away is missed before the save", () => {
  const lacking = { ...start, items: start.items.slice(1) };
  expect(lostIn(base, step(beginning(start), lacking))).toBe(1);
  expect(lostIn(base, step(beginning(start), lacking, { deletes: ["#1"] }))).toBe(0);
  const twice = { ...start, items: [...start.items, ...start.items.slice(0, 1)] };
  expect(lostIn(base, step(beginning(start), twice))).toBe(1);
});

test("what stands there again after Undo is missed when it is lost later", () => {
  const without = { ...start, items: start.items.slice(1) };
  const back = undone(step(beginning(start), without, { deletes: ["#1"] }));
  expect(lostIn(base, step(back, without))).toBe(1);
  expect(deletedIn(base, without).map((one) => one.ValueLabel)).toEqual(["a"]);
});

test("new fields get their numbers in every step, by their place, and undoing makes none twice", () => {
  const two = { ...start, items: [...start.items] };
  two.items.splice(1, 0, { key: "n1", field: field(undefined, "x") }, { key: "n2", field: field(undefined, "y") });
  const steps = step(beginning(start), two);
  const answer: Whole = {
    def: { ...base.def, RevID: 4 },
    fields: two.items.map(({ field: one }, at) => ({ ...one, EFormFieldDefNum: one.EFormFieldDefNum ?? 90 + at })),
  };
  const after = afterSave(steps, two, answer);
  expect(after.now.items.map(({ key, field: one }) => [key, one.EFormFieldDefNum])).toEqual([
    ["#1", 1],
    ["n1", 91],
    ["n2", 92],
    ["#2", 2],
    ["#3", 3],
    ["#4", 4],
  ]);
  expect(isUnsaved(answer, after.now)).toBe(false);
  // Undone after the save they are taken away on purpose.
  const back = undone(after);
  expect(words(back.now)).toBe("abcd");
  expect(lostIn(answer, back)).toBe(0);
});

test("two people: what only one has changed stays of both, and what both have changed is asked", () => {
  const mine = withField(withField(start, "#1", { Width: 10 }), "#3", { Width: 30 });
  const theirs: Whole = {
    def: { ...base.def, MaxWidth: 600 },
    fields: [
      base.fields[0],
      { ...base.fields[1], Width: 20 },
      { ...base.fields[2], Width: 31 },
      field(9, "n"),
    ] as FieldDef[],
  };
  const { draft, clashes } = together(base, { ...mine, def: { ...mine.def, Description: "Mine" } }, theirs);
  expect(draft.def).toMatchObject({ Description: "Mine", MaxWidth: 600 });
  expect(words(draft)).toBe("abcn");
  expect(draft.items.map((one) => one.field.Width)).toEqual([10, 20, 30, undefined]);
  expect(clashes).toMatchObject([{ id: "#3", of: "field", mine: { Width: 30 }, theirs: { Width: 31 } }]);
  const [clash] = clashes;
  const chosen = clash && settled(step(beginning(start), draft), clash, false);
  expect(chosen?.now.items[2]?.field.Width).toBe(31);
});

test("one that I have changed and they have deleted is asked about, and is a new one if it stays", () => {
  const mine = withField(start, "#2", { Width: 5 });
  const theirs = { ...base, fields: base.fields.filter((one) => one.EFormFieldDefNum !== 2) };
  const { draft, clashes } = together(base, mine, theirs);
  expect(clashes).toMatchObject([{ id: "#2", theirs: null }]);
  expect(draft.items.find(({ key }) => key === "#2")?.field).not.toHaveProperty("EFormFieldDefNum");
  // Deleted by me and changed by them.
  const other = together(
    base,
    { ...start, items: start.items.slice(1) },
    { ...base, fields: [{ ...field(1, "a"), Width: 7 }, ...base.fields.slice(1)] },
  );
  expect(other.clashes).toMatchObject([{ id: "#1", mine: null, theirs: { Width: 7 } }]);
  expect(words(other.draft)).toBe("bcd");
});

test("the order is a thing of its own: who alone has moved something is followed, and of two orders theirs counts until I say mine", () => {
  const order = (letters: string): Whole => ({
    ...base,
    fields: [...letters].map((letter) => base.fields.find((one) => one.ValueLabel === letter) ?? field(9, letter)),
  });
  // Only I have moved; they have a new one behind b.
  const alone = together(base, inOrder(start, "dabc"), order("abncd"));
  expect([words(alone.draft), alone.clashes]).toEqual(["dabnc", []]);
  // Only they have; I have a new one behind c.
  const mine = { ...start, items: start.items.toSpliced(3, 0, { key: "k", field: field(undefined, "z") }) };
  expect(words(together(base, mine, order("cabd")).draft)).toBe("czabd");
  const both = together(base, inOrder(start, "dabc"), order("bacd"));
  expect(words(both.draft)).toBe("bacd");
  const [clash] = both.clashes;
  expect(clash?.of).toBe("order");
  const steps = step(beginning(start), both.draft);
  expect(clash && words(settled(steps, clash, true).now)).toBe("dabc");
  expect(clash && settled(steps, clash, false)).toBe(steps);
  // Moved alike: nothing to ask.
  expect(together(base, inOrder(start, "bacd"), order("bacd")).clashes).toEqual([]);
});

test("undoing after both were put together takes back only what is mine", () => {
  const steps = step(beginning(start), withField(start, "#1", { Width: 10 }));
  const theirs = {
    ...base,
    fields: [base.fields[0], { ...base.fields[1], Width: 20 }, ...base.fields.slice(2)] as FieldDef[],
  };
  const back = undone(stepsTogether(base, steps, theirs).steps);
  expect(back.now.items.map((one) => one.field.Width)).toEqual([undefined, 20, undefined, undefined]);
  expect(isUnsaved(theirs, back.now)).toBe(false);
});
