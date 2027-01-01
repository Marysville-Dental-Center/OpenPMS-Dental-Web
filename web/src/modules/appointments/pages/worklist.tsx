// SPDX-License-Identifier: AGPL-3.0-or-later
// Who waits for a time: the Unscheduled List, the Planned Appointment Tracker and the ASAP List of the Windows app on one page.
import { useRouter } from "@tanstack/react-router";
import { type RefObject, useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { PrintList, type PrintListProps } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { usePatient } from "../../../app/patient";
import { addressFor as pageFor } from "../../../app/places";
import { useRights } from "../../../app/rights";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { shortDate, useToday } from "../../../ui/dates";
import type { Arrangement, Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { Empty, Loading } from "../../../ui/States";
import { FilterPanel } from "../worklist/FilterPanel";
import {
  addressFor,
  countOf,
  filterOf,
  isList,
  type List,
  lengthOf,
  listNames,
  most,
  nameIn,
  queryFor,
  type Row,
  releaseText,
  type Status,
  shownOf,
  statusNames,
  type Who,
} from "../worklist/rows";
import { useRowActs } from "../worklist/useRowActs";
import styles from "./lists.module.css";

const none: readonly never[] = [];
const keyOf = (row: Row) => row.AptNum;
const all = ["unscheduled", "planned", "asap"] as const;

/** On paper, with the titles and the entries of the three old windows. */
const papers: Readonly<Record<List, Pick<PrintListProps, "title" | "log" | "isAcross">>> = {
  unscheduled: { title: "Unscheduled List", log: { Kind: "UnscheduledList" } },
  planned: { title: "Planned Appointment Tracker", log: { Kind: "PlannedTracker" } },
  asap: { title: "ASAP Appointment List", log: { Kind: "AsapList" }, isAcross: true },
};

export default function Worklist() {
  const today = useToday();
  const [address, setAddress] = useAddress();
  const list: List = isList(address.list) ? address.list : "unscheduled";
  const { missing } = useRights();
  const needed = missing("AppointmentsModule");
  const isAllowed = !needed.needs;
  const { lists, error: wrong, refetch } = useLists("Prefs", "Providers", "Defs");
  const filter = useMemo(() => lists && filterOf(list, address, lists.Prefs, today), [lists, list, address, today]);
  const answer = useApi(
    "listAppointmentWorklist",
    { Query: queryFor(list, filter ?? filterOf(list, {}, none, today)) },
    { isOn: isAllowed && filter !== undefined, keepsLast: true, isReread: true },
  );
  const counts = useCounts(list, answer.data?.data.Count, lists?.Prefs, isAllowed);
  const people = useMemo(
    () => new Map((answer.data?.data.Patients ?? none).map((one): [number, Who] => [one.PatNum, one])),
    [answer.data],
  );
  const grid = useRef<GridHandle>(null);
  const { open } = useSidePanel();
  const panel = useSidePanel();

  const error = wrong ?? (answer.data ? null : answer.error);
  const count = lists && filter ? countOf(list, filter, lists.Prefs, today) : 0;
  const rows = filter && answer.data ? shownOf(answer.data.data.Items, filter, list) : none;
  const total = answer.data?.data.Count ?? 0;
  const left = (answer.data?.data.Items.length ?? 0) - rows.length;
  return (
    <div className={styles.page}>
      <PageHead
        title="Waiting for a time"
        actions={
          <>
            <Button
              iconAfter="down"
              {...needed}
              onPress={() =>
                lists &&
                filter &&
                void open(
                  <FilterPanel
                    list={list}
                    filter={filter}
                    usual={filterOf(list, {}, lists.Prefs, today)}
                    onDone={(next) => setAddress(addressFor(list, next, lists.Prefs, today))}
                    onClose={panel.close}
                  />,
                  { name: `filters ${list}` },
                )
              }
            >
              {count > 0 ? `Filters: ${count}` : "All filters"}
            </Button>
            <PrintList
              grid={grid}
              {...papers[list]}
              about={
                total > most ? [`The first ${most.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`] : []
              }
              isRead={answer.data !== undefined && !answer.isPlaceholderData}
              {...needed}
            />
          </>
        }
      >
        <Segments<List>
          label="List"
          value={list}
          segments={all.map((value) => ({
            value,
            text: counts[value] === undefined ? listNames[value] : `${listNames[value]} ${counts[value]}`,
          }))}
          // Another list has other days; the provider and the clinic stay.
          onChange={(next) =>
            setAddress({
              ...Object.fromEntries(Object.keys(address).map((name) => [name, undefined])),
              provider: address.provider,
              clinic: address.clinic,
              list: next === "unscheduled" ? undefined : next,
            })
          }
        />
      </PageHead>
      {!isAllowed ? (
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
      ) : answer.data && filter && lists ? (
        <>
          {filter.fits !== null && (
            <Bar
              kind="info"
              actions={
                <Button onPress={() => setAddress({ fits: undefined })}>{`Show all ${rows.length + left}`}</Button>
              }
            >
              {`A time of ${filter.fits} minutes is free. These ${rows.length} would fit, ${left} longer ones are left out.`}
            </Bar>
          )}
          {total > most && (
            <Bar kind="info">{`The first ${most.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} are shown. Use the filters for the others.`}</Bar>
          )}
          <Rows
            grid={grid}
            key={list}
            list={list}
            rows={rows}
            people={people}
            lists={lists}
            isOld={answer.isPlaceholderData}
            isReleased={filter.isReleased}
          />
        </>
      ) : (
        <Loading />
      )}
    </div>
  );
}

/** How many each list has as it opens. Of the one that shows it is what its filters leave. */
function useCounts(
  list: List,
  now: number | undefined,
  prefs: Parameters<typeof filterOf>[2] | undefined,
  isAllowed: boolean,
): Partial<Record<List, number>> {
  const today = useToday();
  const isOn = isAllowed && prefs !== undefined && now !== undefined;
  const queryOf = (one: List) => ({
    Query: { ...queryFor(one, filterOf(one, {}, prefs ?? none, today)), Limit: 1 },
  });
  const unscheduled = useApi("listAppointmentWorklist", queryOf("unscheduled"), {
    isOn: isOn && list !== "unscheduled",
  });
  const planned = useApi("listAppointmentWorklist", queryOf("planned"), { isOn: isOn && list !== "planned" });
  const asap = useApi("listAppointmentWorklist", queryOf("asap"), { isOn: isOn && list !== "asap" });
  const counts: Partial<Record<List, number>> = {};
  for (const [name, answer] of Object.entries({ unscheduled, planned, asap }) as [List, typeof asap][]) {
    const count = name === list ? now : answer.data?.data.Count;
    if (count !== undefined) counts[name] = count;
  }
  return counts;
}

type Named = NonNullable<ReturnType<typeof useLists<"Prefs" | "Providers" | "Defs">>["lists"]>;

function Rows({
  grid,
  list,
  rows,
  people,
  lists,
  isOld,
  isReleased,
}: {
  grid: RefObject<GridHandle | null>;
  list: List;
  rows: readonly Row[];
  people: ReadonlyMap<number, Who>;
  lists: Named;
  isOld: boolean;
  isReleased: boolean;
}) {
  const router = useRouter();
  const { select } = usePatient();
  const { missing } = useRights();
  const whoOf = (PatNum: number) => people.get(PatNum);
  const acts = useRowActs(whoOf);
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const [arrangement, setArrangement] = useState<Arrangement>({});
  const columns = useMemo((): readonly Column<Row>[] => {
    const less = isNarrow && { isExtra: true };
    const least = isUpright && { isExtra: true };
    const provider = ({ IsHygiene, ProvHyg, ProvNum }: Row) =>
      lists.Providers.find((one) => one.ProvNum === (IsHygiene ? ProvHyg : ProvNum))?.Abbr ?? "";
    return [
      {
        id: "patient",
        head: "Patient",
        width: 150,
        grow: 1,
        isFixed: true,
        text: (row) => nameIn(people.get(row.PatNum)),
        look: () => ({ isBold: true }),
      },
      {
        id: "date",
        head: list === "asap" ? "Is on" : "Was on",
        width: 84,
        text: (row) => shortDate(row.AptDateTime?.slice(0, 10)),
        sortBy: (row) => row.AptDateTime ?? "",
      },
      ...(list === "planned"
        ? []
        : [
            {
              id: "status",
              head: "Status",
              width: 90,
              ...least,
              text: (row: Row) => statusNames[row.AptStatus as Status] ?? row.AptStatus,
            },
          ]),
      {
        id: "unsched",
        head: "Unsched. status",
        width: 110,
        text: (row) => lists.Defs.find((one) => one.DefNum === row.UnschedStatus)?.ItemName ?? "",
      },
      { id: "provider", head: "Provider", width: 84, ...least, text: provider },
      { id: "procedures", head: "Procedures", width: 150, grow: 1, text: (row) => row.ProcDescript },
      {
        id: "length",
        head: "Length",
        width: 60,
        align: "right",
        ...less,
        text: (row) => `${lengthOf(row)} min`,
        sortBy: lengthOf,
      },
      {
        id: "note",
        head: isReleased ? "Release" : "Note",
        width: 170,
        grow: 2,
        isWrapped: true,
        text: (row) => (isReleased && row.Release ? releaseText(row.Release) : row.Note),
      },
    ];
  }, [list, people, lists, isNarrow, isUpright, isReleased]);
  const edit = missing("AppointmentEdit");

  const menu = (chosen: readonly Row[]): MenuEntries => {
    const last = chosen.at(-1);
    if (!last) return [];
    return [
      {
        text: `Select Patient (${nameIn(people.get(last.PatNum))})`,
        onSelect: () => void select(last.PatNum),
      },
      {
        text: "See Chart",
        icon: "chart",
        ...missing("ChartModule"),
        onSelect: () =>
          void select(last.PatNum).then(() => router.history.push(pageFor("chart", "", last.PatNum) ?? "/")),
      },
      { text: "Send to Pinboard", onSelect: () => void acts.toPinboard(chosen) },
      ...(chosen.length === 1 ? [{ text: "Find a time", onSelect: () => void acts.toPinboard(chosen, true) }] : []),
      ...(list === "unscheduled"
        ? ([
            "line",
            { text: "Delete", icon: "delete", isDanger: true, ...edit, onSelect: () => acts.askToDelete(chosen) },
          ] as const)
        : []),
      ...(list === "asap"
        ? (["line", { text: "Take off the ASAP list", ...edit, onSelect: () => void acts.takeOff(chosen) }] as const)
        : []),
    ];
  };
  return (
    <div className={styles.list} aria-busy={isOld}>
      {acts.dialog}
      <Grid
        handle={grid}
        label={`Waiting for a time: ${listNames[list]}`}
        rows={rows}
        columns={columns}
        rowKey={keyOf}
        selection="many"
        hasChecks
        arrangement={arrangement}
        onArrange={setArrangement}
        onOpen={(row) => void acts.open(row)}
        menu={menu}
        actions={(chosen) => (
          <>
            <Button kind="primary" onPress={() => void acts.toPinboard(chosen)}>
              Send to Pinboard
            </Button>
            <MenuButton icon="more" iconOnly entries={menu(chosen)}>
              More for the selected rows
            </MenuButton>
          </>
        )}
        empty="Nobody waits for a time here."
      />
    </div>
  );
}
