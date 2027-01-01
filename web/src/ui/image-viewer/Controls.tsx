// SPDX-License-Identifier: AGPL-3.0-or-later
// The buttons beside an X-ray and a photo, and the rectangle of a crop.
import { type ReactNode, useId, useState } from "react";
import { fromCenter, type Orientation, onShown, type Point, type Size, ZOOM_STEP } from "./geometry";
import styles from "./ImageViewer.module.css";
import type { Tool, useStage, Zoom } from "./useStage";

/** What the buttons for turning and cropping do. The page saves it, and the picture then comes back with its new `turn`, `flipped` and `crop`. */
export type Turning = {
  onTurn: (how: "Flip" | "RotateLeft" | "RotateRight" | "Rotate180") => void;
  /** Two corners on the turned picture, from its center to the right and down. Answers whether it was cropped. */
  onCrop: (one: Point, other: Point) => Promise<boolean>;
  /** Why this picture can't be cropped. */
  whyNoCrop?: string | undefined;
};

const TURNS = [
  { how: "Flip", text: "Flip", name: "Flip" },
  { how: "RotateLeft", text: "-90", name: "-90, Rotate Left" },
  { how: "RotateRight", text: "+90", name: "+90, Rotate Right" },
  { how: "Rotate180", text: "180", name: "180, Rotate 180" },
] as const;

type Stage<Name extends string> = ReturnType<typeof useStage<HTMLElement, Name>>;

/** Above the picture: what a click on it does, and turning. `why`: why nothing of it can be changed. */
export function Pill<Name extends string>({
  stage,
  turning,
  why,
  isWhyKnown = false,
  children,
}: {
  stage: Pick<Stage<Name | "Crop">, "tool" | "begin" | "end" | "say">;
  turning?: Turning | undefined;
  why?: string | undefined;
  /** It stands somewhere else already. */
  isWhyKnown?: boolean;
  /** More buttons, behind a line. */
  children?: ReactNode;
}) {
  const id = useId();
  const [isAsked, setAsked] = useState(false);
  const whyNoCrop = why ?? turning?.whyNoCrop;
  // Not "disabled": the keyboard must reach a button to hear why it can't be used.
  const blocked = (reason: string | undefined) => ({
    "aria-disabled": reason !== undefined,
    "aria-describedby": reason === undefined ? undefined : `${id}why`,
  });
  const words = isWhyKnown && why !== undefined ? undefined : (why ?? (isAsked ? whyNoCrop : undefined));
  const crop = () => {
    if (whyNoCrop === undefined) return stage.begin("Crop");
    setAsked(true);
    stage.say(whyNoCrop);
  };
  return (
    <div className={styles.bar}>
      <div className={styles.tools}>
        {turning && (
          <button type="button" aria-pressed={stage.tool === "Crop"} {...blocked(whyNoCrop)} onClick={crop}>
            Crop
          </button>
        )}
        <button type="button" aria-pressed={stage.tool === null} onClick={() => stage.tool !== null && stage.end()}>
          Pan
        </button>
        {turning && <hr />}
        {turning &&
          TURNS.map(({ how, text, name }) => (
            <button
              key={how}
              type="button"
              aria-label={name}
              {...blocked(why)}
              onClick={() => {
                setAsked(false);
                if (why === undefined) turning.onTurn(how);
                else stage.say(why);
              }}
            >
              {text}
            </button>
          ))}
        {children && <hr />}
        {children}
      </div>
      {words && <span>{words}</span>}
      <span id={`${id}why`} hidden>
        {whyNoCrop}
      </span>
    </div>
  );
}

/** Below the picture. */
export function ZoomPill({ zoom: { matrix, percent, zoomBy, showWhole } }: { zoom: Zoom }) {
  return (
    <div className={styles.zoom}>
      <button type="button" onClick={showWhole}>
        Fit
      </button>
      <button type="button" onClick={() => zoomBy(1 / matrix.scale)}>
        100%
      </button>
      <hr />
      <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)}>
        −
      </button>
      <span className={styles.percent}>{`${percent}%`}</span>
      <button type="button" aria-label="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>
        +
      </button>
    </div>
  );
}

/** ControlImageDisplay.cs, panelMain_MouseUp: a rectangle between two corners, upright on the screen, however the picture is turned. */
export function cropTool(size: Size, lie: Orientation, onCrop: (one: Point, other: Point) => void): Tool {
  const corner = (point: Point) => fromCenter(size, lie, point);
  return {
    begins:
      "Crop: drag a rectangle over the part that is to stay, or set two corners with the arrow keys and Enter. Esc ends it.",
    ends: "Nothing cropped",
    hold: (point) => onShown(size, lie, point),
    between: (one, other) => {
      const [from, to] = [corner(one), corner(other)];
      return `${Math.round(Math.abs(to.x - from.x))} by ${Math.round(Math.abs(to.y - from.y))} pixels`;
    },
    done: (one, other) => onCrop(corner(one), corner(other)),
  };
}

export function CropMarks({
  stage: { tool, marks, view, inCss },
}: {
  stage: Pick<Stage<string>, "tool" | "marks" | "view" | "inCss">;
}) {
  if (tool !== "Crop" || !marks) return null;
  const [from, to] = [marks.first, marks.second].map((point) => point && inCss(point));
  const box = from &&
    to && {
      x: Math.min(from.x, to.x),
      y: Math.min(from.y, to.y),
      width: Math.abs(to.x - from.x),
      height: Math.abs(to.y - from.y),
    };
  return (
    <Overlay view={view}>
      {box && <rect className={styles.lineEdge} {...box} />}
      {box && <rect className={styles.line} {...box} />}
      <Cross at={inCss(marks.cursor)} />
    </Overlay>
  );
}

/** A layer over the picture, in CSS pixels. */
export function Overlay({ view, children }: { view: Size & { ratio: number }; children: ReactNode }) {
  return (
    <svg
      className={styles.overlay}
      viewBox={`0 0 ${view.width / view.ratio} ${view.height / view.ratio}`}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function Cross({ at }: { at: Point }) {
  const path = `M${at.x - 12} ${at.y}h24M${at.x} ${at.y - 12}v24`;
  return (
    <>
      <path className={styles.lineEdge} d={path} />
      <path className={styles.line} d={path} />
    </>
  );
}
