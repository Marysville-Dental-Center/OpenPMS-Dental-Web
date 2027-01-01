// SPDX-License-Identifier: AGPL-3.0-or-later
// The copy of the schedule: today and the next open day, to read while the server is away. The web server keeps it, and nothing here asks the API.
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ApiError, type CopiedRow, copyPrinted, isCopyOver, readCopiedDay, readCopy } from "../../../api/client";
import { NotRead } from "../../../app/NotRead";
import { useTell } from "../../../app/notice";
import { Paper } from "../../../app/PrintList";
import { nameOf } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { dayWords, longDate, shortDate, timeText } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import type { Column, Shown } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import { Segments } from "../../../ui/Segments";
import { Empty, Loading } from "../../../ui/States";
import {
  advice,
  agoOf,
  copyOf,
  isAlert,
  isBackText,
  leftOut,
  medicalOf,
  minutesOf,
  phonesOf,
  statusOf,
  todayBy,
} from "../copy/words";
import styles from "./lists.module.css";

const timeOf = ({ Time }: CopiedRow) => timeText(minutesOf(Time));
const warning = { ground: "#fff3d6" };

const columns: readonly Column<CopiedRow>[] = [
  {
    id: "time",
    head: "Time",
    width: 84,
    text: (row) => `${timeOf(row)}\n${row.Minutes} min`,
    sortBy: ({ Time }) => Time,
    isWrapped: true,
    isFixed: true,
  },
  {
    id: "operatory",
    head: "Operatory",
    width: 90,
    text: ({ Operatory }) => Operatory,
    sortBy: ({ OperatoryOrder }) => OperatoryOrder,
    isWrapped: true,
  },
  { id: "provider", head: "Provider", width: 100, text: ({ Provider }) => Provider, isWrapped: true },
  {
    id: "patient",
    head: "Patient",
    width: 180,
    grow: 2,
    text: (row) =>
      [nameOf(row), row.Birthdate && `Born ${shortDate(row.Birthdate)}`, `Patient ${row.PatNum}`]
        .filter(Boolean)
        .join("\n"),
    sortBy: (row) => nameOf(row),
    isWrapped: true,
    look: () => ({ isBold: true }),
  },
  { id: "phone", head: "Phone", width: 150, text: phonesOf, isWrapped: true },
  { id: "procedures", head: "Procedures", width: 150, grow: 2, text: ({ Procedures }) => Procedures, isWrapped: true },
  { id: "status", head: "Status", width: 110, text: statusOf, isWrapped: true },
  {
    id: "medical",
    head: "Medical",
    width: 190,
    grow: 2,
    text: medicalOf,
    look: (row) => (isAlert(row) ? warning : undefined),
    isWrapped: true,
  },
  { id: "note", head: "Note", width: 140, grow: 2, text: ({ Note }) => Note, isWrapped: true },
];

type Order = "operatory" | "time";
const ordered = (rows: readonly CopiedRow[], order: Order): readonly CopiedRow[] => {
  const room = (one: CopiedRow, other: CopiedRow) =>
    one.OperatoryOrder - other.OperatoryOrder || one.Operatory.localeCompare(other.Operatory);
  const time = (one: CopiedRow, other: CopiedRow) => one.Time.localeCompare(other.Time);
  return rows.toSorted((one, other) =>
    order === "time" ? time(one, other) || room(one, other) : room(one, other) || time(one, other),
  );
};

/** Nothing of it is kept in the browser longer than the page shows it. */
const fresh = { gcTime: 0, staleTime: Number.POSITIVE_INFINITY, retry: false, refetchOnWindowFocus: false } as const;

/** How old the copy is, by the minute. */
function useAgo(ReadAt: string): string {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return agoOf(ReadAt, now);
}

/** Between two looks whether the schedule is back. */
const every = 30_000;

/**
 * Once it is back it stays so here. The page with its rows stays as it is, as somebody may be on the phone with it. Without an answer nothing
 * is said; a page that nobody sees doesn't ask.
 */
function useIsBack(): boolean {
  const { data } = useQuery({
    queryKey: ["schedule-copy", "is back"],
    queryFn: isCopyOver,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: ({ state }) => (state.data?.IsBack ? false : every),
  });
  return data?.IsBack ?? false;
}

export default function ScheduleCopy() {
  // stays: a copy never changes while it shows, and leaves with the page (`fresh`).
  const copy = useQuery({ queryKey: ["schedule-copy"], queryFn: readCopy, ...fresh });
  if (copy.error instanceof ApiError && copy.error.code === "no_copy")
    return (
      <div className={styles.page}>
        <PageHead title="Copy of the schedule" />
        <Empty title="There is no copy of your schedule">
          <p>
            A copy is made for everybody who may see the schedule, soon after signing in and then again and again,
            unless the practice has turned it off. <Link to="/appointments/book">To the schedule</Link>
          </p>
        </Empty>
      </div>
    );
  if (copy.error) return <NotRead error={copy.error} onRetry={() => void copy.refetch()} />;
  if (!copy.data) return <Loading />;
  // The server has made a new one meanwhile: then all of it is the new one.
  return <Days key={copy.data.ReadAt} {...copy.data} onOld={() => void copy.refetch()} />;
}

function Days({ ReadAt, Days: days, onOld }: { ReadAt: string; Days: string[]; onOld: () => void }) {
  const today = todayBy(ReadAt, Date.now());
  const [day, setDay] = useState(days.find((one) => one >= today) ?? days.at(-1) ?? today);
  const [order, setOrder] = useState<Order>("operatory");
  const [name, setName] = useState("");
  const [paper, setPaper] = useState<Shown | null>(null);
  const grid = useRef<GridHandle>(null);
  const tell = useTell();
  const ago = useAgo(ReadAt);
  const isBack = useIsBack();
  // stays: as the copy itself.
  const answer = useQuery({ queryKey: ["schedule-copy", ReadAt, day], queryFn: () => readCopiedDay(day), ...fresh });
  const isOld = answer.data !== undefined && answer.data.ReadAt !== ReadAt;
  useEffect(() => {
    if (isOld) onOld();
  }, [isOld, onOld]);
  useEffect(() => {
    if (!paper) return;
    const done = () => setPaper(null);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [paper]);

  const sought = name.trim().toLowerCase();
  const rows = ordered(answer.data?.Rows ?? [], order).filter((row) => nameOf(row).toLowerCase().includes(sought));
  const notes = answer.data ? leftOut(answer.data) : [];
  const print = async () => {
    const shown = grid.current?.shown();
    if (!shown || shown.rows.length === 0) return tell({ kind: "info", text: "There is nothing to print." });
    try {
      await copyPrinted(day);
      setPaper(shown);
    } catch (error) {
      tell({ kind: "danger", text: `Not printed. ${troubleOf(error).title}` });
    }
  };
  return (
    <div className={styles.page}>
      <PageHead
        title="Copy of the schedule"
        about={longDate(day)}
        actions={
          <Button
            icon="print"
            onPress={() => void print()}
            {...(answer.data ? {} : { why: "The list is still being read." })}
          >
            Print
          </Button>
        }
      >
        {days.length > 1 && (
          <Segments
            label="Day"
            value={day}
            segments={days.map((value) => ({ value, text: dayWords(value, today) }))}
            onChange={setDay}
          />
        )}
      </PageHead>
      <Bar kind={isBack ? "info" : "warning"} actions={<Link to="/appointments/book">To the schedule</Link>}>
        <strong>{`${copyOf(ReadAt)}, ${ago}.`}</strong> {isBack ? isBackText : advice}
      </Bar>
      <div className={styles.tools}>
        <Segments<Order>
          label="Order"
          value={order}
          segments={[
            { value: "operatory", text: "By operatory" },
            { value: "time", text: "By time" },
          ]}
          onChange={setOrder}
        />
        <TextField label="Find a name" value={name} onChange={setName} />
      </div>
      {answer.error ? (
        <NotRead error={answer.error} onRetry={() => void answer.refetch()} />
      ) : answer.data ? (
        <>
          <div className={styles.list}>
            <Grid
              key={order}
              label="Copy of the schedule"
              handle={grid}
              rows={rows}
              columns={columns}
              rowKey={(row) => `${row.Time} ${row.Operatory} ${row.PatNum}`}
              empty={sought ? "Nobody in this copy has this in their name." : "There are no appointments on this day."}
            />
          </div>
          {notes.map((note) => (
            <p key={note} className={styles.quiet}>
              {note}
            </p>
          ))}
        </>
      ) : (
        <Loading />
      )}
      {paper && (
        <Paper
          list={paper}
          title={`Copy of the schedule: ${longDate(day)}`}
          about={[`${copyOf(ReadAt)}. ${advice}`, ...(sought ? [`Only names with "${name.trim()}"`] : []), ...notes]}
          isAcross
        />
      )}
    </div>
  );
}
