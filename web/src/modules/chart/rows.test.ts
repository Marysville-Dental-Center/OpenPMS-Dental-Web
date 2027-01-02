// SPDX-License-Identifier: AGPL-3.0-or-later
// What is expected here comes from ChartModules.MakeProgNotes, ProcNoteEditing and Tooth of the Windows app, and from docs/pages/chart.md.
import { expect, test } from "vitest";
import { type Chart, firstLine, type Row, shortClock } from "./rows";
import { showRange, showSurfaces, showTooth } from "./teeth";
import { codes, linesOf, makeChart, makeLists, other, placeColor, procedure, today } from "./testing";

const only = (row: Row, lists = makeLists(), chart?: Chart, isAudit = false) => {
  const [line] = linesOf([row], lists, chart, isAudit);
  if (!line) throw new Error("no line");
  return line;
};

test("a procedure: layman's term before the code's own, surfaces as they are written, fee times quantity", () => {
  const line = only(
    procedure(
      codes.filling,
      "TP",
      { ToothNum: "3", Surf: "MOV", ProcFee: 120.5, UnitQty: 2, Dx: 411, Priority: 401 },
      { ProvNum: 1, Time: "14:30:00" },
    ),
  );
  expect(line).toMatchObject({
    description: "Filling",
    tooth: "3",
    surfaces: "MOB5",
    amount: "241.00",
    diagnosis: "C",
    priority: "1",
    provider: "DOC1",
    status: "TP",
    quadrant: "UR",
    time: "2:30p",
  });
  expect(only(procedure(codes.crown, "TP", { ProcFee: 10 }))).toMatchObject({
    description: "Treatment 2",
    amount: "10.00",
  });
});

test("the color goes by the status, and is black for a deleted one", () => {
  const inkOf = (status: "TP" | "TPi" | "C" | "EC" | "EO" | "R" | "Cn" | "D") =>
    only(procedure(codes.crown, status)).ink;
  expect((["TP", "TPi", "C", "EC", "EO", "R", "Cn"] as const).map(inkOf)).toEqual(
    [0, 0, 1, 2, 3, 4, 22].map((place) => placeColor(place)),
  );
  expect(inkOf("D")).toBe("#000000");
});

test("the ground of a procedure of today's appointment, and of a provider where the practice wants that", () => {
  const seenToday = { AptNum: 7, AptDateTime: `${today}T09:00:00` };
  expect(only(procedure(codes.crown, "TP", seenToday)).ground).toBe(placeColor(6, 3));
  expect(only(procedure(codes.crown, "TP")).ground).toBeUndefined();
  const lists = makeLists({ prefs: { UseProviderColorsInChart: "1" } });
  expect(only(procedure(codes.crown, "C", seenToday, { ProvNum: 1 }), lists).ground).toBe("#aabbcc");
  expect(only(procedure(codes.crown, "EO", {}, { ProvNum: 1 }), lists).ground).toBeUndefined();
});

test("a locked one made invalid, a group of visits that isn't finished, a lab fee, a range", () => {
  expect(only(procedure(codes.crown, "D", { IsLocked: true }))).toMatchObject({
    status: "Invalid",
    description: "-invalid- Treatment 2",
    locked: "X",
  });
  expect(
    only(procedure(codes.crown, "C", { MultiVisit: { GroupProcMultiVisitNum: 1, IsInProcess: true } })).status,
  ).toBe("In Process");
  expect(only(procedure(codes.crown, "C", { ProcNumLab: 5 })).description).toBe("^ ^ Treatment 2");
  expect(only(procedure(codes.denture, "C", { ToothRange: "2,3,4,5,9" })).description).toBe("Treatment 3 #2-5,9");
});

const note = (ProcNoteNum: number, day: string, text: string, more = {}) => ({
  ProcNoteNum,
  EntryDateTime: `${day}T10:00:00`,
  UserNum: 2,
  Note: text,
  ...more,
});

test("the newest note shows, and who has signed it", () => {
  const signedOf = (more: object) =>
    only(procedure(codes.crown, "C", { Notes: [note(1, "2026-05-04", "Text", more)] })).signed;
  const two = [note(1, "2026-05-04", "Old"), note(2, "2026-05-05", "New", { IsSigned: true })];
  expect(only(procedure(codes.crown, "C", { Notes: two }))).toMatchObject({
    note: "New",
    user: "Dr. Gray",
    signed: "Dr. Gray",
  });
  expect(signedOf({})).toBe("Unsigned");
  expect(signedOf({ IsSigned: true, UserNum2: 3, IsSigned2: true })).toBe("Dr. Gray, Dr. Green");
  expect(signedOf({ UserNum2: 3, IsSigned2: true })).toBe("Dr. Green");
  expect(signedOf({ UserNum: 99, IsSigned: true })).toBe("Signed");
  expect(only(procedure(codes.crown, "C")).signed).toBe("");
});

test("in audit all notes show, the newest first, each with when and who", () => {
  const Notes = [note(1, "2026-05-04", "Old"), note(2, "2026-05-05", "New", { IsSigned: true })];
  const line = only(procedure(codes.crown, "C", { Notes }), makeLists(), undefined, true);
  expect(line.note.split("\n")).toEqual([
    "05/05/2026 10:00 AM  Dr. Gray  (signed)",
    "New",
    "-".repeat(54),
    "05/04/2026 10:00 AM  Dr. Gray",
    "Old",
  ]);
  expect(line).toMatchObject({ user: "", signed: "" });
});

test("appointments by their day and status", () => {
  const at = (
    day: string,
    AptStatus: "Scheduled" | "Broken" | "UnschedList" | "Planned" | "PtNote" | "PtNoteCompleted",
  ) =>
    only(
      other("Appointment", {
        Date: day,
        Time: "09:00:00",
        Appointment: { AptStatus, ProcDescript: "Ex", Pattern: "XXXXXX" },
      }),
    );
  const grounds = [
    at(today, "Scheduled"),
    at("2026-01-01", "Scheduled"),
    at("2028-01-01", "Scheduled"),
    at(today, "Broken"),
    at(today, "UnschedList"),
    at(today, "Planned"),
    at(today, "PtNote"),
    at(today, "PtNoteCompleted"),
  ];
  expect(grounds.map((line) => line.ground)).toEqual([9, 11, 13, 15, 15, 17, 19, 21].map((place) => placeColor(place)));
  expect(grounds.map((line) => line.ink)).toEqual([8, 10, 12, 14, 14, 16, 18, 20].map((place) => placeColor(place)));
  expect(grounds[0]).toMatchObject({ description: "Appointment - 9:00 AM\nEx", length: "0:30" });
  expect(grounds[3]?.description).toBe("BROKEN Appointment - 9:00 AM\nEx");
  expect(grounds[5]?.description).toBe("PLANNED Appointment\nEx");
  expect(grounds[6]?.description).toBe("*** Patient NOTE  *** - 9:00 AM");
});

test("commlogs: whose, what kind, how long, and of an automatic one only the beginning", () => {
  const call = only(
    other("Commlog", {
      PatNum: 913,
      Time: "09:00:00",
      Note: "Long\nnote",
      Commlog: { CommType: 422, CommSource: "User", DateTimeEnd: "2026-05-04T10:05:00" },
    }),
  );
  expect(call).toMatchObject({ description: "(Ben) Comm - Call", length: "1:05", ink: "#334455", note: "Long\nnote" });
  const sent = only(
    other("Commlog", { Note: "Sent\nall of it", Commlog: { CommType: 421, CommSource: "ApptReminder" } }),
  );
  expect(sent).toMatchObject({ description: "Comm - Misc", note: "Sent(...)", ink: placeColor(6) });
  expect(firstLine("x".repeat(40))).toBe(`${"x".repeat(38)}(...)`);
});

test("tasks with their answers, e-mails, lab cases, prescriptions, forms and letters", () => {
  const task = only(
    other("Task", {
      UserNum: 1,
      Note: "Call back",
      Task: {
        TaskStatus: "Done",
        TaskListPath: "Office/Recall",
        Notes: [{ TaskNoteNum: 1, UserNum: 2, DateTimeNote: "2026-05-05T08:00:00", Note: "Done" }],
      },
    }),
  );
  expect(task).toMatchObject({
    description: "Completed Task - In List: Office/Recall",
    note: "Front Desk - Call back\n==Dr. Gray - 05/05/2026 8:00 AM - Done",
    ground: placeColor(21),
  });
  const email = (SentOrReceived: "Neither" | "Sent", HtmlType: "Regular" | "RawHtml") =>
    only(other("Email", { Note: "<p>", Email: { Subject: "Hello", SentOrReceived, HtmlType } }));
  expect(email("Neither", "Regular").description).toBe("Email - (unsent) Hello");
  expect(email("Sent", "RawHtml")).toMatchObject({ description: "Email - Hello", note: "Raw HTML Email" });
  const lab = { LaboratoryNum: 1, LaboratoryName: "Example Lab", LaboratoryPhone: "(503)555-0100" };
  const ofLab = (more: object) => only(other("LabCase", { LabCase: { ...lab, ...more } })).description;
  expect(ofLab({ DateTimeDue: "2026-05-08T12:00:00", DateTimeSent: "2026-05-04T12:00:00" })).toBe(
    "LabCase - Example Lab (503)555-0100\nDue Fri 05/08/2026 12:00 PM\nSent",
  );
  expect(ofLab({ IsLaboratoryGone: true, LaboratoryName: "" })).toBe("LabCase - (laboratory not found)");
  expect(only(other("Rx", { Rx: { RxType: "Rx", Drug: "Example 500", Disp: "20", PharmacyNum: 1 } })).description).toBe(
    "Rx - Example 500 - #20\nExample Pharmacy",
  );
  expect(only(other("Rx", { Rx: { RxType: "BambooAccess", DateTStamp: "2026-05-04T13:05:00" } }))).toMatchObject({
    description: "PDMP Access: Bamboo\nTime Accessed: 1:05 PM",
    ink: "#000000",
  });
  const sheet = other("Sheet", {
    Signed: "Partly",
    Sheet: { SheetType: "Consent", Description: "Consent", IsDeleted: true },
  });
  expect(only(sheet)).toMatchObject({ description: "Consent (deleted)", signed: "Partial", ink: "#000000" });
  // An unsigned consent says so. Of another form nobody knows here whether it has a place for a signature.
  const form = (SheetType: "Consent" | "PatientForm", more = {}) =>
    only(other("Sheet", { Sheet: { SheetType, Description: "Made-up form" }, ...more })).description;
  const partly = { Signed: "Partly" };
  expect([
    form("Consent"),
    form("Consent", partly),
    form("Consent", { Signed: "Yes" }),
    form("PatientForm", partly),
  ]).toEqual(["Made-up form (not signed)", "Made-up form (partly signed)", "Made-up form", "Made-up form"]);
  expect(
    only(other("ChartLetter", { ChartLetter: { ChartLetterStatus: "Superseded", Description: "To you" } })).description,
  ).toBe("Chart Letter - To you (old version)");
});

test("teeth, ranges and surfaces in the practice's own way of writing", () => {
  expect(["1", "16", "17", "32", "A", "T"].map((tooth) => showTooth(tooth, "fdi"))).toEqual([
    "18",
    "28",
    "38",
    "48",
    "55",
    "85",
  ]);
  expect(["8", "24", "A"].map((tooth) => showTooth(tooth, "palmer"))).toEqual(["UR1", "LL1", "URE"]);
  expect(showRange("14,15,16,17,18", "universal")).toBe("14-16,17,18");
  expect(showRange("4,3", "universal")).toBe("4,3");
  expect(showRange("upper left", "universal")).toBe("upper left");
  expect(showSurfaces("LV", "8", true)).toBe("L5F5");
  expect(shortClock("00:00:00")).toBe("");
});

test("an unknown code, provider or type leaves its cells empty", () => {
  expect(only(procedure(999, "C", {}, { ProvNum: 99 }))).toMatchObject({ description: "", code: "", provider: "" });
  expect(only(other("Commlog", { Commlog: { CommType: 999 } }), makeLists(), makeChart()).description).toBe("Comm - ");
});
