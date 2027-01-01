// SPDX-License-Identifier: AGPL-3.0-or-later
// Expected from menuProgRight (its designer and menuProgRight_Popup), ShowMenuItemHelper, NoteRow_MenuPopup, ChartLetters_MenuPopup and the
// methods CanDeleteRow, CanGroupRow, CanEditRow, CanPrintDay, CanGroupMultiVisit of the Windows app.
import { expect, test } from "vitest";
import { type About, type Action, type ActionId, rowMenu } from "./rowMenu";
import type { Row } from "./rows";
import { codes, linesOf, makeLists, other, procedure } from "./testing";

const mayComplete = { prefs: { AllowSettingProcsComplete: "1" } };
const menu = (rows: readonly Row[], more: Partial<About> = {}, shown: readonly Row[] = rows) => {
  const lists = more.lists ?? makeLists(mayComplete);
  return rowMenu(linesOf(rows, lists), {
    lists,
    isAudit: false,
    missing: () => ({}),
    missingAny: () => ({}),
    maySign: true,
    shown: linesOf(shown, lists),
    ...more,
  });
};
const actions = (...given: Parameters<typeof menu>) => menu(...given).filter((one): one is Action => one !== "line");
const texts = (...given: Parameters<typeof menu>) => menu(...given).map((one) => (one === "line" ? "-" : one.text));
const has = (id: ActionId, ...given: Parameters<typeof menu>) => actions(...given).find((one) => one.id === id);

const planned = procedure(codes.crown, "TP");
const done = procedure(codes.crown, "C");
const existing = procedure(codes.crown, "EC");
const locked = procedure(codes.crown, "C", { IsLocked: true });
const invalid = procedure(codes.crown, "D", { IsLocked: true });
const group = (more = {}, Note = "Text") =>
  procedure(codes.group, "EC", { Notes: [{ ProcNoteNum: 1, EntryDateTime: null, Note }], ...more });
const call = other("Commlog");
const visit = other("Appointment", { Appointment: { AptStatus: "Scheduled" } });
const task = other("Task", { Task: { TaskStatus: "New" } });
const letter = other("ChartLetter");

test("a planned procedure: the old entries in the old order", () => {
  expect(texts([planned])).toEqual([
    "Edit Procedure...",
    "Group Note",
    "Add Procedure...",
    "Sign Note...",
    "-",
    "Delete",
    "Set Complete",
    "Set Existing Current",
    "Set Existing Other",
    "Edit All",
    "Print Progress Notes...",
    "-",
    "New Chart Letter...",
  ]);
  expect(actions([planned]).every((one) => !one.why)).toBe(true);
});

test("nothing marked: an empty group note, and what needs no row", () => {
  expect(texts([])).toEqual([
    "Group Note",
    "Add Procedure...",
    "Sign Note...",
    "-",
    "Print Progress Notes...",
    "-",
    "New Chart Letter...",
  ]);
  expect(has("sign", [])?.why).toBe("Mark a procedure or a group note.");
});

test("a group note: typed in as long as it isn't locked, and then only added to", () => {
  expect(texts([group()]).slice(0, 3)).toEqual(["Open Group Note...", "Auto Note...", "Add Procedure..."]);
  expect(has("editAutoNote", [group({}, 'Shade [Prompt:"Shade"]')])).toBeTruthy();
  const closed = group({ IsLocked: true });
  expect(texts([closed]).slice(0, 3)).toEqual(["Open Group Note...", "Append...", "Add Procedure..."]);
  expect(has("editAll", [closed])).toBeUndefined();
  expect(has("setComplete", [group()])).toBeUndefined();
});

test("an entry that fits only some of the marked rows is grey, and says for which it is", () => {
  expect(has("delete", [planned, done])?.why).toMatch(/^Only for what isn't completed/);
  expect(has("setComplete", [planned, done])?.why).toMatch(/^Only for procedures that aren't completed/);
  expect(has("groupNote", [planned, call])?.why).toBe("Only for procedures that aren't locked or deleted.");
  expect(has("open", [planned, done])).toBeUndefined();
  expect(has("delete", [done, existing, locked])).toBeUndefined();
});

test("where only visits are set complete, the entry says so beforehand", () => {
  expect(has("setComplete", [planned], { lists: makeLists() })?.why).toMatch(/^Set the procedure complete by setting/);
  expect(has("setComplete", [visit], { lists: makeLists() })?.why).toBeUndefined();
});

test("what may be deleted", () => {
  const pdmp = other("Rx", { Rx: { RxType: "BambooAccess" } });
  const rx = other("Rx", { Rx: { RxType: "Rx" } });
  const sheet = other("Sheet");
  const may = (row: Row) => has("delete", [row]) !== undefined;
  expect([planned, rx, sheet].map(may)).toEqual([true, true, true]);
  const paid = procedure(codes.crown, "TP", { HasPaySplits: true });
  const ortho = procedure(codes.crown, "TP", { IsOnOrthoCase: true });
  expect([done, existing, locked, paid, ortho, pdmp, call, visit, letter].some(may)).toBe(false);
});

test("a status is set for procedures that have another one, aren't locked and aren't deleted", () => {
  const may = (row: Row) =>
    (["setComplete", "setExistingCurrent", "setExistingOther"] as const).map((id) => has(id, [row]) !== undefined);
  expect(may(planned)).toEqual([true, true, true]);
  expect(may(done)).toEqual([false, true, true]);
  expect(may(existing)).toEqual([true, false, true]);
  expect([locked, invalid, call].map(may)).toEqual([
    [false, false, false],
    [false, false, false],
    [false, false, false],
  ]);
});

test("an appointment or a task is set complete alone", () => {
  expect(has("setComplete", [visit])).toEqual({
    id: "setComplete",
    text: "Set Complete",
    short: "Complete",
    isForMany: false,
  });
  expect(has("setComplete", [task])?.why).toBeUndefined();
  expect(has("setComplete", [visit, planned])?.why).toBe("Only for procedures, or a single appointment or task.");
});

test("printing: the routing slip of one appointment, and a day with a completed procedure unless hospitals are hidden", () => {
  expect(has("printRoutingSlip", [visit])?.why).toBeUndefined();
  expect(has("printRoutingSlip", [visit, planned])?.why).toBe("Mark only one row.");
  expect(has("printRoutingSlip", [planned])).toBeUndefined();
  expect(has("printDay", [planned])).toBeUndefined();
  expect(has("printDay", [planned], {}, [planned, done])).toBeTruthy();
  const hidden = makeLists({ prefs: { EasyHideHospitals: "1" } });
  expect(has("printDay", [done], { lists: hidden })).toBeUndefined();
});

test("several visits: two procedures or more without a group, and those that have one", () => {
  const inVisits = procedure(codes.crown, "TP", { MultiVisit: { GroupProcMultiVisitNum: 1, IsInProcess: true } });
  expect(has("groupVisits", [planned])).toBeUndefined();
  expect(has("groupVisits", [planned, done])?.why).toBeUndefined();
  expect(has("groupVisits", [planned, inVisits])?.why).toBe("Only for procedures that aren't in such a group.");
  expect(has("viewVisits", [inVisits])).toBeTruthy();
  expect(has("viewVisits", [planned])).toBeUndefined();
});

test("lab fees only in Canada: one procedure with one or two fees, and a fee that is attached", () => {
  const ProcedureCodes = [
    { ...makeLists().code(codes.crown), IsCanadianLab: false },
    { ...makeLists().code(codes.crown), CodeNum: 60, IsCanadianLab: true },
  ];
  const canada = makeLists({ ProcedureCodes, prefs: { LanguageAndRegion: "en-CA" } });
  const fee = procedure(60, "TP");
  const attached = procedure(60, "TP", { ProcNumLab: planned.ObjectNum });
  expect(has("attachLabFee", [planned, fee], { lists: canada })).toBeTruthy();
  expect(has("attachLabFee", [planned, done], { lists: canada })).toBeUndefined();
  expect(has("attachLabFee", [planned], { lists: canada })).toBeUndefined();
  expect(has("detachLabFee", [attached], { lists: canada })).toBeTruthy();
  expect(has("attachLabFee", [planned, fee], { lists: makeLists({ ProcedureCodes }) })).toBeUndefined();
});

test("a chart letter has entries of its own, when it is marked alone", () => {
  expect(texts([letter]).slice(-4)).toEqual([
    "New Chart Letter...",
    "Edit Document",
    "Properties",
    "Delete Chart Letter",
  ]);
  expect(texts([letter, call]).at(-1)).toBe("New Chart Letter...");
  expect(texts([letter])[0]).toBe("Open...");
});

test("in audit nothing is changed; looking and printing stay", () => {
  const free = (rows: readonly Row[]) => actions(rows, { isAudit: true }).flatMap((one) => (one.why ? [] : [one.id]));
  expect(free([planned])).toEqual(["printNotes"]);
  expect(free([call])).toEqual(["open", "printNotes"]);
  expect(free([letter])).toEqual(["open", "printNotes", "letterProperties"]);
  expect(free([done])).toEqual(["printNotes", "printDay"]);
  expect(has("delete", [planned], { isAudit: true })?.why).toBe("Not allowed in audit mode.");
});

test("an entry without its permission stays, and names it; by the day of the record", () => {
  const asked: unknown[] = [];
  const missing: About["missing"] = (permission, about) => {
    asked.push([permission, about?.day]);
    return permission === "ProcCompleteStatusEdit" || permission === "RxEdit" ? { needs: permission } : {};
  };
  const entered = procedure(codes.crown, "EC", { DateEntryC: "2026-06-01" });
  expect(has("setExistingOther", [done], { missing })?.needs).toBe("ProcCompleteStatusEdit");
  expect(has("setExistingOther", [entered], { missing })?.needs).toBeUndefined();
  expect(asked).toContainEqual(["ProcCompleteStatusEdit", "2026-05-04"]);
  expect(asked).toContainEqual(["ProcExistingEdit", "2026-06-01"]);
  expect(has("delete", [other("Rx", { Rx: { RxType: "Rx" } })], { missing })?.needs).toBe("RxEdit");
  // That it fits only some of them is said first.
  expect(has("setExistingOther", [done, call], { missing })?.why).toMatch(/^Only for procedures/);
});

test("a planned one is deleted by the day of its entry, and a note is typed with either of two permissions", () => {
  const asked: unknown[] = [];
  const none: About["missing"] = (permission, about) => {
    asked.push([permission, about?.day]);
    return { needs: permission };
  };
  const row = procedure(codes.crown, "TP", { DateEntryC: "2026-06-01" });
  expect(has("delete", [row], { missing: none })?.needs).toBe("ProcDelete");
  expect(asked).toContainEqual(["ProcDelete", "2026-06-01"]);
  const either = ["ProcedureNoteFull", "ProcedureNoteUser"];
  expect(has("autoNote", [group()], { missingAny: (needs) => ({ needs }) })?.needs).toEqual(either);
});

test("who may not sign is told so, and the bar for several rows gets only what is for several", () => {
  expect(has("sign", [planned], { maySign: false })?.why).toBe("Notes can only be signed by providers.");
  expect(actions([planned, procedure(codes.crown, "TP")]).flatMap((one) => (one.isForMany ? [one.id] : []))).toEqual([
    "groupNote",
    "sign",
    "delete",
    "setComplete",
    "setExistingCurrent",
    "setExistingOther",
    "editAll",
    "groupVisits",
  ]);
});
