// SPDX-License-Identifier: AGPL-3.0-or-later
// What the tooth chart is given: the marks on the teeth and the procedures, as they were on one day (ToothChartPainter in the Windows app).
import type { Schemas } from "../../api/types";
import { fromArgb } from "../../ui/colors";
import type { Day } from "../../ui/dates";
import type {
  ChartColors,
  ChartContent,
  Color,
  Drawing,
  Label,
  Movement,
  OrthoWire,
  ToothState,
  Treatment,
} from "../../ui/tooth-chart/content";
import { type Filter, showsProcedure } from "./filters";
import { type Code, isTrue, type Lists } from "./lists";
import type { Chart, Procedure, Row } from "./rows";
import { isToothId, numberingOf, placeNumber, type ToothId, teethOf, toothOfNumber } from "./teeth";

type Mark = Schemas["ToothInitial"];
type Hardware = Schemas["OrthoHardware"];
type ProcedureRow = Row & { Procedure: Procedure };
const isProcedure = (row: Row): row is ProcedureRow => row.Procedure !== undefined;

/** The procedures that the chart shows: those the boxes let through, or those of the chosen plans and all that is no plan. */
export function rowsOnTeeth(
  rows: readonly Row[],
  filter: Filter,
  lists: Lists,
  planned: ReadonlySet<number> | null,
): readonly ProcedureRow[] {
  return rows
    .filter(isProcedure)
    .filter((row) =>
      planned
        ? planned.has(row.ObjectNum) || ["C", "Cn", "EC", "EO", "R"].includes(row.Procedure.ProcStatus)
        : showsProcedure(row.Procedure, filter, lists),
    );
}

/** The steps of the slider: each day on which one of these was planned, entered or done, and today. */
export function daysOf(rows: readonly ProcedureRow[], today: Day): readonly Day[] {
  const days = rows.flatMap((row) => [row.Procedure.DateTP, row.Procedure.DateEntryC, row.Date]);
  return [...new Set([...days.filter((day) => day !== undefined && day !== null), today])].toSorted();
}

/**
 * The procedures as they stood on a day. Planned later: not there. Done later but planned by then: planned. `notYet` are those left out,
 * and `turned` those that are drawn as planned.
 */
function onDay(rows: readonly ProcedureRow[], day: Day) {
  const drawn: ProcedureRow[] = [];
  const notYet: ProcedureRow[] = [];
  const turned: ProcedureRow[] = [];
  for (const row of rows) {
    const { ProcStatus, DateTP = "", DateEntryC = "" } = row.Procedure;
    const isLater = day < DateEntryC;
    if (day < DateTP || (isLater && ProcStatus !== "C" && ProcStatus !== "TP")) notYet.push(row);
    else if (isLater && ProcStatus === "C") {
      const before: ProcedureRow = { ...row, Procedure: { ...row.Procedure, ProcStatus: "TP" } };
      turned.push(before);
      drawn.push(before);
    } else drawn.push(row);
  }
  return { drawn, notYet, turned };
}

const isDone = (status: string) => status === "C" || status === "EC" || status === "EO";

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

/** #000000 is a color that somebody chose, unless it is nothing at all. */
const colorAt = (argb: number | undefined, otherwise: Color): Color => ((argb && fromArgb(argb)) || otherwise) as Color;

function colorsOf(code: Code, status: string, isOthers: boolean, lists: Lists): readonly [dark: Color, light: Color] {
  if (code.GraphicColor && status !== "TPi") {
    const own = colorAt(code.GraphicColor, "#ffffff");
    return [own, own];
  }
  const places = colorsOfStatus[status === "C" && isOthers ? "EO" : status];
  if (!places) return ["#ffffff", "#ffffff"];
  const defs = lists.defsOf("ChartGraphicColors");
  const [dark, light] = places;
  return [colorAt(defs[dark]?.ItemColor, "#ffffff"), colorAt(defs[light]?.ItemColor, "#ffffff")];
}

/** Whose completed work keeps its color, for a user who wants to tell their own from that of others. Null: nobody asks. */
export function ownProviders(chart: Chart, lists: Lists, UserNum: number, today: Day): ReadonlySet<number> | null {
  if (lists.own(UserNum, "ToothChartUsesDiffColorByProv") === undefined) return null;
  const mine = lists.user(UserNum)?.ProvNum;
  if (mine) return new Set([mine]);
  const seeing = (chart.Appointments ?? [])
    .filter((one) => one.PatNum === chart.PatNum && one.AptDateTime?.startsWith(today))
    .flatMap(({ ProvNum }) => (ProvNum ? [ProvNum] : []));
  if (seeing.length > 0) return new Set(seeing);
  const primary = chart.Family.Members.find((one) => one.PatNum === chart.PatNum)?.PriProv;
  return new Set(primary ? [primary] : []);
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
  { Procedure: procedure }: ProcedureRow,
  code: Code,
  dark: Color,
  light: Color,
  note: string,
): Treatment[] {
  const { ToothNum = "", ToothRange = "", Surf = "", IsLingualClassV } = procedure;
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

// ---- Marks on the teeth ----------------------------------------------------------------------------------------------------------------

const movements: Readonly<Record<string, keyof Movement>> = {
  Rotate: "rotate",
  TipM: "tipM",
  TipB: "tipB",
  ShiftM: "shiftM",
  ShiftO: "shiftO",
  ShiftB: "shiftB",
};

const pointOf = (text: string) => {
  const [x = Number.NaN, y = Number.NaN] = text.split(",").map(Number);
  return { x, y };
};
const isPoint = ({ x, y }: { x: number; y: number }) => Number.isFinite(x) && Number.isFinite(y);

function statesOf(marks: readonly Mark[]): ToothState[] {
  return marks.flatMap(({ InitialType = "Missing", ToothNum = "", Movement: by = 0 }): ToothState[] => {
    if (!isToothId(ToothNum)) return [];
    if (InitialType === "Missing") return [{ kind: "missing", tooth: ToothNum }];
    if (InitialType === "Hidden") return [{ kind: "hidden", tooth: ToothNum }];
    // The mark names the place by its permanent tooth, or by the primary one.
    if (InitialType === "Primary") return [{ kind: "primary", tooth: toothOfNumber(placeNumber(ToothNum)) }];
    const way = movements[InitialType];
    return way ? [{ kind: "moved", tooth: ToothNum, [way]: by }] : [];
  });
}

function drawingsOf(marks: readonly Mark[]): Drawing[] {
  return marks
    .filter((mark) => mark.InitialType === "Drawing")
    .map(({ ToothInitialNum, DrawingSegment = "", ColorDraw }) => ({
      ...(ToothInitialNum !== undefined && { id: ToothInitialNum }),
      color: colorAt(ColorDraw, "#000000"),
      points: DrawingSegment.split(";").filter(Boolean).map(pointOf).filter(isPoint),
    }));
}

function labelsOf(marks: readonly Mark[]): Label[] {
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

// ---- Ortho hardware --------------------------------------------------------------------------------------------------------------------

/** The exam whose hardware shows: the last one. */
export const lastExam = (hardware: readonly Hardware[]): Day | null =>
  hardware.reduce<Day | null>((last, { DateExam }) => (DateExam && DateExam > (last ?? "") ? DateExam : last), null);

function hardwareOf(all: readonly Hardware[], lists: Lists): { brackets: Treatment[]; wires: OrthoWire[] } {
  const exam = lastExam(all);
  const brackets: Treatment[] = [];
  const wires: OrthoWire[] = [];
  for (const { DateExam, IsHidden, OrthoHardwareType, OrthoHardwareSpecNum, ToothRange = "" } of all) {
    if (IsHidden || DateExam !== exam) continue;
    const color = colorAt(lists.hardware(OrthoHardwareSpecNum)?.ItemColor, "#808080");
    if (OrthoHardwareType === "Bracket") {
      if (isToothId(ToothRange)) brackets.push({ kind: "bracket", tooth: ToothRange, color });
    } else if (OrthoHardwareType === "Elastic") {
      const teeth = ToothRange.split(",").filter(isToothId);
      teeth.slice(1).forEach((to, index) => {
        wires.push({ kind: "elastic", from: teeth[index] ?? to, to, color });
      });
    } else {
      const [from, to, ...more] = ToothRange.split("-");
      if (!from || !to || more.length > 0 || !isToothId(from) || !isToothId(to)) continue;
      const [low = 1, high = 1] = [placeNumber(from), placeNumber(to)].toSorted((one, other) => one - other);
      if (low === high) continue;
      for (let place = low; place <= high; place++) {
        wires.push({ kind: "inBracket", tooth: toothOfNumber(place), color });
        if (place < high) wires.push({ kind: "wire", from: toothOfNumber(place), to: toothOfNumber(place + 1), color });
      }
    }
  }
  return { brackets, wires };
}

// ---- All together ----------------------------------------------------------------------------------------------------------------------

export interface OnTeeth {
  content: ChartContent;
  /** The line under the slider: texts of codes that paint nothing on a tooth. */
  below: string;
}

export function onTeeth(
  chart: Chart,
  rows: readonly ProcedureRow[],
  day: Day,
  lists: Lists,
  own: ReadonlySet<number> | null,
): OnTeeth {
  const { drawn, notYet, turned } = onDay(rows, day);
  const codeOf = (row: ProcedureRow) => lists.code(row.Procedure.CodeNum);

  // A tooth that was taken out later was still there.
  const stillThere = new Set(
    [...notYet.filter((row) => isDone(row.Procedure.ProcStatus)), ...turned]
      .filter((row) => codeOf(row)?.PaintType === "Extraction")
      .map((row) => row.Procedure.ToothNum),
  );
  const marks = (chart.ToothInitials ?? []).filter(
    (mark) => !(mark.InitialType === "Missing" && stillThere.has(mark.ToothNum)),
  );

  const showsExtractions = isTrue(lists.setting("ToothChartShowCompletedExtractions") ?? "1");
  const treatments = drawn.flatMap((row) => {
    const code = codeOf(row);
    const { ProcStatus, HideGraphics } = row.Procedure;
    if (!code || HideGraphics || code.PaintType === "None" || code.TreatArea === "Mouth") return [];
    if (code.PaintType === "Extraction" && isDone(ProcStatus) && !showsExtractions) return [];
    const isOthers = own !== null && !own.has(row.ProvNum ?? 0);
    const [dark, light] = colorsOf(code, ProcStatus, isOthers, lists);
    return paint(row, code, dark, light, wordsOfStatus[ProcStatus] ?? "");
  });
  const { brackets, wires } = hardwareOf(chart.OrthoHardwares ?? [], lists);

  const colors = lists.defsOf("ChartGraphicColors");
  const own4: Partial<Record<keyof ChartColors, Color>> = {};
  for (const [name, place] of [
    ["background", 10],
    ["text", 11],
    ["selectedText", 12],
    ["selectedBack", 13],
  ] as const) {
    const argb = colors[place]?.ItemColor;
    if (argb) own4[name] = colorAt(argb, "#ffffff");
  }

  const below = drawn
    .filter((row) => !row.Procedure.HideGraphics && codeOf(row)?.PaintType === "TextBelow" && codeOf(row)?.PaintText)
    .toSorted((one, other) => (one.Date ?? "").localeCompare(other.Date ?? ""))
    .map((row) => codeOf(row)?.PaintText)
    .join("; ");

  return {
    content: {
      teeth: statesOf(marks),
      treatments: [...treatments, ...brackets],
      wires,
      drawings: drawingsOf(marks),
      labels: labelsOf(marks),
      numbering: numberingOf(lists.pref("UseInternationalToothNumbers")),
      colors: own4,
    },
    below,
  };
}
