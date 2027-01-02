// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page has been told of a series, line by line. It is never more than the helper's last word, and it says whether that word still holds.
import type { ImageLine, SeriesLine, StateLine } from "../../../api/helper";

export type Now =
  | StateLine
  | Extract<SeriesLine, { Is: "Over" | "NotBegun" }>
  /** The web server doesn't know the series any more. */
  | { Is: "Gone" };

export interface Told {
  /** `broken`: nothing comes at the moment, and it is tried again. */
  link: "opening" | "open" | "broken";
  /** Whether the helper is connected with the web server. Null: not told yet. */
  hasHelper: boolean | null;
  /** The last word. Null: none has come yet. */
  now: Now | null;
  /** It was said since both connections stand. A word from before may be long past, and above all nobody may take it for "ready". */
  isNow: boolean;
  /** The last of each image, in the order in which they came. */
  images: readonly ImageLine[];
  /** Slots for which the sensor's software may hold an image. They say so until an image has come for them, also once somebody has gone on. */
  held: readonly number[];
  /** Which teeth the next single image gets: "14,15". */
  teeth: string;
}

export const nothingTold: Told = {
  ...{ link: "opening", hasHelper: null, now: null, isNow: false },
  ...{ images: [], held: [], teeth: "" },
};

export type Heard = { is: "opened" | "broken" | "gone" } | { is: "line"; line: SeriesLine };

export function hear(told: Told, heard: Heard): Told {
  switch (heard.is) {
    case "opened":
      return { ...told, link: "open", isNow: false };
    case "broken":
      return { ...told, link: "broken", isNow: false };
    case "gone":
      return { ...told, link: "broken", now: isEnded(told.now) ? told.now : { Is: "Gone" }, isNow: true };
  }
  const { line } = heard;
  switch (line.Is) {
    case "Helper":
      // Also when it is back: its state comes right after, and only then does one hold.
      return {
        ...told,
        hasHelper: line.IsConnected,
        isNow: line.IsConnected && told.hasHelper !== false && told.isNow,
      };
    case "Image": {
      const isKnown = told.images.some(({ Image }) => Image === line.Image);
      const images = isKnown
        ? told.images.map((one) => (one.Image === line.Image ? line : one))
        : [...told.images, line];
      const at = line.Slot?.MountItemNum;
      return { ...told, images, held: isKnown ? told.held : told.held.filter((one) => one !== at) };
    }
    case "Teeth":
      return { ...told, teeth: line.ToothNumbers };
    case "State": {
      const at = line.State === "Failed" && line.MayHold ? line.Slot?.MountItemNum : undefined;
      const held = at === undefined || told.held.includes(at) ? told.held : [...told.held, at];
      return { ...told, held, now: line, isNow: told.link === "open" && told.hasHelper !== false };
    }
    case "Over":
    case "NotBegun":
      return { ...told, now: line, isNow: told.link === "open" };
  }
  // A kind of line that came later with the web server.
  return told;
}

export const isEnded = (now: Now | null): boolean => now !== null && now.Is !== "State";

/** No connection: with the web server, or from there to the helper. What was told last still shows, but as the past. */
export const isCutOff = ({ link, hasHelper, now }: Told): boolean =>
  !isEnded(now) && (link === "broken" || hasHelper === false);

/** An image of which rows are missing, or nobody knows. */
export const isPart = ({ MissingRows }: ImageLine): boolean => MissingRows !== 0;

/** What is heard when this line comes. Nothing, if it is told once more when the stream opens anew. */
export const soundOf = (before: Told, { is, ...more }: Heard): "filed" | "incomplete" | null => {
  if (is !== "line" || !before.isNow) return null;
  const { line } = more as { line: SeriesLine };
  if (line.Is !== "Image" || before.images.find(({ Image }) => Image === line.Image)?.State === line.State) return null;
  // One that couldn't be filed by itself is heard too, as nobody may expose again.
  if (isPart(line)) return line.State === "Arrived" ? null : "incomplete";
  return line.State === "Filed" ? "filed" : null;
};
