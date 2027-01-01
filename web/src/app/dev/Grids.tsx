// SPDX-License-Identifier: AGPL-3.0-or-later
// The grid with 5,000 invented rows: /dev/grid of the development server.
import { useState } from "react";
import { shortDate } from "../../ui/dates";
import { CheckField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid, type RowLook } from "../../ui/grid/Grid";
import { showMoney } from "../../ui/money";
import styles from "./Gallery.module.css";
import { type Entry, entries } from "./invented";

const count = Number(new URLSearchParams(location.search).get("rows") ?? 5000);
const rows = entries(count);

const columns: readonly Column<Entry>[] = [
  {
    id: "date",
    head: "Date",
    width: 82,
    align: "right",
    text: (row) => shortDate(row.date),
    sortBy: (row) => row.date,
  },
  { id: "patient", head: "Patient", width: 130, text: (row) => row.patient },
  {
    id: "tooth",
    head: "Th",
    width: 32,
    align: "center",
    text: (row) => row.tooth,
    sortBy: (row) => Number(row.tooth) || null,
  },
  {
    id: "kind",
    head: "Type",
    width: 84,
    text: (row) => row.kind,
    look: (row) => (row.kind === "Claim" ? { ground: "#ffe9a8" } : undefined),
  },
  {
    id: "text",
    head: "Description",
    width: 160,
    grow: 1,
    text: (row) => row.text,
    total: `${rows.length.toLocaleString("en-US")} entries`,
  },
  { id: "provider", head: "Provider", width: 80, text: (row) => row.provider, isExtra: true },
  {
    id: "charge",
    head: "Charges",
    width: 76,
    align: "right",
    text: (row) => (row.charge ? showMoney(row.charge) : ""),
    sortBy: (row) => row.charge || null,
    total: "24,310.00",
  },
  {
    id: "credit",
    head: "Credits",
    width: 76,
    align: "right",
    text: (row) => (row.credit ? showMoney(row.credit) : ""),
    sortBy: (row) => row.credit || null,
    total: "24,224.00",
  },
  {
    id: "balance",
    head: "Balance",
    width: 90,
    align: "right",
    text: (row) => showMoney(row.balance),
    sortBy: (row) => row.balance,
    look: () => ({ isBold: true }),
    total: "86.00",
  },
];

const looks: Record<string, RowLook> = {
  Payment: { ink: "#0f6b0f" },
  Adjustment: { ground: "#e3f0ff" },
  Crown: { ground: "#ffd9d2" },
  Exam: { ground: "#4b2a63" },
};
const rowLook = (row: Entry) => looks[row.kind];
const rowKey = (row: Entry) => row.id;
const note = (row: Entry) => row.note;
const details = (row: Entry) =>
  row.kind === "Claim" ? () => <p>Made-up procedures of this claim, with what the insurance pays.</p> : undefined;

export function Grids() {
  const [opened, setOpened] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string | number>>(new Set());
  const [hasNotes, setNotes] = useState(false);
  return (
    <main className={styles.list}>
      <h1>A list of {rows.length.toLocaleString("en-US")} rows</h1>
      <div className={styles.row}>
        <CheckField label="Notes below the rows" checked={hasNotes} onChange={setNotes} />
        <output>
          {selected.size} selected{opened && `, opened ${opened}`}
        </output>
      </div>
      <Grid
        label="Account"
        rows={rows}
        columns={columns}
        rowKey={rowKey}
        rowLook={rowLook}
        {...(hasNotes && { note })}
        details={details}
        keepsOrder
        selection="many"
        selected={selected}
        onSelect={setSelected}
        onOpen={(row) => setOpened(String(row.id))}
        menu={(chosen) => [
          { text: "Add Adjustment", onSelect: () => {} },
          { text: "Refund", onSelect: () => {}, needs: "Payment Edit" },
          { text: `Delete ${chosen.length}`, onSelect: () => {}, icon: "delete", isDanger: true },
        ]}
      />
    </main>
  );
}
