// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { everything } from "../filters";
import { codes, linesOf, other, procedure, today } from "../testing";
import { bodyOfView, faultOfView, moved, newView, viewDraft } from "../views/view";
import { deleteQuestion, etagsOf, outcomeText, toDelete } from "./deleting";
import { bodyOf, faultOf, isOnClaim, startOf } from "./editAll";

const planned = procedure(codes.crown, "TP", { ETag: '"a"' }, { ObjectNum: 21, ProvNum: 1, ClinicNum: 4 });
const done = procedure(codes.filling, "C", {}, { ObjectNum: 22, ProvNum: 1, Date: "2026-05-05" });

test("procedures, prescriptions and sheets are deleted; a look into a monitoring program and the rest aren't", () => {
  const lines = linesOf([
    planned,
    other("Rx", { ObjectNum: 31, Rx: { RxType: "Rx" } }),
    other("Rx", { ObjectNum: 32, Rx: { RxType: "LogicoyAccess" } }),
    other("Sheet", { ObjectNum: 33 }),
    other("Commlog", { ObjectNum: 34 }),
  ]);
  const { procedures, prescriptions, sheets, others } = toDelete(lines);
  expect([procedures, prescriptions, sheets, others].map((some) => some.map(({ row }) => row.ObjectNum))).toEqual([
    [21],
    [31],
    [33],
    [32, 34],
  ]);
  expect([deleteQuestion(1), deleteQuestion(3)]).toEqual(["Delete the selected item?", "Delete the 3 selected items?"]);
  expect(etagsOf(linesOf([planned, done]))).toEqual({ "21": '"a"' });
});

test("afterwards it is said what went, and what stayed for which reason", () => {
  const skipped = (Reason: "Completed" | "Payments" | "Refused", Detail = "") => ({ ProcNum: 1, Reason, Detail });
  expect(outcomeText({ deleted: 1, skipped: [], others: 0, faults: [] })).toBe("1 item deleted.");
  expect(
    outcomeText({
      deleted: 3,
      skipped: [skipped("Completed"), skipped("Completed"), skipped("Payments"), skipped("Refused", "It is in use.")],
      others: 1,
      faults: ["Sheet: Refused."],
    }),
  ).toBe(
    "3 items deleted. 2 skipped: completed, existing or locked. 1 skipped: has payments. 1 skipped: It is in use. " +
      "1 skipped: not a kind of item that is deleted from here. Sheet: Refused.",
  );
});

test("Edit All shows what all have, and sends only what is another", () => {
  const lines = linesOf([planned, done]);
  expect(startOf(lines)).toEqual({ day: null, provider: 1, clinic: null });
  expect(bodyOf(startOf(lines), lines)).toBeNull();
  expect(bodyOf({ day: "2026-05-05", provider: 1, clinic: 4 }, lines)).toEqual({
    ProcNums: [21, 22],
    ProcDate: "2026-05-05",
    ClinicNum: 4,
    Source: "EditAll",
    ETags: { "21": '"a"' },
  });
  expect(bodyOf({ day: null, provider: 2, clinic: null }, lines)).toMatchObject({ ProvNum: 2 });
});

test("completed work has no later day, unless the practice allows it; a claim closes the date", () => {
  const lines = linesOf([planned, done]);
  const later = { day: "2027-02-01", provider: null, clinic: null };
  expect(faultOf(later, lines, today, false)).toBe("Completed procedures can't have future dates.");
  expect(faultOf(later, lines, today, true)).toBeNull();
  expect(faultOf(later, linesOf([planned]), today, false)).toBeNull();
  expect(isOnClaim(lines)).toBe(false);
  expect(isOnClaim(linesOf([procedure(codes.crown, "TP", { PreauthClaimNums: [7] })]))).toBe(true);
});

// ---- Views -----------------------------------------------------------------------------------------------------------------------------

test("a view goes back as it came, with its columns in their order", () => {
  const whole = {
    ChartViewNum: 41,
    Description: "Planned",
    ProcStatuses: ["TP" as const],
    ObjectTypes: ["CommLog" as const, "CommLogFamily" as const],
    ShowProcNotes: false,
    IsAudit: false,
    SelectedTeethOnly: false,
    DatesShowing: "ThisYear" as const,
    IsTpCharting: true,
    DisplayFields: [
      { DisplayFieldNum: 2, InternalName: "Th", Description: "", ColumnWidth: 27, ItemOrder: 1 },
      { DisplayFieldNum: 1, InternalName: "Date", Description: "Day", ColumnWidth: 70, ItemOrder: 0 },
    ],
  };
  expect(bodyOfView(viewDraft(whole))).toEqual({
    ChartViewNum: 41,
    Description: "Planned",
    ProcStatuses: ["TP"],
    ObjectTypes: ["CommLog", "CommLogFamily"],
    ShowProcNotes: false,
    IsAudit: false,
    SelectedTeethOnly: false,
    DatesShowing: "ThisYear",
    IsTpCharting: true,
    DisplayFields: [
      { DisplayFieldNum: 1, InternalName: "Date", Description: "Day", ColumnWidth: 70 },
      { DisplayFieldNum: 2, InternalName: "Th", Description: "", ColumnWidth: 27 },
    ],
  });
});

test("a new view needs a name; it begins with what shows now", () => {
  const draft = newView({ ...everything(), rx: false });
  expect(faultOfView(draft)).toBe("View description cannot be blank.");
  const named = { ...draft, name: " Mine " };
  expect(faultOfView(named)).toBeNull();
  const body = bodyOfView(named);
  expect(body).toMatchObject({ Description: "Mine", DisplayFields: [] });
  expect(body.ChartViewNum).toBeUndefined();
  expect(body.ObjectTypes).not.toContain("Rx");
  const column = { DisplayFieldNum: null, InternalName: "Th", Description: "", ColumnWidth: 1.5 };
  expect(faultOfView({ ...named, columns: [column] })).toBe("A width is a whole number.");
});

test("one step up or down, and at the ends nothing", () => {
  expect(moved(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
  expect(moved(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
  const all = ["a", "b"];
  expect(moved(all, 0, -1)).toBe(all);
  expect(moved(all, 1, 1)).toBe(all);
});
