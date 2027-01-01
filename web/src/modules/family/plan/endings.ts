// SPDX-License-Identifier: AGPL-3.0-or-later
// How a coverage ends: dropped for one patient; or the subscription, or the plan itself, deleted.
import { ApiError, ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { type Screen, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { useAsShown } from "../deleting";
import { useFamilyScreen } from "../edit/usePatientForm";
import { faultText } from "../insurance/FamilyPanel";
import { isUnfinished } from "./fresh";

/** Nothing: it is done. An empty text: somebody answered No. Else what was in the way. */
type Ended = string | undefined;

/** Somebody else was faster, or one's own try before, whose answer was lost: what was wanted is so. */
const isGone = (error: unknown): boolean => error instanceof ApiError && error.status === 404;

const noCarrier = "This plan doesn't have a carrier attached and probably is being created by another user right now. ";

export function useDropCoverage(screens: () => readonly Screen[]) {
  const ask = useAsk();
  const { save, isSaving } = useSave("deletePatPlan", { gone: "dropped" });
  const asShown = useAsShown();
  const drop = async ({
    PatPlan,
    title,
    hasCarrier,
  }: {
    /** As it stands on the screen. */
    PatPlan: Schemas["PatPlan"];
    title: string;
    hasCarrier: boolean;
  }): Promise<Ended> => {
    const PatPlanNum = PatPlan.PatPlanNum ?? 0;
    const question = {
      title: `Drop ${title || "this insurance"}?`,
      text: `${hasCarrier ? "" : noCarrier}Drop a plan when a patient changes carriers or is no longer covered. This does not delete the plan.`,
      yes: "Drop",
    };
    try {
      const now = asShown(PatPlan, await read("getPatPlan", { Path: { PatPlanNum } }));
      if (now.changed !== undefined) return now.changed;
      if (!(await ask({ ...question, isDanger: true }))) return "";
      const gone = await save({ Path: { PatPlanNum } }, { etag: now.etag, screens: screens() });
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
  const asShown = useAsShown();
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
        const now = asShown(InsSub, await read("getInsSub", { Path: { InsSubNum } }));
        if (now.changed !== undefined) return now.changed;
        const text = `${begin}All patients attached to this subscription will be dropped and the subscription for this plan will be deleted. Continue?`;
        if (!(await ask({ title: "Delete the subscription?", text, yes: "Delete", isDanger: true }))) return "";
        const gone = await removeSub.save({ Path: { InsSubNum }, Query: { PatNum } }, { etag: now.etag, screens });
        return gone.ok || isGone(gone.error) ? undefined : faultText(gone.error);
      }
      const now = asShown(Plan, await read("getInsPlan", { Path: { PlanNum } }));
      if (now.changed !== undefined) return now.changed;
      const text = `${begin}The plan goes with its benefits, and nobody is covered by it any more.`;
      if (!(await ask({ title: "Delete Plan?", text, yes: "Delete", isDanger: true }))) return "";
      const gone = await removePlan.save({ Path: { PlanNum }, Query: { PatNum } }, { etag: now.etag, screens });
      return gone.ok || isGone(gone.error) ? undefined : faultText(gone.error);
    } catch (error) {
      return isGone(error) ? undefined : faultText(error);
    }
  };
  return { deleteIt, isSaving: removePlan.isSaving || removeSub.isSaving };
}

export const unfinishedText =
  "This insurance was begun and never saved. Somebody may have closed the browser, or may be entering it right now.";

/** What somebody began and never saved goes as with Cancel in the Windows app: the coverage, and the empty plan that was made for it. */
export function useRemoveUnfinished(screens: () => readonly Screen[]) {
  const ask = useAsk();
  const { save, isSaving } = useSave("cancelNewInsPlanEdit");
  const remove = async ({ PlanNum, PatPlanNum }: { PlanNum: number; PatPlanNum: number | null }): Promise<Ended> => {
    if (PatPlanNum === null) return undefined;
    const question = { title: "Remove what was not finished?", text: unfinishedText, yes: "Remove", isDanger: true };
    if (!(await ask(question))) return "";
    try {
      // Read after the answer: whoever was at it may have saved it while the question stood.
      const now = (await read("getInsPlanEdit", { Path: { PlanNum }, Query: { PatPlanNum } })).data;
      if (!isUnfinished(now)) return "It was finished meanwhile, so it was left as it is.";
      const gone = await save({ Path: { PatPlanNum }, Body: { IsNewPlan: true } }, { screens: screens() });
      return gone.ok || isGone(gone.error) ? undefined : faultText(gone.error);
    } catch (error) {
      return isGone(error) ? undefined : faultText(error);
    }
  };
  return { remove, isSaving };
}
