// SPDX-License-Identifier: AGPL-3.0-or-later
// A save that makes something new, or does something, and that got no answer, or a fault of the server: nobody knows whether it is done.
// Until an answer says so, the page under this is closed, and the one thing that can be sent is that very save, with its key (saving.ts).
// Whoever leaves is warned.
import { createContext, type ReactNode, use, useCallback, useMemo, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { useSidePanel } from "./panel";
import { troubleOf } from "./problems";

/** How one speaks of a save: "the payment" may be "saved" already, and the button says "Save again". */
export interface DoubtWords {
  record: string;
  done: string;
  again: string;
}

/** By what the operation does, unless the page says more. */
export function wordsOf(operation: string, record = "it"): DoubtWords {
  if (/^(save|create|add|update|set|enter)/.test(operation)) return { record, done: "saved", again: "Save again" };
  if (/^send/.test(operation)) return { record, done: "sent", again: "Send again" };
  if (/^(delete|remove|discard)/.test(operation)) return { record, done: "deleted", again: "Delete again" };
  return { record, done: "done", again: "Try again" };
}

/** `isAnswered`: the server did answer, with a fault of its own. */
export const sentenceOf = ({ record, done, again }: DoubtWords, isAnswered = false): string =>
  `${isAnswered ? "Something went wrong" : "No answer came"}, so ${record} may be ${done} already. Press ${again}: it is ${done} only once.${done === "saved" ? " Then you can change it." : ""}`;

/** One save in doubt, as `useSave` has it. */
export interface Held {
  /** Waits for a person. `true`: once more, the very same. `false`: they have left. `error`: what the last try brought. */
  wait: (error: unknown) => Promise<boolean>;
  /** An answer came, or the page is gone. */
  end: () => void;
}

interface Shown {
  words: DoubtWords;
  /** The panel in which it was saved. Null: on the page. */
  panel: number | null;
  /** Whether the first try was answered, with a fault. */
  isAnswered: boolean;
  /** Of the last try. */
  error: unknown;
  answer: (isAgain: boolean) => void;
  isSending: boolean;
}

const Context = createContext<((words: DoubtWords, panel: number | null) => Held) | null>(null);

/** Null where there is no page around it: then the save gives its error back. */
export const useHolding = () => use(Context);

export function DoubtProvider({ children }: { children: ReactNode }) {
  const { note, mayLeavePanel, giveUp } = useSidePanel();
  const [all, setAll] = useState<ReadonlyMap<object, Shown>>(new Map());
  const now = useRef(all);
  const put = useCallback((key: object, shown: Shown | null) => {
    const next = new Map(now.current);
    if (shown) next.set(key, shown);
    else next.delete(key);
    now.current = next;
    setAll(next);
  }, []);
  const hold = useCallback(
    (words: DoubtWords, panel: number | null): Held => {
      const key = {};
      let isAnswered: boolean | undefined;
      const end = () => {
        const shown = now.current.get(key);
        if (!shown) return;
        note(key, false);
        put(key, null);
        shown.answer(false);
      };
      const wait = (error: unknown) =>
        new Promise<boolean>((resolve) => {
          note(key, true, { panel, isInDoubt: true });
          isAnswered ??= !isPlain(error) && (error as ApiError).status >= 500;
          put(key, { words, panel, isAnswered, error, answer: resolve, isSending: false });
        });
      return { wait, end };
    },
    [note, put],
  );
  // One after the other, if there are several.
  const [first] = all;
  return (
    <Context value={hold}>
      {children}
      {first && (
        <Question
          shown={first[1]}
          onAgain={() => {
            put(first[0], { ...first[1], isSending: true });
            first[1].answer(true);
          }}
          onLeave={async () => {
            if (!(await mayLeavePanel(first[1].panel))) return;
            // It may have been answered while the warning stood there.
            if (!now.current.has(first[0])) return;
            note(first[0], false);
            put(first[0], null);
            giveUp(first[1].panel);
            first[1].answer(false);
          }}
        />
      )}
    </Context>
  );
}

function Question({ shown, onAgain, onLeave }: { shown: Shown; onAgain: () => void; onLeave: () => void }) {
  const { words, error, panel, isAnswered, isSending } = shown;
  const why = useMemo(() => (isPlain(error) ? null : troubleOf(error)), [error]);
  return (
    <Dialog
      title={`${words.again}?`}
      onClose={() => !isSending && onLeave()}
      buttons={
        <>
          <Button kind="primary" isFirst busy={isSending} onPress={onAgain}>
            {words.again}
          </Button>
          <Button {...(isSending && { why: "One moment." })} onPress={onLeave}>
            {panel !== null ? "Close the panel" : "Leave the page"}
          </Button>
        </>
      }
    >
      <p>{sentenceOf(words, isAnswered)}</p>
      {why && <p>{[why.title, why.text].filter(Boolean).join(". ")}</p>}
    </Dialog>
  );
}

/** No answer, and no more to say about it. */
const isPlain = (error: unknown) => !(error instanceof ApiError) || error.code === "save_in_doubt";
