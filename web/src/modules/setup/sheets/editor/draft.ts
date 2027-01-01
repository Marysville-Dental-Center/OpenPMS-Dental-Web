// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout while somebody works on it: its steps, which can be undone, what of it is sent, and how it comes together with what a colleague has
// saved meanwhile. The API deletes each stored field that a save doesn't name. So a field goes only when somebody has taken it away, and that
// is counted before each save.
import type { Operations, Schemas } from "../../../../api/types";

export type Def = Schemas["SheetDef"];
export type FieldDef = Schemas["SheetFieldDef"];
export type Whole = Schemas["SheetDefWhole"];
export type Body = Operations["saveSheetDef"]["Body"];

/** `key` stays the same while one works, also when a new field gets its number. */
export interface Item {
  key: string;
  field: FieldDef;
}
export interface Draft {
  def: Def;
  items: readonly Item[];
}

const keyOf = (number: number | undefined) => `#${number}`;
export const draftOf = ({ SheetDef, Fields }: Whole): Draft => ({
  def: SheetDef,
  items: Fields.map((field) => ({ key: keyOf(field.SheetFieldDefNum), field })),
});

const isSame = (one: unknown, other: unknown) => JSON.stringify(one ?? null) === JSON.stringify(other ?? null);
/** Two records with the same members, in whatever order these come. */
const isSameRecord = (one: object, other: object) => Object.keys(changesOf(one, other)).length === 0;
/** The members that are different now, also those that nobody knows here. */
export function changesOf<One extends object>(before: One, now: One): Partial<One> {
  const names = [...new Set([...Object.keys(before), ...Object.keys(now)])] as (keyof One)[];
  return Object.fromEntries(
    names.filter((name) => !isSame(before[name], now[name])).map((name) => [name, now[name] ?? null]),
  ) as Partial<One>;
}

// ---- Steps ----------------------------------------------------------------------------------------------------------------------------

/** So many can be undone. */
const mostSteps = 200;

export interface Steps {
  past: readonly Draft[];
  now: Draft;
  future: readonly Draft[];
  /** What somebody has taken away, with Delete or by undoing: by keys, and once it has a number also by the key of that (`keyOf`). */
  removed: ReadonlySet<string>;
  /** What the last step did, where the next one of the same kind belongs to it: typing in one field is one step. */
  last: string | null;
}

export const beginning = (draft: Draft): Steps => ({
  past: [],
  now: draft,
  future: [],
  removed: new Set(),
  last: null,
});

const gone = (from: Draft, to: Draft): readonly string[] => {
  const there = new Set(to.items.map(({ key }) => key));
  return from.items.map(({ key }) => key).filter((key) => !there.has(key));
};

/** What is known of these, by both of their keys. */
function bothKeys({ items }: Draft, keys: readonly string[]): readonly string[] {
  const numbers = new Map(items.map(({ key, field }) => [key, field.SheetFieldDefNum]));
  return keys.flatMap((key) => {
    const number = numbers.get(key);
    return number === undefined ? [key] : [key, keyOf(number)];
  });
}

/** One step. `typing`: the same word as last time belongs to the same step. `deletes`: the keys of what is taken away on purpose. */
export function step(
  steps: Steps,
  now: Draft,
  { typing = null, deletes = [] }: { typing?: string | null; deletes?: readonly string[] } = {},
): Steps {
  const isSameStep = typing !== null && typing === steps.last && steps.past.length > 0;
  return {
    past: isSameStep ? steps.past : [...steps.past, steps.now].slice(-mostSteps),
    now,
    future: [],
    removed: new Set([...steps.removed, ...bothKeys(steps.now, deletes)]),
    last: typing,
  };
}

const moved = (steps: Steps, now: Draft, past: readonly Draft[], future: readonly Draft[]): Steps => ({
  past,
  now,
  future,
  removed: new Set([...steps.removed, ...bothKeys(steps.now, gone(steps.now, now))]),
  last: null,
});
export function undone(steps: Steps): Steps {
  const before = steps.past.at(-1);
  return before ? moved(steps, before, steps.past.slice(0, -1), [steps.now, ...steps.future]) : steps;
}
export function redone(steps: Steps): Steps {
  const [next, ...others] = steps.future;
  return next ? moved(steps, next, [...steps.past, steps.now], others) : steps;
}

// ---- What is sent ---------------------------------------------------------------------------------------------------------------------

const withoutNumbers = ({ SheetFieldDefNum: _, SheetDefNum: __, ...field }: FieldDef): FieldDef => field;
/** Without what is the server's own: the number, the day and the revision. */
const withoutOwn = ({ SheetDefNum: _, DateTCreated: __, RevID: ___, ...def }: Partial<Def>): Partial<Def> => def;

/** Of what is stored only what has changed; what is new, whole. `null` as `base`: all of it is new. */
export function bodyOf(base: Whole | null, { def, items }: Draft): Body {
  const stored = new Map((base?.Fields ?? []).map((field) => [field.SheetFieldDefNum, field]));
  return {
    ...(base && { SheetDefNum: base.SheetDef.SheetDefNum ?? null }),
    SheetDef: withoutOwn(base ? changesOf(base.SheetDef, def) : def),
    Fields: items.map(({ field }) => {
      const before = stored.get(field.SheetFieldDefNum);
      if (!before) return withoutNumbers(field);
      return { ...changesOf(before, field), SheetFieldDefNum: field.SheetFieldDefNum ?? null };
    }),
  };
}

/** The order of the fields isn't stored, so it is no change. */
export function isUnsaved(base: Whole, { def, items }: Draft): boolean {
  const before = new Map(base.Fields.map((field) => [field.SheetFieldDefNum, field]));
  return (
    items.length !== base.Fields.length ||
    Object.keys(withoutOwn(changesOf(base.SheetDef, def))).length > 0 ||
    items.some(({ field }) => {
      const was = before.get(field.SheetFieldDefNum);
      return !was || !isSameRecord(was, field);
    })
  );
}

/** How many stored fields this save would delete that nobody has taken away. Then it isn't sent. */
export function lostIn(base: Whole, { now, removed }: Steps): number {
  const numbers = now.items.flatMap(({ field }) => field.SheetFieldDefNum ?? []);
  const there = new Set(numbers);
  const lacking = base.Fields.filter(
    ({ SheetFieldDefNum = 0 }) => !there.has(SheetFieldDefNum) && !removed.has(keyOf(SheetFieldDefNum)),
  );
  // One number twice would write one field over another.
  return lacking.length + (numbers.length - there.size);
}

/**
 * After a save. New fields have numbers now, in the order in which they were sent, and get them in every step, so that undoing never makes one
 * twice. Their keys stay: what was chosen is still chosen.
 */
export function afterSave(steps: Steps, sent: Draft, before: Whole, answer: Whole): Steps {
  const old = new Set(before.Fields.map(({ SheetFieldDefNum }) => SheetFieldDefNum));
  const fresh = answer.Fields.flatMap(({ SheetFieldDefNum }) =>
    SheetFieldDefNum === undefined || old.has(SheetFieldDefNum) ? [] : [SheetFieldDefNum],
  ).sort((one, other) => one - other);
  const made = sent.items.filter(({ field }) => !old.has(field.SheetFieldDefNum));
  const numbers = new Map(made.map(({ key }, at) => [key, fresh[at]]));
  const SheetDefNum = answer.SheetDef.SheetDefNum ?? null;
  const renewed = ({ def, items }: Draft): Draft => ({
    def,
    items: items.map((item) => {
      const SheetFieldDefNum = numbers.get(item.key);
      if (SheetFieldDefNum === undefined) return item;
      return { key: item.key, field: { ...item.field, SheetFieldDefNum, SheetDefNum } };
    }),
  });
  // One that was taken away while the save was on its way has a number too.
  const gone = [...numbers].flatMap(([key, number]) => (steps.removed.has(key) ? [keyOf(number)] : []));
  // What was typed while the save was on its way stays.
  const now = steps.now === sent ? withKeys(draftOf(answer), renewed(sent)) : renewed(steps.now);
  return {
    past: steps.past.map(renewed),
    now,
    future: steps.future.map(renewed),
    removed: new Set([...steps.removed, ...gone]),
    last: null,
  };
}

/** What the server says, with the keys and in the order in which one works with it. */
function withKeys({ def, items }: Draft, mine: Draft): Draft {
  const own = new Map(mine.items.map(({ key, field }, at) => [field.SheetFieldDefNum, { key, at }]));
  const placeOf = ({ field }: Item) => own.get(field.SheetFieldDefNum)?.at ?? Number.MAX_SAFE_INTEGER;
  return {
    def,
    items: [...items]
      .sort((one, other) => placeOf(one) - placeOf(other))
      .map(({ key, field }) => ({ key: own.get(field.SheetFieldDefNum)?.key ?? key, field })),
  };
}

// ---- Two people -----------------------------------------------------------------------------------------------------------------------

/** What both have changed, each in another way. Mine stands in the draft until somebody chooses. */
export type Clash =
  | { id: string; of: "property"; name: keyof Def; mine: unknown; theirs: unknown }
  /** `null`: taken away. */
  | { id: string; of: "field"; was: FieldDef; mine: FieldDef | null; theirs: FieldDef | null };

/** What only the other one has changed is taken over, what only I have changed stays, field by field. */
export function together(base: Whole, mine: Draft, theirs: Whole): { draft: Draft; clashes: readonly Clash[] } {
  const clashes: Clash[] = [];
  const own = withoutOwn(changesOf(base.SheetDef, mine.def));
  const others = changesOf(base.SheetDef, theirs.SheetDef);
  for (const name of Object.keys(own) as (keyof Def)[])
    if (name in others && !isSame(own[name], others[name]))
      clashes.push({ id: name, of: "property", name, mine: mine.def[name], theirs: theirs.SheetDef[name] });
  const before = new Map(base.Fields.map((field) => [field.SheetFieldDefNum, field]));
  const left = new Map(theirs.Fields.map((field) => [field.SheetFieldDefNum, field]));
  const items: Item[] = [];
  for (const item of mine.items) {
    const { key, field } = item;
    const was = before.get(field.SheetFieldDefNum);
    const other = left.get(field.SheetFieldDefNum);
    left.delete(field.SheetFieldDefNum);
    // New, by me.
    if (!was) items.push(item);
    // Unchanged by me: as it is there, or gone with it.
    else if (isSameRecord(field, was)) items.push(...(other ? [{ key, field: other }] : []));
    else if (other && (isSameRecord(other, was) || isSameRecord(other, field))) items.push(item);
    else {
      // Gone there, it can only be made anew.
      items.push(other ? item : { key, field: withoutNumbers(field) });
      clashes.push({ id: key, of: "field", was, mine: field, theirs: other ?? null });
    }
  }
  for (const other of left.values()) {
    const was = before.get(other.SheetFieldDefNum);
    const key = keyOf(other.SheetFieldDefNum);
    // New there; or taken away by me, and unchanged there since.
    if (!was) items.push({ key, field: other });
    else if (!isSameRecord(other, was)) clashes.push({ id: key, of: "field", was, mine: null, theirs: other });
  }
  return { draft: { def: { ...theirs.SheetDef, ...own }, items }, clashes };
}

/** The same for every step, so that undoing never takes back what the other one did. */
export function stepsTogether(base: Whole, steps: Steps, theirs: Whole): { steps: Steps; clashes: readonly Clash[] } {
  const { draft, clashes } = together(base, steps.now, theirs);
  const renewed = (one: Draft) => together(base, one, theirs).draft;
  return {
    steps: { ...steps, past: steps.past.map(renewed), now: draft, future: steps.future.map(renewed), last: null },
    clashes,
  };
}

/** Somebody has chosen the other one's. */
export function withTheirs(steps: Steps, clash: Clash): Steps {
  const { def, items } = steps.now;
  if (clash.of === "property") return step(steps, { def: { ...def, [clash.name]: clash.theirs }, items });
  const { id, theirs } = clash;
  if (!theirs) return step(steps, { def, items: items.filter(({ key }) => key !== id) }, { deletes: [id] });
  const chosen = { key: id, field: theirs };
  const isThere = items.some(({ key }) => key === id);
  return step(steps, {
    def,
    items: isThere ? items.map((one) => (one.key === id ? chosen : one)) : [...items, chosen],
  });
}
