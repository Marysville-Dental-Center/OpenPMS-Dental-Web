// SPDX-License-Identifier: AGPL-3.0-or-later
// The plan as it is stored, what somebody has typed over it, another plan picked instead of it, and the save of it all.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { type Answer, ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { type ListRows, type Lists, useLists } from "../../../app/lists";
import { mayHaveGone } from "../../../app/open";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { type Screen, useSave } from "../../../app/saving";
import { useFamilyScreen } from "../edit/usePatientForm";
import { faultText } from "../insurance/FamilyPanel";
import { changedBy, clashes, isChanged, typedOver } from "../useDraft";
import {
  blankOf,
  bodyOf,
  type CarrierTyped,
  carrierOf,
  clashesOf,
  type Draft,
  draftOf,
  faultOf,
  isSame,
  isSameDraft,
  mergeOf,
  type Opened,
  pickCarrier,
  startOf,
} from "./draft";
import { type Made, noteDoubt } from "./opened";

type Edit = Schemas["InsPlanEdit"];
export type Read = Pick<Answer<Edit>, "data" | "etag">;

const names = [
  "Prefs",
  "Defs",
  "Carriers",
  "Employers",
  "ElectIDs",
  "ClaimForms",
  "FeeScheds",
  "InsFilingCodes",
  "InsFilingCodeSubtypes",
  "ProcedureCodes",
  "CovCats",
  "CovSpans",
  "CodeGroups",
] as const;
export type PlanLists = Lists<(typeof names)[number]>;
export const usePlanLists = () => useLists(...names);

export interface Beside {
  PatPlanNum: number | null;
  InsSubNum: number | null;
}

/** As `useApi` has it, so that the answer that comes with a save takes the place of the one on the screen. */
export const readOf = (PlanNum: number, { PatPlanNum, InsSubNum }: Beside): Screen<"getInsPlanEdit">["inputs"] => ({
  Path: { PlanNum },
  ...(PatPlanNum !== null ? { Query: { PatPlanNum } } : InsSubNum !== null && { Query: { InsSubNum } }),
});

const movedText =
  "This coverage is on another plan by now, so nothing was saved. What you typed is still here: open the plan anew from the patient's insurance and type it there.";

interface State {
  stored: Read;
  /** What the form began with: as it is stored, or for a new plan as the practice wants it. */
  start: Draft;
  draft: Draft;
  isPicked: boolean;
  isBlank: boolean;
  picked: CarrierTyped | null;
}

export function usePlan({ read, beside, made, lists }: { read: Read; beside: Beside; made: Made; lists: PlanLists }) {
  const drafted = (edit: Edit) => draftOf(edit, lists.FeeScheds);
  const openedOf = (from: Read): Opened => ({
    PlanNum: from.data.Plan.PlanNum ?? 0,
    PatPlanNum: beside.PatPlanNum,
    isNewPlan: made.isNewPlan,
    isNewCoverage: made.isNewCoverage,
  });
  const begin = (stored: Read): State => {
    const wanted = startOf(drafted(stored.data), stored.data, openedOf(stored), lists.Prefs);
    const start = { ...wanted, Pat: { ...wanted.Pat, ...made.given } };
    return { stored, start, draft: start, isPicked: false, isBlank: false, picked: null };
  };
  const [state, setState] = useState(() => begin(read));
  const [seen, setSeen] = useState(read.etag);
  const [forAll, setForAll] = useState(() =>
    lists.Prefs.some((one) => one.PrefName === "InsurancePlansShared" && one.ValueString === "1"),
  );
  const [fault, setFault] = useState<string | null>(null);
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const save = useSave("saveInsPlanEdit", { record: "the insurance" });
  const saveAsking = useSaveAsking();
  const familyScreen = useFamilyScreen();
  const memory = useQueryClient();

  const { stored, start, draft, isPicked, isBlank, picked } = state;
  const isUnsaved = isPicked || isBlank || !isSameDraft(draft, start);
  // A colleague's change shows by itself as long as nobody has typed here; else the save says so.
  if (read.etag !== seen) {
    setSeen(read.etag);
    if (!isUnsaved && read.etag !== stored.etag) setState(begin(read));
  }

  const edit = stored.data;
  const opened = openedOf(stored);
  const change = (next: (draft: Draft) => Draft) => {
    setFault(null);
    setState((now) => ({ ...now, draft: next(now.draft) }));
  };
  const readAnew = (PlanNum: number) => ask("getInsPlanEdit", readOf(PlanNum, beside));

  /**
   * The carrier is sent whole, and no version of the plan's covers it. So it is read before the save: what a colleague has changed of it
   * stays, and is said. `null`: nobody has.
   */
  const carrierMeanwhile = async (): Promise<string | null> => {
    try {
      const was = picked ?? drafted(edit).Carrier;
      let now: CarrierTyped;
      if (picked) {
        now = carrierOf((await ask("getCarrier", { Path: { CarrierNum: draft.Plan.CarrierNum ?? 0 } })).data);
      } else {
        const { data } = await readAnew(opened.PlanNum);
        // The plan has another carrier since: its version says so.
        if (data.Plan.CarrierNum !== edit.Plan.CarrierNum) return null;
        now = carrierOf(data.Carrier);
      }
      if (isSame(now, was) || isSame(now, draft.Carrier)) return null;
      const over = (one: Draft): Draft => ({ ...one, Carrier: typedOver(one.Carrier, was, now) });
      setState((all) => ({
        ...all,
        draft: over(all.draft),
        ...(picked
          ? { picked: now }
          : {
              stored: { ...all.stored, data: { ...all.stored.data, Carrier: { ...all.stored.data.Carrier, ...now } } },
              start: { ...all.start, Carrier: now },
            }),
      }));
      return changedBy(clashes(draft.Carrier, was, now));
    } catch (error) {
      return faultText(error);
    }
  };

  /** What a screen has to be told: `null` when it is saved, else why not; an empty text when somebody answered No. */
  const saveIt = async (): Promise<{ saved: Schemas["InsPlanEditSaved"] | null; fault: string | null }> => {
    const not = (text: string | null) => {
      setFault(text);
      return { saved: null, fault: text };
    };
    const missing = faultOf(draft, opened, edit.InsSub != null, wrong.size > 0, lists.FeeScheds);
    if (missing) return not(missing);
    const body = bodyOf(draft, drafted(edit), opened, {
      InsSubNum: beside.InsSubNum,
      isPicked,
      isBlank,
      // Nobody else was on it: whoever came since isn't changed without a word.
      ForAll: forAll && edit.OtherSubscriptionCount > 0,
      picked,
    });
    if (!body) return { saved: null, fault: null };
    if (body.Carrier && !(isBlank && !picked)) {
      const meanwhile = await carrierMeanwhile();
      if (meanwhile !== null) return not(meanwhile);
    }
    const { saved } = await saveAsking((Answers) =>
      save.save({ Body: { ...body, Answers } }, { etag: stored.etag, screens: familyScreen() }),
    );
    if (saved.ok) {
      setFault(null);
      // The save answers with the plan itself, not with the page's read: that is read again. After a plan of their own the page goes there.
      const isSamePlan = saved.data.Edit.Plan.PlanNum === read.data.Plan.PlanNum;
      void memory.invalidateQueries({
        queryKey: ["getInsPlanEdit"],
        refetchType: isSamePlan ? "active" : "none",
      });
      const after = drafted(saved.data.Edit);
      const stored = { data: saved.data.Edit, etag: saved.etag };
      // What was typed since the save was sent isn't in it, and stays.
      setState((now) => ({
        stored,
        start: after,
        draft: mergeOf(now.draft, draft, after),
        isPicked: false,
        isBlank: false,
        picked: null,
      }));
      return { saved: saved.data, fault: null };
    }
    if (isCancelled(saved.error)) return not(null);
    if (mayHaveGone(saved.error)) noteDoubt(beside.PatPlanNum);
    if (!isChanged(saved.error)) return not(faultText(saved.error));
    try {
      const newer = await readAnew(opened.PlanNum);
      // With the newer version a save would move it back here.
      if (newer.data.InsSub?.PlanNum !== edit.InsSub?.PlanNum) return not(movedText);
      const was = drafted(edit);
      const now = drafted(newer.data);
      setState((all) => ({ ...all, stored: newer, start: now, draft: mergeOf(all.draft, was, now) }));
      return not(changedBy(clashesOf(draft, was, now)));
    } catch (error) {
      return not(faultText(error));
    }
  };

  return {
    edit,
    opened,
    draft,
    lists,
    change,
    isUnsaved,
    isPicked,
    isBlank,
    forAll,
    setForAll,
    /** A save that changes the plan for others too: their estimates are made anew, which can take minutes. */
    isForMany: save.isSaving && forAll && edit.OtherSubscriptionCount > 0,
    fault,
    setFault,
    isSaving: save.isSaving,
    save: saveIt,
    /** A field that can't be read keeps the save back. */
    note: (name: string, text: string | null) => {
      setWrong((all) => new Set([...[...all].filter((one) => one !== name), ...(text === null ? [] : [name])]));
    },
    pickCarrier: (carrier: ListRows["Carriers"]) => {
      setFault(null);
      setState((now) => ({ ...now, draft: pickCarrier(now.draft, carrier), picked: carrierOf(carrier) }));
    },
    /** Another plan of the practice's list: who is covered, and by which ID, stays as it was typed. */
    pickPlan: async (PlanNum: number): Promise<string | null> => {
      try {
        const other = await readAnew(PlanNum);
        setState((now) => {
          const next = drafted(other.data);
          const { Sub, Pat, DateEligibilityVerified } = now.draft;
          const draft = { ...next, Sub, Pat, DateEligibilityVerified };
          return { stored: other, start: next, draft, isPicked: true, isBlank: false, picked: null };
        });
        setWrong(new Set());
        setFault(null);
        return null;
      } catch (error) {
        return faultText(error);
      }
    },
    /** The plan begins anew, as an empty one. It is always the subscription's own. */
    startOver: () => {
      setWrong(new Set());
      setFault(null);
      setState((now) => {
        const own = now.isPicked ? read : now.stored;
        const { Sub, Pat, DateEligibilityVerified } = now.draft;
        return {
          stored: own,
          start: drafted(own.data),
          // The filing code stays that of the plan that was shown.
          draft: { ...blankOf(now.draft), Sub, Pat, DateEligibilityVerified },
          isPicked: false,
          isBlank: true,
          picked: null,
        };
      });
    },
  };
}

export type PlanForm = ReturnType<typeof usePlan>;
