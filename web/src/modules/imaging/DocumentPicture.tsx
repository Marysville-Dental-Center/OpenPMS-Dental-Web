// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import type { Turn } from "../../ui/image-viewer/geometry";
import { ImageViewer, type ViewSettings } from "../../ui/image-viewer/ImageViewer";
import type { ViewerImage } from "../../ui/image-viewer/image";
import { spacingOfScale } from "../../ui/image-viewer/measure";
import { onPicture } from "../../ui/image-viewer/onPicture";
import { ZoomView } from "../../ui/image-viewer/ZoomView";
import { Empty, Failed } from "../../ui/States";
import { dayOf } from "./categories";
import styles from "./DocumentPicture.module.css";
import { useOpened } from "./full";
import { LARGEST, loadSmaller } from "./pictures";
import { Placed, Still, shownSize } from "./Still";
import { useLoaded } from "./useLoaded";

type View = Schemas["DocumentView"];

export const nameOfDocument = ({ Document }: Pick<View, "Document">): string =>
  [Document.Description || "Image", shortDate(dayOf(Document))].filter(Boolean).join(", ");

/** One image at its full depth. Whoever uses it gives a `key` for each image. */
export function DocumentPicture({
  view,
  isSmall = false,
}: {
  view: View /** Beside the list, where the picture needs the room. */;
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
    return <Gray view={view} isSmall={isSmall} image={full.value.image} label={label} />;
  const color = full.is === "here" && full.value.is === "color" ? full.value.picture : null;
  const notes = notShownOf(view, false);
  if (color && Math.max(color.width, color.height) > LARGEST)
    notes.push(`This photo is larger than what shows here: ${color.width} x ${color.height} points.`);
  return (
    <div className={styles.picture}>
      <Notes notes={notes} />
      <div className={`${styles.stage} ${onPicture}`}>
        {color ? (
          <ZoomView size={shownSize(color, document)} label={label}>
            <Placed picture={color} document={document} />
          </ZoomView>
        ) : (
          <FirstLook view={view} />
        )}
      </div>
    </div>
  );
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

function storedLook({ WindowingMin = 0, WindowingMax = 0, IsFlipped, DegreesRotated = 0 }: View["Document"]) {
  const turn = (((Math.round(DegreesRotated / 90) * 90) % 360) + 360) % 360;
  return {
    window: { min: WindowingMin, max: WindowingMax },
    turn: turn as Turn,
    flipped: IsFlipped === true,
  } satisfies ViewSettings;
}

function Gray({ view, image, label, isSmall }: { view: View; image: ViewerImage; label: string; isSmall: boolean }) {
  const stored = storedLook(view.Document);
  const version = JSON.stringify(stored);
  const [changed, setChanged] = useState<{ from: string; settings: ViewSettings } | null>(null);
  // When somebody stores another look, that one shows, and not what was tried here on the old one.
  const settings = changed?.from === version ? changed.settings : stored;
  const isChanged = JSON.stringify(settings) !== version;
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
          Changed for looking only. Nothing is saved.
        </Bar>
      )}
      <div className={`${styles.stage} ${onPicture}`}>
        <ImageViewer
          image={shown}
          label={label}
          isPlain={isSmall}
          settings={settings}
          onSettings={(next) => setChanged({ from: version, settings: next })}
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
export function notShownOf(
  { Document: document, Drawings, Adjustments, IsPairOfAnotherPatient }: View,
  isGray: boolean,
): string[] {
  const findings = Drawings.filter((drawing) => drawing.Finding).length;
  const drawings = Drawings.filter((drawing) => !drawing.Finding && drawing.DrawType !== "ScaleValue").length;
  const { Gamma = 1, Sharpen = 0, Smooth = "Off", IsAutoContrast, IsInverted } = Adjustments ?? {};
  const isFiltered = ![0, 1].includes(Gamma) || Sharpen > 0 || Smooth !== "Off" || IsAutoContrast || IsInverted;
  const missing = [
    counted(drawings, "drawing", "drawings"),
    counted(findings, "finding of the image analysis", "findings of the image analysis"),
    isGray && isFiltered ? "the image's filters" : "",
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
