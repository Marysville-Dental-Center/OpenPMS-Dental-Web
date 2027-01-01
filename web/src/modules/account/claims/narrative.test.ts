// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../../api/client";
import { attachmentsBody } from "./attachments";
import {
  isInNote,
  isNarrativeFile,
  lettersNotShown,
  narrativeFile,
  noteRoom,
  openNarrative,
  toNote,
  waitsFor,
} from "./narrative";
import { dataOf } from "./testing";

test("a claim's note is one paragraph with plain quotes and dashes", () => {
  expect(toNote("The patient\u2019s \u201Ccusp\u201D \u2014 broke\u2026\r\n\r\n  off.")).toBe(
    'The patient\'s "cusp" - broke... off.',
  );
});

test("how much of the note reaches the payer", () => {
  const room = (sending: object, claim: object = {}) =>
    noteRoom(dataOf({ claim, Sending: { ...dataOf().Sending, ...sending } as never }));
  expect(room({ Eformat: "x837D_4010" })).toBe(80);
  expect(room({ Eformat: "x837D_5010_dental" })).toBe(400);
  expect(room({ Eformat: "x837_5010_med_inst" }, { MedType: "Medical" })).toBe(80);
  expect(room({ Eformat: "x837_5010_med_inst" }, { MedType: "Institutional" })).toBe(400);
  expect(room({ Eformat: "Ramq" })).toBe(200);
  expect(room({ Eformat: "Renaissance" })).toBe(400);
  // On paper, and the number of an attachment that goes in front of it.
  expect(room({ Eformat: "x837D_4010", CanSendElect: false })).toBe(400);
  const numbered = { AttachmentID: "NEA#1234567" };
  expect(room({ Eformat: "x837D_5010_dental" }, numbered)).toBe(388);
  expect(room({ Eformat: "x837D_5010_dental", CommBridge: "OpenPmsApi" }, numbered)).toBe(400);
});

const narrative = "The cusp broke \u2013 a made-up crown is needed.";
const Sending = { ...dataOf().Sending, Eformat: "x837D_5010_dental" as const, CommBridge: "OpenPmsApi" as const };
const of = (claim: object, more: object = {}) =>
  openNarrative(dataOf({ claim: { ClaimStatus: "W", Narrative: narrative, ...claim }, Sending, ...more }));

test("a narrative waits until all of its letters and digits stand in the note", () => {
  expect(isInNote("See: the CUSP broke; a made-up crown, is needed!", narrative)).toBe(true);
  expect(isInNote("The cusp broke", narrative)).toBe(false);
  expect(of({ ClaimNote: "ACN12345 " })).toMatchObject({
    note: "ACN12345 The cusp broke - a made-up crown is needed.",
    tooMany: 0,
    noFile: undefined,
  });
  expect(of({ ClaimNote: toNote(narrative) })).toBeUndefined();
  expect(of({ Narrative: " " })).toBeUndefined();
  expect(of({ ClaimStatus: "S" })).toBeUndefined();
  // A preauthorization waits for none.
  expect(of({ ClaimType: "PreAuth" })).toBeUndefined();
});

test("one that is too long isn't cut: it goes along as a file, but not by mail", () => {
  const long = { Narrative: "word ".repeat(90) };
  expect(of(long)).toMatchObject({ tooMany: 49, noFile: undefined });
  expect(of({ ...long, AttachedFlags: "Mail" })?.noFile).toMatch(/go by mail/);
  const attached = { Attachments: [{ DisplayedFileName: "Narrative.pdf", ActualFileName: "n.pdf", ImgType: null }] };
  expect(of(long, attached)).toBeUndefined();
  expect(of({ ...long, AttachedFlags: "Mail" }, attached)).toBeDefined();
});

test("a note that is longer than what reaches the payer can have it all the same, up to 400", () => {
  const medical = { Sending: { ...dataOf().Sending, Eformat: "x837_5010_med_inst" as const } };
  const words = (count: number) => ({ MedType: "Medical" as const, Narrative: "word ".repeat(count) });
  expect(of(words(60), medical)).toMatchObject({ room: 80, tooMany: 219, fits: true, noFile: expect.any(String) });
  expect(of(words(81), medical)?.fits).toBe(false);
});

test("a file with blanks before its name is the narrative too", () => {
  expect(isNarrativeFile("  narrative of the claim.pdf")).toBe(true);
  expect(isNarrativeFile("my narrative.pdf")).toBe(false);
});

test("the file has plain quotes and dashes, and letters that it can't show are named", async () => {
  const file = narrativeFile("\u201CJosé\u201D \u2014 Ж");
  const text = Array.from(new Uint8Array(await file.arrayBuffer()), (one) => String.fromCharCode(one)).join("");
  expect(text).toContain('("José" - ?) Tj');
  expect(lettersNotShown("\u201CJosé\u201D \u2014 Жук Ж")).toEqual(["Ж", "у", "к"]);
  expect(lettersNotShown("The cusp \u2014 made up.")).toEqual([]);
});

test("the file: pages with whole words, named so that it is known, and marked on the claim", async () => {
  const file = narrativeFile("word ".repeat(700));
  expect([file.name, file.type]).toEqual(["Narrative.pdf", "application/pdf"]);
  const text = Array.from(new Uint8Array(await file.arrayBuffer()), (one) => String.fromCharCode(one)).join("");
  expect(text).toContain("/Count 2");
  expect(text).not.toMatch(/\(ord|wor\)/);
  const one = {
    key: "a",
    name: file.name,
    ActualFileName: "n.pdf",
    ImageReferenceId: 0,
    ImgType: "File" as const,
    file,
  };
  const body = attachmentsBody(dataOf({ claim: { AttachedFlags: "Elect" } }), [one], "");
  expect(body?.Claim).toMatchObject({ AttachedFlags: "Note,Elect" });
});

test("a refusal leads to the procedures that wait for their attachments", () => {
  const references = [
    { kind: "Procedure" as const, num: 11, text: "procedure #11", name: "EX001 on 12/16/2026" },
    { kind: "Claim" as const, num: 14, text: "claim #14" },
    { kind: "Claim" as const, num: 15, text: "claim #15", withheld: true },
  ];
  const refused = (code: string) =>
    new ApiError({ type: "about:blank", title: "Refused", status: 409, code, references }, null);
  expect(waitsFor(refused("attachments_incomplete"), 14)).toEqual([
    { text: "Open EX001 on 12/16/2026", address: "/procedures/11" },
    { text: "Open claim #15", address: "/claims/15" },
  ]);
  expect(waitsFor(refused("other"), 14)).toEqual([]);
});
