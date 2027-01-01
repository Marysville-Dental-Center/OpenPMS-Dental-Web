// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout on its paper, where one works on it. Lines of texts and the ends of pages come from app/sheets/measure.ts, as on the print: what is too long
// goes on below its place here, and is marked, so that one sees it. Everything that the mouse does has a key as well (useDesk.ts).
import { type KeyboardEvent, memo, type PointerEvent, type Ref, useMemo, useRef, useState } from "react";
import { linesCutOff, type OnPage } from "../../../../app/sheets/measure";
import { fromArgb } from "../../../../ui/colors";
import type { Draft, FieldDef, Item } from "./draft";
import styles from "./Editor.module.css";
import { hasTabOrder } from "./forms";
import type { Grown } from "./growth";
import type { SheetKind } from "./offered";
import { DrawnByProgram } from "./ProgramPart";
import { pageEnds, pageSize, roomOf } from "./pages";
import { drawnAlone, growthOf } from "./placed";
import {
  around,
  type Box,
  boxOf,
  type Desk,
  type Handle,
  type Help,
  handlesOf,
  helped,
  inBand,
  isMovable,
  placeOfHandle,
  resized,
  withinDesk,
} from "./places";
import { calledOf, fieldName, isFieldKnown, kindOfField } from "./rules";
import { usePicture } from "./usePicture";

const colorOf = ({ ItemColor }: FieldDef) => (ItemColor ? fromArgb(ItemColor) : undefined);

const isOfProgram = ({ FieldType }: FieldDef) => FieldType === "Grid" || FieldType === "Special";

/** What the mouse is doing. `dx`, `dy`: in the units of the paper. */
type Gesture =
  | { kind: "move"; from: Point; keys: ReadonlySet<string>; alone: string; help: Help | null }
  | { kind: "size"; from: Point; key: string; handle: Handle; dx: number; dy: number }
  | { kind: "band"; from: Point; to: Point; before: ReadonlySet<string> };
type Point = readonly [x: number, y: number];

/** So near an edge comes to that of another field, and so far one has to go before it counts as dragging; on the screen. */
const reach = 6;
const slack = 3;

export function Paper({
  ref,
  draft,
  shown,
  chosen,
  readOnly,
  grid,
  isPlacing,
  kind,
  grown,
  lying,
  mates,
  isCounting,
  onChoose,
  onCount,
  onMove,
  onSize,
  onPlace,
  onStamp,
  onKey,
}: {
  ref: Ref<SVGSVGElement>;
  draft: Draft;
  /** What one sees of it, in the order of reading. */
  shown: readonly Item[];
  chosen: ReadonlySet<string>;
  readOnly: boolean;
  /** 0: none. */
  grid: number;
  /** Something new waits for its place. */
  isPlacing: boolean;
  /** What the server says of this kind of layout, as the columns of its tables. */
  kind: SheetKind | null;
  /** Of the one that is chosen: how far it grows on paper, and what it pushes. */
  grown: Grown | null;
  /** Those that lie on another one, and print on it. */
  lying: ReadonlySet<string>;
  /** The boxes that belong to the chosen one. */
  mates: ReadonlySet<string>;
  /** One gives the fields their places in the order of the Tab key. */
  isCounting: boolean;
  onCount: (key: string) => void;
  onChoose: (keys: ReadonlySet<string>) => void;
  onMove: (dx: number, dy: number) => void;
  onSize: (handle: Handle, dx: number, dy: number) => void;
  onPlace: (x: number, y: number) => void;
  /** Alt and a click put there what was copied. Without it nothing is copied. */
  onStamp: ((x: number, y: number) => void) | undefined;
  /** `key`: of the field that has the keyboard. */
  onKey: (event: KeyboardEvent, key: string | null) => void;
}) {
  const { def } = draft;
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const svg = useRef<SVGSVGElement | null>(null);
  const { width } = pageSize(def);
  const room = useMemo(() => roomOf(def), [def]);
  const ends = useMemo(() => pageEnds(def), [def]);
  const desk: Desk = { width, height: room };
  if (width <= 0 || room <= 0) return null;

  const unit = () => width / (svg.current?.getBoundingClientRect().width || width);
  const pointAt = ({ clientX, clientY }: PointerEvent): Point => {
    const place = svg.current?.getBoundingClientRect();
    const by = unit();
    return [(clientX - (place?.left ?? 0)) * by, (clientY - (place?.top ?? 0)) * by];
  };
  const boxesOf = (keys: ReadonlySet<string>): readonly Box[] =>
    shown.filter(({ key, field }) => keys.has(key) && isMovable(field)).map(({ field }) => boxOf(field));

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const at = pointAt(event);
    if (isPlacing) return onPlace(at[0], at[1]);
    const target = event.target as Element;
    const handle = target.closest<SVGElement>("[data-handle]")?.dataset.handle;
    const key = target.closest<SVGElement>("[data-key]")?.dataset.key ?? null;
    if (isCounting) return key === null ? undefined : onCount(key);
    const [first] = chosen;
    if (handle && first) {
      const [x = 0, y = 0] = handle.split(" ").map(Number);
      event.currentTarget.setPointerCapture(event.pointerId);
      setGesture({ kind: "size", from: at, key: first, handle: { x, y } as Handle, dx: 0, dy: 0 });
      return;
    }
    const isMore = event.ctrlKey || event.metaKey;
    if (key === null && event.altKey && onStamp) return onStamp(at[0], at[1]);
    if (key === null) {
      // With a finger one scrolls there.
      if (event.pointerType !== "touch") {
        event.currentTarget.setPointerCapture(event.pointerId);
        setGesture({ kind: "band", from: at, to: at, before: isMore ? chosen : new Set() });
      }
      if (!isMore) onChoose(new Set());
      return;
    }
    if (isMore) {
      const next = new Set(chosen);
      if (!next.delete(key)) next.add(key);
      onChoose(next);
      return;
    }
    const keys = chosen.has(key) ? chosen : new Set([key]);
    if (keys !== chosen) onChoose(keys);
    if (readOnly) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setGesture({ kind: "move", from: at, keys, alone: key, help: null });
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!gesture) return;
    const at = pointAt(event);
    const [dx, dy] = [at[0] - gesture.from[0], at[1] - gesture.from[1]];
    if (gesture.kind === "band") return setGesture({ ...gesture, to: at });
    if (gesture.kind === "size") return setGesture({ ...gesture, dx, dy });
    const by = unit();
    const boxes = boxesOf(gesture.keys);
    if (boxes.length === 0 || (!gesture.help && Math.hypot(dx, dy) < slack * by)) return;
    const box = around(boxes);
    const others = shown
      .filter(({ key, field }) => !gesture.keys.has(key) && field.FieldType !== "Image")
      .map(({ field }) => boxOf(field));
    // With Alt it goes where the hand goes.
    const help = event.altKey ? { dx, dy, across: null, down: null } : helped(box, others, dx, dy, reach * by, grid);
    const [x, y] = withinDesk(box, desk, help.dx, help.dy);
    setGesture({ ...gesture, help: { ...help, dx: x, dy: y } });
  };
  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    setGesture(null);
    if (!gesture) return;
    // On a field too; with Alt one can also drag it, and then it isn't a click.
    if (gesture.kind === "move" && !gesture.help && event.altKey && onStamp) return onStamp(...gesture.from);
    if (gesture.kind === "size") {
      if (gesture.dx !== 0 || gesture.dy !== 0) onSize(gesture.handle, gesture.dx, gesture.dy);
    } else if (gesture.kind === "band") {
      const band = bandOf(gesture);
      if (band.right - band.left > 1 || band.bottom - band.top > 1)
        onChoose(new Set([...gesture.before, ...inBand(shown, band)]));
    } else if (gesture.help) onMove(gesture.help.dx, gesture.help.dy);
    // A click on one of several means that one.
    else if (gesture.keys.size > 1) onChoose(new Set([gesture.alone]));
  };

  const only = chosen.size === 1 ? shown.find(({ key }) => chosen.has(key)) : undefined;
  const inHand =
    only && gesture?.kind === "size" && gesture.key === only.key
      ? resized(only.field, gesture.handle, gesture.dx, gesture.dy, desk)
      : null;
  const shift = gesture?.kind === "move" ? gesture.help : null;
  const handle = Math.max(7, 9 * unit());
  const keyOf = (event: KeyboardEvent) =>
    (event.target as Element).closest<SVGElement>("[data-key]")?.dataset.key ?? null;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a drawing with its fields in it, no fields of a form
    <svg
      ref={(element) => {
        svg.current = element;
        if (typeof ref === "function") ref(element);
        else if (ref) ref.current = element;
      }}
      className={`${styles.paper} ${isPlacing ? styles.placing : ""}`}
      viewBox={`0 0 ${width} ${room}`}
      style={{ maxWidth: `${width / 100}in` }}
      role="group"
      tabIndex={-1}
      aria-label={`The layout on paper, with ${shown.length} ${shown.length === 1 ? "field" : "fields"}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setGesture(null)}
      onKeyDown={(event) => onKey(event, keyOf(event))}
    >
      {shown.map(({ key, field }) => {
        const isChosen = chosen.has(key);
        const now = isChosen && inHand ? inHand : field;
        return (
          // biome-ignore lint/a11y/useSemanticElements: there is no button within a drawing
          <g
            key={key}
            data-key={key}
            role="button"
            tabIndex={0}
            aria-pressed={isChosen}
            aria-label={`${calledOf(field)}, ${now.XPos ?? 0} across, ${now.YPos ?? 0} down${isCounting && hasTabOrder(field) ? `, ${field.TabOrder ? `number ${field.TabOrder}` : "no number"}` : ""}`}
            className={`${styles.item} ${isChosen ? styles.chosen : ""} ${field.FieldType === "Image" ? styles.behind : ""} ${grown?.pushed.includes(key) ? styles.pushed : ""} ${lying.has(key) ? styles.lying : ""} ${mates.has(key) ? styles.mate : ""}`}
            transform={shift && isChosen && isMovable(field) ? `translate(${shift.dx} ${shift.dy})` : undefined}
          >
            <OnPaper field={now} placed={drawnAlone(def, now)} />
            {isOfProgram(now) && <DrawnByProgram field={now} kind={kind} />}
            {isCounting && hasTabOrder(field) && <Count field={field} />}
          </g>
        );
      })}
      {ends.map((end) => (
        <line key={end} className={styles.end} x1={0} x2={width} y1={end} y2={end} />
      ))}
      {only &&
        !readOnly &&
        !shift &&
        handlesOf(only.field).map((one) => {
          const at = placeOfHandle(inHand ?? only.field, one);
          return (
            <rect
              key={`${one.x} ${one.y}`}
              data-handle={`${one.x} ${one.y}`}
              className={styles.handle}
              style={{ cursor: cursorOf(one) }}
              x={at.x - handle / 2}
              y={at.y - handle / 2}
              width={handle}
              height={handle}
            />
          );
        })}
      {only && grown && !shift && !inHand && (
        <rect
          className={styles.grown}
          x={only.field.XPos ?? 0}
          y={only.field.YPos ?? 0}
          width={only.field.Width ?? 0}
          height={grown.height}
        />
      )}
      {shift?.down != null && <line className={styles.help} x1={shift.down} x2={shift.down} y1={0} y2={room} />}
      {shift?.across != null && <line className={styles.help} x1={0} x2={width} y1={shift.across} y2={shift.across} />}
      {gesture?.kind === "band" && <Band box={bandOf(gesture)} />}
    </svg>
  );
}

/** Its place in the order of the Tab key, at its corner. */
const Count = ({ field: { XPos: x = 0, YPos: y = 0, TabOrder } }: { field: FieldDef }) => (
  <g className={TabOrder ? styles.count : styles.noCount}>
    <circle cx={x} cy={y} r={11} />
    <text x={x} y={y + 4} textAnchor="middle">
      {TabOrder || "–"}
    </text>
  </g>
);
const bandOf = ({ from, to }: { from: Point; to: Point }): Box => ({
  left: Math.min(from[0], to[0]),
  top: Math.min(from[1], to[1]),
  right: Math.max(from[0], to[0]),
  bottom: Math.max(from[1], to[1]),
});
const Band = ({ box: { left, top, right, bottom } }: { box: Box }) => (
  <rect className={styles.band} x={left} y={top} width={right - left} height={bottom - top} />
);
const cursorOf = ({ x, y }: Handle): string =>
  x === 0 ? "ns-resize" : y === 0 ? "ew-resize" : x === y ? "nwse-resize" : "nesw-resize";

const OnPaper = memo(function OnPaper({ field, placed }: { field: FieldDef; placed: OnPage<string> | undefined }) {
  // What can't be measured has its frame all the same: nothing is missing here without a word.
  const { pieces = [], letters = null, content = { kind: "line" } } = placed ?? {};
  // Its own frame, however far its text goes.
  const { XPos: x = 0, YPos: y = 0, Width: width = 0, Height: height = 0 } = field;
  const { FieldType, FieldName = "" } = field;
  const color = colorOf(field);
  if (FieldType === "Line") {
    const ends = { x1: x, y1: y, x2: x + width, y2: y + height };
    return (
      <>
        {/* So that one needn't hit a hair */}
        <line className={styles.near} {...ends} />
        <line className={styles.line} {...ends} style={{ stroke: color }} />
      </>
    );
  }
  if (FieldType === "Rectangle") {
    const place = { x, y, width, height };
    return (
      <>
        {/* It is hollow: what stands in it can be hit */}
        <rect className={styles.near} {...place} />
        <rect className={styles.line} {...place} style={{ stroke: color }} />
      </>
    );
  }
  const isTooLong =
    placed !== undefined &&
    FieldType === "StaticText" &&
    growthOf(field) === "None" &&
    linesCutOff({ ...placed, height }) > 0;
  return (
    <>
      <rect className={`${styles.place} ${isTooLong ? styles.tooLong : ""}`} {...{ x, y, width, height }} />
      {FieldType === "Image" ? (
        <Picture {...{ x, y, width, height }} name={FieldName} />
      ) : content.kind === "text" && letters ? (
        pieces.map((piece, at) => (
          <text
            // biome-ignore lint/suspicious/noArrayIndexKey: a line has nothing else to be told by
            key={at}
            className={FieldType === "StaticText" ? styles.words : styles.filled}
            x={piece.x}
            y={piece.baseline}
            textLength={piece.width || undefined}
            lengthAdjust="spacingAndGlyphs"
            style={{
              fill: color,
              fontFamily: `"${content.font.family}", "${letters.family}"`,
              fontSize: `${letters.size}px`,
              fontWeight: content.font.isBold ? 700 : 400,
            }}
          >
            {piece.text}
          </text>
        ))
      ) : (
        FieldType !== "CheckBox" && (
          <text className={styles.name} x={x + 3} y={FieldType === "Grid" ? y + height - 4 : y + 11}>
            {isFieldKnown(FieldType)
              ? [kindOfField(FieldType), FieldName].filter(Boolean).join(": ")
              : `Kept as it is: ${kindOfField(FieldType)}`}
          </text>
        )
      )}
      <title>{fieldName(field)}</title>
    </>
  );
});

/** As wide and as high as its field, whatever its own shape is: so it prints. */
function Picture({ name, ...place }: { name: string; x: number; y: number; width: number; height: number }) {
  const { shown, isMissing } = usePicture(name);
  if (shown) return <image href={shown.address} preserveAspectRatio="none" {...place} />;
  return (
    <text className={styles.name} x={place.x + 3} y={place.y + 11}>
      {`Picture: ${name || "none is chosen"}${name && isMissing ? " (can't be shown)" : ""}`}
    </text>
  );
}
