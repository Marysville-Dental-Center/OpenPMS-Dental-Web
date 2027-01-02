// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Charge and Delete Charge, for the account and for the page of the plan.
import { useCallback } from "react";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { isInDoubt } from "../../../app/saving";
import { isSameVersion } from "../../../app/version";
import { useAsk } from "../../../ui/Dialog";
import type { Cents } from "../../../ui/money";
import type { Doing } from "../actions";
import { wordsOf } from "../claims/FinalizePayment";
import type { Entry } from "../entry-words";
import type { Lists } from "../lists";
import { cents } from "../words";
import { StoredCharge } from "./ChargePanel";
import { notDeletedText, partlyPaid } from "./charge";
import { usePlanSaves } from "./saves";
import { partlyPaidText } from "./standing";

/** A charge with the plan that it is of. */
export interface PlanCharge {
  PayPlanNum: number;
  PayPlanChargeNum: number;
  /** What was charged, where the page has it: by it one that is paid in part is known from one that is paid. */
  due?: Cents;
}

export function useCharges(lists: Lists) {
  const ask = useAsk();
  const tell = useTell();
  const saves = usePlanSaves();
  const { open, close } = useSidePanel();

  /** True when all of them are gone. The API takes those of one plan at a time, and no version, so the page compares what the question was about. */
  const remove = useCallback(
    async (
      charges: readonly PlanCharge[],
      /** `shown`: the version of the plan that shows, where the page has it. */
      { about, shown, isPartlyPaid }: { about?: string; shown?: string | null; isPartlyPaid?: boolean } = {},
    ): Promise<boolean> => {
      const plans = [...new Set(charges.map((one) => one.PayPlanNum))];
      const versions = new Map<number, string | null>();
      const said: string[] = [];
      let count = 0;
      try {
        for (const one of plans) versions.set(one, shown ?? (await saves.versionOf(one)));
        const isOne = charges.length === 1;
        const isSure = await ask({
          title: isOne ? "Delete this charge?" : `Delete these ${charges.length} charges?`,
          text: about ?? "On a plan that isn't closed the payments to come take the amount, so the plan lasts longer.",
          yes: "Delete",
          isDanger: true,
        });
        if (!isSure) return false;
        for (const one of plans) {
          const [before, now] = [versions.get(one), await saves.versionOf(one)];
          if (before !== now && !isSameVersion(before, now)) {
            saves.reread();
            said.push("Someone else changed the plan while the question stood here, so its charges were not deleted.");
            continue;
          }
          const own = charges.filter(({ PayPlanNum }) => PayPlanNum === one);
          let gone = await saves.removeCharges(
            own.map(({ PayPlanChargeNum }) => PayPlanChargeNum),
            isPartlyPaid,
          );
          // Those that are paid in part wait for an answer, and the others are gone by now.
          const partly = gone.ok && !isPartlyPaid ? partlyPaid(gone.data.NotDeleted, own) : { numbers: [], paid: 0 };
          if (gone.ok && partly.numbers.length > 0) {
            count += gone.data.Deleted.length;
            const stay = gone.data.NotDeleted.filter((other) => !partly.numbers.includes(other.PayPlanChargeNum));
            if (stay.length > 0) said.push(notDeletedText(stay));
            const isGoing = await ask({
              title:
                partly.numbers.length === 1 ? "Delete this charge?" : `Delete these ${partly.numbers.length} charges?`,
              text: partlyPaidText(partly.paid),
              yes: "Delete",
              no: "Keep",
              isDanger: true,
            });
            if (!isGoing) continue;
            gone = await saves.removeCharges(partly.numbers, true);
          }
          if (!gone.ok) {
            const text = isInDoubt(gone.error)
              ? "No answer came, so the charges may be deleted already. Look at the account."
              : wordsOf(gone.error);
            tell({ kind: isInDoubt(gone.error) ? "warning" : "danger", text: [...said, text].join("\n") });
            return false;
          }
          count += gone.data.Deleted.length;
          if (gone.data.NotDeleted.length > 0) said.push(notDeletedText(gone.data.NotDeleted));
        }
      } catch (error) {
        tell({ kind: "danger", text: wordsOf(error) });
        return false;
      }
      const done = count > 0 ? [`${count === 1 ? "1 charge" : `${count} charges`} deleted.`] : [];
      tell({ kind: said.length > 0 ? "warning" : "done", text: [...done, ...said].join("\n") });
      return said.length === 0;
    },
    [ask, tell, saves],
  );
  const edit = useCallback(
    ({ PayPlanNum, PayPlanChargeNum }: PlanCharge) =>
      void open(
        <StoredCharge
          {...{ PayPlanNum, PayPlanChargeNum, lists }}
          onDelete={() => remove([{ PayPlanNum, PayPlanChargeNum }])}
          onClose={close}
        />,
        { name: `charge ${PayPlanChargeNum}` },
      ),
    [open, close, lists, remove],
  );
  return { edit, remove };
}

/** What the menu of selected entries does with the charges among them. */
export function chargeRuns(entries: readonly Entry[], { edit, remove }: ReturnType<typeof useCharges>): Doing {
  const charges = entries.flatMap(({ PayPlan, Charge }): PlanCharge[] =>
    PayPlan?.PayPlanNum && PayPlan.PayPlanChargeNum
      ? [{ PayPlanNum: PayPlan.PayPlanNum, PayPlanChargeNum: PayPlan.PayPlanChargeNum, due: cents(Charge) }]
      : [],
  );
  const [only] = charges;
  return {
    "edit-charge": only && (() => edit(only)),
    "delete-charge": only && (() => void remove(charges)),
  };
}
