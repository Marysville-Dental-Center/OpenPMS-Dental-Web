// SPDX-License-Identifier: AGPL-3.0-or-later
// What was typed into notes and isn't saved. It stays as long as one is signed in, also while another patient is open, and is never shown to
// anybody else: it hangs on the memory of this sign-in, like everything that was read.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { isSame } from "./merge";

export interface Draft {
  PatNum: number;
  ProcNum: number;
  text: string;
  /** The note when one began to type, and its number: 0 for none. By it the API sees that somebody else has saved meanwhile. */
  begun: { note: string; ProcNoteNum: number };
  /** No answer came to its save. */
  isInDoubt: boolean;
  /** Its save is under way, with the text as it was then. What is typed meanwhile goes on from there. */
  isSent?: boolean;
  /** The numbers that one's own saves have replaced since. Until the note is read anew it still shows one of them, which nobody has saved newer. */
  replaced?: readonly number[];
}

export class Drafts {
  #all: readonly Draft[] = [];
  readonly #listeners = new Set<() => void>();

  readonly get = (): readonly Draft[] => this.#all;
  readonly subscribe = (tell: () => void): (() => void) => {
    this.#listeners.add(tell);
    return () => this.#listeners.delete(tell);
  };
  #set(next: readonly Draft[]) {
    this.#all = next;
    for (const tell of this.#listeners) tell();
  }

  of = (ProcNum: number): Draft | undefined => this.#all.find((one) => one.ProcNum === ProcNum);

  /** Typed back to what it was, it is no draft any more; but not while that is being replaced. */
  type(draft: Omit<Draft, "isInDoubt" | "isSent" | "replaced">): void {
    const { isSent = false, replaced } = this.of(draft.ProcNum) ?? {};
    const others = this.#all.filter((one) => one.ProcNum !== draft.ProcNum);
    const next: Draft = { ...draft, isInDoubt: false, ...(isSent && { isSent }), ...(replaced && { replaced }) };
    this.#set(isSame(draft.text, draft.begun.note) && !isSent ? others : [...others, next]);
  }
  #change(ProcNum: number, to: (one: Omit<Draft, "isSent">) => Draft): void {
    const changed = ({ isSent: _, ...one }: Draft) => to(one);
    this.#set(this.#all.map((one) => (one.ProcNum === ProcNum ? changed(one) : one)));
  }
  /** Its save is done, and these words came in meanwhile: they go on from the note as it is now. */
  goesOn({ ProcNum, text, begun }: Pick<Draft, "ProcNum" | "text" | "begun">): void {
    this.#change(ProcNum, (one) => {
      const before = [...(one.replaced ?? []), one.begun.ProcNoteNum];
      const replaced = before.filter((number) => number !== begun.ProcNoteNum);
      return { ...one, text, begun, isInDoubt: false, replaced };
    });
  }
  /** Its save begins, or has ended. */
  sends(ProcNum: number, is: boolean): void {
    this.#change(ProcNum, (one) => (is ? { ...one, isSent: true } : one));
  }
  doubt(ProcNum: number): void {
    this.#set(this.#all.map((one) => (one.ProcNum === ProcNum ? { ...one, isInDoubt: true } : one)));
  }
  drop(ProcNum: number): void {
    if (this.of(ProcNum)) this.#set(this.#all.filter((one) => one.ProcNum !== ProcNum));
  }
}

const memories = new WeakMap<QueryClient, Drafts>();

export function useDrafts(): { drafts: Drafts; all: readonly Draft[] } {
  const memory = useQueryClient();
  const drafts = memories.get(memory) ?? new Drafts();
  memories.set(memory, drafts);
  return { drafts, all: useSyncExternalStore(drafts.subscribe, drafts.get) };
}

/** "1 draft not saved" above the list; those of other patients are counted with them. */
export const draftsText = (all: readonly Draft[], PatNum: number): string => {
  if (all.length === 0) return "";
  const others = all.filter((one) => one.PatNum !== PatNum).length;
  const text = `${all.length} ${all.length === 1 ? "draft" : "drafts"} not saved`;
  return others > 0 ? `${text}, ${others === all.length ? "" : `${others} of them `}with other patients` : text;
};
