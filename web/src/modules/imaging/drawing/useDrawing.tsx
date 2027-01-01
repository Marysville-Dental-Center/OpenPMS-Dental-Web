// SPDX-License-Identifier: AGPL-3.0-or-later
// Draw: the tools on an image by itself or on a mount. Each makes one thing at a time, which is saved at once and can be taken back. After the
// Windows app (ControlImageDisplay.cs, panelMain_MouseDown, panelMain_MouseMove and panelMain_MouseUp; ToolBarMeasure_Click,
// ToolBarSetScale_Click).
import { type ReactNode, useCallback, useReducer, useRef, useState } from "react";
import { type Blocked, blockedText } from "../../../ui/Button";
import type { Orientation, Point, Size } from "../../../ui/image-viewer/geometry";
import type { DrawPart, Hand, HandAt } from "../../../ui/image-viewer/useHand";
import type { OnPoint } from "../../../ui/image-viewer/useStage";
import {
  coloredAt,
  type Draft,
  type Drawing,
  drawn,
  erasedAt,
  extended,
  FINDING,
  type Grip,
  gripAt,
  isUnder,
  lengthOf,
  lineToExtend,
  type Measure,
  movedTo,
  NO_SCALE,
  nearFor,
  newFontSize,
  pointMoved,
  pointRemoved,
  pointsOf,
  type Scale,
  type Sheet,
  scaled,
  scaleIn,
  segmentOf,
  wordsOf,
  written,
} from "../changes/drawings";
import { withSize } from "../changes/layers";
import type { KeptScale } from "../changes/useDrawn";
import { DrawBar } from "./DrawBar";
import { Drawings, drawnWords } from "./Drawings";
import { AS_TAKEN } from "./ink";
import { FindingWords, findingAt, type Pointed } from "./Layers";
import { type Hidden, shownDrawing } from "./masks";
import { FROM, lengthWords, type ScaleInUse } from "./scale";
import type { ShownDrawing } from "./shownHere";
import { against, begun, draftOf, faultsOf, opened, placedAt, placeOf, previewOf, type TextEdit } from "./textEdit";
import { lettersOf, uprightOn } from "./texts";
import { useHidden } from "./useHidden";
import { HiddenFindings, HiddenWords, isHiding, setLayers, useLayers } from "./useLayers";

export type DrawTool =
  "Text" | "Pen" | "Line" | "Polygon" | "EditPoints" | "Measure" | "SetScale" | "Eraser" | "ChangeColor";

const HOW: Record<DrawTool, string> = {
  Text: "Click where a text is to begin. Drag one to move it, or click on it to change it.",
  Pen: "Draw with the button held down.",
  Polygon: "Draw around an area with the button held down. It is filled.",
  Line: "Click where it begins and where it ends, or drag. Begin at the last point of a line to go on with it.",
  EditPoints: "Drag a point of a line, or a place between two for a new one. With Shift a click removes a point.",
  Measure: "Point at a line to read its length. A click keeps it here.",
  SetScale: "Click on a line whose length you know, or type the scale.",
  Eraser: "Click on what is to go, or drag over it.",
  ChangeColor: "Click on what is to have this color. A text has the background too.",
};
const REMOVING = "Click on a point of a line to remove it. With the last but one the line goes.";
const NO_LINE = "Draw a line before using measure.";
const HELD = "The arrow keys draw, Enter ends it.";
const WRITING = "Click or drag on the picture to put it elsewhere. Enter saves it.";
const MASKED = "You may not see all of this text, so its words stay. Its place, size and colors can be changed.";
const CLASH = "Somebody has changed this text meanwhile. Save again to have it as it is here.";
const ERASED = "Somebody has erased this text meanwhile. Save again to write it anew.";
/** So far one goes with the pen until there is a new point, and so many of them one drawing holds. */
const [APART, MOST] = [3, 4000];
const NOT_KEPT = "The practice's usual scale couldn't be kept with the image, so it was only measured with it.";

export interface DrawingOn {
  /** What is stored there, the scale too. */
  stored: readonly Drawing[];
  /** What of it shows. */
  shown: readonly ShownDrawing[];
  /** Of an image as it was taken, or of the mount. */
  size: Size;
  /** How the image lies. */
  lie?: Pick<Orientation, "turn" | "flipped">;
  on: Sheet["on"];
  scale: ScaleInUse | null;
  /** Keeps the practice's usual scale with the image, or says which one it has by now. */
  keepUsual?: (() => Promise<KeptScale>) | undefined;
  colors: Pick<Sheet, "color" | "ground">;
  onColors: (change: Partial<Pick<Sheet, "color" | "ground">>) => void;
  /** Why nothing can be changed. To measure one may all the same. */
  blocked: Blocked;
  /** Why there is no drawing here at all. */
  why?: string | undefined;
  save: (draft: Draft, does: string) => Promise<boolean>;
  /** The button Layers. */
  layersButton?: ReactNode;
}

interface Measured {
  line: Drawing;
  at: Point;
  zoom: number;
}
/** What the tool is at. */
interface InHand {
  /** A new line, or one that goes on. */
  line?: { from: Drawing | undefined; points: Point[]; isSecond: boolean } | undefined;
  grip?: (Grip & { to: Point }) | undefined;
  /** The pen, or the edge of an area. */
  stroke?: { type: "Pen" | "Polygon"; points: Point[] } | undefined;
  /** A text that is moved, or one that comes. `to`: where it is now. */
  text?: { of: Drawing | undefined; from: Point; down: Point; to?: Point } | undefined;
  /** The button is down for the eraser or the color. */
  isPassing?: boolean;
}

export function useDrawing(given: DrawingOn) {
  const {
    stored,
    shown,
    size,
    lie = AS_TAKEN,
    on,
    scale,
    keepUsual,
    colors,
    onColors,
    blocked,
    why,
    save,
    layersButton,
  } = given;
  const [isOpen, setOpen] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  const [tool, setTool] = useState<DrawTool | null>(null);
  const [isRemoving, setRemoving] = useState(false);
  /** In place of how the tool works. */
  const [said, say] = useState("");
  const [measured, setMeasured] = useState<(Measured & { isKept: boolean }) | null>(null);
  const [pixels, setPixels] = useState<number | null>(null);
  /** Saves that are on their way. They show at once, and nothing is done to them until the answer is there. */
  const [waiting, setWaiting] = useState<readonly { draft: Draft }[]>([]);
  const [text, setText] = useState<TextEdit | null>(null);
  const [isSaving, setSaving] = useState(false);
  const layers = useLayers();
  const inHand = useRef<InHand>({});
  const [, redraw] = useReducer((count: number) => count + 1, 0);

  const isFixed = blockedText(blocked) !== undefined;
  const sheet: Sheet = { on, size, ...colors };
  const hidden = useHidden();
  /** As it shows. What the tools change and send is always as it is stored. */
  const measure: Measure = useCallback(
    (drawing) => lettersOf(withSize(shownDrawing(drawing, hidden), layers), lie),
    [hidden, layers, lie],
  );

  const send = async (draft: Draft, does: string) => {
    const one = { draft };
    setWaiting((all) => [...all, one]);
    await save(draft, does);
    // A moment later, so that what was read or saved shows first.
    setTimeout(() => setWaiting((all) => all.filter((other) => other !== one)));
  };
  const busy = new Set(
    waiting.flatMap(({ draft }) => ("add" in draft ? [] : ["change" in draft ? draft.change : draft.erase])),
  );
  /** What a tool finds at a place: only what shows there. */
  const under = ({ x, y }: Point): Drawing[] =>
    shown
      .filter(({ drawing }) => ![...busy].some((one) => one.ImageDrawNum === drawing.ImageDrawNum))
      .filter(({ slot }) => !slot || isIn(slot, { x, y }))
      // As it is stored: on the screen a text may have another size.
      .map(({ drawing }) => stored.find((one) => one.ImageDrawNum === drawing.ImageDrawNum) ?? drawing);

  const dropHand = () => {
    inHand.current = {};
    redraw();
  };
  const choose = (next: DrawTool | null, words = "") => {
    dropHand();
    setText(null);
    // Nobody draws, or looks for something to erase, where it doesn't show.
    if (next && !layers.hasDrawings) setLayers({ hasDrawings: true });
    setMeasured(null);
    setPixels(null);
    setRemoving(false);
    say(words);
    setTool(next);
  };
  const close = () => {
    choose(null);
    setOpen(false);
  };
  /** Without the right to draw there is no line to go to. */
  const toLine = (words: string) => choose(isFixed ? null : "Line", words);
  const toMeasure = () => {
    const isLine = (one: Drawing) => one.DrawType === "Line";
    if (!shown.some(({ drawing }) => isLine(drawing)) && !(isHiding(layers, stored) && stored.some(isLine)))
      return toLine(NO_LINE);
    if (!scale) return toLine(NO_SCALE);
    choose("Measure");
    if (scale.from === "practice" && !isFixed)
      void keepUsual?.().then((kept) => {
        if (kept === "refused") say(NOT_KEPT);
      });
  };
  const choices: Record<DrawTool, () => void> = {
    Text: () => choose("Text"),
    Pen: () => choose("Pen"),
    Polygon: () => choose("Polygon"),
    Line: () => choose("Line"),
    EditPoints: () => choose("EditPoints"),
    Measure: toMeasure,
    SetScale: () => choose("SetScale"),
    Eraser: () => choose("Eraser"),
    ChangeColor: () => choose("ChangeColor"),
  };

  // ---- The tools ------------------------------------------------------------------------------------------------------------------------

  const near = (what: Parameters<typeof nearFor>[0], { zoom, isFinger }: HandAt) => nearFor(what, zoom, isFinger);
  const lineAt = (at: HandAt): Drawing | undefined =>
    under(at).find((one) => one.DrawType === "Line" && isUnder(one, at, near("point", at), measure));

  const endLine = (at: Point) => {
    const { line } = inHand.current;
    dropHand();
    if (!line) return;
    const draft = line.from ? extended(line.from, [at], size) : drawn("Line", [...line.points.slice(0, -1), at], sheet);
    if (draft) void send(draft, "Line");
  };
  const eraseAt = (at: HandAt): boolean => {
    const all = under(at);
    const draft = erasedAt(all, at, near("eraser", at), measure);
    if (draft) void send(draft, "Eraser");
    return draft !== null || !all.some((one) => one.Finding && isUnder(one, at, near("eraser", at), measure));
  };
  const colorAt = (at: HandAt): boolean => {
    const all = under(at);
    const draft = coloredAt(all, at, near("color", at), measure, colors);
    if (draft) void send(draft, "Change Color");
    return draft !== null || all.some((one) => isUnder(one, at, near("color", at), measure));
  };
  /** The pen, and the edge of an area: each way with the button down is one. */
  const byHand = (type: "Pen" | "Polygon"): Omit<Hand, "name"> => {
    const end = () => {
      const { stroke } = inHand.current;
      dropHand();
      const draft = stroke && drawn(type, stroke.points, sheet);
      if (draft) void send(draft, type);
    };
    return {
      isHolding: true,
      held: HELD,
      onDown: (at) => {
        say("");
        inHand.current = { stroke: { type, points: [at] } };
        redraw();
        return true;
      },
      onMove: (at) => {
        const { stroke } = inHand.current;
        const last = stroke?.points.at(-1);
        if (!stroke || !last || Math.abs(at.x - last.x) + Math.abs(at.y - last.y) < APART) return;
        if (stroke.points.length >= MOST) {
          // One drawing is full. With the pen one goes on in the next; an area is one or none.
          if (type === "Polygon") return say("This area has as many points as one can have.");
          end();
          inHand.current = { stroke: { type, points: [last] } };
        }
        inHand.current.stroke?.points.push(at);
        redraw();
      },
      onUp: end,
      onCancel: dropHand,
    };
  };
  const textAt = (at: Point) => under(at).find((one) => one.DrawType === "Text" && isUnder(one, at, 0, measure));
  const moved = ({ from, down }: { from: Point; down: Point }, at: Point): Point => ({
    x: from.x + at.x - down.x,
    y: from.y + at.y - down.y,
  });
  const ofText: Omit<Hand, "name"> = {
    isHolding: true,
    isTyped: text !== null,
    held: "Taken hold of. The arrow keys move it, Enter lets go; at once again, it opens the text.",
    onDown: (at) => {
      if (isSaving) return false;
      const of = text ? undefined : textAt(at);
      inHand.current = { text: { of, from: text ? placeOf(text) : of ? wordsOf(of) : at, down: at } };
      if (!text) say("");
      return of || text ? true : undefined;
    },
    onMove: (at) => {
      const now = inHand.current.text;
      if (!now || !at.hasMoved) return;
      if (text) return setText(placedAt(text, moved(now, at), size));
      now.to = moved(now, at);
      redraw();
    },
    onUp: (at) => {
      const now = inHand.current.text;
      dropHand();
      if (!now) return;
      if (text) {
        if (!at.hasMoved) setText(placedAt(text, at, size));
      } else if (now.of && at.hasMoved) {
        const draft = movedTo(now.of, moved(now, at), size);
        if ("to" in draft && draft.to.DrawText !== now.of.DrawText) void send(draft, "Text");
      } else setText(now.of ? opened(now.of, at.zoom) : begun(now.down, at.zoom, colors));
    },
    onCancel: dropHand,
  };
  const hands: Record<DrawTool, Omit<Hand, "name">> = {
    Text: ofText,
    Pen: byHand("Pen"),
    Polygon: byHand("Polygon"),
    Line: {
      onDown: (at) => {
        say("");
        const { line } = inHand.current;
        if (line) {
          line.isSecond = true;
          line.points = line.points.with(-1, at);
        } else {
          const from = lineToExtend(under(at), at, near("point", at));
          inHand.current = { line: { from, points: [...(from ? pointsOf(from) : [at]), at], isSecond: false } };
        }
        redraw();
      },
      onMove: (at) => {
        const { line } = inHand.current;
        if (!line) return;
        line.points = line.points.with(-1, at);
        redraw();
      },
      onUp: (at) => {
        const { line } = inHand.current;
        if (line?.isSecond || (line && at.hasMoved)) endLine(at);
      },
      onCancel: () => {
        const { line } = inHand.current;
        if (line?.isSecond) line.isSecond = false;
        else dropHand();
      },
    },
    EditPoints: {
      isHolding: true,
      onDown: (at) => {
        say("");
        if (at.isShift || isRemoving) {
          const made = pointRemoved(under(at), at, near("point", at), size);
          if (made && "why" in made) say(made.why);
          else if (made) void send(made, "Edit Points");
          return false;
        }
        const grip = gripAt(under(at), at, near("point", at));
        if (!grip) return false;
        inHand.current = { grip: { ...grip, to: grip.points[grip.at] ?? at } };
        redraw();
        return true;
      },
      onMove: (at) => {
        const { grip } = inHand.current;
        if (!grip) return;
        grip.to = at;
        redraw();
      },
      onUp: (at) => {
        const { grip } = inHand.current;
        dropHand();
        const draft = grip && pointMoved(grip, at.hasMoved ? at : grip.to, size);
        if (draft) void send(draft, "Edit Points");
      },
      onCancel: dropHand,
    },
    Measure: {
      onDown: (at) => {
        const line = lineAt(at);
        setMeasured(line ? { line, at, zoom: at.zoom, isKept: true } : null);
      },
      onMove: (at) => {
        if (measured?.isKept) return;
        const line = lineAt(at);
        if (line || measured) setMeasured(line ? { line, at, zoom: at.zoom, isKept: false } : null);
      },
    },
    SetScale: {
      isTyped: true,
      onDown: (at) => {
        const line = lineAt(at);
        setPixels(line ? lengthOf(pointsOf(line)) : null);
        if (line) say("");
        else say("There is no line here. Click on one, or type the scale.");
      },
    },
    Eraser: {
      onDown: (at) => {
        inHand.current = { isPassing: true };
        say(eraseAt(at) ? "" : FINDING);
      },
      onMove: (at) => void (inHand.current.isPassing && eraseAt(at)),
      onUp: dropHand,
      onCancel: dropHand,
    },
    ChangeColor: {
      onDown: (at) => {
        inHand.current = { isPassing: true };
        say(colorAt(at) ? "" : "Nothing is drawn here.");
      },
      onMove: (at) => void (inHand.current.isPassing && colorAt(at)),
      onUp: dropHand,
      onCancel: dropHand,
    },
  };

  const { line, grip, stroke } = inHand.current;
  const isAtWork = tool !== null && Boolean(line || grip || stroke || inHand.current.text);
  const cancelText = () => {
    dropHand();
    setText(null);
    say("");
  };
  const endOne = () => {
    if (text) {
      if (!isSaving) cancelText();
    } else if (isAtWork) dropHand();
    else if (tool) choose(null);
    else close();
  };
  // ---- What shows -----------------------------------------------------------------------------------------------------------------------

  const now = withWaiting(shown, waiting, inHand.current, sheet, text).map((one) => ({
    ...one,
    drawing: withSize(one.drawing, layers),
  }));
  const length = measured && scale ? lengthWords(pointsOf(measured.line), scale) : "";
  const isSomething = now.length > 0;
  const show = (zoom: number): ReactNode => (
    <>
      <Drawings drawings={now} size={size} zoom={zoom} lie={lie} />
      {tool === "EditPoints" && <Points drawings={now} zoom={zoom} />}
      {text && (
        <Around {...measure({ ...text.of, ...previewOf(text) } as Drawing)} at={placeOf(text)} zoom={zoom} lie={lie} />
      )}
      {measured && length && <Length text={length} at={measured.at} zoom={zoom} lie={lie} />}
    </>
  );
  const write = () => {
    if (!measured) return;
    // As far from the pointer as in the Windows app, so that the line stays free.
    const at = { x: measured.at.x + 17 / measured.zoom, y: measured.at.y + 4 / measured.zoom, text: length };
    void send(written(at, newFontSize(measured.zoom, 9), sheet), "Measure");
    // So that one can move it at once.
    choose("Text");
  };
  const keep = async (draft: Draft) => {
    setSaving(true);
    const isDone = await save(draft, "Text");
    setSaving(false);
    if (isDone) cancelText();
  };
  /** With masks nobody types in it: what would be stored then. As soon as the words are the person's own they show as they are typed. */
  const masked = text?.of && text.text === wordsOf(text.of).text ? masksIn(text.of, hidden) : undefined;
  /** As it is stored now. Null: it isn't any more. */
  const newest = ({ of }: TextEdit) => stored.find((one) => one.ImageDrawNum === of?.ImageDrawNum) ?? null;
  const saveText = () => {
    if (!text) return {};
    const faults = faultsOf(text, size);
    if (Object.keys(faults).length > 0) return faults;
    const there = text.of && newest(text);
    if (there === null) {
      setText({ ...text, of: undefined });
      say(ERASED);
      return {};
    }
    const { edit, isClash } = there ? against(text, there) : { edit: text, isClash: false };
    setText(edit);
    if (isClash) say(CLASH);
    else {
      const draft = draftOf(edit, sheet);
      if (draft) void keep(draft);
      else cancelText();
    }
    return {};
  };
  const setScale = async (to: Scale) => {
    await send(scaled(to, stored, sheet), "Set Scale");
    setPixels(null);
  };

  const told = [length && scale && `${length}, by ${FROM[scale.from]}`, said].filter(Boolean).join(". ");
  const words =
    told ||
    (tool === "SetScale" && pixels !== null && `The line is ${Number(pixels.toPrecision(7))} pixels long`) ||
    (text && (masked === undefined ? WRITING : MASKED)) ||
    (tool && (isRemoving ? REMOVING : HOW[tool])) ||
    (isFixed
      ? `${blockedText(blocked)}. To measure one may all the same.`
      : "Choose what to draw. Edit Points, Measure and Set Scale come with Line.");
  const draw: DrawPart = {
    isOpen: isOpen && why === undefined,
    onOpen: () => {
      setOpen(true);
      setWasOpen(true);
    },
    onClose: close,
    wasOpen,
    why,
    beside: layersButton,
    hand: isOpen && tool && why === undefined ? { name: text ? "writing" : tool, ...hands[tool] } : undefined,
    bar: (more, asked) => (
      <DrawBar
        more={more}
        onPan={() => choose(null)}
        tool={tool}
        choices={choices}
        blocked={blocked}
        words={asked ?? words}
        colors={colors}
        onColors={onColors}
        removing={tool === "EditPoints" ? { isOn: isRemoving, onChange: setRemoving } : undefined}
        writing={tool === "Measure" ? { onWrite: write, isReady: Boolean(measured?.isKept && length) } : undefined}
        filter={{
          isHiding: !layers.hasDrawings,
          onChange: (isOn) => {
            if (isOn) choose(null);
            setLayers({ hasDrawings: !isOn });
          },
        }}
        text={
          text
            ? {
                edit: text,
                onChange: setText,
                onSave: saveText,
                onDelete: () => void (text.of && keep({ erase: newest(text) ?? text.of })),
                onCancel: cancelText,
                isSaving,
                masked,
                fixedSize: layers.fontSize,
              }
            : undefined
        }
        scale={
          tool === "SetScale"
            ? {
                // What counts now: its own, or the practice's for an image that has none.
                text: scaleIn(stored)?.DrawingSegment ?? "",
                usual: scale?.from === "practice" ? scale.spacing : null,
                pixels,
                onSave: setScale,
              }
            : undefined
        }
        onClose={close}
        esc={{ does: text || isAtWork ? "Nothing of it" : tool ? "End the tool" : "Close Draw", run: endOne }}
      />
    ),
  };
  // ---- What a finding says --------------------------------------------------------------------------------------------------------------
  const tell = useRef<((now: Pointed) => void) | null>(null);
  const onPoint: OnPoint = (at) => {
    const finding = at && findingAt(shown, at);
    tell.current?.(finding ? { finding, x: at.clientX, y: at.clientY } : null);
  };
  return {
    draw,
    onPoint,
    atPointer: <FindingWords tell={tell} />,
    drawn: isSomething || measured || text ? show : undefined,
    words: drawnWords(now, hidden),
    hidden: (
      <>
        {isHiding(layers, stored) && <HiddenWords />}
        <HiddenFindings drawings={stored} layers={layers} />
      </>
    ),
  };
}

const isIn = ({ x, y, width, height }: Point & Size, at: Point) =>
  at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height;

/** What is stored, with what is on its way to be and what somebody is just at. */
function withWaiting(
  shown: readonly ShownDrawing[],
  waiting: readonly { draft: Draft }[],
  { line, grip, stroke, text: held }: InHand,
  { on, size, color }: Sheet,
  text: TextEdit | null,
): readonly ShownDrawing[] {
  let all = [...shown];
  const change = (of: Drawing, to: Partial<Drawing>) => {
    all = all.map((one) =>
      one.drawing.ImageDrawNum === of.ImageDrawNum ? { ...one, drawing: { ...one.drawing, ...to } } : one,
    );
  };
  for (const { draft } of waiting) {
    if ("change" in draft) change(draft.change, draft.to);
    else if ("erase" in draft) all = all.filter((one) => one.drawing.ImageDrawNum !== draft.erase.ImageDrawNum);
    else if (draft.add.DrawType !== "ScaleValue") all.push({ drawing: { ...draft.add } as Drawing });
  }
  if (grip) change(grip.line, { DrawingSegment: segmentOf(grip.points.with(grip.at, grip.to), size) });
  if (line) {
    const DrawingSegment = segmentOf(line.points, size);
    if (line.from) change(line.from, { DrawingSegment });
    else all.push({ drawing: { ...on, DrawType: "Line", ColorDraw: color, DrawingSegment } as Drawing });
  }
  if (stroke)
    all.push({
      drawing: {
        ...on,
        DrawType: stroke.type,
        ColorDraw: color,
        DrawingSegment: segmentOf(stroke.points, size),
      } as Drawing,
    });
  if (held?.of && held.to) {
    const draft = movedTo(held.of, held.to, size);
    if ("to" in draft) change(held.of, draft.to);
  }
  if (text?.of) change(text.of, previewOf(text));
  else if (text?.text) all.push({ drawing: { ...on, ...previewOf(text) } as Drawing });
  return all;
}

/** The words of a text with its masks. Undefined: nothing in it is hidden. */
function masksIn(text: Drawing, hidden: Hidden): string | undefined {
  const shown = shownDrawing(text, hidden);
  return shown === text ? undefined : wordsOf(shown).text;
}

/** Around the text that is written: where it is, also as long as it is empty. */
function Around({
  width,
  height,
  at: { x, y },
  zoom,
  lie,
}: Size & { at: Point; zoom: number; lie: Pick<Orientation, "turn" | "flipped"> }) {
  return (
    <g transform={`translate(${x} ${y}) ${uprightOn(lie)}${lie.flipped ? ` translate(${-width} 0)` : ""}`}>
      <rect width={width} height={height} fill="none" stroke="var(--picture-edge)" strokeWidth={3 / zoom} />
      <rect width={width} height={height} fill="none" stroke="var(--picture-chosen)" strokeWidth={1.5 / zoom} />
    </g>
  );
}

/** Where a line can be taken hold of. */
function Points({ drawings, zoom }: { drawings: readonly ShownDrawing[]; zoom: number }) {
  return drawings.flatMap(({ drawing }, index) =>
    drawing.DrawType === "Line"
      ? pointsOf(drawing).map(({ x, y }, at) => (
          <circle
            key={`${drawing.ImageDrawNum ?? `new ${index}`} ${
              // biome-ignore lint/suspicious/noArrayIndexKey: a point is nothing but its place in the line
              at
            }`}
            cx={x}
            cy={y}
            r={4 / zoom}
            fill="var(--picture-chosen)"
            stroke="var(--picture-edge)"
            strokeWidth={1 / zoom}
          />
        ))
      : [],
  );
}

/** Beside the pointer, upright, with an edge that is seen on every gray. */
function Length({
  text,
  at,
  zoom,
  lie,
}: {
  text: string;
  at: Point;
  zoom: number;
  lie: Pick<Orientation, "turn" | "flipped">;
}) {
  return (
    <g transform={`translate(${at.x} ${at.y}) ${uprightOn(lie)}`}>
      <text
        x={17 / zoom}
        y={18 / zoom}
        fontSize={16 / zoom}
        fontWeight="bold"
        fill="var(--picture-line)"
        stroke="var(--picture-edge)"
        strokeWidth={4 / zoom}
        paintOrder="stroke"
      >
        {text}
      </text>
    </g>
  );
}
