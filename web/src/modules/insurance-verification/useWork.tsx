// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done with the rows: verify, assign, set a status. Every save brings the list as it is afterwards.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { Operations } from "../../api/types";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { isInDoubt, screensNow, useSave } from "../../app/saving";
import { useAsk } from "../../ui/Dialog";
import type { Filter } from "./filter";
import { dueOf, numbersOf, patientOf, type Row } from "./rows";

export type What = "eligibility" | "benefits" | "both";
const words: Readonly<Record<What, string>> = {
  eligibility: "patient eligibility",
  benefits: "insurance benefits",
  both: "patient eligibility and insurance benefits",
};
type Change = Omit<Operations["assignInsVerifies"]["Body"], "InsVerifyNums">;

/** The most rows that one save takes. */
export const most = 2000;

const textOf = (error: unknown): string => {
  if (isInDoubt(error))
    return "The answer was lost, so it may have been saved. The list is read again and shows what is there.";
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
};

export function useWork(filter: Filter, usual: Filter["days"]) {
  const memory = useQueryClient();
  const ask = useAsk();
  const tell = useTell();
  const verifying = useSave("verifyInsVerify");
  const assigning = useSave("assignInsVerifies", {
    record: "the change",
    words: { done: "saved", again: "Save again" },
  });
  const reread = useCallback(() => void memory.invalidateQueries({ queryKey: ["listInsVerifyWorklist"] }), [memory]);

  /** Two verifications are two saves. When the second fails, the row that is left says what is still to do. */
  const verify = async (row: Row, what: What) => {
    const due = dueOf(row);
    const isSure = await ask({
      title: `Are you sure you want to verify the selected ${words[what]}?`,
      text: `${patientOf(row)}, ${row.CarrierName ?? ""}. Who it is assigned to, the status and the note go into the history.`,
      yes: "Verified",
    });
    if (!isSure) return;
    const filing = row.IsMedicaid ? "Medicaid" : "Standard";
    const [days, set] = [filter.days[filing], usual[filing]];
    const todo = (["eligibility", "benefits"] as const).filter((one) => what === "both" || what === one);
    for (const [at, one] of todo.entries()) {
      const InsVerifyNum = due[one]?.InsVerifyNum;
      if (!InsVerifyNum) continue;
      const saved = await verifying.save(
        {
          Path: { InsVerifyNum },
          Body: {
            AptNum: row.AptNum,
            ...(days.max !== set.max && { AppointmentScheduledDays: days.max }),
            ...(days.enrollment !== set.enrollment && { PatientEnrollmentDays: days.enrollment }),
            ...(days.benefits !== set.benefits && { BenefitEligibilityDays: days.benefits }),
          },
        },
        at === todo.length - 1 ? { screens: screensNow(memory, ["listInsVerifyWorklist"]) } : {},
      );
      if (!saved.ok) {
        reread();
        const done = at > 0 ? `The ${words.eligibility} is verified, the ${words.benefits} isn't. ` : "";
        tell({ kind: "danger", text: done + textOf(saved.error) });
        return;
      }
    }
    void memory.invalidateQueries({ queryKey: ["listInsVerifyHists"] });
    tell({ kind: "done", text: `Verified: ${words[what]}` });
  };

  /** What isn't named stays as it is. The answer: what went wrong, or nothing. */
  const change = async (rows: readonly Row[], body: Change): Promise<string | undefined> => {
    const saved = await assigning.save(
      { Body: { InsVerifyNums: numbersOf(rows), ...body } },
      { screens: screensNow(memory, ["listInsVerifyWorklist"]) },
    );
    if (saved.ok) return undefined;
    reread();
    return textOf(saved.error);
  };
  const assign = async (rows: readonly Row[], UserNum: number, name: string) => {
    const count = rows.length === 1 ? "1 row" : `${rows.length} rows`;
    if (
      UserNum === 0 &&
      !(await ask({
        title: `Are you sure you want to unassign ${rows.length === 1 ? "the selected plan" : count}?`,
        text: "The status and the note stay.",
        yes: "Unassign",
      }))
    )
      return;
    const trouble = await change(rows, { UserNum });
    tell(
      trouble
        ? { kind: "danger", text: trouble }
        : { kind: "done", text: UserNum === 0 ? `Nobody has it now: ${count}` : `Assigned to ${name}: ${count}` },
    );
  };
  return { verify, change, assign, isSaving: verifying.isSaving || assigning.isSaving };
}
export type Work = ReturnType<typeof useWork>;
