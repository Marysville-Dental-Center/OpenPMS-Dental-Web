// SPDX-License-Identifier: AGPL-3.0-or-later
// The small picture of a video, made when somebody first opens it: the frame where it begins to play, with a play mark and its length. After VideoMedia.cs
// (MakeThumbnail) and ControlVideoPlayer.cs (SaveThumbnailIfMissing).
import type { QueryClient } from "@tanstack/react-query";
import type { Schemas } from "../../api/types";
import { newSheet, type Sheet } from "./out/canvas";
import { loadSmallOf } from "./pictures";
import { keepSmall, rowIn, SIDE } from "./small";
import { timeWords } from "./trim";

export async function keepSmallOfVideo(
  memory: QueryClient,
  { Document: { DocNum = 0, PatNum }, ETag }: Schemas["DocumentView"],
  video: HTMLVideoElement,
  duration: number,
): Promise<void> {
  const patNum = PatNum ?? 0;
  const row = rowIn(memory, patNum, `document ${DocNum}`);
  if (!row || row.HasSmallPicture || video.videoWidth === 0) return;
  // At once: the video goes on from here.
  const sheet = draw(video, duration);
  try {
    if (row.HasSmallPicture === undefined && (await loadSmallOf(row, new AbortController().signal))) return;
    await keepSmall(memory, patNum, row, await sheet.toFile("image/jpeg"), ETag);
  } catch {
    // Nobody waits for it and nobody misses it.
  }
}

function draw(video: HTMLVideoElement, duration: number): Sheet {
  const sheet = newSheet(SIDE, SIDE);
  const { pen } = sheet;
  const shade = "rgb(0 0 0 / 67%)";
  const scale = SIDE / Math.max(video.videoWidth, video.videoHeight);
  const [width, height] = [video.videoWidth * scale, video.videoHeight * scale];
  pen.fillStyle = "#000000";
  pen.fillRect(0, 0, SIDE, SIDE);
  pen.drawImage(video, (SIDE - width) / 2, (SIDE - height) / 2, width, height);
  pen.fillStyle = shade;
  pen.beginPath();
  pen.arc(SIDE / 2, SIDE / 2, 16, 0, 2 * Math.PI);
  pen.fill();
  pen.fillStyle = "#ffffff";
  pen.beginPath();
  pen.moveTo(44, 41);
  pen.lineTo(44, 59);
  pen.lineTo(59, 50);
  pen.fill();
  if (duration > 0) {
    const text = timeWords(duration);
    pen.font = `13px ${getComputedStyle(document.body).fontFamily || "sans-serif"}`;
    pen.textBaseline = "middle";
    const wide = pen.measureText(text).width;
    pen.fillStyle = shade;
    pen.fillRect(SIDE - wide - 6, SIDE - 19, wide + 4, 16);
    pen.fillStyle = "#ffffff";
    pen.fillText(text, SIDE - wide - 4, SIDE - 11);
  }
  return sheet;
}
