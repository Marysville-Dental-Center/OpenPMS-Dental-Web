// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import {
  bodyOf,
  boxOf,
  copyOf,
  type Draft,
  draftOf,
  hasNewValues,
  isChanged,
  isHandSaveDue,
  isLocked,
  missingIn,
  newSheet,
  openedOf,
  overwriting,
  type Signing,
  withFields,
  wrongState,
} from "./draft";
import { drawingOf, smaller } from "./paper";

type Stored = Schemas["SheetField"];
const fields: Stored[] = [
  { SheetFieldNum: 1, FieldType: "StaticText", FieldValue: " Name ", FontSize: 10 },
  {
    SheetFieldNum: 2,
    FieldType: "InputField",
    FieldName: "misc",
    ReportableName: "Pills",
    FieldValue: "a\r\nb",
    FontSize: 10,
  },
  { SheetFieldNum: 3, FieldType: "CheckBox", FieldName: "misc", FieldValue: "" },
  { SheetFieldNum: 4, FieldType: "SigBox", FieldValue: "" },
  { SheetFieldNum: 5, FieldType: "Drawing", FieldValue: "1,1;2,2" },
  {
    SheetFieldNum: 6,
    FieldType: "InputField",
    FieldName: "note",
    FieldValue: "AutoNoteNum:9",
    IsLocked: true,
    FontSize: 10,
  },
];
const sheet = {
  SheetNum: 7,
  SheetType: "PatientForm",
  PatNum: 912,
  Description: "Form",
  DateTimeSheet: "2027-01-11T09:00:00-08:00",
  ShowInTerminal: 2,
  DateTimeSubmitted: "2027-01-10T09:00:00-08:00",
  SheetDefNum: 72,
  InternalNote: "",
} as Schemas["Sheet"];
const notes = new Map([[9, "Asked"]]);
const open = (isSigned = false, own = fields) =>
  openedOf(
    { Sheet: sheet, Fields: own, Signatures: [{ SheetFieldNum: 4, IsSigned: isSigned, Valid: isSigned || null }] },
    '"1"',
    notes,
  );
const put = (draft: Draft, key: string, FieldValue: string) =>
  withFields(
    draft,
    draft.fields.map((one) => (one.key === key ? { ...one, FieldValue } : one)),
  );
const signed = (more: Partial<Signing> = {}): Signing => ({
  strokes: [
    [
      [1, 1],
      [2, 2],
    ],
  ],
  isElectronic: false,
  isCleared: false,
  signer: null,
  ...more,
});
const signer = (UserNum: number) => ({ SignerId: `s${UserNum}`, User: { UserNum, UserName: "Dr" } });

test("an open sheet has nothing to save, also where an auto note took its place", () => {
  const opened = open();
  const draft = draftOf(opened);
  expect(opened.fields[5]?.FieldValue).toBe("Asked");
  expect(bodyOf(opened, draft, 1)).toBeNull();
  expect(isChanged(opened, draft)).toBe(false);
  // The same words with the other line ends are the same words.
  expect(bodyOf(opened, put(draft, "2", "a\nb"), 1)).toBeNull();
});

test("a save sends what has changed, and of the other fields the number", () => {
  const opened = open();
  const draft = put(draftOf(opened), "2", "a\nc ");
  expect(bodyOf(opened, { ...draft, head: { ...draft.head, InternalNote: "x\ny" } }, 1)).toEqual({
    SheetNum: 7,
    Sheet: { InternalNote: "x\r\ny" },
    Fields: [
      { SheetFieldNum: 1 },
      { SheetFieldNum: 2, FieldValue: "a\r\nc" },
      { SheetFieldNum: 3 },
      { SheetFieldNum: 4 },
      { SheetFieldNum: 5 },
      { SheetFieldNum: 6, FieldValue: "Asked" },
    ],
  });
  const onlyHead = { ...draftOf(opened), head: { ...opened.head, Description: "Other" } };
  expect(bodyOf(opened, onlyHead, 1)).toEqual({ SheetNum: 7, Sheet: { Description: "Other" } });
  expect(bodyOf(opened, draftOf(opened), 1, { RequiredSkipped: true, ToKiosk: true })).toEqual({
    SheetNum: 7,
    Sheet: {},
    RequiredSkipped: true,
    ToKiosk: true,
  });
  const small = withFields(draftOf(opened), smaller(opened.fields));
  expect(bodyOf(opened, small, 1)?.Fields?.[0]).toEqual({ SheetFieldNum: 1, FontSize: 9.5 });
});

test("a drawing that is erased is left out, and a new one has no number", () => {
  const opened = open();
  const without = withFields(
    draftOf(opened),
    opened.fields.filter(({ key }) => key !== "5"),
  );
  expect(bodyOf(opened, without, 1)?.Fields?.map(({ SheetFieldNum }) => SheetFieldNum)).toEqual([1, 2, 3, 4, 6]);
  const more = withFields(draftOf(opened), [
    ...opened.fields,
    drawingOf(
      [
        [3, 3],
        [4, 4],
      ],
      "n",
    ),
  ]);
  expect(bodyOf(opened, more, 1)?.Fields?.at(-1)).toMatchObject({ FieldType: "Drawing", FieldValue: "3,3;4,4" });
  expect(bodyOf(opened, more, 1)?.Fields?.at(-1)).not.toHaveProperty("key");
});

test("a signed sheet is locked, and another value takes its signature", () => {
  const opened = open(true);
  const draft = draftOf(opened);
  expect(isLocked(opened, draft)).toBe(true);
  expect(boxOf(opened, draft, "4")).toEqual({ is: "stored", isValid: true });
  const unlocked = { ...draft, isUnlocked: true };
  expect(isLocked(opened, unlocked)).toBe(false);
  expect(bodyOf(opened, unlocked, 1)).toBeNull();
  const changed = put(unlocked, "3", "X");
  expect(boxOf(opened, changed, "4")).toEqual({ is: "going" });
  expect(bodyOf(opened, changed, 1)).toMatchObject({ ClearSignatures: true });
  // As it was before: the signature still holds.
  const back = put(changed, "3", "");
  expect([hasNewValues(opened, back), boxOf(opened, back, "4").is, bodyOf(opened, back, 1)]).toEqual([
    false,
    "stored",
    null,
  ]);
});

test("another value takes what was signed here too, and the last box can be signed while the others stay", () => {
  const two = [...fields, { SheetFieldNum: 8, FieldType: "SigBox", FieldValue: "" } as Stored];
  const opened = open(true, two);
  const draft = { ...draftOf(opened), signing: new Map([["8", signed()]]) };
  const body = bodyOf(opened, draft, 1);
  expect(body?.Fields?.at(-1)).toEqual({
    SheetFieldNum: 8,
    Signature: {
      Strokes: [
        [
          [1, 1],
          [2, 2],
        ],
      ],
      BoxWidth: 362,
      BoxHeight: 79,
    },
  });
  // Nothing of the values, not even the text of the auto note: that would be another sheet than the one that was signed.
  expect(body?.Fields?.[5]).toEqual({ SheetFieldNum: 6 });
  expect(body).not.toHaveProperty("ClearSignatures");
  expect(put(draft, "3", "X").signing.size).toBe(0);
});

test("with another person each box says who signs in it", () => {
  const opened = open(false, [...fields, { SheetFieldNum: 8, FieldType: "SigBox", FieldValue: "" } as Stored]);
  const signing = new Map([
    ["4", signed({ strokes: [], isElectronic: true, signer: signer(5) })],
    ["8", signed()],
  ]);
  const sent = bodyOf(opened, { ...draftOf(opened), signing }, 1)?.Fields ?? [];
  expect(sent[3]).toEqual({ SheetFieldNum: 4, Signature: { Digital: true, SignerUserNum: 5 } });
  expect(sent[6]?.Signature).toMatchObject({ SignerUserNum: 1 });
  const cleared = new Map([["4", signed({ strokes: [], isCleared: true })]]);
  const stored = open(true);
  const body = bodyOf(stored, { ...draftOf(stored), isUnlocked: true, signing: cleared }, 1);
  expect(body).toMatchObject({ ClearSignatures: true });
  expect(body?.Fields?.[3]?.Signature).toEqual({ Clear: true });
});

test("a new sheet goes whole, as the layout has it where nobody typed", () => {
  const Fields = fields.map(({ SheetFieldNum: _, ...one }) => one);
  const { SheetNum: __, ...Sheet } = sheet;
  const opened = newSheet({ Sheet, Fields, Grids: [] }, notes);
  const draft = { ...draftOf(opened), signing: new Map([["new 3", signed()]]) };
  const body = bodyOf(opened, draft, 1);
  expect(body?.SheetNum).toBeUndefined();
  expect(body?.Sheet).toMatchObject({ PatNum: 912, SheetDefNum: 72, IsDeleted: false });
  expect(body?.Fields?.map(({ FieldValue }) => FieldValue)).toEqual([
    " Name ",
    "a\r\nb",
    "",
    undefined,
    "1,1;2,2",
    "Asked",
  ]);
  expect(body?.Fields?.[3]?.Signature).toBeDefined();
  expect([isChanged(opened, draftOf(opened)), isChanged(opened, draft)]).toEqual([false, true]);
});

test("a copy has the same answers, of now, and nobody has signed it or given it in", () => {
  const Fields = fields.map((one) => (one.FieldType === "SigBox" ? { ...one, FieldValue: "0abc" } : one));
  const copy = copyOf({ Sheet: sheet, Fields, Signatures: [] }, "2027-01-12T10:00:00-08:00", notes);
  expect(copy).toMatchObject({ SheetNum: null, from: { SheetNum: 7, IsPreFill: false }, pictures: { SheetNum: 7 } });
  expect(copy.head).toMatchObject({
    DateTimeSheet: "2027-01-12T10:00:00-08:00",
    ShowInTerminal: 0,
    DateTimeSubmitted: null,
  });
  expect(JSON.stringify(bodyOf(copy, draftOf(copy), 1))).not.toContain("0abc");
});

test("what must be there, and what is wrong", () => {
  const required = (at: number, more: Partial<Stored>) =>
    fields.map((one, index) => (index === at ? { ...one, IsRequired: true, ...more } : one));
  const say = (own: Stored[], isSigned = false) => {
    const opened = open(isSigned, own);
    return missingIn(opened, draftOf(opened))?.text;
  };
  expect(say(fields)).toBeUndefined();
  expect(say(required(1, { FieldValue: " " }))).toBe("You must enter a value for Pills before continuing.");
  expect(say(required(1, { FieldValue: "", FieldName: "City" }))).toBe(
    "You must enter a value for City before continuing.",
  );
  expect(say(required(2, {}))).toBe("You must check the required checkbox.");
  expect(say(required(2, { RadioButtonGroup: "Care" }))).toBe("You must select a value for radio button group 'Care'.");
  expect([say(required(3, {})), say(required(3, {}), true)]).toEqual(["Signature required", undefined]);
  const state = (FieldValue: string, SheetType = "PatientForm") => {
    const opened = open(false, [{ SheetFieldNum: 9, FieldType: "InputField", FieldName: "State", FieldValue }]);
    return wrongState({ ...opened, sheet: { ...sheet, SheetType } as Schemas["Sheet"] }, draftOf(opened))?.key;
  };
  expect([state("OR"), state(""), state("Ore"), state("Ore", "Consent")]).toEqual([
    undefined,
    undefined,
    "9",
    undefined,
  ]);
});

test("the answers that somebody else changed meanwhile are written over by all that shows here, so that a signature stands for what its signer saw", () => {
  const opened = open();
  const draft = { ...draftOf(opened), signing: new Map([["4", signed()]]) };
  const theirs = fields.map((one) => (one.SheetFieldNum === 2 ? { ...one, FieldValue: "other" } : one));
  const fresh = openedOf(
    {
      Sheet: { ...sheet, Description: "Renamed" },
      Fields: [...theirs, { SheetFieldNum: 8, FieldType: "Drawing", FieldValue: "3,3;4,4" }],
      Signatures: [{ SheetFieldNum: 4, IsSigned: true, Valid: true }],
    },
    '"2"',
    notes,
  );
  const body = bodyOf(fresh, overwriting(opened, draft, fresh), 1);
  // Nobody has touched the name here.
  expect(body?.Sheet).toEqual({});
  expect(body?.ClearSignatures).toBe(true);
  expect(body?.Fields?.[1]).toEqual({ SheetFieldNum: 2, FieldValue: "a\r\nb" });
  expect(body?.Fields?.[3]?.Signature).toBeDefined();
  // What was drawn by them goes too.
  expect(body?.Fields?.some((one) => one.SheetFieldNum === 8)).toBe(false);
});

test("beside the paper only what was changed here is written over what somebody else changed meanwhile", () => {
  const opened = open();
  const first = draftOf(opened);
  const draft = { ...first, head: { ...first.head, InternalNote: "Called" } };
  const fresh = (changes: Partial<Schemas["Sheet"]>) =>
    openedOf({ Sheet: { ...sheet, ...changes }, Fields: fields, Signatures: [] }, '"2"', notes);
  // The patient has finished it in the kiosk, and somebody has written a note.
  const theirs = fresh({ ShowInTerminal: 0, InternalNote: "Theirs", PatNum: 913 });
  expect(bodyOf(theirs, overwriting(opened, draft, theirs), 1)?.Sheet).toEqual({ InternalNote: "Called" });
  const deleted = fresh({ IsDeleted: true });
  expect(bodyOf(deleted, overwriting(opened, first, deleted), 1)?.Sheet).toEqual({ IsDeleted: false });
});

test("on a sheet that is locked here the answers of somebody else stay, with the signature over them", () => {
  const opened = open(true);
  const first = draftOf(opened);
  const draft = { ...first, head: { ...first.head, InternalNote: "Called" } };
  const fresh = openedOf(
    {
      Sheet: sheet,
      Fields: fields.map((one) => (one.SheetFieldNum === 2 ? { ...one, FieldValue: "other" } : one)),
      Signatures: [{ SheetFieldNum: 4, IsSigned: true, Valid: true }],
    },
    '"2"',
    notes,
  );
  const body = bodyOf(fresh, overwriting(opened, draft, fresh), 1);
  expect(body).toEqual({ SheetNum: 7, Sheet: { InternalNote: "Called" } });
  // Who has unlocked it writes what shows here.
  const unlocked = bodyOf(fresh, overwriting(opened, { ...draft, isUnlocked: true }, fresh), 1);
  expect([unlocked?.Fields?.[1]?.FieldValue, unlocked?.ClearSignatures]).toEqual(["a\r\nb", true]);
});

test("of a patient goes only what they have filled in", () => {
  const opened = open();
  const body = bodyOf(opened, put(draftOf(opened), "2", "c"), 1, { InKiosk: true });
  const numbers = fields.map(({ SheetFieldNum }) => ({ SheetFieldNum }));
  // Each field is there by its number, and the auto note waits for the staff.
  expect(body).toEqual({
    SheetNum: 7,
    Sheet: {},
    Fields: numbers.map((one) => (one.SheetFieldNum === 2 ? { ...one, FieldValue: "c" } : one)),
    InKiosk: true,
  });
});

test("before a patient gets it, the staff stores the text of an auto note in place of its number", () => {
  const opened = open();
  // By itself the number is nothing to save.
  expect(bodyOf(opened, draftOf(opened), 1)).toBeNull();
  expect(isHandSaveDue(opened, draftOf(opened))).toBe(true);
  expect(bodyOf(opened, draftOf(opened), 1, { isForHand: true, RequiredSkipped: true })).toEqual({
    SheetNum: 7,
    Sheet: {},
    Fields: fields.map(({ SheetFieldNum }) =>
      SheetFieldNum === 6 ? { SheetFieldNum, FieldValue: "Asked" } : { SheetFieldNum },
    ),
    RequiredSkipped: true,
  });
  // What is signed stays as it was signed, and without an auto note there is nothing to do.
  const signed = open(true);
  expect(isHandSaveDue(signed, draftOf(signed))).toBe(false);
  const without = open(false, fields.slice(0, -1));
  expect(isHandSaveDue(without, draftOf(without))).toBe(false);
});

test("a patient clears no signature, and isn't asked for what the practice signs", () => {
  const opened = open(true);
  const draft = { ...put(draftOf(opened), "2", "c"), isUnlocked: true };
  expect(bodyOf(opened, draft, 1)?.ClearSignatures).toBe(true);
  expect(bodyOf(opened, draft, 1, { InKiosk: true })?.ClearSignatures).toBeUndefined();
  const practice = open(false, [{ SheetFieldNum: 4, FieldType: "SigBoxPractice", FieldValue: "", IsRequired: true }]);
  expect(missingIn(practice, draftOf(practice))?.text).toBe("Signature required");
  expect(missingIn(practice, draftOf(practice), true)).toBeNull();
});

const image = {
  SheetFieldNum: 8,
  FieldType: "PatImage" as const,
  FieldName: "81",
  FieldValue: "61",
  XPos: 10,
  YPos: 20,
  Width: 100,
  Height: 80,
};
const changedImage = (isSigned: boolean, more: object): [ReturnType<typeof open>, Draft] => {
  const opened = open(isSigned, [...fields, image]);
  const draft = draftOf(opened);
  const changed = draft.fields.map((one) => (one.key === "8" ? { ...one, ...more } : one));
  return [opened, { ...withFields(draft, changed), isUnlocked: isSigned }];
};

test("an image of the patient: another one with its category, another place, and one that is deleted", () => {
  const sent = ([opened, draft]: ReturnType<typeof changedImage>) => bodyOf(opened, draft, 1)?.Fields?.at(-1);
  expect(sent(changedImage(false, { FieldValue: "MountNum:5", FieldName: "82" }))).toEqual({
    SheetFieldNum: 8,
    FieldValue: "MountNum:5",
    FieldName: "82",
  });
  expect(sent(changedImage(false, { XPos: 15, Width: 120 }))).toEqual({ SheetFieldNum: 8, XPos: 15, Width: 120 });
  const [opened, draft] = changedImage(false, {});
  expect(bodyOf(opened, draft, 1)).toBeNull();
  const without = withFields(
    draft,
    draft.fields.filter(({ key }) => key !== "8"),
  );
  expect(bodyOf(opened, without, 1)?.Fields).toHaveLength(fields.length);
});

test("an image that is only moved on a signed sheet goes anew, as the API leaves a place alone aside there", () => {
  const [opened, draft] = changedImage(true, { XPos: 15 });
  expect(hasNewValues(opened, draft)).toBe(true);
  expect(boxOf(opened, draft, "4").is).toBe("going");
  const body = bodyOf(opened, draft, 1);
  expect(body?.ClearSignatures).toBe(true);
  expect(body?.Fields?.at(-1)).toEqual({
    FieldType: "PatImage",
    FieldName: "81",
    FieldValue: "61",
    XPos: 15,
    YPos: 20,
    Width: 100,
    Height: 80,
  });
});
