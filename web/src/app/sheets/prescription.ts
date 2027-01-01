// SPDX-License-Identifier: AGPL-3.0-or-later
// A prescription stays on one paper, as SheetPrescriptionRoom of the Windows app has it: a long name or address grows only into the free room above what is prescribed
// and moves other names and addresses there, never the drug, the directions, the signature or the prescription beside it. What doesn't fit then gets smaller letters,
// as any text. A sheet on which a signature would leave its drug's paper is none. As crates/paper/src/prescription.rs.
import type { Layout, Placed, Whole } from "./measure";

type Field = Placed<unknown>;

/** A field's box is a little higher than its letters: this much of it may stand in the next field's. */
const overlap = 1;

const isOf = ({ content }: Field): Whole["is"] => (content.kind === "text" ? content.whole?.is : undefined);

/** Whether a field only takes the room that is free. */
export const isLimited = (field: Field): boolean =>
  isOf(field) === "Address" && (field.growth === "DownLocal" || field.growth === "DownGlobal");

/** Moves the names and addresses below a field down as far as it needs and nothing else is in the way. Returns how much the field may grow. */
export function makeRoom(fields: readonly Field[], field: Field, growth: number, page: number): number {
  for (let amount = growth; amount > 0; amount--) {
    const moved = findMoved(fields, field, amount, page);
    if (!moved) continue;
    for (const [other, y] of moved) other.y = y;
    return amount;
  }
  return 0;
}

/** Where the fields go when this one grows by so much. null: something is in the way that has to stay. */
function findMoved(fields: readonly Field[], grown: Field, growth: number, page: number): Map<Field, number> | null {
  const moved = new Map<Field, number>();
  const all: [Field, number][] = [[grown, grown.y + grown.height + growth]];
  for (const [above, bottom] of all) {
    if (bottom > page) return null;
    for (const field of fields) {
      if (field === grown || !isBelow(field, above) || !isSeen(field)) continue;
      const y = moved.get(field) ?? field.y;
      if (y >= bottom) continue;
      if (isOf(field) !== "Address") {
        if (y >= bottom - overlap) continue;
        return null;
      }
      for (const one of [...wordsBefore(fields, field), field]) {
        moved.set(one, bottom);
        all.push([one, bottom + one.height]);
      }
    }
  }
  return moved;
}

/** What stands in the same column further down. What overlaps already, as a picture behind the text does, is not below. */
function isBelow(field: Field, above: Field): boolean {
  // A line can go to the left.
  const left = ({ x, width }: Field) => Math.min(x, x + width);
  const right = ({ x, width }: Field) => Math.max(x, x + width);
  return (
    field.y > above.y &&
    field.y >= above.y + above.height - overlap &&
    left(field) < right(above) &&
    right(field) > left(above)
  );
}

const isSeen = ({ content }: Field): boolean =>
  content.kind !== "strokes" && (content.kind !== "text" || content.text.trim() !== "");

/** The fixed words before a name or address on its line, such as "City:". They go with it. */
function wordsBefore(fields: readonly Field[], field: Field): readonly Field[] {
  const before = fields.filter(({ x, y }) => y === field.y && x < field.x);
  const filled = before.filter((one) => isOf(one) === "Address" || isOf(one) === "Filled");
  return before.filter((one) => isOf(one) === "Fixed" && filled.every(({ x }) => x <= one.x));
}

/**
 * Whether the sheet is refused, once everything has grown. Several prescriptions are never on more than one page. One alone is always one page, and what was
 * moved below its end is lost: `stood` is where each field was before.
 */
export function isApart<Key>(
  { prescribed, width: wide, height: high }: Layout<Key>,
  sheet: { fields: readonly Placed<Key>[]; pageCount: () => number },
  stood: ReadonlyMap<Field, number>,
): boolean {
  if (prescribed === "Several") return sheet.pageCount() > 1;
  if (!prescribed) return false;
  // A line across the whole sheet is its border, and no line to sign on.
  const isToSign = ({ content, width, height }: Field) =>
    content.kind === "signature" ||
    (content.kind === "line" && height === 0 && Math.abs(width) < Math.trunc((wide * 3) / 4));
  return sheet.fields.some(
    (field) => field.y > (stood.get(field) ?? field.y) && isToSign(field) && field.y + field.height > high,
  );
}
