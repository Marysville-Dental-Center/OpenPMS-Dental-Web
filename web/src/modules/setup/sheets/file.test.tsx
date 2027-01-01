// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout as a file, and back.
import { expect, test } from "vitest";
import { asFile, fromFile, picturesOf } from "./file";
import type { Whole } from "./sheets";

const made: Whole = {
  SheetDef: {
    SheetDefNum: 9,
    Description: "Made-up & <new>",
    SheetType: "PatientForm",
    FontSize: 8.5,
    FontName: "Arial",
    Width: 850,
    Height: 1100,
    IsLandscape: false,
    PageCount: 2,
    BypassGlobalLock: "BypassAlways",
    HasMobileLayout: true,
    DateTCreated: "2026-05-04T09:00:00",
    RevID: 3,
    AutoCheckSaveImageDocCategory: 77,
  },
  Fields: [
    {
      SheetFieldDefNum: 5,
      SheetDefNum: 9,
      FieldType: "StaticText",
      FieldValue: "one\r\ntwo  ¿sí?",
      XPos: 50,
      ItemColor: -65536,
      Language: "spa",
    },
    { SheetFieldDefNum: 6, SheetDefNum: 9, FieldType: "Image", FieldName: "logo.gif", TextAlign: "Center" },
  ],
};
const read = (text: string, categories: readonly number[] = []) => {
  const found = fromFile(text, (number) => categories.includes(number));
  if ("wrong" in found) throw new Error(found.wrong);
  return found;
};
const wrongOf = (text: string) => {
  const found = fromFile(text, () => false);
  return "wrong" in found ? found.wrong : null;
};
const fileOf = (inside: string, fields = "") =>
  `<?xml version="1.0"?><SheetDef><SheetType>Consent</SheetType>${inside}<SheetFieldDefs>${fields}</SheetFieldDefs></SheetDef>`;

test("a layout comes back from its file as it was, without its numbers", () => {
  const { body, leftOut } = read(asFile(made), [77]);
  expect(leftOut).toEqual([]);
  expect(body.SheetDef).toMatchObject({
    Description: "Made-up & <new>",
    SheetType: "PatientForm",
    FontSize: 8.5,
    PageCount: 2,
    BypassGlobalLock: "BypassAlways",
    HasMobileLayout: true,
    AutoCheckSaveImageDocCategory: 77,
  });
  expect(body.SheetDef).not.toHaveProperty("SheetDefNum");
  expect(body).toMatchObject({ RevID: 3 });
  expect(body).not.toHaveProperty("IsCopyWithoutDate");
  expect(body.Fields).toMatchObject([
    { FieldType: "StaticText", FieldValue: "one\r\ntwo  ¿sí?", XPos: 50, ItemColor: -65536, Language: "spa" },
    { FieldType: "Image", FieldName: "logo.gif", TextAlign: "Center", GrowthBehavior: "None", ItemColor: -16777216 },
  ]);
  for (const one of body.Fields) expect(one).not.toHaveProperty("SheetFieldDefNum");
  expect(picturesOf(body.Fields)).toEqual(["logo.gif"]);
});

test("the file is as the Windows app writes it: each element in its place, line ends as signs", () => {
  const text = asFile(made);
  expect(text.startsWith('<?xml version="1.0" encoding="utf-8"?>\r\n<SheetDef ')).toBe(true);
  expect(text).toContain("<FieldValue>one&#xD;\ntwo  ¿sí?</FieldValue>");
  expect(text).toContain("<Description>Made-up &amp; &lt;new&gt;</Description>");
  expect(text).toContain("<FontName />");
  expect(asFile({ ...made, SheetDef: { ...made.SheetDef, DateTCreated: null } })).toContain(
    "<DateTCreated>0001-01-01T00:00:00</DateTCreated>",
  );
});

test("an old file: no day, no color, and it stays an old one", () => {
  const { body } = read(
    fileOf(
      "<DateTCreated>0001-01-01T00:00:00</DateTCreated>",
      "<SheetFieldDef><FieldType>Line</FieldType></SheetFieldDef>",
    ),
  );
  expect(body).toMatchObject({ IsCopyWithoutDate: true, Fields: [{ FieldType: "Line", ItemColor: -16777216 }] });
});

test("what can't be taken over is named, and what was never filled in isn't", () => {
  const more =
    "<NewThing>yes</NewThing><Empty /><Off>false</Off><AutoCheckSaveImageDocCategory>5</AutoCheckSaveImageDocCategory>";
  const { body, leftOut } = read(fileOf(more));
  expect(leftOut).toEqual(["NewThing", "AutoCheckSaveImageDocCategory"]);
  expect(body.SheetDef).not.toHaveProperty("AutoCheckSaveImageDocCategory");
  // A newer server's own goes into the file, and is named by who can't read it.
  const newer = { ...made, SheetDef: { ...made.SheetDef, NewThing: "yes" } } as Whole;
  expect(read(asFile(newer), [77]).leftOut).toEqual(["NewThing"]);
});

test("line ends that came as single signs are those of a layout again, and it goes out as one from the Windows app", () => {
  const words = (ends: string) =>
    `<SheetFieldDef><FieldType>StaticText</FieldType><FieldValue>one${ends}two</FieldValue></SheetFieldDef>`;
  for (const ends of ["\n", "\r\n", "&#xD;\n", "&#xD;&#xA;"]) {
    const { body } = read(fileOf("", words(ends)));
    expect(body.Fields[0]?.FieldValue).toBe("one\r\ntwo");
    expect(asFile({ ...made, Fields: [{ ...made.Fields[0], ...body.Fields[0] }] } as Whole)).toContain(
      "<FieldValue>one&#xD;\ntwo</FieldValue>",
    );
  }
});

test("a layout without any field is one, and a header for phones is kept where no phone shows it", () => {
  expect(read(fileOf("")).body.Fields).toEqual([]);
  expect(read("<SheetDef><SheetType>Rx</SheetType><SheetFieldDefs /></SheetDef>").body.Fields).toEqual([]);
  expect(read("<SheetDef><SheetType>Rx</SheetType></SheetDef>").body.Fields).toEqual([]);
  const header =
    "<SheetFieldDef><FieldType>MobileHeader</FieldType><UiLabelMobile>Made up</UiLabelMobile></SheetFieldDef>";
  const plan = read(fileOf("", header).replace("Consent", "TreatmentPlan")).body;
  expect(plan.Fields).toMatchObject([{ FieldType: "MobileHeader", UiLabelMobile: "Made up" }]);
});

test("what is no layout is refused with the reason", () => {
  expect(wrongOf(`<!DOCTYPE SheetDef [<!ENTITY a "aaaa">]>${fileOf("").replace(/^.*?\?>/, "")}`)).toMatch(/no layout/);
  expect(wrongOf("no file of this kind")).toMatch(/no layout/);
  // A file that was cut off isn't taken for a small one.
  expect(wrongOf(asFile(made).slice(0, -60))).toMatch(/no layout/);
  expect(wrongOf("<Other />")).toMatch(/no layout/);
  expect(wrongOf("<SheetDef />")).toMatch(/no layout/);
  expect(wrongOf(fileOf("").replace("Consent", "PatientDashboard"))).toMatch(/dashboard/);
  expect(wrongOf(fileOf("<Width>wide</Width>"))).toBe("Width can't be “wide”.");
  expect(wrongOf(fileOf("", "<SheetFieldDef><FieldType>Hologram</FieldType></SheetFieldDef>"))).toBe(
    "FieldType can't be “Hologram”.",
  );
});

test("a dashboard is taken where dashboards are made, without what none can have, and with this practice's pictures of patients", () => {
  const field = (kind: string, name: string) =>
    `<SheetFieldDef><FieldType>${kind}</FieldType><FieldName>${name}</FieldName></SheetFieldDef>`;
  const some = [
    field("StaticText", ""),
    field("PatImage", "9"),
    field("Grid", "ApptsGrid"),
    field("Special", "familyInsurance"),
    field("Special", "StatementInserterBarcode"),
    field("InputField", "misc"),
  ];
  const file = fileOf("", some.join("")).replace("Consent", "PatientDashboardWidget");
  expect(wrongOf(file)).toMatch(/Import it at Patient Dashboards/);
  const found = fromFile(file, () => false, { pictures: 131 });
  if ("wrong" in found) throw new Error(found.wrong);
  expect(found.body.Fields.map(({ FieldType, FieldName }) => [FieldType, FieldName])).toEqual([
    ["StaticText", ""],
    ["PatImage", "131"],
    ["Grid", "ApptsGrid"],
    ["Special", "familyInsurance"],
  ]);
  expect(found.noPlace.map(({ FieldName }) => FieldName)).toEqual(["StatementInserterBarcode", "misc"]);
  expect(fromFile(fileOf(""), () => false, { pictures: 1 })).toMatchObject({
    wrong: expect.stringMatching(/at Sheets/),
  });
});
