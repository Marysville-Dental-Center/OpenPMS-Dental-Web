// SPDX-License-Identifier: AGPL-3.0-or-later
// PreAuthorization, and Ask again after an answer that has lapsed: which insurance is asked, then the preauthorization is made and opens, as in the
// Windows app: there it is looked at and sent.
import { useRouter } from "@tanstack/react-router";
import { useTell } from "../../app/notice";
import { useAsk, useChoose } from "../../ui/Dialog";
import type { ProcedureRow } from "./rows";
import { useReport, useRowSaves } from "./saves";

const made = "The preauthorization is made. Look at it here and send it.";
/** More don't go on one in Canada. */
const mostInCanada = 7;

export function usePreAuthorizing(PatNum: number, { isCanada }: { isCanada: boolean }) {
  const { history } = useRouter();
  const tell = useTell();
  const askFirst = useAsk();
  const choose = useChoose();
  const report = useReport();
  const { insurances, preAuthorize: make, isSaving } = useRowSaves(PatNum);
  const preAuthorize = async (wanted: readonly Pick<ProcedureRow, "ProcNum" | "ownerNum">[]): Promise<void> => {
    const rows = isCanada ? firstOf(wanted, mostInCanada) : wanted;
    if (
      rows.length < wanted.length &&
      !(await askFirst({
        title: "PreAuthorization",
        text: "Only the first 7 procedures will be selected. You will need to create another preauth for the remaining procedures.",
        yes: "Go on",
      }))
    )
      return;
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
    else {
      // What the API said of it stands already, and isn't covered by this.
      if (!done.data.hasWords) tell({ kind: "done", text: made });
      if (done.data.ClaimNum) history.push(`/claims/${done.data.ClaimNum}`);
    }
  };
  return { preAuthorize, isSaving };
}

/** So many procedures, and the lab fees of those: they go with their procedure and don't count. */
export function firstOf<Row extends Pick<ProcedureRow, "ProcNum" | "ownerNum">>(
  rows: readonly Row[],
  most: number,
): readonly Row[] {
  const first = new Set(
    rows
      .filter((row) => !row.ownerNum)
      .slice(0, most)
      .map((row) => row.ProcNum),
  );
  return rows.filter((row) => first.has(row.ownerNum || row.ProcNum));
}
