// SPDX-License-Identifier: AGPL-3.0-or-later
// Who comes in the next days, who has said so, and how to reach the others: the Confirmation List of the Windows app.

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type RefObject, useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { defsOf, useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { useTell } from "../../../app/notice";
import { daysOnPaper, PrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { nameOf, usePatient } from "../../../app/patient";
import { pin } from "../../../app/pins";
import { addressFor as pageFor } from "../../../app/places";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Button, blockedText } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { fromArgb } from "../../../ui/colors";
import { type Day, dayWords, longDate, shortDate, timeText, useToday } from "../../../ui/dates";
import type { Arrangement, Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Icon, type IconName } from "../../../ui/Icon";
import { Status } from "../../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { Empty, Loading } from "../../../ui/States";
import { useCalls } from "../act/useCalls";
import { minutesOf } from "../book/answers";
import { useUsualClinic } from "../clinicFilter";
import { ConfirmFilters } from "../confirm/ConfirmFilters";
import { HouseCalls } from "../confirm/HouseCalls";
import { houseCalls } from "../confirm/house-calls";
import {
  contactOf,
  doneStatuses,
  type Filter,
  filterOf,
  type Kind,
  kindNames,
  medicalOf,
  queryFor,
  type Row,
  usualFor,
  type Who,
} from "../confirm/rows";
import { usePost } from "../confirm/usePost";
import { type ReachLists, useReach } from "../confirm/useReach";
import styles from "./lists.module.css";

const none: readonly never[] = [];
/** Above the appointments of a day. */
interface Head {
  day: Day;
  count: number;
}
type Line = Row | Head;
const isHead = (line: Line): line is Head => "day" in line;
const isRow = (line: Line): line is Row => !isHead(line);
const keyOf = (line: Line): Key => (isHead(line) ? line.day : line.AptNum);

export default function Confirmations() {
  const today = useToday();
  const [address, setAddress] = useAddress();
  const { missing } = useRights();
  const needed = missing("AppointmentsModule");
  const { lists, error: wrong, refetch } = useLists("Prefs", "Defs", "Clinics", "Providers", "EmailAddresses");
  const links = useLists("Programs", "ProgramProperties").lists;
  const calls = links ? houseCalls(links.Programs, links.ProgramProperties) : null;
  const [isCalling, setCalling] = useState(false);
  const known = useUsualClinic(lists?.Prefs);
  const usualClinic = known ?? null;
  const filter = useMemo(
    () => filterOf(address, lists?.Prefs ?? none, today, usualClinic),
    [address, lists, today, usualClinic],
  );
  const answer = useApi(
    "listConfirmations",
    { Query: queryFor(filter) },
    { isOn: !needed.needs && known !== undefined, keepsLast: true, isReread: true },
  );
  const panel = useSidePanel();
  const openPanel = useOpenPanel();
  const grid = useRef<GridHandle>(null);
  const error = wrong ?? (answer.data ? null : answer.error);
  const done = useMemo(() => (lists ? doneStatuses(lists) : new Set<number>()), [lists]);
  const items = answer.data?.data.Items ?? none;
  const todo = useMemo(() => items.filter((row) => !done.has(row.Confirmed ?? 0)), [items, done]);
  const counts: Partial<Record<Kind, number>> =
    filter.kind === "todo" || filter.kind === "all" ? { todo: todo.length, all: items.length } : {};
  const count = [filter.provider !== null, filter.clinic !== usualClinic, filter.status !== null].filter(
    Boolean,
  ).length;
  const short = (day: Day) => dayWords(day, today);
  return (
    <div className={styles.page}>
      <PageHead
        title="Confirmations"
        actions={
          <>
            <Button
              iconAfter="down"
              {...needed}
              onPress={() =>
                void panel.open(
                  <ConfirmFilters
                    filter={filter}
                    onDone={(next) => setAddress(next)}
                    prefs={lists?.Prefs ?? none}
                    usualClinic={usualClinic}
                    onClose={panel.close}
                  />,
                  { name: "filters" },
                )
              }
            >
              {count > 0 ? `Filters: ${count}` : "All filters"}
            </Button>
            <PrintList
              grid={grid}
              log={{ Kind: "ConfirmationList" }}
              title="Confirmation List"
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
                  ...(items.length === 0 && { why: "There are no appointments in the list." }),
                  onSelect: () =>
                    void openPanel("report", {
                      AptNums: (filter.kind === "todo" ? todo : items).map(({ AptNum }) => AptNum),
                    }),
                },
                ...(calls
                  ? [
                      {
                        text: "House Calls",
                        note: "The appointments of some days as a file for it",
                        ...needed,
                        onSelect: () => setCalling(true),
                      },
                    ]
                  : []),
              ]}
            >
              More for the confirmations
            </MenuButton>
            {calls && isCalling && <HouseCalls {...calls} onClose={() => setCalling(false)} />}
          </>
        }
      >
        <Segments<Kind>
          label="Which"
          value={filter.kind}
          segments={kindNames.map(({ value, text }) => ({
            value,
            text: counts[value] === undefined ? text : `${text} ${counts[value]}`,
          }))}
          onChange={(kind) => setAddress({ kind: kind === "todo" ? undefined : kind })}
        />
        <span>{filter.from === filter.to ? short(filter.from) : `${short(filter.from)} – ${short(filter.to)}`}</span>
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
        <Rows
          grid={grid}
          rows={filter.kind === "todo" ? todo : items}
          patients={answer.data.data.Patients}
          filter={filter}
          lists={lists}
          isOld={answer.isPlaceholderData}
        />
      ) : (
        <Loading />
      )}
    </div>
  );
}

const icons: Partial<Record<Who["PreferConfirmMethod"], IconName>> = {
  TextMessage: "text",
  Email: "mail",
  Mail: "letter",
  None: "call",
  HmPhone: "call",
  WkPhone: "call",
  WirelessPh: "call",
};

function Rows({
  grid,
  rows,
  patients,
  filter,
  lists,
  isOld,
}: {
  grid: RefObject<GridHandle | null>;
  rows: readonly Row[];
  patients: readonly Who[];
  filter: Filter;
  lists: ReachLists;
  isOld: boolean;
}) {
  const router = useRouter();
  const memory = useQueryClient();
  const tell = useTell();
  const openPanel = useOpenPanel();
  const { select } = usePatient();
  const { missing } = useRights();
  const { isGrouped } = filter;
  const people = useMemo(() => new Map(patients.map((one): [number, Who] => [one.PatNum, one])), [patients]);
  const whoOf = (PatNum: number) => people.get(PatNum);
  const { reach, whyNot } = useReach(lists, whoOf, isGrouped);
  const confirming = useSave("confirmAppointments");
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const [arrangement, setArrangement] = useState<Arrangement>({});
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const chosen = rows.filter((row) => selected.has(row.AptNum));
  const isSorted = Boolean(arrangement.sorting);

  // Families stand together, and so not by days; and somebody's own order has no days either.
  const lines = useMemo((): readonly Line[] => {
    if (isGrouped || isSorted) return rows;
    const days = new Map<Day, Row[]>();
    for (const row of rows) {
      const day = row.AptDateTime?.slice(0, 10) ?? "";
      days.set(day, [...(days.get(day) ?? []), row]);
    }
    return [...days].flatMap(([day, all]): Line[] => [{ day, count: all.length }, ...all]);
  }, [rows, isGrouped, isSorted]);

  const columns = useMemo((): readonly Column<Line>[] => {
    const less = isNarrow && { isExtra: true };
    const least = isUpright && { isExtra: true };
    const of = (say: (row: Row, who: Who | undefined) => string) => (line: Line) =>
      isHead(line) ? "" : say(line, people.get(line.PatNum));
    const contact = (who: Who | undefined) => (who ? contactOf(who, people.get(who.Guarantor), isGrouped) : undefined);
    const status = (row: Row) => lists.Defs.find((one) => one.DefNum === row.Confirmed);
    return [
      {
        id: "time",
        head: isGrouped || isSorted ? "Date Time" : "Time",
        width: isGrouped || isSorted ? 140 : 76,
        isFixed: true,
        text: of(({ AptDateTime }) =>
          [(isGrouped || isSorted) && shortDate(AptDateTime?.slice(0, 10)), timeText(minutesOf(AptDateTime))]
            .filter(Boolean)
            .join(" "),
        ),
        sortBy: (line) => (isHead(line) ? "" : (line.AptDateTime ?? "")),
      },
      {
        id: "patient",
        head: "Patient",
        width: 130,
        grow: 1,
        text: of((_, who) => (who ? nameOf(who) : "")),
        look: () => ({ isBold: true }),
      },
      { id: "age", head: "Age", width: 34, ...less, text: of((_, who) => String(who?.AgeYears ?? "")) },
      {
        id: "contact",
        head: "Reach by",
        width: 150,
        text: of((_, who) => contact(who)?.text ?? ""),
        show: (line) => {
          const way = isHead(line) ? undefined : contact(people.get(line.PatNum));
          const icon = way && icons[way.way];
          return (
            way && (
              <span className={styles.reach}>
                {icon && <Icon name={icon} />}
                <span>{way.text}</span>
              </span>
            )
          );
        },
      },
      {
        id: "addrNote",
        head: "Addr/Ph Note",
        width: 110,
        isExtra: true,
        isWrapped: true,
        text: of((_, who) => who?.AddrNote ?? ""),
      },
      {
        id: "status",
        head: "Status",
        width: 112,
        isWrapped: true,
        text: of((row) => status(row)?.ItemName ?? ""),
        show: (line) => {
          const one = isHead(line) ? undefined : status(line);
          return one && <Status color={fromArgb(one.ItemColor) ?? undefined}>{one.ItemName}</Status>;
        },
      },
      { id: "procedures", head: "Procedures", width: 92, grow: 1, ...least, text: of((row) => row.ProcDescript) },
      {
        id: "medical",
        head: "Medical",
        width: 100,
        grow: 1,
        // An alert is never cut off.
        isWrapped: true,
        text: of((_, who) => (who ? medicalOf(who) : "")),
        look: () => ({ isBold: true }),
        show: (line) => {
          const who = isHead(line) ? undefined : people.get(line.PatNum);
          const text = who && medicalOf(who);
          return text && <span className={styles.alert}>{text}</span>;
        },
      },
      { id: "note", head: "Note", width: 90, grow: 1, isWrapped: true, ...least, text: of((row) => row.Note) },
      {
        id: "made",
        head: "Made on",
        width: 84,
        ...less,
        text: of((row) => shortDate(row.DateTimeScheduled?.slice(0, 10)) || "Unknown"),
        sortBy: (line) => (isHead(line) ? "" : (line.DateTimeScheduled ?? "")),
      },
    ];
  }, [people, lists, isGrouped, isSorted, isNarrow, isUpright]);

  const confirm = async (all: readonly Row[], Confirmed: number, name: string) => {
    const saved = await confirming.save({
      Body: { AptNums: all.map((row) => row.AptNum), Confirmed, Source: "ConfirmationList" },
    });
    void memory.invalidateQueries({ queryKey: ["listConfirmations"] });
    if (!saved.ok) {
      const { title, text } = troubleOf(saved.error);
      tell({ kind: "danger", text: `${title}. ${text}` });
      return;
    }
    const gone = saved.data.AptNumsGone.length;
    tell({
      kind: gone > 0 ? "warning" : "done",
      text: [
        all.length === 1 ? name : `${name}: ${all.length - gone} of ${all.length} appointments`,
        gone > 0 && `Deleted meanwhile: ${gone}`,
      ]
        .filter(Boolean)
        .join(". "),
    });
  };
  const statuses = (all: readonly Row[]): MenuEntries =>
    defsOf(lists.Defs, "ApptConfirmed").map((one) => ({
      text: one.ItemName,
      isChecked: all.length === 1 && all[0]?.Confirmed === one.DefNum,
      ...missing("ApptConfirmStatusEdit"),
      onSelect: () => void confirm(all, one.DefNum, one.ItemName),
    }));
  const post = usePost(isGrouped, lists);
  const mail = (all: readonly Row[]): MenuEntries => [
    { text: "Postcards", icon: "letter", onSelect: () => void post("postcards", all, rows, whoOf) },
    { text: "Labels", icon: "print", onSelect: () => void post("labels", all, rows, whoOf) },
  ];
  const ofWay = (way: "text" | "email") => {
    const right = missing(way === "text" ? "TextMessageSend" : "EmailSend");
    const why = whyNot(way);
    return right.needs || right.why ? right : why ? { why } : {};
  };
  const toPinboard = async (all: readonly Row[]) => {
    for (const row of [...all].reverse()) pin(row.AptNum);
    await select(all.at(-1)?.PatNum ?? null);
    router.history.push("/appointments/book");
  };
  const callsOf = useCalls();
  const menu = (marked: readonly Line[]): MenuEntries => {
    const all = marked.filter(isRow);
    const last = all.at(-1);
    if (!last) return [];
    const who = people.get(last.PatNum);
    return [
      { text: `Select Patient (${who ? nameOf(who) : ""})`, onSelect: () => void select(last.PatNum) },
      {
        text: "See Chart",
        ...missing("ChartModule"),
        onSelect: () =>
          void select(last.PatNum).then(() => router.history.push(pageFor("chart", "", last.PatNum) ?? "/")),
      },
      ...callsOf(who),
      { text: "Send to Pinboard", onSelect: () => void toPinboard(all) },
      "line",
      { text: "Text", ...ofWay("text"), onSelect: () => void reach("text", all, rows) },
      { text: "Email", ...ofWay("email"), onSelect: () => void reach("email", all, rows) },
      { text: "Mail", entries: mail(all) },
      { text: "Status", entries: statuses(all) },
      {
        text: "Report",
        ...missing("UserQuery"),
        onSelect: () => void openPanel("report", { AptNums: all.map(({ AptNum }) => AptNum) }),
      },
    ];
  };
  // With one row marked the others of the family stand out.
  const family = chosen.length === 1 ? people.get(chosen[0]?.PatNum ?? 0)?.Guarantor : undefined;
  const isOfFamily = (line: Line) =>
    family !== undefined &&
    !isHead(line) &&
    people.get(line.PatNum)?.Guarantor === family &&
    rows.filter((row) => people.get(row.PatNum)?.Guarantor === family).length > 1;
  const chosenWho = people.get(chosen[0]?.PatNum ?? 0);
  const chosenName = chosenWho && nameOf(chosenWho);
  const wanting = (way: "text" | "email") => usualFor(way, rows, whoOf, isGrouped, lists.Prefs).length;
  return (
    <>
      {/* Both take up their room all the time: a row that moved under the hand would be another patient's at the second press. */}
      <div className={styles.still}>
        <div className={styles.tools} style={{ visibility: chosen.length === 0 ? "visible" : "hidden" }}>
          <Button icon="text" onPress={() => void reach("text", none, rows)} {...ofWay("text")}>
            {`Text: ${wanting("text")}`}
          </Button>
          <Button icon="mail" onPress={() => void reach("email", none, rows)} {...ofWay("email")}>
            {`Email: ${wanting("email")}`}
          </Button>
          <MenuButton icon="letter" entries={mail(none)}>
            Mail
          </MenuButton>
          <span className={styles.quiet}>Those who want it so and haven't had it. Or mark the rows yourself.</span>
        </div>
        {chosen.length === 1 && (
          <div className={styles.tools}>
            <Button icon="text" onPress={() => void reach("text", chosen, rows)} {...ofWay("text")}>
              Text
            </Button>
            <Button icon="mail" onPress={() => void reach("email", chosen, rows)} {...ofWay("email")}>
              Email
            </Button>
            <MenuButton entries={statuses(chosen)}>Status</MenuButton>
            <span className={styles.quiet}>{chosenName}</span>
          </div>
        )}
      </div>
      <div className={styles.list} aria-busy={isOld}>
        <Grid<Line>
          handle={grid}
          label="Confirmations"
          rows={lines}
          columns={columns}
          rowKey={keyOf}
          heading={(line) => (isHead(line) ? `${longDate(line.day)} · ${line.count}` : undefined)}
          selection="many"
          hasChecks
          selected={selected}
          onSelect={setSelected}
          arrangement={arrangement}
          onArrange={setArrangement}
          rowLook={(line) => (isOfFamily(line) ? { strip: "#c0262d" } : undefined)}
          onOpen={(line) => {
            if (!isHead(line)) void select(line.PatNum).then(() => openPanel("appointment", { AptNum: line.AptNum }));
          }}
          menu={menu}
          actions={(marked) => {
            const all = marked.filter(isRow);
            return (
              <>
                <Button kind="primary" icon="text" onPress={() => void reach("text", all, rows)} {...ofWay("text")}>
                  Text
                </Button>
                <Button onPress={() => void reach("email", all, rows)} {...ofWay("email")}>
                  Email
                </Button>
                <MenuButton entries={statuses(all)}>Status</MenuButton>
                <MenuButton icon="more" iconOnly entries={menu(all)}>
                  More for the selected rows
                </MenuButton>
              </>
            );
          }}
          empty="Nobody has to be reached for these days."
        />
      </div>
    </>
  );
}
