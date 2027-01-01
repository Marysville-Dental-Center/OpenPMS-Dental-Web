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

/** A line can go to the left. */
const leftOf = ({ x, width }: Field): number => Math.min(x, x + width);
const rightOf = ({ x, width }: Field): number => Math.max(x, x + width);

/** What stands in the same column further down. What overlaps already, as a picture behind the text does, is not below. */
function isBelow(field: Field, above: Field): boolean {
  return (
    field.y > above.y &&
    field.y >= above.y + above.height - overlap &&
    leftOf(field) < rightOf(above) &&
    rightOf(field) > leftOf(above)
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

/** A line to sign on, or a box for it. A line across the whole sheet is its border. */
const isToSign = ({ content, width, height }: Field, wide: number): boolean =>
  content.kind === "signature" ||
  (content.kind === "line" && height === 0 && Math.abs(width) < Math.trunc((wide * 3) / 4));

/**
 * Whether the sheet is refused, once everything has grown. A sheet for several has one page, or each prescription is whole on one of its pages. One alone is always
 * one page, and what was moved below its end is lost: `stood` is where each field was before.
 */
export function isApart<Key>(
  { prescribed, width, height }: Layout<Key>,
  sheet: { fields: readonly Placed<Key>[]; pageCount: () => number },
  stood: ReadonlyMap<Field, number>,
): boolean {
  const isMoved = (field: Field) => field.y > (stood.get(field) ?? field.y);
  if (prescribed === "Several") return sheet.pageCount() > 1 && !isEachWhole(sheet.fields, isMoved, width, height);
  return (
    prescribed === "One" &&
    sheet.fields.some((field) => isMoved(field) && isToSign(field, width) && field.y + field.height > height)
  );
}

/**
 * For a practice's own layout with several pages (`SheetPrescriptionRoom.IsEachPlaceOnOnePage`): each place has all that is numbered as its own on one page, and every line
 * or box for a signature is on the page of the place that it stands in, one below each drug. In doubt false: a layout that is refused can be changed, a loose signature
 * can't be called back.
 */
function isEachWhole(
  fields: readonly Field[],
  isMoved: (field: Field) => boolean,
  width: number,
  height: number,
): boolean {
  // What stands above the first page's margin is on the first page.
  const pageOf = (y: number) => Math.trunc(Math.max(y - 40, 0) / Math.max(height - 100, 1));
  const partOf = ({ content }: Field) => (content.kind === "text" ? content.whole?.part : undefined);
  const places = [1, 2, 3, 4, 5, 6].flatMap((number) => {
    const own = fields.filter((field) => partOf(field)?.place === number && isSeen(field));
    const drug = own.find((field) => partOf(field)?.isDrug);
    if (!drug) return [];
    const page = pageOf(drug.y);
    const top = own.reduce((one, other) => (other.y < one.y ? other : one));
    return [
      {
        ...{ page, drug, top, isSigned: false },
        isWhole: own.every(({ y, height }) => pageOf(y) === page && pageOf(y + height - 1) === page),
        left: Math.min(...own.map(leftOf)),
        right: Math.max(...own.map(rightOf)),
      },
    ];
  });
  if (!places.every(({ isWhole }) => isWhole)) return false;
  for (const field of fields.filter((one) => isToSign(one, width))) {
    const above = places.filter(
      ({ top, left, right }) => top.y <= field.y && left < rightOf(field) && right > leftOf(field),
    );
    const [place] = above.toSorted((one, other) => other.top.y - one.top.y);
    if (place?.page !== pageOf(field.y) || place.page !== pageOf(field.y + Math.max(field.height - 1, 0))) return false;
    // The line of the place above, moved into the head of this one.
    if (isMoved(field) && field.y < place.drug.y && !isMoved(place.top)) return false;
    // A line above the drug is the head's.
    place.isSigned ||= field.y > place.drug.y;
  }
  // One line for all of them, or a fixed text to sign on, would leave a paper with a drug that nobody signed. An unused place needs none.
  return places.length > 0 && places.every(({ isSigned, drug }) => isSigned || drug.growth === "FillDown");
}
