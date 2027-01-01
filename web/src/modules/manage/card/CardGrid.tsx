// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of a time card, with the period's totals below their columns.
import { useEffect, useMemo, useState } from "react";
import { serverNow } from "../../../app/clock";
import { defsOf } from "../../../app/lists";
import type { Blocked } from "../../../ui/Button";
import { shortDate, weekDay } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { statusText } from "../clock/standing";
import styles from "./Card.module.css";
import { type Cell, momentText, type Row, type Totals } from "./card";
import { type HoursLook, hoursText } from "./hours";
import type { Practice } from "./TimeCardPage";

const keyOf = (row: Row) => row.key;
/** What staff changed is red, and says so. */
const Changed = ({ children }: { children: string }) => (
  <span className={styles.changed}>
    {children}
    <span className="only-read"> (changed by hand)</span>
  </span>
);

/** How long a break lasts so far, second by second. */
function Lasting({ since }: { since: string }) {
  const so = () => Math.max(0, Math.round(((serverNow() ?? Date.now()) - Date.parse(since)) / 1000));
  const [seconds, setSeconds] = useState(so);
  // biome-ignore lint/correctness/useExhaustiveDependencies: it counts from `since` alone
  useEffect(() => {
    const timer = setInterval(() => setSeconds(so()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  return <>{hoursText(seconds, { isDecimal: false, withSeconds: true }, true)}</>;
}

export type CardColumn = Column<Row> & { isByHand?: (row: Row) => boolean };

export function cardColumns({
  look,
  totals,
  lists: { Defs, Clinics, Prefs },
  isBreaks,
}: {
  look: HoursLook;
  totals: Totals;
  lists: Pick<Practice, "Defs" | "Clinics" | "Prefs">;
  isBreaks: boolean;
}): readonly CardColumn[] {
  const { withSeconds } = look;
  const how = look;
  const pref = (name: string) => Prefs.find((one) => one.PrefName === name)?.ValueString;
  const hasBreaks = pref("ClockEventAllowBreak") === "1";
  const types = new Map(
    defsOf(Defs, "TimeCardAdjTypes", { withHidden: true }).map((one) => [one.DefNum, one.ItemName]),
  );
  // every clinic: for their names.
  const clinics = new Map(Clinics.map((one) => [one.ClinicNum, one.Abbr]));
  const hours = (seconds: number | null | undefined, zero = false) => (seconds ? hoursText(seconds, how, zero) : "");
  const sum = (seconds: number) => hoursText(seconds, how, true);
  const number = (
    id: string,
    head: string,
    of: (row: Row) => number | Cell | null,
    total: number | undefined,
    width = 52,
  ): CardColumn => {
    const cell = (row: Row): Cell => {
      const value = of(row);
      return typeof value === "object" && value !== null ? value : { seconds: value ?? 0, isByHand: false };
    };
    const text = (row: Row) => {
      const { seconds, isByHand } = cell(row);
      return hoursText(seconds, how, isByHand);
    };
    return {
      id,
      head,
      width,
      align: "right",
      text,
      show: (row) => (cell(row).isByHand ? <Changed>{text(row)}</Changed> : text(row)),
      isByHand: (row) => cell(row).isByHand,
      ...(total !== undefined && { total: sum(total) }),
    };
  };
  const first = (row: Row) => momentText(row.event?.TimeDisplayed1, withSeconds);
  const second = (row: Row) => {
    if (row.adjust) return row.adjust.PtoDefNum ? (types.get(row.adjust.PtoDefNum) ?? "(deleted type)") : "(Adjust)";
    return momentText(row.event?.TimeDisplayed2, withSeconds, row.event?.TimeDisplayed1);
  };
  const clocked = (shown?: string | null, entered?: string | null) =>
    shown && entered !== shown && entered
      ? `Clocked at ${momentText(entered, withSeconds, null)}${entered.slice(0, 10) === shown.slice(0, 10) ? "" : ` on ${shortDate(entered.slice(0, 10))}`}`
      : undefined;
  const timeWidth = withSeconds ? 88 : 72;
  return [
    {
      id: "date",
      head: "Date",
      width: 84,
      text: (row) => (row.isFirst ? shortDate(row.day) : ""),
      total: "Totals",
    },
    { id: "weekday", head: "Day", width: 40, text: (row) => (row.isFirst ? weekDay(row.day).slice(0, 3) : "") },
    {
      id: "first",
      head: isBreaks ? "Out" : "In",
      width: timeWidth,
      align: "right",
      text: first,
      show: (row) =>
        row.event && row.event.TimeEntered1 !== row.event.TimeDisplayed1 ? <Changed>{first(row)}</Changed> : first(row),
      isByHand: (row) => Boolean(row.event && row.event.TimeEntered1 !== row.event.TimeDisplayed1),
      hint: (row) => clocked(row.event?.TimeDisplayed1, row.event?.TimeEntered1),
    },
    {
      id: "second",
      head: isBreaks ? "In" : "Out",
      width: timeWidth,
      grow: 1,
      align: "right",
      // After midnight the day stands below the time.
      isWrapped: true,
      text: second,
      show: (row) =>
        row.adjust ? (
          <span className={styles.changed}>{second(row)}</span>
        ) : row.event?.TimeDisplayed2 && row.event.TimeEntered2 !== row.event.TimeDisplayed2 ? (
          <Changed>{second(row)}</Changed>
        ) : (
          second(row)
        ),
      isByHand: (row) =>
        Boolean(row.adjust || (row.event?.TimeDisplayed2 && row.event.TimeEntered2 !== row.event.TimeDisplayed2)),
      hint: (row) => clocked(row.event?.TimeDisplayed2, row.event?.TimeEntered2),
    },
    number("total", "Total", (row) => row.total, totals.total),
    number("adjust", "Adjust", (row) => row.adjustment, totals.adjustment),
    number("rate2", "Rate2", (row) => row.rate2, totals.rate2),
    number("rate3", "Rate3", (row) => row.rate3, totals.rate3),
    number("pto", "PTO", (row) => row.pto, totals.pto),
    number("overtime", "OT", (row) => row.overtime, totals.overtime),
    { ...number("leave", "PL", (row) => row.leave, totals.leave), head: "PL" },
    {
      ...number("day", "Day", (row) => row.dayHours, totals.day),
      show: (row) =>
        isBreaks && row.dayHours !== null && row.event?.TimeDisplayed1 && !row.event.TimeDisplayed2 ? (
          <Lasting since={row.event.TimeDisplayed1} />
        ) : (
          hours(row.dayHours)
        ),
    },
    ...(isBreaks ? [] : [number("week", "Week", (row) => row.weekHours, undefined)]),
    ...(pref("EasyNoClinics") === "0"
      ? [
          {
            id: "clinic",
            head: "Clinic",
            width: 80,
            text: (row: Row) => clinics.get((row.event ?? row.adjust)?.ClinicNum ?? 0) ?? "",
          },
        ]
      : []),
    {
      id: "status",
      head: "Out Status",
      width: 80,
      isExtra: true,
      text: (row) => (row.event?.TimeDisplayed2 ? statusText(row.event.ClockStatus ?? "", hasBreaks) : ""),
    },
    {
      id: "note",
      head: "Note",
      width: 110,
      grow: 3,
      isWrapped: true,
      text: (row) => (row.event ?? row.adjust)?.Note ?? "",
    },
  ];
}

export function CardGrid({
  rows,
  totals,
  look,
  lists,
  isBreaks,
  onOpen,
  closedOf,
}: {
  rows: readonly Row[];
  totals: Totals;
  look: HoursLook;
  lists: Practice;
  isBreaks: boolean;
  onOpen: (row: Row) => void;
  closedOf: (row: Row) => Blocked;
}) {
  const { isDecimal, withSeconds } = look;
  const columns = useMemo(
    () => cardColumns({ look: { isDecimal, withSeconds }, totals, lists, isBreaks }),
    [isDecimal, withSeconds, lists, totals, isBreaks],
  );
  return (
    <Grid
      label={isBreaks ? "Breaks" : "Time Card"}
      rows={rows}
      columns={columns}
      rowKey={keyOf}
      keepsOrder
      startsCompact
      onOpen={onOpen}
      menu={([row]) => (row ? [{ text: "Edit", icon: "edit", ...closedOf(row), onSelect: () => onOpen(row) }] : [])}
      empty={isBreaks ? "No breaks in this pay period." : "Nothing was clocked in this pay period."}
    />
  );
}
