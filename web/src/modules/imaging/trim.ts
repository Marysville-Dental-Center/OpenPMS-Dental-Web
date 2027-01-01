// SPDX-License-Identifier: AGPL-3.0-or-later
// Which part of a video plays, and its times in words. After VideoMedia.cs: the file is never cut, the two points are stored beside it.
// All in milliseconds; 0 for an end that nobody has set, and for a length that isn't known.

export const playStart = (start: number, duration: number): number =>
  start <= 0 || (duration > 0 && start >= duration) ? 0 : start;

export const playEnd = (end: number, duration: number): number =>
  end <= 0 || (duration > 0 && end > duration) ? duration : end;

/** "0:17", or "1:02:05" past an hour. */
export function timeWords(milliseconds: number): string {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const two = (number: number) => String(number).padStart(2, "0");
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes}:${two(seconds % 60)}`
    : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(seconds % 60)}`;
}

/** "0:05 to 0:31", or nothing when all of it plays. */
export const trimWords = (start: number, end: number, duration: number): string =>
  start <= 0 && end <= 0 ? "" : `${timeWords(playStart(start, duration))} to ${timeWords(playEnd(end, duration))}`;
