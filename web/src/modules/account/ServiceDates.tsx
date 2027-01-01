// SPDX-License-Identifier: AGPL-3.0-or-later
// The account by date of service, in place of the ledger. What one chooses here is chosen among the entries too, so the same can be done.
import { useMemo, useRef, useState } from "react";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { CheckField } from "../../ui/Field";
import type { Arrangement, Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { MenuButton } from "../../ui/Menu";
import styles from "./Account.module.css";
import { asMenu, entryActions } from "./actions";
import type { LedgerProps } from "./Ledger";
import { ledgerRows } from "./ledger";
import { useOpening } from "./opening";
import { Part, Tall } from "./Part";
import { useEnd } from "./scroll";
import {
  entryRowsOf,
  folded,
  isBelowProcedure,
  isNoTransaction,
  openingOfService,
  type ServiceItem,
  type ServiceRow,
  serviceColumns,
  serviceLook,
  serviceRows,
} from "./service-dates";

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
  hasDetails,
  onDetails,
  onLedger,
}: Pick<LedgerProps, "entries" | "forward" | "hasOlder" | "isOther" | "lists" | "people" | "about"> & {
  /** Nothing as long as the answer with them is on its way. */
  items: readonly ServiceItem[] | undefined;
  isFamily: boolean;
  hasDetails: boolean;
  onDetails: (has: boolean) => void;
  onLedger: () => void;
}) {
  const { missing } = useRights();
  const open = useOpening();
  const box = useRef<HTMLDivElement>(null);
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
    return serviceColumns({ lists, people, isFamily, hasDetails }).map((column): Column<ServiceRow> => {
      if (column.id === "Service Date") {
        return { ...column, show: (row) => <Day row={row} text={column.text(row)} onTurn={turn} /> };
      }
      if (column.id !== "Reference") return column;
      const show = (row: ServiceRow) => (
        <span className={isBelowProcedure(row) ? styles.below : undefined}>{column.text(row)}</span>
      );
      return { ...column, show };
    });
  }, [lists, people, isFamily, hasDetails, turned]);

  useEnd(
    box,
    useMemo(() => rows.map(rowKey), [rows]),
    about,
  );

  const menuOf = (some: readonly ServiceRow[]) => {
    const keys = new Set<Key>(some.map(rowKey));
    const chosenEntries = entryRowsOf(keys, rows, ledger).flatMap(({ entry }) => entry ?? []);
    return asMenu(entryActions(chosenEntries, lists), missing, { "service-date-view": onLedger });
  };
  const isComing = isOther || !items;

  return (
    <Part
      title="Service Date View"
      actions={
        <>
          <CheckField label="Service Date View details" checked={hasDetails} onChange={onDetails} />
          <Button onPress={onLedger}>Transaction View</Button>
          <MenuButton
            entries={menuOf(marked)}
            icon="more"
            iconOnly
            kind="subtle"
            why={marked.length === 0 ? "Select an entry first." : undefined}
          >
            Actions for the selected entries
          </MenuButton>
        </>
      }
    >
      <p role="status" className={isComing ? styles.quiet : "only-read"}>
        {isComing ? "Loading..." : ""}
      </p>
      <Tall ref={box}>
        <div className={styles.fill}>
          <Grid
            label="Service Date View"
            rows={rows}
            columns={columns}
            rowKey={rowKey}
            rowLook={serviceLook}
            isSum={isNoTransaction}
            selection="many"
            selected={selected}
            onSelect={setChosen}
            onOpen={(row) => open(openingOfService(row, ledger))}
            menu={menuOf}
            arrangement={arrangement}
            onArrange={({ sorting, ...rest }) => setArrangement(rest)}
            isSortedOutside
            empty={isComing ? "Loading..." : "No entries."}
          />
        </div>
      </Tall>
    </Part>
  );
}

/** At the total of a day stands what opens and closes it. */
function Day({ row, text, onTurn }: { row: ServiceRow; text: string; onTurn: (day: string) => void }) {
  if (row.item?.RowType !== "DayTotal") return text;
  return (
    <span className={styles.openable}>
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
