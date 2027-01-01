// SPDX-License-Identifier: AGPL-3.0-or-later
// How a coverage ends: dropped for one patient; or the subscription, or the plan itself, deleted.
import { ApiError, ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { type Screen, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { useFamilyScreen } from "../edit/usePatientForm";
import { faultText } from "../insurance/FamilyPanel";

/** Nothing: it is done. An empty text: somebody answered No. Else what was in the way. */
type Ended = string | undefined;

/** Somebody else was faster, or one's own try before, whose answer was lost: what was wanted is so. */
const isGone = (error: unknown): boolean => error instanceof ApiError && error.status === 404;

const noCarrier = "This plan doesn't have a carrier attached and probably is being created by another user right now. ";

export function useDropCoverage(screens: () => readonly Screen[]) {
  const ask = useAsk();
  const { save, isSaving } = useSave("deletePatPlan");
  const drop = async ({
    PatPlanNum,
    title,
    hasCarrier,
  }: {
    PatPlanNum: number;
    title: string;
    hasCarrier: boolean;
  }): Promise<Ended> => {
    const question = {
      title: `Drop ${title || "this insurance"}?`,
      text: `${hasCarrier ? "" : noCarrier}Drop a plan when a patient changes carriers or is no longer covered. This does not delete the plan.`,
      yes: "Drop",
    };
    try {
      // Before the question: what changes while it is asked isn't what one said yes to.
      const { etag } = await read("getPatPlan", { Path: { PatPlanNum } });
      if (!(await ask({ ...question, isDanger: true }))) return "";
      const gone = await save({ Path: { PatPlanNum } }, { etag, screens: screens() });
      return gone.ok || isGone(gone.error) ? undefined : faultText(gone.error);
    } catch (error) {
      return isGone(error) ? undefined : faultText(error);
    }
  };
  return { drop, isSaving };
}

/** One button for two things, as in the Windows app: with others on the plan only this subscription goes, else the plan. */
export function useDeletePlan() {
  const ask = useAsk();
  const familyScreen = useFamilyScreen();
  const removePlan = useSave("deleteInsPlan");
  const removeSub = useSave("deleteInsSub");
  const deleteIt = async ({ Plan, InsSub, PatPlan }: Schemas["InsPlanEdit"]): Promise<Ended> => {
    const PlanNum = Plan.PlanNum ?? 0;
    const InsSubNum = InsSub?.InsSubNum;
    const PatNum = PatPlan?.PatNum ?? 0;
    try {
      // Counted now, not when the page was opened: somebody may have been added since.
      const { Count } = (
        await read("listInsPlanSubscribers", {
          Path: { PlanNum },
          Query: { Limit: 0, ...(InsSubNum && { ExceptInsSubNum: InsSubNum }) },
        })
      ).data;
      // The versions, too, are those of the moment in which one is asked.
      const begin = Plan.CarrierNum ? "" : noCarrier;
      const screens = familyScreen();
      if (Count > 0 && !InsSubNum) return "Subscribers must be removed individually before deleting plan.";
      if (Count > 0 && InsSubNum) {
        const text = `${begin}All patients attached to this subscription will be dropped and the subscription for this plan will be deleted. Continue?`;
        const { etag } = await read("getInsSub", { Path: { InsSubNum } });
        if (!(await ask({ title: "Delete the subscription?", text, yes: "Delete", isDanger: true }))) return "";
        const gone = await removeSub.save({ Path: { InsSubNum }, Query: { PatNum } }, { etag, screens });
        return gone.ok || isGone(gone.error) ? undefined : faultText(gone.error);
      }
      const text = `${begin}The plan goes with its benefits, and nobody is covered by it any more.`;
      const { etag } = await read("getInsPlan", { Path: { PlanNum } });
      if (!(await ask({ title: "Delete Plan?", text, yes: "Delete", isDanger: true }))) return "";
      const gone = await removePlan.save({ Path: { PlanNum }, Query: { PatNum } }, { etag, screens });
      return gone.ok || isGone(gone.error) ? undefined : faultText(gone.error);
    } catch (error) {
      return isGone(error) ? undefined : faultText(error);
    }
  };
  return { deleteIt, isSaving: removePlan.isSaving || removeSub.isSaving };
}
