// SPDX-License-Identifier: AGPL-3.0-or-later
// The tab Graph of Edit Day: who works along the hours of the day, with what is typed but not yet saved (GraphScheduleDay.cs).
import { useState } from "react";
import { useNow } from "../../app/clock";
import { type Day, timeText } from "../../ui/dates";
import { CheckField, ChoiceField } from "../../ui/Field";
import { Mark } from "../../ui/Mark";
import { Nothing } from "../../ui/States";
import { type Block, fullSpan, spanText } from "./blocks";
import styles from "./DayGraph.module.css";
import { firstLook, type Look, linesOf, placeIn } from "./graph";
import type { Names } from "./people";

const sorts: readonly { value: Look["sort"]; text: string }[] = [
  { value: "name", text: "Name" },
  { value: "start", text: "Start Time" },
  { value: "stop", text: "Stop Time" },
];
const hours = Array.from({ length: 25 }, (_, hour) => ({
  value: hour,
  text: hour === 24 ? "Midnight" : timeText(hour * 60),
}));

/** It stays while the page is open, from day to day. */
let last: Look = firstLook;

export function DayGraph({
  day,
  blocks,
  names,
}: {
  day: Day;
  blocks: readonly (readonly [key: string, block: Block])[];
  names: Names;
}) {
  const [look, setLook] = useState(last);
  const now = useNow();
  const change = (next: Partial<Look>) => {
    last = { ...look, ...next };
    setLook(last);
  };
  const lines = linesOf(blocks, look, names);
  const at = now.day === day ? placeIn(look, now.minutes, now.minutes + 1) : null;
  const every = look.to - look.from > 8 ? 3 : 1;
  const ticks = hours.slice(look.from, look.to + 1).filter(({ value }) => (value - look.from) % every === 0);
  const leftOf = (hour: number) => `${((hour - look.from) / (look.to - look.from)) * 100}%`;
  return (
    <div className={styles.all}>
      <fieldset className={styles.row}>
        <legend className="only-read">Filter</legend>
        <CheckField label="Providers" checked={look.providers} onChange={(providers) => change({ providers })} />
        <CheckField label="Employees" checked={look.employees} onChange={(employees) => change({ employees })} />
        <CheckField label="Notes" checked={look.notes} onChange={(notes) => change({ notes })} />
      </fieldset>
      <div className={styles.row}>
        <ChoiceField label="Sort" value={look.sort} choices={sorts} onChange={(sort) => change({ sort })} />
        <ChoiceField
          label="Start Hour"
          value={look.from}
          choices={hours.slice(0, look.to)}
          onChange={(from) => change({ from })}
        />
        <ChoiceField
          label="End Hour"
          value={look.to}
          choices={hours.slice(look.from + 1)}
          onChange={(to) => change({ to })}
        />
      </div>
      {lines.length === 0 ? (
        <Nothing>There is nothing to draw.</Nothing>
      ) : (
        <div className={styles.graph}>
          <div className={styles.hours} aria-hidden="true">
            {ticks.map(({ value }) => (
              <span key={value} style={{ left: leftOf(value) }}>
                {timeText(value * 60, { isShort: true }).replace(":00", "")}
              </span>
            ))}
          </div>
          <ul aria-label="Graph">
            {lines.map(({ key, blocks: own }) => {
              const [first] = own;
              if (!first) return null;
              const person = first.ProvNum
                ? names.provider(first.ProvNum)
                : first.EmployeeNum
                  ? names.employee(first.EmployeeNum)
                  : null;
              const words = own.map((one) => one.Note).filter(Boolean);
              const timed = own.flatMap(({ times }, index) =>
                times ? [{ key: `${index} ${times.start}`, start: times.start ?? 0, stop: times.stop ?? 0 }] : [],
              );
              return (
                <li key={key}>
                  <div className={styles.who}>
                    {person ? (
                      <strong>{person.name}</strong>
                    ) : (
                      <Mark kind={first.isHoliday ? "accent" : "plain"}>{first.isHoliday ? "Holiday" : "Note"}</Mark>
                    )}
                    {!person && names.clinic(first.ClinicNum) && <span>{names.clinic(first.ClinicNum)}</span>}
                    {words.length > 0 && <span className={styles.note}>{words.join("; ")}</span>}
                  </div>
                  {person && (
                    <div className={styles.track}>
                      {ticks.map(({ value }) => (
                        <i key={value} className={styles.line} style={{ left: leftOf(value) }} />
                      ))}
                      {timed.map((one) => {
                        const place = placeIn(look, one.start, one.stop);
                        const color = person.color ?? "var(--stroke-strong)";
                        return (
                          <span key={one.key}>
                            {place && (
                              <span
                                className={styles.bar}
                                aria-hidden="true"
                                title={spanText(one.start, one.stop)}
                                style={{
                                  left: `${place.left}%`,
                                  width: `${place.width}%`,
                                  borderInlineStartColor: color,
                                }}
                              >
                                {spanText(one.start, one.stop)}
                              </span>
                            )}
                            <span className="only-read">{fullSpan(one.start, one.stop)}</span>
                          </span>
                        );
                      })}
                      {at && <i className={styles.now} style={{ left: `${at.left}%` }} />}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
