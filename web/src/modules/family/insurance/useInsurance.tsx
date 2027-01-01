// SPDX-License-Identifier: AGPL-3.0-or-later
// What the buttons for insurance do, on Family and on the patient's insurance alike.
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import type { Doing } from "../Actions";
import { AddInsurance } from "./AddInsurance";
import type { Coverage } from "./coverages";
import { DiscountPlanPanel, useDropDiscountPlan } from "./DiscountPlan";
import type { Given } from "./FamilyPanel";
import { HistoryPanel } from "./HistoryPanel";
import { PendingPanel } from "./PendingPanel";
import { CoverageChanges, PlansForFamily } from "./PlansForFamily";
import { RemainingPanel } from "./RemainingPanel";

export function useInsurance({ answer, onScreen }: Omit<Given, "onClose" | "lists">) {
  const { PatNum, DiscountPlanSub: sub } = answer;
  const { open, close } = useSidePanel();
  const tell = useTell();
  const { drop } = useDropDiscountPlan(onScreen);
  const given = { PatNum, onClose: close };
  const dropIt = async () => {
    if (!sub) return;
    const trouble = await drop(sub, sub.SubNote ?? "");
    if (trouble) tell({ kind: "danger", text: trouble });
  };
  const doing: Doing = {
    "Add insurance": () => void open(<AddInsurance {...given} />, { name: "add insurance" }),
    "Plans for Family": () => void open(<PlansForFamily {...given} />, { name: "plans for family" }),
    "Discount Plan": () => void open(<DiscountPlanPanel {...given} />, { name: "discount plan" }),
    "Drop Discount Plan": () => void dropIt(),
  };
  return {
    doing,
    remaining: () => void open(<RemainingPanel {...given} />, { name: "insurance remaining" }),
    history: ({ InsSubNum }: Coverage) =>
      void open(<HistoryPanel {...given} {...{ InsSubNum, onScreen }} />, { name: `insurance history ${InsSubNum}` }),
    changes: (coverage: Coverage) =>
      void open(<CoverageChanges coverage={coverage} onClose={close} />, {
        name: `changes of coverage ${coverage.PatPlanNum}`,
      }),
    review: (InsPendingNum: number) =>
      void open(<PendingPanel {...given} InsPendingNum={InsPendingNum} />, {
        name: `pending insurance ${InsPendingNum}`,
      }),
  };
}
