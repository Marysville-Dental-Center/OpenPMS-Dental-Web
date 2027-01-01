// SPDX-License-Identifier: AGPL-3.0-or-later
// The labels with the addresses of the marked claims' carriers, one for each claim (FormClaimsSend:723, LabelSingle:138).
import { type ReactNode, useState } from "react";
import { ask } from "../../../api/client";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import type { Filled } from "../../../app/sheets/drawing";
import { NotPrinted, usePrintSheets } from "../../../app/sheets/usePrintSheets";
import { wordsFor } from "../parts";
import type { Claim } from "./waiting";

/** As many as the API fills at a time. */
const most = 200;
const gone = "The insurance company of the selected claims no longer exists.";

export function useCarrierLabels(): {
  print: (claims: readonly Claim[]) => Promise<void>;
  isPrinting: boolean;
  paper: ReactNode;
} {
  const { lists } = useLists("SheetDefs");
  const { put, paper } = usePrintSheets();
  const { save } = useSave("logPrinting");
  const tell = useTell();
  const [isPrinting, setPrinting] = useState(false);
  const print = async (claims: readonly Claim[]) => {
    setPrinting(true);
    try {
      if (!lists) throw new NotPrinted("The practice's layouts aren't here yet. Try it again in a moment.");
      const wanted = claims.flatMap(({ CarrierNum }) => (CarrierNum ? [CarrierNum] : []));
      if (wanted.length === 0) throw new NotPrinted(gone);
      const [own] = lists.SheetDefs.filter(({ SheetType }) => SheetType === "LabelCarrier").toSorted((one, other) =>
        one.Description.localeCompare(other.Description, "en-US"),
      );
      const layout = own ? { SheetDefNum: own.SheetDefNum } : { BuiltIn: "LabelCarrier" as const };
      const each = [...new Set(wanted)];
      const filled = new Map<number, Filled>();
      for (let from = 0; from < each.length; from += most) {
        const Body = { ...layout, CarrierNums: each.slice(from, from + most) };
        for (const sheet of (await ask("fillSheets", { Body })).data.Sheets) filled.set(sheet.RecordNum, sheet);
      }
      const sheets = wanted.flatMap((carrier) => filled.get(carrier) ?? []);
      if (sheets.length === 0) throw new NotPrinted(gone);
      const noted = await save({
        Body: {
          Kind: "SheetBatch",
          Action: "Previewed",
          ...(own ? { SheetDefNum: own.SheetDefNum } : { Name: "Label Carrier" }),
        },
      });
      if (!noted.ok) throw noted.error;
      await put(sheets);
      const left = claims.length - sheets.length;
      if (left > 0)
        tell({
          kind: "warning",
          text: `${left === 1 ? "1 claim has" : `${left} claims have`} no label: there is no carrier to print a label for.`,
        });
    } catch (error) {
      tell({ kind: "danger", text: `Not printed. ${error instanceof NotPrinted ? error.message : wordsFor(error)}` });
    } finally {
      setPrinting(false);
    }
  };
  return { print, isPrinting, paper };
}
