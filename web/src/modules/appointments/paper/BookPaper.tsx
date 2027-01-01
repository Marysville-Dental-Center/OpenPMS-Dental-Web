// SPDX-License-Identifier: AGPL-3.0-or-later
// The book as it goes on paper, page by page; the same pages stand small in the panel before they are printed.
import type { CSSProperties } from "react";
import { fromArgb, tintOf } from "../../../ui/colors";
import { type Day, longDate, shortDate, timeText } from "../../../ui/dates";
import type { BookLists } from "../book/answers";
import { stripOf } from "../book/look";
import styles from "./BookPaper.module.css";
import {
  type Colors,
  type Column,
  head,
  lineOf,
  type PagePart,
  type Setup,
  sizeOf,
  type Visit,
  wordsIn,
} from "./pages";

const inches = (hundredths: number) => `${hundredths / 100}in`;

/** Gray with the same lightness. */
export function grayOf(color: string): string {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
  const light = Math.round(0.299 * red + 0.587 * green + 0.114 * blue);
  return `#${light.toString(16).padStart(2, "0").repeat(3)}`;
}
/** The strip of the provider and the ground. With less color only the strips have one, and complete visits a light ground. */
function looksOf(color: string, isDone: boolean, colors: Colors): CSSProperties {
  const own = colors === "gray" ? grayOf(color) : color;
  const ground = colors === "full" || isDone ? { backgroundColor: isDone ? tintOf(grayOf(color)) : tintOf(own) } : {};
  return { borderLeftColor: own, ...ground };
}

export interface Pages {
  parts: readonly PagePart[];
  columns: readonly Column[];
  setup: Setup;
  /** Lines in an hour. */
  rows: number;
  lists: BookLists;
  days: readonly Day[];
  /** "9:12 AM" */
  printedAt: string;
}

export function Page({ at, ...book }: Pages & { at: number }) {
  const { parts, columns, setup, rows, days, printedAt, lists } = book;
  const part = parts[at];
  if (!part) return null;
  const { width, height } = sizeOf(setup);
  const line = lineOf(setup);
  const minute = (line * rows) / 60;
  const shown = columns.slice(...part.columns);
  // A day's last sheet with fewer operatories has them as wide as the others.
  const wide =
    (width - 2 * head.side - head.times) / (days.length > 1 ? shown.length : Math.min(setup.columns, columns.length));
  const top = head.top + head.room;
  const hours = Array.from(
    { length: Math.ceil(part.to / 60) - Math.floor(part.from / 60) },
    (_, index) => (Math.floor(part.from / 60) + index) * 60,
  ).filter((time) => time >= part.from);
  /** Of what reaches beyond this page only the part on it. */
  const placed = (start: number, stop: number): CSSProperties => ({
    top: inches((Math.max(start, part.from) - part.from) * minute),
    height: inches((Math.min(stop, part.to) - Math.max(start, part.from)) * minute),
  });
  const isHere = ({ start, stop }: { start: number; stop: number }) => start < part.to && stop > part.from;
  const [first = "", last = ""] = [days[0], days.at(-1)];
  return (
    <div
      className={styles.page}
      style={{ width: inches(width), height: inches(height), fontSize: `${setup.letters}pt` }}
      data-page={at + 1}
    >
      <p className={styles.title} style={{ top: inches(head.top - 35) }}>
        <strong>{first === last ? longDate(first) : `${shortDate(first)} to ${shortDate(last)}`}</strong>
        <span>{`Printed ${printedAt} · page ${at + 1} of ${parts.length}`}</span>
      </p>
      {hours.map((time) => (
        <span
          key={time}
          className={styles.time}
          style={{
            top: inches(top + (time - part.from) * minute),
            left: inches(head.side),
            width: inches(head.times - 5),
          }}
        >
          {timeText(time).replace(":00", "")}
        </span>
      ))}
      {shown.map((column, index) => {
        const left = head.side + head.times + index * wide;
        return (
          <div key={column.key}>
            <div
              className={styles.head}
              style={{ top: inches(head.top), left: inches(left), width: inches(wide), height: inches(head.room) }}
            >
              <strong>{column.title}</strong>
              {days.length > 1 ? shortDate(column.about) : column.about}
            </div>
            <div
              className={styles.column}
              style={{
                top: inches(top),
                left: inches(left),
                width: inches(wide),
                height: inches((part.to - part.from) * minute),
              }}
            >
              {column.hours.filter(isHere).map(({ start, stop }) => (
                <span key={`${start} ${stop}`} className={styles.open} style={placed(start, stop)} />
              ))}
              {hours.map((time) => (
                <span key={time} className={styles.hour} style={{ top: inches((time - part.from) * minute) }} />
              ))}
              {column.blockouts.filter(isHere).map(({ key, start, stop, text, color }) => (
                <p
                  key={key}
                  className={styles.blockout}
                  style={{
                    ...placed(start, stop),
                    ...(setup.colors === "full" && { backgroundColor: tintOf(fromArgb(color) ?? "#808080") }),
                  }}
                >
                  {text}
                </p>
              ))}
              {column.visits.filter(isHere).map((visit) => (
                <VisitBox
                  key={visit.key}
                  {...{ visit, wide, minute, part, setup, lists }}
                  style={placed(visit.start, visit.stop)}
                />
              ))}
              {column.mirrors.filter(isHere).map(({ key, start, stop, text, color, isOver }) => (
                <p
                  key={key}
                  className={`${styles.blockout} ${styles.mirror}`}
                  style={{
                    ...placed(start, stop),
                    ...(isOver && { left: "50%" }),
                    ...(setup.colors === "full" && { backgroundColor: tintOf(fromArgb(color) ?? "#808080") }),
                  }}
                >
                  {text}
                </p>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function VisitBox({
  visit,
  wide,
  minute,
  part,
  setup,
  lists,
  style,
}: {
  visit: Visit;
  wide: number;
  minute: number;
  part: PagePart;
  setup: Setup;
  lists: BookLists;
  style: CSSProperties;
}) {
  const width = wide / visit.of;
  const height = (Math.min(visit.stop, part.to) - Math.max(visit.start, part.from)) * minute;
  const { title, isMarked, alerts, lines } = wordsIn(visit, height, width - 10, setup);
  return (
    <div
      className={styles.visit}
      data-visit={visit.key}
      style={{
        ...style,
        left: inches(visit.at * width),
        width: inches(width),
        ...looksOf(stripOf(visit.appointment, lists), visit.appointment.AptStatus === "Complete", setup.colors),
      }}
    >
      <p className={styles.name}>{`${isMarked ? "(!) " : ""}${title}`}</p>
      {alerts.map((text) => (
        <p key={text} className={styles.alert} data-whole="">
          {text}
        </p>
      ))}
      {lines.map((text) => (
        <p key={text}>{text}</p>
      ))}
    </div>
  );
}

/** All of them, for the printer. */
