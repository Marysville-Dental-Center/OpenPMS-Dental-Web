// SPDX-License-Identifier: AGPL-3.0-or-later
// How a coverage ends: dropped for one patient; or the subscription, or the plan itself, deleted.
import { ApiError, ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useRights } from "../../../app/rights";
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

/** What names the subscription, in words. */
export function inUse({ ClaimCount, ClaimProcCount, EtransCount, PayPlanCount }: Schemas["InsSubUse"]): string {
  const counted = (count: number, one: string, many: string) =>
    count > 0 ? `${count} ${count === 1 ? one : many}` : "";
  const all = [
    counted(ClaimCount, "claim", "claims"),
    // Those of the claims are said with them.
    ClaimCount === 0 && counted(ClaimProcCount, "claim procedure", "claim procedures"),
    counted(EtransCount, "electronic transaction", "electronic transactions"),
    counted(PayPlanCount, "payment plan", "payment plans"),
  ].filter(Boolean);
  return `The subscriber has ${all.join(", ").replace(/, ([^,]+)$/, " and $1")} with this insurance.`;
}

/** `isGone`: the coverage is away, and the text says what was done; else why not, or nothing when somebody answered No. */
export interface Removed {
  isGone: boolean;
  text: string;
}
const not = (text: string): Removed => ({ isGone: false, text });
const removed: Removed = { isGone: true, text: "Removed." };
const finished = not("It was finished meanwhile, so it was left as it is.");

/**
 * What somebody began and never saved goes as with Cancel in the Windows app: the coverage, and the empty plan that was made for it. The API
 * takes that back only for whoever began it, and not for ever. Any other goes as an ordinary one, after a question that says so: the
 * coverage is dropped, and the plan is deleted when nobody is left on it.
 */
export function useRemoveUnfinished(screens: () => readonly Screen[]) {
  const ask = useAsk();
  const { missing } = useRights();
  const cancel = useSave("cancelNewInsPlanEdit");
  const dropIt = useSave("deletePatPlan", { gone: "dropped" });
  const removePlan = useSave("deleteInsPlan");

  /** What is there now; nothing when it was finished meanwhile. */
  const look = async (PlanNum: number, PatPlanNum: number) => {
    const { data } = await read("getInsPlanEdit", { Path: { PlanNum }, Query: { PatPlanNum } });
    return isUnfinished(data) ? data : null;
  };

  const removeOrdinary = async (PlanNum: number, PatPlanNum: number, edit: Schemas["InsPlanEdit"]) => {
    const InsSubNum = edit.InsSub?.InsSubNum ?? 0;
    const PatNum = edit.PatPlan?.PatNum ?? 0;
    const use = (await read("getInsSubUse", { Path: { InsSubNum } })).data;
    if (use.StopsDelete)
      return not(
        `${inUse(use)} So nothing was removed. Enter the carrier and save it: then it is an insurance as any other, and can be dropped.`,
      );
    const all = (await read("getInsPlansToChoose", { Path: { PatNum }, Query: {} })).data.InsSubs;
    const others = (all.find((one) => one.InsSubNum === InsSubNum)?.PatPlanCount ?? 1) - 1;
    const { needs } = missing("InsPlanEdit");
    const stays =
      others > 0
        ? `The plan stays, as ${others === 1 ? "another patient is" : `${others} other patients are`} covered by it.`
        : needs !== undefined
          ? `The empty plan stays: to delete it you need the permission "${needs}".`
          : null;
    const text = `It can't simply be taken back: somebody else began it, or it was too long ago. So the coverage is dropped as any other, which the log notes, and the estimates are made anew. ${stays ?? "Then the empty plan is deleted, as nobody else has it."}`;
    if (!(await ask({ title: "Drop it instead?", text, yes: "Drop", isDanger: true }))) return not("");

    const row = await read("getPatPlan", { Path: { PatPlanNum } });
    if (!(await look(PlanNum, PatPlanNum))) return finished;
    const dropped = await dropIt.save({ Path: { PatPlanNum } }, { etag: row.etag, screens: screens() });
    if (!dropped.ok && !isGone(dropped.error)) return not(faultText(dropped.error));
    if (stays) return { isGone: true, text: `Dropped. ${stays}` };
    const left = (why: string) => ({ isGone: true, text: `Dropped. The empty plan is still there. ${why}` });
    try {
      const plan = await read("getInsPlan", { Path: { PlanNum } });
      if (plan.data.CarrierNum) return left("Somebody has entered a carrier for it meanwhile.");
      const away = await removePlan.save(
        { Path: { PlanNum }, Query: { PatNum } },
        { etag: plan.etag, screens: screens() },
      );
      return away.ok || isGone(away.error) ? removed : left(faultText(away.error));
    } catch (error) {
      return isGone(error) ? removed : left(faultText(error));
    }
  };

  const remove = async ({ PlanNum, PatPlanNum }: { PlanNum: number; PatPlanNum: number | null }): Promise<Removed> => {
    if (PatPlanNum === null) return not("");
    const question = { title: "Remove what was not finished?", text: unfinishedText, yes: "Remove", isDanger: true };
    if (!(await ask(question))) return not("");
    try {
      // Read after the answer: whoever was at it may have saved it while the question stood.
      const now = await look(PlanNum, PatPlanNum);
      if (!now) return finished;
      const gone = await cancel.save({ Path: { PatPlanNum }, Body: { IsNewPlan: true } }, { screens: screens() });
      if (gone.ok || isGone(gone.error)) return removed;
      if (!(gone.error instanceof ApiError && gone.error.code === "in_use")) return not(faultText(gone.error));
      return await removeOrdinary(PlanNum, PatPlanNum, now);
    } catch (error) {
      return isGone(error) ? removed : not(faultText(error));
    }
  };
  return { remove, isSaving: cancel.isSaving || dropIt.isSaving || removePlan.isSaving };
}
