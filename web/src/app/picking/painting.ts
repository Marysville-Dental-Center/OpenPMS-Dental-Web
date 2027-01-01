// SPDX-License-Identifier: AGPL-3.0-or-later
// What procedures, drawings and words look like on the tooth chart, as it takes them: for the Chart and for the paper of a treatment plan
// (ToothChartPainter in the Windows app). Which procedures show is for who asks to say.
import type { Schemas } from "../../api/types";
import type { Color, Drawing, Label, Treatment } from "../../ui/tooth-chart/content";
import { isToothId, type ToothId } from "../../ui/tooth-chart/teeth";
import type { ListRows } from "../lists";
import { teethOf } from "../teeth";
import { colorAt } from "./marks";

type Mark = Schemas["ToothInitial"];
type Code = ListRows["ProcedureCodes"];

/** What of a procedure stands on the teeth. */
export interface Painted {
  ProcStatus: string;
  ToothNum?: string | undefined;
  ToothRange?: string | undefined;
  Surf?: string | undefined;
  IsLingualClassV?: boolean | undefined;
  HideGraphics?: boolean | undefined;
}

/** What the practice has set for it. */
export interface Painting {
  /** Its definitions of the category ChartGraphicColors, hidden ones too. */
  colors: readonly { ItemColor: number }[];
  /** The X over a tooth that was taken out. */
  showsExtractions: boolean;
}
/** `setting`: the value of "ToothChartShowCompletedExtractions", which is on by itself. */
export const showsExtractions = (setting: string | undefined): boolean =>
  setting === undefined || setting === "1" || setting.toLowerCase() === "true";

export const isDone = (status: string) => status === "C" || status === "EC" || status === "EO";

/** Places in the category ChartGraphicColors: dark, and light. */
const colorsOfStatus: Readonly<Record<string, readonly [number, number]>> = {
  TP: [0, 5],
  C: [1, 6],
  EC: [2, 7],
  EO: [3, 8],
  R: [4, 9],
  Cn: [16, 17],
};
const wordsOfStatus: Readonly<Record<string, string>> = {
  TP: "planned",
  TPi: "on an inactive plan",
  C: "completed",
  EC: "existing, current provider",
  EO: "existing, other provider",
  R: "referred",
  Cn: "condition",
  D: "invalid",
};

function colorsOf(
  code: Code,
  status: string,
  isOthers: boolean,
  defs: Painting["colors"],
): readonly [dark: Color, light: Color] {
  if (code.GraphicColor && status !== "TPi") {
    const own = colorAt(code.GraphicColor, "#ffffff");
    return [own, own];
  }
  const places = colorsOfStatus[status === "C" && isOthers ? "EO" : status];
  if (!places) return ["#ffffff", "#ffffff"];
  const [dark, light] = places;
  return [colorAt(defs[dark]?.ItemColor, "#ffffff"), colorAt(defs[light]?.ItemColor, "#ffffff")];
}

const range = (from: number, to: number): readonly string[] =>
  Array.from({ length: to - from + 1 }, (_, index) => String(from + index));
const teethOfArch: Readonly<Record<string, readonly string[]>> = { U: range(2, 15), L: range(18, 31) };
const teethOfQuadrant: Readonly<Record<string, readonly string[]>> = {
  UR: range(4, 8),
  UL: range(9, 13),
  LL: range(20, 24),
  LR: range(25, 29),
};

/** The treatments that one procedure paints. */
function paint(
  { ToothNum = "", ToothRange = "", Surf = "", IsLingualClassV }: Painted,
  code: Code,
  dark: Color,
  light: Color,
  note: string,
): Treatment[] {
  const on = (teeth: readonly string[], make: (tooth: ToothId) => Treatment) => teeth.filter(isToothId).map(make);
  const one = (make: (tooth: ToothId) => Treatment) => on([ToothNum], make);
  const simple = (kind: (typeof simpleKinds)[string], color: Color) => one((tooth) => ({ kind, tooth, color, note }));
  const same = simpleKinds[code.PaintType];
  if (same) return simple(same, code.PaintType.endsWith("Light") || code.PaintType === "Veneer" ? light : dark);
  switch (code.PaintType) {
    case "FillingDark":
    case "FillingLight": {
      const surfaces = IsLingualClassV && !Surf.includes("L5") ? Surf.replace("L", "L5") : Surf;
      const color = code.PaintType === "FillingDark" ? dark : light;
      return one((tooth) => ({ kind: "filling", tooth, surfaces, color, note }));
    }
    case "DentureDark":
    case "DentureLight": {
      const color = code.PaintType === "DentureDark" ? dark : light;
      const teeth = teethOfArch[Surf] ?? teethOf(ToothRange);
      return on(teeth, (tooth) => ({ kind: "bridge", tooth, color, note }));
    }
    case "SpaceMaintainer": {
      const bar = (tooth: ToothId): Treatment => ({ kind: "spaceMaintainer", tooth, color: dark, note });
      if (code.TreatArea === "Tooth" && ToothNum) return one(bar);
      if ((code.TreatArea === "ToothRange" || code.AreaAlsoToothRange) && ToothRange)
        return on(teethOf(ToothRange), bar);
      return code.TreatArea === "Quad" ? on(teethOfQuadrant[Surf] ?? [], bar) : [];
    }
    case "Text":
      return code.PaintText === "W"
        ? one((tooth) => ({ kind: "watch", tooth, color: dark, note }))
        : one((tooth) => ({ kind: "text", tooth, text: code.PaintText, color: dark, note }));
    default:
      return [];
  }
}

const simpleKinds: Readonly<
  Record<
    string,
    "crown" | "bridge" | "extraction" | "implant" | "buildup" | "rootCanal" | "retainedRoot" | "sealant" | "veneer"
  >
> = {
  CrownDark: "crown",
  CrownLight: "crown",
  BridgeDark: "bridge",
  BridgeLight: "bridge",
  Extraction: "extraction",
  Implant: "implant",
  PostBU: "buildup",
  RCT: "rootCanal",
  RetainedRoot: "retainedRoot",
  Sealant: "sealant",
  Veneer: "veneer",
};

/** `isOthers`: completed by another provider than those whose work keeps its color. */
export function treatmentsOf(
  procedure: Painted,
  code: Code | undefined,
  { colors, showsExtractions }: Painting,
  isOthers = false,
): Treatment[] {
  const { ProcStatus, HideGraphics } = procedure;
  if (!code || HideGraphics || code.PaintType === "None" || code.TreatArea === "Mouth") return [];
  if (code.PaintType === "Extraction" && isDone(ProcStatus) && !showsExtractions) return [];
  const [dark, light] = colorsOf(code, ProcStatus, isOthers, colors);
  return paint(procedure, code, dark, light, wordsOfStatus[ProcStatus] ?? "");
}

// ---- Marks on the teeth ----------------------------------------------------------------------------------------------------------------

const pointOf = (text: string) => {
  const [x = Number.NaN, y = Number.NaN] = text.split(",").map(Number);
  return { x, y };
};
const isPoint = ({ x, y }: { x: number; y: number }) => Number.isFinite(x) && Number.isFinite(y);

export function drawingsOf(marks: readonly Mark[]): Drawing[] {
  return marks
    .filter((mark) => mark.InitialType === "Drawing")
    .map(({ ToothInitialNum, DrawingSegment = "", ColorDraw }) => ({
      ...(ToothInitialNum !== undefined && { id: ToothInitialNum }),
      color: colorAt(ColorDraw, "#000000"),
      points: DrawingSegment.split(";").filter(Boolean).map(pointOf).filter(isPoint),
    }));
}

export function labelsOf(marks: readonly Mark[]): Label[] {
  return marks.flatMap(({ ToothInitialNum, InitialType, DrawText = "", ColorDraw }) => {
    const cut = DrawText.indexOf(";");
    const point = pointOf(DrawText.slice(0, cut));
    const at = isPoint(point) ? point : { x: 0, y: 0 };
    return InitialType === "Text" && cut >= 0
      ? [
          {
            ...(ToothInitialNum !== undefined && { id: ToothInitialNum }),
            text: DrawText.slice(cut + 1),
            color: colorAt(ColorDraw, "#000000"),
            at,
          },
        ]
      : [];
  });
}
