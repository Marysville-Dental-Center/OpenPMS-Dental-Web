// SPDX-License-Identifier: AGPL-3.0-or-later
// The filled layouts as the printer gets them, each on a page of its own. It is there only while the browser prints. A layout counts in
// hundredths of an inch.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fromArgb } from "../../ui/colors";
import { type Filled, grown, isText, type SheetField } from "./drawing";
import styles from "./SheetPaper.module.css";

/** What the browser takes for an inch, whatever the screen has. */
const dots = 96;
const inches = (hundredths = 0) => `${hundredths / 100}in`;
const colorOf = ({ ItemColor }: SheetField) => (ItemColor ? fromArgb(ItemColor) : undefined);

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
  const [placed, setPlaced] = useState<readonly (readonly SheetField[])[] | null>(null);
  useLayoutEffect(() => {
    const all = [...(paper.current?.children ?? [])];
    setPlaced(
      sheets.map(({ Fields }, at) =>
        grown(Fields, (field) => {
          const shown = all[at]?.querySelector<HTMLElement>(`[data-field="${Fields.indexOf(field)}"]`);
          return ((shown?.scrollHeight ?? 0) * 100) / dots;
        }),
      ),
    );
  }, [sheets]);
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    if (!placed) return;
    let isHere = true;
    // A picture that can't be shown doesn't keep the paper waiting.
    const images = [...(paper.current?.querySelectorAll("img") ?? [])].map((one) => one.decode?.().catch(() => {}));
    void Promise.all(images).then(() => isHere && ready.current());
    return () => {
      isHere = false;
    };
  }, [placed]);
  return createPortal(
    <div ref={paper} className={styles.paper} data-paper="" aria-hidden="true">
      {sheets.map(({ Sheet, Fields }, at) => {
        const { Width = 850, Height = 1100, IsLandscape } = Sheet;
        const [width, height] = IsLandscape ? [Height, Width] : [Width, Height];
        const shown = placed?.[at] ?? Fields;
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: they are drawn once
            key={at}
            className={`${styles.sheet} ${isCard(width, height) ? styles.card : IsLandscape ? styles.across : ""}`}
            style={{ width: inches(width), height: inches(height) }}
          >
            <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
              <path d={shown.flatMap((field) => pathOf(field) ?? []).join("")} />
            </svg>
            {shown.map((field, index) => {
              const place = { left: inches(field.XPos), top: inches(field.YPos), width: inches(field.Width) };
              if (isText(field))
                return (
                  <p
                    // biome-ignore lint/suspicious/noArrayIndexKey: they are drawn once
                    key={index}
                    data-field={index}
                    style={{
                      ...place,
                      color: colorOf(field),
                      fontFamily: `"${field.FontName || Sheet.FontName || "Arial"}", Arial, sans-serif`,
                      fontSize: `${field.FontSize || Sheet.FontSize || 9}pt`,
                      fontWeight: field.FontIsBold ? 700 : 400,
                      textAlign: field.TextAlign?.toLowerCase() as "left" | "center" | "right" | undefined,
                    }}
                  >
                    {field.FieldValue}
                  </p>
                );
              const picture = field.FieldType === "Image" ? pictures.get(field.FieldName ?? "") : undefined;
              return picture ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: they are drawn once
                <img key={index} src={picture} alt="" style={{ ...place, height: inches(field.Height) }} />
              ) : null;
            })}
          </div>
        );
      })}
    </div>,
    document.body,
  );
}

/** A postcard is a paper of its own, 7 by 5 inches. */
const isCard = (width: number, height: number) => width === 700 && height === 500;

/** Lines, frames and crosses, all in one drawing. */
function pathOf({ FieldType, FieldValue, XPos = 0, YPos = 0, Width = 0, Height = 0 }: SheetField): string | undefined {
  if (FieldType === "Line") return `M${XPos} ${YPos}l${Width} ${Height}`;
  if (FieldType === "Rectangle") return `M${XPos} ${YPos}h${Width}v${Height}h${-Width}z`;
  if (FieldType === "CheckBox" && FieldValue === "X")
    return `M${XPos} ${YPos}l${Width} ${Height}M${XPos + Width} ${YPos}l${-Width} ${Height}`;
  return undefined;
}
