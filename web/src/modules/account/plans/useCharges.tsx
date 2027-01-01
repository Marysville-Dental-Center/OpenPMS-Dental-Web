// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Charge and Delete Charge, for the account and for the page of the plan.
import { useCallback } from "react";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { isInDoubt } from "../../../app/saving";
import { isSameVersion } from "../../../app/version";
import { useAsk } from "../../../ui/Dialog";
import type { Doing } from "../actions";
import { wordsOf } from "../claims/FinalizePayment";
import type { Entry } from "../entry-words";
import type { Lists } from "../lists";
import { StoredCharge } from "./ChargePanel";
import { notDeletedText } from "./charge";
import { usePlanSaves } from "./saves";

/** A charge with the plan that it is of. */
export interface PlanCharge {
  PayPlanNum: number;
  PayPlanChargeNum: number;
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
      { about, shown }: { about?: string; shown?: string | null } = {},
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
          const gone = await saves.removeCharges(
            charges.flatMap(({ PayPlanNum, PayPlanChargeNum }) => (PayPlanNum === one ? [PayPlanChargeNum] : [])),
          );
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
  const charges = entries.flatMap(({ PayPlan }): PlanCharge[] =>
    PayPlan?.PayPlanNum && PayPlan.PayPlanChargeNum
      ? [{ PayPlanNum: PayPlan.PayPlanNum, PayPlanChargeNum: PayPlan.PayPlanChargeNum }]
      : [],
  );
  const [only] = charges;
  return {
    "edit-charge": only && (() => edit(only)),
    "delete-charge": only && (() => void remove(charges)),
  };
}
