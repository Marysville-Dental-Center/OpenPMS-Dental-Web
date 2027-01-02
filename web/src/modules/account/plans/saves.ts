// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of payment plans: each with a key of its own and the version that was read, its questions in the API's words, and the account as it
// is afterwards. None is sent again by itself; one whose answer was lost is in doubt, and the page says so.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { ask } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { useSaveAsking } from "../../../app/questions";
import { screensNow, useSave } from "../../../app/saving";
import { screensOf } from "../claims/saves";

/** `etag`: of the whole plan (`WholeETag`); a new one has none. */
export function usePlanSaves() {
  const memory = useQueryClient();
  const asking = useSaveAsking();
  const { save } = useSave("saveDynamicPayPlan", { record: "the payment plan" });
  const { save: saveFixed } = useSave("saveStaticPayPlan", { record: "the payment plan" });
  const { save: takeOff } = useSave("removePayPlanProduction");
  const { save: remove } = useSave("deletePayPlan");
  const { save: removeCharges } = useSave("deletePayPlanCharges");
  const { save: writeCharge } = useSave("updatePayPlanCharge");
  const { save: issueNext } = useSave("issueNextPayPlanCharge", { record: "the charge" });
  const { save: issue } = useSave("issueDynamicPayPlanCharges", { record: "the charges" });
  return useMemo(() => {
    const options = (etag?: string | null) => ({
      ...(etag && { etag }),
      screens: screensOf(memory, "getAccountModule"),
    });
    const reread = () => void memory.invalidateQueries({ queryKey: ["getPayPlanEdit"] });
    const then = <Saved extends { ok: boolean }>(saved: Saved): Saved => {
      if (saved.ok) reread();
      return saved;
    };
    return {
      reread,
      save: async (body: Schemas["PayPlanDynamicSave"], etag: string | null) =>
        then((await asking((Answers) => save({ Body: { ...body, Answers } }, options(etag)))).saved),
      saveFixed: async (body: Schemas["PayPlanStaticSave"], etag: string | null) =>
        then((await asking((Answers) => saveFixed({ Body: { ...body, Answers } }, options(etag)))).saved),
      takeOff: async (PayPlanNum: number, PayPlanLinkNums: number[], etag: string) =>
        then(await takeOff({ Path: { PayPlanNum }, Body: { PayPlanLinkNums } }, options(etag))),
      remove: (PayPlanNum: number, etag: string) =>
        remove({ Path: { PayPlanNum } }, { ...options(etag), deletes: screensNow(memory, ["getPayPlanEdit"]) }),
      /** For what the API takes without a version. */
      versionOf: async (PayPlanNum: number): Promise<string | null> =>
        (await ask("getPayPlanEdit", { Path: { PayPlanNum } })).data.WholeETag,
      /** `isPartlyPaid`: somebody has said already that what is paid of them goes on to the next ones. */
      removeCharges: async (PayPlanChargeNums: readonly number[], isPartlyPaid = false) =>
        then(
          (
            await asking((more) => {
              const Answers = { ...(isPartlyPaid && { charge_partly_paid: "Yes" as const }), ...more };
              const hasAnswers = Object.keys(Answers).length > 0;
              const Body = { PayPlanChargeNums: [...PayPlanChargeNums], ...(hasAnswers && { Answers }) };
              return removeCharges({ Body }, options());
            })
          ).saved,
        ),
      charge: async (PayPlanChargeNum: number, Body: Operations["updatePayPlanCharge"]["Body"], etag: string) => {
        const { saved } = await asking((Answers) => {
          const hasAnswers = Object.keys(Answers).length > 0;
          return writeCharge(
            { Path: { PayPlanChargeNum }, Body: { ...Body, ...(hasAnswers && { Answers }) } },
            options(etag),
          );
        });
        then(saved);
        if (saved.ok) void memory.invalidateQueries({ queryKey: ["getPayPlanCharge"] });
        return saved;
      },
      /** Add Charge: the next one that the plan would make, as it was changed. `etag`: of the whole plan. */
      addCharge: async (PayPlanNum: number, Body: Operations["issueNextPayPlanCharge"]["Body"], etag: string | null) =>
        then(await issueNext({ Path: { PayPlanNum }, Body }, options(etag))),
      /** What is due by today and not charged yet, when the plan is opened. */
      issue: async (PayPlanNum: number) => then(await issue({ Path: { PayPlanNum } }, options())),
    };
  }, [memory, asking, save, saveFixed, takeOff, remove, removeCharges, writeCharge, issueNext, issue]);
}
