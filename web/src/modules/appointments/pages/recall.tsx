// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is due for a recall, who was reminded, and whom to win back: the Recall List of the Windows app.
import { useRouter } from "@tanstack/react-router";
import { type RefObject, useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { isPrefOn, useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { daysOnPaper, PrintList, type PrintListProps } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { nameOf, usePatient } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { type Day, dayWords, shortDate, timeText, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import type { GridHandle } from "../../../ui/grid/Grid";
import { MenuButton } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { Empty, Loading } from "../../../ui/States";
import { minutesOf } from "../book/answers";
import { useUsualClinic } from "../clinicFilter";
import { useMaking } from "../patient/useMaking";
import { DueList, definition, type Named, named, PeopleGrid, typeOf, useEmail } from "../recall/DueList";
import { ReactivationPanel } from "../recall/ReactivationPanel";
import { RecallFilters } from "../recall/RecallFilters";
import {
  addressFor,
  contactOf,
  countOf,
  type Due,
  type Filter,
  filterOf,
  type Lost,
  most,
  type Part,
  queryDue,
  queryLost,
  queryReminded,
  type Reminded,
  wayText,
} from "../recall/rows";
import { StatusPanel } from "../recall/StatusPanel";
import { UndoDialog } from "../recall/UndoDialog";
import { useScheduling } from "../recall/useScheduling";
import styles from "./lists.module.css";

const none: readonly never[] = [];
const partNames: Readonly<Record<Part, string>> = { due: "Due", reminded: "Reminded", reactivation: "Reactivation" };

/** On paper, with the titles and the entries of the old window. */
const papers: Readonly<Record<Part, Pick<PrintListProps, "title" | "log">>> = {
  due: { title: "Recall List", log: { Kind: "RecallList" } },
  reminded: { title: "Recall List: reminded", log: { Kind: "RecallList" } },
  reactivation: { title: "Reactivation List", log: { Kind: "ReactivationList" } },
};

export default function Recall() {
  const today = useToday();
  const [address, setAddress] = useAddress();
  const panel = useSidePanel();
  const openPanel = useOpenPanel();
  const grid = useRef<GridHandle>(null);
  const { missing } = useRights();
  const needed = missing("AppointmentsModule");
  const { lists, error: wrong, refetch } = useLists(...named);
  const hasLost = lists !== undefined && isPrefOn(lists.Prefs, "ShowFeatureReactivations");
  const part: Part = address.list === "reminded" || (address.list === "reactivation" && hasLost) ? address.list : "due";
  const prefs = lists?.Prefs ?? none;
  const known = useUsualClinic(lists?.Prefs);
  const usualClinic = known ?? null;
  const filter = useMemo(
    () => filterOf(part, address, prefs, today, usualClinic),
    [part, address, prefs, today, usualClinic],
  );
  const isOn = !needed.needs && known !== undefined;
  const how = { keepsLast: true, isReread: true };
  const due = useApi("listRecallList", { Query: queryDue(filter) }, { ...how, isOn: isOn && part === "due" });
  const reminded = useApi(
    "listRecallReminders",
    { Query: queryReminded(filter) },
    { ...how, isOn: isOn && part === "reminded" },
  );
  const lost = useApi(
    "listReactivationList",
    { Query: queryLost(filter, prefs) },
    { ...how, isOn: isOn && part === "reactivation" },
  );
  const answer = { due, reminded, reactivation: lost }[part];
  const error = wrong ?? (answer.data ? null : answer.error);
  const total = answer.data?.data.Count ?? 0;
  const count = countOf(part, filter, prefs, today, usualClinic);
  const short = (day: Day | null) => (day ? dayWords(day, today) : "");
  const [isUndoing, setUndoing] = useState(false);
  const range =
    filter.from && filter.to
      ? `${short(filter.from)} – ${short(filter.to)}`
      : filter.from
        ? `from ${short(filter.from)}`
        : filter.to
          ? `until ${short(filter.to)}`
          : "all dates";
  return (
    <div className={styles.page}>
      {isUndoing && <UndoDialog onClose={() => setUndoing(false)} />}
      <PageHead
        title="Recall"
        actions={
          <>
            <Button
              iconAfter="down"
              {...needed}
              onPress={() =>
                lists &&
                void panel.open(
                  <RecallFilters
                    part={part}
                    filter={filter}
                    usual={filterOf(part, {}, prefs, today, usualClinic)}
                    prefs={prefs}
                    onDone={(next) => setAddress(addressFor(part, next, prefs, today, usualClinic))}
                    onClose={panel.close}
                  />,
                  { name: `filters ${part}` },
                )
              }
            >
              {count > 0 ? `Filters: ${count}` : "All filters"}
            </Button>
            <PrintList
              grid={grid}
              {...papers[part]}
              about={[daysOnPaper(filter.from, filter.to)]}
              isAcross
              isRead={answer.data !== undefined && !answer.isPlaceholderData}
              {...needed}
            />
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                {
                  text: "Report",
                  note: "All in the list, with the columns that you choose",
                  ...missing("UserQuery"),
                  ...(part !== "due"
                    ? { why: "It is made of the recalls that are due." }
                    : total === 0 && { why: "There are no patients in the recall list." }),
                  onSelect: () =>
                    void openPanel("report", { RecallNums: (due.data?.data.Items ?? []).map((one) => one.RecallNum) }),
                },
                "line" as const,
                {
                  text: "Undo",
                  note: "Deletes the commlogs of the reminders of one day",
                  ...missing("SecurityAdmin"),
                  onSelect: () => setUndoing(true),
                },
              ]}
            >
              More for the recall list
            </MenuButton>
          </>
        }
      >
        <Segments<Part>
          label="Which"
          value={part}
          segments={(["due", "reminded", ...(hasLost ? (["reactivation"] as const) : [])] as const).map((value) => ({
            value,
            text: value === part && answer.data ? `${partNames[value]} ${total}` : partNames[value],
          }))}
          onChange={(next) =>
            setAddress({
              ...Object.fromEntries(Object.keys(address).map((name) => [name, undefined])),
              clinic: address.clinic,
              list: next === "due" ? undefined : next,
            })
          }
        />
        <span>{range}</span>
      </PageHead>
      {needed.needs ? (
        <Empty title="Nothing to show">
          <p>{blockedText(needed)}</p>
        </Empty>
      ) : error ? (
        <NotRead
          error={error}
          onRetry={() => {
            refetch();
            if (answer.error) void answer.refetch();
          }}
        />
      ) : answer.data && lists ? (
        <>
          {total > most && (
            <Bar kind="info">{`The first ${most.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} are shown. Use the filters for the others.`}</Bar>
          )}
          {part === "due" && due.data && (
            <DueList
              grid={grid}
              rows={due.data.data.Items as readonly Due[]}
              {...{ filter, lists }}
              isOld={due.isPlaceholderData}
            />
          )}
          {part === "reminded" && reminded.data && (
            <RemindedList
              grid={grid}
              rows={reminded.data.data.Items as readonly Reminded[]}
              lists={lists}
              isOld={reminded.isPlaceholderData}
            />
          )}
          {part === "reactivation" && lost.data && (
            <LostList
              grid={grid}
              rows={lost.data.data.Items as readonly Lost[]}
              {...{ filter, lists }}
              isOld={lost.isPlaceholderData}
            />
          )}
        </>
      ) : (
        <Loading />
      )}
    </div>
  );
}

function RemindedList({
  grid,
  rows,
  lists,
  isOld,
}: {
  grid: RefObject<GridHandle | null>;
  rows: readonly Reminded[];
  lists: Named;
  isOld: boolean;
}) {
  const isUpright = useMedia(upright);
  const columns = useMemo(
    (): readonly Column<Reminded>[] => [
      {
        id: "sent",
        head: "Date Time Sent",
        width: 140,
        text: ({ DateTimeSent }) => `${shortDate(DateTimeSent.slice(0, 10))} ${timeText(minutesOf(DateTimeSent))}`,
        sortBy: (row) => row.DateTimeSent,
      },
      { id: "patient", head: "Patient", width: 150, grow: 1, text: nameOf, look: () => ({ isBold: true }) },
      { id: "way", head: "Reminder Type", width: 140, text: wayText },
      {
        id: "age",
        head: "Age",
        width: 40,
        ...(isUpright && { isExtra: true }),
        text: (row) => String(row.AgeYears ?? ""),
      },
      {
        id: "due",
        head: "Due Date",
        width: 84,
        text: (row) => shortDate(row.DateDue),
        sortBy: (row) => row.DateDue ?? "",
      },
      { id: "type", head: "Recall Type", width: 110, text: (row) => typeOf(lists, row.RecallTypeNum) },
      { id: "status", head: "Recall Status", width: 120, text: (row) => definition(lists, row.RecallStatus) },
    ],
    [lists, isUpright],
  );
  return (
    <PeopleGrid
      grid={grid}
      label="Patients who were reminded"
      rows={rows}
      columns={columns}
      rowKey={(row) => `${row.CommlogNum} ${row.WebSchedRecallNum}`}
      isOld={isOld}
      empty="Nobody was reminded in these days."
      menu={() => []}
    />
  );
}

function LostList({
  grid,
  rows,
  filter,
  lists,
  isOld,
}: {
  grid: RefObject<GridHandle | null>;
  rows: readonly Lost[];
  filter: Filter;
  lists: Named;
  isOld: boolean;
}) {
  const { missing } = useRights();
  const openPanel = useOpenPanel();
  const router = useRouter();
  const { select } = usePatient();
  const beforeMaking = useMaking();
  const { toBook } = useScheduling();
  const { open } = useSidePanel();
  const isUpright = useMedia(upright);
  const { isGrouped } = filter;
  const email = useEmail(
    false,
    filter,
    lists,
    rows,
    (row) => row.PatNum,
    (row) => row.ReactivationStatus,
  );
  const columns = useMemo((): readonly Column<Lost>[] => {
    const less = isUpright && { isExtra: true };
    return [
      {
        id: "seen",
        head: "Last Seen",
        width: 84,
        text: (row) => shortDate(row.DateLastSeen),
        sortBy: (row) => row.DateLastSeen ?? "",
      },
      { id: "patient", head: "Patient", width: 150, grow: 1, text: nameOf, look: () => ({ isBold: true }) },
      { id: "age", head: "Age", width: 40, text: (row) => String(row.AgeYears ?? "") },
      {
        id: "provider",
        head: "Provider",
        width: 84,
        ...less,
        text: (row) => lists.Providers.find((one) => one.ProvNum === row.PriProv)?.Abbr ?? "",
      },
      { id: "billing", head: "Billing Type", width: 110, ...less, text: (row) => definition(lists, row.BillingType) },
      {
        id: "count",
        head: "#Contacts",
        width: 72,
        align: "right",
        text: (row) => String(row.NumContacts),
        sortBy: (row) => row.NumContacts,
      },
      {
        id: "last",
        head: "Last Contact",
        width: 92,
        text: (row) => shortDate(row.DateTimeLastContact?.slice(0, 10)),
        sortBy: (row) => row.DateTimeLastContact ?? "",
      },
      {
        id: "contact",
        head: "Reach by",
        width: 150,
        text: (row) => contactOf(row, row.GuarantorEmail ?? "", isGrouped),
      },
      { id: "status", head: "Status", width: 100, text: (row) => definition(lists, row.ReactivationStatus) },
      {
        id: "note",
        head: "Note",
        width: 140,
        grow: 1,
        isWrapped: true,
        ...less,
        text: (row) => [row.DoNotContact && "Do Not Contact", row.ReactivationNote].filter(Boolean).join(". "),
      },
    ];
  }, [lists, isGrouped, isUpright]);
  const whyOne = (chosen: readonly Lost[]): Blocked => {
    const right = missing("AppointmentCreate");
    return right.needs || right.why || chosen.length === 1 ? right : { why: "Please select only one patient first." };
  };
  /** It has no time yet and goes on the pinboard, unless one that waits is used. */
  const make = async (number: number) => {
    const made = await beforeMaking(number);
    if (!made) return;
    if (made.AptNum === null) void openPanel("appointment", { PatNum: made.PatNum });
    else await toBook(made.PatNum, [made.AptNum], null);
  };
  const edit = (row: Lost) => void open(<ReactivationPanel row={row} />, { name: `reactivation ${row.PatNum}` });
  const ask = (chosen: readonly Lost[], hasStatus: boolean) =>
    void open(
      <StatusPanel
        rows={chosen.map((row) => ({
          PatNum: row.PatNum,
          RecallNum: null,
          name: nameOf(row),
          about: `last seen ${shortDate(row.DateLastSeen)}`,
        }))}
        isRecall={false}
        hasStatus={hasStatus}
      />,
    );
  return (
    <PeopleGrid
      grid={grid}
      label="Patients to win back"
      rows={rows}
      columns={columns}
      rowKey={(row) => row.PatNum}
      isOld={isOld}
      email={email}
      onOpen={edit}
      empty="There is nobody to win back."
      menu={(chosen) => [
        { text: "Schedule Patient", ...whyOne(chosen), onSelect: () => chosen[0] && void make(chosen[0].PatNum) },
        {
          text: "Schedule Family",
          note: "On the page of their appointments",
          ...whyOne(chosen),
          onSelect: () => {
            const [one] = chosen;
            if (one) void select(one.PatNum).then(() => router.history.push(`/patients/${one.PatNum}/appointments`));
          },
        },
        "line",
        { text: "Set Status", onSelect: () => ask(chosen, true) },
        { text: "Commlog", ...missing("CommlogCreate"), onSelect: () => ask(chosen, false) },
      ]}
      actions={(chosen) => (
        <>
          <Button kind="primary" onPress={() => ask(chosen, true)}>
            Set Status
          </Button>
          <Button onPress={() => ask(chosen, false)} {...missing("CommlogCreate")}>
            Commlog
          </Button>
        </>
      )}
    />
  );
}
