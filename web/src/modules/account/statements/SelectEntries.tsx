// SPDX-License-Identifier: AGPL-3.0-or-later
// Limited Statement Select: the entries of a limited statement, ticked one by one. What belongs to an entry is ticked with it.
import { useMemo, useState } from "react";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { type Day, useToday } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Panel } from "../../../ui/Panel";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading } from "../../../ui/States";
import { useAccount } from "../data";
import type { Entry } from "../entry-words";
import { type LedgerRow, ledgerColumns, ledgerRows, toldBy } from "../ledger-rows";
import { Linked } from "../linked";
import { useOptions } from "../options";
import type { View } from "../view";
import { peopleOf } from "../words";
import {
  customBody,
  type Making,
  proceduresOfToday,
  type Scope,
  selectable,
  type TransactionType,
  transactionTypes,
} from "./make";
import styles from "./Statements.module.css";

const ofFamily: View = { isFamily: true, isSuper: false, from: null, to: null, ClaimNum: null };
const rowKey = (row: LedgerRow) => row.key;
const shown: ReadonlySet<string> = new Set([
  "Date",
  "Patient",
  "Prov",
  "Code",
  "Tth",
  "Description",
  "Charges",
  "Credits",
]);
const plain = { forward: null, hasOlder: false };
const keysOf = (entries: readonly Entry[]) => new Set<Key>(ledgerRows(entries, plain).map(rowKey));

export function SelectEntries({
  PatNum,
  guarantor,
  selected,
  onChoose,
  onClose,
}: {
  PatNum: number;
  guarantor: number;
  /** In the account. With none the patient's procedures of today are ticked. */
  selected: readonly Entry[];
  onChoose: (making: Making) => void;
  onClose: () => void;
}) {
  const today = useToday();
  const { lists, account, trouble } = useAccount(PatNum, ofFamily, useOptions().optionsOf);
  const [from, setFrom] = useState<Day | null>(null);
  const [to, setTo] = useState<Day | null>(null);
  const [scope, setScope] = useState<Scope>(() =>
    selected.some((one) => one.PatNum !== PatNum) ? "Family" : "Patient",
  );
  const [types, setTypes] = useState<ReadonlySet<TransactionType>>(() => new Set(transactionTypes));
  const [ticked, setTicked] = useState<ReadonlySet<Key> | null>(selected.length > 0 ? () => keysOf(selected) : null);
  const [refusal, setRefusal] = useState<string | null>(null);

  const entries = account?.entries;
  const members = useMemo(
    () => new Set((account?.answer.Family?.Members ?? []).map((one) => one.PatNum ?? 0)),
    [account?.answer],
  );
  const rows = useMemo(() => {
    const people = scope === "Patient" ? new Set([PatNum]) : members;
    const range = { ...(from && { from }), ...(to && { to }) };
    return ledgerRows(selectable(entries ?? [], { ...range, types, people }), plain);
  }, [entries, scope, members, PatNum, from, to, types]);
  const linked = useMemo(() => new Linked(rows), [rows]);
  const columns = useMemo(() => {
    if (!lists || !account) return [];
    const people = peopleOf(account.answer);
    return ledgerColumns(toldBy(rows, { lists, people, hasBreakdown: false })).filter(({ id }) => shown.has(id));
  }, [lists, account, rows]);
  const now = linked.still(ticked ?? keysOf(proceduresOfToday(entries ?? [], PatNum, today)));
  const chosen = rows.flatMap((row) => (now.has(row.key) && row.entry ? [row.entry] : []));

  const choose = () => {
    const made = customBody(chosen, { PatNum, guarantor }, { family: members });
    if ("refusal" in made) setRefusal(made.refusal);
    else onChoose({ kind: "limited", body: made.body });
  };
  const isComing = !lists || !account || account.hasOlderEntries;
  const fault = trouble && !account ? troubleOf(trouble.error) : null;
  return (
    <Panel
      title="Limited Statement Select"
      isWide
      onClose={onClose}
      message={refusal && <Bar kind="danger">{refusal}</Bar>}
      buttons={
        <>
          <Button kind="primary" {...(isComing && { why: "The entries are still on their way." })} onPress={choose}>
            OK
          </Button>
          <Button onPress={onClose}>Cancel</Button>
          <span className={styles.quiet} role="status">{`${chosen.length} selected`}</span>
        </>
      }
    >
      <p className={styles.quiet}>
        Select procedures, payments, adjustments, or claim payments. What belongs to an entry is selected with it.
      </p>
      <div className={styles.choices}>
        <DateField label="From" value={from} onChange={(day, wrong) => !wrong && setFrom(day)} />
        <DateField label="To" value={to} onChange={(day, wrong) => !wrong && setTo(day)} />
        <Segments
          label="Show entries for"
          value={scope}
          segments={[
            { value: "Patient", text: "Patient" },
            { value: "Family", text: "Family" },
          ]}
          onChange={setScope}
        />
      </div>
      <div className={styles.choices}>
        {transactionTypes.map((type) => (
          <CheckField
            key={type}
            label={type}
            checked={types.has(type)}
            onChange={(is) => setTypes((before) => new Set([...before, type].filter((one) => is || one !== type)))}
          />
        ))}
        <span className={styles.space} />
        <Button onPress={() => setTicked(new Set(rows.map(rowKey)))}>All</Button>
        <Button
          onPress={() => setTicked(new Set(rows.filter((row) => row.day === today).map(rowKey)))}
          aria={{ "aria-label": "Today's entries" }}
        >
          Today
        </Button>
        <Button onPress={() => setTicked(new Set())}>None</Button>
      </div>
      {fault ? (
        <Failed title="The account cannot be shown now." request={fault.request} onRetry={() => trouble?.again()}>
          <p>{[fault.title, fault.text].filter(Boolean).join(". ")}</p>
        </Failed>
      ) : !lists || !account ? (
        <Loading />
      ) : (
        <div className={styles.list}>
          <Grid
            label="Entries"
            rows={rows}
            columns={columns}
            rowKey={rowKey}
            selection="many"
            hasChecks
            selected={now}
            onSelect={(next) => {
              setRefusal(null);
              setTicked(linked.select(now, next, true));
            }}
            keepsOrder
            startsCompact
            empty="No entries with these choices."
          />
        </div>
      )}
    </Panel>
  );
}
