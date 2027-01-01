// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands on the teeth of a plan's paper. Expected from SheetPrinting.GetToothChartHelper and ToothChartPainter of the Windows app.
import { expect, test } from "vitest";
import type { Schemas } from "../../api/types";
import { toothContent } from "./toothPicture";

const argb = (rgb: number) => rgb | 0xff000000 | 0;
type Lists = Parameters<typeof toothContent>[1];
const lists = (more: object = {}) =>
  ({
    // Place by place: a hidden one counts too.
    Defs: Array.from({ length: 18 }, (_, place) => ({
      ...{ DefNum: 300 + place, Category: "ChartGraphicColors", ItemOrder: place, IsHidden: place === 3 },
      ItemColor: argb(place === 14 ? 0xffffff : 0x100000 + place),
    })),
    ForkSettings: [],
    OrthoHardwareSpecs: [{ OrthoHardwareSpecNum: 9, ItemColor: argb(0x00ff00) }],
    Prefs: [{ PrefName: "UseInternationalToothNumbers", ValueString: "1" }],
    ProcedureCodes: [
      { CodeNum: 1, PaintType: "FillingDark", TreatArea: "Surf", GraphicColor: 0, PaintText: "" },
      { CodeNum: 2, PaintType: "Extraction", TreatArea: "Tooth", GraphicColor: 0, PaintText: "" },
    ],
    ...more,
  }) as unknown as Lists;

const procedure = (ProcNum: number, CodeNum: number, ProcStatus: "TP" | "C", more = {}) => ({
  ...{ ProcNum, CodeNum, ProcStatus, ProcDate: "2026-12-31", ToothNum: "3", ToothRange: "", Surf: "" },
  ...{ IsLingualClassV: false, ProvNum: 11, HideGraphics: false },
  ...more,
});
const chart: Schemas["ToothChartDrawn"] = {
  Procedures: [
    procedure(1, 1, "TP", { Surf: "MO" }),
    procedure(2, 2, "C", { ToothNum: "4" }),
    procedure(3, 1, "TP", { HideGraphics: true }),
    procedure(4, 99, "TP"),
  ],
  ToothInitials: [{ InitialType: "Missing", ToothNum: "4" }],
  OrthoHardwares: [
    { DateExam: "2026-01-05", OrthoHardwareType: "Bracket", OrthoHardwareSpecNum: 9, ToothRange: "8" },
    { DateExam: "2026-06-05", OrthoHardwareType: "Bracket", OrthoHardwareSpecNum: 9, ToothRange: "9" },
  ],
};

test("procedures in the API's order with the colors of their status, and the hardware of every exam", () => {
  const { treatments, teeth, numbering } = toothContent(chart, lists());
  expect(treatments).toEqual([
    { kind: "filling", tooth: "3", surfaces: "MO", color: "#100000", note: "planned" },
    { kind: "extraction", tooth: "4", color: "#100001", note: "completed" },
    { kind: "bracket", tooth: "8", color: "#00ff00" },
    { kind: "bracket", tooth: "9", color: "#00ff00" },
  ]);
  expect(teeth).toEqual([{ kind: "missing", tooth: "4" }]);
  expect(numbering).toBe("fdi");
});

test("the ground is the one for paper, and a practice that wants no X over what was taken out has none", () => {
  expect(toothContent(chart, lists()).colors).toMatchObject({ background: "#ffffff", text: "#10000f" });
  const ForkSettings = [{ SettingKey: "ToothChartShowCompletedExtractions", SettingValue: "0" }];
  expect(toothContent(chart, lists({ ForkSettings })).treatments?.map((one) => one.kind)).toEqual([
    "filling",
    "bracket",
    "bracket",
  ]);
});
