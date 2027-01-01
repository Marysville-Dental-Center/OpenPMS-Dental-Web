// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth of a case's visit, for a product (LabCaseProducts.GetToothRangeFromProcs of the Windows app).
import { useMemo } from "react";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";
import { prefOf, useLists } from "../../app/lists";
import { numberingOf, rangeShown, teethOf } from "../../app/teeth";
import { isToothId, type Numbering } from "../../ui/tooth-chart/teeth";

type Procedure = NonNullable<Operations["listProcedures"]["Answer"]["Items"]>[number];

/** "8-10,12", as the practice numbers teeth; "" where no procedure has any. Arches and quadrants are no teeth. */
export function teethFrom(procedures: readonly Partial<Procedure>[], numbering: Numbering): string {
  const all = procedures
    .filter(({ ProcStatus }) => ProcStatus !== "D")
    .flatMap(({ ToothRange = "", ToothNum = "" }) => [...teethOf(ToothRange), ToothNum])
    .filter(isToothId);
  // In the order of the mouth, also when there are only two.
  const inOrder = [...new Set(all)].toSorted((one, other) => orderOf(one) - orderOf(other));
  return rangeShown(inOrder.join(","), numbering);
}
const orderOf = (tooth: string) => (/^\d+$/.test(tooth) ? Number(tooth) : 32 + tooth.charCodeAt(0) - 64);

/** Of the appointment, or where there is none of the planned one, as they stand on the screen. Undefined: not read yet. */
export function useVisitTeeth(
  { AptNum, PlannedAptNum }: { AptNum: number | null; PlannedAptNum: number | null },
  isOn: boolean,
): { teeth: string | undefined; error: unknown; retry: () => void } {
  const { lists } = useLists("Prefs");
  const visit = AptNum !== null ? { AptNum } : PlannedAptNum !== null ? { PlannedAptNum } : null;
  const answer = useApi(
    "listProcedures",
    { Query: { ...visit, Limit: 1000 } },
    { isOn: isOn && visit !== null, old: { types: ["procedurelog.*", "appointment.*"] } },
  );
  const items = answer.data?.data.Items;
  const teeth = useMemo(
    () =>
      items && lists ? teethFrom(items, numberingOf(prefOf(lists.Prefs, "UseInternationalToothNumbers"))) : undefined,
    [items, lists],
  );
  return { teeth: visit ? teeth : "", error: answer.error, retry: () => void answer.refetch() };
}
