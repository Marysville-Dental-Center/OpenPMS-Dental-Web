// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves the text of a note, and what is added to a locked one. Two things are asked on the way: whether another user's signature may go, and what
// becomes of a note that somebody else has saved meanwhile.
import { useCallback } from "react";
import { ask as read } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { isInDoubt, questionOf, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { useChartSaves } from "../saves";

type Body = Operations["saveProcedureNote"]["Body"];
export type NoteSignature = Schemas["ProcNoteSignature"];

/** The note as somebody else has saved it. */
export interface Theirs {
  note: string;
  ProcNoteNum: number;
  UserNum: number | null;
  time: string | null;
  signers: readonly number[];
}

/** What the person has decided about two notes. */
export interface Merging {
  choice: "KeepMine" | "KeepTheirs" | "SaveMerged";
  ProcNoteNum: number;
  merged?: string;
}

export type NoteSaved =
  { kind: "saved" } | { kind: "merge"; theirs: Theirs } | { kind: "doubt" } | { kind: "gone" } | { kind: "not" };

/** As often as a note can be saved by others while one answers. */
const most = 5;

export async function readTheirs(ProcNum: number): Promise<Theirs> {
  const { data } = await read("getProcedureGroupNote", { Path: { ProcNum } }, { background: true });
  return {
    note: data.Note,
    ProcNoteNum: data.ProcNoteNum ?? 0,
    UserNum: data.UserNum ?? null,
    time: data.EntryDateTime ?? null,
    signers: [data.IsSigned && data.UserNum, data.IsSigned2 && data.UserNum2].flatMap((one) => one || []),
  };
}

export function useNoteSaves() {
  const { save, isSaving } = useSave("saveProcedureNote");
  const { withNote, refused, done, readAgain } = useChartSaves();
  const ask = useAsk();

  const send = useCallback(
    async (ProcNum: number, body: Body, what: string): Promise<NoteSaved> => {
      let now = body;
      for (let count = 0; count < most; count++) {
        const saved = await save({ Path: { ProcNum }, Body: now }, { screens: withNote(ProcNum) });
        if (saved.ok) {
          done(saved.data.Saved || body.MergeChoice === undefined ? `${what}: saved.` : `${what}: their note stays.`);
          return { kind: "saved" };
        }
        const code = questionOf(saved.error)?.code;
        if (code === "signature_cleared" && !now.ConfirmSignaturesCleared) {
          const isYes = await ask({
            title: "Another user has signed this note",
            text: "Saving this note removes another user's signature from it. That user gets an alert.",
            yes: "Save, without the signature",
            no: "Go back",
          });
          if (!isYes) return { kind: "not" };
          now = { ...now, ConfirmSignaturesCleared: true };
          continue;
        }
        if (code === "note_merge") {
          try {
            return { kind: "merge", theirs: await readTheirs(ProcNum) };
          } catch (error) {
            refused(what, error);
            return { kind: "not" };
          }
        }
        refused(what, saved.error);
        if (isInDoubt(saved.error)) return { kind: "doubt" };
        const isGone = "status" in (saved.error as object) && (saved.error as { status: number }).status === 404;
        return { kind: isGone ? "gone" : "not" };
      }
      readAgain();
      return { kind: "not" };
    },
    [save, withNote, refused, done, ask, readAgain],
  );

  return {
    isSaving,
    saveNote: (ProcNum: number, note: string, ProcNoteNumSeen: number, merging?: Merging) =>
      send(
        ProcNum,
        {
          Note: note,
          ProcNoteNumSeen,
          ...(merging && { MergeChoice: merging.choice, ProcNoteNumMerged: merging.ProcNoteNum }),
          ...(merging?.merged !== undefined && { NoteMerged: merging.merged }),
        },
        "Note",
      ),
    /** What is added to a locked note. The time and the user's name are put before it by the API. */
    append: (ProcNum: number, note: string, ProcNoteNumSeen: number, signature?: NoteSignature) =>
      send(
        ProcNum,
        { Note: note, AppendNote: true, ProcNoteNumSeen, ...(signature && { Signature: signature }) },
        "Addition",
      ),
  };
}
