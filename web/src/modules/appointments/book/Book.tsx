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
import { useMaySeeAlerts } from "../../../app/alertsShown";
import { useNow } from "../../../app/clock";
import { defsOf, isPrefOn, prefOf } from "../../../app/lists";
import { fromArgb, mixWithWhite } from "../../../ui/colors";
import { type Day, longDate, timeText, weekDay } from "../../../ui/dates";
import { useKeys } from "../../../ui/keys";
import type { Point } from "../../../ui/popover";
import type { Spot } from "../blockouts/rules";
import { type Finding, useFinding } from "../find/finding";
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
import { hasCards } from "./card";
import { nameIn } from "./facts";
import { HoverCard } from "./HoverCard";
import {
  asapSlotsIn,
  asapSlotText,
  blockoutsIn,
  firstOf,
  hoursIn,
  isHoliday,
  loadsOf,
  notesOf,
  tintsOf,
} from "./hours";
import { type BookColors, bookColors, isLate } from "./look";
import { type Mirror, mirrorsOf } from "./mirrors";
import { place } from "./place";
import { dayOf, type Held, type Hold } from "./useHold";
import type { View } from "./view";

/** Minutes in one step, as the practice has set it: 5, 10 or 15. */
export const stepOf = (lists: Pick<BookLists, "Prefs">): number => {
  const step = Number(prefOf(lists.Prefs, "AppointmentTimeIncrement"));
  return [5, 10, 15].includes(step) ? step : 10;
};

const ofTime = (start: number, stop: number) => ({ "--from": start, "--length": stop - start }) as CSSProperties;

export interface BookProps {
  label: string;
  /** One day, or those of a week, each with the operatories of the view. */
  days: readonly Day[];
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
  /** `isMirror`: at its second copy, from which it isn't moved. */
  onMenu: (appointment: Appointment, at: Point, isMirror: boolean) => void;
  /** The menu of a time at which no appointment stands. */
  onSpot: (spot: Spot, at: Point) => void;
  onBlockout: (ScheduleNum: number) => void;
  /** A double click on a free time. */
  onNew: (spot: Spot) => void;
  /** A click on the head of a day in the week. */
  onDay?: (day: Day) => void;
}

/** One column: an operatory on a day. A day of the week on which nobody works and nothing stands is narrow and has none. */
interface Place {
  key: string;
  day: Day;
  operatory: Operatory | null;
}

const nobody: readonly never[] = [];

/** What the drawing needs, worked out once for each answer. */
function useColumns({ view, lists, appointments, blocks, days }: BookProps) {
  const step = stepOf(lists);
  const unassigned = Number(prefOf(lists.Prefs, "ScheduleProvUnassigned"));
  const colors = useMemo(() => bookColors(lists), [lists]);
  const blocksOf = useMemo(
    // Of one day all are its own, and the same list as before means the same ground.
    () => new Map(days.map((day) => [day, days.length === 1 ? blocks : blocks.filter((one) => one.SchedDate === day)])),
    [blocks, days],
  );
  const places = useMemo(
    () =>
      days.flatMap((day): readonly Place[] => {
        const isUsed =
          days.length === 1 ||
          blocksOf.get(day)?.some((one) => one.SchedType === "Provider") ||
          appointments.some((one) => dayOf(one) === day && view.operatories.some((op) => op.OperatoryNum === one.Op));
        return isUsed
          ? view.operatories.map((operatory) => ({ key: `${day} ${operatory.OperatoryNum}`, day, operatory }))
          : [{ key: day, day, operatory: null }];
      }),
    [days, view.operatories, blocksOf, appointments],
  );
  const mirrors = useMemo(() => {
    const all = new Map<string, readonly Mirror[]>();
    if (!view.hasMirrors) return all;
    for (const one of appointments)
      for (const mirror of mirrorsOf(one, view.operatories, blocks)) {
        const key = `${dayOf(one)} ${mirror.operatory}`;
        all.set(key, [...(all.get(key) ?? []), mirror]);
      }
    return all;
  }, [appointments, view, blocks]);
  const before = useRef(new Map<string, readonly Appointment[]>());
  const columns = useMemo(() => {
    const next = new Map<string, readonly Appointment[]>();
    for (const { key, day, operatory } of places) {
      const here = appointments
        .filter((one) => one.Op === operatory?.OperatoryNum && (days.length === 1 || dayOf(one) === day))
        .toSorted((one, other) => one.AptNum - other.AptNum);
      const last = before.current.get(key);
      // The same appointments as before are the same list, so that the column needn't be drawn again.
      const isSame = last?.length === here.length && here.every((one, index) => one === last[index]);
      next.set(key, isSame ? last : here);
    }
    before.current = next;
    return next;
  }, [appointments, places, days.length]);
  return { step, unassigned, colors, columns, places, blocksOf, mirrors };
}

export function Book(props: BookProps) {
  const { label, days, view, lists, appointments, patients, blocks, notShown, selected, hold, onOpen, onMenu, onSpot } =
    props;
  const { step, unassigned, colors, columns, places, blocksOf, mirrors } = useColumns(props);
  const isWeek = days.length > 1;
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
      places.flatMap(({ key }) =>
        (columns.get(key) ?? nobody).toSorted(
          (one, other) => minutesOf(one.AptDateTime) - minutesOf(other.AptDateTime),
        ),
      ),
    [places, columns],
  );
  const stop = order.some((one) => one.AptNum === selected) ? selected : order[0]?.AptNum;

  const at = (target: EventTarget): Appointment | undefined => {
    const number = (target as Element).closest<HTMLElement>("[data-appointment]")?.getAttribute("data-appointment");
    return number ? order.find((one) => one.AptNum === Number(number)) : undefined;
  };
  const mirrorAt = (target: EventTarget): Appointment | undefined => {
    const number = (target as Element).closest<HTMLElement>("[data-mirror]")?.dataset.mirror;
    return number ? order.find((one) => one.AptNum === Number(number)) : undefined;
  };
  const blockoutAt = (target: EventTarget) => {
    const element = (target as Element).closest<HTMLElement>("[data-blockout]");
    const blockout = element && blocks.find((one) => one.ScheduleNum === Number(element.dataset.blockout));
    const operatory = Number(element?.closest<HTMLElement>("[data-operatory]")?.dataset.operatory);
    return blockout ? { blockout, operatory } : undefined;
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
  /** The time at which somebody points, where the book shows anything of it. */
  const spotAt = (event: MouseEvent): Spot | null => {
    const column = (event.target as Element).closest<HTMLElement>("[data-operatory]");
    const box = column?.getBoundingClientRect();
    const operatory = Number(column?.dataset.operatory);
    if (!column || !box?.height || notShown.includes(operatory)) return null;
    const minutes = Math.floor(((event.clientY - box.top) / box.height) * 24 * 60);
    return { day: column.dataset.day ?? "", operatory, minutes: Math.min(Math.max(minutes, 0), 24 * 60 - 1) };
  };
  const onContextMenu = (event: MouseEvent) => {
    const original = mirrorAt(event.target);
    const here = original ?? at(event.target);
    if (!here) {
      const spot = spotAt(event);
      if (!spot) return;
      event.preventDefault();
      onSpot(spot, { x: event.clientX, y: event.clientY });
      return;
    }
    event.preventDefault();
    // The menu key has no place of its own: then it is below the appointment.
    const box = (event.target as Element).closest("[data-appointment]")?.getBoundingClientRect();
    const isKey = event.clientX === 0 && event.clientY === 0;
    const point = isKey && box ? { x: box.left, y: box.bottom } : { x: event.clientX, y: event.clientY };
    onMenu(here, point, original !== undefined);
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
  const shown = days.join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: another day is what it waits for
  useEffect(() => cancel, [shown, cancel]);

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
  const finding = useFinding();
  const needsNow = view.facts.some((one) => one.name === "LateColor" || one.name === "IsLate_L");
  const lineColor = fromArgb(Number(prefOf(lists.Prefs, "AppointmentTimeLineColor"))) ?? "#c0262d";
  return (
    <section
      ref={scroller}
      data-held={held?.kind}
      className={`${styles.book} ${held?.by === "mouse" ? styles[held.kind] : ""}`}
      aria-label={label}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: what scrolls must be reached by keyboard
      tabIndex={0}
      data-scrolls-sideways
      onPointerDown={(event) => hold.handlers.onPointerDown(event, at(event.target) ?? blockoutAt(event.target))}
      onPointerMove={hold.handlers.onPointerMove}
      onPointerUp={hold.handlers.onPointerUp}
      onPointerCancel={hold.handlers.onPointerCancel}
      onClick={(event) => {
        if (hold.isDragged()) return;
        const here = at(event.target) ?? mirrorAt(event.target);
        const blockout = (event.target as Element).closest<HTMLElement>("[data-blockout]")?.dataset.blockout;
        if (here) onOpen(here);
        else if (blockout) props.onBlockout(Number(blockout));
      }}
      onDoubleClick={(event) => {
        const isFree = !at(event.target) && !(event.target as Element).closest("[data-blockout], [data-mirror]");
        const spot = isFree && spotAt(event);
        if (spot) props.onNew(spot);
      }}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
      style={
        {
          "--scale": Math.max(0.85, letters),
          "--lines": view.linesPerStep / step,
          "--step": step,
          "--narrowest": view.narrowestOperatory > 0 ? `${view.narrowestOperatory}px` : isWeek ? "4.5rem" : "7rem",
          "--columns": places.map((one) => (one.operatory ? "minmax(var(--narrowest), 1fr)" : "2.75rem")).join(" "),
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
        {isWeek
          ? days.map((day) => {
              const own = places.filter((one) => one.day === day && one.operatory);
              return (
                <DayHead
                  key={day}
                  day={day}
                  isToday={day === now.day}
                  operatories={own.flatMap(({ operatory }) => operatory?.OpName ?? [])}
                  onOpen={() => props.onDay?.(day)}
                />
              );
            })
          : view.operatories.map((one) => (
              <OperatoryHead
                key={one.OperatoryNum}
                operatory={one}
                providers={lists.Providers}
                works={worksIn(one, blocks, unassigned)}
              />
            ))}
        <div className={styles.side}>
          <Hours />
          {!isWeek &&
            view.providers.map((one) => (
              <Bar key={one.ProvNum} provider={one} load={loads.get(one.ProvNum)} step={step} />
            ))}
          {days.includes(now.day) && <NowLine minutes={now.minutes} color={lineColor} />}
        </div>
        {places.map(({ key, day, operatory }) => {
          const here = columns.get(key) ?? nobody;
          if (!operatory) return <div key={key} className={`${styles.column} ${styles.nobody}`} />;
          const ofDay = blocksOf.get(day) ?? nobody;
          return (
            <Column
              key={key}
              day={day}
              operatory={operatory}
              appointments={here}
              mirrors={mirrors.get(key) ?? nobody}
              patients={patients}
              blocks={ofDay}
              view={view}
              lists={lists}
              colors={colors}
              step={step}
              unassigned={unassigned}
              isWeek={isWeek}
              isFirst={isWeek && operatory === view.operatories[0]}
              isClosed={isHoliday(ofDay)}
              isHidden={notShown.includes(operatory.OperatoryNum)}
              now={needsNow ? now : null}
              selected={here.some((one) => one.AptNum === selected) ? selected : null}
              stop={here.some((one) => one.AptNum === stop) ? stop : undefined}
              line={now.day === day ? now.minutes : null}
              lineColor={lineColor}
              held={held}
              finding={finding}
              heldNumber={here.some((one) => one.AptNum === numberOf(held)) ? numberOf(held) : null}
            />
          );
        })}
      </div>
      <p className="only-read" role="status">
        {held && !held.isWaiting && held.day !== "" && placeText(held, view.operatories, isWeek)}
      </p>
      <HoverCard
        book={scroller}
        isOn={held === null && hasCards(view.number, lists)}
        appointments={appointments}
        patients={patients}
        lists={lists}
      />
    </section>
  );
}

const numberOf = (held: Held | null) => (held && !("blockout" in held.what) ? held.what.AptNum : null);

/** "9:20 AM, Op 2", or "50 minutes, until 10:10 AM". Of one that comes from the pinboard only once it is over the book. */
const placeText = (
  { kind, day, start, length, operatory }: Held,
  operatories: readonly Operatory[],
  isWeek: boolean,
): string =>
  kind === "length"
    ? `${length} minutes, until ${timeText(start + length)}`
    : `${isWeek ? `${weekDay(day)}, ` : ""}${timeText(start)}, ${operatories.find((one) => one.OperatoryNum === operatory)?.OpName ?? ""}`;

const NowLine = ({ minutes, color }: { minutes: number; color: string }) => (
  <div className={styles.now} style={{ "--from": minutes, background: color } as CSSProperties} />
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

/** The head of a day in the week, over its operatories from left to right. */
function DayHead({
  day,
  isToday,
  operatories,
  onOpen,
}: {
  day: Day;
  isToday: boolean;
  operatories: readonly string[];
  onOpen: () => void;
}) {
  const names = operatories.join(" · ");
  return (
    <div
      className={`${styles.head} ${styles.ofDay} ${isToday ? styles.isToday : ""}`}
      data-head=""
      style={{ gridColumn: `span ${Math.max(1, operatories.length)}` }}
    >
      <h2>
        <button type="button" title={`Open ${longDate(day)}`} onClick={onOpen}>
          {operatories.length > 0 ? weekDay(day) : weekDay(day).slice(0, 3)}
        </button>
      </h2>
      {names && <small title={names}>{names}</small>}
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
  day: Day;
  isWeek: boolean;
  /** Where a day begins, the line is darker. */
  isFirst: boolean;
  operatory: Operatory;
  appointments: readonly Appointment[];
  /** Of appointments that stand in another operatory. */
  mirrors: readonly Mirror[];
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
  /** The times that were found for an appointment. */
  finding: Finding | null;
  held: Held | null;
  /** The one that is held, if it is from this column. */
  heldNumber: number | null;
}

function Column(props: ColumnProps) {
  const { day, operatory, line, lineColor, isHidden, held, finding } = props;
  const marked = finding?.openings.filter(
    (one) => one.OperatoryNum === operatory.OperatoryNum && one.DateTimeAvail.slice(0, 10) === day,
  );
  return (
    <div
      className={`${styles.column} ${props.isFirst ? styles.firstOfDay : ""}`}
      data-operatory={operatory.OperatoryNum}
      data-day={day}
    >
      {isHidden ? <p className={styles.notShown}>Not shown to you</p> : <Ground {...props} />}
      {line !== null && <NowLine minutes={line} color={lineColor} />}
      {!isHidden && <Boxes {...props} />}
      {!isHidden &&
        props.mirrors.map((one) => (
          <MirrorBox key={`${one.appointment.AptNum} ${one.start}`} mirror={one} {...props} />
        ))}
      {marked?.map((one) => {
        const start = minutesOf(one.DateTimeAvail);
        return (
          <div
            key={one.DateTimeAvail}
            className={`${styles.opening} ${one === finding?.chosen ? styles.chosen : ""}`}
            style={ofTime(start, start + (finding?.length ?? 30))}
            aria-hidden="true"
          >
            {timeText(start, { isShort: true })}
          </div>
        );
      })}
      {held?.operatory === operatory.OperatoryNum && held.day === day && (
        <div className={styles.held} style={ofTime(held.start, held.start + held.length)} aria-hidden="true">
          {held.kind === "length" ? `${held.length} min` : timeText(held.start)}
        </div>
      )}
    </div>
  );
}

/** Light and hatched in the color of the other provider, so that nobody takes it for an appointment of its own. */
function MirrorBox({ mirror, appointments, patients, lists }: ColumnProps & { mirror: Mirror }) {
  const { appointment, start, stop, provider } = mirror;
  // An appointment of this operatory stays readable beside it.
  const isOver = appointments.some((one) => {
    const from = minutesOf(one.AptDateTime);
    return from < stop && from + lengthOf(one) > start;
  });
  const color = fromArgb(colorOfProvider(lists.Providers, provider)) ?? "#8492aa";
  return (
    <div
      data-mirror={appointment.AptNum}
      className={`${styles.ground} ${styles.mirror} ${isOver ? styles.besides : ""}`}
      // For the eyes: the appointment itself is in the book already.
      aria-hidden="true"
      style={{ ...ofTime(start, stop), "--strip": color } as CSSProperties}
    >
      {`Mirror: ${nameIn(patients.get(appointment.PatNum ?? 0))}`}
      <br />
      {appointment.ProcDescript}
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
              data-blockout={one.ScheduleNum}
              style={
                {
                  ...ofTime(minutesOf(one.StartTime), minutesOf(one.StopTime)),
                  "--strip": fromArgb(type?.ItemColor ?? 0) ?? "#8492aa",
                } as CSSProperties
              }
            >
              {[type?.ItemName, one.Note].filter(Boolean).join("\n")}
              <span className={styles.edge} data-edge />
            </div>
          );
        })}
        {asapSlotsIn(operatory, blocks).map((one) => (
          <div
            key={one.ScheduleNum}
            className={`${styles.ground} ${styles.slot}`}
            style={ofTime(minutesOf(one.StartTime), minutesOf(one.StopTime))}
          >
            {asapSlotText(one)}
          </div>
        ))}
      </div>
    );
  },
  (one, other) =>
    (["operatory", "blocks", "lists", "unassigned", "isClosed"] as const).every((name) => one[name] === other[name]),
);

const Boxes = memo(
  function Boxes(props: ColumnProps) {
    const { appointments, patients, lists, view, colors, step, now, selected, stop, heldNumber } = props;
    const { maySee: maySeeAlerts } = useMaySeeAlerts();
    const hasCard = hasCards(view.number, lists);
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
        isSmall={props.isWeek}
        maySeeAlerts={maySeeAlerts}
        hasCard={hasCard}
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
