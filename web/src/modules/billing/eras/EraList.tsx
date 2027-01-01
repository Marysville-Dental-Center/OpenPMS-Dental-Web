// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of ERAs, its filters, and posting several of them.
import { useMemo, useState } from "react";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { shortDate, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { type MarkKind, Status as StatusMark } from "../../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { MoneyField } from "../../../ui/MoneyField";
import { showMoney } from "../../../ui/money";
import { Segments } from "../../../ui/Segments";
import { Empty, Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { Days, Find, Foot, Trouble, useGo, wordsFor } from "../parts";
import { useOlder } from "../useOlder";
import { useOpened } from "../useOpened";
import { amountText, centsOf } from "./amounts";
import * as list from "./list";
import { usePosting } from "./usePosting";

const rowKey = ({ EtransNum }: list.EraRow) => EtransNum ?? 0;
const statusKinds: Partial<Record<list.Status, MarkKind>> = {
  Unprocessed: "danger",
  Partial: "attention",
  NotFinalized: "accent",
};
const statusKind = (status: list.Status | undefined): MarkKind =>
  list.isFinalized(status) ? "good" : (statusKinds[status ?? "None"] ?? "plain");
const nothing: readonly never[] = [];

export function EraList({ words }: { words: Words }) {
  const today = useToday();
  const go = useGo();
  const { missing } = useRights();
  const [filter, setFilter] = useState(() => list.firstFilter(today));
  // Without it the list is read only when somebody asks for it.
  const [isWanted, setWanted] = useState(words.isOn("EraRefreshOnLoad"));
  const query = useMemo(() => list.queryOf(filter), [filter]);
  const asked = query ?? { DateFrom: filter.from, DateTo: filter.to };
  const opening = useOpened("getEraList", { Query: asked }, isWanted);
  const answer = useApi("getEraList", { Query: asked }, { isOn: opening.isDone && query !== null, keepsLast: true });
  const older = useOlder("getEraList", asked, query ? answer.data?.data : undefined);
  const rows = useMemo(
    () => older.parts.reduce<readonly list.EraRow[]>((all, { Items }) => list.withOlder(all, Items), nothing),
    [older.parts],
  );
  const change = (more: Partial<list.Filter>) => setFilter({ ...filter, ...more });
  const posting = usePosting(async () => void (await answer.refetch()));
  const error = opening.error ?? (answer.data ? null : answer.error);
  const { count, amount, unread } = list.togetherOf(rows);
  return (
    <div className={styles.page}>
      <PageHead
        title="ERAs"
        actions={
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              {
                text: "Auto Processed Report",
                onSelect: () => go("/reports/eras-automatically-processed"),
                ...missing("Reports"),
              },
              "line",
              ...list.choosable(filter.view).map((status) => ({
                text: `Only ${list.statusText(status)}`,
                isChecked: filter.only?.includes(status) ?? false,
                onSelect: () => change({ only: filter.only?.includes(status) ? null : [status] }),
              })),
              "line",
              ...(words.isOn("EraShowStatusAndClinic")
                ? [
                    {
                      text: "Automatable Carriers Only",
                      isChecked: filter.automatableOnly,
                      onSelect: () => change({ automatableOnly: !filter.automatableOnly }),
                    },
                  ]
                : []),
              { text: "Refresh", onSelect: () => (isWanted ? void answer.refetch() : setWanted(true)) },
            ]}
          >
            More for ERAs
          </MenuButton>
        }
      >
        <Segments
          label="Status"
          value={filter.view}
          segments={list.views.map((view) => ({
            value: view,
            text: view === filter.view && answer.data && query ? `${view} ${count}` : view,
          }))}
          onChange={(view) => change({ view, only: null })}
        />
      </PageHead>
      <Filters words={words} filter={filter} onChange={change} />
      {posting.report && (
        <Bar kind={posting.report.left.length > 0 ? "warning" : "done"} onClose={posting.close}>
          <strong>{`Payments Finalized: ${posting.report.finalized}`}</strong>
          <ul className={styles.lines}>
            {posting.report.left.map(({ era, why }) => (
              <li key={era.EtransNum} className={styles.words}>
                {`${era.PayerName ?? ""}, ${shortDate(era.DateTimeTrans.slice(0, 10))}, ${amountText(era, "InsPaid")}: ${why}`}
              </li>
            ))}
          </ul>
        </Bar>
      )}
      {!isWanted ? (
        <Empty title="Choose what you look for">
          <Button kind="primary" onPress={() => setWanted(true)}>
            Show the ERAs
          </Button>
        </Empty>
      ) : error ? (
        <Trouble error={error} onRetry={opening.error ? opening.retry : () => void answer.refetch()} />
      ) : !answer.data && query ? (
        <Loading>Loading the ERAs</Loading>
      ) : (
        <>
          <Rows words={words} rows={rows} isOld={answer.isPlaceholderData} posting={posting} />
          <Foot>
            <span>
              <strong>{count}</strong> {count === 1 ? "ERA" : "ERAs"}
            </span>
            <span>
              <strong>{showMoney(amount)}</strong> together
            </span>
            {unread > 0 && <span>{`without ${unread} whose amount can't be read`}</span>}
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

function Filters({
  words,
  filter,
  onChange,
}: {
  words: Words;
  filter: list.Filter;
  onChange: (more: Partial<list.Filter>) => void;
}) {
  const settled = (name: "carrier" | "trace" | "controlId", label: string, letters?: number) => (
    <SettledFind
      label={label}
      value={filter[name]}
      letters={letters}
      onSettled={(value) => onChange({ [name]: value })}
    />
  );
  return (
    <div className={styles.filters}>
      <Days from={filter.from} to={filter.to} onDays={(from, to) => onChange({ from, to })} />
      {settled("carrier", "Carrier")}
      {settled("trace", "Check# or EFT Trace#", 20)}
      {words.isOn("EraShowControlIdFilter") && settled("controlId", "Control ID")}
      <MoneyField
        label="Amount from"
        value={filter.amountFrom}
        onChange={() => {}}
        onDone={(amountFrom) => onChange({ amountFrom })}
      />
      <MoneyField
        label="to"
        value={filter.amountTo}
        onChange={() => {}}
        onDone={(amountTo) => onChange({ amountTo })}
      />
      {words.clinics.length > 0 && (
        <MenuButton
          entries={[
            { text: "All clinics", isChecked: !filter.clinics, onSelect: () => onChange({ clinics: null }) },
            ...[{ num: 0, name: "Unassigned" }, ...words.clinics].map(({ num, name }) => ({
              text: name,
              isChecked: filter.clinics?.includes(num) ?? false,
              onSelect: () => onChange({ clinics: [num] }),
            })),
          ]}
        >
          {filter.clinics ? filter.clinics.map((num) => words.clinic(num) || "Unassigned").join(", ") : "All clinics"}
        </MenuButton>
      )}
    </div>
  );
}

/** The server is asked after Enter, or when one leaves the field, and not with each letter. */
function SettledFind({
  label,
  value,
  letters = 14,
  onSettled,
}: {
  label: string;
  value: string;
  letters?: number | undefined;
  onSettled: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  const settle = () => text !== value && onSettled(text);
  return <Find label={label} letters={letters} value={text} onChange={setText} onDone={settle} />;
}

function Rows({
  words,
  rows,
  isOld,
  posting,
}: {
  words: Words;
  rows: readonly list.EraRow[];
  isOld: boolean;
  posting: ReturnType<typeof usePosting>;
}) {
  const go = useGo();
  const { missing } = useRights();
  const today = useToday();
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const columns = useMemo((): readonly Column<list.EraRow>[] => {
    const less = isNarrow && { isExtra: true };
    const least = isUpright && { isExtra: true };
    const hasStatus = words.isOn("EraShowStatusAndClinic");
    return [
      {
        id: "patient",
        head: "Patient Name",
        width: 120,
        grow: 1,
        isFixed: true,
        text: list.patientText,
        look: () => ({ isBold: true }),
      },
      { id: "carrier", head: "Carrier Name", width: 140, grow: 1, text: ({ PayerName = "" }) => PayerName },
      ...(hasStatus
        ? [
            {
              id: "status",
              head: "Status",
              width: 112,
              text: ({ Status }: list.EraRow) => list.statusText(Status),
              show: ({ Status }: list.EraRow) => (
                <StatusMark kind={statusKind(Status)}>{list.statusText(Status)}</StatusMark>
              ),
            },
          ]
        : []),
      {
        id: "date",
        head: "Date",
        width: 82,
        text: ({ DateTimeTrans }) => shortDate(DateTimeTrans.slice(0, 10)),
        sortBy: ({ DateTimeTrans }) => DateTimeTrans,
      },
      {
        id: "amount",
        head: "Amount",
        width: 84,
        align: "right",
        text: (row) => amountText(row, "InsPaid"),
        sortBy: (row) => centsOf(row, "InsPaid"),
        hint: ({ Unreadable }) => Unreadable?.Words,
      },
      ...(hasStatus && words.clinics.length > 0
        ? [
            {
              id: "clinic",
              head: "Clinic",
              width: 84,
              ...less,
              text: (row: list.EraRow) => list.clinicText(row, words.clinic),
            },
          ]
        : []),
      {
        id: "code",
        head: "Code",
        width: 50,
        ...least,
        text: ({ PaymentMethodCode = "" }) => PaymentMethodCode,
      },
      ...(words.isOn("EraShowControlIdFilter")
        ? [
            {
              id: "control",
              head: "ControlID",
              width: 84,
              ...less,
              text: ({ ControlId = "" }: list.EraRow) => ControlId,
            },
          ]
        : []),
      { id: "note", head: "Note", width: 140, grow: 2, ...least, text: ({ Note }) => Note },
    ];
  }, [words, isNarrow, isUpright]);
  const mayPost = posting.missing(missing, today, words.isOn("ShowAutoDeposit"));
  const whyNot = (some: readonly list.EraRow[]) =>
    some.every(({ Status }) => list.canBePosted(Status)) ? mayPost : { why: list.notForPosting };
  const open = ({ EtransNum }: list.EraRow) => go(`/insurance/eras?era=${EtransNum}`);
  const menu = (some: readonly list.EraRow[]): MenuEntries => {
    const [row] = some;
    return [
      ...(row && some.length === 1
        ? [{ text: "Open", icon: "open" as const, keys: "Enter", onSelect: () => open(row) }]
        : []),
      { text: "Auto Process", onSelect: () => void posting.post(some), ...whyNot(some) },
    ];
  };
  return (
    <div className={styles.list} aria-busy={isOld}>
      <Grid
        label="ERAs"
        rows={rows}
        columns={columns}
        rowKey={rowKey}
        selection="many"
        hasChecks
        startsAtEnd
        onOpen={open}
        menu={menu}
        actions={(some) => (
          <Button kind="primary" busy={posting.isPosting} onPress={() => void posting.post(some)} {...whyNot(some)}>
            Auto Process
          </Button>
        )}
        empty="No ERAs in these days."
      />
    </div>
  );
}
