// SPDX-License-Identifier: AGPL-3.0-or-later
// How far a text grows on paper, and what it moves. No rule of it stands here: the layout is measured with the words of this field and without them
// (app/sheets/measure.ts), and what stands lower with them has been pushed.
import { type Layout, type Placed, pagesOf } from "../../../../app/sheets/measure";

export interface Grown {
  /** So high it is on paper, and so much more that is than its place. */
  height: number;
  more: number;
  /** The keys of what it moves down. */
  pushed: readonly string[];
  /** Something of it all would stand below the last page. */
  isOff: boolean;
}

/** `fields`: of one language, each with its growth. `room`: down to where something may stand. */
export function grownBy(fields: readonly Placed<string>[], key: string, width: number, room: number): Grown | null {
  const one = fields.find((field) => field.key === key);
  if (one?.content.kind !== "text") return null;
  const { content } = one;
  // One endless page: where a page ends doesn't matter for what pushes what.
  const placesOf = (all: readonly Placed<string>[]) => {
    const layout: Layout<string> = { width, height: Math.max(room, 1) * 20, isOnePage: false, fields: all };
    return new Map(pagesOf(layout)[0]?.fields.map((field) => [field.key, field]));
  };
  const withWords = placesOf(fields);
  const withoutWords = placesOf(
    fields.map((field) => (field === one ? { ...one, content: { ...content, text: "" } } : field)),
  );
  const height = withWords.get(key)?.height ?? one.height;
  if (height <= one.height) return null;
  const pushed = fields
    .filter((field) => field.key !== key && (withWords.get(field.key)?.y ?? 0) > (withoutWords.get(field.key)?.y ?? 0))
    .map((field) => field.key);
  const foot = Math.max(...[...withWords.values()].map((field) => field.y + field.height));
  return { height, more: height - one.height, pushed, isOff: foot > room };
}
