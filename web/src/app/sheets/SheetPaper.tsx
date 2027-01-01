// SPDX-License-Identifier: AGPL-3.0-or-later
// The filled layouts as the printer gets them, each page on paper of its own. It is there only while the browser prints. Where each line of a text stands
// comes from `measure.ts`, as on the web server's papers: the browser breaks nothing. A layout counts in hundredths of an inch.
import { useEffect, useId, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { fromArgb } from "../../ui/colors";
import { matches } from "../font-measures.data";
import { type Filled, layoutOf, type SheetField } from "./drawing";
import { type OnPage, pagesOf } from "./measure";
import styles from "./SheetPaper.module.css";

const inches = (hundredths = 0) => `${hundredths / 100}in`;
const colorOf = ({ ItemColor }: SheetField) => (ItemColor ? fromArgb(ItemColor) : undefined);
/** The font that was measured, or the one of Windows whose letters are as wide. */
export const familyOf = (drawn: string) =>
  [drawn, ...matches.flatMap(([named, other]) => (other === drawn ? [named] : []))]
    .map((name) => `"${name}"`)
    .join(", ");

/** `pictures`: by the name that the field has. `onReady`: all is in its place, and the printer can have it. */
export function SheetPaper({
  sheets,
  pictures,
  onReady,
}: {
  sheets: readonly Filled[];
  pictures: ReadonlyMap<string, string>;
  onReady: () => void;
}) {
  const paper = useRef<HTMLDivElement>(null);
  const pages = useMemo(
    () =>
      sheets.flatMap((sheet) => {
        const layout = layoutOf(sheet);
        return pagesOf(layout).map(({ fields }) => ({ ...layout, sheet: sheet.Sheet, fields }));
      }),
    [sheets],
  );
  const ready = useRef(onReady);
  ready.current = onReady;
  // biome-ignore lint/correctness/useExhaustiveDependencies: other pages have other pictures
  useEffect(() => {
    let isHere = true;
    // A picture that can't be shown doesn't keep the paper waiting.
    const images = [...(paper.current?.querySelectorAll("img") ?? [])].map((one) => one.decode?.().catch(() => {}));
    void Promise.all(images).then(() => isHere && ready.current());
    return () => {
      isHere = false;
    };
  }, [pages]);
  return createPortal(
    <div ref={paper} className={styles.paper} data-paper="" aria-hidden="true">
      {pages.map(({ sheet, width, height, fields }, at) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: they are drawn once
          key={at}
          className={`${styles.sheet} ${isCard(width, height) ? styles.card : sheet.IsLandscape ? styles.across : ""}`}
          style={{ width: inches(width), height: inches(height) }}
        >
          {fields.map(({ key, x, y, width: wide, height: high }, index) => {
            const picture = key.FieldType === "Image" ? pictures.get(key.FieldName ?? "") : undefined;
            const place = { left: inches(x), top: inches(y), width: inches(wide), height: inches(high) };
            // biome-ignore lint/suspicious/noArrayIndexKey: they are drawn once
            return picture ? <img key={index} src={picture} alt="" style={place} /> : null;
          })}
          <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            {fields.map((field, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: they are drawn once
              <Drawn key={index} field={field} />
            ))}
          </svg>
        </div>
      ))}
    </div>,
    document.body,
  );
}

/** A postcard is a paper of its own, 7 by 5 inches. */
const isCard = (width: number, height: number) => width === 700 && height === 500;

/** Farther than any paper is wide: a cut line ends at the foot of its field only. */
const far = 5000;

function Drawn({ field }: { field: OnPage<SheetField> }) {
  const { key, x, y, width, height, content, pieces, letters, foot } = field;
  const edge = useId();
  const color = colorOf(key);
  if (content.kind === "line") {
    const isFrame = key.FieldType === "Rectangle";
    const path = isFrame ? `M${x} ${y}h${width}v${height}h${-width}z` : `M${x} ${y}l${width} ${height}`;
    return <path d={path} style={{ stroke: color }} />;
  }
  if (content.kind === "cross")
    return <path className={styles.cross} d={`M${x} ${y}l${width} ${height}M${x + width} ${y}l${-width} ${height}`} />;
  if (content.kind !== "text" || !letters) return null;
  const lines = pieces.map((piece, at) => (
    <text
      // biome-ignore lint/suspicious/noArrayIndexKey: they are drawn once
      key={at}
      x={piece.x}
      y={piece.baseline}
      // Also where a computer has neither font: the line is as long as it was measured.
      textLength={piece.width || undefined}
      lengthAdjust="spacingAndGlyphs"
      style={{
        fill: color,
        fontFamily: familyOf(letters.family),
        fontSize: `${letters.size}px`,
        fontWeight: content.font.isBold ? 700 : 400,
      }}
    >
      {piece.text}
    </text>
  ));
  if (foot === null) return lines;
  // Whoever prints has been asked: what has no room ends at the foot of its field.
  return (
    <>
      <clipPath id={edge}>
        <rect x={-far} y={y} width={2 * far} height={foot - y} />
      </clipPath>
      <g clipPath={`url(#${edge})`}>{lines}</g>
    </>
  );
}
