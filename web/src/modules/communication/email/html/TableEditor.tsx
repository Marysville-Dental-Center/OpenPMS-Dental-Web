// SPDX-License-Identifier: AGPL-3.0-or-later
// One table of a formatted e-mail (FormMarkupTableEdit, "Edit Table"). Headings and widths stand in the table itself.
import { type ClipboardEvent, useState } from "react";
import { Button } from "../../../../ui/Button";
import { useAsk } from "../../../../ui/Dialog";
import { NoteField } from "../../../../ui/Field";
import { Section } from "../../../../ui/Panel";
import styles from "../email.module.css";
import * as tables from "./table";

export function TableEditor({
  markup,
  isNew,
  onSave,
  onDelete,
  onClose,
}: {
  markup: string;
  isNew: boolean;
  onSave: (markup: string) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const [read] = useState(() => tables.readTable(markup));
  const [table, setTable] = useState(typeof read === "string" ? tables.newTable : read);
  /** The markup, while one writes that. */
  const [byHand, setByHand] = useState(typeof read === "string" ? markup : null);
  const [fault, setFault] = useState(typeof read === "string" ? read : null);
  const [at, setAt] = useState<tables.Place | null>(null);

  const row = at && at.row >= 0 ? at.row : null;
  const column = at?.column ?? null;
  const noColumn = column === null ? "Please select a column first." : undefined;
  const noRow = row === null ? "Please select a row first." : undefined;
  const lastColumn = table.columns.length - 1;
  const lastRow = table.rows.length - 1;
  const change = (next: tables.Table, place: tables.Place | null = at) => {
    setFault(null);
    setTable(next);
    setAt(place);
  };
  const toColumn = (to: number) => {
    if (at) change(tables.swapColumns(table, at.column, to), { ...at, column: to });
  };
  const toRow = (to: number) => {
    if (at) change(tables.swapRows(table, at.row, to), { ...at, row: to });
  };

  const paste = async (event: ClipboardEvent, place: tables.Place) => {
    const text = event.clipboardData.getData("text/plain");
    // A word or a line goes where the cursor is.
    if (place.row < 0 || !/[\t\n]/.test(text.trimEnd())) return;
    event.preventDefault();
    const next = tables.pasted(table, place, text);
    if (next.missing > 0) return setFault(`Additional columns required to paste: ${next.missing}`);
    if (
      next.overwrites &&
      !(await ask({
        title: "Overwrite existing content?",
        text: "Would you like to continue and overwrite existing content?",
        yes: "Overwrite",
      }))
    )
      return;
    change(next.table, place);
  };

  const fromHand = (): tables.Table | null => {
    if (byHand === null) return table;
    const next = tables.readTable(byHand);
    if (typeof next === "string") {
      setFault(next);
      return null;
    }
    change(next, null);
    return next;
  };
  const save = () => {
    const now = fromHand();
    if (!now) return;
    const wrong = tables.tableFault(now);
    if (wrong) return setFault(wrong);
    onSave(tables.writeTable(now));
  };
  const close = async () => {
    const isChanged = byHand === null ? tables.writeTable(table) !== markup : byHand !== markup;
    if (
      !isChanged ||
      (await ask({
        title: "Leave the table without saving?",
        text: "Its changes are lost.",
        yes: "Leave",
        isDanger: true,
      }))
    )
      onClose();
  };
  const remove = async () => {
    if (
      await ask({
        title: "Delete this entire table?",
        text: "It is taken out of the message.",
        yes: "Delete",
        isDanger: true,
      })
    )
      onDelete();
  };

  const cell = (place: tables.Place, value: string, label: string) => (
    <textarea
      className={styles.cell}
      aria-label={label}
      rows={1}
      value={value}
      data-selected={(at?.row === place.row && at.column === place.column) || undefined}
      onFocus={() => setAt(place)}
      onPaste={(event) => void paste(event, place)}
      onChange={(event) => change(tables.typed(table, place, event.target.value), place)}
    />
  );

  return (
    <Section title="Edit Table">
      <div className={styles.part}>
        {byHand !== null ? (
          <NoteField
            label="Table Markup"
            rows={10}
            value={byHand}
            onChange={(next) => {
              setFault(null);
              setByHand(next);
            }}
          />
        ) : (
          <>
            <div className={styles.row}>
              <Button
                icon="left"
                why={noColumn ?? (column === 0 ? "It is the first column." : undefined)}
                onPress={() => toColumn((column ?? 0) - 1)}
              >
                Column left
              </Button>
              <Button
                icon="right"
                why={noColumn ?? (column === lastColumn ? "It is the last column." : undefined)}
                onPress={() => toColumn((column ?? 0) + 1)}
              >
                Column right
              </Button>
              <Button icon="add" onPress={() => change(tables.addColumn(table, column ?? lastColumn))}>
                Add column
              </Button>
              <Button
                icon="delete"
                why={noColumn ?? (lastColumn === 0 ? "Cannot delete last column." : undefined)}
                onPress={() =>
                  at && change(tables.dropColumn(table, at.column), { ...at, column: Math.max(at.column - 1, 0) })
                }
              >
                Delete column
              </Button>
            </div>
            <div className={styles.row}>
              <Button
                icon="up"
                why={noRow ?? (row === 0 ? "It is the first row." : undefined)}
                onPress={() => toRow((row ?? 0) - 1)}
              >
                Row up
              </Button>
              <Button
                icon="down"
                why={noRow ?? (row === lastRow ? "It is the last row." : undefined)}
                onPress={() => toRow((row ?? 0) + 1)}
              >
                Row down
              </Button>
              <Button
                icon="add"
                onPress={() =>
                  change(tables.addRow(table, row ?? lastRow), { row: (row ?? lastRow) + 1, column: column ?? 0 })
                }
              >
                Add row
              </Button>
              <Button
                icon="delete"
                why={noRow ?? (lastRow === 0 ? "Cannot delete last row." : undefined)}
                onPress={() => at && change(tables.dropRow(table, at.row), { ...at, row: Math.max(at.row - 1, 0) })}
              >
                Delete row
              </Button>
            </div>
            <div className={styles.wide}>
              <table className={styles.cells}>
                <thead>
                  <tr>
                    {table.columns.map(({ name, width }, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: a column is its place
                      <th key={index} scope="col">
                        {cell({ row: -1, column: index }, name, `Heading of column ${index + 1}`)}
                        <input
                          className={styles.width}
                          aria-label={`Width of column ${index + 1}`}
                          inputMode="numeric"
                          value={width}
                          onFocus={() => setAt({ row: -1, column: index })}
                          onChange={({ target }) =>
                            change({
                              ...table,
                              columns: table.columns.map((one, c) =>
                                c === index ? { ...one, width: target.value } : one,
                              ),
                            })
                          }
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((cells, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: a row is its place
                    <tr key={index}>
                      {cells.map((value, c) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: as above
                        <td key={c}>{cell({ row: index, column: c }, value, `Column ${c + 1}, row ${index + 1}`)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.quiet}>
              The number below a heading is the column's width. Cells that were copied from another program go in from
              the cell where one pastes them.
            </p>
          </>
        )}
        {fault && (
          <p role="alert" className={styles.wrong}>
            {fault}
          </p>
        )}
        <div className={styles.row}>
          <Button kind="primary" onPress={save}>
            Save table
          </Button>
          <Button onPress={() => void close()}>Cancel</Button>
          <Button
            kind="subtle"
            onPress={() => {
              if (byHand === null) setByHand(tables.writeTable(table));
              else if (fromHand()) setByHand(null);
            }}
          >
            {byHand === null ? "Manually Edit" : "Show the cells"}
          </Button>
          <span className={styles.space} />
          {!isNew && (
            <Button kind="danger" onPress={() => void remove()}>
              Delete table
            </Button>
          )}
        </div>
      </div>
    </Section>
  );
}
