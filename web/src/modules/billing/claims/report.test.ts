// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Imported, importOff, isTooLarge, mostBytes, outcomeOf, readReport } from "./report";

const head = `ISA*00*${" ".repeat(10)}*00*${" ".repeat(10)}*ZZ*${"EXAMPLEPAYER".padEnd(15)}*ZZ*${"EXAMPLEOFFICE".padEnd(15)}*270101*1200*^*00501*000000001*0*T*:`;
const file = (...lines: string[]) => [head, "GS*HP*A*B", ...lines, "GE*1*1", "IEA*1*000000001", ""].join("~");

test("what a file is goes by what is in it", () => {
  expect(head).toHaveLength(105);
  expect(readReport(file("ST*835*0001", "SE*2*0001"))).toEqual({
    kind: "ERA (835)",
    isEra: true,
    isText: false,
    isCut: false,
  });
  expect(readReport(file("ST*277*0001"))).toMatchObject({ kind: "Claim status (277)", isEra: false });
  expect(readReport(file("ST*999*0001"))).toMatchObject({ kind: "Acknowledgment (999)" });
  expect(readReport(file("TA1*000000001*270101*1200*A*000"))).toMatchObject({ kind: "Acknowledgment (TA1)" });
  // One line for each part, and two kinds in one file.
  const lines = file("ST*997*0001", "ST*835*0002").replaceAll("~", "~\r\n");
  expect(readReport(lines)).toMatchObject({ kind: "Acknowledgment (997) and ERA (835)", isEra: true });
  // The file itself says what separates its parts.
  expect(readReport(file("ST*835*0001").replaceAll("*", "|").replaceAll("~", "\n"))).toMatchObject({ isEra: true });
  expect(readReport(file("ST*837*0001"))).toMatchObject({ kind: "X12 file (837)", isEra: false });
  expect(readReport("3 claims accepted\n")).toEqual({ kind: "Text report", isEra: false, isText: true, isCut: false });
});

test("what is no report is refused before anything goes out", () => {
  expect(readReport(" \r\n")).toEqual({ fault: "There is nothing in it." });
  expect(readReport(`${head}~GS*HP*A*B~ST*835*0001~BPR*I*12`)).toMatchObject({ isEra: true, isCut: true });
  for (const text of ["%PDF-1.7", "PK\u0003\u0004", "a\0b\0"])
    expect(readReport(text)).toEqual({ fault: "This is no text file." });
  // The marks around the text and its new lines count too.
  expect(isTooLarge({ MessageText: "a".repeat(mostBytes - 100) })).toBe(false);
  expect(isTooLarge({ MessageText: "\n".repeat(mostBytes) })).toBe(true);
});

const answer = (more: Partial<Imported>): Imported => ({
  EtransNums: [901],
  Etype: "ERA_835",
  AlreadyImported: false,
  SettledSendNums: [],
  Eras: [],
  ...more,
});
const era = { EtransNum: 901, Status: "Unprocessed" as const, Posted: [], Left: [] };

test("what came of it, also the second time", () => {
  expect(outcomeOf(answer({ Eras: [era] }))).toEqual([
    "Imported: 1 ERA.",
    "Nothing is posted yet. Open the ERA to enter it.",
  ]);
  const Left = [{ ClpSegmentIndex: 12, ClaimNum: 7, Reason: "Needs review." }];
  expect(outcomeOf(answer({ Eras: [{ ...era, Posted: [5, 6], Left }, era] }))).toEqual([
    "Imported: 2 ERAs.",
    "2 claims posted automatically.",
    "1 claim left for staff.",
  ]);
  expect(outcomeOf(answer({ Etype: "StatusNotify_277", SettledSendNums: [3] }))).toEqual([
    "Imported. It stands in the history.",
    "It shows that 1 send went out, which was not known.",
  ]);
  const before = "This file was imported before. Nothing was filed or posted now.";
  expect(outcomeOf(answer({ AlreadyImported: true, Eras: [era] }))).toEqual([before]);
  // Without a status it is gone.
  const gone = { EtransNum: 901, Posted: [], Left: [] };
  expect(outcomeOf(answer({ AlreadyImported: true, Eras: [gone] }))).toEqual([
    before,
    "Its ERA was deleted since. The same file can't bring it back.",
  ]);
  expect(outcomeOf(answer({ AlreadyImported: true, Eras: [gone, era] }))[1]).toMatch(/^1 of its 2 ERAs were deleted/);
});

test("only where the practice sends through a clearinghouse of its own and the server keeps the claims", () => {
  expect(importOff({ LegacyProgram: true, SendingOnly: true })).toBeUndefined();
  expect(importOff({ LegacyProgram: false, SendingOnly: true })).toMatch(/fetches their reports by itself/);
  expect(importOff({ LegacyProgram: true })).toMatch(/^The Windows app/);
  expect(importOff(undefined)).toBeTruthy();
});
