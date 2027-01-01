// SPDX-License-Identifier: AGPL-3.0-or-later
// The entries of the account. It selects what belongs together, opens claims and filters by kind; the days to show come from outside.
import { type SyntheticEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import type { Arrangement, Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { MenuButton, type MenuEntry } from "../../ui/Menu";
import styles from "./Account.module.css";
import { asMenu, entryActions } from "./actions";
import type { Entry } from "./entry-words";
import { type Filter, filters } from "./filters";
import {
  filtered,
  isNoRecord,
  type LedgerRow,
  ledgerColumns,
  ledgerLook,
  ledgerRows,
  toldBy,
  withOpened,
} from "./ledger";
import { Linked } from "./linked";
import type { Lists } from "./lists";
import { openingOf, useOpening } from "./opening";
import { Part, Tall } from "./Part";
import { showRow, useEnd } from "./scroll";
import type { People } from "./words";

const nobody: ReadonlySet<Key> = new Set();
const rowKey = (row: LedgerRow) => row.key;

/** Of several rows, or of one: Ctrl, a box or the space bar takes one more or one less. */
const isToggling = (event: SyntheticEvent): boolean => {
  const { ctrlKey, metaKey, key } = event.nativeEvent as KeyboardEvent;
  return ctrlKey || metaKey || key === " " || (event.target as Element).closest("[data-check]") !== null;
};

export interface LedgerProps {
  entries: readonly Entry[];
  /** From before the first day shown. */
  forward: number | null | undefined;
  /** The older ones are on their way. */
  hasOlder: boolean;
  /** These are still those of the view before. */
  isOther: boolean;
  lists: Lists;
  people: People;
  hasBreakdown: boolean;
  /** Whose account it is, and which days. With another one it goes to its end. */
  about: string;
  /** Selected when the list comes, by an address that names it. */
  ClaimNum: number | null;
  /** Shows the account by date of service instead. */
  onServiceDates: () => void;
  /** The payment plans that belong to what is selected. */
  onPayPlans: (PayPlanNums: ReadonlySet<number>) => void;
}

export function Ledger(props: LedgerProps) {
  const { entries, forward, hasOlder, lists, people, hasBreakdown, about, ClaimNum, onPayPlans, onServiceDates } =
    props;
  const { missing } = useRights();
  const open = useOpening();
  const box = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<Filter>("All");
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState(nobody);
  const isToggle = useRef(false);

  const all = useMemo(() => ledgerRows(entries, { forward, hasOlder }), [entries, forward, hasOlder]);
  const shown = useMemo(() => filtered(all, filter), [all, filter]);
  const rows = useMemo(() => withOpened(shown, all, opened), [shown, all, opened]);
  const linked = useMemo(() => new Linked(shown), [shown]);
  const selected = useMemo(() => linked.still(chosen), [linked, chosen]);

  const columns = useMemo(() => {
    const own = ledgerColumns(toldBy(all, { lists, people, hasBreakdown }));
    const at = own.find((one) => one.id === "Code") ?? own.find((one) => one.id === "Description");
    return own.map((column): Column<LedgerRow> => {
      if (column !== at) return column;
      return { ...column, show: (row) => <Openable row={row} text={column.text(row)} {...{ opened, setOpened }} /> };
    });
  }, [all, lists, people, hasBreakdown, opened]);
  const look = useMemo(() => ledgerLook(lists), [lists]);

  // The balance follows the order, so the heads don't sort; widths and columns can be changed as everywhere.
  const [arrangement, setArrangement] = useState<Arrangement>({});

  const select = (next: ReadonlySet<Key>) => {
    const now = linked.select(selected, next, isToggle.current);
    setChosen(now);
    onPayPlans(linked.payPlans(now));
  };

  useEnd(
    box,
    useMemo(() => rows.map(rowKey), [rows]),
    `${about} ${filter}`,
  );

  const [found, setFound] = useState<number | null>(null);
  useEffect(() => {
    if (ClaimNum === null || found === ClaimNum) return;
    const keys = linked.claim(ClaimNum);
    if (keys.length === 0) return;
    setFound(ClaimNum);
    setChosen(new Set(keys));
    const index = rows.findIndex((row) => row.entry?.Claim?.ClaimNum === ClaimNum);
    showRow(box.current, index, rows.length);
  }, [ClaimNum, found, linked, rows]);

  const entriesOf = (chosenRows: readonly LedgerRow[]) => chosenRows.flatMap(({ entry }) => entry ?? []);
  const menuOf = (chosenRows: readonly LedgerRow[]) => {
    const [one] = chosenRows.filter(({ entry }) => entry?.Claim);
    const toggle: MenuEntry | undefined = one && {
      text: opened.has(one.key) ? hide : show,
      onSelect: () => setOpened(toggled(opened, one.key)),
    };
    return [
      ...asMenu(entryActions(entriesOf(chosenRows), lists), missing, { "service-date-view": onServiceDates }),
      ...(toggle ? ["line" as const, toggle] : []),
    ];
  };
  const marked = rows.filter((row) => !isNoRecord(row) && selected.has(row.key));
  const note = (event: SyntheticEvent) => {
    isToggle.current = isToggling(event);
  };

  return (
    <Part
      title="Patient Account"
      actions={
        <>
          {filters.map((one) => (
            <Button
              key={one}
              kind="subtle"
              pressed={filter === one}
              onPress={() => {
                setFilter(one);
                // What one no longer sees must not stay selected.
                setChosen(new Linked(filtered(all, one)).still(selected));
              }}
            >
              {one}
            </Button>
          ))}
          <Button onPress={onServiceDates}>Service Date View</Button>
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
      <p role="status" className={hasOlder || props.isOther ? styles.quiet : "only-read"}>
        {props.isOther ? "Loading..." : hasOlder ? "(older entries are being loaded)" : ""}
      </p>
      <Tall ref={box}>
        <div className={styles.fill} onPointerDownCapture={note} onClickCapture={note} onKeyDownCapture={note}>
          <Grid
            label="Patient Account"
            rows={rows}
            columns={columns}
            rowKey={rowKey}
            rowLook={look}
            isSum={isNoRecord}
            selection="many"
            selected={selected}
            onSelect={select}
            onOpen={({ entry }) => entry && open(openingOf(entry))}
            menu={menuOf}
            arrangement={arrangement}
            onArrange={({ sorting, ...rest }) => setArrangement(rest)}
            isSortedOutside
            empty={filter === "All" ? "No entries." : `No entries under ${filter}.`}
          />
        </div>
      </Tall>
    </Part>
  );
}

const [show, hide] = ["Show procedures", "Hide procedures"];

function toggled(keys: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** The cell that opens a claim. By keyboard the menu of the row does it, as the list is one stop for the Tab key. */
function Openable({
  row: { key, entry, isBelow },
  text,
  opened,
  setOpened,
}: {
  row: LedgerRow;
  text: string;
  opened: ReadonlySet<string>;
  setOpened: (opened: ReadonlySet<string>) => void;
}) {
  if (!entry?.Claim) return <span className={isBelow ? styles.below : undefined}>{text}</span>;
  const isOpen = opened.has(key);
  return (
    <span className={styles.openable}>
      <Button
        kind="subtle"
        icon={isOpen ? "down" : "right"}
        iconOnly
        tabIndex={-1}
        aria={{ "aria-expanded": isOpen }}
        onPress={() => setOpened(toggled(opened, key))}
      >
        {isOpen ? hide : show}
      </Button>
      {text}
    </span>
  );
}
