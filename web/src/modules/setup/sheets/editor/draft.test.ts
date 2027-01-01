// SPDX-License-Identifier: AGPL-3.0-or-later
// That nothing of a layout is ever lost: what is sent, the count before it, undoing across a save, and two people at one layout.
import { expect, test } from "vitest";
import {
  afterSave,
  beginning,
  bodyOf,
  type Draft,
  draftOf,
  type FieldDef,
  isUnsaved,
  lostIn,
  redone,
  step,
  stepsTogether,
  together,
  undone,
  type Whole,
  withTheirs,
} from "./draft";

const field = (SheetFieldDefNum: number, more: object = {}): FieldDef =>
  ({
    SheetFieldDefNum,
    SheetDefNum: 5,
    FieldType: "StaticText",
    FieldValue: `text ${SheetFieldDefNum}`,
    XPos: 10,
    ...more,
  }) as FieldDef;
/** One of its fields is of a kind that nobody knows here, with a member that nobody knows. */
const odd = field(3, { FieldType: "SomethingNew", Odd: { deep: [1] } });
const base: Whole = {
  SheetDef: { SheetDefNum: 5, Description: "One", SheetType: "Consent", Width: 850, RevID: 3, DateTCreated: null },
  Fields: [field(1), field(2, { Language: "spa" }), odd],
};
const start = () => beginning(draftOf(base));
const withField = (draft: Draft, key: string, to: object): Draft => ({
  ...draft,
  items: draft.items.map((item) => (item.key === key ? { key, field: { ...item.field, ...to } } : item)),
});
const without = (draft: Draft, key: string): Draft => ({
  ...draft,
  items: draft.items.filter((one) => one.key !== key),
});
const adding = (draft: Draft, key: string, FieldValue: string): Draft => ({
  ...draft,
  items: [...draft.items, { key, field: { FieldType: "StaticText", FieldValue } }],
});
const fieldsOf = (draft: Draft) => draft.items.map((one) => one.field);

test("of what is stored only what has changed is sent, and every field is named", () => {
  const draft = { ...withField(draftOf(base), "#1", { XPos: 20 }), def: { ...base.SheetDef, Width: 900 } };
  expect(bodyOf(base, draft)).toEqual({
    SheetDefNum: 5,
    SheetDef: { Width: 900 },
    Fields: [{ XPos: 20, SheetFieldDefNum: 1 }, { SheetFieldDefNum: 2 }, { SheetFieldDefNum: 3 }],
  });
  expect(isUnsaved(base, draftOf(base))).toBe(false);
  expect(isUnsaved(base, draft)).toBe(true);
  // The server's own isn't sent, and a whole new one has no numbers.
  const anew = bodyOf(null, draft);
  expect(anew).not.toHaveProperty("SheetDefNum");
  expect(anew.SheetDef).not.toHaveProperty("RevID");
  expect(anew.Fields[2]).toMatchObject({ FieldType: "SomethingNew", Odd: { deep: [1] } });
  expect(anew.Fields.some((one) => "SheetFieldDefNum" in one)).toBe(false);
});

test("a field that is gone without anybody having taken it away is counted before a save", () => {
  const steps = start();
  expect(lostIn(base, steps)).toBe(0);
  // A step that forgets one.
  expect(lostIn(base, step(steps, without(steps.now, "#3")))).toBe(1);
  expect(lostIn(base, step(steps, without(steps.now, "#3"), { deletes: ["#3"] }))).toBe(0);
  // One number twice.
  const twice = { ...steps.now, items: [...steps.now.items, { key: "x", field: field(1) }] };
  expect(lostIn(base, step(steps, twice))).toBe(1);
});

test("steps are undone and done again, and typing in one field is one of them", () => {
  let steps = start();
  const name = (Description: string) => ({ ...steps.now, def: { ...steps.now.def, Description } });
  for (const one of ["T", "Tw", "Two"]) steps = step(steps, name(one), { typing: "Description" });
  steps = step(steps, withField(steps.now, "#1", { XPos: 99 }));
  expect(steps.past).toHaveLength(2);
  steps = undone(undone(steps));
  expect(steps.now.def.Description).toBe("One");
  expect(isUnsaved(base, steps.now)).toBe(false);
  steps = redone(redone(steps));
  expect([steps.now.def.Description, steps.now.items[0]?.field.XPos]).toEqual(["Two", 99]);
  expect(redone(steps)).toBe(steps);
  for (let at = 0; at < 150; at++) steps = step(steps, name(`${at}`));
  expect(steps.past.length).toBeGreaterThanOrEqual(100);
});

test("a new field gets its number in every step, so that undoing across a save makes none twice and loses none", () => {
  let steps = start();
  steps = step(steps, adding(steps.now, "new-1", "first"));
  steps = step(steps, adding(steps.now, "new-2", "second"));
  const sent = steps.now;
  const answer: Whole = {
    SheetDef: { ...base.SheetDef, RevID: 4 },
    Fields: [...base.Fields, field(11, { FieldValue: "first" }), field(12, { FieldValue: "second" })],
  };
  steps = afterSave(steps, sent, base, answer);
  expect(isUnsaved(answer, steps.now)).toBe(false);
  // Without the second one: it was taken away by undoing, and only it.
  steps = undone(steps);
  expect(lostIn(answer, steps)).toBe(0);
  expect(bodyOf(answer, steps.now).Fields.map((one) => one.SheetFieldDefNum)).toEqual([1, 2, 3, 11]);
  // Its key is as before, so that it stays chosen.
  expect(steps.now.items.at(-1)?.key).toBe("new-1");
  steps = redone(steps);
  expect(fieldsOf(steps.now).map((one) => one.SheetFieldDefNum)).toEqual([1, 2, 3, 11, 12]);
});

test("one that is deleted after it got its number, or while it got it, isn't missed", () => {
  const added = step(start(), adding(draftOf(base), "new-1", "first"));
  const answer: Whole = { ...base, Fields: [...base.Fields, field(11, { FieldValue: "first" })] };
  const after = afterSave(added, added.now, base, answer);
  expect(lostIn(answer, step(after, without(after.now, "new-1"), { deletes: ["new-1"] }))).toBe(0);
  expect(lostIn(answer, step(after, without(after.now, "new-1")))).toBe(1);
  const meanwhile = step(added, without(added.now, "new-1"), { deletes: ["new-1"] });
  expect(lostIn(answer, afterSave(meanwhile, added.now, base, answer))).toBe(0);
});

test("what is typed while a save is on its way stays", () => {
  const steps = step(start(), withField(draftOf(base), "#1", { XPos: 20 }));
  const typed = step(steps, withField(steps.now, "#1", { XPos: 30 }));
  const answer = { ...base, Fields: fieldsOf(steps.now) };
  const after = afterSave(typed, steps.now, base, answer);
  expect(after.now.items[0]?.field.XPos).toBe(30);
  expect(isUnsaved(answer, after.now)).toBe(true);
});

test("two people at one layout: each keeps what only they have changed", () => {
  const mine = { ...withField(draftOf(base), "#1", { XPos: 20 }), def: { ...base.SheetDef, Description: "Mine" } };
  const theirs: Whole = {
    SheetDef: { ...base.SheetDef, Width: 700, RevID: 4 },
    Fields: [field(1), field(2, { Language: "spa", XPos: 77 }), field(4)],
  };
  const { draft, clashes } = together(base, mine, theirs);
  expect(clashes).toEqual([]);
  expect(draft.def).toMatchObject({ Description: "Mine", Width: 700, RevID: 4 });
  // The third was deleted there and untouched here; the fourth is new there.
  expect(fieldsOf(draft).map((one) => [one.SheetFieldDefNum, one.XPos])).toEqual([
    [1, 20],
    [2, 77],
    [4, 10],
  ]);
  expect(lostIn(theirs, beginning(draft))).toBe(0);
});

test("where both changed the same, one chooses, also between changed and deleted", () => {
  const first = { ...withField(draftOf(base), "#1", { XPos: 20 }), def: { ...base.SheetDef, Width: 900 } };
  const steps = step(step(start(), first), without(first, "#2"), { deletes: ["#2"] });
  const theirs: Whole = {
    SheetDef: { ...base.SheetDef, Width: 700 },
    Fields: [field(2, { Language: "spa", XPos: 77 }), odd],
  };
  const both = stepsTogether(base, steps, theirs);
  expect(both.clashes.map(({ id, of }) => [id, of])).toEqual([
    ["Width", "property"],
    ["#1", "field"],
    ["#2", "field"],
  ]);
  // Mine stands until somebody chooses: the first one is made anew, as it is gone there; the second stays deleted.
  const body = bodyOf(theirs, both.steps.now);
  expect(body).toMatchObject({
    SheetDef: { Width: 900 },
    Fields: [{ FieldValue: "text 1", XPos: 20 }, { SheetFieldDefNum: 3 }],
  });
  expect(body.Fields[0]).not.toHaveProperty("SheetFieldDefNum");
  expect(lostIn(theirs, both.steps)).toBe(0);
  const settled = both.clashes.reduce(withTheirs, both.steps);
  expect(isUnsaved(theirs, settled.now)).toBe(false);
  expect(lostIn(theirs, settled)).toBe(0);
  // Undoing all of one's own never takes back what the other one did.
  expect(isUnsaved(theirs, undone(undone(both.steps)).now)).toBe(false);
});
