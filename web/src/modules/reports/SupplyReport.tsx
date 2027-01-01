// SPDX-License-Identifier: AGPL-3.0-or-later
// Supply Usage: what was used of each supply in a period, less what was put back, and what it cost; or for each procedure code.
import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useAddress } from "../../app/address";
import { addDays, type Day, useToday } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Segments } from "../../ui/Segments";
import { ListReport, sheetOf } from "./ListReport";
import type { Names } from "./names";
import { PeriodRow } from "./PeriodRow";
import { type Range, rangeIn } from "./period";

type Row = Schemas["SupplyUsageReportRow"];

const title = "Supply Usage";
const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantity = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** As the old window began. */
export function lastMonth(today: Day): Range {
  const to = addDays(`${today.slice(0, 7)}-01`, -1);
  return { from: `${to.slice(0, 7)}-01`, to };
}

interface Usage {
  rows: readonly Row[];
  CostTotal: number;
}

/** All of it, page by page. */
async function readAll({ from, to }: Range, GroupBy: "Supply" | "ProcCode", signal: AbortSignal): Promise<Usage> {
  const rows: Row[] = [];
  for (;;) {
    const Query = { DateFrom: from, DateTo: to, GroupBy, Offset: rows.length, Limit: 1000 };
    const { Items, Next, CostTotal } = await api("getSupplyUsageReport", { Query }, { signal });
    rows.push(...Items);
    if (!Next || Items.length === 0) return { rows, CostTotal };
  }
}

const amounts = (total: number): readonly Column<Row>[] => [
  {
    id: "used",
    head: "Qty Used",
    width: 84,
    align: "right",
    text: ({ QtyUsed }) => quantity.format(QtyUsed),
    sortBy: ({ QtyUsed }) => QtyUsed,
  },
  {
    id: "cost",
    head: "Cost",
    width: 96,
    align: "right",
    text: ({ Cost }) => money.format(Cost),
    sortBy: ({ Cost }) => Cost,
    total: money.format(total),
  },
];
const bySupply: readonly Column<Row>[] = [
  { id: "catalog", head: "Catalog #", width: 100, text: ({ CatalogNumber }) => CatalogNumber, total: "Total cost" },
  { id: "supply", head: "Supply", width: 200, grow: 1, text: ({ Descript }) => Descript },
];
const byCode: readonly Column<Row>[] = [
  { id: "code", head: "Code", width: 92, text: ({ ProcCode }) => ProcCode ?? "", total: "Total cost" },
  { id: "procedure", head: "Procedure", width: 150, grow: 1, text: ({ CodeDescript }) => CodeDescript ?? "" },
  { id: "supply", head: "Supply", width: 170, grow: 1, text: ({ Descript }) => Descript },
  {
    id: "procs",
    head: "Procs",
    width: 64,
    align: "right",
    text: ({ CountProcs }) => String(CountProcs ?? ""),
    sortBy: ({ CountProcs }) => CountProcs ?? 0,
  },
];

export function SupplyReport({ names }: { names: Names }) {
  const today = useToday();
  const [address, setAddress] = useAddress();
  const range = rangeIn(address) ?? lastMonth(today);
  const { from, to } = range;
  const isByCode = address.by === "code";
  const [count, setCount] = useState(0);
  const [now, setNow] = useState<{ usage?: Usage; error?: unknown; isOld: boolean }>({ isOld: false });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `count` is the wish to read it once more
  useEffect(() => {
    const control = new AbortController();
    setNow(({ usage }) => ({ ...(usage && { usage }), isOld: true }));
    readAll({ from, to }, isByCode ? "ProcCode" : "Supply", control.signal).then(
      (usage) => !control.signal.aborted && setNow({ usage, isOld: false }),
      (error) => !control.signal.aborted && setNow({ error, isOld: false }),
    );
    return () => control.abort();
  }, [from, to, isByCode, count]);
  const { usage, error, isOld } = now;
  const sheet =
    usage &&
    sheetOf(
      title,
      usage.rows,
      ({ CodeNum, SupplyNum }) => `${CodeNum ?? ""}/${SupplyNum}`,
      // While the other kind is under way, the rows that are still there keep their own columns.
      [...(usage.rows[0]?.CodeNum || (isByCode && !isOld) ? byCode : bySupply), ...amounts(usage.CostTotal)],
    );
  return (
    <ListReport
      title={title}
      kind={{ Kind: "SupplyUsage" }}
      range={range}
      said={[isByCode ? "By procedure code" : "By item"]}
      names={names}
      sheet={sheet}
      isOld={isOld}
      error={error}
      refetch={() => setCount((before) => before + 1)}
      filters={
        <>
          <PeriodRow range={range} onChange={(next) => setAddress({ ...next }, { replace: true })} />
          <Segments
            label="By"
            value={isByCode ? "code" : "item"}
            segments={[
              { value: "item", text: "By item" },
              { value: "code", text: "By procedure code" },
            ]}
            onChange={(by) => setAddress({ by: by === "code" ? by : undefined }, { replace: true })}
          />
        </>
      }
    >
      {sheet && (
        <Grid
          label={title}
          rows={sheet.lines}
          columns={sheet.columns}
          rowKey={({ key }) => key}
          startsCompact
          empty="Nothing was used in this period."
        />
      )}
    </ListReport>
  );
}
