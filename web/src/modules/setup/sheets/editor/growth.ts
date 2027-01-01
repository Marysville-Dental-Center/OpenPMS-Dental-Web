// SPDX-License-Identifier: AGPL-3.0-or-later
// How far a text grows on paper, and what it moves. No rule of it stands here: the layout is measured with the words of this field and without them
// (app/sheets/measure.ts), and what stands lower with them has been pushed.
import { type Layout, type Placed, pagesOf } from "../../../../app/sheets/measure";

export interface Grown {
  /** So high it is on paper, and so much more that is than its place: by that it moves what is below. */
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
  // Printed it is a little higher than it was measured. By how much it moves others says a line far below.
  const far = one.y + one.height + 1;
  const line: Placed<string> = {
    ...one,
    key: `${key} line`,
    y: far,
    height: 0,
    growth: "None",
    content: { kind: "line" },
  };
  const more = (placesOf([{ ...one, growth: "DownGlobal" }, line]).get(line.key)?.y ?? far) - far;
  if (one.growth === "None" || more <= 0) return null;
  const withWords = placesOf(fields);
  const withoutWords = placesOf(
    fields.map((field) => (field === one ? { ...one, content: { ...content, text: "" } } : field)),
  );
  const pushed = fields
    .filter((field) => field.key !== key && (withWords.get(field.key)?.y ?? 0) > (withoutWords.get(field.key)?.y ?? 0))
    .map((field) => field.key);
  const foot = Math.max(...[...withWords.values()].map((field) => field.y + field.height));
  return { height: one.height + more, more, pushed, isOff: foot > room };
}
