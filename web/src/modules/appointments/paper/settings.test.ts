// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { afterSave, itemsOf, setupWith, stillChanged, theirsOf, unchanged, withChange } from "./settings";

const prefs = (values: Record<string, string>) =>
  Object.entries(values).map(([PrefName, ValueString]) => ({ PrefName, ValueString })) as never;
const practice = prefs({ ApptPrintTimeStart: "8:00:00 AM", ApptPrintTimeStop: "17:00:00", ApptPrintFontSize: "8" });

test("nothing is saved that says the same in other words", () => {
  expect(itemsOf(practice, unchanged)).toEqual([]);
  expect(itemsOf(practice, withChange(practice, unchanged, { from: 8, letters: 8 }))).toEqual([]);
});

test("each setting goes as the API has it, with what was stored when one began; a missing one had nothing", () => {
  const changes = withChange(practice, unchanged, { from: 7, to: 24, letters: 9, columns: 3, isAcross: true });
  expect(itemsOf(practice, withChange(practice, changes, { colors: "gray" }))).toEqual([
    { PrefName: "ApptPrintTimeStart", ValueString: "2011-01-01 07:00:00", ValueOld: "8:00:00 AM" },
    { PrefName: "ApptPrintTimeStop", ValueString: "2011-01-01 00:00:00", ValueOld: "17:00:00" },
    { PrefName: "ApptPrintFontSize", ValueString: "9", ValueOld: "8" },
    { PrefName: "ApptPrintColumnsPerPage", ValueString: "3", ValueOld: null },
    { PrefName: "ApptPrintIsLandscape", ValueString: "1", ValueOld: null },
    { PrefName: "ApptPrintColorBehavior", ValueString: "2", ValueOld: null },
  ]);
});

test("what a colleague saves meanwhile shows where nothing was changed here, and isn't overwritten unseen", () => {
  const changes = withChange(practice, unchanged, { letters: 9 });
  const now = prefs({ ApptPrintTimeStart: "06:00:00", ApptPrintFontSize: "12" });
  expect(setupWith(now, changes)).toMatchObject({ from: 6, letters: 9 });
  expect(itemsOf(now, changes)).toEqual([{ PrefName: "ApptPrintFontSize", ValueString: "9", ValueOld: "8" }]);
  expect(theirsOf(now, changes)).toBe("letters of 12 points");
});

test("after a save there is nothing left, and the next one goes by what was saved", () => {
  const changes = withChange(practice, unchanged, { letters: 9 });
  const saved = afterSave(changes, itemsOf(practice, changes));
  expect(itemsOf(practice, saved)).toEqual([]);
  expect(itemsOf(practice, withChange(practice, saved, { letters: 10 }))).toEqual([
    { PrefName: "ApptPrintFontSize", ValueString: "10", ValueOld: "9" },
  ]);
});

test("once the practice has it, it follows the practice again; what isn't saved stays", () => {
  const changes = withChange(practice, unchanged, { letters: 9, columns: 3 });
  const now = prefs({ ApptPrintFontSize: "9" });
  const left = stillChanged(now, changes);
  expect(left).toEqual({ mine: { columns: 3 }, was: { columns: null } });
  expect(setupWith(prefs({ ApptPrintFontSize: "11" }), left)).toMatchObject({ letters: 11, columns: 3 });
});
