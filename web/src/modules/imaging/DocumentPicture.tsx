// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { prefOf, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { blockedText } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { shortDate } from "../../ui/dates";
import type { Turning } from "../../ui/image-viewer/Controls";
import type { Point } from "../../ui/image-viewer/geometry";
import { ImageViewer } from "../../ui/image-viewer/ImageViewer";
import type { ViewerImage } from "../../ui/image-viewer/image";
import { onPicture } from "../../ui/image-viewer/onPicture";
import type { DrawPart } from "../../ui/image-viewer/useHand";
import type { PictureActs } from "../../ui/image-viewer/useStage";
import { ZoomView } from "../../ui/image-viewer/ZoomView";
import { useKeys } from "../../ui/keys";
import { Menu, type MenuEntries } from "../../ui/Menu";
import { Empty, Failed } from "../../ui/States";
import { Brightness } from "./Brightness";
import { dayOf } from "./categories";
import { FIRST_COLOR, groundFor } from "./changes/drawings";
import { crop, flip, isRectangle, type Lie, lieOf, rotate } from "./changes/lie";
import { drawnFilters, isDicom } from "./changes/look";
import styles from "./DocumentPicture.module.css";
import { AnalysisWords, LayersButton } from "./drawing/Layers";
import { FROM, scaleOnImage } from "./drawing/scale";
import { drawnOnImage, hiddenByMount } from "./drawing/shownHere";
import { useDrawing } from "./drawing/useDrawing";
import { useLayers } from "./drawing/useLayers";
import { MountWords, useMountOf } from "./drawing/useMountOf";
import { needsWindow } from "./firstWindows";
import { useOpened } from "./full";
import { lieInViewer, type Size } from "./layout";
import type { MountPicture } from "./MountLayout";
import { LARGEST, loadSmaller } from "./pictures";
import { remember, remembered } from "./remembered";
import { Still, Taken } from "./Still";
import { useAids } from "./useAids";
import type { Enhancing } from "./useEnhance";
import { useLoaded } from "./useLoaded";

type View = Schemas["DocumentView"];

export const nameOfDocument = ({ Document }: Pick<View, "Document">): string =>
  [Document.Description || "Image", shortDate(dayOf(Document))].filter(Boolean).join(", ");

export interface PictureProps {
  view: View;
  enhancing: Enhancing;
  /** What a right click on the image offers, besides turning it. */
  entries: MenuEntries;
  /** A double click. */
  onOpen?: (() => void) | undefined;
  /** Beside the list, where the picture needs the room. */
  isSmall?: boolean;
}

/** One image at its full depth. Whoever uses it gives a `key` for each image. */
export function DocumentPicture({ view, enhancing, entries, onOpen, isSmall = false }: PictureProps) {
  const full = useOpened(view);
  const label = nameOfDocument(view);

  if (full.is === "failed") {
    if (full.error instanceof ApiError && full.error.code === "no_picture")
      return (
        <Empty title="This image can't be shown here">
          <p>
            Its file is damaged, too large, or of a kind that this page can't show. Try it in the Windows app, or
            download it.
          </p>
        </Empty>
      );
    const trouble = troubleOf(full.error);
    return (
      <Failed title="The image can't be shown" request={trouble.request} onRetry={full.again}>
        <p>{[trouble.title, trouble.text].filter(Boolean).join(" ")}</p>
      </Failed>
    );
  }
  if (full.is === "here" && full.value.is === "gray")
    return <Gray {...{ view, enhancing, entries, onOpen, isSmall, label }} image={full.value.image} />;
  const color = full.is === "here" && full.value.is === "color" ? full.value.picture : null;
  const notes = notShownOf(view);
  if (color && Math.max(color.width, color.height) > LARGEST)
    notes.push(
      `This photo is ${color.width} x ${color.height} points, and here it shows with at most ${LARGEST} on its longer side. The file itself is whole: Download gives it.`,
    );
  return (
    <div className={styles.picture}>
      <Notes notes={notes} />
      <div className={`${styles.stage} ${onPicture}`}>
        {color ? (
          <>
            <NoOriginal />
            <Color {...{ view, enhancing, entries, onOpen, isSmall, label }} picture={color} />
          </>
        ) : (
          <FirstLook view={view} />
        )}
      </div>
    </div>
  );
}

/** The web server makes a picture in color with its look in it, so this page doesn't have the one without. */
function NoOriginal() {
  const tell = useTell();
  const text = "Of a picture in color, the original shows only when it is saved: choose the preset Original.";
  useKeys([{ keys: "O", does: "How to see the original", run: () => tell({ kind: "info", text }) }]);
  return null;
}

type Shown = PictureProps & { label: string };

/** A right click on the image, as ControlImageDisplay.cs (menuPanelMain) has it, and a double click. */
function usePictureMenu({ view, enhancing, entries, onOpen }: Shown, { onTurn }: Turning) {
  const [at, setAt] = useState<Point | null>(null);
  const turns = (["Flip", "RotateLeft", "RotateRight", "Rotate180"] as const).map((how) => ({
    text: TURNS[how],
    ...enhancing.blocked,
    onSelect: () => onTurn(how),
  }));
  const acts: PictureActs = { onMenu: setAt, onOpen };
  const menu = at && (
    <Menu
      key={`${at.x} ${at.y}`}
      label="What to do with it"
      head={nameOfDocument(view)}
      entries={[...turns, "line", ...entries]}
      at={at}
      onClose={() => setAt(null)}
    />
  );
  return { acts, menu };
}

function Color({ picture, ...props }: Shown & { picture: MountPicture }) {
  const { view, enhancing, label, isSmall } = props;
  const turning = useTurning(view, enhancing, picture);
  const { acts, menu } = usePictureMenu(props, turning);
  const tell = useTell();
  const aids = useAids();
  const { drawn, words, below, draw, onPoint } = useDraw(view, enhancing, picture);
  const why = blockedText(enhancing.blocked);
  const noDrag = `Dragging with the right button is for gray images. Of a picture in color, change brightness and contrast with the sliders of Enhance${isSmall ? ": press Brightness below it, or open it large" : ""}.`;
  return (
    <div className={styles.picture}>
      <ZoomView
        size={picture}
        lie={lieInViewer(view.Document, picture)}
        label={label}
        turning={isSmall ? undefined : turning}
        readOnlyReason={why}
        whyNoMeasure="Between two points one measures gray images. In a picture in color, press Draw, draw a line, and press Measure there."
        onRightDrag={() => tell({ kind: "info", text: why ?? noDrag })}
        acts={{ ...acts, onPoint }}
        aids={aids}
        extra={isSmall && besideZoom(draw, enhancing)}
        filters={drawnFilters(enhancing.look.filters)}
        drawn={drawn}
        draw={draw}
      >
        <Taken picture={picture} />
      </ZoomView>
      <p className="only-read">{words}</p>
      {below}
      {menu}
    </div>
  );
}

/** Beside the list, where the buttons above the image aren't. */
const besideZoom = ({ beside }: DrawPart, enhancing: Enhancing) => (
  <>
    {beside}
    <Brightness looking={enhancing} />
  </>
);

/** What is drawn on the image, and the tools for it. */
function useDraw(view: View, enhancing: Enhancing, size: Size) {
  const { Document: document, Place } = view;
  const { DocNum: docNum = 0 } = document;
  const of = useMountOf(view);
  const { mount } = of;
  const { width, height } = size;
  const layers = useLayers();
  const shown = useMemo(
    () => drawnOnImage(view, mount, { width, height }, layers),
    [view, mount, width, height, layers],
  );
  const { lists } = useLists("Prefs");
  const usual = lists ? prefOf(lists.Prefs, "ImagingDefaultScaleValue") : "";
  const scale = useMemo(() => scaleOnImage(view, mount, { width, height }, usual), [view, mount, width, height, usual]);
  const [color, setColor] = useState(() => remembered().drawColor ?? FIRST_COLOR);
  const [ground, setGround] = useState(() => remembered().drawGround);
  const { turn, flipped } = lieInViewer(document, size);
  const lie = useMemo(() => ({ turn, flipped }), [turn, flipped]);
  const drawing = useDrawing({
    stored: view.Drawings,
    shown,
    size,
    lie,
    on: { DocNum: docNum },
    scale,
    keepUsual: () => enhancing.keepUsualScale(docNum, usual),
    colors: { color, ground: ground ?? groundFor(color) },
    onColors: (next) => {
      if (next.color !== undefined) {
        remember({ drawColor: next.color });
        setColor(next.color);
      }
      if (next.ground !== undefined) {
        remember({ drawGround: next.ground });
        setGround(next.ground);
      }
    },
    blocked: enhancing.blocked,
    why:
      Place && Place.ItemOrder > 0
        ? "On an image of a mount one draws in the mount itself: press The whole mount, and there Draw."
        : undefined,
    save: enhancing.draw,
    layersButton: (
      <LayersButton
        drawings={view.Drawings}
        of={{ docNum, what: Place ? "mount item" : "document", blocked: enhancing.blocked }}
        onDelete={enhancing.deleteFindings}
      />
    ),
  });
  return {
    ...drawing,
    scale,
    below: (
      <>
        {drawing.hidden}
        <AnalysisWords status={view.Analysis?.Status} />
        {drawing.atPointer}
        <MountWords {...of} />
      </>
    ),
  };
}

const TURNS = {
  Flip: "Flip",
  RotateLeft: "Rotate Left",
  RotateRight: "Rotate Right",
  Rotate180: "Rotate 180",
} as const;

/** What the buttons above the image save. The image shows it once the server has said yes. */
function useTurning({ Document: document, Place }: View, { lie }: Enhancing, size: Size): Turning {
  const ask = useAsk();
  const { DocNum = 0 } = document;
  const isInMount = Boolean(Place);
  return {
    onTurn: (how) =>
      void lie(DocNum, (from) => (how === "Flip" ? flip(from) : rotate(from, how, isInMount)), TURNS[how], size),
    onCrop: async (one, other) => {
      const isSure =
        isRectangle(one, other) &&
        (await ask({
          title: "Crop to Rectangle?",
          text: "Only this part shows then, in the Windows app too. The file stays whole: Size/Rotation in the … menu removes the crop again.",
          yes: "Crop",
        }));
      // The rectangle was drawn on the image as it lay then.
      const drawnOn = lieOf(document);
      const make = (from: Lie) =>
        from.DegreesRotated === drawnOn.DegreesRotated && from.IsFlipped === drawnOn.IsFlipped
          ? crop(from, one, other)
          : { why: "Somebody has turned the image meanwhile. Draw the rectangle again." };
      return isSure && lie(DocNum, make, "Crop", size);
    },
    ...(isInMount && {
      whyNoCrop: "Crop is for single images. How much of an image shows in its slot: Size/Rotation in the … menu.",
    }),
  };
}

/** The small picture until the full one is there, and words so that nobody reads from it. */
function FirstLook({ view }: { view: View }) {
  const { Document: document } = view;
  const small = useLoaded((signal) => loadSmaller(document.DocNum ?? 0, { signal, background: true }), "");
  return (
    <>
      {small.is === "here" && (
        <Still picture={small.value} document={document} label={`${nameOfDocument(view)}, small`} />
      )}
      <p role="status" className={styles.loading}>
        Loading full image
      </p>
    </>
  );
}

function Gray({ image, ...props }: Shown & { image: ViewerImage }) {
  const { view, enhancing, label, isSmall = false } = props;
  const { shown: look, choose, blocked, isOriginal, toggleOriginal, prepareWindow } = enhancing;
  const why = blockedText(blocked);
  const { filters } = look;
  const aids = useAids();
  const filtered = useMemo(() => drawnFilters(filters), [filters]);
  const { drawn, words, below, draw, scale, onPoint } = useDraw(view, enhancing, image);
  useKeys([{ keys: "O", does: "The image without what Enhance does, until the next click", run: toggleOriginal }]);

  const { DocNum: docNum = 0 } = view.Document;
  const isPrepared = useRef(false);
  const isToPrepare = needsWindow(view.Document);
  useEffect(() => {
    if (!isToPrepare || isPrepared.current) return;
    isPrepared.current = true;
    void prepareWindow(docNum, image);
  }, [isToPrepare, prepareWindow, docNum, image]);

  const turning = useTurning(view, enhancing, image);
  const { acts, menu } = usePictureMenu(props, turning);
  const shown = useMemo((): ViewerImage => {
    // Only a scale that somebody has set counts. A file's own is measured at the sensor and not at the tooth.
    const { spacing: _, ...pixels } = image;
    return scale ? { ...pixels, spacing: scale.spacing } : pixels;
  }, [image, scale]);
  return (
    <div className={styles.picture}>
      <Notes notes={notShownOf(view)} />
      <div className={`${styles.stage} ${onPicture}`}>
        {isOriginal && (
          <p role="status" className={styles.original}>
            {isDicom(view.Document.FileName) ? "Without filters" : "As it was taken"}. Click to go back.
          </p>
        )}
        <ImageViewer
          image={shown}
          label={label}
          isPlain={isSmall}
          settings={{ ...lieInViewer(view.Document, image), window: look.window, filters: filtered }}
          turning={turning}
          readOnlyReason={why}
          onWindow={(window, isSettled) => void choose({ window, filters }, isSettled)}
          acts={{ ...acts, onPoint }}
          aids={aids}
          extra={isSmall && besideZoom(draw, enhancing)}
          scaleWords={scale ? FROM[scale.from] : undefined}
          drawn={drawn}
          draw={draw}
        />
        <p className="only-read">{words}</p>
        {menu}
      </div>
      {below}
    </div>
  );
}

function Notes({ notes }: { notes: readonly string[] }) {
  return notes.length > 0 && <Bar kind="warning">{notes.join(" ")}</Bar>;
}

/** What somebody would miss, or take for not being there. */
export function notShownOf(view: View): string[] {
  const before = hiddenByMount(view);
  const isOne = before === 1;
  return [
    before > 0
      ? `${isOne ? "One thing was" : `${before} things were`} drawn on this image before it came into its mount. ${isOne ? "It shows" : "They show"} again when the image is taken out.`
      : "",
    view.IsPairOfAnotherPatient
      ? "The other image of this pair is filed with another patient, so it isn't offered here."
      : "",
  ].filter(Boolean);
}
