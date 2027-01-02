// SPDX-License-Identifier: AGPL-3.0-or-later
// Which notes are open on this page just now, so that a dictation that waited finds the one it was for.
import { type ReactNode, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { type Insert, type Job, type Place, placeKey } from "./jobs";

export interface OpenNote {
  key: string;
  PatNum: number;
  place: Place;
  /** "Group note, 11/12/2026" */
  where: string;
  /** False: the note is gone, and nothing was put anywhere. Whoever has the text keeps it. */
  insert: (insert: Insert) => boolean;
  /** Whose it is: the same note can be open twice, in its row and in a panel. */
  of: (insert: Insert) => void;
  /** Of a list: the panel in which its lines are read, in the place of the words for a note. */
  review?: Review | undefined;
}
export type Review = (job: Job, onClose: () => void) => ReactNode;
let notes: readonly OpenNote[] = [];
const watchers = new Set<() => void>();
const set = (next: readonly OpenNote[]) => {
  notes = next;
  for (const watcher of [...watchers]) watcher();
};
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};
export const useOpenNotes = (): readonly OpenNote[] => useSyncExternalStore(watch, () => notes);
/** The note of this place as it is open now: the one that asked, or after that was closed the one that is open again. */
export function useNoteAt(key: string, of: OpenNote["of"]): OpenNote | undefined {
  const there = useOpenNotes().filter((one) => one.key === key);
  return there.find((one) => one.of === of) ?? there.at(-1);
}

/** As long as the part is there its note takes dictations. Null: it can't be written in now. */
export function useOpenNote(
  note: (Omit<OpenNote, "key" | "insert" | "of"> & { insert: (insert: Insert) => void }) | null,
): void {
  const last = useRef(note);
  last.current = note;
  const key = note && placeKey(note.PatNum, note.place);
  const where = note?.where;
  // In the same step in which the note goes, so that a text only goes into a note that is there.
  useLayoutEffect(() => {
    const now = last.current;
    if (key === null || !now) return;
    const own: OpenNote = {
      ...now,
      key,
      where: where ?? "",
      of: now.insert,
      insert: (insert) => {
        if (!notes.includes(own) || !last.current) return false;
        last.current.insert(insert);
        return true;
      },
    };
    if (now.review) own.review = (job, onClose) => last.current?.review?.(job, onClose);
    set([...notes, own]);
    return () => set(notes.filter((one) => one !== own));
  }, [key, where]);
}
