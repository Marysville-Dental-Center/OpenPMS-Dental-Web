// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody has drawn, as the small picture that the card company takes. It is made for one request and kept nowhere.
import { type Stroke, signatureSize } from "../../../ui/SignatureBox";

/** Larger than the box, so that the line stays smooth on paper. */
const scale = 2;

/** A JPEG as Base64. */
export function jpegOf(strokes: readonly Stroke[]): string {
  const canvas = document.createElement("canvas");
  canvas.width = signatureSize.width * scale;
  canvas.height = signatureSize.height * scale;
  const pen = canvas.getContext("2d");
  if (!pen) return "";
  // Black on white paper, whatever colors the page has.
  pen.fillStyle = "white";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.strokeStyle = "black";
  pen.lineWidth = 2 * scale;
  pen.lineCap = "round";
  pen.lineJoin = "round";
  for (const [first, ...others] of strokes) {
    if (!first) continue;
    pen.beginPath();
    pen.moveTo(first[0] * scale, first[1] * scale);
    for (const [x, y] of others.length > 0 ? others : [first]) pen.lineTo(x * scale, y * scale);
    pen.stroke();
  }
  return canvas.toDataURL("image/jpeg", 0.9).split(",")[1] ?? "";
}
