// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient's picture, in the place of the letters.
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { placement, type Turn, WHOLE } from "../../ui/image-viewer/geometry";
import styles from "./Family.module.css";

const side = 100;

/** Draws the picture as its record says: flipped, turned, and only what was cut out of it. */
function draw(canvas: HTMLCanvasElement, image: ImageBitmap, document: Schemas["Document"]): void {
  const density = window.devicePixelRatio || 1;
  canvas.width = side * density;
  canvas.height = side * density;
  const pen = canvas.getContext("2d");
  if (!pen) return;
  const { CropX = 0, CropY = 0, CropW = 0, CropH = 0, DegreesRotated = 0, IsFlipped = false } = document;
  const { width, height } = canvas;
  const turn = (((Math.round(DegreesRotated / 90) * 90) % 360) + 360) % 360;
  const { a, b, c, d, e, f, scale } = placement(canvas, image, { turn: turn as Turn, flipped: IsFlipped }, WHOLE);
  if (CropW > 0 && CropH > 0) {
    // The cut is given by its center, from the center of the turned picture, to the right and up. It fills the square.
    const full = Math.min(width / CropW, height / CropH);
    pen.beginPath();
    pen.rect((width - CropW * full) / 2, (height - CropH * full) / 2, CropW * full, CropH * full);
    pen.clip();
    pen.translate(width / 2, height / 2);
    pen.scale(full / scale, full / scale);
    pen.translate(-width / 2 - CropX * scale, -height / 2 + CropY * scale);
  }
  pen.transform(a, b, c, d, e, f);
  pen.drawImage(image, 0, 0);
}

/** The children stand there until the picture comes, and when there is none. */
export function Picture({ document, children }: { document: Schemas["Document"]; children: ReactNode }) {
  const DocNum = document.DocNum ?? 0;
  // Without the right to images, or when the file is gone, there is simply no picture.
  const file = useApi("getDocumentFile", { Path: { DocNum } }, { isOn: DocNum > 0 }).data?.data;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<ImageBitmap | null>(null);

  useEffect(() => {
    setImage(null);
    if (!(file instanceof Blob)) return;
    let isHere = true;
    createImageBitmap(file).then(
      (ready) => (isHere ? setImage(ready) : ready.close()),
      () => {},
    );
    return () => {
      isHere = false;
    };
  }, [file]);
  useEffect(() => {
    if (image && canvas.current) draw(canvas.current, image, document);
  }, [image, document]);

  return image ? <canvas ref={canvas} className={styles.picture} role="img" aria-label="Patient picture" /> : children;
}
