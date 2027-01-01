// SPDX-License-Identifier: AGPL-3.0-or-later
// The form as a patient gets it, drawn by the page for filling itself. One works on its fields as a whole, or tries it out.
import { type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useToday } from "../../../../ui/dates";
import { Mark } from "../../../../ui/Mark";
import fill from "../EForm.module.css";
import { FormFields } from "../FormFields";
import type { Family } from "../family";
import { type Field, hiddenIn, nameOf, pagesOf, widthsOf } from "../rules";
import { hangingOn, parentsOf, type Mark as Said, spokenOf, whenText } from "./conditions";
import styles from "./Editor.module.css";
import { fieldOf } from "./layout";
import { mayShare, type Side, sheetsOf } from "./order";
import type { DeskWork } from "./useDesk";

/** Made up, as the form is about nobody here. */
const somebody: Family = { people: [{ PatNum: 1, name: "Somebody of the family" }], insurances: [] };
const nothing = () => {};
const prefix = "layout";

const Box = ({ field }: { field: Field }) => (
  <div className={styles.box}>
    <span>{`${nameOf(field)}${field.IsRequired ? " *" : ""}`}</span>
  </div>
);

interface Props {
  desk: DeskWork;
  language: string;
  /** In rem; the form is no wider than its own width. */
  width: number;
  marks: readonly Said[];
}

/** The nearest edge of a field: beside it near its left and right, else above or below. */
function sideAt(box: DOMRect, x: number, y: number): readonly Side[] {
  const part = (x - box.left) / (box.width || 1);
  const upright: Side = y < box.top + box.height / 2 ? "above" : "below";
  return part < 0.2 ? ["left", upright] : part > 0.8 ? ["right", upright] : [upright];
}

export function Canvas({ desk, language, width, marks }: Props) {
  const { items, keys, chosen } = desk;
  const list = useRef<HTMLDivElement>(null);
  const fields = useMemo(() => new Map(items.map((item) => [item.key, fieldOf(item, language)])), [items, language]);
  const widths = useMemo(() => widthsOf([...fields.values()]), [fields]);
  const sheets = sheetsOf(items);
  const first = chosen[0]?.key ?? items[0]?.key;
  /** Both ends of a condition are seen when one of them is chosen. */
  const tied = new Set(
    chosen.flatMap((one) => [...hangingOn(one, items), ...parentsOf(one, items)]).map(({ key }) => key),
  );
  const wrong = new Set(marks.map(({ key }) => key));

  // ---- Dragging ----
  const begun = useRef<{ key: string; x: number; y: number; isMoving: boolean } | null>(null);
  const [target, setTarget] = useState<{ key: string; side: Side } | null>(null);
  const placeAt = (event: PointerEvent): typeof target => {
    const at = document.elementsFromPoint(event.clientX, event.clientY).find((one) => one.closest("[data-key]"));
    const found = at?.closest<HTMLElement>("[data-key]");
    const key = found?.dataset.key;
    if (!found || !key || !list.current?.contains(found)) return null;
    const side = sideAt(found.getBoundingClientRect(), event.clientX, event.clientY).find((one) =>
      desk.mayDrop(key, one),
    );
    return side ? { key, side } : null;
  };
  const onPointerMove = (event: PointerEvent) => {
    const from = begun.current;
    if (!from) return;
    if (!from.isMoving) {
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) < 6) return;
      from.isMoving = true;
      if (!keys.has(from.key)) desk.pick(from.key);
      list.current?.setPointerCapture?.(event.pointerId);
    }
    setTarget(placeAt(event));
  };
  const end = (isDone: boolean) => {
    if (isDone && begun.current?.isMoving && target) desk.drop(target.key, target.side);
    setTarget(null);
    // The click that comes after it is for nobody.
    const was = begun.current;
    if (was?.isMoving) setTimeout(() => (begun.current = null));
    else begun.current = null;
  };

  // ---- Its width ----
  const edge = useRef<{ key: string; from: number; letter: number; row: number; isAlone: boolean } | null>(null);
  const beginWidth = (event: PointerEvent<HTMLElement>, key: string) => {
    if (event.button !== 0) return;
    const box = event.currentTarget.closest<HTMLElement>("[data-key]");
    const row = box?.parentElement;
    if (!box || !row) return;
    // The field itself isn't dragged then.
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    edge.current = {
      key,
      from: box.getBoundingClientRect().left,
      letter: Number.parseFloat(getComputedStyle(box).fontSize) || 16,
      row: row.getBoundingClientRect().width,
      isAlone: row.childElementCount === 1,
    };
    desk.beginWidth();
  };
  const pullWidth = (event: PointerEvent) => {
    const now = edge.current;
    if (now) desk.setWidth(now.key, { ...now, width: event.clientX - now.from });
  };

  // The keyboard goes where one chooses.
  const [goTo, setGoTo] = useState<string | null>(null);
  useEffect(() => {
    if (goTo === null) return;
    setGoTo(null);
    document.getElementById(`${prefix}-${goTo}`)?.focus();
  }, [goTo]);

  const option = (key: string, name: string) => ({
    id: `${prefix}-${key}`,
    role: "option",
    "aria-label": name,
    "aria-selected": keys.has(key),
    "data-key": key,
    "data-drop": target?.key === key ? target.side : undefined,
    tabIndex: key === first ? 0 : -1,
    onClick: (event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
      if (begun.current?.isMoving) return;
      desk.pick(key, { adds: event.ctrlKey || event.metaKey, spans: event.shiftKey });
    },
    onKeyDown: (event: React.KeyboardEvent) => {
      const next = desk.onKey(event, key);
      if (next) setGoTo(next);
    },
    onPointerDown: (event: PointerEvent) => {
      if (event.button === 0) begun.current = { key, x: event.clientX, y: event.clientY, isMoving: false };
    },
  });
  const frameOf = (field: Field) => {
    const item = items.find(({ key }) => key === field.key);
    if (!item) return { frame: {} };
    const when = whenText(item, items);
    const state = [
      styles.item,
      keys.has(field.key) && styles.chosen,
      tied.has(field.key) && styles.tied,
      wrong.has(field.key) && styles.wrong,
    ];
    return {
      frame: {
        ...option(field.key, [spokenOf(item), when, wrong.has(field.key) && "Look at this"].filter(Boolean).join(". ")),
        className: state.filter(Boolean).join(" "),
      },
      note: (
        <>
          {when && <p className={styles.when}>{when}</p>}
          {desk.mayWiden && keys.size === 1 && keys.has(field.key) && mayShare(item) && (
            <span
              className={styles.edge}
              title="Width"
              aria-hidden="true"
              onPointerDown={(event) => beginWidth(event, field.key)}
              onPointerMove={pullWidth}
              onPointerUp={() => (edge.current = null)}
              onPointerCancel={() => (edge.current = null)}
              // It is no choosing of the field.
              onClick={(event) => event.stopPropagation()}
            />
          )}
        </>
      ),
    };
  };
  const shared = {
    widths,
    answers: new Map<string, string>(),
    faults: new Map<string, string>(),
    family: somebody,
    isLocked: false,
    isInHand: false,
    prefix,
    box: (field: Field) => <Box field={field} />,
    hasNoMedication: false,
    onNoMedication: nothing,
    onAnswer: nothing,
    onWrong: nothing,
  };
  return (
    <div
      ref={list}
      role="listbox"
      aria-multiselectable="true"
      aria-label="Fields of the form"
      className={`${fill.sheet} ${styles.form}`}
      style={{ maxWidth: `${width}rem` }}
      onPointerMove={onPointerMove}
      onPointerUp={() => end(true)}
      onPointerCancel={() => end(false)}
    >
      {sheets.map(({ start, rows }, at) => (
        // biome-ignore lint/a11y/useSemanticElements: in a list to choose from, a group is this and no fieldset
        <div key={start?.key ?? "first"} role="group" aria-label={`Page ${at + 1}`} className={styles.page}>
          {start && (
            <div
              {...option(start.key, `Page break: page ${at + 1} begins here`)}
              className={`${styles.break} ${keys.has(start.key) ? styles.chosen : ""}`}
            >
              {`Page ${at + 1}`}
            </div>
          )}
          <FormFields
            {...shared}
            page={{
              number: at + 1,
              rows: rows.map((row) => row.flatMap(({ key }) => fields.get(key) ?? [])),
            }}
            frameOf={frameOf}
          />
        </div>
      ))}
    </div>
  );
}

/** As a patient has it. What is typed there is nobody's, stays nowhere, and is gone with the switch. */
export function Trial({ desk, language, width, isMinor }: Omit<Props, "marks"> & { isMinor: boolean }): ReactNode {
  const today = useToday();
  const [answers, setAnswers] = useState<ReadonlyMap<string, string>>(new Map());
  const [hasNoMedication, setNoMedication] = useState(false);
  const fields = useMemo(() => desk.items.map((item) => fieldOf(item, language)), [desk.items, language]);
  const hidden = hiddenIn(fields, answers, { isMinor, day: today });
  const pages = pagesOf(fields, hidden);
  return (
    <section
      aria-label="The form, to try out"
      // What one answers is what stands beside it: its condition can be changed there, and counts here at once.
      onFocus={({ target }) => {
        const key = target.closest('[id^="trial-"]')?.id.slice("trial-".length);
        if (key && !desk.keys.has(key)) desk.pick(key);
      }}
      className={`${fill.sheet} ${styles.form}`}
      style={{ maxWidth: `${width}rem` }}
    >
      {hidden.size > 0 && (
        <div className={styles.hidden}>
          <Mark>{hidden.size === 1 ? "1 field is hidden now" : `${hidden.size} fields are hidden now`}</Mark>
        </div>
      )}
      {pages.map((page) => (
        <div key={page.number} className={styles.page}>
          {pages.length > 1 && <h3 className={styles.break}>{`Page ${page.number}`}</h3>}
          <FormFields
            page={page}
            widths={widthsOf(fields)}
            answers={answers}
            faults={new Map()}
            family={somebody}
            isLocked={false}
            isInHand
            prefix="trial"
            box={(field) => <Box field={field} />}
            hasNoMedication={hasNoMedication}
            onNoMedication={setNoMedication}
            onAnswer={(key, answer) => setAnswers((was) => new Map(was).set(key, answer))}
            onWrong={nothing}
          />
        </div>
      ))}
    </section>
  );
}
