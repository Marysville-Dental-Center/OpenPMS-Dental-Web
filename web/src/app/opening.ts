// SPDX-License-Identifier: AGPL-3.0-or-later
// Every page that shows a patient's record opens the patient first, as a module of the Windows app does, and the API enters that in the audit
// trail. Perio and Medical open the chart; the other pages the first module that the person may see of several.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { type Blocked, blockedText } from "../ui/Button";
import { useApi } from "./data";
import { useRights } from "./rights";

export type OpeningModule = "AccountModule" | "FamilyModule" | "ChartModule";

/** For a page that belongs to none of them, in this order. */
export const anyModule = ["AccountModule", "FamilyModule", "ChartModule"] as const;
const chartOnly = ["ChartModule"] as const;

/** The smallest part of each: what the page shows comes with its own reads. */
const readOf = {
  AccountModule: (PatNum: number) => ({
    name: "getAccountModule" as const,
    inputs: { Path: { PatNum }, Query: { Entries: false } },
  }),
  FamilyModule: (PatNum: number) => ({
    name: "getFamilyModule" as const,
    inputs: { Path: { PatNum }, Query: { Parts: ["DiscountPlan" as const] } },
  }),
  ChartModule: (PatNum: number) => ({
    name: "getChartModule" as const,
    inputs: { Path: { PatNum }, Query: { Parts: ["Specialty" as const] } },
  }),
};

/** The page that opened this patient by the same module is still on the screen, and this page is about to take its place. */
function comesFrom(memory: QueryClient, module: OpeningModule, PatNum: number): boolean {
  return memory
    .getQueryCache()
    .findAll({ queryKey: [readOf[module](PatNum).name], type: "active" })
    .some(({ queryKey, state }) => {
      const { Path, Query } = (queryKey[1] ?? {}) as { Path?: { PatNum?: number }; Query?: { Parts?: string[] } };
      // While it is being read, nobody knows yet whether it was entered.
      const isOpened = state.status === "success" && state.fetchStatus === "idle" && Path?.PatNum === PatNum;
      return isOpened && (module !== "ChartModule" || (Query?.Parts?.includes("ProgressNotes") ?? false));
    });
}

export interface Opening {
  isOpen: boolean;
  /** The person may see none of the modules. Nothing was asked. */
  blocked: Blocked | null;
  error: unknown;
  retry: () => void;
}

/**
 * Once for each time that the page is entered with a patient; a page gives its component a `key` by the patient. Nothing else of the patient
 * is read before `isOpen`, and nothing at all when it is refused.
 */
export function useOpening(PatNum: number, modules: readonly OpeningModule[] = chartOnly): Opening {
  const memory = useQueryClient();
  const rights = useRights();
  const [only, ...others] = modules;
  // With one module there is no choice to wait for: the API says whether the person may.
  const module = others.length === 0 ? only : rights.isKnown ? modules.find((one) => rights.may(one)) : undefined;
  const [isOpen, setOpen] = useState(() => module !== undefined && comesFrom(memory, module, PatNum));
  const { name, inputs } = readOf[module ?? "ChartModule"](PatNum);
  const answer = useApi(name, inputs, { opens: PatNum, isOn: !isOpen && module !== undefined });
  const isAnswered = answer.isSuccess && answer.isFetchedAfterMount && !answer.isFetching;
  useEffect(() => {
    if (isAnswered) setOpen(true);
  }, [isAnswered]);
  const blocked = !isOpen && rights.isKnown && module === undefined ? rights.missingAny(modules) : null;
  return { isOpen, blocked, error: isOpen ? null : answer.error, retry: () => void answer.refetch() };
}

/** What a page says in its place to somebody who may see none of the modules. */
export const blockedOpening = (blocked: Blocked) => ({
  title: "You may not do this",
  text: blockedText(blocked) ?? "",
});
