// SPDX-License-Identifier: AGPL-3.0-or-later
// What one does with the fields of a layout: choosing, moving, copying, deleting, by mouse and by keyboard alike.
import { type KeyboardEvent, useMemo, useRef, useState } from "react";
import { useChoose } from "../../../../ui/Dialog";
import { ofOthers } from "./begun";
import { hangingOn, parentsOf } from "./conditions";
import type { Draft, FieldDef, Item } from "./draft";
import { kindOf, titleOf } from "./layout";
import { dropped, movedBy, type Side, sheetsOf, type Way, without, withPasted } from "./order";
import { type Pulled, withPulled } from "./question";
import type { LayoutWork } from "./useLayout";

/**
 * Copies, also from one layout to another. Fields of layouts are about nobody. What was cut keeps its number and its key: pasted into the same
 * layout it is the same question, and the answers that patients have begun to give in their own app stay with it.
 */
let copies: { from: number | undefined; items: readonly Item[] } = { from: undefined, items: [] };

const ways: Readonly<Record<string, Way>> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "beside",
  ArrowRight: "apart",
  PageUp: "pageUp",
  PageDown: "pageDown",
};
const counted = (count: number) => (count === 1 ? "1 field" : `${count} fields`);

/** "Page 1, row 3" */
function placeIn(items: readonly Item[], key: string): string {
  const sheets = sheetsOf(items);
  for (const [page, { start, rows }] of sheets.entries()) {
    if (start?.key === key) return `the beginning of page ${page + 1}`;
    const row = rows.findIndex((one) => one.some((item) => item.key === key));
    if (row >= 0) return `page ${page + 1}, row ${row + 1}`;
  }
  return "";
}

export function useDesk({ base, draft, change }: LayoutWork, readOnly: boolean) {
  const { items } = draft;
  const layout = base.def.EFormDefNum;
  const choose = useChoose();
  const [wanted, setWanted] = useState<ReadonlySet<string>>(new Set());
  /** From here one goes on with Shift. */
  const [from, setFrom] = useState<string | null>(null);
  const [hasCopies, setHasCopies] = useState(copies.items.length > 0);
  /** For those who hear the page, and for what can't be done. */
  const [told, tell] = useState("");
  // What has been undone or deleted meanwhile isn't chosen any more.
  const keys = useMemo(
    () => new Set(items.filter(({ key }) => wanted.has(key)).map(({ key }) => key)),
    [items, wanted],
  );
  const chosen = items.filter(({ key }) => keys.has(key));

  const pick = (key: string, { adds = false, spans = false }: { adds?: boolean; spans?: boolean } = {}) => {
    tell("");
    if (spans) {
      const [one, other] = [
        items.findIndex((item) => item.key === (from ?? key)),
        items.findIndex((item) => item.key === key),
      ];
      const [low, high] = [Math.min(one, other), Math.max(one, other)];
      setWanted(new Set(items.slice(Math.max(0, low), high + 1).map((item) => item.key)));
      return;
    }
    setFrom(key);
    if (!adds) return setWanted(new Set([key]));
    const next = new Set(keys);
    if (!next.delete(key)) next.add(key);
    setWanted(next);
  };
  const put = (next: readonly Item[], how: { deletes?: readonly string[] } = {}) =>
    change((now: Draft) => ({ ...now, items: next }), how);
  const settle = (next: readonly Item[]) => {
    put(next);
    const [first] = chosen;
    tell(
      first
        ? `${keys.size > 1 ? `${counted(keys.size)}: the first is` : "It is"} at ${placeIn(next, first.key)} now.`
        : "",
    );
  };

  const move = (way: Way) => {
    if (readOnly) return;
    const answer = movedBy(items, keys, way);
    if ("why" in answer) tell(answer.why);
    else settle(answer.items);
  };
  /** At a field, or why not: where it can't stand, the line doesn't show either. */
  const mayDrop = (at: string, side: Side, what = keys) => dropped(items, what, at, side) !== null;
  const drop = (at: string, side: Side) => {
    const next = dropped(items, keys, at, side);
    if (next) settle(next);
  };

  const copy = () => {
    if (keys.size === 0) return tell("Please select at least 1 field.");
    const others = new Set(items.filter(({ key }) => !keys.has(key)).map(({ key }) => key));
    copies = { from: layout, items: without(items, others) };
    setHasCopies(true);
    tell(`${counted(keys.size)} copied.`);
  };
  const paste = () => {
    if (readOnly) return;
    if (copies.items.length === 0) return tell("Nothing is copied yet.");
    const there = new Set(items.flatMap(({ key, field }) => [key, field.EFormFieldDefNum]));
    const isStored = (number: number | undefined) =>
      number === undefined || base.fields.some((one) => one.EFormFieldDefNum === number);
    const fresh = copies.items.map((item): Item => {
      const { EFormFieldDefNum, ...field } = item.field;
      const isSame =
        copies.from === layout &&
        !there.has(item.key) &&
        !(EFormFieldDefNum !== undefined && there.has(EFormFieldDefNum)) &&
        isStored(EFormFieldDefNum);
      return isSame ? item : { key: crypto.randomUUID(), field };
    });
    put(withPasted(items, keys, fresh));
    setWanted(new Set(fresh.map(({ key }) => key)));
    tell(`${counted(fresh.length)} pasted.`);
  };
  /** Each drag of an edge is one step. */
  const pulls = useRef(0);
  const setWidth = (key: string, pulled: Pulled) =>
    change((now) => ({ ...now, items: withPulled(now.items, key, pulled) }), {
      typing: `width ${key} ${pulls.current}`,
    });
  /** A new one comes behind what is chosen, as a paste does, and is chosen: its label is what one types next. */
  const add = (field: FieldDef, more: readonly FieldDef[] = []) => {
    if (readOnly) return;
    const fresh: Item = { key: crypto.randomUUID(), field };
    const others = more.map((one) => ({ key: crypto.randomUUID(), field: one }));
    const next = withPasted(items, keys, [fresh, ...others]);
    put(next);
    setWanted(new Set([fresh.key]));
    const behind = others.length > 0 ? `, and ${counted(others.length)} behind it` : "";
    tell(`${kindOf(field)} added at ${placeIn(next, fresh.key)}${behind}.`);
  };
  const take = (gone: ReadonlySet<string>, rest = items) => {
    put(without(rest, gone), { deletes: [...gone] });
    // The one that stands there now, so that the keyboard goes on from there.
    const at = items.findIndex(({ key }) => gone.has(key));
    const next =
      items.slice(at).find(({ key }) => !gone.has(key)) ?? items.slice(0, at).findLast(({ key }) => !gone.has(key));
    setWanted(new Set(next ? [next.key] : []));
    tell(`${counted(gone.size)} deleted. Undo brings ${gone.size === 1 ? "it" : "them"} back.`);
  };
  /** Cut for another place: what hangs on it is marked until it stands somewhere again. */
  const cut = () => {
    if (readOnly || keys.size === 0) return tell("Please select at least 1 field.");
    copy();
    take(keys);
  };
  const remove = async () => {
    if (readOnly || keys.size === 0) return;
    /** What would show to everybody without them. */
    const left = new Map<string, Item>();
    const look = (one: Item) => {
      for (const child of hangingOn(one, items))
        if (
          !keys.has(child.key) &&
          !left.has(child.key) &&
          parentsOf(child, items).every(({ key }) => keys.has(key) || left.has(key))
        )
          left.set(child.key, child);
    };
    for (const one of chosen) look(one);
    const direct = [...left.values()];
    if (direct.length === 0) return take(keys);
    const names = direct.slice(0, 5).map((one) => `“${titleOf(one)}”`);
    const more = direct.length > 5 ? ` and ${direct.length - 5} more` : "";
    const answer = await choose({
      title: `${counted(direct.length)} ${direct.length === 1 ? "hangs" : "hang"} on this`,
      text: `By its answer ${direct.length === 1 ? "shows" : "show"}: ${names.join(", ")}${more}. ${ofOthers}`,
      choices: [
        { value: "all", label: "Delete them too" },
        { value: "free", label: "Keep them, and show them always" },
      ],
    });
    if (answer === "all") take(new Set([...keys, ...left.keys()]));
    if (answer === "free")
      take(
        keys,
        items.map((one) =>
          left.has(one.key)
            ? { key: one.key, field: { ...one.field, ConditionalParent: "", ConditionalValue: "" } }
            : one,
        ),
      );
  };

  /** All of the page on which it stands. */
  const pickPage = (key = chosen[0]?.key) => {
    const page = sheetsOf(items).find(
      ({ start, rows }) => start?.key === key || rows.flat().some((one) => one.key === key),
    );
    const all = page?.rows.flat().map((one) => one.key) ?? [];
    setWanted(new Set(all));
    tell(`${counted(all.length)} chosen.`);
  };

  /** On a field of the form. Whether it was for this. */
  const onKey = (event: KeyboardEvent, key: string): string | null => {
    const control = event.ctrlKey || event.metaKey;
    const done = (run: () => void) => {
      event.preventDefault();
      event.stopPropagation();
      run();
      return null;
    };
    const way = ways[event.key];
    if (event.altKey && way) return done(() => move(way));
    if (event.altKey) return null;
    if (control) {
      const letter = event.key.toLowerCase();
      if (letter === "c") return done(copy);
      if (letter === "x") return done(cut);
      if (letter === "v") return done(paste);
      if (letter === "a") {
        return done(() => pickPage(key));
      }
      if (event.key === " ") return done(() => pick(key, { adds: true }));
      return null;
    }
    if (event.key === " ") return done(() => pick(key));
    if (event.key === "Delete") return done(() => void remove());
    if (event.key === "Escape") return done(() => setWanted(new Set()));
    const at = items.findIndex((one) => one.key === key);
    const to = {
      ArrowDown: at + 1,
      ArrowRight: at + 1,
      ArrowUp: at - 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    const next = to === undefined ? undefined : items[to];
    if (to !== undefined) event.preventDefault();
    if (next) pick(next.key, { spans: event.shiftKey });
    // Where the keyboard goes on.
    return next?.key ?? null;
  };

  return {
    items,
    keys,
    chosen,
    told,
    hasCopies,
    pick,
    pickPage: () => pickPage(),
    clear: () => setWanted(new Set()),
    move,
    mayDrop,
    drop,
    copy,
    cut,
    paste,
    add,
    mayWiden: !readOnly,
    beginWidth: () => {
      pulls.current += 1;
    },
    setWidth,
    remove,
    onKey,
  };
}
export type DeskWork = ReturnType<typeof useDesk>;
