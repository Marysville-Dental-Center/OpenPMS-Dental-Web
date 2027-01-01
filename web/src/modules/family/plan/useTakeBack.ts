// SPDX-License-Identifier: AGPL-3.0-or-later
// A coverage that was made to be filled in goes again when somebody leaves the page without saving it, as with Cancel in the Windows app.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { useFamilyScreen } from "../edit/usePatientForm";
import { faultText } from "../insurance/FamilyPanel";
import { isFinished, madeNow } from "./opened";

/** `PatPlanNum`: `null` as long as none was made. `gone`: what is said then. */
export function useTakeBack(
  PatPlanNum: number | null,
  gone = "The new insurance was not saved, so it was taken back.",
): void {
  const { save } = useSave("cancelNewInsPlanEdit");
  const familyScreen = useFamilyScreen();
  const tell = useTell();
  const memory = useQueryClient();
  const isHere = useRef(false);
  // As it was when this page had it: what another page notes later is not for this one.
  const { isNewPlan, isNewCoverage } = useMemo(() => madeNow(PatPlanNum), [PatPlanNum]);
  const takeBack = async () => {
    // Saved meanwhile: then it is no new one any more.
    if (PatPlanNum === null || !isNewCoverage || !madeNow(PatPlanNum).isNewCoverage) return;
    const { isInDoubt } = madeNow(PatPlanNum);
    isFinished(PatPlanNum);
    if (isInDoubt) {
      const text =
        "Nobody knows yet whether the new insurance was saved, so it was left as it is. Look at it here, and drop it if it isn't right.";
      for (const { inputs } of familyScreen()) void memory.invalidateQueries({ queryKey: ["getFamilyModule", inputs] });
      return tell({ kind: "warning", text });
    }
    const done = await save({ Path: { PatPlanNum }, Body: { IsNewPlan: isNewPlan } }, { screens: familyScreen() });
    if (done.ok) tell({ kind: "info", text: gone });
    else
      tell({ kind: "warning", text: `The new insurance was not saved and is still there. ${faultText(done.error)}` });
  };
  const latest = useRef(takeBack);
  latest.current = takeBack;
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
      // React may take a part away and bring it back at once; then it is still here in the next moment.
      setTimeout(() => {
        if (!isHere.current) void latest.current();
      });
    };
  }, []);
}
