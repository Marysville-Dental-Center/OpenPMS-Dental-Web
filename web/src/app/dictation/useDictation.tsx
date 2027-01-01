// SPDX-License-Identifier: AGPL-3.0-or-later
// For whoever has a note: the button Dictate, and what is to be said when the note is saved.
import { useCallback, useRef } from "react";
import type { Blocked } from "../../ui/Button";
import { useSidePanel } from "../panel";
import { DictationPanel, type DictationProps } from "./DictationPanel";
import { acceptedOf, type Insert, placeKey } from "./jobs";
import { useOpenNote } from "./places";
import { useWhyNotRecord } from "./settings";
import { useJobEnds } from "./use";

export interface DictatedNote
  extends Pick<DictationProps, "PatNum" | "AptNum" | "ProvNum" | "place" | "where" | "patient"> {
  /** The note as it stands now. */
  text: string;
  /** Puts these words into it, where the cursor is (`fitted` gives them the space that they need). */
  onInsert: (words: string) => void;
  /** Why it can't be written in now: it is locked, or a right is missing. */
  why?: string | undefined;
}

/**
 * `const dictation = useDictation({ PatNum, place: notePlace("GroupNote", ProcNum), where, patient, text, onInsert })`, then
 * `<Button {...dictation.button}>Dictate</Button>`, and `dictation.saved(text)` after each save of the note: the dictations whose words are in
 * it are done then, and their text and recording are deleted. Who leaves the note without saving says nothing; they wait on.
 */
export function useDictation(note: DictatedNote): {
  button: Blocked & { onPress: () => void };
  saved: (text: string) => void;
} {
  const blocked = useWhyNotRecord();
  const { open, close } = useSidePanel();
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
  const { PatNum, AptNum, ProvNum, place, where, patient, text, why } = note;
  useOpenNote(why === undefined ? { PatNum, place, where, insert } : null);
  const show = () =>
    void open(
      <DictationPanel
        {...{ PatNum, AptNum, ProvNum, place, where, patient }}
        note={text}
        onInsert={insert}
        onClose={close}
      />,
      { name: `dictation ${placeKey(PatNum, place)}` },
    );
  const saved = useCallback(
    (now: string) => {
      const done = acceptedOf(inserts.current, before.current, now);
      inserts.current = [];
      // One that can't be told now stays with those that wait, where it can be thrown away.
      for (const { JobNum, DraftKind } of done) void accept(JobNum, DraftKind);
    },
    [accept],
  );
  return { button: { ...(why === undefined ? blocked : { why }), onPress: show }, saved };
}
