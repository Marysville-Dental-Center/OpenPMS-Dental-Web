// SPDX-License-Identifier: AGPL-3.0-or-later
// The text of a formatted e-mail, written as markup, and below it what it becomes (FormEmailEdit, "Email HTML Edit").
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Button } from "../../../../ui/Button";
import { CheckField, Field } from "../../../../ui/Field";
import styles from "../email.module.css";
import { Formatted } from "../formatted/Formatted";
import type { Folder } from "./folder";
import { LinkDialog } from "./LinkDialog";
import { PictureChooser } from "./PictureChooser";
import { TableEditor } from "./TableEditor";
import { cutsTable, newTable, writeTable } from "./table";
import { MarkupFault, tablesIn, toHtml } from "./translate";

export interface HtmlHandle {
  /** Where the cursor is. */
  insert: (text: string) => void;
}

const notHere = "Direct editing of tables is not allowed here. Use the table button or double click to edit.";
const inRaw = "Whole HTML has tags of its own for this.";

function lookOf(text: string, isRaw: boolean, master: string | null): { html: string; fault: string | null } {
  try {
    return { html: isRaw ? text : toHtml(text, master), fault: null };
  } catch (error) {
    if (error instanceof MarkupFault) return { html: "", fault: error.message };
    throw error;
  }
}

export function HtmlField({
  ref,
  value,
  onChange,
  isRaw,
  onRaw,
  master,
  folder,
  fault,
  readOnly,
  onTable,
}: {
  ref: Ref<HtmlHandle>;
  value: string;
  onChange: (text: string) => void;
  /** A whole HTML document, without the master template. */
  isRaw: boolean;
  onRaw: (isRaw: boolean) => void;
  master: string | null;
  folder: Folder;
  fault: string | undefined;
  readOnly: boolean;
  /** A table is open, and what was changed in it isn't in the text yet. */
  onTable: (isOpen: boolean) => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const isOwn = useRef(false);
  const [refused, setRefused] = useState(false);
  const [open, setOpen] = useState<"link" | "picture" | null>(null);
  const [table, setTable] = useState<{ from: number; to: number; text: string; isNew: boolean } | null>(null);
  const [look, setLook] = useState(() => lookOf(value, isRaw, master));

  // What is half written has no look of its own: the one before stays, and why stands beside it.
  useEffect(() => {
    const wait = setTimeout(
      () =>
        setLook((before) => {
          const next = lookOf(value, isRaw, master);
          return next.fault ? { html: before.html, fault: next.fault } : next;
        }),
      500,
    );
    return () => clearTimeout(wait);
  }, [value, isRaw, master]);

  const tableAt = (at: number) => tablesIn(value).find(({ from, to }) => at > from && at < to);
  // Before the browser changes anything: a table is written in its own place only.
  useEffect(() => {
    const { current: element } = box;
    if (!element || isRaw || table) return;
    const stop = (event: InputEvent) => {
      if (isOwn.current || event.inputType?.startsWith("history")) return;
      const isWithin = cutsTable(element.value, element.selectionStart, element.selectionEnd, event.inputType);
      if (isWithin) event.preventDefault();
      setRefused(isWithin);
    };
    element.addEventListener("beforeinput", stop);
    return () => element.removeEventListener("beforeinput", stop);
  }, [isRaw, table]);

  /** In place of what is marked. As if one had typed it, so that the browser can undo it. */
  const put = (text: string, from?: number, to?: number) => {
    const { current: element } = box;
    if (!element) return;
    element.focus();
    if (from !== undefined) element.setSelectionRange(from, to ?? from);
    isOwn.current = true;
    const wasTyped = document.execCommand?.(text ? "insertText" : "delete", false, text);
    isOwn.current = false;
    if (wasTyped) return;
    element.setRangeText(text, element.selectionStart, element.selectionEnd, "end");
    onChange(element.value);
  };
  /** Before and behind what is marked. Without a mark the cursor stands between them. */
  const wrap = (start: string, end: string) => {
    const { current: element } = box;
    if (!element || readOnly) return;
    const from = element.selectionStart;
    if (!isRaw && cutsTable(element.value, from, element.selectionEnd)) return setRefused(true);
    const marked = element.value.slice(from, element.selectionEnd);
    put(start + marked + end);
    if (!marked) element.setSelectionRange(from + start.length, from + start.length);
  };
  const insert = (text: string) => {
    const at = box.current?.selectionEnd ?? value.length;
    // Not into a table, where it would break it: behind it.
    const behind = isRaw ? at : (tableAt(at)?.to ?? at);
    put(text, behind);
  };
  useImperativeHandle(ref, () => ({ insert }));
  /** Nothing can be put into the text while a dialog lies over it: once it is gone. */
  const marked = useRef<readonly [number, number]>([0, 0]);
  const link = useRef<{ address: string; words: string } | null>(null);
  const openLink = () => {
    marked.current = [box.current?.selectionStart ?? 0, box.current?.selectionEnd ?? 0];
    setOpen("link");
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the dialog has closed
  useEffect(() => {
    const { current: element } = box;
    if (open || !link.current || !element) return;
    const { address, words } = link.current;
    link.current = null;
    const [from, to] = marked.current;
    if (!isRaw && cutsTable(element.value, from, to)) return setRefused(true);
    const start = `<a href="${address}">`;
    // The browser lets nobody type into the text until the dialog is out of its way, and that is a moment later.
    const wait = setTimeout(() => {
      put(`${start}${words}</a>`, from, to);
      if (!words) element.setSelectionRange(from + start.length, from + start.length);
    });
    return () => clearTimeout(wait);
  }, [open]);

  const editTable = (isForNew: boolean) => {
    const at = box.current?.selectionStart ?? 0;
    const here = tablesIn(value).find(({ from, to }) => at >= from && at <= to);
    if (!here && !isForNew) return;
    setRefused(false);
    setOpen(null);
    setTable(here ? { ...here, isNew: false } : { from: at, to: at, text: writeTable(newTable), isNew: true });
    onTable(true);
  };
  // The keyboard goes on in the text, where the table stands.
  const goesOn = useRef<number | null>(null);
  useEffect(() => {
    if (table || goesOn.current === null) return;
    box.current?.focus();
    box.current?.setSelectionRange(goesOn.current, goesOn.current);
    goesOn.current = null;
  }, [table]);
  const doneWithTable = (text: string | null) => {
    if (table) goesOn.current = table.from + (text ?? value.slice(table.from, table.to)).length;
    if (table && text !== null) onChange(value.slice(0, table.from) + text + value.slice(table.to));
    setTable(null);
    onTable(false);
  };

  const why = isRaw ? inRaw : undefined;
  const button = (words: string, press: () => void, reason?: string) => (
    <Button key={words} kind="subtle" why={reason} onPress={press}>
      {words}
    </Button>
  );

  if (table)
    return (
      <TableEditor
        markup={table.text}
        isNew={table.isNew}
        onSave={doneWithTable}
        onDelete={() => doneWithTable("")}
        onClose={() => doneWithTable(null)}
      />
    );
  return (
    <div className={styles.part}>
      <fieldset className={styles.tools}>
        <legend className="only-read">Formatting</legend>
        {button("Bold", () => wrap("<b>", "</b>"))}
        {button("Italic", () => wrap("<i>", "</i>"))}
        {button("Color", () => wrap("[[color:red|", "]]"), why)}
        {button("Font", () => wrap("[[font:courier|", "]]"), why)}
        {button("Heading1", () => wrap("<h1>", "</h1>"))}
        {button("Heading2", () => wrap("<h2>", "</h2>"))}
        {button("Heading3", () => wrap("<h3>", "</h3>"))}
        {button("Ext Link", openLink)}
        {button("Table", () => editTable(true), why)}
        {button("Image", () => setOpen(open === "picture" ? null : "picture"), why)}
      </fieldset>
      {open === "picture" && !isRaw && (
        <PictureChooser
          onPick={(name) => {
            setOpen(null);
            insert(`[[img:${name}]]`);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      <Field label="Plain Text/HTML" fault={fault} isWide>
        {(ties) => (
          <textarea
            {...ties}
            ref={box}
            className={styles.markup}
            rows={11}
            value={value}
            readOnly={readOnly}
            autoComplete="off"
            spellCheck={false}
            onDoubleClick={() => {
              if (!isRaw && !readOnly) editTable(false);
            }}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text/plain");
              // The markup knows no tabs.
              if (!text.includes("\t") || isRaw || tableAt(event.currentTarget.selectionStart)) return;
              event.preventDefault();
              put(text.replaceAll("\t", "   "));
            }}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </Field>
      {refused && (
        <p role="status" className={styles.quiet}>
          {notHere}
        </p>
      )}
      <CheckField
        label="Use Raw HTML (don't use master template)"
        checked={isRaw}
        readOnly={readOnly}
        onChange={(next) => {
          setOpen(null);
          setRefused(false);
          onRaw(next);
        }}
      />
      <div className={styles.part}>
        <span className={styles.label}>Preview</span>
        {look.fault && <p className={styles.quiet}>{`Not yet as it stands above. ${look.fault}`}</p>}
        <Formatted html={look.html} own={folder.read} title="Preview" />
      </div>
      {open === "link" && (
        <LinkDialog
          start={value.slice(...marked.current)}
          onDone={(address, words) => {
            link.current = { address, words };
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
