// SPDX-License-Identifier: AGPL-3.0-or-later

import { type ReactNode, useId, useRef } from "react";
import { type AidsInUse, paintOf } from "./aids";
import { CropMarks, cropTool, Pill, type Turning, ZoomPill } from "./Controls";
import { type Filters, filterWords, NO_FILTERS } from "./filters";
import { lieWords, type Orientation, type Size } from "./geometry";
import styles from "./ImageViewer.module.css";
import { AidButtons, Aids } from "./PointerAids";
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
  filters = NO_FILTERS,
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
  /** What the picture has in it already. Said below it, as of an X-ray. */
  filters?: Filters | undefined;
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
  );
  const afterCrop = (isDone: boolean) => (isDone ? stage.end("Cropped") : stage.clear());
  const { view, matrix, clip } = stage;
  const { a, b, c, d, e, f } = matrix;
  const place = [a, b, c, d, e, f].map((value) => value / view.ratio).join(" ");

  return (
    <section className={`${styles.viewer} ${styles.onPicture}`} aria-label={label}>
      {turning && (
        <Pill
          stage={stage}
          turning={turning}
          why={readOnlyReason}
          missing={whyNoMeasure === undefined ? undefined : { name: "Measure", why: whyNoMeasure }}
        />
      )}
      <div ref={around} className={styles.stage}>
        <div
          ref={element}
          className={stage.tool ? styles.measuring : styles.picture}
          role="application"
          aria-label={label}
          aria-roledescription="Photo"
          aria-describedby={`${ids}facts ${ids}keys`}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: it has keys of its own, and "application" lets them through
          tabIndex={0}
          {...stage.events}
        >
          {stage.hasSize && (
            <svg className={styles.content} aria-hidden="true">
              {clip && (
                <clipPath id={`${ids}clip`}>
                  <rect
                    x={clip.x / view.ratio}
                    y={clip.y / view.ratio}
                    width={clip.width / view.ratio}
                    height={clip.height / view.ratio}
                  />
                </clipPath>
              )}
              <g clipPath={clip ? `url(#${ids}clip)` : undefined}>
                <g transform={`matrix(${place})`}>{children}</g>
              </g>
            </svg>
          )}
        </div>
        <CropMarks stage={stage} />
        {aids && (
          <Aids
            host={around}
            aids={aids}
            paint={(...given) => around.current && paintOf(around.current, view.ratio, clip)(...given)}
          />
        )}
      </div>
      <div className={styles.foot}>
        <p id={`${ids}facts`} className={styles.facts}>
          {[`${size.width} × ${size.height}`, `zoom ${stage.percent}%`, ...filterWords(filters), ...lieWords(lie)].join(
            " · ",
          )}
        </p>
        <ZoomPill zoom={stage}>{aids && <AidButtons aids={aids} />}</ZoomPill>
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
