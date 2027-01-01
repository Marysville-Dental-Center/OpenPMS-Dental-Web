// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import type { Orientation, Turn } from "../../ui/image-viewer/geometry";
import { ImageViewer } from "../../ui/image-viewer/ImageViewer";
import type { ViewerImage } from "../../ui/image-viewer/image";
import { spacingOfScale } from "../../ui/image-viewer/measure";
import { onPicture } from "../../ui/image-viewer/onPicture";
import { ZoomView } from "../../ui/image-viewer/ZoomView";
import { useKeys } from "../../ui/keys";
import { Empty, Failed } from "../../ui/States";
import { dayOf } from "./categories";
import { drawnFilters, isDicom } from "./changes/look";
import styles from "./DocumentPicture.module.css";
import { useOpened } from "./full";
import { LARGEST, loadSmaller } from "./pictures";
import { Placed, Still, shownSize } from "./Still";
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
  const { Document: document } = view;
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
  const notes = notShownOf(view, false);
  if (color && Math.max(color.width, color.height) > LARGEST)
    notes.push(`This photo is larger than what shows here: ${color.width} x ${color.height} points.`);
  return (
    <div className={styles.picture}>
      <Notes notes={notes} />
      <div className={`${styles.stage} ${onPicture}`}>
        {color ? (
          <>
            <NoOriginal />
            <ZoomView size={shownSize(color, document)} label={label}>
              <Placed picture={color} document={document} />
            </ZoomView>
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

/** The small picture until the full one is there, and words so that nobody reads from it. */
function FirstLook({ view }: { view: View }) {
  const { Document: document } = view;
  const small = useLoaded((signal) => loadSmaller(document.DocNum ?? 0, { signal, background: true }), "");
  return (
    <>
      {small.is === "here" && (
        // The viewer shows an X-ray whole, a photo is shown cropped: nothing jumps when the full one comes.
        <Still
          picture={small.value}
          document={document}
          isWhole={document.ImgType !== "Photo"}
          label={`${nameOfDocument(view)}, small`}
        />
      )}
      <p role="status" className={styles.loading}>
        Loading full image
      </p>
    </>
  );
}

function storedTurn({ IsFlipped, DegreesRotated = 0 }: View["Document"]): Orientation {
  const turn = (((Math.round(DegreesRotated / 90) * 90) % 360) + 360) % 360;
  return { turn: turn as Turn, flipped: IsFlipped === true };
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

  const stored = storedTurn(view.Document);
  const version = JSON.stringify(stored);
  const [changed, setChanged] = useState<{ from: string; turn: Orientation } | null>(null);
  // When somebody stores another turn, that one shows, and not what was tried here on the old one.
  const turned = changed?.from === version ? changed.turn : stored;
  const isChanged = JSON.stringify(turned) !== version;
  const scale = view.Drawings.find((drawing) => drawing.DrawType === "ScaleValue")?.DrawingSegment ?? "";
  const shown = useMemo((): ViewerImage => {
    // Only a scale that somebody has set counts. A file's own is measured at the sensor and not at the tooth.
    const { spacing: _, ...pixels } = image;
    const spacing = spacingOfScale(scale);
    return spacing ? { ...pixels, spacing } : pixels;
  }, [image, scale]);
  return (
    <div className={styles.picture}>
      <Notes notes={notShownOf(view, true)} />
      {isChanged && (
        <Bar kind="info" actions={<Button onPress={() => setChanged(null)}>As it is stored</Button>}>
          Turned for looking only. That isn't saved.
        </Bar>
      )}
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
          settings={{ ...turned, window: look.window, filters: drawn }}
          {...(why && { readOnlyReason: why })}
          onSettings={({ window, turn, flipped }, isSettled) => {
            if (turn !== turned.turn || flipped !== turned.flipped)
              setChanged({ from: version, turn: { turn, flipped } });
            else void choose({ window, filters }, isSettled);
          }}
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
export function notShownOf({ Document: document, Drawings, IsPairOfAnotherPatient }: View, isGray: boolean): string[] {
  const findings = Drawings.filter((drawing) => drawing.Finding).length;
  const drawings = Drawings.filter((drawing) => !drawing.Finding && drawing.DrawType !== "ScaleValue").length;
  const missing = [
    counted(drawings, "drawing", "drawings"),
    counted(findings, "finding of the image analysis", "findings of the image analysis"),
  ].filter(Boolean);
  const { CropW = 0, CropH = 0, DegreesRotated = 0 } = document;
  return [
    missing.length > 0 ? `Not shown here yet: ${missing.join(", ")}. The Windows app shows them.` : "",
    isGray && CropW > 0 && CropH > 0 ? "This image is cropped in the Windows app. Here all of it shows." : "",
    isGray && DegreesRotated % 90 !== 0
      ? `It is turned by ${DegreesRotated}° in the Windows app. Here it is turned by the nearest quarter.`
      : "",
    IsPairOfAnotherPatient
      ? "The other image of this pair is filed with another patient, so it isn't offered here."
      : "",
  ].filter(Boolean);
}
