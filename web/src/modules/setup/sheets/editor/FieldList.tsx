// SPDX-License-Identifier: AGPL-3.0-or-later
// All fields of a language, from top to bottom: for what lies under another one, for pictures that cover the page, and for who has no mouse.
import { type KeyboardEvent, useRef } from "react";
import styles from "./Editor.module.css";
import { fieldName, kindOfField } from "./rules";
import type { DeskWork } from "./useDesk";

export function FieldList({ work }: { work: DeskWork }) {
  const { shown, keys, choose, toggle } = work;
  const list = useRef<HTMLDivElement>(null);
  const from = useRef<number | null>(null);
  const first = Math.max(
    0,
    shown.findIndex(({ key }) => keys.has(key)),
  );
  /** From the one where it began to this one. */
  const span = (at: number) => {
    const start = from.current ?? at;
    const [low, high] = [Math.min(start, at), Math.max(start, at)];
    choose(new Set(shown.slice(low, high + 1).map(({ key }) => key)));
  };
  const onKeyDown = (event: KeyboardEvent, at: number) => {
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: shown.length - 1 }[event.key];
    if (to === undefined || event.altKey || event.ctrlKey) {
      // Delete, copy and the others mean the same as on the paper; the arrows go through the list here.
      if (!event.key.startsWith("Arrow")) work.onKey(event, shown[at]?.key ?? null);
      return;
    }
    event.preventDefault();
    const next = shown[to];
    if (!next) return;
    list.current?.querySelectorAll<HTMLElement>("[role=option]")[to]?.focus();
    if (event.shiftKey) {
      from.current ??= at;
      span(to);
    } else {
      from.current = to;
      choose(new Set([next.key]));
    }
  };
  return (
    <div ref={list} role="listbox" aria-multiselectable="true" aria-label="Fields" className={styles.list}>
      {shown.map(({ key, field }, at) => (
        <div
          key={key}
          role="option"
          aria-selected={keys.has(key)}
          tabIndex={at === first ? 0 : -1}
          onKeyDown={(event) => onKeyDown(event, at)}
          onClick={(event) => {
            if (event.shiftKey) return span(at);
            from.current = at;
            if (event.ctrlKey || event.metaKey) toggle(key);
            else choose(new Set([key]));
          }}
        >
          <span>{fieldName(field)}</span>
          {fieldName(field) !== kindOfField(field.FieldType) && (
            <span className={styles.quiet}>{kindOfField(field.FieldType)}</span>
          )}
        </div>
      ))}
    </div>
  );
}
