// SPDX-License-Identifier: AGPL-3.0-or-later
// Where one types rich text. The browser takes the keys, the spelling help and the keyboards that put a letter together from several; the text itself is
// richText.ts, and what stands here is drawn from it after each change. Nothing that is pasted becomes markup of the page: of it only words and looks
// are read.
import {
  type KeyboardEvent,
  type Ref,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cssColor, usual } from "../rich";
import styles from "./Editor.module.css";
import { pastedFrom } from "./pasted";
import {
  divided,
  isBefore,
  isEmpty,
  type Look,
  lookOfChosen,
  type Place,
  type Range,
  type Rich,
  replaced,
  typed,
  withLook,
  withWords,
} from "./richText";

const start: Place = { paragraph: 0, at: 0 };
const begin: Range = { from: start, to: start };

/** What the buttons above it do. */
export interface RichHandle {
  setLook: (change: Partial<Look>) => void;
  insert: (text: string) => void;
  focus: () => void;
}

// ---- Drawing ---------------------------------------------------------------------------------------------------------------------------

function draw(box: HTMLElement, rich: Rich): void {
  const numbers = { now: 0 };
  box.replaceChildren(
    ...rich.map((one) => {
      const line = document.createElement("p");
      line.style.textAlign = one.align.toLowerCase();
      if (one.indent !== 0) line.style.textIndent = `${one.indent / usual}em`;
      const left = Number(one.margin?.split(",")[0]) || 0;
      if (left !== 0) line.style.marginLeft = `${left / usual}em`;
      if (one.list) {
        if (one.isFirst) numbers.now = 0;
        if (!one.isMore) numbers.now += 1;
        if (!one.isMore) line.dataset.mark = one.list === "Decimal" ? `${numbers.now}.` : "•";
        line.classList.add(styles.entry ?? "");
      }
      for (const run of one.runs) {
        const word = document.createElement("span");
        const look = word.style;
        if (run.isBold) look.fontWeight = "700";
        if (run.isItalic) look.fontStyle = "italic";
        if (run.isUnderlined) look.textDecoration = "underline";
        if (run.size !== usual) look.fontSize = `${run.size / usual}em`;
        look.color = cssColor(run.color) ?? "";
        look.backgroundColor = cssColor(run.back) ?? "";
        word.textContent = run.text;
        line.append(word);
      }
      // A line without a letter, and one that ends with a new line, has no height of its own.
      if (one.runs.length === 0 || one.runs.at(-1)?.text.endsWith("\n")) line.append(document.createElement("br"));
      return line;
    }),
  );
}

// ---- Places ----------------------------------------------------------------------------------------------------------------------------

const textIn = (line: Node): string =>
  [...line.childNodes]
    .map((one) => {
      if (one.nodeName !== "BR") return one.nodeType === Node.TEXT_NODE ? (one.textContent ?? "") : textIn(one);
      // The one that only gives the line its height.
      return one === line.lastChild ? "" : "\n";
    })
    .join("");
const wordsIn = (box: HTMLElement): string[] => {
  const lines = [...box.childNodes].map(textIn);
  return lines.length > 0 ? lines : [""];
};
function placeOf(box: HTMLElement, node: Node, offset: number): Place {
  if (node === box) return { paragraph: Math.min(offset, Math.max(0, box.childNodes.length - 1)), at: 0 };
  const lines = [...box.childNodes];
  const paragraph = lines.findIndex((one) => one.contains(node));
  const line = lines[paragraph];
  if (!line) return start;
  const before = document.createRange();
  before.setStart(line, 0);
  before.setEnd(node, offset);
  return { paragraph, at: before.toString().length };
}
function rangeNow(box: HTMLElement): Range | null {
  const chosen = document.getSelection();
  if (!chosen?.anchorNode || !chosen.focusNode || !box.contains(chosen.anchorNode) || !box.contains(chosen.focusNode))
    return null;
  const one = placeOf(box, chosen.anchorNode, chosen.anchorOffset);
  const other = placeOf(box, chosen.focusNode, chosen.focusOffset);
  return isBefore(other, one) ? { from: other, to: one } : { from: one, to: other };
}
function nodeAt(box: HTMLElement, { paragraph, at }: Place): [Node, number] {
  const line = box.childNodes[paragraph] ?? box;
  let rest = at;
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  let last: Node | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const { length } = node.textContent ?? "";
    if (rest <= length) return [node, rest];
    rest -= length;
    last = node;
  }
  return last ? [last, last.textContent?.length ?? 0] : [line, 0];
}
function choose(box: HTMLElement, { from, to }: Range): void {
  const [one, at] = nodeAt(box, from);
  const [other, until] = nodeAt(box, to);
  document.getSelection()?.setBaseAndExtent(one, at, other, until);
}

// ---- The field -------------------------------------------------------------------------------------------------------------------------

export function RichField({
  ref,
  label,
  hint,
  rich,
  readOnly,
  onChange,
  onChosen,
  onUndo,
  onRedo,
}: {
  ref?: Ref<RichHandle>;
  label: string;
  hint?: string;
  rich: Rich;
  readOnly: boolean;
  /** `isTyping`: it belongs to the same step as the letters before. */
  onChange: (rich: Rich, isTyping: boolean) => void;
  /** What is chosen now, and the look with which one types on. */
  onChosen: (range: Range, look: Look) => void;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const range = useRef<Range>(begin);
  /** Chosen with nothing marked: it is for what one types next. */
  const pending = useRef<Look | null>(null);
  const isComposing = useRef(false);
  /** Draw again although the text is the same: the browser has changed what stands there. */
  const [drawn, drawAgain] = useState(0);
  const told = useRef(onChosen);
  told.current = onChosen;
  const now = useRef(rich);
  now.current = rich;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawn` asks for it
  useLayoutEffect(() => {
    const at = box.current;
    if (!at || isComposing.current) return;
    const hadFocus = at.contains(document.activeElement);
    draw(at, rich);
    if (hadFocus) choose(at, range.current);
  }, [rich, drawn]);

  useEffect(() => {
    const follow = () => {
      const found = box.current && !isComposing.current && rangeNow(box.current);
      if (!found) return;
      const { from, to } = range.current;
      const isSame =
        found.from.paragraph === from.paragraph &&
        found.from.at === from.at &&
        found.to.paragraph === to.paragraph &&
        found.to.at === to.at;
      if (isSame) return;
      range.current = found;
      pending.current = null;
      told.current(found, lookOfChosen(now.current, found));
    };
    document.addEventListener("selectionchange", follow);
    return () => document.removeEventListener("selectionchange", follow);
  }, []);

  const put = (next: Rich, at: Range, isTyping: boolean) => {
    range.current = at;
    now.current = next;
    onChange(next, isTyping);
    onChosen(at, pending.current ?? lookOfChosen(next, at));
  };
  const putAt = ({ rich: next, at }: { rich: Rich; at: Place }, isTyping: boolean) =>
    put(next, { from: at, to: at }, isTyping);
  /** The browser has done it itself. */
  const takeOver = () => {
    const at = box.current;
    if (!at) return;
    const next = withWords(now.current, wordsIn(at), pending.current ?? undefined);
    const chosen = rangeNow(at) ?? range.current;
    drawAgain((count) => count + 1);
    if (next === now.current) return;
    pending.current = null;
    put(next, chosen, true);
  };
  const chosenNow = () => (box.current && rangeNow(box.current)) ?? range.current;
  const setLook = (change: Partial<Look>) => {
    const at = range.current;
    if (!isEmpty(at)) return put(withLook(now.current, at, change), at, false);
    pending.current = { ...(pending.current ?? lookOfChosen(now.current, at)), ...change };
    onChosen(at, pending.current);
  };
  const toggle = (name: "isBold" | "isItalic" | "isUnderlined") =>
    setLook({ [name]: !(pending.current ?? lookOfChosen(now.current, range.current))[name] });
  const focus = () => {
    box.current?.focus();
    if (box.current) choose(box.current, range.current);
  };
  useImperativeHandle(ref, () => ({
    setLook,
    insert: (text) => putAt(typed(now.current, range.current, text, pending.current ?? undefined), false),
    focus,
  }));

  /** What the browser would do in its own way, and what leaves nothing of the text in its place. */
  const before = useRef<(event: InputEvent) => void>(() => {});
  before.current = (event) => {
    range.current = chosenNow();
    const own: Readonly<Record<string, () => void>> = {
      insertParagraph: () => {
        // One goes on with the look that one typed with.
        pending.current ??= lookOfChosen(now.current, range.current);
        putAt(divided(now.current, range.current), false);
      },
      insertLineBreak: () => putAt(typed(now.current, range.current, "\n"), false),
      formatBold: () => toggle("isBold"),
      formatItalic: () => toggle("isItalic"),
      formatUnderline: () => toggle("isUnderlined"),
      historyUndo: onUndo,
      historyRedo: onRedo,
    };
    const isOwn = Object.hasOwn(own, event.inputType);
    // Dragged words, and the looks of which the program has none.
    if (
      !isOwn &&
      !/^(?:format|insertFromDrop|insertFromPaste|deleteByDrag|insert\w*List|insertHorizontalRule)/.test(
        event.inputType,
      )
    )
      return;
    event.preventDefault();
    own[event.inputType]?.();
  };
  useEffect(() => {
    const at = box.current;
    const hear = (event: InputEvent) => before.current(event);
    at?.addEventListener("beforeinput", hear);
    return () => at?.removeEventListener("beforeinput", hear);
  }, []);
  const keys = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    const isRedo = key === "y" || (key === "z" && event.shiftKey);
    if (key !== "z" && !isRedo) return;
    // Its own steps the browser has lost with each drawing.
    event.preventDefault();
    event.stopPropagation();
    if (isRedo) onRedo();
    else onUndo();
  };
  return (
    <div className={styles.richField}>
      <span id={`${id}-label`} className={styles.richLabel}>
        {label}
      </span>
      {/* biome-ignore lint/a11y/useSemanticElements: no element of a form has words of several looks */}
      <div
        ref={box}
        role="textbox"
        tabIndex={0}
        aria-multiline="true"
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        aria-readonly={readOnly || undefined}
        className={styles.richBox}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        spellCheck
        onInput={() => !isComposing.current && takeOver()}
        onCompositionStart={() => {
          isComposing.current = true;
        }}
        onCompositionEnd={() => {
          isComposing.current = false;
          takeOver();
        }}
        onKeyDown={keys}
        onPaste={(event) => {
          event.preventDefault();
          if (readOnly) return;
          range.current = chosenNow();
          const given = event.clipboardData;
          const pasted = pastedFrom(given.getData("text/html"), given.getData("text/plain"));
          putAt(replaced(now.current, range.current, pasted), false);
        }}
      />
      {hint && (
        <p id={`${id}-hint`} className={styles.quiet}>
          {hint}
        </p>
      )}
    </div>
  );
}
