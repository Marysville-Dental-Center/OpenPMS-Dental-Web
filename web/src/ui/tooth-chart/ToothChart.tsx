// SPDX-License-Identifier: AGPL-3.0-or-later

import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type ArrangedTeeth, arrangeTeeth } from "./arrange";
import { type ChartContent, type Surface, surfaces } from "./content";
import { ChartDrawing, type DrawingStatus, type DrawReport } from "./drawing";
import type { Hit } from "./hit";
import {
  type Direction,
  isSameSelection,
  movePress,
  neighborOf,
  numberRows,
  type Press,
  press,
  toggled,
} from "./selecting";
import styles from "./ToothChart.module.css";
import { ToothChartWords } from "./ToothChartWords";
import { hasSurface, type ToothId, toothLabel } from "./teeth";
import { chartWords, toothName } from "./words";

export type ToothChartProps = {
  readonly content: ChartContent;
  readonly selected: readonly ToothId[];
  /** All selected teeth after somebody has clicked, moved over several with the button pressed, or pressed Space. */
  readonly onSelect: (teeth: readonly ToothId[]) => void;
  /** A single tooth was clicked, and this surface of it. It comes after `onSelect`. By keyboard: the letter of the surface. */
  readonly onToothClick?: (hit: Hit) => void;
  readonly label?: string;
  /** For measuring: after each time something was drawn. */
  readonly onDrawn?: (report: DrawReport) => void;
};

/** Why there is no drawing. */
const reasons: Readonly<Record<Exclude<DrawingStatus, "loading" | "drawn">, string>> = {
  noWebGl: "This browser can't draw the tooth chart, as it has no WebGL2. This is what it would show:",
  lost: "The computer has taken the graphics card away from the tooth chart. It is drawn again as soon as it can be. Until then:",
  noModels: "The tooth models could not be loaded, so the chart can't be drawn. This is what it would show:",
};

/**
 * The tooth chart as in the Windows program. It asks no server for anything but its models, and decides nothing about treatments: `content`
 * says what is drawn where in which color.
 */
export function ToothChart(props: ToothChartProps) {
  const { content, selected, label = "Tooth chart" } = props;
  const teeth = useMemo(() => arrangeTeeth(content), [content]);
  const host = useRef<HTMLDivElement>(null);
  const drawing = useRef<ChartDrawing | null>(null);
  const latest = useRef({ props, teeth });
  const [status, setStatus] = useState<DrawingStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  /** What is selected while the button is still pressed. The page hears of it when it is let go. */
  const [pressed, setPressed] = useState<readonly ToothId[] | null>(null);
  const [active, setActive] = useState<ToothId>("1");
  const [focused, setFocused] = useState<ToothId | null>(null);
  const group = useId();
  const shownSelection = pressed ?? selected;

  useLayoutEffect(() => {
    latest.current = { props, teeth };
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt begins from the start
  useLayoutEffect(() => {
    if (!host.current) return;
    const begun = new ChartDrawing(host.current, {
      onStatus: setStatus,
      onDrawn: (report) => latest.current.props.onDrawn?.(report),
    });
    drawing.current = begun;
    return () => {
      drawing.current = null;
      begun.end();
    };
  }, [attempt]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the drawing of a new attempt knows nothing yet
  useLayoutEffect(() => {
    drawing.current?.show({ content, teeth, selected: new Set(shownSelection), focused });
  }, [content, teeth, shownSelection, focused, attempt]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let current: Press | null = null;
    const down = (event: PointerEvent) => {
      const point = event.button === 0 ? drawing.current?.pointAt(event.clientX, event.clientY) : null;
      if (!point) return;
      element.setPointerCapture(event.pointerId);
      current = press(latest.current.teeth, latest.current.props.selected, point.mm);
      setPressed(current.selected);
    };
    const move = (event: PointerEvent) => {
      const point = current && drawing.current?.pointAt(event.clientX, event.clientY);
      if (!current || !point) return;
      current = movePress(latest.current.teeth, current, point.mm);
      setPressed(current.selected);
    };
    const up = (event: PointerEvent) => {
      const ended = current;
      if (!ended) return;
      current = null;
      setPressed(null);
      setActive(ended.tooth);
      const { onSelect, onToothClick, selected: before } = latest.current.props;
      if (!isSameSelection(ended.selected, before)) onSelect(ended.selected);
      const point = drawing.current?.pointAt(event.clientX, event.clientY);
      if (ended.hasMoved || !point) return;
      // The tooth is the one of the column, as in the Windows program. A neighbor that leans into it has no surface here.
      const hit = drawing.current?.hitAt(point.pixel);
      onToothClick?.({ tooth: ended.tooth, surface: hit?.tooth === ended.tooth ? hit.surface : null });
    };
    const cancel = () => {
      current = null;
      setPressed(null);
    };
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", cancel);
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", cancel);
    };
  }, []);

  const numbers = numberRows(teeth).flat();
  const reachable = numbers.includes(active) ? active : numbers[0];
  const says = new Map(chartWords(content).map((words) => [words.tooth, words.says.join("; ")]));

  const onKeyDown = (event: KeyboardEvent, tooth: ToothId) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const next = nextTooth(teeth, tooth, event.key);
    const surface = surfaceOfKey(tooth, event.key);
    if (next) {
      setActive(next);
      document.getElementById(`${group}${next}`)?.focus();
    } else if (surface) {
      props.onToothClick?.({ tooth, surface });
    } else {
      return;
    }
    event.preventDefault();
  };

  const hasDrawing = status === "drawn" || status === "loading";
  return (
    <section aria-label={label} className={styles.chart}>
      <div ref={host} className={hasDrawing ? styles.picture : styles.away} />
      {!hasDrawing && (
        <>
          <p role="status">{reasons[status]}</p>
          {status === "noModels" && (
            <button type="button" onClick={() => setAttempt(attempt + 1)}>
              Try again
            </button>
          )}
          <ToothChartWords content={content} />
        </>
      )}
      <fieldset className={hasDrawing ? styles.onlyRead : undefined}>
        <legend>Teeth. Arrow keys go from tooth to tooth, Space selects, the letter of a surface clicks it.</legend>
        {numbers.map((tooth) => (
          <button
            key={tooth}
            id={`${group}${tooth}`}
            type="button"
            aria-pressed={shownSelection.includes(tooth)}
            aria-label={[toothName(tooth, content), says.get(tooth)].filter(Boolean).join(": ")}
            tabIndex={tooth === reachable ? 0 : -1}
            onFocus={() => setFocused(tooth)}
            onBlur={() => setFocused(null)}
            onKeyDown={(event) => onKeyDown(event, tooth)}
            onClick={() => {
              setActive(tooth);
              props.onSelect(toggled(selected, [tooth]));
              props.onToothClick?.({ tooth, surface: null });
            }}
          >
            {toothLabel(tooth, content.numbering ?? "universal")}
          </button>
        ))}
      </fieldset>
    </section>
  );
}

const directions: Readonly<Record<string, Direction>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

function nextTooth(teeth: ArrangedTeeth, tooth: ToothId, key: string): ToothId | null {
  const direction = directions[key];
  if (direction) return neighborOf(teeth, tooth, direction);
  const row = numberRows(teeth).find((one) => one.includes(tooth));
  if (key === "Home") return row?.[0] ?? null;
  if (key === "End") return row?.at(-1) ?? null;
  return null;
}

/** M, O, D, B, L, F, I, V, and 5 for the band at the gum line on the tongue's side, which is written L5. */
function surfaceOfKey(tooth: ToothId, key: string): Surface | null {
  const name = key === "5" ? "L5" : key.toUpperCase();
  return surfaces.find((surface) => surface === name && hasSurface(tooth, surface)) ?? null;
}
