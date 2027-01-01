// SPDX-License-Identifier: AGPL-3.0-or-later
// New Claim and its menu, from the account: which procedures, by new-claim.ts; then the API makes the claim, and its page opens.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useRef } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { isCancelled } from "../../../app/questions";
import type { Entry } from "../entry-words";
import type { Lists } from "../lists";
import { nameFL } from "../words";
import { CreateClaim } from "./CreateClaim";
import { begin, messagesOf } from "./making";
import { type ClaimKind, chooseProcedures, coveragesOf, type Estimate, firstBody, type OtherPlan } from "./new-claim";
import { keepMaking, useNewClaims } from "./saves";

const wordsOf = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
};
const atOnce = 1000;

/** All rows of the patient, in as many answers as it takes. */
async function estimatesOf(PatNum: number): Promise<readonly Estimate[]> {
  const rows: Estimate[] = [];
  for (;;) {
    const { data } = await ask("listClaimProcs", { Query: { PatNum, Limit: atOnce, Offset: rows.length } });
    rows.push(...data.Items);
    // The answer says whether more follow: it may have fewer than were asked for.
    if (!data.Next || data.Items.length === 0) return rows;
  }
}

export function useNewClaim({
  answer,
  lists,
  entries,
  hasOlder,
}: {
  answer: Pick<Schemas["AccountModule"], "Insurance" | "PatNum" | "Aging" | "Family">;
  lists: Lists;
  entries: readonly Entry[];
  hasOlder: boolean;
}): (kind: ClaimKind, selected: readonly Entry[]) => Promise<void> {
  const { PatNum } = answer;
  const memory = useQueryClient();
  const router = useRouter();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const { create } = useNewClaims();
  /** A second click while the first is on its way would make a second claim. */
  const isBusy = useRef(false);

  const make = async (kind: ClaimKind, ProcNums: readonly number[], other?: OtherPlan): Promise<string | null> => {
    const body = firstBody({ kind, PatNum }, ProcNums, other);
    if (!body) return null;
    const made = await create(body);
    if (!made.ok) return isCancelled(made.error) ? null : wordsOf(made.error);
    const making = begin(kind, body, made.data, coveragesOf(answer), lists);
    for (const message of messagesOf(made.data)) tell(message);
    const [first] = making.waiting;
    if (first === undefined) return null;
    keepMaking(memory, { ...making, unearned: answer.Aging?.Unearned ?? 0 });
    router.history.push(`/claims/${first}`);
    return null;
  };

  return async (kind, selected) => {
    if (isBusy.current) return;
    if (selected.length === 0 && hasOlder)
      return tell({
        kind: "info",
        text: "The older entries are still on their way. Try again in a moment, or select the procedures.",
      });
    isBusy.current = true;
    try {
      const estimates = await estimatesOf(PatNum);
      const coverages = coveragesOf(answer);
      const name = nameFL(answer.Family?.Members?.find((one) => one.PatNum === PatNum));
      const chosen = chooseProcedures({ kind, PatNum, name, selected, shown: entries, coverages, estimates, lists });
      if ("refusal" in chosen) return tell({ kind: "info", text: chosen.refusal });
      if (chosen.note) tell({ kind: "info", text: chosen.note });
      if (kind === "Other") {
        const choose = (other: OtherPlan) => make(kind, chosen.ProcNums, other);
        await open(<CreateClaim PatNum={PatNum} onChoose={choose} onClose={close} />, { name: `new claim ${PatNum}` });
        return;
      }
      const fault = await make(kind, chosen.ProcNums);
      if (fault) tell({ kind: "danger", text: fault });
    } catch (error) {
      tell({ kind: "danger", text: wordsOf(error) });
    } finally {
      isBusy.current = false;
    }
  };
}
