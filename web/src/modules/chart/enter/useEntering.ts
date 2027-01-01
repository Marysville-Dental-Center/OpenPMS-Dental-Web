// SPDX-License-Identifier: AGPL-3.0-or-later
// Enters treatment: one request for one click. What the API asks is asked in one panel, and nothing is entered before all of it is answered.
import { useCallback, useRef } from "react";
import type { Operations } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import { isInDoubt, useSave } from "../../../app/saving";
import type { Blocked } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import type { Lists } from "../lists";
import { counted, useChartSaves } from "../saves";
import { type Asking, askingOf } from "./asking";
import { type Common, canPick, type EnterBody, type EntryStatus, type Picked } from "./server";

/** What came of a request. */
export type Entered =
  /** `codes`: of what was entered as completed. */
  | { kind: "entered"; codes: readonly string[] }
  /** Something has to be answered first. */
  | { kind: "asked"; asking: Asking }
  | { kind: "not" };

export const notThere = "This needs a newer server of Open PMS. Until then, treatment is entered in the Windows app.";
export const completeIsOff =
  "Set the procedure complete by setting the appointment complete. Setup > Preferences > Chart can allow it here.";

/** The codes of procedures, for what happens by itself when they are completed. */
export const codesOf = (procedures: readonly { CodeNum?: number | null }[], lists: Lists): readonly string[] =>
  procedures.flatMap(({ CodeNum }) => lists.code(CodeNum)?.ProcCode ?? []);

/** Why nothing can be entered with this status and day, as far as it is known beforehand. The API decides. */
export function whyNotEnter(
  lists: Lists,
  missing: ReturnType<typeof useRights>["missing"],
  { status, day, today, isThere }: { status: EntryStatus; day: Day | null; today: Day; isThere: boolean },
): Blocked {
  if (!isThere) return { why: notThere };
  if (status !== "C") return {};
  if (!lists.isOn("AllowSettingProcsComplete")) return { why: completeIsOff };
  if ((day ?? today) > today && !lists.isOn("FutureTransDatesAllowed"))
    return { why: "Completed procedures can't be set for future dates." };
  return missing("ProcComplCreate", { day: day ?? today });
}

export function useEntering(PatNum: number, lists: Lists) {
  const { save, isSaving } = useSave("createProcedures");
  const { screens, refused, done } = useChartSaves();
  const { missing } = useRights();
  const ask = useAsk();
  const capabilities = useApi("getCapabilities", {}).data?.data;
  /** What was sent last, when no answer came. */
  const inDoubt = useRef<string | null>(null);
  const isThere = capabilities === undefined || canPick(capabilities.Parts ?? []);

  const send = useCallback(
    async (body: EnterBody, before?: Asking): Promise<Entered> => {
      const text = JSON.stringify(body);
      if (inDoubt.current === text) {
        // With the same key, so the API does it once. Who means another one enters it after that.
        const isAgain = await ask({
          title: "The same was sent before",
          text: "No answer came, so it may have been entered. Sent again, it is entered only if it wasn't.",
          yes: "Send it again",
          no: "Cancel",
        });
        if (!isAgain) return { kind: "not" };
      }
      const saved = await save(
        { Body: body as unknown as Operations["createProcedures"]["Body"] },
        { screens: screens() },
      );
      inDoubt.current = !saved.ok && isInDoubt(saved.error) ? text : null;
      if (saved.ok) {
        const { Items, Warnings } = saved.data;
        done(`Entered: ${counted(Items.length, "procedure")}.`, Warnings);
        const isCompleted = body.Common.ProcStatus === "C";
        return { kind: "entered", codes: isCompleted ? codesOf(Items, lists) : [] };
      }
      const asking = askingOf(saved.error, { picks: body.Picks, common: body.Common, before });
      if (asking) return { kind: "asked", asking };
      refused("Enter Treatment", saved.error);
      return { kind: "not" };
    },
    [ask, save, screens, done, refused, lists],
  );

  const base = useCallback(
    (Picks: readonly Picked[], Common: Common, TreatPlanNums: readonly number[]): EnterBody => ({
      PatNum,
      Source: "Chart",
      // Only what is planned goes on a plan.
      ...(Common.ProcStatus === "TP" && TreatPlanNums.length > 0 && { TreatPlanNums }),
      Picks,
      Common,
    }),
    [PatNum],
  );

  return {
    isSaving,
    isThere,
    whyNot: (status: EntryStatus, day: Day | null, today: Day) =>
      whyNotEnter(lists, missing, { status, day, today, isThere }),
    enter: (picks: readonly Picked[], common: Common, plans: readonly number[] = []) =>
      send(base(picks, common, plans)),
    /** The same again with what was answered. */
    enterAnswered: (asking: Asking, plans: readonly number[] = []) =>
      send({ ...base(asking.picks, asking.common, plans), Entries: asking.entries }, asking),
  };
}
