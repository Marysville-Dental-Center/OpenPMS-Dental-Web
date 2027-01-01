// SPDX-License-Identifier: AGPL-3.0-or-later

import { type ReactNode, useId, useRef } from "react";
import { type AidsInUse, paintOf } from "./aids";
import { CropMarks, cropTool, HandCross, OnPicture, Pill, type Turning, ZoomPill, zoomOf } from "./Controls";
import { type Filters, filterWords, NO_FILTERS } from "./filters";
import { lieWords, type Orientation, type Size } from "./geometry";
import styles from "./ImageViewer.module.css";
import { AidButtons, Aids } from "./PointerAids";
import type { DrawPart } from "./useHand";
import { type PictureActs, useStage } from "./useStage";

/**
 * A picture in color, turned, cropped, larger and smaller and moved, with the same buttons, keys, wheel and fingers as an X-ray in
 * `ImageViewer`. `children` is SVG in a space as large as `size`, in pixels of the picture as it was taken, so that 100% is one of them on one
 * pixel of the screen. For another picture the page gives another `key`.
 */
export function ZoomView({
  size,
  lie,
  label,
  turning,
  readOnlyReason,
  whyNoMeasure,
  onRightDrag,
  acts,
  aids,
  extra,
  filters = NO_FILTERS,
  draw,
  drawn,
  children,
}: {
  size: Size;
  lie: Orientation;
  label: string;
  /** Without it there are no buttons above the picture. */
  turning?: Turning | undefined;
  readOnlyReason?: string | undefined;
  /** Measure stands above the picture as it does above an X-ray, and says this. */
  whyNoMeasure?: string | undefined;
  /** Somebody dragged with the right button, which changes brightness and contrast of an X-ray. Here it does nothing by itself. */
  onRightDrag?: (() => void) | undefined;
  acts?: PictureActs | undefined;
  aids?: AidsInUse | undefined;
  /** More buttons of the page, beside the zoom. */
  extra?: ReactNode;
  /** What the picture has in it already. Said below it, as of an X-ray. */
  filters?: Filters | undefined;
  draw?: DrawPart | undefined;
  /** What is drawn on it, as SVG in its pixels. `zoom`: so many points of the screen are one of them. */
  drawn?: ((zoom: number) => ReactNode) | undefined;
  children: ReactNode;
}) {
  const ids = useId();
  const around = useRef<HTMLDivElement>(null);
  const element = useRef<HTMLDivElement>(null);
  const stage = useStage(
    element,
    size,
    lie,
    { Crop: cropTool(size, lie, (one, other) => void turning?.onCrop(one, other).then(afterCrop)) },
    (is) => is === "done" && onRightDrag?.(),
    acts,
    draw?.hand,
  );
  const afterCrop = (isDone: boolean) => (isDone ? stage.end("Cropped") : stage.clear());
  const { view, clip } = stage;

  return (
    <section className={`${styles.viewer} ${styles.onPicture}`} aria-label={label}>
      {turning && (
        <Pill
          stage={stage}
          turning={turning}
          why={readOnlyReason}
          draw={draw}
          missing={whyNoMeasure === undefined ? undefined : { name: "Measure", why: whyNoMeasure }}
        />
      )}
      <div ref={around} className={styles.stage}>
        <div
          ref={element}
          className={stage.tool || draw?.hand ? styles.measuring : styles.picture}
          role="application"
          aria-label={label}
          aria-roledescription="Photo"
          aria-describedby={`${ids}facts ${ids}keys`}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: it has keys of its own, and "application" lets them through
          tabIndex={0}
          {...stage.events}
        >
          {stage.hasSize && (
            <OnPicture stage={stage} className={styles.content}>
              {children}
              {drawn?.(zoomOf(stage))}
            </OnPicture>
          )}
        </div>
        <CropMarks stage={stage} />
        <HandCross stage={stage} />
        {aids && (
          <Aids
            host={around}
            aids={aids}
            paint={(...given) => around.current && paintOf(around.current, view.ratio, clip)(...given)}
          />
        )}
      </div>
      <div className={styles.foot}>
        {/* While one draws, the picture needs the room. */}
        <p id={`${ids}facts`} className={draw?.isOpen ? "only-read" : styles.facts}>
          {[`${size.width} × ${size.height}`, `zoom ${stage.percent}%`, ...filterWords(filters), ...lieWords(lie)].join(
            " · ",
          )}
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
