// SPDX-License-Identifier: AGPL-3.0-or-later

import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { type AidsInUse, enlarged, enlargedClip, type Paint, within } from "./aids";
import {
  CropMarks,
  Cross,
  cropTool,
  HandCross,
  OnPicture,
  Overlay,
  Pill,
  type Turning,
  ZoomPill,
  zoomOf,
} from "./Controls";
import { curveOf, type Filters, filterWords, NO_FILTERS } from "./filters";
import { between, lieWords, type Orientation, type Point } from "./geometry";
import styles from "./ImageViewer.module.css";
import { faultOf, type ViewerImage } from "./image";
import { lengthText } from "./measure";
import { AidButtons, Aids } from "./PointerAids";
import { createRenderer, DrawingFailed, type Renderer } from "./renderer";
import { useFiltered } from "./useFiltered";
import type { DrawPart } from "./useHand";
import { type PictureActs, useStage } from "./useStage";
import {
  clampWindowing,
  type GrayWindow,
  type Levels,
  levelsOfWindow,
  onDisplayScale,
  windowOfLevels,
  windowSteps,
} from "./window";

/** What is stored with an image and changes how both apps show it. */
export type ViewSettings = Orientation & { window: GrayWindow; filters?: Filters };

export type ImageViewerProps = {
  image: ViewerImage;
  /** What the picture is, for who doesn't see it, for example "Bitewing, right, January 5, 2026". */
  label: string;
  settings: ViewSettings;
  /** Called for each step while somebody drags with the right button, with isSettled false, and once at the end with true: save then. */
  onWindow: (window: GrayWindow, isSettled: boolean) => void;
  turning?: Turning | undefined;
  /** Why brightness, contrast, turning and cropping can't be changed, for example the permission that is needed. */
  readOnlyReason?: string | undefined;
  /** Without the buttons above the picture, where there is little room. */
  isPlain?: boolean;
  acts?: PictureActs | undefined;
  /** The magnifying glass and the spot, when the page has keys for them. */
  aids?: AidsInUse | undefined;
  /** More buttons of the page, beside the zoom. */
  extra?: ReactNode;
  draw?: DrawPart | undefined;
  /** Whose scale `image.spacing` is: "the image's scale". It stands beside each length. */
  scaleWords?: string | undefined;
  /** What is drawn on it, as SVG in its pixels. `zoom`: so many points of the screen are one of them. */
  drawn?: ((zoom: number) => ReactNode) | undefined;
};

type Graphics = "starting" | "ready" | "missing" | "lost";

const ALL_GRAYS: GrayWindow = { min: 0, max: 255 };

/**
 * Shows one gray picture at its full depth. Zoom, pan and the measured line belong to the viewer and stay when the picture is
 * replaced by a better one of the same X-ray; for another X-ray the page gives another `key`.
 */
export function ImageViewer(props: ImageViewerProps) {
  const {
    image,
    label,
    settings,
    onWindow,
    turning,
    readOnlyReason,
    isPlain,
    acts,
    aids,
    extra,
    scaleWords,
    draw,
    drawn: drawOn,
  } = props;
  const ids = useId();
  const around = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const [graphics, setGraphics] = useState<Graphics>("starting");
  /** Counts how often drawing had to start anew, as the picture must then be given to the graphics card again. */
  const [start, setStart] = useState(0);
  const [failure, setFailure] = useState("");
  const [chosen, setChosen] = useState<{ levels: Levels; window: GrayWindow } | null>(null);

  const { window: grays, filters = NO_FILTERS } = settings;
  const { drawn, isBehind } = useFiltered(image, grays, filters);
  const steps = useMemo(() => drawn && windowSteps(drawn.image, drawn.isWindowed ? ALL_GRAYS : grays), [drawn, grays]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: of the filters only these two are in it
  const curve = useMemo(() => curveOf(filters), [filters.gamma, filters.isInverted]);
  const fault = useMemo(() => faultOf(image), [image]) ?? failure;

  const message =
    graphics === "missing"
      ? "This browser can't show X-rays here: WebGL 2 is missing or turned off. Use a current Chrome, Edge, Firefox or Safari, and let it use the graphics card."
      : graphics === "lost"
        ? "The graphics card was reset. The image comes back by itself. If it doesn't, reload the page."
        : fault
          ? `This image can't be shown. ${fault}`
          : "";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const begin = () => {
      try {
        rendererRef.current = createRenderer(canvas);
      } catch (error) {
        setFailure(wordsOf(error));
        return;
      }
      setGraphics(rendererRef.current ? "ready" : "missing");
      setStart((count) => count + 1);
    };
    const lose = (event: Event) => {
      event.preventDefault(); // without this the browser doesn't give the context back
      rendererRef.current = null;
      setGraphics("lost");
    };
    begin();
    canvas.addEventListener("webglcontextlost", lose);
    canvas.addEventListener("webglcontextrestored", begin);
    return () => {
      canvas.removeEventListener("webglcontextlost", lose);
      canvas.removeEventListener("webglcontextrestored", begin);
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: after a new start the picture must be given over again
  useEffect(() => {
    if (!rendererRef.current) return; // and what went wrong then still holds
    setFailure("");
    if (!drawn || faultOf(drawn.image)) return;
    try {
      rendererRef.current.setImage(drawn.image);
    } catch (error) {
      setFailure(wordsOf(error));
    }
  }, [drawn?.image, start]);

  // --- Brightness and contrast. The sliders keep what was chosen, as not every pair comes back from its window unchanged.
  // A window stored on the older scale is brought to 0 to 255 first, or the sliders would stand at their ends.
  // An image that isn't shown isn't changed blindly either.
  const isFixed = readOnlyReason !== undefined || message !== "";
  const shownGrays = useMemo(() => {
    const scale = image.kind === "dicom" ? onDisplayScale : clampWindowing;
    return { min: scale(grays.min), max: scale(grays.max) };
  }, [grays, image.kind]);
  const levels =
    chosen && chosen.window.min === grays.min && chosen.window.max === grays.max
      ? chosen.levels
      : levelsOfWindow(shownGrays);
  function setLevels(next: Levels, isSettled: boolean) {
    if (isFixed) return stage.say(readOnlyReason ?? message);
    const window = windowOfLevels(next);
    setChosen({ levels: next, window });
    onWindow(window, isSettled);
  }

  const onPicture = ({ x, y }: Point): Point => ({ x: between(0, x, image.width), y: between(0, y, image.height) });
  const lengthOf = (one: Point, other: Point) =>
    [lengthText(one, other, image.spacing), image.spacing && scaleWords].filter(Boolean).join(", by ");
  const dragged = useRef(levels);
  const stage = useStage(
    canvasRef,
    image,
    settings,
    {
      Crop: cropTool(image, settings, (one, other) => void turning?.onCrop(one, other).then(afterCrop)),
      Measure: {
        begins: "Measure: set both ends with a click, or with the arrow keys and Enter. Esc ends it.",
        ends: "Measuring ended",
        hold: onPicture,
        between: (one, other) => `Length ${lengthOf(one, other)}`,
      },
    },
    // ControlImageDisplay.cs, RightDrag: sideways is contrast, up and down brightness.
    (is, x, y) => {
      if (is === "begun") dragged.current = levels;
      else setLevels(draggedLevels(dragged.current, x, y), is === "done");
    },
    acts,
    draw?.hand,
  );
  const afterCrop = (isDone: boolean) => (isDone ? stage.end("Cropped") : stage.clear());
  const { view, hasSize, matrix, clip, percent, marks, inCss } = stage;

  useEffect(() => {
    if (!steps || !hasSize || fault || graphics !== "ready") return;
    // Events may come faster than the screen shows; only the last of them is drawn.
    const frame = requestAnimationFrame(() => rendererRef.current?.draw(steps, curve, matrix, view, clip));
    return () => cancelAnimationFrame(frame);
  });

  /** Drawn enlarged, taken from there, and drawn again as it was, all before the screen shows any of it. */
  const paint: Paint = (pen, box, zoom) => {
    const [canvas, renderer] = [canvasRef.current, rendererRef.current];
    if (!canvas || !renderer || !steps) return;
    const [large, part] = [enlarged(matrix, box, zoom), enlargedClip(clip, box, zoom)];
    renderer.draw(steps, curve, large, view, part);
    within(pen, box, large, image, part);
    pen.drawImage(canvas, -box.x, -box.y);
    if (zoom !== 1) renderer.draw(steps, curve, matrix, view, clip);
  };

  const facts = [
    `${image.width} × ${image.height}, ${image.bitsStored} bit`,
    `zoom ${percent}%`,
    `grays ${shownGrays.max === 0 ? "0 to 255" : `${shownGrays.min} to ${shownGrays.max}`}`,
    ...filterWords(filters),
    ...(isBehind && !message ? ["filters on their way"] : []),
    ...lieWords(settings),
    ...(image.photometric === "MONOCHROME1" ? ["stored as a negative"] : []),
    image.spacing ? scaleWords && `measured by ${scaleWords}` : "scale not known",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className={`${styles.viewer} ${styles.onPicture}`} aria-label={label}>
      {!isPlain && (
        // An image that doesn't show isn't changed blindly.
        <Pill
          stage={stage}
          turning={turning}
          why={readOnlyReason ?? (message || undefined)}
          isWhyKnown={readOnlyReason === undefined}
          draw={message ? undefined : draw}
        >
          <button
            type="button"
            aria-pressed={stage.tool === "Measure"}
            onClick={() => (stage.tool === "Measure" ? stage.end() : stage.begin("Measure"))}
          >
            Measure
          </button>
        </Pill>
      )}
      <div ref={around} className={styles.stage}>
        {/* biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: it has keys of its own, and "application" lets them through */}
        <canvas
          ref={canvasRef}
          className={stage.tool || draw?.hand ? styles.measuring : styles.picture}
          role="application"
          aria-label={label}
          aria-roledescription="X-ray image"
          aria-describedby={`${ids}facts ${ids}keys`}
          tabIndex={0}
          {...stage.events}
        />
        {!message && hasSize && drawOn && (
          <OnPicture stage={stage} className={styles.overlay}>
            {drawOn(zoomOf(stage))}
          </OnPicture>
        )}
        {!message && <CropMarks stage={stage} />}
        {!message && <HandCross stage={stage} />}
        {!message && stage.tool === "Measure" && marks && (
          <Overlay view={view}>
            {marks.first && marks.second && (
              <MeasuredLine
                from={inCss(marks.first)}
                to={inCss(marks.second)}
                isLeft={inCss(marks.second).x < view.width / view.ratio / 2}
                text={lengthOf(marks.first, marks.second)}
              />
            )}
            <Cross at={inCss(marks.cursor)} />
          </Overlay>
        )}
        {aids && <Aids host={around} aids={aids} paint={message || !hasSize || !steps ? null : paint} />}
        {message && (
          <p className={styles.message} role="alert">
            {message}
          </p>
        )}
      </div>
      <div className={styles.foot}>
        {/* While one draws, the picture needs the room. */}
        <p id={`${ids}facts`} className={draw?.isOpen ? "only-read" : styles.facts}>
          {facts}
        </p>
        <ZoomPill zoom={stage}>
          {extra}
          {aids && <AidButtons aids={aids} />}
        </ZoomPill>
      </div>
      <p id={`${ids}keys`} hidden>
        Plus and minus zoom, Home shows the whole image, Shift with an arrow key moves it.
      </p>
      <p role="status" className={styles.said}>
        {stage.said}
      </p>
    </section>
  );
}

/** OpenPmsDental/User Controls/ControlImageDisplay.cs, RightDrag. It divides whole numbers, so the rest is cut off. */
function draggedLevels(from: Levels, x: number, y: number): Levels {
  return {
    brightness: between(-100, from.brightness - Math.trunc(y / 2), 100),
    contrast: between(0, from.contrast + Math.trunc(x / 3), 100),
  };
}

function wordsOf(error: unknown): string {
  if (error instanceof DrawingFailed) return error.message;
  throw error;
}

function MeasuredLine({ from, to, text, isLeft }: { from: Point; to: Point; text: string; isLeft: boolean }) {
  return (
    <>
      <line className={styles.lineEdge} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
      <line className={styles.line} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
      <Cross at={from} />
      <text
        className={styles.length}
        x={to.x + (isLeft ? 16 : -16)}
        y={to.y - 16}
        textAnchor={isLeft ? "start" : "end"}
      >
        {text}
      </text>
    </>
  );
}
