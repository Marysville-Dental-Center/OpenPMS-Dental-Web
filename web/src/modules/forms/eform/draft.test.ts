// SPDX-License-Identifier: AGPL-3.0-or-later
// What is sent of a form: only what is different, and in a patient's hands nothing but what was agreed with the web server.
import { expect, test } from "vitest";
import { bodyOf, boxOf, draftOf, handedBody, newForm, openedOf, staysSigned, withAnswer } from "./draft";

const strokes = [
  [
    [1, 2],
    [3, 4],
  ],
] as const;
const sent = {
  Strokes: [
    [
      [1, 2],
      [3, 4],
    ],
  ],
  BoxWidth: 362,
  BoxHeight: 79,
};
const whole = (isSigned = false) =>
  openedOf(
    {
      EForm: { EFormNum: 7, PatNum: 912, Description: "Registration", DateTimeShown: "2026-12-31T09:00:00-08:00" },
      Fields: [
        { EFormFieldNum: 71, FieldType: "TextField", ValueString: "Ines" },
        { EFormFieldNum: 72, FieldType: "CheckBox", ValueString: "" },
        { EFormFieldNum: 73, FieldType: "SigBox", ValueString: isSigned ? "0abc" : "" },
      ],
      Signatures: [{ EFormFieldNum: 73, IsSigned: isSigned, Valid: isSigned || null }],
      IsAutoImportDue: false,
      IsMinor: false,
    },
    '"1"',
  );

test("nothing different is nothing to send, and else only what is", () => {
  const opened = whole();
  const draft = draftOf(opened);
  expect(bodyOf(opened, draft)).toBeNull();
  expect(bodyOf(opened, withAnswer(draft, "71", "Ina"))).toEqual({
    EFormNum: 7,
    EForm: { Description: "Registration" },
    Fields: [{ EFormFieldNum: 71, ValueString: "Ina" }],
  });
  expect(bodyOf(opened, { ...draft, head: { ...draft.head, SaveImageCategory: 5 } })).toEqual({
    EFormNum: 7,
    EForm: { Description: "Registration", SaveImageCategory: 5 },
  });
});

test("what is being filled is sent though nothing is different, as the save finishes it", () => {
  const opened = { ...whole(), isUnfinished: true };
  expect(bodyOf(opened, draftOf(opened))).toEqual({ EFormNum: 7, EForm: { Description: "Registration" } });
});

test("a form stays signed until an answer is another one, or a signature is made anew after Unlock", () => {
  const opened = whole(true);
  const draft = draftOf(opened);
  const unlocked = { ...draft, isUnlocked: true };
  const changed = withAnswer(unlocked, "71", "Ina");
  const signing = new Map([["73", strokes]]);
  expect([draft, unlocked, changed, withAnswer(changed, "71", "Ines")].map((one) => staysSigned(opened, one))).toEqual([
    true,
    true,
    false,
    true,
  ]);
  expect([staysSigned(opened, { ...unlocked, signing }), staysSigned(whole(), draft)]).toEqual([false, false]);
});

test("a new one goes whole, in its order, without numbers, and a box has its signature and no answer", () => {
  const opened = newForm(
    {
      EForm: { EFormDefNum: 4, Description: "Privacy", DateTEdited: null },
      Fields: [
        { FieldType: "TextField", ValueString: "Ines", DbLink: "FName" },
        { FieldType: "SigBox", ValueString: "" },
      ],
    },
    912,
  );
  const body = bodyOf(opened, { ...draftOf(opened), signing: new Map([["new 1", strokes]]) });
  expect(body?.EFormNum).toBeUndefined();
  expect(body?.EForm).toMatchObject({ EFormDefNum: 4, PatNum: 912, Description: "Privacy" });
  expect(body?.EForm).not.toHaveProperty("DateTEdited");
  expect(body?.Fields).toMatchObject([
    { FieldType: "TextField", ValueString: "Ines", DbLink: "FName", ItemOrder: 0 },
    { FieldType: "SigBox", Signature: sent, ItemOrder: 1 },
  ]);
  for (const name of ["EFormFieldNum", "EFormNum", "key"])
    expect(
      body?.Fields?.some((one) => name in one),
      name,
    ).toBe(false);
  expect(body?.Fields?.[1]).not.toHaveProperty("ValueString");
});

test("a signed form: the first changed answer takes the signature, and only after Unlock that is sent", () => {
  const opened = whole(true);
  const draft = draftOf(opened);
  expect(boxOf(opened, draft, "73")).toBe("stored");
  const changed = withAnswer({ ...draft, isUnlocked: true }, "72", "X");
  expect(boxOf(opened, changed, "73")).toBe("going");
  expect(bodyOf(opened, changed)?.ClearSignatures).toBe(true);
  // The day alone is no part of what was signed.
  const dated = { ...draft, isUnlocked: true, head: { ...draft.head, DateTimeShown: "2026-12-30T09:00:00-08:00" } };
  expect(bodyOf(opened, dated)).not.toHaveProperty("ClearSignatures");
});

test("what was signed just now goes with an answer that is changed after it", () => {
  const opened = whole();
  const signed = { ...draftOf(opened), signing: new Map([["73", strokes]]) };
  expect(boxOf(opened, signed, "73")).toBe("new");
  expect(boxOf(opened, withAnswer(signed, "71", "Ina"), "73")).toBe("empty");
});

test("in a patient's hands: exactly what the web server lets through, and no member more", () => {
  const opened = { ...whole(), EFormNum: 7 };
  const changed = withAnswer(draftOf(opened), "71", "Ina");
  const draft = {
    ...changed,
    signing: new Map([["73", strokes]]),
    hasNoMedication: true,
    // What only the staff can change goes nowhere.
    isUnlocked: true,
    head: { ...changed.head, Description: "Other", PatNum: 5 },
  };
  expect(handedBody(opened, draft, "2026-12-31T10:00:00-08:00")).toStrictEqual({
    EFormNum: 7,
    EForm: { DateTimeSubmitted: "2026-12-31T10:00:00-08:00" },
    Fields: [
      { EFormFieldNum: 71, ValueString: "Ina" },
      { EFormFieldNum: 73, Signature: sent },
    ],
    IsMedicationNone: true,
  });
  // Nothing answered is still given in.
  expect(handedBody(opened, draftOf(opened), "now")).toStrictEqual({
    EFormNum: 7,
    EForm: { DateTimeSubmitted: "now" },
  });
});
