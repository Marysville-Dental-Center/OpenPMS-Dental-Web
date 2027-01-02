// SPDX-License-Identifier: AGPL-3.0-or-later
// The perio chart as a table of numbers. One goes through it by keys; the mouse clicks, drags over places, and selects teeth by their numbers.
import { type KeyboardEvent, memo, type PointerEvent, type Ref, useEffect, useId, useRef } from "react";
import type { Numbering } from "../../ui/tooth-chart/teeth";
import type { Flag } from "./chart";
import { clicked, dragged, type Entering, toothClicked } from "./entering";
import styles from "./Perio.module.css";
import { type Cell, cellName, isSame, type Kind, type Section, toothOf } from "./places";
import { cellWords, colsOf, marksOf, type ShownRow, type ShownTooth, termOf } from "./view";

export type Colors = Readonly<Record<Flag, string | undefined>>;

const Dots = ({ marks, colors }: { marks: number; colors: Colors }) => (
  <span className={styles.marks}>
    {marksOf(marks).map((flag) => (
      <i
        key={flag}
        className={`${styles.dot} ${styles[flag]}`}
        style={colors[flag] ? { backgroundColor: colors[flag] } : undefined}
      />
    ))}
  </span>
);

interface RowProps {
  row: ShownRow;
  /** The columns of this row where the cursor is, or that are selected. */
  chosen: string;
  isOne: boolean;
  skipped: string;
  /** Columns that somebody has just said numbers for, and those that somebody has to look at. */
  written: string;
  toCheck: string;
  colors: Colors;
  idOf: string;
  /** Said of the one place where the cursor is. */
  words: string | undefined;
}

/** Drawn again only when something in it is another one: a key changes one or two of forty rows. */
const Row = memo(
  function Row({ row, chosen, isOne, skipped, written, toCheck, colors, idOf, words }: RowProps) {
    const [said, doubted] = [new Set(written.split(" ")), new Set(toCheck.split(" "))];
    const on = new Set(chosen.split(" "));
    const gone = new Set(skipped.split(" "));
    const isWide = row.kind === "Mobility";
    return (
      <tr
        data-section={row.section}
        data-kind={row.kind}
        className={`${row.kind === "Probing" ? styles.probing : ""} ${row.kind === "Probing" && row.isShown ? styles.now : ""}`}
      >
        <th scope="row">{row.name}</th>
        {colsOf(row.kind).map((col, at) => {
          const cell = row.cells[at];
          if (!cell) return null;
          const isOn = on.has(String(col));
          const look = [
            (isWide || col % 3 === 1) && styles.edge,
            cell.isOld && styles.old,
            !isWide && cell.text.length > 1 && styles.long,
            cell.isRed && styles.red,
            isOn && (isOne ? styles.cursor : styles.chosen),
            gone.has(String(Math.ceil(col / 3))) && styles.skipped,
            said.has(String(col)) && styles.said,
            doubted.has(String(col)) && styles.doubted,
          ].filter(Boolean);
          return (
            <td
              key={col}
              id={isOn ? `${idOf}-${col}` : undefined}
              colSpan={isWide ? 3 : undefined}
              data-col={row.isOpen ? col : undefined}
              className={look.join(" ") || undefined}
              aria-label={isOn ? words : undefined}
            >
              {cell.text}
              {cell.marks > 0 && <Dots marks={cell.marks} colors={colors} />}
            </td>
          );
        })}
      </tr>
    );
  },
  (one, other) =>
    one.row.print === other.row.print &&
    one.chosen === other.chosen &&
    one.isOne === other.isOne &&
    one.skipped === other.skipped &&
    one.written === other.written &&
    one.toCheck === other.toCheck &&
    one.words === other.words &&
    one.colors === other.colors,
);

function Teeth({
  teeth,
  isUpper,
  entering,
  onTooth,
}: {
  teeth: readonly ShownTooth[];
  isUpper: boolean;
  entering: Entering;
  onTooth: (tooth: number) => void;
}) {
  const at = entering.cells.length === 1 && entering.cells[0] ? toothOf(entering.cells[0]) : 0;
  const names = useRef<HTMLTableRowElement>(null);
  // One stop for the Tab key in each jaw; the arrow keys go from tooth to tooth.
  const first = teeth.find(({ tooth }) => tooth === at || entering.teeth.includes(tooth)) ?? teeth[0];
  const move = (event: KeyboardEvent, from: number) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    names.current?.querySelectorAll("button")[from + step]?.focus();
  };
  return (
    <tr className={styles.teeth} ref={names}>
      <th scope="row">
        <span className="only-read">
          {isUpper ? "Teeth, facial above, lingual below" : "Teeth, lingual above, facial below"}
        </span>
        <span aria-hidden="true">{isUpper ? "F ▴ L ▾" : "L ▴ F ▾"}</span>
      </th>
      {teeth.map(({ tooth, name, isSkipped }, index) => (
        <th key={tooth} scope="col" colSpan={3} className={isSkipped ? styles.skipped : undefined}>
          <button
            type="button"
            tabIndex={tooth === first?.tooth ? 0 : -1}
            aria-pressed={entering.teeth.includes(tooth)}
            aria-label={`Tooth ${name}${isSkipped ? ", skipped" : ""}`}
            className={tooth === at ? styles.at : undefined}
            onClick={() => onTooth(tooth)}
            onKeyDown={(event) => move(event, index)}
          >
            {name}
          </button>
        </th>
      ))}
    </tr>
  );
}

const none: readonly Cell[] = [];
const colsIn = (cells: readonly Cell[], { section, kind, isShown }: ShownRow) =>
  isShown
    ? cells
        .filter((cell) => cell.section === section && cell.kind === kind)
        .map(({ col }) => col)
        .join(" ")
    : "";

export function PerioGrid({
  ref,
  entering,
  rows,
  upper,
  lower,
  numbering,
  usesRecession,
  colors,
  written = none,
  toCheck = none,
  onSpace,
  change,
}: {
  ref: Ref<HTMLTableElement>;
  entering: Entering;
  rows: Readonly<Record<Section, readonly ShownRow[]>>;
  upper: readonly ShownTooth[];
  lower: readonly ShownTooth[];
  numbering: Numbering;
  usesRecession: boolean;
  colors: Colors;
  /** By voice: the last numbers, and those to look at. */
  written?: readonly Cell[];
  toCheck?: readonly Cell[];
  onSpace: () => void;
  change: (next: (now: Entering) => Entering) => void;
}) {
  const id = useId();
  const drag = useRef<Cell | null>(null);
  const { cells, skipped, chart } = entering;
  const [cell] = cells;
  const isOne = cells.length === 1;
  const idOf = (section: Section, kind: Kind) => `${id}-${section}-${kind}`;
  const term = termOf(chart, usesRecession);
  const place = isOne && cell ? `${idOf(cell.section, cell.kind)}-${cell.col}` : undefined;
  /** Where the chart is larger than the screen, it goes along while one types. On opening it stays where it is. */
  const shown = useRef(place);
  useEffect(() => {
    if (place && shown.current !== place) {
      document.getElementById(place)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
    shown.current = place;
  }, [place]);

  const cellUnder = (event: PointerEvent): Cell | null => {
    // While a button is held, a touch screen tells the first place only.
    const under = document.elementFromPoint?.(event.clientX, event.clientY) ?? event.target;
    const place = (under instanceof Element ? under : null)?.closest<HTMLElement>("[data-col]");
    const { section, kind } = place?.closest("tr")?.dataset ?? {};
    if (!place || !section || !kind) return null;
    return { section: Number(section) as Section, kind: kind as Kind, col: Number(place.dataset.col) };
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || (event.target as Element).closest("button")) return;
    const at = cellUnder(event);
    drag.current = event.pointerType === "touch" ? null : at;
    if (at) change((now) => clicked(now, at));
  };
  const over = (event: PointerEvent) => {
    if (!drag.current || event.buttons !== 1) return;
    const at = cellUnder(event);
    if (!at || isSame(at, drag.current)) return;
    drag.current = at;
    change((now) => dragged(now, at));
  };

  const body = (section: Section) =>
    rows[section].map((row) => {
      const here = row.isOpen ? cells.filter((one) => one.section === section && one.kind === row.kind) : [];
      const at = isOne && here[0] ? row.cells[colsOf(row.kind).indexOf(here[0].col)] : undefined;
      // A tooth has the same columns above and below its number.
      const gone = skipped
        .filter((tooth) => tooth <= 16 === section <= 1)
        .map((tooth) => (tooth <= 16 ? tooth : 33 - tooth));
      return (
        <Row
          key={row.key}
          row={row}
          chosen={here.map(({ col }) => col).join(" ")}
          isOne={isOne}
          skipped={gone.join(" ")}
          written={colsIn(written, row)}
          toCheck={colsIn(toCheck, row)}
          colors={colors}
          idOf={idOf(section, row.kind)}
          words={at && here[0] && cellWords(at, cellName(here[0], numbering, term))}
        />
      );
    });
  const teeth = (shown: readonly ShownTooth[], isUpper: boolean) => (
    <tbody>
      <Teeth
        teeth={shown}
        isUpper={isUpper}
        entering={entering}
        onTooth={(tooth) => change((now) => toothClicked(now, tooth))}
      />
    </tbody>
  );
  return (
    <table
      ref={ref}
      // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: numbers are typed into it, and keys go from place to place
      role="grid"
      aria-label="Perio chart"
      aria-readonly={!entering.canEdit}
      aria-activedescendant={place}
      tabIndex={0}
      className={styles.chart}
      onPointerDown={down}
      onPointerMove={over}
      onPointerUp={() => {
        drag.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key !== " " || event.target !== event.currentTarget) return;
        event.preventDefault();
        onSpace();
      }}
    >
      <colgroup>
        <col className={styles.names} />
        <col span={48} />
      </colgroup>
      <tbody>{body(0)}</tbody>
      {teeth(upper, true)}
      <tbody>{body(1)}</tbody>
      <tbody aria-hidden="true">
        <tr className={styles.gap}>
          <td colSpan={49} />
        </tr>
      </tbody>
      <tbody>{body(2)}</tbody>
      {teeth(lower, false)}
      <tbody>{body(3)}</tbody>
    </table>
  );
}
