// SPDX-License-Identifier: AGPL-3.0-or-later
// One graph in its card: the drawing or its numbers as a table, the legend, and what one can do with it.
import { type ReactNode, useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { asCsv, keep } from "../../../app/exports";
import { Card } from "../../../ui/Card";
import type { Day } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { Loading, Unread } from "../../../ui/States";
import { Chart, type ColorOf } from "./Chart";
import styles from "./GraphCard.module.css";
import { fullValue, partName } from "./scale";
import { type Drawn, drawn as draw, pointsOf, type ReportName, reportsOf, type Series } from "./series";
import type { Graph } from "./settings";
import type { Rows } from "./useRows";

export interface Names {
  provider: (number: number) => string;
  clinic: (number: number) => string;
  adjType: (number: number) => string;
  colorOf: (graph: Graph) => ColorOf;
}

type Off = number | "others";
const offOf = ({ number }: Pick<Series, "number">): Off => number ?? "others";

/** From the rows of its reports. */
export function useDrawn(
  graph: Graph,
  rows: ReadonlyMap<ReportName, Rows>,
  today: Day,
  names: Names,
  off: ReadonlySet<Off>,
) {
  const reports = reportsOf(graph);
  const some = reports.map((report) => rows.get(report));
  const tables = some.map((one) => one?.table);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the tables themselves are what it depends on
  const drawn = useMemo(
    () =>
      draw(
        graph,
        reports.flatMap((report, at) => {
          const table: Schemas["ReportTable"] | undefined = tables[at];
          return table ? pointsOf(graph, report, table) : [];
        }),
        today,
        names,
        off,
      ),
    [graph, today, names, off, ...tables],
  );
  return {
    drawn,
    fault: some.find((one) => one?.fault)?.fault,
    isReady: tables.every(Boolean),
    isLoading: some.some((one) => one?.isLoading),
  };
}

interface Line {
  day: Day;
  at: number;
}
function columnsOf({ series, by }: Drawn, graph: Graph): readonly Column<Line>[] {
  return [
    { id: "day", head: "Period", width: 120, text: ({ day }) => partName(day, by) },
    ...series.map(({ number, name, values }) => ({
      id: String(number ?? "all"),
      head: name,
      width: 100,
      align: "right" as const,
      text: ({ at }: Line) => fullValue(values[at] ?? 0, graph.values),
    })),
  ];
}

export function GraphCard({
  graph,
  rows,
  today,
  names,
  about,
  locked,
  entries = [],
  onRefresh,
  onPrint,
}: {
  graph: Graph;
  rows: ReadonlyMap<ReportName, Rows>;
  today: Day;
  names: Names;
  about: string;
  /** Why this person doesn't see it. */
  locked?: string | undefined;
  /** More in its menu, for who arranges the graphs. */
  entries?: MenuEntries;
  onRefresh: () => void;
  onPrint: (off: ReadonlySet<Off>) => void;
}) {
  const [isTable, setTable] = useState(false);
  const [off, setOff] = useState<ReadonlySet<Off>>(new Set());
  const { drawn, fault, isReady, isLoading } = useDrawn(graph, rows, today, names, off);
  const columns = columnsOf(drawn, graph);
  const lines = drawn.parts.map((day, at) => ({ day, at }));
  const colorOf = names.colorOf(graph);
  const notYet = isReady && !locked ? {} : { why: "There is nothing to show yet." };
  const framed = (content: ReactNode) => (
    <Card
      title={graph.title}
      actions={
        <MenuButton
          icon="more"
          iconOnly
          kind="subtle"
          entries={[
            { text: isTable ? "Show as a Graph" : "Show as a Table", ...notYet, onSelect: () => setTable(!isTable) },
            {
              text: "Export",
              ...notYet,
              onSelect: () => keep(`${graph.title}.csv`, asCsv([{ title: graph.title, columns, lines }]), "text/csv"),
            },
            { text: "Print", ...notYet, onSelect: () => onPrint(off) },
            { text: "Refresh", ...(locked && { why: locked }), onSelect: onRefresh },
            ...entries,
          ]}
        >
          {`What can be done with ${graph.title}`}
        </MenuButton>
      }
    >
      <p className={styles.about}>{about}</p>
      {content}
    </Card>
  );
  if (locked) return framed(<p className={styles.empty}>{locked}</p>);
  if (fault && !isReady) return framed(<Unread onRetry={onRefresh}>{fault}</Unread>);
  if (!isReady) return framed(<Loading>Loading the graph</Loading>);
  const isBeside = graph.legend === "left" && !isTable;
  return framed(
    <div className={isBeside ? styles.beside : styles.below} aria-busy={isLoading}>
      {drawn.series.length === 0 && drawn.hidden.length === 0 ? (
        <p className={styles.empty}>Nothing in this period.</p>
      ) : isTable ? (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard must be able to scroll it
        <section className={styles.table} tabIndex={0} aria-label={`${graph.title} as a table`}>
          <table>
            <thead>
              <tr>
                {columns.map(({ id, head }) => (
                  <th key={id} scope="col">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.day}>
                  {columns.map(({ id, text }) => (
                    <td key={id}>{text(line)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <Chart name={graph.title} drawn={drawn} form={graph.form} values={graph.values} colorOf={colorOf} />
      )}
      {graph.legend !== "none" && !isTable && (
        <LegendOf
          drawn={drawn}
          colorOf={colorOf}
          onSwitch={(one) =>
            setOff((before) => {
              const next = new Set(before);
              if (!next.delete(offOf(one))) next.add(offOf(one));
              return next;
            })
          }
        />
      )}
    </div>,
  );
}

/** A press on a name takes its series away, and another one brings it back. */
export function LegendOf({
  drawn: { series, hidden },
  colorOf,
  onSwitch,
}: {
  drawn: Drawn;
  colorOf: ColorOf;
  /** Left out on paper. */
  onSwitch?: (one: Series) => void;
}) {
  // All others together stand at the end, whatever their sum is.
  const all = [...series, ...(onSwitch ? hidden : [])].toSorted(
    (one, other) => Number(one.number === null) - Number(other.number === null) || other.sum - one.sum,
  );
  return (
    <ul className={styles.legend}>
      {all.map((one) => {
        const isOff = hidden.includes(one);
        const words = (
          <>
            <i style={{ background: isOff ? undefined : colorOf(one) }} />
            {one.name}
          </>
        );
        return (
          <li key={String(one.number ?? "all")}>
            {onSwitch && one.name !== "All" ? (
              <button type="button" aria-pressed={!isOff} onClick={() => onSwitch(one)}>
                {words}
              </button>
            ) : (
              <span>{words}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
