// SPDX-License-Identifier: AGPL-3.0-or-later
// A graph drawn in SVG: a line, areas on each other, columns beside or on each other. Where one points, all values of that day stand.
import { type PointerEvent, useEffect, useRef, useState } from "react";
import styles from "./Chart.module.css";
import { bounds, every, fullValue, label, partName, shortValue, steps } from "./scale";
import type { Drawn, Series } from "./series";
import type { Form, Values } from "./settings";

const height = 212;
const top = 10;
const bottom = 24;
/** For the numbers at the left, and for the last value at the right of a single line. */
const left = 46;
const end = 52;

export type ColorOf = (series: Pick<Series, "number">) => string;

/** From one point to the next; columns have a round end away from 0. */
const path = (points: readonly (readonly [number, number])[]): string =>
  points.map(([x, y], at) => `${at ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
function column(x: number, width: number, from: number, to: number, isEnd: boolean): string {
  const round = isEnd ? Math.min(4, width / 2, Math.abs(to - from)) : 0;
  const way = to < from ? 1 : -1;
  const inner = to + way * round;
  return `M${x} ${from}V${inner}Q${x} ${to} ${x + round} ${to}H${x + width - round}Q${x + width} ${to} ${x + width} ${inner}V${from}Z`;
}

export function Chart({
  name,
  drawn,
  form,
  values,
  colorOf,
  width: given,
}: {
  name: string;
  drawn: Drawn;
  form: Form;
  values: Values;
  colorOf: ColorOf;
  /** On paper, where nothing tells how wide it is. */
  width?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(400);
  useEffect(() => {
    const element = box.current;
    if (given || !element) return;
    const look = () => setMeasured(Math.max(element.clientWidth, 160));
    look();
    const observer = new ResizeObserver(look);
    observer.observe(element);
    return () => observer.disconnect();
  }, [given]);
  const width = given ?? measured;
  const [pointed, setPointed] = useState<number | null>(null);

  const { parts, series, by } = drawn;
  const count = parts.length;
  const isColumns = form === "columns" || form === "stacked";
  const isStack = form === "stacked" || form === "areas";
  const scale = steps(bounds(drawn, form), values);
  const [low = 0] = scale;
  const high = scale.at(-1) ?? 1;
  const only = series.length === 1 && !isColumns ? series[0] : undefined;
  const right = width - (only ? end : 10);
  const room = right - left;
  const y = (value: number) => top + ((high - value) / (high - low || 1)) * (height - top - bottom);
  const slot = room / Math.max(count, 1);
  const x = (at: number) =>
    isColumns ? left + slot * (at + 0.5) : count < 2 ? left + room / 2 : left + (room * at) / (count - 1);

  // What lies below each series in a stack: what is over 0 goes up, and what is under it down.
  const ups = parts.map(() => 0);
  const downs = parts.map(() => 0);
  const placed = series.map((one) => ({
    one,
    spans: one.values.map((value, at) => {
      if (!isStack) return [0, value] as const;
      const from = (value < 0 ? downs[at] : ups[at]) ?? 0;
      if (value < 0) downs[at] = from + value;
      else ups[at] = from + value;
      return [from, from + value] as const;
    }),
  }));
  const isLast = (index: number, at: number) => {
    const isDown = (series[index]?.values[at] ?? 0) < 0;
    return !series.some(
      (other, place) => place > index && (other.values[at] ?? 0) !== 0 && (other.values[at] ?? 0) < 0 === isDown,
    );
  };
  // Beside each other a series has a part of the room of its day, and a gap of two stays between them.
  const thick = Math.min(24, Math.max(1, slot * 0.72));
  const own = form === "columns" ? Math.max(1, thick / Math.max(series.length, 1)) : thick;

  const nth = every(count, room, by === "months" ? 44 : by === "years" ? 40 : 56);
  const labeled = parts.flatMap((_, at) => (at % nth === 0 ? [at] : []));
  const point = (event: PointerEvent<SVGSVGElement>) => {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const near = isColumns ? Math.floor((at - left) / slot) : Math.round(((at - left) / (room || 1)) * (count - 1));
    setPointed(count > 0 ? Math.min(Math.max(near, 0), count - 1) : null);
  };
  const last = count - 1;
  const lastValue = only?.values[last];
  const first = parts[0];
  const ending = parts[last];
  const about = first && ending ? `${partName(first, by)} to ${partName(ending, by)}` : "nothing";

  return (
    <div ref={box} className={styles.chart}>
      <svg
        role="img"
        aria-label={`${name}: ${about}${lastValue === undefined ? "" : `, at the end ${fullValue(lastValue, values)}`}`}
        width={width}
        height={height}
        onPointerMove={given ? undefined : point}
        onPointerDown={given ? undefined : point}
        onPointerLeave={() => setPointed(null)}
      >
        {scale.map((value) => (
          <g key={value}>
            <line
              x1={left}
              x2={right}
              y1={y(value)}
              y2={y(value)}
              className={value === 0 ? styles.base : styles.grid}
            />
            <text x={left - 8} y={y(value) + 4} textAnchor="end">
              {shortValue(value, values)}
            </text>
          </g>
        ))}
        {labeled.map((at, index) => {
          const day = parts[at] ?? "";
          const before = labeled[index - 1];
          return (
            <text key={day} x={x(at)} y={height - 6} textAnchor="middle">
              {label(day, before === undefined ? undefined : parts[before], by)}
            </text>
          );
        })}
        {pointed !== null &&
          (isColumns ? (
            <rect
              x={left + slot * pointed}
              width={slot}
              y={top}
              height={height - top - bottom}
              className={styles.pointed}
            />
          ) : (
            <line x1={x(pointed)} x2={x(pointed)} y1={top} y2={height - bottom} className={styles.cross} />
          ))}
        {placed.map(({ one, spans }, index) => {
          const color = colorOf(one);
          const key = String(one.number ?? "all");
          if (isColumns)
            return (
              <g key={key} fill={color}>
                {spans.map(([from, to], at) => {
                  if (from === to) return null;
                  const start = form === "columns" ? x(at) - thick / 2 + own * index : x(at) - thick / 2;
                  const wide = form === "columns" && series.length > 1 && own > 3 ? own - 2 : own;
                  return (
                    <path
                      key={parts[at]}
                      d={column(start, wide, y(from), y(to), form === "columns" || isLast(index, at))}
                      className={isStack && series.length > 1 && thick > 3 ? styles.piece : undefined}
                    />
                  );
                })}
              </g>
            );
          const upper = spans.map(([, to], at) => [x(at), y(to)] as const);
          const under = spans.map(([from], at) => [x(at), y(from)] as const).toReversed();
          return (
            <g key={key}>
              {(isStack || only) && count > 1 && (
                <path
                  d={`${path([...upper, ...under])}Z`}
                  fill={color}
                  className={isStack && series.length > 1 ? styles.area : styles.wash}
                />
              )}
              {count > 1 && <path d={path(upper)} fill="none" stroke={color} className={styles.line} />}
              {count === 1 && upper[0] && <circle cx={upper[0][0]} cy={upper[0][1]} r={4} fill={color} />}
            </g>
          );
        })}
        {only && lastValue !== undefined && (
          <>
            <circle cx={x(last)} cy={y(lastValue)} r={5} fill={colorOf(only)} className={styles.dot} />
            <text x={x(last) + 9} y={y(lastValue) + 4} className={styles.last}>
              {shortValue(lastValue, values)}
            </text>
          </>
        )}
        {pointed !== null &&
          !isColumns &&
          placed.map(({ one, spans }) => (
            <circle
              key={String(one.number ?? "all")}
              cx={x(pointed)}
              cy={y(spans[pointed]?.[1] ?? 0)}
              r={4}
              fill={colorOf(one)}
              className={styles.dot}
            />
          ))}
      </svg>
      {pointed !== null && (
        <div
          className={styles.told}
          aria-hidden="true"
          style={x(pointed) > width / 2 ? { right: width - x(pointed) + 10 } : { left: x(pointed) + 10 }}
        >
          <p>{partName(parts[pointed] ?? "", by)}</p>
          {series
            .filter(({ values: all }) => series.length === 1 || all[pointed] !== 0)
            .map((one) => (
              <p key={String(one.number ?? "all")}>
                {series.length > 1 && <i style={{ background: colorOf(one) }} />}
                <b>{fullValue(one.values[pointed] ?? 0, values)}</b>
                {series.length > 1 && <span>{one.name}</span>}
              </p>
            ))}
        </div>
      )}
    </div>
  );
}
