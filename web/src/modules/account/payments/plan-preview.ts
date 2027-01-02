// SPDX-License-Identifier: AGPL-3.0-or-later
// What the payment plans would show with the splits on the screen. The server works it out (`savePayment`, `PreviewOnly`) and writes nothing; the
// page has no rule for it. It asks when nobody has typed for a moment, and not with each key.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useSave } from "../../../app/saving";
import type { Cents } from "../../../ui/money";
import type { Standing } from "../plans/standing";
import { cents } from "../words";

type Body = Schemas["PaymentSave"];
export type PlanAnswer = "Prepayment" | "Principal";

/** What counts for the plans: the same again needs no other answer. Empty without a split on a plan. */
export const planKey = ({ PayNum, PayDate, Splits }: Pick<Body, "PayNum" | "PayDate" | "Splits">): string => {
  const own = Splits.filter((one) => one.PayPlanNum);
  return own.length > 0 ? JSON.stringify([PayNum, PayDate, own]) : "";
};

/** What the payment puts on each plan above all that the plan has charged. Only about that somebody is asked. */
export const overpaidOf = (standings: readonly Standing[]): readonly { PayPlanNum: number; above: Cents }[] =>
  standings.flatMap(({ PayPlanNum, AboveCharged }) => {
    const above = cents(AboveCharged);
    return above > 0 ? [{ PayPlanNum, above }] : [];
  });

/** So long nobody types, in milliseconds. */
const pause = 400;

/** `body`: the payment as it stands; `null` where there is nothing to ask. */
export function usePlanPreview(body: Body | null) {
  // It writes nothing, so nobody is left in doubt by one without an answer.
  const { save } = useSave("savePayment", { hasOwnRule: true, isAside: true });
  const key = body ? planKey(body) : "";
  const [seen, setSeen] = useState<{ key: string; standings: readonly Standing[] | null }>({ key: "", standings: [] });
  /** Now, for a save: the plans as they would stand, or why it isn't known. */
  const askNow = useCallback(
    async (now: Body): Promise<{ standings: readonly Standing[] } | { error: unknown }> => {
      const answer = await save({ Body: { ...now, PreviewOnly: true } });
      return answer.ok ? { standings: answer.data.PayPlans ?? [] } : { error: answer.error };
    },
    [save],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: by what counts of the payment; the rest of it changes nothing of the answer
  useEffect(() => {
    if (!key || !body) return;
    let isHere = true;
    const waits = setTimeout(async () => {
      const answer = await askNow(body);
      if (isHere) setSeen({ key, standings: "standings" in answer ? answer.standings : null });
    }, pause);
    return () => {
      isHere = false;
      clearTimeout(waits);
    };
  }, [key, askNow]);
  const isNow = seen.key === key;
  return useMemo(
    () => ({
      /** Of these splits; empty while it is asked, and without a plan. */
      standings: key && isNow ? (seen.standings ?? none) : none,
      state: !key
        ? ("none" as const)
        : !isNow
          ? ("asking" as const)
          : seen.standings
            ? ("there" as const)
            : ("failed" as const),
      askNow,
    }),
    [key, isNow, seen, askNow],
  );
}
const none: readonly Standing[] = [];
