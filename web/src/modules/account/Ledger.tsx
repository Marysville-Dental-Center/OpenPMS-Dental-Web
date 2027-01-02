// SPDX-License-Identifier: AGPL-3.0-or-later
// The entries of the account. It selects what belongs together, opens claims and filters by kind; the days to show come from outside.
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useRights } from "../../app/rights";
import { upright, useMedia } from "../../app/useMedia";
import { Button } from "../../ui/Button";
import type { Arrangement, Column } from "../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { fitted } from "../../ui/grid/widths";
import { MenuButton } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import { Empty } from "../../ui/States";
import styles from "./Account.module.css";
import { asMenu, attachmentRuns, entryActions } from "./actions";
import { ClaimDetails } from "./ClaimDetails";
import { claimState, claimTone, type Entry } from "./entry-words";
import { type Filter, filters } from "./filters";
import {
  filtered,
  hasOthers,
  isNoRecord,
  type LedgerRow,
  ledgerColumns,
  ledgerLook,
  ledgerRows,
  ledgerStrip,
  toldBy,
} from "./ledger-rows";
import { Linked } from "./linked";
import type { Lists } from "./lists";
import { openingOf, useOpening } from "./opening";
import { List, Part, striped } from "./Part";
import { chargeRuns, type useCharges } from "./plans/useCharges";
import type { People } from "./words";

const nobody: ReadonlySet<Key> = new Set();
const rowKey = (row: LedgerRow) => row.key;
const segments = filters.map((value) => ({ value, text: value }));
/** For the arrow of a claim, beside the day. */
const arrow = 26;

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
  /** Whose account it is, and which days. With another one the list begins anew, at its end. */
  about: string;
  /** Only some days show. */
  hasDates: boolean;
  /** Of whom all is. `null`: the whole family. */
  onlyPatNum: number | null;
  /** The button for the days to show. */
  dates: ReactNode;
  /** Add Adjustment, for these. */
  onAdjust: (entries: readonly Entry[]) => void;
  onRefund: (entries: readonly Entry[]) => void;
  /** Edit Charge and Delete Charge, of payment plans. */
  charges: ReturnType<typeof useCharges>;
  /** Service Date View Window; nothing until its page is there. */
  onServiceWindow: (() => void) | undefined;
}

export function Ledger({
  entries,
  forward,
  hasOlder,
  isOther,
  lists,
  people,
  about,
  hasDates,
  onlyPatNum,
  dates,
  onAdjust,
  onRefund,
  onServiceWindow,
  charges,
  hasBreakdown,
  onBreakdown,
  ClaimNum,
  onPayPlans,
  onMarked,
  onServiceDates,
}: LedgerProps & {
  /** What was paid on each procedure shows below it. */
  hasBreakdown: boolean;
  onBreakdown: (has: boolean) => void;
  /** Selected when the list comes, by an address that names it. */
  ClaimNum: number | null;
  /** Shows the account by date of service instead. */
  onServiceDates: () => void;
  /** What is selected, for the actions of the page. Always the same function. */
  onMarked: (entries: readonly Entry[]) => void;
  /** The payment plans that belong to what is selected. */
  onPayPlans: (PayPlanNums: ReadonlySet<number>) => void;
}) {
  const { missing } = useRights();
  const router = useRouter();
  // There the amounts need the room that the provider has.
  const isNarrow = useMedia(upright);
  const open = useOpening();
  const list = useRef<GridHandle>(null);
  const [filter, setFilter] = useState<Filter>("All");
  const [chosen, setChosen] = useState(nobody);
  const [arrangement, setArrangement] = useState<Arrangement>({});

  const all = useMemo(() => ledgerRows(entries, { forward, hasOlder }), [entries, forward, hasOlder]);
  const rows = useMemo(() => filtered(all, filter), [all, filter]);
  const linked = useMemo(() => new Linked(rows), [rows]);
  const selected = useMemo(() => linked.still(chosen), [linked, chosen]);

  const columns = useMemo(() => {
    const hasPatient = onlyPatNum === null || hasOthers(all, onlyPatNum);
    const known = fitted(ledgerColumns(toldBy(all, { lists, people, hasBreakdown })), all);
    // On an upright tablet the name stands below the description, so that the balance stays in view.
    const isNamed = hasPatient && isNarrow && !arrangement.shown?.["Patient"];
    const who = isNamed ? known.find(({ id }) => id === "Patient") : undefined;
    const own = known
      .filter(({ id }) => hasPatient || id !== "Patient")
      .map((column, at): Column<LedgerRow> => {
        const width = column.width + (at === 0 ? arrow : 0);
        if (column.id === "Prov" || column.id === "Patient") return { ...column, width, isExtra: isNarrow };
        if (column.id !== "Description") return { ...column, width };
        return {
          ...column,
          width,
          show: (row) => <Words entry={row.entry} text={column.text(row)} who={who?.text(row)} />,
        };
      });
    return striped(own, ledgerStrip(lists), arrangement);
  }, [all, lists, people, hasBreakdown, arrangement, onlyPatNum, isNarrow]);
  const details = useMemo(
    () =>
      ({ entry }: LedgerRow) => {
        const number = entry?.Claim?.ClaimNum;
        return number ? () => <ClaimDetails ClaimNum={number} lists={lists} /> : undefined;
      },
    [lists],
  );

  const select = (next: ReadonlySet<Key>, { withControl }: { withControl: boolean }) => {
    const now = linked.select(selected, next, withControl);
    setChosen(now);
    onPayPlans(linked.payPlans(now));
  };

  const [found, setFound] = useState<number | null>(null);
  useEffect(() => {
    if (ClaimNum === null || found === ClaimNum) return;
    const keys = linked.claim(ClaimNum);
    const [first] = keys;
    if (first === undefined) return;
    setFound(ClaimNum);
    setChosen(new Set(keys));
    list.current?.scrollTo(first);
  }, [ClaimNum, found, linked]);

  const menuOf = (some: readonly LedgerRow[]) => {
    const chosenEntries = some.flatMap(({ entry }) => entry ?? []);
    return asMenu(entryActions(chosenEntries, lists), missing, {
      "service-date-view": onServiceDates,
      "service-date-window": onServiceWindow,
      "add-adjustment": () => onAdjust(chosenEntries),
      refund: () => onRefund(chosenEntries),
      ...chargeRuns(chosenEntries, charges),
      ...attachmentRuns(chosenEntries, (address) => router.history.push(address)),
    });
  };
  const marked = rows.filter((row) => !isNoRecord(row) && selected.has(row.key));
  useEffect(() => {
    onMarked(marked.flatMap(({ entry }) => entry ?? []));
  });
  useEffect(() => () => onMarked([]), [onMarked]);

  return (
    <Part
      title="Patient Account"
      actions={
        <>
          <div className={styles.kinds}>
            <Segments
              label="Entries shown"
              value={filter}
              segments={segments}
              onChange={(one) => {
                setFilter(one);
                // What one no longer sees must not stay selected.
                setChosen(new Linked(filtered(all, one)).still(selected));
              }}
            />
          </div>
          {dates}
          <Button onPress={onServiceDates}>Service Date View</Button>
          <MenuButton
            entries={[
              ...(marked.length > 0 ? [...menuOf(marked), "line" as const] : []),
              { text: "Show Proc Breakdowns", isChecked: hasBreakdown, onSelect: () => onBreakdown(!hasBreakdown) },
            ]}
            icon="more"
            iconOnly
          >
            More for the entries
          </MenuButton>
        </>
      }
    >
      <p role="status" className={hasOlder || isOther ? styles.quiet : "only-read"}>
        {isOther ? "Loading..." : hasOlder ? "(older entries are being loaded)" : ""}
      </p>
      <List isTall>
        <Grid
          key={`${about} ${filter}`}
          handle={list}
          label="Patient Account"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          rowLook={ledgerLook}
          isSum={isNoRecord}
          details={details}
          selection="many"
          selected={selected}
          onSelect={select}
          onOpen={({ entry }) => entry && open(openingOf(entry))}
          menu={menuOf}
          arrangement={arrangement}
          onArrange={setArrangement}
          // The balance follows the order.
          keepsOrder
          startsAtEnd
          startsCompact
          empty={
            filter !== "All" ? (
              `No entries under ${filter}.`
            ) : hasDates ? (
              "No entries in these days."
            ) : (
              <div className={styles.nobody}>
                <Empty title="No entries yet">
                  <p>
                    Work completed in the Chart, payments, adjustments and claims stand here, the newest at the foot.
                  </p>
                </Empty>
              </div>
            )
          }
        />
      </List>
    </Part>
  );
}

/** What it is, and below it smaller what else is known, with a dot where a claim says how far it is. */
function Words({ entry, text, who }: { entry: Entry | null; text: string; who: string | undefined }) {
  const [first, ...rest] = text.split("\n");
  if (rest.length === 0 && !who) return first;
  const claim = entry?.Claim;
  return (
    <>
      {first}
      <span className={styles.more}>
        {claim && claimState(claim) === rest[0] && <i className={`${styles.dot} ${styles[claimTone(claim)]}`} />}
        {[...rest, ...(who ? [who] : [])].join(" \u00b7 ")}
      </span>
    </>
  );
}
