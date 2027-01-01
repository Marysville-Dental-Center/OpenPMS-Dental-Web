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
import { nameLF, peopleOf } from "../words";
import {
  customBody,
  firstDayOf,
  type Making,
  proceduresOfToday,
  type Scope,
  scopeOf,
  selectable,
  type TransactionType,
  transactionTypes,
} from "./make";
import styles from "./Statements.module.css";
import { useSuperFamily } from "./useSuperFamily";

const ofFamily: View = { isFamily: true, isSuper: false, from: null, to: null, ClaimNum: null };
const ofSuper: View = { ...ofFamily, isSuper: true };
const nobody: readonly never[] = [];
const rowKey = (row: LedgerRow) => row.key;
const plain = { forward: null, hasOlder: false };
const keysOf = (entries: readonly Entry[]) => new Set<Key>(ledgerRows(entries, plain).map(rowKey));

export function SelectEntries({
  PatNum,
  guarantor,
  superHead = null,
  selected,
  onChoose,
  onClose,
}: {
  PatNum: number;
  guarantor: number;
  /** The head of the super family, where this family is billed with it. */
  superHead?: number | null;
  /** In the account. With none the patient's procedures of today are ticked. */
  selected: readonly Entry[];
  onChoose: (making: Making) => void;
  onClose: () => void;
}) {
  const today = useToday();
  const { lists, account, trouble } = useAccount(PatNum, superHead ? ofSuper : ofFamily, useOptions().optionsOf);
  const [from, setFrom] = useState<Day | null>(() => firstDayOf(selected, today));
  const [to, setTo] = useState<Day | null>(today);
  const [scope, setScope] = useState<Scope>(() => scopeOf({ PatNum, guarantor, superHead }, selected));
  const [types, setTypes] = useState<ReadonlySet<TransactionType>>(() => new Set(transactionTypes));
  const [ticked, setTicked] = useState<ReadonlySet<Key> | null>(selected.length > 0 ? () => keysOf(selected) : null);
  const [refusal, setRefusal] = useState<string | null>(null);

  const entries = account?.entries;
  const members = useMemo(
    () => new Set((account?.answer.Family?.Members ?? []).map((one) => one.PatNum ?? 0)),
    [account?.answer],
  );
  const others = useSuperFamily(
    account?.answer.SuperFamilyMembers ?? nobody,
    guarantor,
    superHead !== null && scope === "SuperFamily",
  );
  const rows = useMemo(() => {
    const all = new Set([...members, ...others.members.map((one) => one.PatNum)]);
    const people = scope === "Patient" ? new Set([PatNum]) : scope === "Family" ? members : all;
    const range = { ...(from && { from }), ...(to && { to }) };
    return ledgerRows(selectable([...(entries ?? []), ...others.entries], { ...range, types, people }), plain);
  }, [entries, others.entries, others.members, scope, members, PatNum, from, to, types]);
  const linked = useMemo(() => new Linked(rows), [rows]);
  const columns = useMemo(() => {
    if (!lists || !account) return [];
    const people = new Map([...others.people, ...peopleOf(account.answer)]);
    const guarantorOf = new Map(others.members.map((one) => [one.PatNum, one.Guarantor]));
    const nameOfGuarantor = (entry: Entry) => nameLF(people.get(guarantorOf.get(entry.PatNum) ?? guarantor));
    return ledgerColumns(toldBy(rows, { lists, people, hasBreakdown: false }), "LimitedCustomStatement", {
      Guarantor: nameOfGuarantor,
    }).filter(({ id }) => id !== "Balance");
  }, [lists, account, rows, others.people, others.members, guarantor]);
  const now = linked.still(ticked ?? keysOf(proceduresOfToday(entries ?? [], PatNum, today)));
  const chosen = rows.flatMap((row) => (now.has(row.key) && row.entry ? [row.entry] : []));

  const choose = () => {
    const made = customBody(chosen, { PatNum, guarantor }, { family: members, superHead: superHead ?? undefined });
    if ("refusal" in made) setRefusal(made.refusal);
    else onChoose({ kind: "limited", body: made.body });
  };
  const isComing = !lists || !account || account.hasOlderEntries || others.isComing;
  const error = trouble && !account ? trouble.error : others.error;
  const fault = error ? troubleOf(error) : null;
  const again = () => (others.error ? others.again() : trouble?.again());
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
            // Only what there is can be chosen.
            ...(members.size > 1 ? [{ value: "Family" as const, text: "Family" }] : []),
            ...(superHead !== null ? [{ value: "SuperFamily" as const, text: "Super Family" }] : []),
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
        <Failed title="The account cannot be shown now." request={fault.request} onRetry={again}>
          <p>{[fault.title, fault.text].filter(Boolean).join(". ")}</p>
        </Failed>
      ) : !lists || !account || others.isComing ? (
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
