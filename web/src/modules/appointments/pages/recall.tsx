// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is due for a recall, who was reminded, and whom to win back: the Recall List of the Windows app.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useMemo, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { later } from "../../../app/later";
import { isPrefOn, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { nameOf, usePatient } from "../../../app/patient";
import { pin } from "../../../app/pins";
import { addressFor as pageFor } from "../../../app/places";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { type Day, dayWords, shortDate, timeText, useToday } from "../../../ui/dates";
import type { Arrangement, Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { Empty, Failed, Loading } from "../../../ui/States";
import { minutesOf } from "../book/answers";
import { ReactivationPanel } from "../recall/ReactivationPanel";
import { RecallFilters } from "../recall/RecallFilters";
import {
  addressFor,
  columnNames,
  contactOf,
  countOf,
  type Due,
  type Filter,
  filterOf,
  intervalText,
  isProphyOrPerio,
  type Lost,
  most,
  type Part,
  queryDue,
  queryLost,
  queryReminded,
  type Reminded,
  skippedText,
  wayText,
} from "../recall/rows";
import { type Marked, StatusPanel } from "../recall/StatusPanel";
import { UndoDialog } from "../recall/UndoDialog";
import { useMail } from "../recall/useMail";
import styles from "./lists.module.css";

const none: readonly never[] = [];
const partNames: Readonly<Record<Part, string>> = { due: "Due", reminded: "Reminded", reactivation: "Reactivation" };
const named = [
  "Prefs",
  "Defs",
  "RecallTypes",
  "DisplayFields",
  "Providers",
  "Clinics",
  "LanguagePats",
  "EmailAddresses",
] as const;
type Named = NonNullable<ReturnType<typeof useLists<(typeof named)[number]>>["lists"]>;

export default function Recall() {
  const today = useToday();
  const [address, setAddress] = useAddress();
  const panel = useSidePanel();
  const { missing } = useRights();
  const needed = missing("AppointmentsModule");
  const { lists, error: wrong, refetch } = useLists(...named);
  const hasLost = lists !== undefined && isPrefOn(lists.Prefs, "ShowFeatureReactivations");
  const part: Part = address.list === "reminded" || (address.list === "reactivation" && hasLost) ? address.list : "due";
  const prefs = lists?.Prefs ?? none;
  const filter = useMemo(() => filterOf(part, address, prefs, today), [part, address, prefs, today]);
  const isOn = !needed.needs && lists !== undefined;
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
  const trouble = error ? troubleOf(error) : null;
  const total = answer.data?.data.Count ?? 0;
  const count = countOf(part, filter, prefs, today);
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
                    usual={filterOf(part, {}, prefs, today)}
                    prefs={prefs}
                    onDone={(next) => setAddress(addressFor(part, next, prefs, today))}
                    onClose={panel.close}
                  />,
                  { name: `filters ${part}` },
                )
              }
            >
              {count > 0 ? `Filters: ${count}` : "All filters"}
            </Button>
            <Button icon="print" why={later}>
              Print
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                ...["Labels", "Postcards", "Report"].map((text) => ({ text, why: later, onSelect: () => {} })),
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
      ) : trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            refetch();
            if (answer.error) void answer.refetch();
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : answer.data && lists ? (
        <>
          {total > most && (
            <Bar kind="info">{`The first ${most.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} are shown. Use the filters for the others.`}</Bar>
          )}
          {part === "due" && due.data && (
            <DueList
              rows={due.data.data.Items as readonly Due[]}
              {...{ filter, lists }}
              isOld={due.isPlaceholderData}
            />
          )}
          {part === "reminded" && reminded.data && (
            <RemindedList
              rows={reminded.data.data.Items as readonly Reminded[]}
              lists={lists}
              isOld={reminded.isPlaceholderData}
            />
          )}
          {part === "reactivation" && lost.data && (
            <LostList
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

/** What the three lists share: one grid, the patient's pages in the menu, and the family that stands out. */
function PeopleGrid<Row extends { PatNum: number; Guarantor?: number | null }>({
  label,
  rows,
  columns,
  rowKey,
  isOld,
  menu,
  actions,
  email,
  onOpen,
  empty,
}: {
  label: string;
  rows: readonly Row[];
  columns: readonly Column<Row>[];
  rowKey: (row: Row) => Key;
  isOld: boolean;
  menu: (rows: readonly Row[]) => MenuEntries;
  actions?: (rows: readonly Row[]) => ReactNode;
  /** Of those that can be written to: how many it is for when none are marked. */
  email?: { count: number; why: Blocked; run: (marked: readonly Row[]) => Promise<void> };
  /** Otherwise the family's page opens, where the recalls and their edit stand. */
  onOpen?: (row: Row) => void;
  empty: string;
}) {
  const [arrangement, setArrangement] = useState<Arrangement>({});
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const { select } = usePatient();
  const router = useRouter();
  const { missing } = useRights();
  const [only] = selected.size === 1 ? rows.filter((row) => selected.has(rowKey(row))) : [];
  const family = only?.Guarantor;
  const isAlone = !family || rows.filter((row) => row.Guarantor === family).length < 2;
  const go = (place: string, row: Row) => router.history.push(pageFor(place, "", row.PatNum) ?? "/");
  const all = (chosen: readonly Row[]): MenuEntries => {
    const last = chosen.at(-1);
    if (!last) return [];
    return [
      ...menu(chosen),
      ...(email ? [{ text: "Email", ...email.why, onSelect: () => void email.run(chosen) }] : []),
      "line",
      { text: "Select Patient", onSelect: () => void select(last.PatNum) },
      { text: "Go to Family", ...missing("FamilyModule"), onSelect: () => go("family", last) },
      { text: "Go to Account", ...missing("AccountModule"), onSelect: () => go("account", last) },
      { text: "See Chart", ...missing("ChartModule"), onSelect: () => go("chart", last) },
    ];
  };
  return (
    <>
      {email && (
        <div className={styles.tools}>
          <Button icon="mail" {...email.why} onPress={() => void email.run([])}>
            {`Email: ${email.count}`}
          </Button>
          <span className={styles.quiet}>Those without a status who want it so. Or mark the rows yourself.</span>
        </div>
      )}
      <div className={styles.list} aria-busy={isOld}>
        <Grid
          label={label}
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          selection="many"
          hasChecks
          selected={selected}
          onSelect={setSelected}
          arrangement={arrangement}
          onArrange={setArrangement}
          rowLook={(row) => (!isAlone && row.Guarantor === family ? { strip: "#c0262d" } : undefined)}
          onOpen={onOpen ?? ((row) => go("family", row))}
          menu={all}
          {...(actions && {
            actions: (chosen: readonly Row[]) => (
              <>
                {actions(chosen)}
                {email && (
                  <Button icon="mail" {...email.why} onPress={() => void email.run(chosen)}>
                    Email
                  </Button>
                )}
                <MenuButton icon="more" iconOnly entries={all(chosen)}>
                  More for the selected rows
                </MenuButton>
              </>
            ),
          })}
          empty={empty}
        />
      </div>
    </>
  );
}

/** For the button above either list. */
function useEmail<Row extends { PreferRecallMethod: Due["PreferRecallMethod"] }>(
  isRecall: boolean,
  { isGrouped }: Filter,
  lists: Named,
  rows: readonly Row[],
  keyOf: (row: Row) => number,
  statusOf: (row: Row) => number | null,
) {
  const { missing } = useRights();
  const { mail, whyNot } = useMail(isRecall, isGrouped, lists);
  const usual = rows.filter((row) => !statusOf(row) && row.PreferRecallMethod === "Email");
  const right = missing("EmailSend");
  return {
    count: usual.length,
    why: right.needs || right.why ? right : whyNot ? { why: whyNot } : {},
    run: (marked: readonly Row[]) => mail(marked.map(keyOf), usual.map(keyOf)),
  };
}

const definition = (lists: Named, number: number | null | undefined) =>
  lists.Defs.find((one) => one.DefNum === number)?.ItemName ?? "";
const typeOf = (lists: Named, number: number | null | undefined) =>
  lists.RecallTypes.find((one) => one.RecallTypeNum === number)?.Description ?? "";

function DueList({
  rows,
  filter,
  lists,
  isOld,
}: {
  rows: readonly Due[];
  filter: Filter;
  lists: Named;
  isOld: boolean;
}) {
  const { missing } = useRights();
  const { open } = useSidePanel();
  const openPanel = useOpenPanel();
  const router = useRouter();
  const memory = useQueryClient();
  const today = useToday();
  const tell = useTell();
  const { select } = usePatient();
  const one = useSave("createRecallAppointment");
  const family = useSave("createFamilyRecallAppointments");
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const { isGrouped } = filter;

  const email = useEmail(
    true,
    filter,
    lists,
    rows,
    (row) => row.RecallNum,
    (row) => row.RecallStatus,
  );

  const columns = useMemo((): readonly Column<Due>[] => {
    const own = columnNames(lists.DisplayFields);
    const all: readonly (Column<Due> & { old: string })[] = [
      {
        old: "Due Date",
        id: "due",
        head: "Due",
        width: 84,
        text: (row) => shortDate(row.DateDue),
        sortBy: (row) => row.DateDue ?? "",
      },
      {
        old: "Patient",
        id: "patient",
        head: "Patient",
        width: 150,
        grow: 1,
        text: nameOf,
        look: () => ({ isBold: true }),
      },
      { old: "Age", id: "age", head: "Age", width: 40, text: (row) => String(row.AgeYears ?? "") },
      { old: "Type", id: "type", head: "Type", width: 90, text: (row) => typeOf(lists, row.RecallTypeNum) },
      {
        old: "Interval",
        id: "interval",
        head: "Interval",
        width: 64,
        ...(isNarrow && { isExtra: true }),
        text: (row) => intervalText(row.RecallInterval),
      },
      {
        old: "#Remind",
        id: "reminders",
        head: "#Remind",
        width: 64,
        align: "right",
        text: (row) => (row.NumReminders ? String(row.NumReminders) : ""),
        sortBy: (row) => row.NumReminders,
      },
      {
        old: "LastRemind",
        id: "last",
        head: "LastRemind",
        width: 84,
        ...(isUpright && { isExtra: true }),
        text: (row) => shortDate(row.DateLastReminder?.slice(0, 10)),
        sortBy: (row) => row.DateLastReminder ?? "",
      },
      {
        old: "Contact",
        id: "contact",
        head: "Reach by",
        width: 150,
        text: (row) => contactOf(row, row.GuarantorEmail ?? "", isGrouped),
      },
      {
        old: "Status",
        id: "status",
        head: "Status",
        width: 100,
        text: (row) => definition(lists, row.RecallStatus),
      },
      {
        old: "Note",
        id: "note",
        head: "Note",
        width: 140,
        grow: 1,
        isWrapped: true,
        ...(isUpright && { isExtra: true }),
        text: (row) => row.Note,
      },
      {
        old: "BillingType",
        id: "billing",
        head: "Billing Type",
        width: 110,
        ...(own.length === 0 && { isExtra: true }),
        text: (row) => definition(lists, row.BillingType),
      },
      {
        old: "Carrier Name",
        id: "carrier",
        head: "Carrier Name",
        width: 130,
        ...(own.length === 0 && { isExtra: true }),
        text: (row) => (row.CarrierNames ?? []).join(", "),
      },
    ];
    if (own.length === 0) return all;
    // Those that the practice has chosen, in its order; the others are in the menu of a head.
    return [
      ...own.flatMap((name) => all.find((column) => column.old === name) ?? []),
      ...all.filter((column) => !own.includes(column.old)).map((column) => ({ ...column, isExtra: true })),
    ];
  }, [lists, isGrouped, isNarrow, isUpright]);

  /** The appointments wait on the pinboard, and a time is looked for from the day on that they are due. */
  const toBook = async (row: Due, AptNums: readonly number[], dateDue: Day | null) => {
    void memory.invalidateQueries({ queryKey: ["listRecallList"] });
    for (const number of [...AptNums].reverse()) pin(number);
    await select(row.PatNum);
    const isAhead = dateDue !== null && dateDue > today;
    router.history.push(`/appointments/book${isAhead ? `?date=${dateDue}` : ""}`);
    if (AptNums[0] !== undefined) await openPanel("appointment-search", { AptNum: AptNums[0] });
  };
  const failed = (error: unknown) => {
    const { title, text } = troubleOf(error);
    tell({ kind: "danger", text: `${title}. ${text}`.replaceAll("..", ".") });
  };
  const schedule = async (row: Due) => {
    const saved = await one.save({ Body: { PatNum: row.PatNum, RecallNum: row.RecallNum } });
    if (!saved.ok) failed(saved.error);
    else if (saved.data.Appointment?.AptNum) await toBook(row, [saved.data.Appointment.AptNum], row.DateDue);
  };
  const scheduleFamily = async (row: Due) => {
    const saved = await family.save({ Body: { PatNum: row.PatNum } });
    if (!saved.ok) {
      failed(saved.error);
      return;
    }
    const { Items, Skipped = [] } = saved.data;
    // That one member has no recall is nothing to say; that one may not be scheduled is.
    const told = Skipped.filter((each) => each.Reason !== "no_recall_due");
    if (Items.length === 0)
      tell({ kind: "info", text: told[0] ? `${skippedText(told[0].Reason)}.` : "No recall is due." });
    else if (told.length > 0)
      tell({
        kind: "warning",
        text: `Family members skipped: ${told.length}. ${[...new Set(told.map((each) => skippedText(each.Reason)))].join(". ")}.`,
      });
    const numbers = Items.flatMap((each) => each.Appointment.AptNum ?? []);
    if (numbers.length > 0) await toBook(row, numbers, Items.at(-1)?.DateDue ?? null);
  };
  const marked = (chosen: readonly Due[]): Marked[] =>
    chosen.map((row) => ({
      PatNum: row.PatNum,
      RecallNum: row.RecallNum,
      name: nameOf(row),
      about:
        row.NumReminders === 0
          ? "never reminded"
          : `reminded ${row.NumReminders} ${row.NumReminders === 1 ? "time" : "times"}`,
    }));
  const ask = (chosen: readonly Due[], hasStatus: boolean) =>
    void open(<StatusPanel rows={marked(chosen)} isRecall hasStatus={hasStatus} />);
  const create = missing("AppointmentCreate");
  const whyOne = (chosen: readonly Due[]) =>
    create.needs || create.why ? create : chosen.length === 1 ? {} : { why: "Please select one patient first." };
  const whyFamily = (chosen: readonly Due[]) => {
    const why = whyOne(chosen);
    const [row] = chosen;
    if (why.needs || why.why || !row) return why;
    return isProphyOrPerio(row.RecallTypeNum, lists.Prefs)
      ? {}
      : { why: "Only recall types of Prophy or Perio can be scheduled for families." };
  };
  return (
    <PeopleGrid
      label="Recalls that are due"
      rows={rows}
      columns={columns}
      rowKey={(row) => row.RecallNum}
      isOld={isOld}
      email={email}
      empty="No recall is due in these days."
      menu={(chosen) => [
        { text: "Schedule Patient", ...whyOne(chosen), onSelect: () => chosen[0] && void schedule(chosen[0]) },
        { text: "Schedule Family", ...whyFamily(chosen), onSelect: () => chosen[0] && void scheduleFamily(chosen[0]) },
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

function RemindedList({ rows, lists, isOld }: { rows: readonly Reminded[]; lists: Named; isOld: boolean }) {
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
  rows,
  filter,
  lists,
  isOld,
}: {
  rows: readonly Lost[];
  filter: Filter;
  lists: Named;
  isOld: boolean;
}) {
  const { missing } = useRights();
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
      label="Patients to win back"
      rows={rows}
      columns={columns}
      rowKey={(row) => row.PatNum}
      isOld={isOld}
      email={email}
      onOpen={edit}
      empty="There is nobody to win back."
      menu={(chosen) => [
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
