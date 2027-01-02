// SPDX-License-Identifier: AGPL-3.0-or-later
// The account by date of service, in place of the ledger. What one chooses here is chosen among the entries too, so the same can be done.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useRights } from "../../app/rights";
import {
  isBelowProcedure,
  isNoTransaction,
  type ServiceItem,
  type ServiceRow,
  serviceColumns,
  serviceLook,
  serviceRows,
} from "../../app/service-dates";
import { upright, useMedia } from "../../app/useMedia";
import { Button } from "../../ui/Button";
import { CheckField } from "../../ui/Field";
import type { Arrangement, Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { fitted } from "../../ui/grid/widths";
import styles from "./Account.module.css";
import { asMenu, attachmentRuns, entryActions } from "./actions";
import type { Entry } from "./entry-words";
import type { LedgerProps } from "./Ledger";
import { ledgerRows } from "./ledger-rows";
import { useOpening } from "./opening";
import { List, Part } from "./Part";
import { chargeRuns } from "./plans/useCharges";
import { entryRowsOf, folded, openingOfService } from "./service-dates";

const rowKey = (row: ServiceRow) => row.key;

export function ServiceDates({
  items,
  isFamily,
  entries,
  forward,
  hasOlder,
  isOther,
  lists,
  people,
  about,
  dates,
  onAdjust,
  onRefund,
  onServiceWindow,
  charges,
  hasDetails,
  onDetails,
  onLedger,
  onMarked,
}: Pick<
  LedgerProps,
  | "entries"
  | "forward"
  | "hasOlder"
  | "isOther"
  | "lists"
  | "people"
  | "about"
  | "dates"
  | "onAdjust"
  | "onRefund"
  | "onServiceWindow"
  | "charges"
> & {
  /** Nothing as long as the answer with them is on its way. */
  items: readonly ServiceItem[] | undefined;
  isFamily: boolean;
  hasDetails: boolean;
  onDetails: (has: boolean) => void;
  onLedger: () => void;
  /** What is selected, as the entries of the ledger that stand for it, for the actions of the page. Always the same function. */
  onMarked: (entries: readonly Entry[]) => void;
}) {
  const { missing } = useRights();
  const router = useRouter();
  const open = useOpening();
  const isNarrow = useMedia(upright);
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<ReadonlySet<Key>>(new Set());
  const [arrangement, setArrangement] = useState<Arrangement>({});

  const ledger = useMemo(() => ledgerRows(entries, { forward, hasOlder }), [entries, forward, hasOlder]);
  const rows = useMemo(() => folded(serviceRows(items ?? []), turned), [items, turned]);
  // What one doesn't see, in a folded day or after another reading, isn't chosen.
  const marked = useMemo(() => rows.filter((row) => !isNoTransaction(row) && chosen.has(row.key)), [rows, chosen]);
  const selected = useMemo(() => new Set<Key>(marked.map(rowKey)), [marked]);

  const columns = useMemo(() => {
    const turn = (day: string) => {
      const next = new Set(turned);
      if (!next.delete(day)) next.add(day);
      setTurned(next);
    };
    const known = fitted(serviceColumns({ lists, people, isFamily, hasDetails }), rows);
    const isNamed = isFamily && isNarrow && !arrangement.shown?.["Patient"];
    const who = isNamed ? known.find(({ id }) => id === "Patient") : undefined;
    return known.map((column): Column<ServiceRow> => {
      if (column.id === "Service Date") {
        return { ...column, show: (row) => <Day row={row} text={column.text(row)} onTurn={turn} /> };
      }
      // On an upright tablet they give way to what is still open. In a family the name stands below the words, as in the ledger.
      if (column.id === "Prov" || column.id === "Patient") return { ...column, isExtra: isNarrow };
      if (column.id !== "Reference") return column;
      const show = (row: ServiceRow) => (
        <span className={isBelowProcedure(row) ? styles.below : undefined}>
          {column.text(row)}
          {who && who.text(row) !== "" && <span className={styles.more}>{who.text(row)}</span>}
        </span>
      );
      return { ...column, show };
    });
  }, [lists, people, isFamily, hasDetails, turned, rows, isNarrow, arrangement]);

  const entriesOf = (some: readonly ServiceRow[]) =>
    entryRowsOf(new Set<Key>(some.map(rowKey)), rows, ledger).flatMap(({ entry }) => entry ?? []);
  useEffect(() => {
    onMarked(entriesOf(marked));
  });
  useEffect(() => () => onMarked([]), [onMarked]);

  const menuOf = (some: readonly ServiceRow[]) => {
    const chosenEntries = entriesOf(some);
    return asMenu(entryActions(chosenEntries, lists, { isByServiceDate: true }), missing, {
      "service-date-view": onLedger,
      "service-date-window": onServiceWindow,
      "add-adjustment": () => onAdjust(chosenEntries),
      refund: () => onRefund(chosenEntries),
      ...chargeRuns(chosenEntries, charges),
      ...attachmentRuns(chosenEntries, (address) => router.history.push(address)),
    });
  };
  const isComing = isOther || !items;

  return (
    <Part
      title="Service Date View"
      actions={
        <>
          <CheckField label="Service Date View details" checked={hasDetails} onChange={onDetails} />
          {dates}
          <Button onPress={onLedger}>Transaction View</Button>
        </>
      }
    >
      <p role="status" className={isComing ? styles.quiet : "only-read"}>
        {isComing ? "Loading..." : ""}
      </p>
      <List isTall>
        <Grid
          key={about}
          label="Service Date View"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          rowLook={serviceLook}
          isSum={isNoTransaction}
          selection="many"
          selected={selected}
          onSelect={(next) => setChosen(next)}
          onOpen={(row) => open(openingOfService(row, ledger))}
          menu={menuOf}
          arrangement={arrangement}
          onArrange={setArrangement}
          keepsOrder
          startsAtEnd
          startsCompact
          empty={isComing ? "Loading..." : "No entries."}
        />
      </List>
    </Part>
  );
}

/** At the total of a day stands what opens and closes it. */
function Day({ row, text, onTurn }: { row: ServiceRow; text: string; onTurn: (day: string) => void }) {
  if (row.item?.RowType !== "DayTotal") return text;
  return (
    <span className={styles.day}>
      <Button
        kind="subtle"
        icon={row.isFolded ? "right" : "down"}
        iconOnly
        aria={{ "aria-expanded": !row.isFolded }}
        onPress={() => onTurn(row.day)}
      >
        {`${row.isFolded ? "Show" : "Hide"} the entries of ${text}`}
      </Button>
      {text}
    </span>
  );
}
