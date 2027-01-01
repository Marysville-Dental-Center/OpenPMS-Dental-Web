// SPDX-License-Identifier: AGPL-3.0-or-later

import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "../Button";
import { contrast } from "../colors";
import { type ArrangedTeeth, arrangeTeeth } from "./arrange";
import { type ChartContent, type Surface, surfaces, usualColors } from "./content";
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
import { type ChartTool, colorRadius, type Draft, drawingNear, eraserRadius, textPlace, withDraft } from "./tools";
import { chartWords, toothName } from "./words";

export type ToothChartProps = {
  readonly content: ChartContent;
  readonly selected: readonly ToothId[];
  /** All selected teeth after somebody has clicked, moved over several with the button pressed, or pressed Space. */
  readonly onSelect: (teeth: readonly ToothId[]) => void;
  /** A single tooth was clicked, and this surface of it. It comes after `onSelect`. By keyboard: the letter of the surface. */
  readonly onToothClick?: (hit: Hit) => void;
  /** What a press does instead of selecting. */
  readonly tool?: ChartTool | undefined;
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
  const [draft, setDraft] = useState<Draft | null>(null);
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
    const shown = draft ? withDraft(content, draft) : content;
    drawing.current?.show({ content: shown, teeth, selected: new Set(shownSelection), focused });
  }, [content, draft, teeth, shownSelection, focused, attempt]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let current: Press | null = null;
    let using: Using | null = null;
    const down = (event: PointerEvent) => {
      const point = event.button === 0 ? drawing.current?.pointAt(event.clientX, event.clientY) : null;
      if (!point) return;
      element.setPointerCapture(event.pointerId);
      const { tool, content } = latest.current.props;
      if (tool && drawing.current) {
        using = use(tool, content, drawing.current, event, setDraft);
        return;
      }
      current = press(latest.current.teeth, latest.current.props.selected, point.mm);
      setPressed(current.selected);
    };
    const move = (event: PointerEvent) => {
      using?.move(event);
      const point = current && drawing.current?.pointAt(event.clientX, event.clientY);
      if (!current || !point) return;
      current = movePress(latest.current.teeth, current, point.mm);
      setPressed(current.selected);
    };
    const up = (event: PointerEvent) => {
      using?.up();
      using = null;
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
      using = null;
      setDraft(null);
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
  const ground = content.colors?.background ?? usualColors.background;
  // A practice's own ground is a field in the card. White is the card's own.
  const isFramed = hasDrawing && contrast(ground, "#ffffff") > 1.1;
  return (
    <section aria-label={label} className={styles.chart}>
      <div
        className={`${isFramed ? styles.framed : ""} ${content.isOrtho ? styles.ortho : ""}`}
        style={isFramed ? { backgroundColor: ground } : undefined}
      >
        <div ref={host} className={hasDrawing ? styles.picture : styles.away} data-tool={props.tool?.kind} />
      </div>
      {!hasDrawing && (
        <>
          <p role="status">{reasons[status]}</p>
          {status === "noModels" && <Button onPress={() => setAttempt(attempt + 1)}>Retry</Button>}
          <ToothChartWords content={content} />
        </>
      )}
      <fieldset className={hasDrawing ? styles.onlyRead : styles.teeth}>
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

/** A tool from the press until it is let go. */
interface Using {
  move: (event: PointerEvent) => void;
  up: () => void;
}
const nothing: Using = { move: () => {}, up: () => {} };

function use(
  tool: ChartTool,
  { drawings = [], labels = [] }: ChartContent,
  chart: ChartDrawing,
  first: PointerEvent,
  onDraft: (draft: Draft | null) => void,
): Using {
  const at = (event: PointerEvent) => chart.drawingPointAt(event.clientX, event.clientY);
  const labelAt = () => {
    const point = chart.pointAt(first.clientX, first.clientY);
    const found = point && chart.labelAt(point.pixel);
    const id = found ? labels[found.place]?.id : undefined;
    return found && id !== undefined ? { id, at: found.at } : null;
  };
  switch (tool.kind) {
    case "pen": {
      const points = [at(first)].flatMap((point) => point ?? []);
      return {
        move: (event) => {
          // A browser tells several places at once when the hand is quicker than the picture.
          const all = event.getCoalescedEvents?.() ?? [];
          for (const one of all.length > 0 ? all : [event]) {
            const point = at(one);
            const last = points.at(-1);
            if (point && (point.x !== last?.x || point.y !== last?.y)) points.push(point);
          }
          onDraft({ stroke: { color: tool.color, points: [...points] } });
        },
        up: () => {
          onDraft(null);
          // A click alone is no drawing: nothing of it would be seen.
          if (points.length > 1) tool.onStroke(points);
        },
      };
    }
    case "eraser": {
      const erased = new Set<number>();
      const erase = (event: PointerEvent) => {
        const point = at(event);
        const rest = drawings.filter(({ id }) => id !== undefined && !erased.has(id));
        const found = point && drawingNear(rest, point, eraserRadius)?.id;
        if (typeof found !== "number") return;
        erased.add(found);
        tool.onErase(found);
      };
      erase(first);
      return { ...nothing, move: erase };
    }
    case "color": {
      const point = at(first);
      const found = point && drawingNear(drawings, point, colorRadius)?.id;
      if (typeof found === "number") tool.onDrawing(found);
      else {
        const label = labelAt();
        if (label) tool.onLabel(label.id);
      }
      return nothing;
    }
    case "moveText": {
      const label = labelAt();
      const from = at(first);
      if (!label || !from) return nothing;
      let to: typeof from | null = null;
      return {
        move: (event) => {
          const now = at(event);
          if (!now) return;
          to = { x: label.at.x + now.x - from.x, y: label.at.y + now.y - from.y };
          onDraft({ label: { id: label.id, at: to } });
        },
        up: () => {
          onDraft(null);
          if (to) tool.onMoved(label.id, textPlace(to));
        },
      };
    }
  }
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
