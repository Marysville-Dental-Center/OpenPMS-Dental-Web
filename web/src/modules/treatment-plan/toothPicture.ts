// SPDX-License-Identifier: AGPL-3.0-or-later
// The tooth chart on the paper of a plan. What is on it the API says with the filled paper: the plan's procedures, each as planned, referred work and
// conditions, and completed work where the practice wants it. The page draws it as the Chart does, on the ground that the practice has for paper.
import { useEffect, useState } from "react";
import { ask } from "../../api/client";
import type { Operations, Schemas } from "../../api/types";
import { base64Of } from "../../app/files";
import { defsOf, type Lists, prefOf, useLists } from "../../app/lists";
import { chartColors, hardwareOn, statesOf } from "../../app/picking/marks";
import { drawingsOf, labelsOf, showsExtractions, treatmentsOf } from "../../app/picking/painting";
import { troubleOf } from "../../app/problems";
import { numberingOf } from "../../app/teeth";
import type { ChartContent } from "../../ui/tooth-chart/content";
import type { paperBody } from "./paper";

const names = ["Defs", "ForkSettings", "OrthoHardwareSpecs", "Prefs", "ProcedureCodes"] as const;
type Needed = Lists<(typeof names)[number]>;
type Body = Operations["fillSheet"]["Body"];
/** With the feature `TreatPlanPaper`; the types have it when the specification has. Without it: the layout has no tooth chart. */
type Filled = Operations["fillSheet"]["Answer"] & { ToothChart?: Schemas["ToothChartDrawn"] };

export type ToothPicture =
  /** `png` in Base64. */
  | { is: "drawn"; png: string }
  /** The practice's layout has no place for one. */
  | { is: "none" }
  /** The paper is printed without it, and says so. */
  | { is: "failed"; why: string };

/** What the web server takes, in bytes. */
const largest = 1_000_000;

export function toothContent(
  { Procedures, ToothInitials, OrthoHardwares }: Schemas["ToothChartDrawn"],
  lists: Needed,
): ChartContent {
  const colors = defsOf(lists.Defs, "ChartGraphicColors", { withHidden: true });
  const setting = lists.ForkSettings.find((one) => one.SettingKey === "ToothChartShowCompletedExtractions");
  const painting = { colors, showsExtractions: showsExtractions(setting?.SettingValue) };
  const codes = new Map(lists.ProcedureCodes.map((code) => [code.CodeNum, code]));
  const specs = new Map(lists.OrthoHardwareSpecs.map((spec) => [spec.OrthoHardwareSpecNum, spec]));
  // As the Windows app does on paper: the hardware of every exam.
  const { brackets, wires } = hardwareOn(OrthoHardwares, (number) => specs.get(number ?? 0)?.ItemColor);
  return {
    teeth: statesOf(ToothInitials),
    // In the API's order, as a later one is painted over an earlier one.
    treatments: [...Procedures.flatMap((one) => treatmentsOf(one, codes.get(one.CodeNum), painting)), ...brackets],
    wires,
    drawings: drawingsOf(ToothInitials),
    labels: labelsOf(ToothInitials),
    numbering: numberingOf(prefOf(lists.Prefs, "UseInternationalToothNumbers")),
    colors: chartColors(colors, { isPaper: true }),
  };
}

async function draw(body: object, lists: Needed, signal: AbortSignal): Promise<ToothPicture> {
  try {
    const { data } = await ask("fillSheet", { Body: body as Body }, { signal });
    const { ToothChart } = data as Filled;
    if (!ToothChart) return { is: "none" };
    const { NoPicture, pictureOf } = await import("../../ui/tooth-chart/picture");
    try {
      const picture = await pictureOf(toothContent(ToothChart, lists));
      return picture.size > largest
        ? { is: "failed", why: "Its picture is too large." }
        : { is: "drawn", png: await base64Of(picture) };
    } catch (error) {
      return { is: "failed", why: error instanceof NoPicture ? error.message : "It couldn't be drawn." };
    }
  } catch (error) {
    // When the paper can't be filled at all, the paper itself says why.
    return { is: "failed", why: troubleOf(error).title };
  }
}

/**
 * The picture for this paper, `null` until it is there. It is made once: whoever signs beside it has the same before them all the time, also when
 * somebody changes a color of the practice meanwhile.
 */
export function usePlanPicture(body: ReturnType<typeof paperBody>): ToothPicture | null {
  const { lists, error } = useLists(...names);
  const text = JSON.stringify(body);
  const [made, setMade] = useState<{ of: string; picture: ToothPicture } | null>(null);
  const isMade = made?.of === text;
  useEffect(() => {
    if (isMade) return;
    if (!lists) {
      if (error) setMade({ of: text, picture: { is: "failed", why: troubleOf(error).title } });
      return;
    }
    const stop = new AbortController();
    void draw(JSON.parse(text), lists, stop.signal).then((picture) => {
      if (!stop.signal.aborted) setMade({ of: text, picture });
    });
    return () => stop.abort();
  }, [isMade, text, lists, error]);
  return isMade ? made.picture : null;
}
