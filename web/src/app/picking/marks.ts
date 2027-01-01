// SPDX-License-Identifier: AGPL-3.0-or-later
// What is on the teeth besides treatment, as the tooth chart takes it: which are missing, primary or moved, and ortho hardware. For the Chart and
// the ortho chart (ToothChartPainter in the Windows app).
import type { Schemas } from "../../api/types";
import { contrast, fromArgb, textOn } from "../../ui/colors";
import type { Day } from "../../ui/dates";
import type { ChartColors, Color, Movement, OrthoWire, ToothState, Treatment } from "../../ui/tooth-chart/content";
import { isToothId, placeNumber, toothOfNumber } from "../../ui/tooth-chart/teeth";

type Mark = Schemas["ToothInitial"];
type Hardware = Schemas["OrthoHardware"];

export const colorAt = (argb: number | undefined, otherwise: Color): Color =>
  ((argb && fromArgb(argb)) || otherwise) as Color;

/** As it was chosen, or black or white where it couldn't be read on this ground: a number that one doesn't see is none. */
const readableOn = (ground: Color, ink: Color | undefined): Color =>
  ink && contrast(ink, ground) >= 4.5 ? ink : textOn(ground);

/**
 * The practice's own colors of the chart: some of its definitions of that category, by their place in it, hidden ones too. Without a ground of its
 * own the teeth stand on that of the card. On paper they have another ground.
 */
export function chartColors(defs: readonly { ItemColor: number }[], { isPaper = false } = {}): ChartColors {
  const own = (place: number): Color | undefined => {
    const argb = defs[place]?.ItemColor;
    return argb ? colorAt(argb, white) : undefined;
  };
  const background = own(isPaper ? 14 : 10) ?? white;
  const selectedBack = own(13) ?? textOn(background);
  return {
    background,
    text: readableOn(background, own(isPaper ? 15 : 11)),
    selectedText: readableOn(selectedBack, own(12)),
    selectedBack,
  };
}
const white: Color = "#ffffff";

const movements: Readonly<Record<string, keyof Movement>> = {
  Rotate: "rotate",
  TipM: "tipM",
  TipB: "tipB",
  ShiftM: "shiftM",
  ShiftO: "shiftO",
  ShiftB: "shiftB",
};

export function statesOf(marks: readonly Mark[]): ToothState[] {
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

/** The last exam: the one whose hardware shows. */
export const lastExam = (hardware: readonly Hardware[]): Day | null =>
  hardware.reduce<Day | null>((last, { DateExam }) => (DateExam && DateExam > (last ?? "") ? DateExam : last), null);

export function hardwareOn(
  items: readonly Hardware[],
  colorOf: (OrthoHardwareSpecNum: number | null | undefined) => number | undefined,
): { brackets: Treatment[]; wires: OrthoWire[] } {
  const brackets: Treatment[] = [];
  const wires: OrthoWire[] = [];
  for (const { OrthoHardwareType, OrthoHardwareSpecNum, ToothRange = "" } of items) {
    const color = colorAt(colorOf(OrthoHardwareSpecNum), "#808080");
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
