// SPDX-License-Identifier: AGPL-3.0-or-later
// Routing Slips: the visits of a day, and for each of them a slip on paper by the practice's own layout, or by the one that everybody has.
import { useMemo, useState } from "react";
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import type { Filled } from "../../app/sheets/drawing";
import { NotPrinted, usePrintSheets } from "../../app/sheets/usePrintSheets";
import type { Column } from "../../ui/grid/arrange";
import type { Run } from "./run";
import { columnsOf, type Line, linesOf } from "./table";
import type { Work } from "./work";

/** As many as the API fills at a time. */
const most = 200;

function numbersOf(run: Run | undefined, key: string): readonly number[] {
  const [table] = run?.Tables ?? [];
  const at = table?.Columns.findIndex(({ Key }) => Key === key) ?? -1;
  return at < 0 ? [] : (table?.Rows ?? []).map((row) => row[at]).filter((one) => typeof one === "number");
}

/** The practice's first own one by name, as in the Windows app. */
export function layoutOf(
  defs: readonly { SheetDefNum: number; SheetType: Schemas["SheetTypeEnum"]; Description: string }[],
): { SheetDefNum: number } | { BuiltIn: "RoutingSlip" } {
  const [first] = defs
    .filter(({ SheetType }) => SheetType === "RoutingSlip")
    .toSorted(
      (one, other) => one.Description.localeCompare(other.Description, "en-US") || one.SheetDefNum - other.SheetDefNum,
    );
  return first ? { SheetDefNum: first.SheetDefNum } : { BuiltIn: "RoutingSlip" };
}

export const routingSlips: Work = {
  useSheets: ({ run }, { Report }, names) => {
    const people = useMemo(
      () => [...new Set(numbersOf(run, "PatNum"))].slice(0, 500).map((Num) => ({ Kind: "Patient" as const, Num })),
      [run],
    );
    const found = useApi(
      "getRecordNames",
      { Body: { Records: people } },
      { isOn: people.length > 0, keepsLast: true, old: { types: ["patient.*"] } },
    ).data?.data.References;
    return useMemo(() => {
      const byNum = new Map(found?.map(({ Num, Name }) => [Num, Name]));
      return (run?.Tables ?? []).map((table) => {
        const at = table.Columns.findIndex(({ Key }) => Key === "PatNum");
        const nameOf = (line: Line) => byNum.get(Number(line.cells[at])) ?? `#${line.cells[at]}`;
        return {
          title: "Routing Slips",
          columns: columnsOf(Report, table, names).map(
            (column): Column<Line> =>
              column.id === "PatNum"
                ? { ...column, head: "Patient", width: 160, grow: 1, align: "left", text: nameOf, sortBy: nameOf }
                : column,
          ),
          lines: linesOf(table, names),
        };
      });
    }, [run, found, names, Report]);
  },
  usePrinting: ({ run }) => {
    const { lists } = useLists("SheetDefs");
    const { put, paper } = usePrintSheets();
    const { save } = useSave("logPrinting");
    const tell = useTell();
    const [isBusy, setBusy] = useState(false);
    const print = async () => {
      if (isBusy) return;
      setBusy(true);
      try {
        const AptNums = numbersOf(run, "AptNum");
        if (!lists) throw new NotPrinted("The practice's layouts aren't here yet. Try it again in a moment.");
        if (AptNums.length === 0) throw new NotPrinted("There are no routing slips to print.");
        const layout = layoutOf(lists.SheetDefs);
        const sheets: Filled[] = [];
        let gone = 0;
        for (let from = 0; from < AptNums.length; from += most) {
          const { data } = await ask("fillSheets", {
            Body: { ...layout, AptNums: AptNums.slice(from, from + most) },
          });
          sheets.push(...data.Sheets);
          gone += data.LeftOut.length;
        }
        if (sheets.length === 0) throw new NotPrinted("There are no routing slips to print.");
        const noted = await save({
          Body: {
            Kind: "SheetBatch",
            Action: "Previewed",
            ...("SheetDefNum" in layout ? layout : { Name: "Routing Slip" }),
          },
        });
        if (!noted.ok) throw noted.error;
        await put(sheets);
        if (gone > 0)
          tell({
            kind: "warning",
            text: `${gone === 1 ? "1 appointment is" : `${gone} appointments are`} gone in the meantime and had no slip.`,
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
    return { print: () => void print(), paper };
  },
};
