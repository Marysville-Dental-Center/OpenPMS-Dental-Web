// SPDX-License-Identifier: AGPL-3.0-or-later
// A built-in prescription of a server with the older places comes on paper exactly as one of a server with ours.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { type Filled, layoutOf, type SheetField } from "../../app/sheets/drawing";
import { laidOut } from "../../app/sheets/measure";
import { inOurPlaces } from "./places";
import type { Kind } from "./sheet";

const layouts: Record<Kind, SheetField[]> = JSON.parse(
  readFileSync("../crates/web-server/src/papers/filled/prescriptions.json", "utf8"),
);
const sizes = {
  Rx: { Width: 425, Height: 550, IsLandscape: true },
  RxMulti: { Width: 850, Height: 1100, IsLandscape: true },
  RxInstruction: { Width: 850, Height: 1100, IsLandscape: false },
} satisfies Record<Kind, Filled["Sheet"]>;
const addresses = [
  "12345 Sample Road",
  "12345 Sample Road\r\nApartment 3456",
  "12345 North Sample Boulevard Extension, Building 12\r\nApartment 3456",
  "12345 North Sample Boulevard Extension, Building 12\r\nApartment 3456, care of Sampletown Family Services",
];
const lines = (count: number) =>
  Array.from({ length: count }, (_, at) => `Line ${at + 1} of what one takes`).join("\r\n");
const long =
  "Take one tablet by mouth every six hours with food as needed for pain. Do not take more than four tablets in one day. Do not drive while you take it. Call us if it does not help.";

interface Case {
  sigs: readonly string[];
  patient?: string;
  practice?: string;
}
/** As a server fills it that has our places. */
function filled(kind: Kind, { sigs, patient = "1 Sample Rd", practice = "2 Sample Rd" }: Case): Filled {
  const values: Record<string, string> = {
    "prov.nameFL": "Invented Provider",
    "clinic.address": practice,
    "clinic.cityStateZip": "Sampletown, WA 98000",
    "clinic.phone": "(555)555-0123",
    "pat.nameFL": "Jane Sample",
    "pat.Birthdate": "1/1/1980",
    "pat.HmPhone": "(555)555-0142",
    "pat.address": patient,
    "pat.cityStateZip": "Sampletown, WA 98000",
    RxDate: "1/1/2027",
    Disp: "20",
    Refills: "0",
    DaysOfSupply: "10",
    "rxpat.PatientInstruction": sigs[0] ?? "",
  };
  const Fields = layouts[kind].map((usual): SheetField => {
    const field: SheetField = { FieldName: "", FieldValue: "", FontIsBold: false, GrowthBehavior: "None", ...usual };
    if (field.FieldType !== "OutputText") return field;
    const [, known = "", number = ""] = /^(.*?)([2-4]?)$/.exec(field.FieldName ?? "") ?? [];
    const sig = sigs[Number(number || 1) - 1];
    if (sig === undefined)
      return known === "Drug"
        ? { ...field, FieldValue: "VOID", FontSize: 50, GrowthBehavior: "FillDown" as const }
        : field;
    return {
      ...field,
      FieldValue: known === "Sig" ? sig : known === "Drug" ? `Synthetic${number}` : (values[known] ?? ""),
    };
  });
  return { Sheet: { SheetType: kind, ...sizes[kind] }, Fields };
}

/** What the older layouts have elsewhere. In another order, and with what is on no paper, as a server sends them. */
function older({ Sheet, Fields }: Filled): Filled {
  const before = (field: SheetField): SheetField => {
    const { FieldName = "", FieldValue, YPos = 0 } = field;
    if (/^Sig/.test(FieldName)) return { ...field, Width: 325, Height: 28 };
    if (/^pat\.nameFL/.test(FieldName)) return { ...field, Width: 150 };
    if (/^pat\.cityStateZip/.test(FieldName)) return { ...field, Width: 170 };
    if (/^Refills/.test(FieldName) || FieldValue === "Refills:") return { ...field, YPos: YPos - 17 };
    if (/^ProcCode/.test(FieldName)) return { ...field, YPos: YPos - 13 };
    if (/^DaysOfSupply/.test(FieldName)) return { ...field, YPos: YPos - 7 };
    return FieldName === "rxpat.PatientInstruction" ? { ...field, GrowthBehavior: "None" } : field;
  };
  const parameter: SheetField = { FieldType: "Parameter", FieldName: "RxNum", FieldValue: "1" };
  return { Sheet, Fields: [parameter, ...Fields.map(before).toReversed()] };
}
const onPaper = (sheet: Filled) => {
  const { pages, refused, cut } = laidOut(layoutOf(sheet));
  const fields = pages.map((page) =>
    page.fields
      .map(({ key, letters, pieces, x, y, width, height }) =>
        JSON.stringify([key.FieldType, key.FieldName, x, y, width, height, letters, pieces]),
      )
      .toSorted(),
  );
  return { refused, cut, fields };
};

const cases = addresses.flatMap((patient) =>
  addresses.flatMap((practice) =>
    [lines(1), long].flatMap((sig) => [1, 2, 3, 4].map((count) => ({ patient, practice, sig, count }))),
  ),
);
test("several on a sheet, in all 128 cases of addresses and directions: the same paper from both servers", async () => {
  expect(cases).toHaveLength(128);
  for (const { patient, practice, sig, count } of cases) {
    const ours = filled("RxMulti", { sigs: Array.from({ length: count }, () => sig), patient, practice });
    expect(onPaper(await inOurPlaces(older(ours), "RxMulti"))).toEqual(onPaper(ours));
  }
});

test.each(["Rx", "RxMulti"] as const)(
  "%s: up to four lines of directions are whole on one paper, five are refused",
  async (kind) => {
    for (const count of [1, 2, 3, 4, 5]) {
      const sigs = Array.from({ length: kind === "Rx" ? 1 : 4 }, () => lines(count));
      const { pages, refused } = laidOut(layoutOf(await inOurPlaces(older(filled(kind, { sigs })), kind)));
      expect([count, pages.length, refused.length > 0]).toEqual([count, 1, count > 4]);
      // Where one signs stays below its drug, in its own place.
      const signed = (pages[0]?.fields ?? []).filter(({ key }) => key.FieldValue === "Signature of Prescriber");
      expect(signed.map(({ y }) => y)).toEqual(kind === "Rx" ? [364] : [364, 364, 788, 788]);
    }
    // Without this, three were too many.
    expect(laidOut(layoutOf(older(filled(kind, { sigs: [lines(3)] })))).refused).toHaveLength(1);
  },
);

test("the patient's instructions grow as ours do", async () => {
  const ours = filled("RxInstruction", { sigs: [lines(9)] });
  expect(onPaper(await inOurPlaces(older(ours), "RxInstruction"))).toEqual(onPaper(ours));
});

test("what has our places already, other ones, or a field more or less stays as it came", async () => {
  const ours = filled("Rx", { sigs: [lines(1)] });
  const old = older(ours);
  const same = async (sheet: Filled) => expect(await inOurPlaces(sheet, "Rx")).toBe(sheet);
  await same(ours);
  await same({ ...ours, Fields: ours.Fields.map((one) => (one.FieldName === "Sig" ? { ...one, Height: 64 } : one)) });
  await same({ ...old, Fields: old.Fields.filter((one) => one.FieldName !== "Disp") });
  await same({
    ...old,
    Fields: old.Fields.map((one) => (one.FieldName === "Disp" ? { ...one, FieldName: "Quantity" } : one)),
  });
  await same({
    ...old,
    Fields: old.Fields.map((one) => (one.FieldValue === "Sig:" ? { ...one, FieldValue: "Use:" } : one)),
  });
});
