// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { listsOf } from "../testing";
import { typedOver } from "../useDraft";
import {
  changesOf,
  chooseType,
  creation,
  type Draft,
  disable,
  draftOf,
  faultOf,
  hasSeveral,
  isSame,
  newRecall,
  partFault,
  prophyPerio,
} from "./recall";

const types = [
  { RecallTypeNum: 1, Description: "Prophy", DefaultInterval: { Months: 6 } },
  { RecallTypeNum: 3, Description: "Perio", DefaultInterval: { Months: 3 } },
  { RecallTypeNum: 4, Description: "Checkup", DefaultInterval: { Years: 1, Days: 1 } },
];
const lists = listsOf({
  prefs: { RecallTypeSpecialProphy: "1", RecallTypeSpecialPerio: "3" },
  RecallTypes: types,
});
const triggers = [
  { RecallTriggerNum: 1, RecallTypeNum: 1, CodeNum: 1 },
  { RecallTriggerNum: 2, RecallTypeNum: 3, CodeNum: 2 },
] as never;
const recall = {
  RecallNum: 7,
  PatNum: 912,
  RecallTypeNum: 1,
  DateDue: "2026-11-20",
  DateDueCalc: "2026-11-20",
  DatePrevious: "2026-05-20",
  RecallInterval: { Years: 0, Months: 6, Weeks: 0, Days: 0 },
  RecallStatus: null,
  Priority: "Normal" as const,
  DisableUntilBalance: 0,
  DisableUntilDate: "0001-01-01",
  Note: "",
};
const draft = (more: Partial<Draft> = {}): Draft => ({ ...draftOf(recall), ...more });

test("only what was changed is sent, and the interval always whole", () => {
  expect(changesOf(draft(), recall)).toEqual({});
  const interval = { ...draft().interval, Months: "4" };
  expect(changesOf(draft({ interval, isAsap: true }), recall)).toEqual({
    RecallInterval: { Years: 0, Months: 4, Weeks: 0, Days: 0 },
    Priority: "ASAP",
  });
  // An empty part is none.
  expect(changesOf(draft({ interval: { Years: "", Months: "6", Weeks: "", Days: "" } }), recall)).toEqual({});
  expect(changesOf(draft({ DateDue: null, RecallStatus: 951 }), recall)).toEqual({ DateDue: null, RecallStatus: 951 });
});

test("a new one is for every six months until a type is chosen, and is sent whole", () => {
  const blank = draftOf(newRecall);
  expect([blank.RecallTypeNum, blank.interval.Months]).toEqual([null, "6"]);
  expect(creation({ ...blank, RecallTypeNum: 1 }, 912)).toMatchObject({
    PatNum: 912,
    RecallTypeNum: 1,
    DateDue: null,
    RecallInterval: { Months: 6 },
    IsDisabled: false,
  });
});

test("a type brings its interval; one that no procedure sets off is due from today on", () => {
  const choose = (at: number) => chooseType(draftOf(newRecall), types[at] as never, triggers, "2027-03-10");
  expect(choose(1)).toMatchObject({ RecallTypeNum: 3, DateDue: null, interval: { Months: "3", Years: "0" } });
  expect(choose(2)).toMatchObject({ RecallTypeNum: 4, DateDue: "2028-03-11" });
});

test("what can't be saved is said in the words of the window", () => {
  expect(faultOf(draft(), false)).toBeUndefined();
  expect(faultOf(draft({ RecallTypeNum: null }), false)).toBe("Please pick a type first.");
  expect(faultOf(draft({ TimePatternOverride: "/X x/" }), false)).toMatch(/may only contain/);
  expect(faultOf(draft({ TimePatternOverride: "/XX/" }), false)).toBeUndefined();
  expect(faultOf(draft(), true)).toMatch(/data entry errors/);
  expect(faultOf(draft({ interval: { Years: "128", Months: "0", Weeks: "0", Days: "0" } }), false)).toMatch(/errors/);
  expect(faultOf(draft({ DisableUntilBalance: -5 }), false)).toMatch(/greater than zero/);
  expect(["", "0", "255"].map((text) => partFault("Months", text))).toEqual([null, null, null]);
  expect(["256", "-1", "1.5", "x"].filter((text) => partFault("Months", text) === null)).toEqual([]);
});

test("one that is disabled has no due date, and gets the calculated one back", () => {
  const off = disable(draft({ DateDue: "2027-02-01" }), true, recall);
  expect([off.IsDisabled, off.DateDue]).toEqual([true, null]);
  expect(disable(off, false, recall).DateDue).toBe("2026-11-20");
});

test("Prophy and Perio take each other's place; who has neither gets a Perio recall", () => {
  const perio = { ...recall, RecallNum: 8, RecallTypeNum: 3 };
  expect(prophyPerio([recall], lists, triggers)).toEqual({
    name: "Set Perio",
    todo: { does: "switch", RecallNum: 7, RecallTypeNum: 3 },
  });
  expect(prophyPerio([perio], lists, triggers)).toEqual({
    name: "Set Prophy",
    todo: { does: "switch", RecallNum: 8, RecallTypeNum: 1 },
  });
  expect(prophyPerio([], lists, triggers)).toEqual({ name: "Set Perio", todo: { does: "add", RecallTypeNum: 3 } });
  for (const why of [prophyPerio([recall], lists, []), prophyPerio([], listsOf({ RecallTypes: types }), triggers)])
    expect(why.todo).toMatchObject({ does: "nothing", why: expect.stringContaining("not setup properly") });
  expect([hasSeveral([recall], lists), hasSeveral([recall, perio], lists)]).toEqual([false, true]);
});

test("a sync that changed nothing is no reason to read again", () => {
  expect(isSame([recall], [{ ...recall, Note: "x", DateScheduled: null }])).toBe(true);
  expect(isSame([recall], [{ ...recall, DateDue: "2026-12-01" }])).toBe(false);
  expect(isSame([recall], [])).toBe(false);
});

test("what was typed stays over a newer row, and what wasn't touched is the newer one's", () => {
  const newer = draftOf({ ...recall, Note: "Called", RecallStatus: 951 });
  expect(typedOver(draft({ Note: "Prefers mornings" }), draft(), newer)).toMatchObject({
    Note: "Prefers mornings",
    RecallStatus: 951,
  });
});
