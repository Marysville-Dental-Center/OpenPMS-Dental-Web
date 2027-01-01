// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { cardSheets, type Piece } from "./post";

const pieces = Array.from(
  { length: 5 },
  (_, at): Piece => ({
    key: String(at),
    name: `Ines Example ${at}`,
    address: { Address: "1 Example Street", Address2: "", City: "Sampletown", State: "WA", Zip: "98000" },
    ClinicNum: null,
    body: "Hello",
  }),
);
const sheets = (perSheet: number) => cardSheets(pieces, perSheet, { Prefs: [], Clinics: [] });

test("one, three or four postcards go on a sheet, and three for any other stored number", () => {
  expect([1, 3, 4].map((perSheet) => sheets(perSheet).length)).toEqual([5, 2, 2]);
  const landscape = (perSheet: number) => sheets(perSheet)[0]?.Sheet.IsLandscape ?? false;
  expect([1, 3, 4].map(landscape)).toEqual([true, false, true]);
  for (const other of [0, 2, 5, Number.NaN]) expect(sheets(other)).toEqual(sheets(3));
});
