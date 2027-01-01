// SPDX-License-Identifier: AGPL-3.0-or-later
// PreAuthorization, and Ask again after an answer that has lapsed: which insurance is asked, then the preauthorization is made. It is looked at
// and sent from Send Claims.
import { useTell } from "../../app/notice";
import { useAsk, useChoose } from "../../ui/Dialog";
import type { ProcedureRow } from "./rows";
import { useReport, useRowSaves } from "./saves";

const waits = "The preauthorization waits in Send Claims. Look at it there and send it.";

export function usePreAuthorizing(PatNum: number) {
  const tell = useTell();
  const askFirst = useAsk();
  const choose = useChoose();
  const report = useReport();
  const { insurances, preAuthorize: make, isSaving } = useRowSaves(PatNum);
  const preAuthorize = async (rows: readonly Pick<ProcedureRow, "ProcNum" | "ownerNum">[]): Promise<void> => {
    const found = await insurances();
    if ("is" in found) return report(found);
    const { only, all } = found;
    if (all.length === 0)
      return tell({ kind: "info", text: "The patient has no insurance, so there is no payer to ask." });
    const what = rows.length === 1 ? "1 procedure" : `${rows.length} procedures`;
    const title = "PreAuthorization";
    let to = only;
    if (only) {
      const text = `Make a preauthorization of ${what} for ${only.carrier}?`;
      if (!(await askFirst({ title, text, yes: "Make it" }))) return;
    } else {
      const choices = all.map((one) => ({
        value: String(one.InsSubNum),
        label: [one.carrier, one.isMedical && "medical", !one.isOwn && "of the family"].filter(Boolean).join(", "),
      }));
      const chosen = await choose({ title, text: `Which insurance is asked about ${what}?`, choices });
      to = all.find((one) => String(one.InsSubNum) === chosen) ?? null;
    }
    if (!to) return;
    const done = await make(rows, to);
    if (done.is !== "done") report(done);
    // What the API said of it stands already, and isn't covered by this.
    else if (!done.data.hasWords) tell({ kind: "done", text: waits });
  };
  return { preAuthorize, isSaving };
}
