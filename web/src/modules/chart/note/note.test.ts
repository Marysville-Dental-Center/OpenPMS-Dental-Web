// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Rights } from "../../../app/rights";
import type { Line } from "../rows";
import { codes, linesOf, makeLists, procedure, today } from "../testing";
import { Drafts, draftsText } from "./drafts";
import { cameLater, faultOf, isSame, mergedNote, withAddition, withLater } from "./merge";
import { factsOf, type NoteFacts, whyNotAppend, whyNotSecond, whyNotSign, whyNotType } from "./rights";
import { signedText, toSign } from "./signing";
import { changeOf, type GroupWindow, newDraft, whyNotAttach } from "./useGroupNotes";

/** Has all but these. */
const without = (...gone: string[]): Pick<Rights, "missing" | "missingAny"> => ({
  missing: (permission) => (gone.includes(permission) ? { needs: permission } : {}),
  missingAny: (permissions) => (permissions.every((one) => gone.includes(one)) ? { needs: permissions } : {}),
});
const all = without();
const me = 2;
const facts = (more: Partial<NoteFacts> = {}): NoteFacts => ({
  isGroupNote: true,
  status: "EC",
  isLocked: false,
  day: "2026-05-04",
  dayOfEntry: "2026-05-05",
  attached: ["C"],
  signers: [],
  ...more,
});

// ---- Who may type ----------------------------------------------------------------------------------------------------------------------

test("a group note goes by what is attached to it: done work or nothing by one right, planned work by another", () => {
  const needs = (more: Partial<NoteFacts>, ...gone: string[]) =>
    whyNotType(facts(more), false, me, without(...gone)).needs;
  expect(needs({}, "ProcCompleteNote")).toBe("ProcCompleteNote");
  expect(needs({ attached: [] }, "ProcCompleteNote")).toBe("ProcCompleteNote");
  expect(needs({ attached: ["TP"] }, "ProcCompleteNote")).toBeUndefined();
  expect(needs({ attached: ["TP"] }, "ProcDelete")).toBe("ProcDelete");
  expect(needs({}, "ProcedureNoteFull", "ProcedureNoteUser")).toEqual(["ProcedureNoteFull", "ProcedureNoteUser"]);
  expect(needs({}, "ProcedureNoteFull")).toBeUndefined();
});

test("each right is asked for the day it goes by", () => {
  const days: [string, string | undefined][] = [];
  const missing: Rights["missing"] = (permission, about) => {
    days.push([permission, about?.day]);
    return {};
  };
  const rights = { ...all, missing };
  whyNotType(facts(), false, me, rights);
  whyNotType(facts({ attached: ["TP"] }), false, me, rights);
  whyNotType(facts({ isGroupNote: false, status: "C" }), false, me, rights);
  whyNotType(facts({ isGroupNote: false, status: "EO" }), false, me, rights);
  expect(days.filter(([, day]) => day)).toEqual([
    ["ProcCompleteNote", "2026-05-04"],
    ["ProcDelete", "2026-05-05"],
    ["ProcCompleteNote", "2026-05-04"],
    ["ProcExistingEdit", "2026-05-05"],
  ]);
});

test("a note that somebody else has signed takes one right more; one's own doesn't", () => {
  const none = without("GroupNoteEditSigned", "ProcedureNoteFull");
  expect(whyNotType(facts({ signers: [3] }), false, me, none).why).toContain("Signed by another user");
  expect(whyNotType(facts({ signers: [me] }), false, me, none)).toEqual({});
  expect(whyNotType(facts({ signers: [me, 3] }), false, me, none).why).toContain("Signed by another user");
  const own = { isGroupNote: false, status: "TP" as const };
  expect(whyNotType(facts({ ...own, signers: [3] }), false, me, none).why).toContain("only your own or unsigned");
  expect(whyNotType(facts({ ...own, signers: [3] }), false, me, without("ProcedureNoteUser"))).toEqual({});
});

test("nothing is typed in audit or in a locked note; a locked one is added to", () => {
  expect(whyNotType(facts(), true, me, all).why).toBe("Audit mode: notes are read-only.");
  expect(whyNotType(facts({ isLocked: true }), false, me, all).why).toContain("Append...");
  expect(whyNotAppend(facts({ isLocked: true }), false, me, all)).toEqual({});
  expect(whyNotAppend(facts(), false, me, all).why).toBe("Only a locked note is added to.");
  // To a locked group note by its own right, which goes by what is attached to it.
  const locked = facts({ isLocked: true, attached: ["TP"] });
  expect(whyNotAppend(locked, false, me, without("ProcDelete")).needs).toBe("ProcDelete");
});

test("the second box is open to somebody else, also when the first is signed; what another has signed in it stays", () => {
  const may = without("GroupNoteEditSigned");
  expect(whyNotType(facts({ signers: [3] }), false, me, may).why).toContain("Signed by another user");
  expect(whyNotSecond(facts({ signers: [3] }), null, false, me, may)).toEqual({});
  expect(whyNotSecond(facts({ signers: [3, me] }), me, false, me, may)).toEqual({});
  expect(whyNotSecond(facts({ signers: [3, 4] }), 4, false, me, may).why).toContain("Signed by another user");
  expect(whyNotSecond(facts({ signers: [3, 4] }), 4, false, me, all)).toEqual({});
  expect(whyNotSecond(facts({ isLocked: true }), null, false, me, all).why).toContain("Append...");
});

test("the facts of a note come from its row and the rows of its procedures", () => {
  const note = { ProcNoteNum: 1, EntryDateTime: null, UserNum: 2, IsSigned: true, UserNum2: 3, IsSigned2: true };
  const [line] = linesOf([
    procedure(codes.group, "EC", { GroupProcNums: [5, 6], Notes: [note], DateEntryC: "2026-05-06", IsLocked: true }),
  ]);
  expect(factsOf(line as Line, (number) => (number === 5 ? "TP" : undefined))).toEqual({
    isGroupNote: true,
    status: "EC",
    isLocked: true,
    day: "2026-05-04",
    dayOfEntry: "2026-05-06",
    attached: ["TP"],
    signers: [2, 3],
  });
});

// ---- Signing ---------------------------------------------------------------------------------------------------------------------------

const about = { isAudit: false, UserNum: me, rights: all, maySign: true, blocksPrompts: true, hasDraft: false };

test("why a note isn't signed", () => {
  const why = (note: string, more: Partial<typeof about> = {}, of: Partial<NoteFacts> = {}) =>
    whyNotSign(facts(of), note, { ...about, ...more });
  expect(why("Text")).toBeNull();
  expect(why("Text", { maySign: false })).toBe("Notes can only be signed by providers.");
  expect(why("Text", { hasDraft: true })).toContain("save them first");
  expect(why("Text", { rights: without("ProcCompleteNote") })).toBe('You need the permission "ProcCompleteNote".');
  expect(why("Text", {}, { signers: [me] })).toBe("Is signed already");
  expect(why(" \n")).toBe("Has no note");
  expect(why('Shade [Prompt:"Shade"]')).toContain("Remaining auto note prompts");
  expect(why('Shade [Prompt:"Shade"]', { blocksPrompts: false })).toBeNull();
});

test("each marked note stands there with what will become of it", () => {
  const note = (Note: string, more = {}) => ({ ProcNoteNum: 1, EntryDateTime: null, UserNum: 3, Note, ...more });
  const lines = linesOf([
    procedure(codes.filling, "C", { Notes: [note("One\ntwo")] }, { ObjectNum: 11 }),
    procedure(codes.crown, "C", { Notes: [note("x".repeat(90), { IsSigned: true })] }, { ObjectNum: 12 }),
    procedure(codes.crown, "TP", {}, { ObjectNum: 13 }),
    { ObjectType: "Commlog", ObjectNum: 14, Date: null },
  ]);
  const byKey = new Map(lines.map((line) => [line.key, line]));
  const { hasDraft: _, ...rest } = about;
  const rows = toSign(lines, byKey, { ...rest, hasDraft: (number) => number === 13 });
  expect(rows.map(({ ProcNum, why }) => [ProcNum, why])).toEqual([
    [11, null],
    [12, "Is signed already"],
    [13, "The note has unsaved changes in its row: save them first."],
  ]);
  expect(rows[0]).toMatchObject({ day: "2026-05-04", code: "EX001", note: "One two" });
  expect(rows[1]?.note).toHaveLength(83);
});

test("after signing each reason is said once", () => {
  const skipped = (Detail: string) => ({ ProcNum: 1, Reason: "Empty" as const, Detail });
  expect(signedText({ Signed: [{}, {}], Skipped: [] })).toBe("Signed: 2 notes.");
  expect(signedText({ Signed: [{}], Skipped: [skipped("It is empty."), skipped("It is empty.")] })).toBe(
    "Signed: 1. Skipped: 2. It is empty.",
  );
});

// ---- Two people in one note ------------------------------------------------------------------------------------------------------------

test("the joined note is theirs, a line, and what one has added oneself", () => {
  const ruler = "-".repeat(54);
  expect(mergedNote("A\r\nB", "A", "A\nC")).toBe(`A\nB\n${ruler}\nC`);
  expect(mergedNote("A B", "A", "Changed")).toBe(`A B\n${ruler}\nChanged`);
  expect(mergedNote("A B", "A", "A\n")).toBe("A B");
  expect(mergedNote("", "A", "A\nC")).toBe("C");
});

test("what one's own work has added elsewhere goes to the end of the draft; anything else is asked about", () => {
  expect(withAddition("A\n", "A and more", "A\r\nDefault")).toBe("A and more\nDefault");
  expect(withAddition("", "Mine", "Default")).toBe("Mine\nDefault");
  expect(withAddition("A", "A more", "Another")).toBeNull();
  // A save of these words without an answer was done after all: they don't come twice.
  expect(withAddition("A", "A\nMine", "A\nMine")).toBe("A\nMine");
  expect(withAddition("A", "A\nMine goes on", "A\r\nMine")).toBe("A\nMine goes on");
  expect(withAddition("A", "A more", "B")).toBeNull();
});

test("what came into a text after it was sent goes on behind what the note is now", () => {
  expect(cameLater("A\r\nB", "A\nB, and C")).toBe(", and C");
  expect(cameLater("A", "A")).toBe("");
  expect(cameLater("One two", "One new two").trim()).toBe("new");
  expect(withLater("Mine", "Mine goes on", "Theirs")).toBe("Theirs goes on");
  expect(withLater("Mine is here", "Mine now is here", "Theirs\n")).toBe("Theirs\nnow");
  // Less than was sent is nothing new.
  expect([withLater("Mine", "Mine", "Theirs"), withLater("Mine is here", "Mine here", "Theirs")]).toEqual([null, null]);
});

test("line ends are no change, and fifty empty lines are a slip", () => {
  expect(isSame("A\r\nB", "A\nB")).toBe(true);
  expect(isSame("A", "A ")).toBe(false);
  expect(faultOf("A\nB")).toBeNull();
  expect(faultOf(`A${"\r\n".repeat(50)}B`)).toContain("50 or more");
});

// ---- Drafts ----------------------------------------------------------------------------------------------------------------------------

test("a draft begins with the first letter, ends when it is typed back, and keeps what it began from", () => {
  const drafts = new Drafts();
  let told = 0;
  drafts.subscribe(() => {
    told += 1;
  });
  const draft = { PatNum: 912, ProcNum: 5, text: "A more", begun: { note: "A", ProcNoteNum: 7 } };
  drafts.type(draft);
  expect(drafts.of(5)).toEqual({ ...draft, isInDoubt: false });
  drafts.doubt(5);
  expect(drafts.of(5)?.isInDoubt).toBe(true);
  drafts.type({ ...draft, text: "A more and more" });
  expect(drafts.of(5)?.isInDoubt).toBe(false);
  drafts.type({ ...draft, text: "A" });
  expect(drafts.get()).toEqual([]);
  drafts.drop(5);
  expect(told).toBe(4);
});

test("a save under way is one note's alone, and what goes on after it knows which notes it has replaced", () => {
  const drafts = new Drafts();
  const draft = { PatNum: 912, ProcNum: 5, text: "A more", begun: { note: "A", ProcNoteNum: 7 } };
  drafts.type(draft);
  drafts.type({ ...draft, ProcNum: 6 });
  drafts.sends(5, true);
  drafts.sends(6, true);
  // Typed back while it is sent, it stays: the note is another one in a moment.
  drafts.type({ ...draft, text: "A" });
  expect(drafts.of(5)).toMatchObject({ text: "A", isSent: true });
  const sent = { note: "A more", ProcNoteNum: 8 };
  drafts.goesOn({ ProcNum: 5, text: "A", begun: sent });
  expect(drafts.of(5)).toEqual({ ...draft, text: "A", begun: sent, isInDoubt: false, replaced: [7] });
  expect(drafts.of(6)?.isSent).toBe(true);
  drafts.type({ ...draft, text: "A more, B", begun: sent });
  expect(drafts.of(5)?.replaced).toEqual([7]);
  drafts.sends(6, false);
  expect(drafts.of(6)?.isSent).toBeUndefined();
});

test("how many drafts there are, and for whom", () => {
  const draft = (PatNum: number, ProcNum: number) => ({
    PatNum,
    ProcNum,
    text: "x",
    begun: { note: "", ProcNoteNum: 0 },
    isInDoubt: false,
  });
  expect(draftsText([], 912)).toBe("");
  expect(draftsText([draft(912, 1)], 912)).toBe("1 draft not saved");
  expect(draftsText([draft(912, 1), draft(950, 2)], 912)).toBe("2 drafts not saved, 1 of them with other patients");
  expect(draftsText([draft(950, 2)], 912)).toBe("1 draft not saved, with other patients");
});

// ---- Group notes -----------------------------------------------------------------------------------------------------------------------

test("what can be attached to a group note", () => {
  const why = (...given: Parameters<typeof procedure>) =>
    whyNotAttach(linesOf([procedure(...given)])[0] as Line, today, false);
  expect(why(codes.filling, "TP")).toBeNull();
  expect(why(codes.group, "EC")).toContain("another group note");
  expect(why(codes.filling, "C", { IsLocked: true })).toContain("Locked");
  expect(why(codes.filling, "D")).toContain("Deleted");
  expect(why(codes.filling, "C", {}, { Date: "2027-02-01" })).toContain("later day");
  expect(whyNotAttach(linesOf([{ ObjectType: "Task", ObjectNum: 1, Date: null }])[0] as Line, today, false)).toContain(
    "only attach",
  );
});

test("a new group note has the notes of its procedures only where the practice has them joined", () => {
  const note = (Note: string) => ({ Notes: [{ ProcNoteNum: 1, EntryDateTime: null, Note }] });
  const lines = linesOf(
    [
      procedure(codes.filling, "C", note("One"), { ObjectNum: 1 }),
      procedure(codes.crown, "C", {}, { ObjectNum: 2 }),
      procedure(codes.crown, "C", note("Two"), { ObjectNum: 3 }),
    ],
    makeLists(),
  );
  expect(newDraft(lines, true)).toMatchObject({ note: "One\nTwo", procNums: [1, 2, 3], joined: [1, 3] });
  expect(newDraft(lines, false)).toMatchObject({ note: "", procNums: [1, 2, 3], joined: [] });
});

test("only what was changed is sent, as the rest would take the signatures away", () => {
  const before = { Note: "A\r\nB", ProcDate: "2026-05-04", ProvNum: 1, ProcNums: [1, 2] } as GroupWindow;
  const same = { note: "A\nB", day: "2026-05-04", provider: 1, procNums: [2, 1] };
  expect(changeOf(before, same)).toEqual({});
  expect(changeOf(before, { note: "C", day: "2026-05-05", provider: 2, procNums: [1] })).toEqual({
    Note: "C",
    ProcDate: "2026-05-05",
    ProvNum: 2,
    ProcNums: [1],
  });
});
