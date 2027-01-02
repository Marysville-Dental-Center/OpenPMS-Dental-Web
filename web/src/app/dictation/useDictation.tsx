// SPDX-License-Identifier: AGPL-3.0-or-later
// For whoever has a note: the button Dictate, and what is to be said when the note is saved.
import { type ReactNode, useCallback, useRef, useState } from "react";
import type { Blocked } from "../../ui/Button";
import { useSidePanel } from "../panel";
import { DictationPanel, type DictationProps } from "./DictationPanel";
import { acceptedOf, type Insert, placeKey } from "./jobs";
import { useOpenNote } from "./places";
import { useDictationCan, useWhyNotRecord } from "./settings";
import { useJobEnds } from "./use";

export interface DictatedNote
  extends Pick<DictationProps, "PatNum" | "AptNum" | "ProvNum" | "place" | "where" | "patient" | "list"> {
  /** The note as it stands now. */
  text: string;
  /** Puts these words into it, where the cursor is (`fitted` gives them the space that they need). */
  onInsert: (words: string) => void;
  /** Why it can't be written in now: it is locked, or a right is missing. */
  why?: string | undefined;
  /** The note is in a panel itself: then `panel` takes its place, and the note is there again afterwards with all that was typed in it. */
  isInPanel?: boolean;
}

/**
 * `const dictation = useDictation({ PatNum, place: notePlace("GroupNote", ProcNum), where, patient, text, onInsert })`, then
 * `{dictation.isOffered && <Button {...dictation.button}>Dictate</Button>}`, and `dictation.saved(text)` after each save of the note: the dictations
 * whose words are in it are done then, and their text and recording are deleted. What may come in while the save runs: `dictation.inserted()` as it is
 * sent, and that goes along to `saved`, so that what came later waits for the next save. Who leaves the note without saving says nothing; they wait on.
 * In a panel (`isInPanel`) also `if (dictation.panel) return dictation.panel`, behind all hooks.
 */
export function useDictation(note: DictatedNote): {
  /** The server takes recordings. Without that a page with a note shows no button. */
  isOffered: boolean;
  button: Blocked & { onPress: () => void };
  /** In the place of the panel with the note, as long as one dictates. */
  panel: ReactNode;
  saved: (text: string, sent?: readonly Insert[]) => void;
  /** What is in the note by now and not saved. */
  inserted: () => readonly Insert[];
} {
  const { record: isOffered } = useDictationCan();
  const blocked = useWhyNotRecord();
  const [isOpen, setOpen] = useState(false);
  const { open } = useSidePanel();
  const { accept } = useJobEnds();
  const inserts = useRef<Insert[]>([]);
  const before = useRef("");
  const last = useRef(note);
  last.current = note;
  const insert = useCallback((one: Insert) => {
    const { text, onInsert } = last.current;
    if (inserts.current.length === 0) before.current = text;
    // Put in twice, the last time counts.
    inserts.current = [...inserts.current.filter(({ JobNum }) => JobNum !== one.JobNum), one];
    onInsert(one.text);
  }, []);
  const { PatNum, AptNum, ProvNum, place, where, patient, list, text, why, isInPanel = false } = note;
  useOpenNote(why === undefined ? { PatNum, place, where, insert, review: list?.review } : null);
  const panelWith = (onClose: () => void) => (
    <DictationPanel
      {...{ PatNum, AptNum, ProvNum, place, where, patient, list }}
      note={text}
      onInsert={insert}
      onClose={onClose}
    />
  );
  const show = () =>
    isInPanel
      ? setOpen(true)
      : // What is typed on the page stays as it is.
        void open(panelWith, { name: `dictation ${placeKey(PatNum, place)}`, keepsPage: true });
  const saved = useCallback(
    (now: string, sent: readonly Insert[] = inserts.current) => {
      const later = inserts.current.filter((one) => !sent.includes(one));
      const isLater = ({ JobNum }: Insert) => later.some((one) => one.JobNum === JobNum);
      const done = acceptedOf(sent, before.current, now).filter((one) => !isLater(one));
      inserts.current = later;
      before.current = now;
      // One that can't be told now stays with those that wait, where it can be thrown away.
      for (const { JobNum, DraftKind } of done) void accept(JobNum, DraftKind);
    },
    [accept],
  );
  return {
    isOffered,
    button: { ...(why === undefined ? blocked : { why }), onPress: show },
    panel: isInPanel && isOpen ? panelWith(() => setOpen(false)) : null,
    saved,
    inserted: useCallback(() => inserts.current, []),
  };
}
