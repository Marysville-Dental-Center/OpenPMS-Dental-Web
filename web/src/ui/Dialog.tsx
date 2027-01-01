// SPDX-License-Identifier: AGPL-3.0-or-later
import { createContext, type ReactNode, use, useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "./Button";
import styles from "./Dialog.module.css";
import { type KeyBinding, useKeys } from "./keys";

const noKeys: readonly KeyBinding[] = [];

/**
 * A question before something that can't be undone, or that needs an answer now. Nothing else can be done meanwhile, so it is rare: most
 * things are a panel or a bar. It never opens another one.
 */
export function Dialog({
  title,
  children,
  buttons,
  onClose,
}: {
  title: string;
  children: ReactNode;
  /** From left to right: what it is for first, as Save, then Cancel. */
  buttons: ReactNode;
  /** Escape: the same as the harmless button. */
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  useKeys(noKeys, "closed");
  useLayoutEffect(() => {
    const element = box.current;
    element?.showModal();
    element?.querySelector<HTMLElement>("[data-first]")?.focus();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={box}
      className={styles.dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-words`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      <div id={`${id}-words`} className={styles.words}>
        {children}
      </div>
      <div className={styles.buttons}>{buttons}</div>
    </dialog>
  );
}

export interface Question {
  title: string;
  text: ReactNode;
  /** The word on the button that does it: "Delete", "Leave without saving". Never just "Yes" or "OK". */
  yes: string;
  /** What is kept as it is. */
  no?: string;
  /** It can't be undone. */
  isDanger?: boolean;
  /** Yes may do harm: the keyboard begins at the harmless button, and none is filled. */
  isCareful?: boolean;
}

/** A question with more than two answers. */
export interface ManyQuestion {
  title: string;
  text: ReactNode;
  /** The word on each button says what it does. */
  choices: readonly { value: string; label: string }[];
  /** The one that most people take. */
  usual?: string;
  /** Each answer is believed, and a wrong one does harm: the keyboard begins at Cancel. */
  isCareful?: boolean;
}

interface Asked extends Omit<ManyQuestion, "choices"> {
  buttons: readonly { value: string | null; label: string; kind: "plain" | "primary" | "danger"; isFirst?: boolean }[];
  answer: (value: string | null) => void;
}

const Ask = createContext<((asked: Omit<Asked, "answer">) => Promise<string | null>) | null>(null);

function useAsker() {
  const ask = use(Ask);
  if (!ask) throw new Error("useAsk needs an AskProvider around it");
  return ask;
}

/** Asks a question and waits: `if (await ask({ title: "Delete this note?", ... })) remove()`. */
export function useAsk(): (question: Question) => Promise<boolean> {
  const ask = useAsker();
  return useCallback(
    async ({ title, text, yes, no = "Cancel", isDanger = false, isCareful = false }) =>
      (await ask({
        title,
        text,
        buttons: [
          { value: "yes", label: yes, kind: isDanger ? "danger" : isCareful ? "plain" : "primary" },
          { value: null, label: no, kind: "plain", isFirst: isDanger || isCareful },
        ],
      })) === "yes",
    [ask],
  );
}

/** Asks for one of several and waits. `null`: closed without an answer. */
export function useChoose(): (question: ManyQuestion) => Promise<string | null> {
  const ask = useAsker();
  return useCallback(
    ({ title, text, choices, usual, isCareful = false }) =>
      ask({
        title,
        text,
        buttons: [
          ...choices.map(({ value, label }) => ({
            value,
            label,
            kind: value === usual ? ("primary" as const) : ("plain" as const),
            isFirst: value === usual,
          })),
          { value: null, label: "Cancel", kind: "plain", isFirst: isCareful },
        ],
      }),
    [ask],
  );
}

export function AskProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const isOpen = useRef(false);
  const ask = useCallback((question: Omit<Asked, "answer">) => {
    // A second question while the first is open would be a dialog over a dialog.
    if (isOpen.current) return Promise.resolve(null);
    isOpen.current = true;
    return new Promise<string | null>((resolve) => {
      const answer = (value: string | null) => {
        isOpen.current = false;
        setAsked(null);
        resolve(value);
      };
      setAsked({ ...question, answer });
    });
  }, []);
  return (
    <Ask value={ask}>
      {children}
      {asked && (
        <Dialog
          title={asked.title}
          onClose={() => asked.answer(null)}
          buttons={asked.buttons.map(({ value, label, kind, isFirst = false }) => (
            <Button key={label} kind={kind} isFirst={isFirst} onPress={() => asked.answer(value)}>
              {label}
            </Button>
          ))}
        >
          {asked.text}
        </Dialog>
      )}
    </Ask>
  );
}
