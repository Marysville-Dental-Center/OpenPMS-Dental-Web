// SPDX-License-Identifier: AGPL-3.0-or-later
// The columns of the procedures as the grid wants them.
import { shortDate } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Icon } from "../../ui/Icon";
import { type Cents, showMoney } from "../../ui/money";
import type { Field } from "./lists";
import type { Amounts, ProcedureRow, ShownRow } from "./rows";
import styles from "./TreatmentPlan.module.css";

type Amount = keyof Amounts;

const amounts: Readonly<Record<string, Amount>> = {
  Fee: "fee",
  Allowed: "allowed",
  "Pri Ins": "first",
  "Sec Ins": "second",
  DPlan: "first",
  Discount: "discount",
  Pat: "patient",
  "Tax Est": "tax",
  "Cat% UCR": "standard",
};

const texts: Readonly<Record<string, (row: ProcedureRow) => string>> = {
  Done: (row) => (row.isDone ? "X" : ""),
  Tth: (row) => row.tooth,
  Surf: (row) => row.area,
  Code: (row) => row.code,
  Sub: (row) => (row.isSubstituted ? "X" : ""),
  Prognosis: (row) => row.prognosis,
  Dx: (row) => row.diagnosis,
  Abbr: (row) => row.abbreviation,
  Prov: (row) => row.provider,
  DateTP: (row) => shortDate(row.date),
  Clinic: (row) => row.clinic,
  Appt: (row) => row.appointment,
};

const centered = new Set(["Done", "Sub", "Appt"]);
/** What stands before the name of a procedure that wants a preauthorization. */
const marks = { needed: "[PreAuth]", onItsWay: "[PreAuth on its way]" } as const;

/** X: it isn't billed to insurance. */
const amountText = (amount: Cents | null) => (amount === null ? "X" : showMoney(amount));

/** What an X in a column says, for when the column has no room. */
const meanings: Readonly<Record<string, string>> = {
  Done: "Done: the procedure is complete.",
  Sub: "Sub: one of the patient's plans pays another code for this one.",
};

/** What the columns say of this row that are away. */
const unseen = (row: ProcedureRow, away: readonly string[]): readonly string[] =>
  away.filter((name) => texts[name]?.(row)).map((name) => meanings[name] ?? name);

function Name({ row, text, away }: { row: ProcedureRow; text: string; away: readonly string[] }) {
  const more = unseen(row, away);
  return (
    <>
      {row.preAuth && <span className={styles[row.preAuth]}>{marks[row.preAuth]} </span>}
      {text}
      {more.length > 0 && <span className="only-read"> ({more.join(" ")})</span>}
    </>
  );
}

/** Room for an amount in bold letters, in pixels at the usual text size. An amount that is cut off would be read as another one. */
const roomFor = (text: string) => Math.ceil((text.length - (text.match(/[.,]/g)?.length ?? 0) / 2) * 7.5 + 12);

export interface Shows {
  /** The name of a priority. */
  priority: (row: ProcedureRow) => string;
  /** The largest amounts that can be in the list: nothing is larger than the sum of all. */
  largest: Amounts;
  /** The sums at the foot; null: the box Totals is off. */
  total: Amounts | null;
  /** Columns that have no room now (room.ts). What they say of a row stands with its description, and they come back by themselves. */
  away: readonly string[];
}

export function columnsOf(
  fields: readonly Field[],
  { priority, largest, total, away }: Shows,
): readonly Column<ShownRow>[] {
  // The mark stands before the description, or before the code where there is no description.
  const markedName = fields.some((field) => field.name === "Description") ? "Description" : "Code";
  return fields.map(({ name, title, width }): Column<ShownRow> => {
    const shared = { id: name, head: title, width };
    const amount = amounts[name];
    if (amount)
      return {
        ...shared,
        width: Math.max(width, roomFor(amountText(largest[amount]))),
        align: "right",
        text: (row) => amountText(row[amount]),
        sortBy: (row) => row[amount],
        ...(total && { total: amountText(total[amount]) }),
      };
    const plain = (row: ShownRow) => {
      if (row.isSum) return name === "Description" ? "Subtotal" : "";
      if (name === "Priority") return priority(row);
      if (name === "Description") return row.description;
      return texts[name]?.(row) ?? "";
    };
    return {
      ...shared,
      ...(centered.has(name) && { align: "center" as const }),
      // It keeps its place among the others, and the menu of a head can show it all the same.
      ...(away.includes(name) && { isExtra: true }),
      text: (row) =>
        name === markedName && !row.isSum && row.preAuth ? `${marks[row.preAuth]} ${plain(row)}` : plain(row),
      ...(name === markedName && {
        show: (row: ShownRow) => (row.isSum ? plain(row) : <Name row={row} text={plain(row)} away={away} />),
        hint: (row: ShownRow) =>
          row.isSum ? undefined : [row.why, ...unseen(row, away)].filter(Boolean).join("\n") || undefined,
      }),
      ...(name === "Description" && {
        grow: 1,
        isWrapped: true,
        ...(total && { total: "Total" }),
      }),
      ...(name === "DateTP" && { sortBy: (row: ShownRow) => (row.isSum ? null : row.date) }),
      ...(name === "Tth" && { sortBy: (row: ShownRow) => (row.isSum ? null : Number(row.tooth) || row.tooth) }),
    };
  });
}

/** It opens the rest of a row for a finger. Keys open the row itself, with all there is. */
function Arrow({ isOpen, onPress }: { isOpen: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className={styles.arrow}
      aria-expanded={isOpen}
      aria-label="The other columns"
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onPress();
      }}
    >
      <Icon name={isOpen ? "up" : "down"} />
    </button>
  );
}

/**
 * For a tablet: priority, tooth, description and one amount. An arrow opens the other columns below the row. The amount is the patient's
 * part, or the fee when the boxes have taken that away.
 */
export function narrowColumns(
  columns: readonly Column<ShownRow>[],
  opened: ReadonlySet<ShownRow["key"]>,
  onOpen: (key: ShownRow["key"]) => void,
): { shown: readonly Column<ShownRow>[]; below: (row: ShownRow) => string | undefined } {
  const find = (name: string) => columns.find((column) => column.id === name);
  const amount = find("Pat") ?? find("Fee");
  const kept = [find("Priority"), find("Tth"), find("Description") ?? find("Code"), amount].filter(
    (column) => column !== undefined,
  );
  const shown = kept.map((column) =>
    column.id === "Priority"
      ? { ...column, width: 84 }
      : column.id === "Tth"
        ? {
            ...column,
            width: 64,
            text: (row: ShownRow) =>
              row.isSum ? "" : [row.tooth && `#${row.tooth}`, row.area].filter(Boolean).join(" "),
          }
        : column,
  );
  const others = columns.filter((column) => !kept.includes(column) && column.id !== "Surf");
  const arrow: Column<ShownRow> = {
    id: "more",
    head: "More",
    width: 48,
    align: "center",
    text: () => "",
    show: (row) => !row.isSum && <Arrow isOpen={opened.has(row.key)} onPress={() => onOpen(row.key)} />,
  };
  return {
    shown: [...shown, arrow],
    below: (row) => {
      if (row.isSum || !opened.has(row.key)) return undefined;
      const facts = others.map((column) => [column.head, column.text(row)]).filter(([, text]) => text);
      return facts.map((fact) => fact.join(" ")).join("  ·  ") || "Nothing more.";
    },
  };
}
