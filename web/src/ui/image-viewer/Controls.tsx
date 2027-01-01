// SPDX-License-Identifier: AGPL-3.0-or-later
// The buttons beside an X-ray and a photo, and the rectangle of a crop.
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { fromCenter, type Orientation, onShown, type Point, type Size, ZOOM_STEP } from "./geometry";
import styles from "./ImageViewer.module.css";
import type { DrawPart } from "./useHand";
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

/** A button of a pill. One that can't be used can still be reached, to hear why: it is not "disabled". */
export function PillButton({
  children,
  name,
  pressed,
  opens,
  why,
  onPress,
  onAsk,
}: {
  children: string;
  /** In place of what it says, for those who hear it. */
  name?: string | undefined;
  pressed?: boolean | undefined;
  /** It opens something, and whether that is open. */
  opens?: boolean | undefined;
  /** Why it can't be used. */
  why?: string | undefined;
  onPress: () => void;
  /** Somebody pressed it all the same. */
  onAsk?: ((why: string) => void) | undefined;
}) {
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-label={name}
        aria-pressed={pressed}
        aria-haspopup={opens === undefined ? undefined : "dialog"}
        aria-expanded={opens}
        aria-disabled={why !== undefined}
        aria-describedby={why === undefined ? undefined : id}
        onClick={() => (why === undefined ? onPress() : onAsk?.(why))}
      >
        {children}
      </button>
      {why !== undefined && (
        <span id={id} hidden>
          {why}
        </span>
      )}
    </>
  );
}

/** Buttons above a picture or a mount, and beside them a sentence. */
export function PillBar({ words, children }: { words?: string | undefined; children: ReactNode }) {
  return (
    <div className={styles.bar}>
      <div className={styles.tools}>{children}</div>
      {words && <span>{words}</span>}
    </div>
  );
}

/** Flipping and turning. */
export function TurnButtons({
  onTurn,
  ...blocked
}: Pick<Turning, "onTurn"> & { why: string | undefined; onAsk: (why: string) => void }) {
  return TURNS.map(({ how, text, name }) => (
    <PillButton key={how} name={name} {...blocked} onPress={() => onTurn(how)}>
      {text}
    </PillButton>
  ));
}

/** Above the picture: what a click on it does, and turning. `why`: why nothing of it can be changed. */
export function Pill<Name extends string>({
  stage,
  turning,
  why,
  isWhyKnown = false,
  missing,
  draw,
  children,
}: {
  stage: Pick<Stage<Name | "Crop">, "tool" | "begin" | "end" | "say">;
  turning?: Turning | undefined;
  why?: string | undefined;
  /** It stands somewhere else already. */
  isWhyKnown?: boolean;
  /** A tool that this kind of picture doesn't have, and why. Its button stays, so that nobody looks for it. */
  missing?: { name: string; why: string } | undefined;
  draw?: DrawPart | undefined;
  /** More buttons, behind a line. */
  children?: ReactNode;
}) {
  const [asked, setAsked] = useState<"Crop" | "missing" | "Draw" | null>(null);
  const whyNoCrop = why ?? turning?.whyNoCrop;
  const words =
    asked === "missing"
      ? missing?.why
      : isWhyKnown && why !== undefined
        ? undefined
        : (why ?? (asked === "Crop" ? whyNoCrop : undefined));
  if (draw?.isOpen) return draw.bar();
  return (
    <PillBar words={asked === "Draw" ? draw?.why : words}>
      {turning && (
        <PillButton
          pressed={stage.tool === "Crop"}
          why={whyNoCrop}
          onPress={() => stage.begin("Crop")}
          onAsk={(reason) => {
            setAsked("Crop");
            stage.say(reason);
          }}
        >
          Crop
        </PillButton>
      )}
      <PillButton pressed={stage.tool === null} onPress={() => stage.tool !== null && stage.end()}>
        Pan
      </PillButton>
      {turning && <hr />}
      {turning && (
        <TurnButtons
          why={why}
          onTurn={(how) => {
            setAsked(null);
            turning.onTurn(how);
          }}
          onAsk={stage.say}
        />
      )}
      {(missing || children || draw) && <hr />}
      {draw && (
        <DrawButton
          draw={draw}
          onOpen={() => {
            if (stage.tool !== null) stage.end("");
            setAsked(null);
          }}
          onAsk={(reason) => {
            setAsked("Draw");
            stage.say(reason);
          }}
        />
      )}
      {missing && (
        <PillButton
          why={missing.why}
          onPress={() => {}}
          onAsk={(reason) => {
            setAsked("missing");
            stage.say(reason);
          }}
        >
          {missing.name}
        </PillButton>
      )}
      {children}
    </PillBar>
  );
}

/** Opens Draw. It is gone meanwhile, and has the keys again when Draw is closed by its own button. */
export function DrawButton({
  draw: { onOpen: open, why, wasOpen, beside },
  onOpen,
  onAsk,
}: {
  draw: DrawPart;
  /** What else ends now. */
  onOpen: () => void;
  onAsk?: ((why: string) => void) | undefined;
}) {
  const place = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // Not when somebody is elsewhere by now, as on the picture itself.
    if (wasOpen && document.activeElement === document.body) place.current?.querySelector("button")?.focus();
  }, [wasOpen]);
  return (
    <>
      <span ref={place}>
        <PillButton
          why={why}
          onPress={() => {
            onOpen();
            open();
          }}
          onAsk={onAsk}
        >
          Draw
        </PillButton>
      </span>
      {beside}
    </>
  );
}

/** Below the picture. */
export function ZoomPill({
  zoom: { matrix, percent, zoomBy, showWhole },
  children,
}: {
  zoom: Zoom;
  /** More buttons, before these. */
  children?: ReactNode;
}) {
  return (
    <div className={styles.zoom}>
      {children}
      {children && <hr />}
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

/** Where the keys have gone with a tool of the page. */
export function HandCross({
  stage: { cross, view, inCss },
}: {
  stage: Pick<Stage<string>, "cross" | "view" | "inCss">;
}) {
  return (
    cross && (
      <Overlay view={view}>
        <Cross at={inCss(cross)} />
      </Overlay>
    )
  );
}

/** SVG in pixels of the picture, laid as the picture lies and cut off where its crop ends. */
export function OnPicture({
  stage: { view, matrix, clip },
  className,
  children,
}: {
  stage: Pick<Stage<string>, "view" | "matrix" | "clip">;
  className: string | undefined;
  children: ReactNode;
}) {
  const id = useId();
  const { a, b, c, d, e, f } = matrix;
  const place = [a, b, c, d, e, f].map((value) => value / view.ratio).join(" ");
  return (
    <svg className={className} aria-hidden="true">
      {clip && (
        <clipPath id={id}>
          <rect
            x={clip.x / view.ratio}
            y={clip.y / view.ratio}
            width={clip.width / view.ratio}
            height={clip.height / view.ratio}
          />
        </clipPath>
      )}
      <g clipPath={clip ? `url(#${id})` : undefined}>
        <g transform={`matrix(${place})`}>{children}</g>
      </g>
    </svg>
  );
}

/** So many points of the screen are one pixel of the picture. */
export const zoomOf = ({ matrix, view }: Pick<Stage<string>, "view" | "matrix">): number => matrix.scale / view.ratio;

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
