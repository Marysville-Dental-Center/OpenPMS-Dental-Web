// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { blockedText } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { shortDate } from "../../ui/dates";
import type { Turning } from "../../ui/image-viewer/Controls";
import { ImageViewer } from "../../ui/image-viewer/ImageViewer";
import type { ViewerImage } from "../../ui/image-viewer/image";
import { spacingOfScale } from "../../ui/image-viewer/measure";
import { onPicture } from "../../ui/image-viewer/onPicture";
import { ZoomView } from "../../ui/image-viewer/ZoomView";
import { useKeys } from "../../ui/keys";
import { Empty, Failed } from "../../ui/States";
import { dayOf } from "./categories";
import { crop, flip, isRectangle, type Lie, lieOf, rotate } from "./changes/lie";
import { drawnFilters, isDicom } from "./changes/look";
import styles from "./DocumentPicture.module.css";
import { useOpened } from "./full";
import { lieInViewer, type Size } from "./layout";
import type { MountPicture } from "./MountLayout";
import { LARGEST, loadSmaller } from "./pictures";
import { Still, Taken } from "./Still";
import type { Enhancing } from "./useEnhance";
import { useLoaded } from "./useLoaded";

type View = Schemas["DocumentView"];

export const nameOfDocument = ({ Document }: Pick<View, "Document">): string =>
  [Document.Description || "Image", shortDate(dayOf(Document))].filter(Boolean).join(", ");

/** One image at its full depth. Whoever uses it gives a `key` for each image. */
export function DocumentPicture({
  view,
  enhancing,
  isSmall = false,
}: {
  view: View;
  enhancing: Enhancing;
  /** Beside the list, where the picture needs the room. */
  isSmall?: boolean;
}) {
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
    return <Gray view={view} enhancing={enhancing} isSmall={isSmall} image={full.value.image} label={label} />;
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
            <Color view={view} enhancing={enhancing} picture={color} label={label} isSmall={isSmall} />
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

function Color({
  view,
  enhancing,
  picture,
  label,
  isSmall,
}: {
  view: View;
  enhancing: Enhancing;
  picture: MountPicture;
  label: string;
  isSmall: boolean;
}) {
  const turning = useTurning(view, enhancing, picture);
  const tell = useTell();
  const why = blockedText(enhancing.blocked);
  const noDrag = `Dragging with the right button is for gray images. Of a picture in color, change brightness and contrast with the sliders of Enhance${isSmall ? ": open it large" : ""}.`;
  return (
    <ZoomView
      size={picture}
      lie={lieInViewer(view.Document, picture)}
      label={label}
      turning={isSmall ? undefined : turning}
      readOnlyReason={why}
      whyNoMeasure="Measure is for gray images. This picture is in color."
      onRightDrag={() => tell({ kind: "info", text: why ?? noDrag })}
    >
      <Taken picture={picture} />
    </ZoomView>
  );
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

function Gray({
  view,
  enhancing,
  image,
  label,
  isSmall,
}: {
  view: View;
  enhancing: Enhancing;
  image: ViewerImage;
  label: string;
  isSmall: boolean;
}) {
  const { shown: look, choose, blocked, isOriginal, toggleOriginal } = enhancing;
  const why = blockedText(blocked);
  const { filters } = look;
  const drawn = useMemo(() => drawnFilters(filters), [filters]);
  useKeys([{ keys: "O", does: "The image without what Enhance does, until the next click", run: toggleOriginal }]);

  const turning = useTurning(view, enhancing, image);
  const scale = view.Drawings.find((drawing) => drawing.DrawType === "ScaleValue")?.DrawingSegment ?? "";
  const shown = useMemo((): ViewerImage => {
    // Only a scale that somebody has set counts. A file's own is measured at the sensor and not at the tooth.
    const { spacing: _, ...pixels } = image;
    const spacing = spacingOfScale(scale);
    return spacing ? { ...pixels, spacing } : pixels;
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
          settings={{ ...lieInViewer(view.Document, image), window: look.window, filters: drawn }}
          turning={turning}
          readOnlyReason={why}
          onWindow={(window, isSettled) => void choose({ window, filters }, isSettled)}
        />
      </div>
    </div>
  );
}

function Notes({ notes }: { notes: readonly string[] }) {
  return notes.length > 0 && <Bar kind="warning">{notes.join(" ")}</Bar>;
}

const counted = (count: number, one: string, many: string) =>
  count === 0 ? "" : `${count} ${count === 1 ? one : many}`;

/** What the Windows app shows of this image and this page doesn't yet. It must be said, or somebody takes it for not being there. */
export function notShownOf({ Drawings, IsPairOfAnotherPatient }: View): string[] {
  const findings = Drawings.filter((drawing) => drawing.Finding).length;
  const drawings = Drawings.filter((drawing) => !drawing.Finding && drawing.DrawType !== "ScaleValue").length;
  const missing = [
    counted(drawings, "drawing", "drawings"),
    counted(findings, "finding of the image analysis", "findings of the image analysis"),
  ].filter(Boolean);
  return [
    missing.length > 0 ? `Not shown here yet: ${missing.join(", ")}. The Windows app shows them.` : "",
    IsPairOfAnotherPatient
      ? "The other image of this pair is filed with another patient, so it isn't offered here."
      : "",
  ].filter(Boolean);
}
