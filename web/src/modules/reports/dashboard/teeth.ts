// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth of a dashboard (DashToothChart): referred work and conditions, completed work, and what is planned when there is an active plan.
import type { Schemas } from "../../../api/types";
import { defsOf, type Lists, prefOf } from "../../../app/lists";
import { chartColors, hardwareOn, lastExam, statesOf } from "../../../app/picking/marks";
import { drawingsOf, isDone, labelsOf, showsExtractions, treatmentsOf } from "../../../app/picking/painting";
import { numberingOf } from "../../../app/teeth";
import type { ChartContent } from "../../../ui/tooth-chart/content";

export const needed = [
  "Defs",
  "ForkSettings",
  "OrthoHardwareSpecs",
  "Prefs",
  "ProcedureCodes",
  "Userods",
  "UserOdPrefs",
] as const;

/** Whose completed work keeps its color, where the user wants to tell it from that of others. Null: nobody asks. */
export function ownProviders(
  { ProvNumsToday = [], PriProv }: Schemas["PatientDashboard"],
  lists: Lists<(typeof needed)[number]>,
  UserNum: number,
): ReadonlySet<number> | null {
  const isAsked = lists.UserOdPrefs.some(
    (one) => one.UserNum === UserNum && one.FkeyType === "ToothChartUsesDiffColorByProv",
  );
  if (!isAsked) return null;
  const mine = lists.Userods.find((one) => one.UserNum === UserNum)?.ProvNum;
  if (mine) return new Set([mine]);
  return new Set(ProvNumsToday.length > 0 ? ProvNumsToday : PriProv ? [PriProv] : []);
}

export function teethOf(
  facts: Schemas["PatientDashboard"],
  lists: Lists<(typeof needed)[number]>,
  UserNum: number,
): ChartContent | null {
  if (!facts.ToothChart) return null;
  const { Procedures, ToothInitials, OrthoHardwares } = facts.ToothChart;
  const colors = defsOf(lists.Defs, "ChartGraphicColors", { withHidden: true });
  const setting = lists.ForkSettings.find((one) => one.SettingKey === "ToothChartShowCompletedExtractions");
  const painting = { colors, showsExtractions: showsExtractions(setting?.SettingValue) };
  const codes = new Map(lists.ProcedureCodes.map((code) => [code.CodeNum, code]));
  const specs = new Map(lists.OrthoHardwareSpecs.map((spec) => [spec.OrthoHardwareSpecNum, spec]));
  const own = ownProviders(facts, lists, UserNum);
  const of = (isShown: (status: string) => boolean) => Procedures.filter(({ ProcStatus }) => isShown(ProcStatus));
  // A later one is painted over an earlier one.
  const shown = [
    ...of((status) => status === "R" || status === "Cn"),
    ...of(isDone),
    ...(facts.HasActivePlan ? of((status) => status === "TP") : []),
  ];
  const exam = lastExam(OrthoHardwares);
  const { brackets, wires } = hardwareOn(
    OrthoHardwares.filter(({ DateExam, IsHidden }) => DateExam === exam && !IsHidden),
    (number) => specs.get(number ?? 0)?.ItemColor,
  );
  return {
    teeth: statesOf(ToothInitials),
    treatments: [
      ...shown.flatMap((one) =>
        treatmentsOf(one, codes.get(one.CodeNum), painting, own !== null && !own.has(one.ProvNum ?? 0)),
      ),
      ...brackets,
    ],
    wires,
    drawings: drawingsOf(ToothInitials),
    labels: labelsOf(ToothInitials),
    numbering: numberingOf(prefOf(lists.Prefs, "UseInternationalToothNumbers")),
    colors: chartColors(colors),
  };
}
