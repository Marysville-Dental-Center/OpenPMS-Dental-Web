// SPDX-License-Identifier: AGPL-3.0-or-later
// An image as it was taken, without what Enhance does, for the slot of a mount: key O (ControlImageDisplay.cs, SetShowingOriginal and
// ShowOriginalPicture). On the screen only; nothing is saved.
import { useEffect, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import type { ViewerImage } from "../../ui/image-viewer/image";
import { type GrayWindow, sampleToByte, windowSteps } from "../../ui/image-viewer/window";
import { asTaken, isDicom, isSameLook, lookOf } from "./changes/look";
import type { MountPicture } from "./MountLayout";
import { newSheet } from "./out/canvas";
import { loadFull } from "./pictures";

export const NO_ORIGINAL =
  "Of a picture in color, the original shows only when it is saved: choose the preset Original.";

/** Red, green, blue and how dense, for each point. */
export function graysOf(image: ViewerImage, window: GrayWindow): Uint8ClampedArray<ArrayBuffer> {
  const steps = windowSteps(image, window);
  const shown = new Map<number, number>();
  const points = new Uint8ClampedArray(image.pixels.length * 4);
  image.pixels.forEach((sample, at) => {
    let gray = shown.get(sample);
    if (gray === undefined) {
      gray = sampleToByte(sample, steps);
      shown.set(sample, gray);
    }
    points.fill(gray, at * 4, at * 4 + 3);
    points[at * 4 + 3] = 255;
  });
  return points;
}

/** Null: it is in color, and the web server gives that only with its look in it. */
async function loadOriginal(
  shown: Schemas["DocumentShown"],
  longest: number,
  signal: AbortSignal,
): Promise<MountPicture | null> {
  const full = await loadFull(shown.Document.DocNum ?? 0, { signal, background: true });
  if (full.is === "color") return null;
  const { width, height } = full.image;
  const whole = newSheet(width, height);
  const { window } = asTaken(lookOf(shown), shown.Document.FileName);
  whole.pen.putImageData(new ImageData(graysOf(full.image, window), width, height), 0, 0);
  const scale = Math.min(1, longest / Math.max(width, height));
  if (scale === 1) return { file: await whole.toFile("image/png"), width, height };
  const smaller = newSheet(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  smaller.pen.drawImage(whole.pen.canvas, 0, 0, smaller.width, smaller.height);
  return { file: await smaller.toFile("image/png"), width, height };
}

export interface Original {
  docNum: number;
  /** Null: it comes, or it looks as it was taken already. */
  picture: MountPicture | null;
  words: string;
  isHere: boolean;
}

/** `chosen`: another choice ends it, as any click does. */
export function useOriginal(chosen: number | null, longest: number) {
  const tell = useTell();
  const [original, setOriginal] = useState<Original | null>(null);
  const loading = useRef<AbortController | null>(null);
  const end = () => {
    loading.current?.abort();
    loading.current = null;
    setOriginal(null);
  };
  const isOn = original !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: it always does the same
  useEffect(() => {
    if (!isOn) return;
    window.addEventListener("pointerdown", end, true);
    return () => window.removeEventListener("pointerdown", end, true);
  }, [isOn]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: with another choice, and when the mount is left
  useEffect(() => end, [chosen]);

  /** `name`: "Slot 3". */
  const toggle = (shown: Schemas["DocumentShown"], name: string) => {
    if (original) return end();
    const { DocNum: docNum = 0, FileName } = shown.Document;
    const look = lookOf(shown);
    const words = `${name} ${isDicom(FileName) ? "without filters" : "as it was taken"}. Click to go back.`;
    if (isSameLook(look, asTaken(look, FileName))) return setOriginal({ docNum, picture: null, words, isHere: true });
    const stop = new AbortController();
    loading.current = stop;
    setOriginal({ docNum, picture: null, words: `Loading the original of ${name.toLowerCase()}`, isHere: false });
    loadOriginal(shown, longest, stop.signal)
      .then((picture) => {
        if (stop.signal.aborted) return;
        if (picture) return setOriginal({ docNum, picture, words, isHere: true });
        end();
        tell({ kind: "info", text: NO_ORIGINAL });
      })
      .catch((error: unknown) => {
        if (stop.signal.aborted) return;
        end();
        const { title, text } = troubleOf(error);
        tell({ kind: "warning", text: `The original can't be shown. ${title}. ${text}`.trim() });
      });
  };
  return { original, toggle };
}
