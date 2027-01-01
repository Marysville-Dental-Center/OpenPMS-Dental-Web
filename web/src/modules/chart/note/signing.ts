// SPDX-License-Identifier: AGPL-3.0-or-later
// Sign Note: what will be done with each of the marked notes, and the one request that signs them (FormSignNotes in the Windows app).
import type { Signer } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useSave } from "../../../app/saving";
import type { Day } from "../../../ui/dates";
import type { Line } from "../rows";
import { counted, useChartSaves } from "../saves";
import { factsOf, type SignAbout, whyNotSign } from "./rights";
import type { NoteSignature } from "./useNoteSaves";

export interface ToSign {
  ProcNum: number;
  day: Day | null;
  code: string;
  note: string;
  /** Why it is left out; null: it will be signed. */
  why: string | null;
}

const shortened = (note: string): string => {
  const line = note.replace(/\s*\n\s*/g, " ");
  return line.length > 80 ? `${line.slice(0, 80)}...` : line;
};

/** Each marked note, as Sign will treat it. The newest version counts. */
export function toSign(
  lines: readonly Line[],
  byKey: ReadonlyMap<string, Line>,
  about: Omit<SignAbout, "hasDraft"> & { hasDraft: (ProcNum: number) => boolean },
): readonly ToSign[] {
  const statusOf = (ProcNum: number) => byKey.get(`Procedure ${ProcNum}`)?.row.Procedure?.ProcStatus;
  return lines
    .filter(({ row }) => row.Procedure)
    .map((line) => {
      const ProcNum = line.row.ObjectNum;
      const note = line.row.Procedure?.Notes?.[0]?.Note ?? "";
      return {
        ProcNum,
        day: line.day,
        code: line.code,
        note: shortened(note),
        why: whyNotSign(factsOf(line, statusOf), note, { ...about, hasDraft: about.hasDraft(ProcNum) }),
      };
    });
}

/** "Signed: 2. Skipped: 1. Already signed." Each reason once. */
export function signedText({ Signed, Skipped }: Schemas["ProcNotesSigned"]): string {
  const reasons = [...new Set(Skipped.map(({ Detail }) => Detail))];
  return Skipped.length === 0
    ? `Signed: ${counted(Signed.length, "note")}.`
    : [`Signed: ${Signed.length}. Skipped: ${Skipped.length}.`, ...reasons].join(" ");
}

export function useSignNotes() {
  const { save, isSaving } = useSave("signProcedureNotes");
  const { screens, refused, done } = useChartSaves();
  /** `signer`: who signs, where it is somebody else than who is signed in. */
  const sign = async (
    ProcNums: readonly number[],
    Signature: NoteSignature,
    signer: Signer | null,
  ): Promise<boolean> => {
    const Body = { ProcNums: [...ProcNums], Signature };
    const saved = await save({ Body }, { screens: screens(), signers: [signer] });
    if (!saved.ok) refused("Sign Note", saved.error);
    else done(signedText(saved.data), [], saved.data.Skipped.length > 0);
    return saved.ok;
  };
  return { sign, isSaving };
}
