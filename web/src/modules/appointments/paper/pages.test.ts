// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { grayOf } from "./BookPaper";
import { faultOf, pagesOf, type Setup, setupOf, type Visit, wordsIn } from "./pages";

const setup: Setup = { from: 8, to: 17, letters: 8, columns: 4, isAcross: false, colors: "full" };
const prefs = (values: Record<string, string>) =>
  setupOf({ Prefs: Object.entries(values).map(([PrefName, ValueString]) => ({ PrefName, ValueString })) as never });

test("the practice's own settings, however the hours are written", () => {
  expect(
    prefs({
      ApptPrintTimeStart: "2001-01-01 07:00:00",
      ApptPrintTimeStop: "5:00:00 PM",
      ApptPrintFontSize: "6",
      ApptPrintColumnsPerPage: "5",
      ApptPrintIsLandscape: "1",
      ApptPrintColorBehavior: "2",
    }),
  ).toEqual({ from: 7, to: 17, letters: 6, columns: 5, isAcross: true, colors: "gray" });
  // Midnight at the end is the whole day.
  expect(prefs({ ApptPrintTimeStart: "12:00:00 AM", ApptPrintTimeStop: "00:00:00" })).toMatchObject({
    from: 0,
    to: 24,
  });
});

test("what can't be printed is said in the words of the old window", () => {
  expect(faultOf(setup)).toBeNull();
  expect(faultOf({ ...setup, to: 8 })).toBe("Start time must be different than stop time.");
  expect(faultOf({ ...setup, to: 7 })).toBe("Start time cannot exceed stop time.");
  expect(faultOf({ ...setup, columns: 0 })).toBe("Columns per page cannot be 0 or less.");
  expect(faultOf({ ...setup, letters: 0 })).toContain("points");
});

test("pages: first beside each other, then below each other, in whole hours and without a gap", () => {
  // 961 hundredths of an inch for lines of 13.3: twelve rows an hour make six hours.
  const pages = pagesOf(setup, 6, 12, false);
  expect(pages.map(({ columns, from, to }) => [columns[0], columns[1], from / 60, to / 60])).toEqual([
    [0, 4, 8, 14],
    [4, 6, 8, 14],
    [0, 4, 14, 17],
    [4, 6, 14, 17],
  ]);
  // A week is one sheet wide.
  expect(pagesOf(setup, 30, 6, true).every(({ columns }) => columns[0] === 0 && columns[1] === 30)).toBe(true);
  // An hour taller than the sheet is divided.
  const tall = pagesOf({ ...setup, letters: 20, to: 9 }, 1, 48, false);
  expect(tall[0]).toMatchObject({ from: 480 });
  expect(tall.at(-1)?.to).toBe(540);
  expect(tall.every((one, at) => at === 0 || one.from === tall[at - 1]?.to)).toBe(true);
});

const visit = (more: Partial<Visit>): Visit =>
  ({ key: 1, start: 540, stop: 600, at: 0, of: 1, name: "Demo, Ines", lines: ["Crown"], alerts: [], ...more }) as Visit;

test("a medical alert stands on the paper as a whole, or the mark says that there is one", () => {
  const alerts = ["Made-up alert: sits up slowly, and is never left alone in the chair"];
  const big = wordsIn(visit({ alerts }), 200, 180, setup);
  expect(big).toMatchObject({ title: "9:00 Demo, Ines", isMarked: false, alerts, lines: ["Crown"] });
  const small = wordsIn(visit({ alerts }), 27, 180, setup);
  expect(small).toMatchObject({ isMarked: true, alerts: [] });
  expect(wordsIn(visit({}), 14, 40, setup).isMarked).toBe(false);
  // Three lines need more than three times the height of a line: the frame, and words that don't fit begin a new one.
  const short = ["Allergic to made-up pills"];
  expect(wordsIn(visit({ alerts: short }), 40, 115, setup).isMarked).toBe(true);
  expect(wordsIn(visit({ alerts: short }), 54, 115, setup).isMarked).toBe(false);
});

test("gray has the lightness of the color", () => {
  expect(grayOf("#ffffff")).toBe("#ffffff");
  expect(grayOf("#ff0000")).toBe("#4c4c4c");
});
