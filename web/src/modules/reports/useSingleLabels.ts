// SPDX-License-Identifier: AGPL-3.0-or-later
// A label for each patient on a label printer, one after the other (butLabelSingle of FormRpTreatmentFinder): name and address, as the
// patient's own mailing label has them.
import { useState } from "react";
import { ask } from "../../api/client";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import type { Filled } from "../../app/sheets/drawing";
import { NotPrinted, usePrintSheets } from "../../app/sheets/usePrintSheets";

/** What the API fills at once. */
const most = 200;

export function useSingleLabels() {
  const { put, paper } = usePrintSheets();
  const { save } = useSave("logPrinting");
  const tell = useTell();
  const [isBusy, setBusy] = useState(false);
  const print = async (PatNums: readonly number[]) => {
    if (isBusy) return;
    setBusy(true);
    try {
      const sheets: Filled[] = [];
      let gone = 0;
      for (let from = 0; from < PatNums.length; from += most) {
        const { data } = await ask("fillSheets", {
          Body: { BuiltIn: "LabelPatientMail", PatNums: PatNums.slice(from, from + most) },
        });
        sheets.push(...data.Sheets);
        gone += data.LeftOut.length;
      }
      if (sheets.length === 0) throw new NotPrinted("None of these patients is there any more.");
      const noted = await save({ Body: { Kind: "SheetBatch", Action: "Previewed", Name: "Label Patient Mail" } });
      if (!noted.ok) throw noted.error;
      await put(sheets);
      if (gone > 0)
        tell({
          kind: "warning",
          text: `${gone === 1 ? "1 patient is" : `${gone} patients are`} gone in the meantime and had no label.`,
        });
    } catch (error) {
      const { title, text } = troubleOf(error);
      tell({
        kind: "danger",
        text: `Not printed. ${error instanceof NotPrinted ? error.message : [title, text].filter(Boolean).join(" ")}`,
      });
    } finally {
      setBusy(false);
    }
  };
  return { print, paper, isBusy };
}
