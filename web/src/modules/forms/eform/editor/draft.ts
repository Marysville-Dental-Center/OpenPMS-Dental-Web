// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout of an eForm while somebody works on it: its steps, which can be undone, what of it is sent, and how it comes together with what a
// colleague has saved meanwhile. In the ways of the editor of sheets; here the order of the fields counts too. The API deletes each stored field
// that a save doesn't name. So a field goes only when somebody has taken it away, and that is counted before each save.
import type { Operations, Schemas } from "../../../../api/types";

export type Def = Schemas["EFormDef"];
type Stored = Schemas["EFormDefWhole"];
/** Without its place, which is that in the list, and without the number of its layout. */
export type FieldDef = Omit<Stored["Fields"][number], "ItemOrder" | "EFormDefNum">;
export interface Whole {
  def: Def;
  fields: readonly FieldDef[];
}
export type Body = Operations["saveEFormDef"]["Body"];

export const wholeOf = ({ EFormDef, Fields }: Stored): Whole => ({
  def: EFormDef,
  fields: Fields.map(({ ItemOrder: _, EFormDefNum: __, ...field }) => field),
});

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
export const draftOf = ({ def, fields }: Whole): Draft => ({
  def,
  items: fields.map((field) => ({ key: keyOf(field.EFormFieldDefNum), field })),
});

const isSame = (one: unknown, other: unknown) => JSON.stringify(one ?? null) === JSON.stringify(other ?? null);
/** The members that are different now, also those that nobody knows here. */
export function changesOf<One extends object>(before: One, now: One): Partial<One> {
  const names = [...new Set([...Object.keys(before), ...Object.keys(now)])] as (keyof One)[];
  return Object.fromEntries(
    names.filter((name) => !isSame(before[name], now[name])).map((name) => [name, now[name] ?? null]),
  ) as Partial<One>;
}
const isSameRecord = (one: object, other: object) => Object.keys(changesOf(one, other)).length === 0;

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

export const beginning = (now: Draft): Steps => ({ past: [], now, future: [], removed: new Set(), last: null });

const gone = (from: Draft, to: Draft): readonly string[] => {
  const there = new Set(to.items.map(({ key }) => key));
  return from.items.map(({ key }) => key).filter((key) => !there.has(key));
};
/** What is known of these, by both of their keys. */
function bothKeys({ items }: Draft, keys: readonly string[]): readonly string[] {
  const numbers = new Map(items.map(({ key, field }) => [key, field.EFormFieldDefNum]));
  return keys.flatMap((key) => {
    const number = numbers.get(key);
    return number === undefined ? [key] : [key, keyOf(number)];
  });
}

/** What stands there again, as after Undo or a paste, isn't taken away any more: without it nobody may save. */
function stillGone(removed: readonly string[], { items }: Draft): ReadonlySet<string> {
  const there = new Set(items.flatMap(({ key, field }) => [key, keyOf(field.EFormFieldDefNum)]));
  return new Set(removed.filter((key) => !there.has(key)));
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
    removed: stillGone([...steps.removed, ...bothKeys(steps.now, deletes)], now),
    last: typing,
  };
}

const moved = (steps: Steps, now: Draft, past: readonly Draft[], future: readonly Draft[]): Steps => ({
  past,
  now,
  future,
  removed: stillGone([...steps.removed, ...bothKeys(steps.now, gone(steps.now, now))], now),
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

const withoutNumber = ({ EFormFieldDefNum: _, ...field }: FieldDef): FieldDef => field;
/** Without what is the server's own: the number, the day and the revision. */
const withoutOwn = ({ EFormDefNum: _, DateTCreated: __, RevID: ___, ...def }: Partial<Def>): Partial<Def> => def;

/** Of what is stored only what has changed; what is new, whole. `null` as `base`: all of it is new. */
export function bodyOf(base: Whole | null, { def, items }: Draft): Body {
  const stored = new Map((base?.fields ?? []).map((field) => [field.EFormFieldDefNum, field]));
  const own = withoutOwn(base ? changesOf(base.def, def) : def);
  return {
    ...(base && { EFormDefNum: base.def.EFormDefNum ?? null }),
    // The API wants one of them at least, also when only fields have changed. This one is as it is stored.
    EFormDef: Object.keys(own).length > 0 ? own : { Description: def.Description ?? "" },
    Fields: items.map(({ field }) => {
      const before = stored.get(field.EFormFieldDefNum);
      if (!before) return withoutNumber(field);
      return { ...changesOf(before, field), EFormFieldDefNum: field.EFormFieldDefNum ?? null };
    }),
  };
}

export function isUnsaved(base: Whole, { def, items }: Draft): boolean {
  return (
    items.length !== base.fields.length ||
    Object.keys(withoutOwn(changesOf(base.def, def))).length > 0 ||
    // The same ones at the same places.
    items.some(({ field }, at) => {
      const was = base.fields[at];
      return !was || !isSameRecord(was, field);
    })
  );
}

/** Stored questions that this save deletes: what patients have answered there in a form of their own app goes with them. */
export const deletedIn = (base: Whole, { items }: Draft): readonly FieldDef[] => {
  const there = new Set(items.map(({ field }) => field.EFormFieldDefNum));
  return base.fields.filter(
    ({ EFormFieldDefNum, FieldType }) =>
      FieldType !== "PageBreak" && FieldType !== "Label" && !there.has(EFormFieldDefNum),
  );
};

/** How many stored fields this save would delete that nobody has taken away. Then it isn't sent. */
export function lostIn(base: Whole, { now, removed }: Steps): number {
  const numbers = now.items.flatMap(({ field }) => field.EFormFieldDefNum ?? []);
  const there = new Set(numbers);
  const lacking = base.fields.filter(
    ({ EFormFieldDefNum = 0 }) => !there.has(EFormFieldDefNum) && !removed.has(keyOf(EFormFieldDefNum)),
  );
  // One number twice would write one field over another.
  return lacking.length + (numbers.length - there.size);
}

/**
 * After a save. The answer has the fields in the order in which they were sent, so each new one finds its number, and gets it in every step:
 * undoing never makes one twice. Their keys stay: what was chosen is still chosen.
 */
export function afterSave(steps: Steps, sent: Draft, answer: Whole): Steps {
  const numbers = new Map(
    sent.items.flatMap(({ key, field }, at) => {
      const number = answer.fields[at]?.EFormFieldDefNum;
      return field.EFormFieldDefNum === undefined && number !== undefined ? [[key, number] as const] : [];
    }),
  );
  const renewed = ({ def, items }: Draft): Draft => ({
    def,
    items: items.map((item) => {
      const EFormFieldDefNum = numbers.get(item.key);
      return EFormFieldDefNum === undefined ? item : { key: item.key, field: { ...item.field, EFormFieldDefNum } };
    }),
  });
  // One that was taken away while the save was on its way has a number too.
  const away = [...numbers].flatMap(([key, number]) => (steps.removed.has(key) ? [keyOf(number)] : []));
  const stored: Draft = {
    def: answer.def,
    items: answer.fields.map((field, at) => ({ key: sent.items[at]?.key ?? keyOf(field.EFormFieldDefNum), field })),
  };
  return {
    past: steps.past.map(renewed),
    // What was typed while the save was on its way stays.
    now: steps.now === sent ? stored : renewed(steps.now),
    future: steps.future.map(renewed),
    removed: new Set([...steps.removed, ...away]),
    last: null,
  };
}

// ---- Two people -----------------------------------------------------------------------------------------------------------------------

/** What both have changed, each in another way. Mine stands in the draft until somebody chooses; of two orders theirs does. */
export type Clash =
  | { id: string; of: "property"; name: keyof Def; mine: unknown; theirs: unknown }
  /** `null`: taken away. */
  | { id: string; of: "field"; was: FieldDef; mine: FieldDef | null; theirs: FieldDef | null }
  /** The keys as I had them. */
  | { id: string; of: "order"; mine: readonly string[] };

/** One order out of two: that of `first`, and what is only in `second` behind the one that it stands behind there. */
function woven(first: readonly string[], second: readonly string[]): readonly string[] {
  const all = [...first];
  second.forEach((key, at) => {
    if (all.includes(key)) return;
    const before = second.slice(0, at).findLast((one) => all.includes(one));
    all.splice(before === undefined ? 0 : all.indexOf(before) + 1, 0, key);
  });
  return all;
}
const inOrderOf = (items: readonly Item[], keys: readonly string[]): readonly Item[] => {
  const places = new Map(keys.map((key, at) => [key, at]));
  const placeOf = ({ key }: Item) => places.get(key) ?? Number.MAX_SAFE_INTEGER;
  return items.toSorted((one, other) => placeOf(one) - placeOf(other));
};

/** What only the other one has changed is taken over, what only I have changed stays, field by field. */
export function together(base: Whole, mine: Draft, theirs: Whole): { draft: Draft; clashes: readonly Clash[] } {
  const clashes: Clash[] = [];
  const own = withoutOwn(changesOf(base.def, mine.def));
  const others = changesOf(base.def, theirs.def);
  for (const name of Object.keys(own) as (keyof Def)[])
    if (name in others && !isSame(own[name], others[name]))
      clashes.push({ id: name, of: "property", name, mine: mine.def[name], theirs: theirs.def[name] });

  const before = new Map(base.fields.map((field) => [field.EFormFieldDefNum, field]));
  const left = new Map(theirs.fields.map((field) => [field.EFormFieldDefNum, field]));
  /** By their numbers, the keys with which one works here. */
  const keys = new Map(mine.items.map(({ key, field }) => [field.EFormFieldDefNum, key]));
  const keyFor = (number: number | undefined) => keys.get(number) ?? keyOf(number);
  const items: Item[] = [];
  for (const item of mine.items) {
    const { key, field } = item;
    const was = before.get(field.EFormFieldDefNum);
    const other = left.get(field.EFormFieldDefNum);
    left.delete(field.EFormFieldDefNum);
    // New, by me.
    if (!was) items.push(item);
    // Unchanged by me: as it is there, or gone with it.
    else if (isSameRecord(field, was)) items.push(...(other ? [{ key, field: other }] : []));
    else if (other && (isSameRecord(other, was) || isSameRecord(other, field))) items.push(item);
    else {
      // Gone there, it can only be made anew.
      items.push(other ? item : { key, field: withoutNumber(field) });
      clashes.push({ id: key, of: "field", was, mine: field, theirs: other ?? null });
    }
  }
  for (const other of left.values()) {
    const was = before.get(other.EFormFieldDefNum);
    const key = keyOf(other.EFormFieldDefNum);
    // New there; or taken away by me, and unchanged there since.
    if (!was) items.push({ key, field: other });
    else if (!isSameRecord(other, was)) clashes.push({ id: key, of: "field", was, mine: null, theirs: other });
  }

  const there = new Set(items.map(({ key }) => key));
  const known = (order: readonly string[]) => order.filter((key) => there.has(key));
  const ofMine = known(mine.items.map(({ key }) => key));
  const ofTheirs = known(theirs.fields.map(({ EFormFieldDefNum }) => keyFor(EFormFieldDefNum)));
  // Who has moved something: among those that all three have.
  const common = (order: readonly string[]) => order.filter((key) => ofMine.includes(key) && ofTheirs.includes(key));
  const ofBase = common(base.fields.map(({ EFormFieldDefNum }) => keyFor(EFormFieldDefNum)));
  const inBase = new Set(ofBase);
  const shared = (order: readonly string[]) => common(order).filter((key) => inBase.has(key));
  const haveTheyMoved = !isSame(shared(ofTheirs), ofBase);
  const order = haveTheyMoved ? woven(ofTheirs, ofMine) : woven(ofMine, ofTheirs);
  if (haveTheyMoved && !isSame(shared(ofMine), ofBase) && !isSame(shared(ofMine), shared(ofTheirs)))
    clashes.push({ id: "order", of: "order", mine: woven(ofMine, ofTheirs) });
  return { draft: { def: { ...theirs.def, ...own }, items: inOrderOf(items, order) }, clashes };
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

/** Somebody has chosen what stays. */
export function settled(steps: Steps, clash: Clash, isMine: boolean): Steps {
  const { def, items } = steps.now;
  if (clash.of === "order") return isMine ? step(steps, { def, items: inOrderOf(items, clash.mine) }) : steps;
  if (isMine) return steps;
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
