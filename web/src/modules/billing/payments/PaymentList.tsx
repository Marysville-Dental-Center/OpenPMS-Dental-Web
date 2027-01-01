// SPDX-License-Identifier: AGPL-3.0-or-later
// The insurance payments of some days.
import { useMemo, useState } from "react";
import { useApi } from "../../../app/data";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { shortDate, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Status } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { showMoney, toCents } from "../../../ui/money";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { Days, Find, Foot, Trouble, useGo, wordsFor } from "../parts";
import { useOlder } from "../useOlder";
import { EditPayment } from "./EditPayment";
import * as list from "./list";
import { useSettings } from "./useSettings";

const rowKey = ({ ClaimPaymentNum }: list.PaymentRow) => ClaimPaymentNum ?? 0;
const nothing: readonly never[] = [];

export function PaymentList({ words }: { words: Words }) {
  const today = useToday();
  const go = useGo();
  const { open } = useSidePanel();
  const { missing } = useRights();
  const settings = useSettings(words);
  const [filter, setFilter] = useState(() => list.firstFilter(today));
  const change = (more: Partial<list.Filter>) => setFilter({ ...filter, ...more });
  const { from, to, clinic, group } = filter;
  const query = useMemo(
    () => list.queryOf({ from, to, clinic, group, carrier: "", partialOnly: false }),
    [from, to, clinic, group],
  );
  const answer = useApi("listInsurancePayments", { Query: query }, { keepsLast: true });
  const older = useOlder("listInsurancePayments", query, answer.data?.data);
  const all = useMemo(
    () => older.parts.reduce<readonly list.PaymentRow[]>((rows, { Items }) => list.withOlder(rows, Items), nothing),
    [older.parts],
  );
  const rows = useMemo(() => list.shownOf(all, filter), [all, filter]);
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const columns = useMemo(() => columnsOf(words, isNarrow, isUpright), [words, isNarrow, isUpright]);
  const openOne = (ClaimPaymentNum: number | undefined) => go(`/insurance/payments?payment=${ClaimPaymentNum}`);
  const partial = list.countPartial(all);
  const choices = (name: "clinic" | "group", every: string, of: readonly { num: number; name: string }[]) => (
    <MenuButton
      entries={[
        { text: every, isChecked: filter[name] === null, onSelect: () => change({ [name]: null }) },
        ...of.map((one) => ({
          text: one.name,
          isChecked: filter[name] === one.num,
          onSelect: () => change({ [name]: one.num }),
        })),
      ]}
    >
      {of.find(({ num }) => num === filter[name])?.name ?? every}
    </MenuButton>
  );
  return (
    <div className={styles.page}>
      <PageHead
        title="Batch Insurance"
        actions={
          <>
            <Button onPress={() => go("/reports/unfinalized-insurance-payments")}>Unfinalized Payments</Button>
            <Button
              kind="primary"
              icon="add"
              onPress={() =>
                void open(<EditPayment payment={null} isNew settings={settings} words={words} onSaved={openOne} />, {
                  name: "new insurance payment",
                })
              }
              {...missing("InsPayCreate")}
            >
              Add
            </Button>
          </>
        }
      >
        <Segments
          label="View"
          value={filter.partialOnly ? "partial" : "all"}
          segments={[
            { value: "all", text: "All" },
            { value: "partial", text: `Partial ${partial}` },
          ]}
          onChange={(view) => change({ partialOnly: view === "partial" })}
        />
      </PageHead>
      <div className={styles.filters}>
        <Days from={from} to={to} onDays={(from, to) => change({ from, to })} />
        <Find label="Carrier" value={filter.carrier} onChange={(carrier) => change({ carrier })} />
        {words.clinics.length > 0 && choices("clinic", "All clinics", words.clinics)}
        {choices("group", "All groups", words.defs("ClaimPaymentGroups"))}
      </div>
      {answer.error && !answer.data ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !answer.data ? (
        <Loading>Loading the payments</Loading>
      ) : (
        <>
          <div className={styles.list} aria-busy={answer.isPlaceholderData}>
            <Grid
              label="Insurance payments"
              rows={rows}
              columns={columns}
              rowKey={rowKey}
              startsAtEnd
              onOpen={({ ClaimPaymentNum }) => openOne(ClaimPaymentNum)}
              menu={([one]) =>
                one ? [{ text: "Open", icon: "open", keys: "Enter", onSelect: () => openOne(one.ClaimPaymentNum) }] : []
              }
              empty="No insurance payments in these days."
            />
          </div>
          <Foot>
            <span>
              <strong>{rows.length}</strong> {rows.length === 1 ? "payment" : "payments"}
            </span>
            <span>
              <strong>{showMoney(list.sumOf(rows))}</strong> together
            </span>
            {older.error !== null && <span role="alert">{wordsFor(older.error)}</span>}
            {older.hasOlder && (
              <Button busy={older.isReading} onPress={older.readOlder}>
                Show older
              </Button>
            )}
          </Foot>
        </>
      )}
    </div>
  );
}

function columnsOf(words: Words, isNarrow: boolean, isUpright: boolean): readonly Column<list.PaymentRow>[] {
  const less = isNarrow && { isExtra: true };
  const least = isUpright && { isExtra: true };
  return [
    {
      id: "date",
      head: "Date",
      width: 84,
      isFixed: true,
      text: ({ CheckDate }) => shortDate(CheckDate),
      sortBy: ({ CheckDate }) => CheckDate ?? "",
    },
    { id: "type", head: "Type", width: 90, text: ({ PayType = null }) => words.def(PayType) },
    {
      id: "amount",
      head: "Amount",
      width: 84,
      align: "right",
      text: ({ CheckAmt = 0 }) => showMoney(toCents(CheckAmt)),
      sortBy: ({ CheckAmt = 0 }) => toCents(CheckAmt),
    },
    {
      id: "partial",
      head: "Partial",
      width: 84,
      text: ({ IsPartial }) => (IsPartial ? "Partial" : ""),
      show: ({ IsPartial }) => (IsPartial ? <Status kind="attention">Partial</Status> : ""),
    },
    {
      id: "carrier",
      head: "Carrier",
      width: 150,
      grow: 2,
      text: ({ CarrierName = "" }) => CarrierName,
      look: () => ({ isBold: true }),
    },
    { id: "group", head: "PayGroup", width: 84, ...least, text: ({ PayGroup = null }) => words.def(PayGroup) },
    ...(words.clinics.length > 0
      ? [
          {
            id: "clinic",
            head: "Clinic",
            width: 90,
            ...less,
            text: ({ ClinicNum = null }: list.PaymentRow) => words.clinic(ClinicNum),
          },
        ]
      : []),
    { id: "note", head: "Note", width: 160, grow: 3, ...least, text: ({ Note = "" }) => Note },
    { id: "scanned", head: "Scanned", width: 64, align: "center", text: ({ HasEob }) => (HasEob ? "Yes" : "") },
  ];
}
