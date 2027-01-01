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
  /** From left to right, the harmless one last, as in the Windows app. */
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
}

const Ask = createContext<((question: Question) => Promise<boolean>) | null>(null);

/** Asks a question and waits: `if (await ask({ title: "Delete this note?", ... })) remove()`. */
export function useAsk(): (question: Question) => Promise<boolean> {
  const ask = use(Ask);
  if (!ask) throw new Error("useAsk needs an AskProvider around it");
  return ask;
}

export function AskProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<(Question & { answer: (yes: boolean) => void }) | null>(null);
  const isOpen = useRef(false);
  const ask = useCallback((question: Question) => {
    // A second question while the first is open would be a dialog over a dialog.
    if (isOpen.current) return Promise.resolve(false);
    isOpen.current = true;
    return new Promise<boolean>((resolve) => {
      const answer = (yes: boolean) => {
        isOpen.current = false;
        setAsked(null);
        resolve(yes);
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
          onClose={() => asked.answer(false)}
          buttons={
            <>
              <Button kind={asked.isDanger ? "danger" : "primary"} onPress={() => asked.answer(true)}>
                {asked.yes}
              </Button>
              <Button onPress={() => asked.answer(false)}>{asked.no ?? "Cancel"}</Button>
            </>
          }
        >
          {asked.text}
        </Dialog>
      )}
    </Ask>
  );
}
