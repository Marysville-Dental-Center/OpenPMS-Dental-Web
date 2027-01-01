// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: small lists and charts. Everybody and every code is invented.
import type { Schemas } from "../../api/types";
import { type Given as GivenLists, readLists } from "./lists";
import { type Chart, contextOf, lineOf, type Procedure, type Row } from "./rows";

export const today = "2027-01-12";

/** A color of its own for each place of a category, so that a test sees which place was taken: 0x010000 + place. */
export const placeColor = (place: number, base = 1) => `#${(base * 0x10000 + place).toString(16).padStart(6, "0")}`;
const colors = (Category: string, count: number, base: number, first: number) =>
  Array.from({ length: count }, (_, place) => ({
    DefNum: first + place,
    Category,
    ItemOrder: place,
    ItemName: `${Category} ${place}`,
    ItemValue: "",
    ItemColor: (0xff000000 | (base * 0x10000 + place)) >> 0,
    IsHidden: false,
  }));

const code = (CodeNum: number, TreatArea: string, PaintType: string, more: object = {}) => ({
  CodeNum,
  ProcCode: `EX${String(CodeNum).padStart(3, "0")}`,
  Descript: `Treatment ${CodeNum}`,
  AbbrDesc: `Tr${CodeNum}`,
  LaymanTerm: "",
  TreatArea,
  AreaAlsoToothRange: false,
  PaintType,
  PaintText: "",
  GraphicColor: 0,
  ...more,
});

export const codes = {
  filling: 1,
  crown: 2,
  denture: 3,
  extraction: 4,
  cleaning: 5,
  group: 6,
  quadrant: 7,
  bridge: 8,
  watch: 9,
  below: 10,
  arch: 11,
  spacer: 12,
  own: 13,
  sextant: 14,
};

const rows = {
  Defs: [
    ...colors("ProgNoteColors", 23, 1, 100),
    ...colors("ChartGraphicColors", 18, 2, 200),
    ...colors("MiscColors", 14, 3, 300),
    {
      DefNum: 401,
      Category: "TxPriorities",
      ItemOrder: 0,
      ItemName: "1",
      ItemValue: "",
      ItemColor: 0,
      IsHidden: false,
    },
    {
      DefNum: 402,
      Category: "TxPriorities",
      ItemOrder: 1,
      ItemName: "2",
      ItemValue: "",
      ItemColor: 0,
      IsHidden: false,
    },
    {
      DefNum: 411,
      Category: "Diagnosis",
      ItemOrder: 0,
      ItemName: "Caries",
      ItemValue: "C",
      ItemColor: 0,
      IsHidden: false,
    },
    {
      DefNum: 421,
      Category: "CommLogTypes",
      ItemOrder: 0,
      ItemName: "Misc",
      ItemValue: "MISC",
      ItemColor: 0,
      IsHidden: false,
    },
    {
      DefNum: 422,
      Category: "CommLogTypes",
      ItemOrder: 1,
      ItemName: "Call",
      ItemValue: "",
      ItemColor: 0x334455,
      IsHidden: false,
    },
  ],
  ProcedureCodes: [
    code(codes.filling, "Surf", "FillingDark", { LaymanTerm: "Filling" }),
    code(codes.crown, "Tooth", "CrownLight"),
    code(codes.denture, "ToothRange", "DentureLight"),
    code(codes.extraction, "Tooth", "Extraction"),
    code(codes.cleaning, "Mouth", "None"),
    code(codes.group, "None", "None", { ProcCode: "~GRP~", Descript: "Group Note" }),
    code(codes.quadrant, "Quad", "None"),
    code(codes.bridge, "Tooth", "BridgeDark"),
    code(codes.watch, "Tooth", "Text", { PaintText: "W" }),
    code(codes.below, "Mouth", "TextBelow", { PaintText: "Night guard" }),
    code(codes.arch, "Arch", "DentureDark"),
    code(codes.spacer, "Quad", "SpaceMaintainer"),
    code(codes.own, "Tooth", "CrownDark", { GraphicColor: 0x778899 }),
    code(codes.sextant, "Sextant", "None"),
  ],
  Providers: [
    { ProvNum: 1, Abbr: "DOC1", ProvColor: 0xaabbcc },
    { ProvNum: 2, Abbr: "HYG2", ProvColor: 0xbbccdd },
  ],
  Userods: [
    { UserNum: 1, UserName: "Front Desk", ProvNum: null },
    { UserNum: 2, UserName: "Dr. Gray", ProvNum: 1 },
    { UserNum: 3, UserName: "Dr. Green", ProvNum: 2 },
  ],
  Pharmacies: [{ PharmacyNum: 1, StoreName: "Example Pharmacy" }],
};

const empty = Object.fromEntries(
  ["ChartViews", "Clinics", "DiseaseDefs", "DisplayFields", "FieldDefLinks", "ForkSettings", "Medications"]
    .concat([
      "OrthoChartTabs",
      "OrthoHardwareSpecs",
      "PatFieldDefs",
      "ProcButtons",
      "Referrals",
      "SheetDefs",
      "SheetFieldDefs",
      "Automations",
      "Carriers",
      "CovCats",
      "CovSpans",
      "HL7Defs",
      "Programs",
      "Sites",
      "Sops",
      "ToolButItems",
      "UserClinics",
      "UserOdPrefs",
    ])
    .map((name) => [name, []]),
);

type Given = { prefs?: Record<string, string> } & Record<string, unknown>;

/** The answer of getReferenceData. `more`: other lists, and preferences as { name: value }. */
export const makeReference = ({ prefs = {}, ...more }: Given = {}): Schemas["ReferenceLists"] => ({
  Items: Object.entries({
    ...empty,
    ...rows,
    Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
    ...more,
  }).map(([Name, Rows]) => ({ Name, Version: "1", Rows: Rows as Record<string, unknown>[] })),
  ServerDateTime: `${today}T08:00:00-08:00`,
});
export const makeLists = (given?: Given) =>
  readLists(
    Object.fromEntries(makeReference(given).Items.map(({ Name, Rows }) => [Name, Rows])) as unknown as GivenLists,
  );

export const PatNum = 912;
const member = (number: number, FName: string, more: object = {}) =>
  ({ PatNum: number, LName: "Sample", FName, Guarantor: PatNum, PatStatus: "Patient", ...more }) as Schemas["Patient"];

export const makeChart = (more: Partial<Chart> = {}, patient: object = {}): Chart => ({
  PatNum,
  Family: { Guarantor: PatNum, Members: [member(PatNum, "Anna", patient), member(913, "Ben")] },
  MemberFacts: [{ PatNum, AgeYears: 41, AgeMonths: 2, IsMerged: false }],
  OtherPatients: [{ PatNum: 950, LName: "Example", FName: "Carla", MiddleI: "", Preferred: "" }],
  ETags: [],
  Covers: { PatNums: [PatNum] },
  ...more,
});

let last = 1000;
export const procedure = (
  CodeNum: number,
  ProcStatus: Procedure["ProcStatus"],
  more: Partial<Procedure> = {},
  row: Partial<Row> = {},
): Row & { Procedure: Procedure } => {
  last += 1;
  return {
    ObjectType: "Procedure",
    ObjectNum: last,
    Date: "2026-05-04",
    ...row,
    Procedure: { CodeNum, ProcStatus, ...more },
  };
};

export const other = (ObjectType: Row["ObjectType"], more: Partial<Row> = {}): Row => {
  last += 1;
  return { ObjectType, ObjectNum: last, Date: "2026-05-04", ...more };
};

export const linesOf = (all: readonly Row[], lists = makeLists(), chart = makeChart(), isAudit = false) => {
  const context = contextOf(chart, lists, today, isAudit);
  return all.map((row) => lineOf(row, context));
};
