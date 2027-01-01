// SPDX-License-Identifier: AGPL-3.0-or-later
// Draw: the tools on an image by itself or on a mount. Each makes one thing at a time, which is saved at once and can be taken back. After the
// Windows app (ControlImageDisplay.cs, panelMain_MouseDown, panelMain_MouseMove and panelMain_MouseUp; ToolBarMeasure_Click,
// ToolBarSetScale_Click).
import { type ReactNode, useCallback, useReducer, useRef, useState } from "react";
import { type Blocked, blockedText } from "../../../ui/Button";
import type { Orientation, Point, Size } from "../../../ui/image-viewer/geometry";
import type { DrawPart, Hand, HandAt } from "../../../ui/image-viewer/useHand";
import {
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
  written,
} from "../changes/drawings";
import type { KeptScale } from "../changes/useDrawn";
import { DrawBar } from "./DrawBar";
import { Drawings, drawnWords } from "./Drawings";
import { AS_TAKEN } from "./ink";
import { shownDrawing } from "./masks";
import { FROM, lengthWords, type ScaleInUse } from "./scale";
import type { ShownDrawing } from "./shownHere";
import { lettersOf } from "./texts";
import { useHidden } from "./useHidden";

export type DrawTool = "Line" | "EditPoints" | "Measure" | "SetScale" | "Eraser";

const HOW: Record<DrawTool, string> = {
  Line: "Click where it begins and where it ends, or drag. Begin at the last point of a line to go on with it.",
  EditPoints: "Drag a point of a line, or a place between two for a new one. With Shift a click removes a point.",
  Measure: "Point at a line to read its length. A click keeps it here.",
  SetScale: "Click on a line whose length you know, or type the scale.",
  Eraser: "Click on what is to go, or drag over it.",
};
const REMOVING = "Click on a point of a line to remove it. With the last but one the line goes.";
const NO_LINE = "Draw a line before using measure.";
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
  onColor: (color: number) => void;
  /** Why nothing can be changed. To measure one may all the same. */
  blocked: Blocked;
  /** Why there is no drawing here at all. */
  why?: string | undefined;
  save: (draft: Draft, does: string) => Promise<boolean>;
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
  isErasing?: boolean;
}

export function useDrawing(given: DrawingOn) {
  const { stored, shown, size, lie = AS_TAKEN, on, scale, keepUsual, colors, onColor, blocked, why, save } = given;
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
  const inHand = useRef<InHand>({});
  const [, redraw] = useReducer((count: number) => count + 1, 0);

  const isFixed = blockedText(blocked) !== undefined;
  const sheet: Sheet = { on, size, ...colors };
  const hidden = useHidden();
  /** As it shows. What the tools change and send is always as it is stored. */
  const measure: Measure = useCallback((drawing) => lettersOf(shownDrawing(drawing, hidden), lie), [hidden, lie]);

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
      .map(({ drawing }) => drawing);

  const dropHand = () => {
    inHand.current = {};
    redraw();
  };
  const choose = (next: DrawTool | null, words = "") => {
    dropHand();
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
    if (!shown.some(({ drawing }) => drawing.DrawType === "Line")) return toLine(NO_LINE);
    if (!scale) return toLine(NO_SCALE);
    choose("Measure");
    if (scale.from === "practice" && !isFixed)
      void keepUsual?.().then((kept) => {
        if (kept === "refused") say(NOT_KEPT);
      });
  };
  const choices: Record<DrawTool, () => void> = {
    Line: () => choose("Line"),
    EditPoints: () => choose("EditPoints"),
    Measure: toMeasure,
    SetScale: () => choose("SetScale"),
    Eraser: () => choose("Eraser"),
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
  const hands: Record<DrawTool, Omit<Hand, "name">> = {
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
        inHand.current = { isErasing: true };
        say(eraseAt(at) ? "" : FINDING);
      },
      onMove: (at) => void (inHand.current.isErasing && eraseAt(at)),
      onUp: dropHand,
      onCancel: dropHand,
    },
  };

  const isAtWork = tool !== null && Boolean(inHand.current.line || inHand.current.grip);
  const endOne = () => {
    if (isAtWork) dropHand();
    else if (tool) choose(null);
    else close();
  };
  // ---- What shows -----------------------------------------------------------------------------------------------------------------------

  const now = withWaiting(shown, waiting, inHand.current, sheet);
  const length = measured && scale ? lengthWords(pointsOf(measured.line), scale) : "";
  const isSomething = now.length > 0;
  const show = (zoom: number): ReactNode => (
    <>
      <Drawings drawings={now} size={size} zoom={zoom} lie={lie} />
      {tool === "EditPoints" && <Points drawings={now} zoom={zoom} />}
      {measured && length && <Length text={length} at={measured.at} zoom={zoom} lie={lie} />}
    </>
  );
  const write = () => {
    if (!measured) return;
    // As far from the pointer as in the Windows app, so that the line stays free.
    const at = { x: measured.at.x + 17 / measured.zoom, y: measured.at.y + 4 / measured.zoom, text: length };
    void send(written(at, newFontSize(measured.zoom, 9), sheet), "Measure");
    setMeasured(null);
  };
  const setScale = async (to: Scale) => {
    await send(scaled(to, stored, sheet), "Set Scale");
    setPixels(null);
  };

  const told = [length && scale && `${length}, by ${FROM[scale.from]}`, said].filter(Boolean).join(". ");
  const words =
    told ||
    (tool === "SetScale" && pixels !== null && `The line is ${Number(pixels.toPrecision(7))} pixels long`) ||
    (tool && (isRemoving ? REMOVING : HOW[tool])) ||
    (isFixed ? `${blockedText(blocked)}. To measure one may all the same.` : "Choose what to draw.");
  const draw: DrawPart = {
    isOpen: isOpen && why === undefined,
    onOpen: () => {
      setOpen(true);
      setWasOpen(true);
    },
    onClose: close,
    wasOpen,
    why,
    hand: isOpen && tool && why === undefined ? { name: tool, ...hands[tool] } : undefined,
    bar: (more, asked) => (
      <DrawBar
        more={more}
        onPan={() => choose(null)}
        tool={tool}
        choices={choices}
        blocked={blocked}
        words={asked ?? words}
        color={colors.color}
        onColor={onColor}
        removing={tool === "EditPoints" ? { isOn: isRemoving, onChange: setRemoving } : undefined}
        writing={tool === "Measure" ? { onWrite: write, isReady: Boolean(measured?.isKept && length) } : undefined}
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
        esc={{ does: isAtWork ? "Nothing of this line" : tool ? "End the tool" : "Close Draw", run: endOne }}
      />
    ),
  };
  return { draw, drawn: isSomething || measured ? show : undefined, words: drawnWords(now, hidden) };
}

const isIn = ({ x, y, width, height }: Point & Size, at: Point) =>
  at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height;

/** What is stored, with what is on its way to be and what somebody is just at. */
function withWaiting(
  shown: readonly ShownDrawing[],
  waiting: readonly { draft: Draft }[],
  { line, grip }: InHand,
  { on, size, color }: Sheet,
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
  return all;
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
  lie: { turn, flipped },
}: {
  text: string;
  at: Point;
  zoom: number;
  lie: Pick<Orientation, "turn" | "flipped">;
}) {
  return (
    <g transform={`translate(${at.x} ${at.y}) ${flipped ? "scale(-1 1) " : ""}rotate(${-turn})`}>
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
