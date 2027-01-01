// SPDX-License-Identifier: AGPL-3.0-or-later
// What happens by itself after something was completed, for the patient of the Chart.
import { useCallback } from "react";
import { useAutomations as useAll } from "../../../app/automations/useAutomations";
import { useChartSaves } from "../saves";
import type { Step } from "./steps";

export function useAutomations(PatNum: number) {
  const { run, dialog } = useAll(useChartSaves());
  return {
    run: useCallback((steps: readonly Step[], closing?: () => void) => run(PatNum, steps, closing), [run, PatNum]),
    dialog,
  };
}
