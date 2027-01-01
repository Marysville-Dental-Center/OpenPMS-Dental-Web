// SPDX-License-Identifier: AGPL-3.0-or-later
// A prescription stays on one paper, whatever the addresses are: the cases of the Windows app, all four places of its sheet for several with one to four
// prescriptions, and each address with one to four lines. crates/paper holds the same file (src/prescription.rs).
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { layoutOf, type SheetField } from "./drawing";
import { laidOut } from "./measure";

type Row = readonly [name: string, y: number, height: number, points: number];
const { Width, Height, Addresses, Sigs, Stands } = JSON.parse(
  readFileSync("../crates/paper/tests/rx-multi.json", "utf8"),
) as {
  Width: number;
  Height: number;
  Addresses: readonly (readonly string[])[];
  Sigs: readonly string[];
  /** For "patient's lines-practice's lines" where the fields of the first place stand, as the Windows app printed them. */
  Stands: Record<string, readonly Row[]>;
};

const Fields: readonly SheetField[] = JSON.parse(
  readFileSync("../crates/web-server/src/papers/filled/prescriptions.json", "utf8"),
).RxMulti;

function filled(patient: number, practice: number, count: number, sig: string): SheetField[] {
  const values: Record<string, string> = {
    "prov.nameFL": "Invented Provider",
    "clinic.address": (Addresses[practice - 1] ?? []).join("\r\n"),
    "clinic.cityStateZip": "Sampletown, WA 98000",
    "clinic.phone": "(555)555-0123",
    "pat.nameFL": "Jane Sample",
    "pat.Birthdate": "1/1/1980",
    "pat.HmPhone": "(555)555-0142",
    "pat.address": (Addresses[patient - 1] ?? []).join("\r\n"),
    "pat.cityStateZip": "Sampletown, WA 98000",
    RxDate: "1/1/2027",
    Sig: sig,
    Disp: "20",
    Refills: "0",
    DaysOfSupply: "10",
  };
  return Fields.map((field) => {
    if (field.FieldType !== "OutputText") return field;
    const [, name = "", number = "1"] = /^(.*?)([2-6]?)$/.exec(field.FieldName ?? "") ?? [];
    const place = Number(number || 1);
    if (name === "Drug" && place > count)
      return { ...field, FieldValue: "VOID", FontSize: 50, GrowthBehavior: "FillDown" } as SheetField;
    const value = name === "Drug" ? `Synthetic${place} 500 mg tab` : (values[name] ?? "");
    return { ...field, FieldValue: place > count ? "" : value };
  });
}

const cases = Object.keys(Stands).flatMap((lines) =>
  Sigs.flatMap((sig) => [1, 2, 3, 4].map((count) => ({ lines, sig, count }))),
);

test.each(cases)("addresses $lines, $count on the sheet: $sig", ({ lines, sig, count }) => {
  const [patient = 1, practice = 1] = lines.split("-").map(Number);
  const Sheet = { SheetType: "RxMulti", Width, Height, IsLandscape: true } as const;
  const { pages, refused, isApart, cut } = laidOut(layoutOf({ Sheet, Fields: filled(patient, practice, count, sig) }));
  expect({ refused, isApart, cut, pages: pages.length }).toEqual({ refused: [], isApart: false, cut: [], pages: 1 });
  const all = pages[0]?.fields ?? [];
  for (const place of [1, 2, 3, 4].slice(0, count)) {
    const end = place === 1 ? "" : String(place);
    const down = place > 2 ? 424 : 0;
    const made = (Stands[lines] ?? []).map(([name]) => {
      const one = all.find(({ key }) => key.FieldName === name + end);
      return [name, (one?.y ?? 0) - down, one?.height, one?.content.kind === "text" ? one.content.font.size : 0];
    });
    expect(made).toEqual(Stands[lines]);
  }
  // Where one signs, a line and a place without a drug.
  const ends = all.filter(({ key }) => key.FieldValue === "Signature of Prescriber").map(({ y }) => y);
  expect(ends.toSorted((one, other) => one - other)).toEqual([364, 364, 788, 788]);
});
