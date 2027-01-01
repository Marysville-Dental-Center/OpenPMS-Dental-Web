// SPDX-License-Identifier: AGPL-3.0-or-later
// Deposit Slips: the old ones at the left, the payments in the middle, and the slip at the right (docs/pages/deposits.md).
import { useMemo, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { shortDate, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { showMoney, toCents } from "../../../ui/money";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { NewSlip } from "../deposits/NewSlip";
import { OldSlip } from "../deposits/OldSlip";
import { clinicsText, inOrder, quickBooksOf, type Slip, type Sum } from "../deposits/slip";
import { clinicsAtFirst, useWords, type Words } from "../lists";
import { Needs, Trouble, wordsFor } from "../parts";
import { useOlder } from "../useOlder";

export default function Deposits() {
  const { missing } = useRights();
  const { needs } = missing("DepositSlips");
  const { words, error, refetch } = useWords();
  if (needs) return <Needs title="Deposits" permission={String(needs)} />;
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words) return <Loading />;
  return <Slips words={words} />;
}

function Slips({ words }: { words: Words }) {
  const today = useToday();
  const { missing } = useRights();
  const [{ deposit }, setAddress] = useAddress();
  const chosen = Number(deposit) > 0 ? Number(deposit) : null;
  // FormDeposits:49. Nothing else is chosen for it there, so it begins as the picker does (ComboBoxClinicPicker:865).
  const [clinics, setClinics] = useState(() => clinicsAtFirst(words, "Unassigned"));
  const query = useMemo(() => (clinics.size > 0 ? { ClinicNums: [...clinics] } : {}), [clinics]);
  const answer = useApi("getDepositList", { Query: query }, { keepsLast: true });
  const older = useOlder("getDepositList", query, answer.data?.data);
  const slips = useMemo(() => older.parts.flatMap(({ Items }) => inOrder(Items)), [older.parts]);
  const show = (DepositNum: number | null) => setAddress({ deposit: DepositNum ? String(DepositNum) : undefined });
  const refetch = () => void answer.refetch();
  /** Just saved as a new one: the program sends it with the same Save (FormDepositEdit.Routed, SaveRouted). */
  const [toSend, setToSend] = useState<number | null>(null);
  const list = (sum: Sum | null) => (
    <Card title="Deposit Slips" isFlush>
      {words.hasClinics && (
        <div className={styles.aboveList}>
          <PickManyField
            label="Clinics of the slips"
            things="clinics"
            none="All clinics"
            choices={[...words.clinicChoices]}
            values={clinics}
            onChange={setClinics}
          />
        </div>
      )}
      {answer.error && !answer.data ? (
        <Trouble error={answer.error} onRetry={refetch} />
      ) : !answer.data ? (
        <Loading />
      ) : (
        <div className={styles.inCard}>
          <List words={words} slips={slips} chosen={chosen} sum={sum} onChoose={show} />
        </div>
      )}
      {older.error !== null && <p role="alert">{wordsFor(older.error)}</p>}
      {older.hasOlder && (
        <Button busy={older.isReading} onPress={older.readOlder}>
          Show older
        </Button>
      )}
    </Card>
  );
  return (
    <div className={`${styles.page} ${styles.long}`}>
      <PageHead
        title="Deposits"
        actions={
          <Button
            icon="add"
            onPress={() => show(null)}
            {...(chosen === null ? { why: "The new one is shown already." } : missing("DepositSlips", { day: today }))}
          >
            New deposit slip
          </Button>
        }
      />
      {chosen ? (
        <OldSlip
          key={chosen}
          DepositNum={chosen}
          words={words}
          slips={list(null)}
          isToSend={toSend === chosen}
          onSending={() => setToSend(null)}
          onGone={() => {
            refetch();
            show(null);
          }}
        />
      ) : (
        <NewSlip
          words={words}
          slips={list}
          onCancel={() => slips[0]?.DepositNum && show(slips[0].DepositNum)}
          onSaved={(DepositNum) => {
            refetch();
            setToSend(DepositNum);
            show(DepositNum);
          }}
        />
      )}
    </div>
  );
}

/** The one that is being made stands above the others. */
type Line = { isNew: true; sum: Sum } | ({ isNew: false } & Slip);
const lineKey = (line: Line) => (line.isNew ? 0 : (line.DepositNum ?? 0));

function List({
  words,
  slips,
  chosen,
  sum,
  onChoose,
}: {
  words: Words;
  slips: readonly Slip[];
  chosen: number | null;
  sum: Sum | null;
  onChoose: (DepositNum: number | null) => void;
}) {
  const rows = useMemo(
    (): readonly Line[] => [
      ...(sum ? [{ isNew: true as const, sum }] : []),
      ...slips.map((slip) => ({ ...slip, isNew: false as const })),
    ],
    [slips, sum],
  );
  const isOnline = quickBooksOf(words.pref) === "Online";
  const hasQuickBooks = isOnline || slips.some(({ QuickBooksOnlineState }) => QuickBooksOnlineState);
  const columns = useMemo(
    (): readonly Column<Line>[] => [
      {
        id: "date",
        head: "Date",
        width: 84,
        text: (line) => (line.isNew ? "New" : shortDate(line.DateDeposit)),
        sortBy: (line) => (line.isNew ? "9999" : (line.DateDeposit ?? "")),
      },
      ...(words.hasClinics
        ? [
            {
              id: "clinic",
              head: "Clinic",
              width: 68,
              grow: 1,
              text: (line: Line) => (line.isNew ? "" : clinicsText(line, words.clinic)),
            },
          ]
        : []),
      ...(hasQuickBooks
        ? [
            {
              id: "quickbooks",
              head: "QuickBooks",
              width: 76,
              text: (line: Line) => {
                if (line.isNew) return "";
                if (line.QuickBooksOnlineState) return "Check there";
                return isOnline && !line.IsSentToQuickBooksOnline && !line.IsDraft ? "Not sent" : "";
              },
            },
          ]
        : []),
      {
        id: "amount",
        head: "Amount",
        width: 70,
        grow: 1,
        align: "right",
        text: (line) => showMoney(line.isNew ? line.sum.amount : toCents(line.Amount ?? 0)),
        sortBy: (line) => (line.isNew ? line.sum.amount : toCents(line.Amount ?? 0)),
      },
    ],
    [words, hasQuickBooks, isOnline],
  );
  const selected = useMemo(() => new Set([chosen ?? 0]), [chosen]);
  return (
    <Grid
      label="Deposit slips"
      rows={rows}
      columns={columns}
      rowKey={lineKey}
      startsCompact
      selected={selected}
      onSelect={([key]) => key !== undefined && onChoose(Number(key) || null)}
      empty="No deposits yet."
    />
  );
}
