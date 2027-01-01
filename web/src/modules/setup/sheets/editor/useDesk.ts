// SPDX-License-Identifier: AGPL-3.0-or-later
// What one does with the fields of a layout: choosing, moving, sizing, lining up, copying, deleting, adding, by mouse and by keyboard alike.
import { type KeyboardEvent, useMemo, useRef, useState } from "react";
import { useAsk } from "../../../../ui/Dialog";
import type { Draft, FieldDef } from "./draft";
import { grownBy } from "./growth";
import { newField } from "./offered";
import { pageSize, roomOf } from "./pages";
import { growthOf, placedOf } from "./placed";
import {
  alsoInOthers,
  type Desk,
  type Handle,
  inReadingOrder,
  isMovable,
  type Lining,
  linedUp,
  moved,
  pasted,
  sized,
  withChange,
  withMatches,
  without,
  withSizeOf,
} from "./places";
import { fieldName } from "./rules";
import type { LayoutWork } from "./useLayout";

/** Copies, also from one layout to another. Fields of layouts are about nobody. */
let copies: { fields: readonly FieldDef[]; times: number } = { fields: [], times: 0 };
/** Each paste goes so much further. */
const further = 10;
const byKey = { small: 1, large: 10 };
const arrows: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function useDesk(work: LayoutWork, language: string, readOnly: boolean) {
  const { draft, change } = work;
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [alsoOthers, setAlsoOthers] = useState(true);
  const [isPlacing, setPlacing] = useState<FieldDef | null>(null);
  const [grid, setGrid] = useState(0);
  const [hasCopies, setHasCopies] = useState(copies.fields.length > 0);
  /** For those who hear the page, and for what was refused. */
  const [told, tell] = useState("");
  const paper = useRef<SVGSVGElement>(null);
  const desk: Desk = useMemo(() => ({ width: pageSize(draft.def).width, height: roomOf(draft.def) }), [draft.def]);
  const shown = useMemo(
    () => inReadingOrder(draft.items.filter(({ field }) => (field.Language ?? "") === language)),
    [draft.items, language],
  );
  // What has been undone or deleted meanwhile, or is of another language, isn't chosen any more.
  const keys = useMemo(
    () => new Set(shown.filter(({ key }) => chosen.has(key)).map(({ key }) => key)),
    [shown, chosen],
  );
  const own = shown.filter(({ key }) => keys.has(key));
  const alone = own.length === 1 ? own[0]?.key : undefined;
  const grown = useMemo(() => {
    if (!alone) return null;
    const fields = shown.map((item) => placedOf(draft.def, item, growthOf(item.field)));
    return grownBy(fields, alone, desk.width, desk.height);
  }, [alone, shown, draft.def, desk]);

  /** With the same fields of the other languages, if one wants it so. */
  const all = (now: Draft, some: ReadonlySet<string>) => (alsoOthers ? withMatches(now, some) : some);
  const also = all(draft, keys).size - keys.size;
  const said = (text: string) => tell(also > 0 ? `${text}, and ${also} in other languages` : text);
  const placeText = (now: Draft, some: ReadonlySet<string>) => {
    const [first, ...others] = now.items.filter(({ key }) => some.has(key));
    if (!first) return "";
    const { XPos = 0, YPos = 0, Width = 0, Height = 0 } = first.field;
    return others.length > 0
      ? `${others.length + 1} fields, the first ${XPos} across, ${YPos} down`
      : `${fieldName(first.field)}: ${XPos} across, ${YPos} down, ${Width} wide, ${Height} high`;
  };
  const act = (to: (now: Draft, some: ReadonlySet<string>) => Draft, typing?: string) => {
    if (readOnly || keys.size === 0) return;
    change((now) => to(now, all(now, keys)), typing ? { typing: `${typing} ${[...keys].join()}` } : {});
  };
  /** And says where it stands now. */
  const actAloud: typeof act = (to, typing) => {
    act(to, typing);
    if (!readOnly && keys.size > 0) said(placeText(to(draft, all(draft, keys)), keys));
  };

  const choose = (next: ReadonlySet<string>) => {
    setChosen(next);
    tell("");
  };
  const toggle = (key: string) => {
    const next = new Set(keys);
    if (!next.delete(key)) next.add(key);
    choose(next);
  };
  const move = (dx: number, dy: number, typing?: string) =>
    actAloud((now, some) => moved(now, some, desk, dx, dy), typing);
  const copy = () => {
    if (own.length === 0) return;
    copies = { fields: own.map(({ field }) => field), times: 0 };
    setHasCopies(true);
    tell(own.length === 1 ? "1 field copied" : `${own.length} fields copied`);
  };
  const add = (from: Draft, fields: readonly FieldDef[], by: readonly [number, number]) => {
    const { draft: next, keys: fresh } = pasted(from, fields, language, desk, by);
    change(() => next);
    setChosen(fresh);
    tell(placeText(next, fresh));
    // The arrows move it next.
    const [first] = fresh;
    setTimeout(() => paper.current?.querySelector<SVGElement>(`[data-key="${first}"]`)?.focus({ preventScroll: true }));
  };
  const paste = () => {
    if (readOnly || copies.fields.length === 0) return;
    copies = { ...copies, times: copies.times + 1 };
    add(draft, copies.fields, [copies.times * further, copies.times * further]);
  };
  const remove = () => {
    if (readOnly || keys.size === 0) return;
    const gone = all(draft, keys);
    change((now) => without(now, gone), { deletes: [...gone] });
    said(own.length === 1 ? "1 field deleted" : `${own.length} fields deleted`);
    setChosen(new Set());
    // What had the keyboard is gone.
    paper.current?.focus();
  };
  const cut = () => {
    copy();
    remove();
  };
  const lineUp = (how: Lining) => {
    if (readOnly) return;
    // By those that show: one that stands in two languages would count twice.
    const answer = linedUp(draft, keys, how);
    if ("why" in answer) tell(answer.why);
    else {
      change(() => (alsoOthers ? alsoInOthers(draft, answer.draft, keys) : answer.draft));
      said("Lined up");
    }
  };
  const ask = useAsk();
  const place = async (x: number, y: number) => {
    if (!isPlacing) return;
    setPlacing(null);
    const { FieldType, FieldName } = isPlacing;
    // Twice can be wanted, as on both copies of a slip.
    const isThere =
      FieldName && shown.some(({ field }) => field.FieldType === FieldType && field.FieldName === FieldName);
    const text = `${FieldName} stands on this layout already.`;
    if (isThere && !(await ask({ title: "Add it once more?", text, yes: "Add it" }))) return;
    add(draft, [isPlacing], [x, y]);
  };
  /** Where one looks right now. */
  const placeInView = () => {
    const box = paper.current?.getBoundingClientRect();
    if (!box || box.width === 0) return void place(desk.width / 2, 100);
    const by = desk.width / box.width;
    const [top, foot] = [Math.max(0, box.top), Math.min(window.innerHeight, box.bottom)];
    void place(desk.width / 2 - (isPlacing?.Width ?? 0) / 2, Math.max(0, ((top + foot) / 2 - box.top) * by));
  };

  const onKey = (event: KeyboardEvent, key: string | null) => {
    const isControl = event.ctrlKey || event.metaKey;
    const arrow = arrows[event.key];
    const run = (): boolean => {
      if (event.key === "Escape") {
        if (isPlacing) setPlacing(null);
        else if (keys.size > 0) choose(new Set());
        else return false;
        return true;
      }
      if (isControl) {
        const everything = () => choose(new Set(shown.filter(({ field }) => isMovable(field)).map((one) => one.key)));
        const does = { a: everything, c: copy, x: cut, v: paste }[event.key.toLowerCase()];
        if (event.key === " " && key) toggle(key);
        else if (does) does();
        else return false;
        return true;
      }
      if (key && (event.key === " " || event.key === "Enter")) {
        choose(new Set([key]));
        // To what one can set of it.
        if (event.key === "Enter")
          setTimeout(() =>
            document.querySelector<HTMLElement>("[data-field-card] :is(textarea, select, input)")?.focus(),
          );
        return true;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (keys.size === 0) return false;
        remove();
        return true;
      }
      if (!arrow) return false;
      // The one that has the keyboard is meant, where it isn't among those chosen.
      if (key && !keys.has(key)) {
        choose(new Set([key]));
        return true;
      }
      const by = event.shiftKey ? byKey.large : byKey.small;
      const [dx, dy] = [arrow[0] * by, arrow[1] * by];
      if (event.altKey) actAloud((now, some) => sized(now, some, dx, dy, desk), "size");
      else move(dx, dy, "move");
      return true;
    };
    if (!run()) return;
    event.preventDefault();
    event.stopPropagation();
  };

  return {
    paper,
    desk,
    shown,
    keys,
    own,
    grown,
    grid,
    setGrid,
    told,
    also,
    alsoOthers,
    setAlsoOthers,
    isPlacing,
    hasCopies,
    choose,
    toggle,
    move,
    copy,
    cut,
    paste,
    remove,
    lineUp,
    place: (x: number, y: number) => void place(x, y),
    placeInView,
    stopPlacing: () => setPlacing(null),
    startPlacing: (type: NonNullable<FieldDef["FieldType"]>, FieldName?: string) =>
      setPlacing(newField(draft.def, type, FieldName)),
    size: (handle: Handle, dx: number, dy: number) =>
      actAloud((now, some) => [...some].reduce((next, one) => withSizeOf(next, one, handle, dx, dy, desk), now)),
    /** What one sets of all that are chosen. `typing`: what belongs to one step. */
    set: (to: Partial<FieldDef>, typing?: string) => {
      act((now, some) => withChange(now, some, to), typing);
      // What was said of its place before isn't so any more.
      tell("");
    },
    onKey,
  };
}
export type DeskWork = ReturnType<typeof useDesk>;
