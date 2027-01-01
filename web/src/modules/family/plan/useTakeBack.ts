// SPDX-License-Identifier: AGPL-3.0-or-later
// A coverage that was made to be filled in goes again when somebody leaves the page without saving it, as with Cancel in the Windows app.
import { useEffect, useRef, useState } from "react";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { useFamilyScreen } from "../edit/usePatientForm";
import { faultText } from "../insurance/FamilyPanel";
import { isFinished, madeNow } from "./opened";

export function useTakeBack(PatPlanNum: number | null): void {
  const { save } = useSave("cancelNewInsPlanEdit");
  const familyScreen = useFamilyScreen();
  const tell = useTell();
  const isHere = useRef(false);
  const [{ isNewPlan, isNewCoverage }] = useState(() => madeNow(PatPlanNum));
  const takeBack = async () => {
    // Saved meanwhile: then it is no new one any more.
    if (PatPlanNum === null || !isNewCoverage || !madeNow(PatPlanNum).isNewCoverage) return;
    isFinished(PatPlanNum);
    const gone = await save({ Path: { PatPlanNum }, Body: { IsNewPlan: isNewPlan } }, { screens: familyScreen() });
    if (gone.ok) tell({ kind: "info", text: "The new insurance was not saved, so it was taken back." });
    else
      tell({ kind: "warning", text: `The new insurance was not saved and is still there. ${faultText(gone.error)}` });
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
