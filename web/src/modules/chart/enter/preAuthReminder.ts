// SPDX-License-Identifier: AGPL-3.0-or-later
// After something was planned: which of it the patient's carrier, or the practice's own list, wants a preauthorization for. One question for all that
// was entered together (ControlChart.PreAuth.cs of the Windows app). It is a help and never a stop: when it can't be read, nothing is said.
import { useCallback } from "react";
import { ask as read } from "../../../api/client";
import { useOpenPanel } from "../../../app/panels";
import { useRights } from "../../../app/rights";
import { toothShown } from "../../../app/teeth";
import { useAsk } from "../../../ui/Dialog";
import type { Lists } from "../lists";
import { numberingOf } from "../teeth";

interface Planned {
  ProcNum?: number;
  CodeNum?: number | null;
  ToothNum?: string;
}

export function usePreAuthReminder(PatNum: number, lists: Lists): (entered: readonly Planned[]) => Promise<void> {
  const { may } = useRights();
  const ask = useAsk();
  const openPanel = useOpenPanel();
  const isAllowed = may("TPModule");
  return useCallback(
    async (entered) => {
      if (!isAllowed || entered.length === 0) return;
      const needs = await wanted(PatNum, entered).catch(() => null);
      if (!needs || needs.procedures.length === 0) return;
      const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
      const names = needs.procedures.map(({ CodeNum, ToothNum }) => {
        const code = lists.code(CodeNum);
        return [ToothNum && `#${toothShown(ToothNum, numbering)}`, code?.LaymanTerm || code?.Descript]
          .filter(Boolean)
          .join(" ");
      });
      const who = needs.isOfCarrier
        ? needs.isOfPractice
          ? "The patient's insurance carrier or the practice's predetermination list wants"
          : "The patient's insurance carrier wants"
        : "The practice's predetermination list wants";
      const isYes = await ask({
        title: "Preauthorization",
        text: `${who} a preauthorization for: ${names.join(", ")}.`,
        yes: "Predeterminations",
        no: "Later",
      });
      if (isYes) void openPanel("predetermination", { PatNum, TreatPlanNum: null });
    },
    [PatNum, lists, isAllowed, ask, openPanel],
  );
}

/** Without those that the provider has decided on already, and those that are on their way. */
async function wanted(PatNum: number, entered: readonly Planned[]) {
  const { data } = await read("getTreatPlanModule", { Path: { PatNum }, Query: { Parts: ["Summary"] } });
  const needs = new Map(data.TreatPlans.flatMap(({ Rows = [] }) => Rows.map((row) => [row.ProcNum, row.PreAuthNeed])));
  const marked = entered.filter(({ ProcNum }) => needs.get(ProcNum ?? 0));
  if (marked.length === 0) return null;
  const { data: states } = await read("listWorkflowPredeterminations", { Query: { PatNum } });
  const known = new Set(states.Items.map(({ ProcNum }) => ProcNum));
  const procedures = marked.filter(({ ProcNum }) => !known.has(ProcNum ?? 0));
  const of = (who: "Carrier" | "Practice") => procedures.some(({ ProcNum }) => needs.get(ProcNum ?? 0) === who);
  return { procedures, isOfCarrier: of("Carrier"), isOfPractice: of("Practice") };
}
