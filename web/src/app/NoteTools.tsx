// SPDX-License-Identifier: AGPL-3.0-or-later
// At every note: Insert Date (Ctrl+D), Insert Quick Paste Note (Ctrl+Q), `?` with an abbreviation, and Shift+F3 for capital letters, as in
// the Windows app (TextRich.xaml.cs). The practice's notes, and the code for them, are read when somebody first wants one.
import { CatchBoundary } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { shortDate, useToday } from "../ui/dates";
import { MenuButton } from "../ui/Menu";
import type { NoteAct, NoteHelpProps } from "../ui/noteHelp";
import { inOtherCase, insertIn } from "./noteTyping";

const QuickNotes = lazy(() => import("./QuickNotes"));

export function NoteTools({ field, kind, isSilent }: NoteHelpProps) {
  const today = useToday();
  const [isOpen, setOpen] = useState(false);
  /** Somebody has opened them, or typed a question mark. */
  const [isWanted, setWanted] = useState(false);
  /** Where nobody was in the field yet, it goes to the end. */
  const wasThere = useRef(false);
  const insert = (words: string) => {
    const element = field.current;
    if (!element) return;
    const end = element.value.length;
    const isThere = wasThere.current;
    insertIn(
      element,
      (isThere ? element.selectionStart : null) ?? end,
      (isThere ? element.selectionEnd : null) ?? end,
      words,
    );
  };
  const acts = {
    date: () => insert(shortDate(today)),
    quick: () => {
      setWanted(true);
      setOpen(true);
    },
  };
  const last = useRef(acts);
  last.current = acts;
  useEffect(() => {
    const element = field.current;
    if (!element) return;
    const onFocus = () => {
      wasThere.current = true;
    };
    const onInput = () => {
      if (element.value.includes("?")) setWanted(true);
    };
    const onAsked = (event: Event) => last.current[(event as CustomEvent<NoteAct>).detail]();
    const onKeyDown = (event: KeyboardEvent) => {
      const isPlain = !event.altKey && !event.metaKey;
      const act =
        isPlain && event.ctrlKey && !event.shiftKey
          ? { d: last.current.date, q: last.current.quick }[event.key.toLowerCase()]
          : undefined;
      if (act) act();
      else if (isPlain && !event.ctrlKey && event.shiftKey && event.key === "F3") {
        const { value } = element;
        const from = element.selectionStart ?? 0;
        const to = element.selectionEnd ?? 0;
        const words = inOtherCase(value.slice(from, to));
        if (words === null) return;
        insertIn(element, from, to, words);
        element.setSelectionRange(from, from + words.length);
      } else return;
      event.preventDefault();
      event.stopPropagation();
    };
    element.setAttribute("aria-keyshortcuts", "Control+D Control+Q");
    element.addEventListener("focus", onFocus);
    element.addEventListener("input", onInput);
    element.addEventListener("keydown", onKeyDown as EventListener);
    element.addEventListener("notehelp", onAsked);
    return () => {
      element.removeEventListener("focus", onFocus);
      element.removeEventListener("input", onInput);
      element.removeEventListener("keydown", onKeyDown as EventListener);
      element.removeEventListener("notehelp", onAsked);
    };
  }, [field]);
  return (
    <>
      {!isSilent && (
        <MenuButton
          kind="link"
          label="Insert a date or a Quick Paste Note"
          // The keys do the same from within the note, so that Tab goes on to the next field.
          tabIndex={-1}
          entries={[
            { text: "Insert Date", keys: "Ctrl+D", onSelect: acts.date },
            {
              text: "Insert Quick Paste Note",
              note: "Or type ? and its abbreviation",
              keys: "Ctrl+Q",
              onSelect: acts.quick,
            },
          ]}
        >
          Insert
        </MenuButton>
      )}
      {isWanted && (
        <CatchBoundary
          getResetKey={() => "quick"}
          errorComponent={() =>
            isOpen && <p role="alert">Quick Paste Notes couldn't be opened. Load the page again.</p>
          }
        >
          <Suspense>
            <QuickNotes
              field={field}
              kind={kind}
              isOpen={isOpen}
              onInsert={insert}
              onClose={(goesBack) => {
                setOpen(false);
                if (goesBack) field.current?.focus();
              }}
            />
          </Suspense>
        </CatchBoundary>
      )}
    </>
  );
}
