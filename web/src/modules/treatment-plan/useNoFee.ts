// SPDX-License-Identifier: AGPL-3.0-or-later
// A procedure without a fee would be shown to the patient as $0.00, who takes that for its price. So somebody is asked wherever a plan goes to the
// patient: saved, printed, sent, handed over and signed. Some procedures do cost nothing, so it is a question and no wall.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAsk } from "../../ui/Dialog";
import { noFeeQuestion, type ProcedureRow } from "./rows";

export type Does = "Save" | "Print" | "Email" | "Hand over" | "Sign";

/**
 * For which procedures somebody has said yes: of the one patient that one is at, until another one is asked about. By the procedures and not by the plan,
 * as Save TP makes another plan of the same ones.
 */
interface Accepted {
  PatNum: number;
  procedures: ReadonlySet<string>;
}
const memories = new WeakMap<QueryClient, Accepted>();
const keyOf = ({ ProcNum, key }: ProcedureRow) => (ProcNum ? `${ProcNum}` : `row ${key}`);

/** Whether these may go to the patient. */
export function useNoFee(PatNum: number): (rows: readonly ProcedureRow[], does: Does) => Promise<boolean> {
  const memory = useQueryClient();
  const ask = useAsk();
  return useCallback(
    async (rows, does) => {
      const before = memories.get(memory);
      const known = before?.PatNum === PatNum ? before.procedures : new Set<string>();
      const open = rows.filter((row) => row.fee === 0 && !known.has(keyOf(row)));
      const text = noFeeQuestion(open, does);
      if (text === null) return true;
      const isYes = await ask({ title: "No fee", text, yes: `${does} anyway`, no: "Go back", isCareful: true });
      if (isYes) memories.set(memory, { PatNum, procedures: new Set([...known, ...open.map(keyOf)]) });
      return isYes;
    },
    [memory, ask, PatNum],
  );
}
