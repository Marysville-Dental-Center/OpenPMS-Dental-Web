// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of the ortho chart, without a page.
import { describe, expect, test } from "vitest";
import { makeLists, stored, today, UserNum } from "./testing";
import {
  afterSent,
  bodyOf,
  type Change,
  cleared,
  deleted,
  hasSignature,
  hasToday,
  inTime,
  isChanged,
  isDoneIn,
  newVisit,
  type Range,
  showsOn,
  signed,
  spanWords,
  type Tab,
  tabsOf,
  typed,
  visitsOf,
  whyNotEdit,
} from "./visits";

const lists = makeLists();
const [visitsTab, records] = tabsOf(lists) as [Tab, Tab];
const known = new Set(lists.fields.map((one) => one.Description));
const all: Range = { from: null, to: null };
const [march, december] = visitsOf([
  stored(41, "2026-03-12", { "Upper Wire": "Brackets", "Record Note": "Photos" }, { Signature: "0:abc" }),
  stored(42, "2026-12-10", { "Upper Wire": "0.016", Hygiene: "Good" }),
]) as [ReturnType<typeof newVisit>, ReturnType<typeof newVisit>];
const stroke = [
  [
    [1, 1],
    [2, 2],
  ],
] as const;
const changes = (...list: readonly (readonly [number, Change])[]) => new Map(list);
const me = { UserNum, hasSigner: false };

describe("the practice's tabs and fields", () => {
  test("in their order, without what is hidden or gone, with the tab's own width", () => {
    expect([visitsTab.name, records.name]).toEqual(["Visits", "Records"]);
    expect(visitsTab.columns.map(({ head, width, kind }) => [head, width, kind])).toEqual([
      ["Provider", 100, "provider"],
      ["Upper Wire", 130, "text"],
      ["Hygiene", 100, "pick"],
      ["Note", 100, "text"],
      ["Signature", 100, "signature"],
    ]);
    expect(visitsTab.columns[2]?.choices).toEqual(["Good", "Fair", "Poor"]);
    // Another field with the same heading: its values are its own.
    expect(records.columns).toEqual([expect.objectContaining({ name: "Record Note", head: "Note" })]);
    expect(hasSignature(lists)).toBe(true);
  });
});

describe("which rows show", () => {
  const shows = (visit: typeof march, tab: Tab, change?: Change, range = all) =>
    showsOn(visit, change, tab, { known, range, today });

  test("those with something on this tab, and those of today on each", () => {
    expect(shows(march, records)).toBe(true);
    expect(shows(december, records)).toBe(false);
    expect(shows({ ...december, time: `${today}T00:00:00` }, records)).toBe(true);
    expect(shows(newVisit(-1, `${today}T00:00:00`, 7), records)).toBe(true);
    expect(shows(december, visitsTab, undefined, { from: "2026-12-11", to: null })).toBe(false);
  });

  test("one of fields that the practice no longer has doesn't count as today's", () => {
    const old = { ...march, time: `${today}T00:00:00`, values: { Gone: "x" } };
    expect(hasToday([old], known, today)).toBe(false);
    expect(hasToday([march, { ...old, values: {} }], known, today)).toBe(true);
  });

  test("by their time, the new ones last", () => {
    const now = newVisit(-1, december.time, 7);
    expect(inTime([now, december, march]).map(({ key }) => key)).toEqual([41, 42, -1]);
  });
});

describe("what is saved", () => {
  test("only what changed, and nothing when it is as it was again", () => {
    const change = typed(december, undefined, { "Upper Wire": "0.018", Hygiene: "Good" });
    expect(bodyOf([march, december], changes([42, change]), me)).toEqual({
      Rows: [{ OrthoChartRowNum: 42, Cells: [{ FieldName: "Upper Wire", FieldValue: "0.018" }] }],
      DeletedRows: [],
    });
    const back = typed(december, change, { "Upper Wire": "0.016" });
    expect(isChanged(december, back)).toBe(false);
    expect(bodyOf([december], changes([42, back]), me)).toBeNull();
  });

  test("a new row with its day and provider, but none that is empty", () => {
    const fresh = newVisit(-1, `${today}T00:00:00`, 7);
    expect(bodyOf([fresh], changes([-1, signed(undefined, stroke, null)]), me)).toBeNull();
    const change = signed(typed(fresh, undefined, { Note: "Made up" }), stroke, 2);
    expect(bodyOf([fresh], changes([-1, change]), { UserNum, hasSigner: true })?.Rows).toEqual([
      {
        DateTimeService: "2026-12-31T00:00:00",
        ProvNum: 7,
        Cells: [{ FieldName: "Note", FieldValue: "Made up" }],
        Signature: expect.objectContaining({ Strokes: [[...stroke[0]]] }),
        SignerUserNum: 2,
      },
    ]);
  });

  test("with a second person each row says whose it is", () => {
    const Rows = bodyOf(
      [march, december],
      changes([41, signed(undefined, stroke, 2)], [42, typed(december, undefined, { Note: "Made up" })]),
      { UserNum, hasSigner: true },
    )?.Rows;
    expect(Rows?.map(({ SignerUserNum }) => SignerUserNum)).toEqual([2, UserNum]);
  });

  test("typing takes the signature away that was just drawn", () => {
    expect(typed(december, signed(undefined, stroke, 2), { Note: "x" })).toMatchObject({ strokes: [], signer: null });
    expect(bodyOf([march], changes([41, cleared()]), me)?.Rows[0]?.Signature).toEqual({ Clear: true });
  });

  test("Delete takes what stands on this tab, and the row when nothing else is in it", () => {
    expect(bodyOf([march], changes([41, deleted(march, undefined, visitsTab)]), me)).toEqual({
      Rows: [{ OrthoChartRowNum: 41, Cells: [{ FieldName: "Upper Wire", FieldValue: "" }] }],
      DeletedRows: [],
    });
    expect(bodyOf([december], changes([42, deleted(december, undefined, visitsTab)]), me)).toEqual({
      Rows: [],
      DeletedRows: [42],
    });
  });
});

describe("a save without an answer that was done after all", () => {
  test("a new visit is found by its moment, however the server writes it, and not by its day alone", () => {
    const fresh = newVisit(-1, `${today}T00:00:00-08:00`, 7);
    const sent = { visits: [fresh], changes: changes([-1, typed(fresh, undefined, { Note: "Made up" })]) };
    const row = (time: string) => ({ ...fresh, key: 50, time, values: { Note: "Made up" } });
    for (const time of ["2026-12-31T00:00:00-08:00", "2026-12-31T08:00:00Z", "2026-12-31T00:00:00.000-08:00"]) {
      expect(isDoneIn(sent, [row(time)])).toBe(true);
      expect(afterSent(sent, sent.changes, [row(time)]).numbers).toEqual(new Map([[-1, 50]]));
    }
    expect(isDoneIn(sent, [row("2026-12-31T09:30:00-08:00")])).toBe(false);
  });

  const fresh = newVisit(-1, `${today}T00:00:00`, 7);
  const change = typed(fresh, undefined, { Note: "Made up" });
  const sent = { visits: [december, fresh], changes: changes([-1, change]) };
  const now = { ...fresh, key: 77, values: { Note: "Made up" } };

  test("is seen in the rows, when they are read again", () => {
    expect(isDoneIn(sent, [december])).toBe(false);
    expect(isDoneIn(sent, [december, { ...now, values: { Note: "Somebody else's" } }])).toBe(false);
    expect(isDoneIn(sent, [december, now])).toBe(true);
    const gone = { visits: [march, december], changes: changes([42, deleted(december, undefined, visitsTab)]) };
    expect(isDoneIn(gone, [march, december])).toBe(false);
    expect(isDoneIn(gone, [march])).toBe(true);
  });

  test("leaves nothing, or only what was typed since, in the row that there is now", () => {
    expect(afterSent(sent, sent.changes, [december, now]).changes.size).toBe(0);
    const more = typed(fresh, change, { Note: "Made up, and more", Hygiene: "Good" });
    const { changes: left, numbers } = afterSent(sent, changes([-1, more]), [december, now]);
    expect(numbers.get(-1)).toBe(77);
    expect(bodyOf([december, now], left, me)?.Rows).toEqual([
      {
        OrthoChartRowNum: 77,
        Cells: [
          { FieldName: "Note", FieldValue: "Made up, and more" },
          { FieldName: "Hygiene", FieldValue: "Good" },
        ],
      },
    ]);
  });

  test("what was let go since is taken back", () => {
    expect(afterSent(sent, new Map(), [december, now]).changes.get(77)?.isDeleted).toBe(true);
    const other = { visits: [december], changes: changes([42, typed(december, undefined, { "Upper Wire": "0.018" })]) };
    const saved = { ...december, values: { ...december.values, "Upper Wire": "0.018" } };
    expect(afterSent(other, new Map(), [saved]).changes.get(42)?.values).toEqual({ "Upper Wire": "0.016" });
  });
});

describe("who may change a row", () => {
  const rights = (...has: string[]) => ({
    missing: (one: string) => (has.includes(one) ? {} : { needs: one }),
    missingAny: (some: readonly string[]) => (some.some((one) => has.includes(one)) ? {} : { needs: some }),
  });
  const own = { UserNum, canSign: true };

  test("with the smaller right those that nobody else has signed", () => {
    expect(whyNotEdit(march, rights("OrthoChartEditFull"), own)).toBeUndefined();
    expect(whyNotEdit(march, rights("OrthoChartEditUser"), own)).toContain("OrthoChartEditFull");
    expect(whyNotEdit({ ...march, UserNum }, rights("OrthoChartEditUser"), own)).toBeUndefined();
    expect(whyNotEdit(december, rights("OrthoChartEditUser"), own)).toBeUndefined();
    expect(whyNotEdit(december, rights(), own)).toBeTruthy();
  });
});

test("the time of the treatment in words", () => {
  expect(spanWords("2026-03-12", today)).toBe("9 months, 19 days");
  expect(spanWords("2025-12-31", today)).toBe("1 year");
  expect(spanWords(today, today)).toBe("0 days");
});
