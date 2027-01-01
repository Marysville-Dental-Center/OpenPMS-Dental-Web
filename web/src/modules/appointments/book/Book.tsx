// SPDX-License-Identifier: AGPL-3.0-or-later
// The drawing of one day: the time down the side, a bar for each provider, a column for each operatory. Each column is drawn anew only when
// something in it has changed.
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { useNow } from "../../../app/clock";
import { defsOf, isPrefOn, prefOf } from "../../../app/lists";
import { fromArgb, mixWithWhite } from "../../../ui/colors";
import type { Day } from "../../../ui/dates";
import { timeText } from "../../../ui/dates";
import { useKeys } from "../../../ui/keys";
import type { Point } from "../../../ui/popover";
import {
  type Appointment,
  type Block,
  type BookLists,
  colorOfProvider,
  lengthOf,
  minutesOf,
  type Operatory,
  type Patient,
  type Provider,
} from "./answers";
import styles from "./Book.module.css";
import { Box } from "./Box";
import { blockoutsIn, firstOf, hoursIn, isHoliday, loadsOf, notesOf, tintsOf } from "./hours";
import { type BookColors, bookColors, isLate } from "./look";
import { place } from "./place";
import type { Held, Hold } from "./useHold";
import type { View } from "./view";

/** Minutes in one step, as the practice has set it: 5, 10 or 15. */
export const stepOf = (lists: Pick<BookLists, "Prefs">): number => {
  const step = Number(prefOf(lists.Prefs, "AppointmentTimeIncrement"));
  return [5, 10, 15].includes(step) ? step : 10;
};

const ofTime = (start: number, stop: number) => ({ "--from": start, "--length": stop - start }) as CSSProperties;

export interface BookProps {
  label: string;
  day: Day;
  view: View;
  lists: BookLists;
  appointments: readonly Appointment[];
  patients: ReadonlyMap<number, Patient>;
  blocks: readonly Block[];
  /** Operatories of a clinic that isn't open to this person. Their columns say so, as they may be anything but free. */
  notShown: readonly number[];
  selected: number | null;
  /** Moving, and making longer or shorter (useHold.ts). */
  hold: Hold;
  onOpen: (appointment: Appointment) => void;
  onMenu: (appointment: Appointment, at: Point) => void;
}

const nobody: readonly never[] = [];

/** What the drawing needs, worked out once for each answer. */
function useDay({ view, lists, appointments }: BookProps) {
  const step = stepOf(lists);
  const unassigned = Number(prefOf(lists.Prefs, "ScheduleProvUnassigned"));
  const colors = useMemo(() => bookColors(lists), [lists]);
  const before = useRef(new Map<number, readonly Appointment[]>());
  const columns = useMemo(() => {
    const next = new Map<number, readonly Appointment[]>();
    for (const { OperatoryNum } of view.operatories) {
      const here = appointments
        .filter((one) => one.Op === OperatoryNum)
        .toSorted((one, other) => one.AptNum - other.AptNum);
      const last = before.current.get(OperatoryNum);
      // The same appointments as before are the same list, so that the column needn't be drawn again.
      const isSame = last?.length === here.length && here.every((one, index) => one === last[index]);
      next.set(OperatoryNum, isSame ? last : here);
    }
    before.current = next;
    return next;
  }, [appointments, view.operatories]);
  return { step, unassigned, colors, columns };
}

export function Book(props: BookProps) {
  const { label, day, view, lists, appointments, patients, blocks, notShown, selected, hold, onOpen, onMenu } = props;
  const { step, unassigned, colors, columns } = useDay(props);
  const { scroller, held } = hold;
  const now = useNow();

  // Where the day's work begins is at the top when the book opens. Afterwards, on other days too, it stays where one has scrolled to.
  const first = useRef(firstOf(view, blocks, appointments, unassigned));
  useLayoutEffect(() => {
    const element = scroller.current;
    const column = element?.querySelector<HTMLElement>("[data-operatory]");
    // A little of what comes before shows that there is more.
    if (element && column) element.scrollTop = Math.max(0, (first.current / (24 * 60)) * column.offsetHeight - 4);
  }, [scroller]);

  /** From the first hour to the last, and from left to right: the order of the arrow keys. */
  const order = useMemo(
    () =>
      view.operatories.flatMap(({ OperatoryNum }) =>
        (columns.get(OperatoryNum) ?? nobody).toSorted(
          (one, other) => minutesOf(one.AptDateTime) - minutesOf(other.AptDateTime),
        ),
      ),
    [view.operatories, columns],
  );
  const stop = order.some((one) => one.AptNum === selected) ? selected : order[0]?.AptNum;

  const at = (target: EventTarget): Appointment | undefined => {
    const number = (target as Element).closest<HTMLElement>("[data-appointment]")?.getAttribute("data-appointment");
    return number ? order.find((one) => one.AptNum === Number(number)) : undefined;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const isDown = event.key === "ArrowDown";
    if ((!isDown && event.key !== "ArrowUp") || event.ctrlKey || event.altKey || event.metaKey) return;
    const here = at(event.target);
    const next = here && order[order.indexOf(here) + (isDown ? 1 : -1)];
    if (!here) return;
    event.preventDefault();
    if (next) scroller.current?.querySelector<HTMLElement>(`[data-appointment="${next.AptNum}"]`)?.focus();
  };
  const onContextMenu = (event: MouseEvent) => {
    const here = at(event.target);
    if (!here) return;
    event.preventDefault();
    // The menu key has no place of its own: then it is below the appointment.
    const box = (event.target as Element).closest("[data-appointment]")?.getBoundingClientRect();
    const isKey = event.clientX === 0 && event.clientY === 0;
    onMenu(here, isKey && box ? { x: box.left, y: box.bottom } : { x: event.clientX, y: event.clientY });
  };

  /** The one with the cursor, otherwise the one in the panel. */
  const withKeys = (run: (appointment: Appointment) => void) => () => {
    const number = document.activeElement?.closest("[data-appointment]")?.getAttribute("data-appointment");
    const here = order.find((one) => one.AptNum === (number ? Number(number) : selected));
    if (here) run(here);
  };
  useKeys([
    {
      keys: "M",
      does: "Move the appointment: arrow keys, then Enter",
      run: withKeys((one) => hold.begin(one, "move")),
    },
    { keys: "+", does: "Make it longer, then Enter", run: withKeys((one) => hold.begin(one, "length", 1)) },
    { keys: "-", does: "Make it shorter, then Enter", run: withKeys((one) => hold.begin(one, "length", -1)) },
  ]);
  // What is held belongs to the day it was taken from.
  const { cancel } = hold;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another day is what it waits for
  useEffect(() => cancel, [day, cancel]);

  const loads = useMemo(
    () =>
      loadsOf(
        view.providers.map((one) => one.ProvNum),
        appointments,
        step,
      ),
    [view.providers, appointments, step],
  );
  const notes = notesOf(blocks);
  // The practice's size in points, beside the 8 that the program begins with.
  const letters = (Number.parseFloat(prefOf(lists.Prefs, "ApptFontSize")) || 8) / 8;
  const needsNow = view.facts.some((one) => one.name === "LateColor" || one.name === "IsLate_L");
  const lineColor = fromArgb(Number(prefOf(lists.Prefs, "AppointmentTimeLineColor"))) ?? "#c0262d";
  const isClosed = isHoliday(blocks);
  return (
    <section
      ref={scroller}
      className={`${styles.book} ${held?.by === "mouse" ? styles[held.kind] : ""}`}
      aria-label={label}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: what scrolls must be reached by keyboard
      tabIndex={0}
      data-scrolls-sideways
      onPointerDown={(event) => hold.handlers.onPointerDown(event, at(event.target))}
      onPointerMove={hold.handlers.onPointerMove}
      onPointerUp={hold.handlers.onPointerUp}
      onPointerCancel={hold.handlers.onPointerCancel}
      onClick={(event) => {
        if (hold.isDragged()) return;
        const here = at(event.target);
        if (here) onOpen(here);
      }}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
      style={
        {
          "--scale": Math.max(0.85, letters),
          "--lines": view.linesPerStep / step,
          "--step": step,
          "--narrowest": view.narrowestOperatory > 0 ? `${view.narrowestOperatory}px` : "7rem",
          "--operatories": view.operatories.length,
        } as CSSProperties
      }
    >
      <div className={styles.sheet}>
        <div className={`${styles.head} ${styles.corner_}`}>
          {notes.length > 0 && (
            <span className={styles.notes} title={notes.join("\n")}>
              Notes<span className="only-read">: {notes.join("; ")}</span>
            </span>
          )}
        </div>
        {view.operatories.map((one) => (
          <OperatoryHead
            key={one.OperatoryNum}
            operatory={one}
            providers={lists.Providers}
            works={worksIn(one, blocks, unassigned)}
          />
        ))}
        <div className={styles.side}>
          <Hours />
          {view.providers.map((one) => (
            <Bar key={one.ProvNum} provider={one} load={loads.get(one.ProvNum)} step={step} />
          ))}
          {now.day === day && <NowLine minutes={now.minutes} color={lineColor} hasDot />}
        </div>
        {view.operatories.map((one) => (
          <Column
            key={one.OperatoryNum}
            operatory={one}
            appointments={columns.get(one.OperatoryNum) ?? nobody}
            patients={patients}
            blocks={blocks}
            view={view}
            lists={lists}
            colors={colors}
            step={step}
            unassigned={unassigned}
            isClosed={isClosed}
            isHidden={notShown.includes(one.OperatoryNum)}
            now={needsNow ? now : null}
            selected={
              (columns.get(one.OperatoryNum) ?? nobody).some((apt) => apt.AptNum === selected) ? selected : null
            }
            stop={(columns.get(one.OperatoryNum) ?? nobody).some((apt) => apt.AptNum === stop) ? stop : undefined}
            line={now.day === day ? now.minutes : null}
            lineColor={lineColor}
            held={held}
            heldNumber={held && held.appointment.Op === one.OperatoryNum ? held.appointment.AptNum : null}
          />
        ))}
      </div>
      <p className="only-read" role="status">
        {held && !held.isWaiting && placeText(held, view.operatories)}
      </p>
    </section>
  );
}

/** "9:20 AM, Op 2", or "50 minutes, until 10:10 AM". */
const placeText = ({ kind, start, length, operatory }: Held, operatories: readonly Operatory[]): string =>
  kind === "length"
    ? `${length} minutes, until ${timeText(start + length)}`
    : `${timeText(start)}, ${operatories.find((one) => one.OperatoryNum === operatory)?.OpName ?? ""}`;

const NowLine = ({ minutes, color, hasDot }: { minutes: number; color: string; hasDot?: boolean }) => (
  <div
    className={`${styles.now} ${hasDot ? styles.dot : ""}`}
    style={{ "--from": minutes, background: color } as CSSProperties}
  />
);

/** Who works in an operatory on this day, the first one first. */
function worksIn(operatory: Operatory, blocks: readonly Block[], unassigned: number): string {
  const hours = hoursIn(operatory, blocks, unassigned).toSorted(
    (one, other) => minutesOf(one.StartTime) - minutesOf(other.StartTime),
  );
  return [...new Set(hours.map((one) => one.ProvNum ?? 0))].filter(Boolean).join();
}

/** The dot has the color of the provider it belongs to. */
function OperatoryHead({
  operatory,
  providers,
  works,
}: {
  operatory: Operatory;
  providers: BookLists["Providers"];
  /** The numbers of those who work in it on this day. */
  works: string;
}) {
  const { IsHygiene, ProvDentist, ProvHygienist, OpName } = operatory;
  const color = fromArgb(colorOfProvider(providers, IsHygiene ? ProvHygienist : ProvDentist));
  const names = works
    .split(",")
    .flatMap((number) => providers.find((one) => one.ProvNum === Number(number))?.Abbr ?? [])
    .join(", ");
  return (
    <div className={styles.head} data-head="" title={[OpName, names].filter(Boolean).join(": ")}>
      <i style={color ? { background: color } : {}} />
      <h2>{OpName}</h2>
      <small>{names}</small>
    </div>
  );
}

const Hours = memo(function Hours() {
  return (
    <div className={styles.hours}>
      {Array.from({ length: 24 }, (_, hour) => hour * 60).map((time) => (
        <span key={time} className={styles.hour} style={{ "--from": time } as CSSProperties}>
          {timeText(time).replace(":00", "")}
        </span>
      ))}
    </div>
  );
});

/** When somebody needs a provider: once in their color, twice hatched, more often dark. */
const Bar = memo(function Bar({
  provider,
  load = nobody,
  step,
}: {
  provider: Provider;
  load: readonly number[] | undefined;
  step: number;
}) {
  const color = fromArgb(provider.ProvColor) ?? "#ffffff";
  return (
    <div className={styles.bar} title={provider.Abbr} aria-hidden="true">
      {load.map((count, index) =>
        count === 0 ? null : (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: each is a step of the day
            key={index}
            className={`${styles.load} ${count === 2 ? styles.twice : ""}`}
            style={
              {
                ...ofTime(index * step, (index + 1) * step),
                "--ground": count > 2 ? "var(--text)" : color,
              } as CSSProperties
            }
          />
        ),
      )}
    </div>
  );
});

interface ColumnProps {
  operatory: Operatory;
  appointments: readonly Appointment[];
  patients: ReadonlyMap<number, Patient>;
  blocks: readonly Block[];
  view: View;
  lists: BookLists;
  colors: BookColors;
  step: number;
  unassigned: number;
  isClosed: boolean;
  isHidden: boolean;
  /** Only for a view that shows who is late. */
  now: { day: Day; minutes: number } | null;
  selected: number | null;
  stop: number | null | undefined;
  line: number | null;
  lineColor: string;
  held: Held | null;
  /** The one that is held, if it is from this column. */
  heldNumber: number | null;
}

function Column(props: ColumnProps) {
  const { operatory, line, lineColor, isHidden, held } = props;
  return (
    <div className={styles.column} data-operatory={operatory.OperatoryNum}>
      {isHidden ? <p className={styles.notShown}>Not shown to you</p> : <Ground {...props} />}
      {line !== null && <NowLine minutes={line} color={lineColor} />}
      {!isHidden && <Boxes {...props} />}
      {held?.operatory === operatory.OperatoryNum && (
        <div className={styles.held} style={ofTime(held.start, held.start + held.length)} aria-hidden="true">
          {held.kind === "length" ? `${held.length} min` : timeText(held.start)}
        </div>
      )}
    </div>
  );
}

/** What stays the same as long as only appointments change. The practice's colors stand as strips and dots, never as the ground. */
const Ground = memo(
  function Ground({ operatory, blocks, lists, unassigned, isClosed }: ColumnProps) {
    const hours = hoursIn(operatory, blocks, unassigned);
    const isTinted = isPrefOn(lists.Prefs, "ApptProvbarShowOnOps");
    const types = defsOf(lists.Defs, "BlockoutTypes", { withHidden: true });
    const isSolid = isPrefOn(lists.Prefs, "SolidBlockouts");
    const colorOf = (provider: number | null) => fromArgb(colorOfProvider(lists.Providers, provider)) ?? "#8492aa";
    return (
      <div className={`${styles.behind} ${styles.lines}`}>
        {isClosed && <p className={styles.holiday}>Holiday</p>}
        {!isClosed &&
          hours.map((one) => (
            <div
              key={one.ScheduleNum}
              className={`${styles.ground} ${styles.open}`}
              style={ofTime(minutesOf(one.StartTime), minutesOf(one.StopTime))}
            />
          ))}
        {isTinted &&
          tintsOf(hours).map((one) => (
            <div
              key={`${one.provider} ${one.start}`}
              className={styles.ground}
              style={{
                ...ofTime(one.start, one.stop),
                left: `${(one.at / one.of) * 100}%`,
                width: `${100 / one.of}%`,
                background: mixWithWhite(colorOf(one.provider), 0.9),
              }}
            />
          ))}
        {hours
          .filter((one) => one.OperatoryNums.length > 0)
          .map((one) => {
            const isSecond = lists.Providers.find(({ ProvNum }) => ProvNum === one.ProvNum)?.IsSecondary;
            return (
              <div
                key={`bar ${one.ScheduleNum}`}
                className={`${styles.ground} ${styles.assigned} ${isSecond ? styles.second : ""}`}
                style={{
                  ...ofTime(minutesOf(one.StartTime), minutesOf(one.StopTime)),
                  background: colorOf(one.ProvNum),
                }}
              />
            );
          })}
        {blockoutsIn(operatory, blocks).map((one) => {
          const type = types.find(({ DefNum }) => DefNum === one.BlockoutType);
          return (
            <div
              key={one.ScheduleNum}
              className={`${styles.ground} ${styles.blockout} ${isSolid ? "" : styles.outline}`}
              style={
                {
                  ...ofTime(minutesOf(one.StartTime), minutesOf(one.StopTime)),
                  "--strip": fromArgb(type?.ItemColor ?? 0) ?? "#8492aa",
                } as CSSProperties
              }
            >
              {[type?.ItemName, one.Note].filter(Boolean).join("\n")}
            </div>
          );
        })}
      </div>
    );
  },
  (one, other) =>
    (["operatory", "blocks", "lists", "unassigned", "isClosed"] as const).every((name) => one[name] === other[name]),
);

const Boxes = memo(
  function Boxes({ appointments, patients, lists, view, colors, step, now, selected, stop, heldNumber }: ColumnProps) {
    const places = place(
      appointments.map((one) => {
        const start = minutesOf(one.AptDateTime);
        return { key: one.AptNum, start, stop: start + lengthOf(one) };
      }),
    );
    return appointments.map((one) => (
      <Box
        key={one.AptNum}
        appointment={one}
        patient={patients.get(one.PatNum ?? 0)}
        lists={lists}
        view={view}
        colors={colors}
        step={step}
        at={places.get(one.AptNum)?.at ?? 0}
        of={places.get(one.AptNum)?.of ?? 1}
        isLate={now !== null && isLate(one, now)}
        isSelected={one.AptNum === selected}
        isTabStop={one.AptNum === stop}
        isHeld={one.AptNum === heldNumber}
      />
    ));
  },
  (one, other) =>
    (["appointments", "lists", "view", "colors", "step", "now", "selected", "stop", "heldNumber"] as const).every(
      (name) => one[name] === other[name],
    ) && one.appointments.every(({ PatNum }) => one.patients.get(PatNum ?? 0) === other.patients.get(PatNum ?? 0)),
);

/** Brings an appointment into view: one that was found, or that the panel shows. */
export function useInView(number: number | null): void {
  useEffect(() => {
    if (number !== null)
      document.querySelector(`[data-appointment="${number}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [number]);
}
