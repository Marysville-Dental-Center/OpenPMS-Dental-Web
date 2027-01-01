// SPDX-License-Identifier: AGPL-3.0-or-later
// Generates the procedure and the claim of each marked row, one after the other. What an earlier try left is gone on with.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import { useSave } from "../../../app/saving";
import { wordsFor } from "../parts";
import * as rules from "./due";

/** So many are asked for at once. */
const atOnce = 200;

export function useGenerate(hiddenCode: (CodeNum: number) => string | null) {
  /** Null: nothing is under way. */
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  // Without an answer the page is held under a question, and the very same goes again: no row gets a second procedure or claim.
  const { save: makeProcedure } = useSave("createProcedures", { record: "the procedure of a row" });
  const { save: makeClaim } = useSave("createClaimsFromProcedures", { record: "the claim of a row" });
  const { save: takeBack } = useSave("cancelNewProcedure");
  const isRunning = useRef(false);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const one = useCallback(
    async (now: rules.Due | undefined): Promise<rules.Outcome> => {
      // Another computer made the claim, or the coverage was changed.
      if (!now) return { is: "refused", why: "This claim is not due any more." };
      const code = now.CodeNum ? hiddenCode(now.CodeNum) : null;
      if (code !== null) return { is: "hidden", code };
      if (!now.ProvNum) return { is: "deleted" };
      if (!now.CodeNum) return { is: "refused", why: "No procedure code is set up for it." };
      if (now.HasClaim) return { is: "made" };
      let ProcNum = now.ProcNum;
      const isNew = ProcNum === null;
      if (ProcNum === null) {
        const made = await makeProcedure({ Body: rules.procedureBody(now) });
        // Who leaves without an answer: the next try finds the procedure, if it is there.
        if (!made.ok) return { is: "refused", why: wordsFor(made.error) };
        ProcNum = made.data.Items[0]?.ProcNum ?? null;
        if (ProcNum === null) return { is: "refused", why: "The procedure was not made." };
      }
      const claim = await makeClaim({ Body: rules.claimBody(now, ProcNum) });
      if (claim.ok) {
        if (claim.data.Claims.length > 0) return { is: "made" };
        return { is: "unknown", why: claim.data.ErrorText?.trim() || "The server named no claim." };
      }
      const why = wordsFor(claim.error);
      if (!rules.isSurelyNotMade(claim.error)) return { is: "unknown", why };
      // The procedure was only for this claim. One of an earlier try stays, and the next try goes on with it.
      if (isNew) {
        const taken = await takeBack({ Path: { ProcNum } });
        // It is on a claim all the same.
        if (!taken.ok && taken.error instanceof ApiError && taken.error.code === "not_new")
          return { is: "unknown", why };
      }
      return { is: "refused", why };
    },
    [hiddenCode, makeProcedure, makeClaim, takeBack],
  );

  /** Null: another one is under way. `confirm` is asked with what is still due. */
  const generate = useCallback(
    async (marked: readonly rules.Due[], confirm: () => Promise<boolean>): Promise<rules.Result[] | null> => {
      if (isRunning.current || marked.length === 0) return null;
      isRunning.current = true;
      try {
        if (!(await confirm())) return null;
        setProgress({ done: 0, of: marked.length });
        const fresh = new Map<number, rules.Due>();
        for (let at = 0; at < marked.length; at += atOnce) {
          const PatPlanNums = marked.slice(at, at + atOnce).map(({ PatPlanNum }) => PatPlanNum);
          const { data } = await ask("listOrthoAutoClaims", { Query: { PatPlanNums, Limit: 1000 } });
          for (const due of data.Items) fresh.set(due.PatPlanNum, due);
        }
        const results: rules.Result[] = [];
        for (const due of marked) {
          const now = fresh.get(due.PatPlanNum);
          // Another date than the one that was looked at is another claim.
          const isSame = now?.OrthoAutoNextClaimDate === due.OrthoAutoNextClaimDate;
          results.push({ due, outcome: await one(isSame ? now : undefined) });
          if (isHere.current) setProgress({ done: results.length, of: marked.length });
        }
        return results;
      } finally {
        isRunning.current = false;
        if (isHere.current) setProgress(null);
      }
    },
    [one],
  );
  return { generate, progress };
}
