// SPDX-License-Identifier: AGPL-3.0-or-later
// Graphs on paper: a whole tab as it is arranged, or one over the width of the sheet.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Day } from "../../../ui/dates";
import { Chart } from "./Chart";
import { LegendOf, type Names, useDrawn } from "./GraphCard";
import styles from "./PaperGraphs.module.css";
import type { ReportName } from "./series";
import type { Graph } from "./settings";
import type { Rows } from "./useRows";

export interface OnPaper {
  title: string;
  columns: number;
  graphs: readonly { graph: Graph; row: number; column: number; off?: ReadonlySet<number | "others"> }[];
}
/** The room of a sheet of paper that lies, in points of the screen. */
const room = 930;
const none: ReadonlySet<number | "others"> = new Set();

/** Prints by the browser. The graphs name no patient, so there is no line in the audit trail, as in the Windows app. */
export function usePrintGraphs(rest: Omit<Parameters<typeof PaperGraphs>[0], "what">) {
  const [what, setWhat] = useState<OnPaper | null>(null);
  useEffect(() => {
    if (!what) return;
    const done = () => setWhat(null);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [what]);
  return { print: setWhat, paper: what && <PaperGraphs what={what} {...rest} /> };
}

function PaperGraphs({
  what: { title, columns, graphs },
  practice,
  rows,
  today,
  names,
  aboutOf,
}: {
  what: OnPaper;
  practice: string;
  rows: ReadonlyMap<ReportName, Rows>;
  today: Day;
  names: Names;
  aboutOf: (graph: Graph) => string;
}) {
  return createPortal(
    <div className={styles.paper} data-paper="">
      <h1>{title}</h1>
      <p>{practice}</p>
      <div className={styles.grid} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {graphs.map(({ graph, row, column, off = none }) => (
          <section key={`${row} ${column}`} style={{ gridRow: row + 1, gridColumn: column + 1 }}>
            <h2>{graph.title}</h2>
            <p>{aboutOf(graph)}</p>
            <One graph={graph} rows={rows} today={today} names={names} off={off} width={room / columns - 16} />
          </section>
        ))}
      </div>
    </div>,
    document.body,
  );
}

function One({
  graph,
  rows,
  today,
  names,
  off,
  width,
}: {
  graph: Graph;
  rows: ReadonlyMap<ReportName, Rows>;
  today: Day;
  names: Names;
  off: ReadonlySet<number | "others">;
  width: number;
}) {
  const { drawn } = useDrawn(graph, rows, today, names, off);
  const colorOf = names.colorOf(graph);
  return (
    <>
      <Chart
        name={graph.title}
        drawn={drawn}
        form={graph.form}
        values={graph.values}
        colorOf={colorOf}
        width={Math.max(width, 160)}
      />
      {drawn.series.length > 1 && <LegendOf drawn={drawn} colorOf={colorOf} />}
    </>
  );
}
