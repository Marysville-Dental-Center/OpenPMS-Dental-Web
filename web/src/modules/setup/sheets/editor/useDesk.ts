// SPDX-License-Identifier: AGPL-3.0-or-later
// What one does with the fields of a layout: choosing, moving, sizing, lining up, copying, deleting, adding, by mouse and by keyboard alike.
import { type KeyboardEvent, useMemo, useRef, useState } from "react";
import { useAsk } from "../../../../ui/Dialog";
import { languagesOf } from "../sheets";
import type { Draft, FieldDef } from "./draft";
import {
  alsoOfGroup,
  hasTabOrder,
  isAutoNote,
  joinedGroup,
  matesOf,
  own as ownName,
  withoutTabOrder,
  withTabPlace,
} from "./forms";
import { grownBy } from "./growth";
import { type New, newField, newHeader } from "./offered";
import { alsoOrdered, entriesOf } from "./onPhone";
import { pageSize, roomOf } from "./pages";
import { growthOf, placedOf } from "./placed";
import {
  alsoInOthers,
  around,
  boxOf,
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
import { alsoAdded, withLanguage } from "./translated";
import type { LayoutWork } from "./useLayout";

/** Copies, also from one layout to another. Fields of layouts are about nobody. */
let copies: { fields: readonly FieldDef[]; times: number } = { fields: [], times: 0 };
type FieldKind = FieldDef["FieldType"];
/** Each paste goes so much further. */
const further = 10;
const byKey = { small: 1, large: 10 };
const arrows: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** What makes another group of a box. */
const ofGroup = ["FieldName", "RadioButtonGroup", "RadioButtonValue"] as const;
/** Boxes that belong together have some things alike. One that joins them takes these over; what is set of one of them is set of all. */
function withGroups(draft: Draft, keys: ReadonlySet<string>, to: Partial<FieldDef>): Draft {
  if (!ofGroup.some((name) => name in to)) return alsoOfGroup(draft, keys, to);
  return {
    ...draft,
    items: draft.items.map((item) => (keys.has(item.key) ? { ...item, field: joinedGroup(draft, item.field) } : item)),
  };
}

/** Words of one language: what one sets of them in the usual one doesn't go along into the others. */
const ofLanguage = ["UiLabelMobile", "UiLabelMobileRadioButton"] as const;
const withoutWords = (to: Partial<FieldDef>): Partial<FieldDef> =>
  Object.fromEntries(Object.entries(to).filter(([name]) => !(ofLanguage as readonly string[]).includes(name)));

/** `isPhone`: one works on the list of a phone, and not on the paper. */
export function useDesk(work: LayoutWork, language: string, readOnly: boolean, isPhone = false) {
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
  /** Kinds of fields that one doesn't want to see for a while. Nothing of the layout changes by it. */
  const [hidden, setHidden] = useState<ReadonlySet<FieldKind>>(new Set());
  const there = useMemo(
    () =>
      isPhone
        ? entriesOf(draft, language).flatMap(({ items }) => items)
        : inReadingOrder(
            draft.items.filter(
              ({ field }) => (field.Language ?? "") === language && field.FieldType !== "MobileHeader",
            ),
          ),
    [draft, language, isPhone],
  );
  const shown = useMemo(
    () => (isPhone || hidden.size === 0 ? there : there.filter(({ field }) => !hidden.has(field.FieldType))),
    [there, hidden, isPhone],
  );
  // What has been undone or deleted meanwhile, or is of another language, isn't chosen any more.
  const keys = useMemo(
    () => new Set(shown.filter(({ key }) => chosen.has(key)).map(({ key }) => key)),
    [shown, chosen],
  );
  const own = shown.filter(({ key }) => keys.has(key));
  const alone = own.length === 1 ? own[0]?.key : undefined;
  /** The boxes that belong to the chosen one. */
  const mates = useMemo(() => {
    const field = draft.items.find(({ key }) => key === alone)?.field;
    const all = field ? matesOf(draft, field) : [];
    return new Set(all.map(({ key }) => key).filter((key) => key !== alone));
  }, [alone, draft]);
  const grown = useMemo(() => {
    if (!alone) return null;
    const fields = there.map((item) => placedOf(draft.def, item, growthOf(item.field)));
    return grownBy(fields, alone, desk.width, desk.height);
  }, [alone, there, draft.def, desk]);

  /** With the same fields of the other languages, if one wants it so. Only from the usual language: what one translates is meant for that language alone. */
  const goesAlong = alsoOthers && language === "";
  const all = (now: Draft, some: ReadonlySet<string>) => (goesAlong ? withMatches(now, some) : some);
  const languages = languagesOf(draft.items.map(({ field }) => field));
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

  const show = (kinds: readonly FieldKind[]) =>
    setHidden((now) =>
      kinds.some((one) => now.has(one)) ? new Set([...now].filter((one) => !kinds.includes(one))) : now,
    );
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
    // What one adds is to be seen.
    show(fields.map(({ FieldType }) => FieldType));
    const others = goesAlong ? languages : [];
    change(() => (others.length > 0 ? alsoAdded(next, fresh, others) : next));
    setChosen(fresh);
    tell(
      `${placeText(next, fresh)}${others.length > 0 ? `, and in ${others.length} other ${others.length === 1 ? "language" : "languages"}` : ""}`,
    );
    // The arrows move it next.
    const [first] = fresh;
    setTimeout(() => paper.current?.querySelector<SVGElement>(`[data-key="${first}"]`)?.focus({ preventScroll: true }));
  };
  const paste = () => {
    if (readOnly || copies.fields.length === 0) return;
    copies = { ...copies, times: copies.times + 1 };
    add(draft, copies.fields, [copies.times * further, copies.times * further]);
  };
  /** What was copied goes where one clicks with Alt, again and again. */
  const stamp = (x: number, y: number) => {
    if (readOnly || copies.fields.length === 0) return;
    const { left, top } = around(copies.fields.map(boxOf));
    add(draft, copies.fields, [Math.round(x - left), Math.round(y - top)]);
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
      change(() => (goesAlong ? alsoInOthers(draft, answer.draft, keys) : answer.draft));
      said("Lined up");
    }
  };
  const ask = useAsk();
  const place = async (x: number, y: number) => {
    if (!isPlacing) return;
    setPlacing(null);
    const { FieldType, FieldName, RadioButtonValue } = isPlacing;
    const isOneOfMany = FieldName === ownName || isAutoNote(isPlacing) || FieldName?.endsWith(":");
    // Twice can be wanted, as on both copies of a slip.
    const isThere =
      FieldName &&
      !isOneOfMany &&
      there.some(
        ({ field }) =>
          field.FieldType === FieldType &&
          field.FieldName === FieldName &&
          (field.RadioButtonValue ?? "") === (RadioButtonValue ?? ""),
      );
    const text = `${[FieldName, RadioButtonValue].filter(Boolean).join(": ")} stands on this layout already.`;
    if (isThere && !(await ask({ title: "Add it once more?", text, yes: "Add it" }))) return;
    add(draft, [joinedGroup(draft, { ...isPlacing, Language: language })], [x, y]);
  };
  /** Where one looks right now. */
  const placeInView = () => {
    const box = paper.current?.getBoundingClientRect();
    if (!box || box.width === 0) return void place(desk.width / 2, 100);
    const by = desk.width / box.width;
    const [top, foot] = [Math.max(0, box.top), Math.min(window.innerHeight, box.bottom)];
    void place(desk.width / 2 - (isPlacing?.Width ?? 0) / 2, Math.max(0, ((top + foot) / 2 - box.top) * by));
  };

  /** The order of the Tab key: which place the next one gets that is clicked. `null`: one works on the fields as ever. */
  const [counting, setCounting] = useState<number | null>(null);
  const stopCounting = () => {
    setCounting(null);
    tell("");
  };
  const count = (key: string) => {
    const item = shown.find((one) => one.key === key);
    if (!item || counting === null || readOnly) return;
    const name = fieldName(item.field);
    if (!hasTabOrder(item.field))
      return tell(`${name}: nothing is typed or chosen there, so it has no place in the order`);
    const same = [...all(draft, new Set([key]))];
    change((now) => same.reduce((next, one) => withTabPlace(next, one, counting), now));
    tell(`${name} is number ${counting}`);
    setCounting(counting + 1);
  };

  const onKey = (event: KeyboardEvent, key: string | null) => {
    const isControl = event.ctrlKey || event.metaKey;
    const arrow = arrows[event.key];
    const run = (): boolean => {
      if (counting !== null) {
        if (event.key === "Escape") stopCounting();
        else if (key && (event.key === " " || event.key === "Enter")) count(key);
        else return false;
        return true;
      }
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
    there,
    hidden,
    setHidden,
    show,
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
    stamp,
    remove,
    lineUp,
    place: (x: number, y: number) => void place(x, y),
    placeInView,
    stopPlacing: () => setPlacing(null),
    startPlacing: ({ type, FieldName, more }: Omit<New, "text">) => {
      stopCounting();
      setPlacing(newField(draft.def, type, FieldName, more));
    },
    /** What one sets of each that is chosen, where it changes others with it. */
    edit: (to: (now: Draft, key: string) => Draft, typing?: string) => {
      act((now, some) => [...some].reduce(to, now), typing);
      tell("");
    },
    mates,
    /** The order on a phone. In the usual language the others follow, if one wants it so. */
    arrange: (to: (now: Draft) => Draft, text: string) => {
      if (readOnly) return;
      const others = goesAlong ? languages : [];
      change((now) => (others.length > 0 ? alsoOrdered(to(now), others) : to(now)));
      tell(others.length > 0 ? `${text}, and so in the other languages` : text);
    },
    addHeader: (words: string) => {
      if (readOnly) return;
      const [header, others] = [newHeader(words, language), goesAlong ? languages : []];
      change((now) => alsoAdded({ ...now, items: [...now.items, header] }, new Set([header.key]), others));
      setChosen(new Set([header.key]));
      tell(`Header ${words}: at the top`);
    },
    removeKeys: (some: readonly string[]) => {
      if (readOnly || some.length === 0) return;
      const gone = new Set(some);
      change((now) => without(now, gone), { deletes: some });
      setChosen(new Set());
      tell(some.length === 1 ? "1 field deleted" : `${some.length} fields deleted`);
    },
    addLanguage: (next: string) => {
      if (readOnly) return;
      change((now) => withLanguage(now, next));
      setChosen(new Set());
    },
    /** Copies at the places that they have in the usual language. */
    addHere: (fields: readonly FieldDef[]) => add(draft, fields, [0, 0]),
    goesAlong,
    counting,
    count,
    startCounting: () => {
      setPlacing(null);
      setChosen(new Set());
      setCounting(1);
      tell("");
    },
    setCounting,
    stopCounting,
    clearCounting: () => {
      change((now) => withoutTabOrder(now, language));
      setCounting(1);
      tell("No field has a place in the order now");
    },
    size: (handle: Handle, dx: number, dy: number) =>
      actAloud((now, some) => [...some].reduce((next, one) => withSizeOf(next, one, handle, dx, dy, desk), now)),
    /** What one sets of all that are chosen. `typing`: what belongs to one step. */
    set: (to: Partial<FieldDef>, typing?: string) => {
      act((now, some) => {
        const others = new Set([...some].filter((key) => !keys.has(key)));
        const own = withGroups(withChange(now, keys, to), keys, to);
        const along = withoutWords(to);
        return others.size === 0 || Object.keys(along).length === 0
          ? own
          : withGroups(withChange(own, others, along), others, along);
      }, typing);
      // What was said of its place before isn't so any more.
      tell("");
    },
    onKey,
  };
}
export type DeskWork = ReturnType<typeof useDesk>;
