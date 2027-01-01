// SPDX-License-Identifier: AGPL-3.0-or-later
// The procedures of a plan by priority: each group begins with its priority, what it comes to, and its day or the button Schedule.
import { type ReactNode, type SyntheticEvent, useMemo } from "react";
import { Button } from "../../ui/Button";
import { token } from "../../ui/colors";
import type { Arrangement, Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { Mark, Status } from "../../ui/Mark";
import type { MenuEntries } from "../../ui/Menu";
import { type Cents, showMoney } from "../../ui/money";
import { type ColumnChoice, hasTotalRow, insurance, marksOf, type RowPart } from "./choices";
import { type Payer, paidFor } from "./estimate";
import type { PriorityGroup } from "./groups";
import type { MarkKind, PredetMark } from "./predetermination";
import type { Amounts, ProcedureRow } from "./rows";
import type { GroupSchedule } from "./scheduled";
import styles from "./TreatmentPlan.module.css";

interface HeadRow {
  isHead: true;
  key: Key;
  group: PriorityGroup;
  schedule: GroupSchedule | undefined;
}
type Row = HeadRow | (ProcedureRow & { isHead?: undefined });

const rowKey = (row: Row): Key => (row.isHead ? `head ${row.key}` : row.key);
const isHead = (row: Row): boolean => row.isHead === true;
const headLook = (row: Row) => (row.isHead ? { ground: token("--surface-subtle"), ink: token("--text") } : undefined);

const looks: Readonly<Record<MarkKind, "plain" | "accent" | "good" | "attention" | "danger">> = {
  wanted: "danger",
  onItsWay: "accent",
  sent: "plain",
  answered: "good",
  lapsed: "attention",
  inDoubt: "danger",
};

const counted = (rows: readonly unknown[]) => (rows.length === 1 ? "1 procedure" : `${rows.length} procedures`);
/** A button in a row is no click on the row. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

/** "EX001 · MO · Pri Deduct Applied: $50.00" */
export const factsOf = (row: ProcedureRow, parts: ReadonlySet<RowPart>): string =>
  [parts.has("Code") && row.code, parts.has("Surf") && row.area, ...row.facts.map((fact) => fact.trim()), row.limit]
    .filter(Boolean)
    .join(" · ");

/** The amounts by the name of their column, for a row and for a sum. */
const amounts: Readonly<Record<string, (row: Amounts) => Cents | null>> = {
  Fee: (row) => row.fee,
  Allowed: (row) => row.allowed,
  "Pri Ins": (row) => row.first,
  "Sec Ins": (row) => row.second,
  Discount: (row) => row.discount,
  Pat: (row) => row.patient,
  "Tax Est": (row) => row.tax,
  "Cat% UCR": (row) => row.standard,
};
const words: Readonly<Record<string, (row: ProcedureRow) => string>> = {
  Prognosis: (row) => row.prognosis,
  Dx: (row) => row.diagnosis,
  Abbr: (row) => row.abbreviation,
  Prov: (row) => row.provider,
  Clinic: (row) => row.clinic,
};

export interface ProceduresProps {
  groups: readonly PriorityGroup[];
  schedules: ReadonlyMap<string, GroupSchedule>;
  sum: Amounts;
  columns: readonly ColumnChoice[];
  parts: ReadonlySet<RowPart>;
  payer: Payer;
  hasSums: boolean;
  marks: ReadonlyMap<number, PredetMark>;
  dateOf: (row: ProcedureRow) => string;
  arrangement: Arrangement;
  onArrange: (arrangement: Arrangement) => void;
  selected: ReadonlySet<Key>;
  onSelect: (selected: ReadonlySet<Key>) => void;
  onOpen: (row: ProcedureRow) => void;
  menu: (rows: readonly ProcedureRow[]) => MenuEntries;
  actions: (rows: readonly ProcedureRow[]) => ReactNode;
  /** Nothing where it can't be done. */
  onSchedule: ((schedule: NonNullable<GroupSchedule["toSchedule"]>) => void) | undefined;
  onVisit: (AptNum: number) => void;
  empty: ReactNode;
}

export function Procedures(props: ProceduresProps) {
  const { groups, schedules, sum, columns, parts, payer, hasSums, marks, dateOf, onSchedule, onVisit } = props;
  const rows = useMemo(
    () =>
      groups.flatMap((group): Row[] => [
        { isHead: true, key: group.key, group, schedule: schedules.get(group.key) },
        ...group.rows,
      ]),
    [groups, schedules],
  );
  const shown = useMemo((): readonly Column<Row>[] => {
    const hasTotal = hasSums && hasTotalRow(columns) && rows.length > 0;
    const money = ({ id, title, isShown }: ColumnChoice): Column<Row> => {
      const paid = (row: Amounts) => paidFor(row, payer);
      const of = amounts[id];
      const amount = (row: Amounts) => (id === insurance ? paid(row).amount : (of?.(row) ?? null));
      const text = (row: Amounts) => showMoney(amount(row));
      return {
        id,
        head: title,
        width: Math.max(74, title.length * 8),
        align: "right",
        isExtra: !isShown,
        text: (row) => (row.isHead ? (hasSums ? text(row.group.sum) : "") : text(row)),
        sortBy: (row) => (row.isHead ? null : amount(row)),
        look: (row) => (id === "Pat" && !row.isHead ? { isBold: true } : undefined),
        hint: (row) => {
          if (row.isHead) return undefined;
          if (id === insurance) {
            if (amount(row) === null) return "It isn't billed to insurance.";
            return row.why || undefined;
          }
          return id === "Allowed" && row.allowed === null ? "It isn't billed to insurance." : undefined;
        },
        ...(hasTotal && { total: text(sum) }),
      };
    };
    const word = ({ id, title, isShown }: ColumnChoice): Column<Row> => ({
      id,
      head: title,
      width: 84,
      isExtra: !isShown,
      text: (row) => (row.isHead ? "" : id === "DateTP" ? dateOf(row) : (words[id]?.(row) ?? "")),
      ...(id === "DateTP" && { sortBy: (row: Row) => (row.isHead ? null : row.date) }),
    });
    return [
      ...(parts.has("Tth")
        ? [
            {
              id: "Tth",
              head: "Tth",
              width: 52,
              text: (row: Row) => (row.isHead ? "" : row.tooth),
              show: (row: Row) => !row.isHead && <span className={styles.tooth}>{row.tooth || "–"}</span>,
            },
          ]
        : []),
      {
        id: "Procedure",
        head: "Procedure",
        width: 190,
        grow: 1,
        isWrapped: true,
        text: (row) =>
          row.isHead
            ? row.group.title
            : [marks.get(row.ProcNum ?? 0)?.text, row.name, factsOf(row, parts)].filter(Boolean).join(", "),
        hint: (row) => (!row.isHead && row.why) || undefined,
        show: (row) =>
          row.isHead ? (
            <span className={styles.groupHead}>
              <Status color={row.group.color}>{row.group.title}</Status>
              <span className={styles.quiet}>{counted(row.group.rows)}</span>
              {/* biome-ignore lint/a11y/noStaticElementInteractions: it only keeps what its buttons hear from the list */}
              <span className={styles.visits} onClick={stop} onKeyDown={stop} onDoubleClick={stop} role="presentation">
                {row.schedule?.visits.map(({ AptNum, text }) => (
                  <Button key={AptNum} kind="subtle" icon="appointments" onPress={() => onVisit(AptNum)}>
                    {text}
                  </Button>
                ))}
                {onSchedule && row.schedule?.toSchedule && (
                  <Button onPress={() => row.schedule?.toSchedule && onSchedule(row.schedule.toSchedule)}>
                    Schedule
                    <span className="only-read"> {row.group.title}</span>
                  </Button>
                )}
              </span>
            </span>
          ) : (
            <Name row={row} parts={parts} mark={marks.get(row.ProcNum ?? 0)} />
          ),
      },
      ...columns.map((column) => (column.id in amounts || column.id === insurance ? money(column) : word(column))),
    ];
  }, [columns, parts, payer, hasSums, sum, rows.length, marks, dateOf, onSchedule, onVisit]);

  const own = (these: readonly Row[]) => these.filter((row) => !row.isHead) as ProcedureRow[];
  return (
    <div className={`${styles.list} ${rows.length === 0 ? styles.none : ""}`}>
      <Grid
        label="Procedures"
        rows={rows}
        columns={shown}
        rowKey={rowKey}
        isSum={isHead}
        rowLook={headLook}
        selection="many"
        selected={props.selected}
        onSelect={props.onSelect}
        onOpen={(row) => !row.isHead && props.onOpen(row)}
        menu={(these) => props.menu(own(these))}
        actions={(these) => props.actions(own(these))}
        arrangement={props.arrangement}
        onArrange={props.onArrange}
        empty={props.empty}
      />
    </div>
  );
}

/** The name with its marks, and below it what the columns Code, Surf and Description said besides. */
function Name({ row, parts, mark }: { row: ProcedureRow; parts: ReadonlySet<RowPart>; mark: PredetMark | undefined }) {
  const facts = factsOf(row, parts);
  return (
    <span className={styles.name}>
      <span>
        <strong>{row.name}</strong>
        {marksOf(row, parts).map(({ text, hint }) => (
          <abbr key={text} title={hint}>
            {text}
          </abbr>
        ))}
        {mark && (
          <span title={mark.hint}>
            <Mark kind={looks[mark.kind]}>{mark.text}</Mark>
          </span>
        )}
      </span>
      {facts && <span className={styles.quiet}>{facts}</span>}
    </span>
  );
}
