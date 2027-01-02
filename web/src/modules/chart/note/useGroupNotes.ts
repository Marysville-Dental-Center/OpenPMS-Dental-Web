// SPDX-License-Identifier: AGPL-3.0-or-later
// The group note as a whole: made for procedures, changed in day, provider and procedures, locked, deleted or made invalid (FormProcGroup in the
// Windows app). Only what was changed is sent, since a changed text, day or set of procedures takes the signatures away.
import type { Schemas } from "../../../api/types";
import { isInDoubt, questionOf, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import type { Line } from "../rows";
import { useChartSaves } from "../saves";
import { isSame, plain } from "./merge";
import type { Signing } from "./Sign";
import { type NoteSaved, readTheirs } from "./useNoteSaves";

export type GroupWindow = Schemas["ProcedureGroupNoteWindow"];

export interface GroupDraft {
  note: string;
  /** Null, for a new one: as the API fills it in, from its procedures. */
  day: Day | null;
  provider: number | null;
  procNums: readonly number[];
}

/** Why a procedure can't be attached, in the words of the program. Null when it can. */
export function whyNotAttach({ row, isGroupNote }: Line, today: Day, mayBeLater: boolean): string | null {
  const { Procedure: procedure } = row;
  if (!procedure) return "You may only attach a group note to procedures.";
  if (isGroupNote) return "You cannot attach a group note to another group note.";
  if (procedure.IsLocked) return "Locked procedures cannot be attached to a group note.";
  if (procedure.ProcStatus === "D") return "Deleted or invalidated procedures cannot be attached to a group note.";
  return procedure.ProcStatus === "C" && (row.Date ?? "") > today && !mayBeLater
    ? "Completed procedures of a later day can't be attached."
    : null;
}

/** What a new one begins with. Where the practice has the notes of its procedures joined, they are there to be read; else the API puts the
 * default note in when nothing is typed. */
export function newDraft(lines: readonly Line[], joins: boolean): GroupDraft & { joined: readonly number[] } {
  const withNotes = lines.filter(({ row }) => row.Procedure?.Notes?.[0]?.Note?.trim());
  return {
    note: joins ? withNotes.map(({ row }) => plain(row.Procedure?.Notes?.[0]?.Note ?? "")).join("\n") : "",
    day: null,
    provider: null,
    procNums: lines.map(({ row }) => row.ObjectNum),
    joined: joins ? withNotes.map(({ row }) => row.ObjectNum) : [],
  };
}

export const draftOf = (window: GroupWindow): GroupDraft => ({
  note: window.Note,
  day: window.ProcDate ?? null,
  provider: window.ProvNum ?? null,
  procNums: window.ProcNums,
});

const hasSame = (one: readonly number[], other: readonly number[]) =>
  one.length === other.length && one.every((number) => other.includes(number));

/** Only what is another than before. */
export function changeOf(before: GroupWindow, now: GroupDraft): Omit<Schemas["ProcedureGroupNoteSave"], "ETags"> {
  return {
    ...(!isSame(before.Note, now.note) && { Note: now.note }),
    ...(now.day !== null && now.day !== before.ProcDate && { ProcDate: now.day }),
    ...(now.provider !== null && now.provider !== before.ProvNum && { ProvNum: now.provider }),
    ...(!hasSame(before.ProcNums, now.procNums) && { ProcNums: [...now.procNums] }),
  };
}

/** What is signed in the two boxes. */
interface TwoSignings {
  first?: Signing;
  second?: Signing;
}
const signaturesOf = (first: Signing | undefined, second: Signing | undefined) => ({
  ...(first?.signature && { Signature: first.signature }),
  ...(second?.signature && { Signature2: second.signature }),
});
const signersOf = (first: Signing | undefined, second: Signing | undefined) =>
  [first?.change.signer, second?.change.signer] as const;

export function useGroupNotes(PatNum: number) {
  const creating = useSave("createProcedureGroupNote");
  const changing = useSave("updateProcedureGroupNote");
  const removing = useSave("deleteProcedureGroupNote");
  const { screens, withNote, refused, done } = useChartSaves();
  const ask = useAsk();

  const create = async (
    draft: GroupDraft & { joined: readonly number[] },
    opened: readonly number[],
    { isLocked = false, first, second }: { isLocked?: boolean } & TwoSignings = {},
  ): Promise<boolean> => {
    const saved = await creating.save(
      {
        Body: {
          PatNum,
          ProcNums: [...draft.procNums],
          ProcNumsAtOpen: [...opened],
          // Left out, the API takes the practice's default note.
          ...(draft.note.trim() && { Note: draft.note, ProcNumsJoined: [...draft.joined] }),
          ...(draft.day && { ProcDate: draft.day }),
          ...(draft.provider && { ProvNum: draft.provider }),
          ...(isLocked && { IsLocked: true }),
          ...signaturesOf(first, second),
        },
      },
      { screens: screens(), signers: signersOf(first, second) },
    );
    if (!saved.ok) refused("Group Note", saved.error);
    else done("Group note: saved.");
    return saved.ok;
  };

  const save = async (
    before: GroupWindow,
    now: GroupDraft,
    { isLocked = false, first, second, mayType = true }: { isLocked?: boolean; mayType?: boolean } & TwoSignings = {},
  ): Promise<NoteSaved> => {
    const change = changeOf(before, now);
    const signatures = signaturesOf(first, second);
    const isSigned = Object.keys(signatures).length > 0;
    if (Object.keys(change).length === 0 && !isLocked && !isSigned) return { kind: "saved" };
    const Path = { ProcNum: before.ProcNum };
    const Body: Schemas["ProcedureGroupNoteSave"] = {
      ...change,
      // With a signature the text goes along, so that a newer note is seen; but not from somebody who may only sign in the second box.
      ...(isSigned && mayType && { Note: now.note }),
      ...signatures,
      ...(isLocked && { IsLocked: true }),
      ProcNoteNumSeen: before.ProcNoteNum ?? 0,
      ETags: { [before.ProcNum]: before.ETag },
    };
    const options = { screens: withNote(before.ProcNum), signers: signersOf(first, second) };
    let saved = await changing.save({ Path, Body }, options);
    if (!saved.ok && questionOf(saved.error)?.code === "signature_cleared") {
      const isYes = await ask({
        title: "Another user has signed this note",
        text: "Saving this note removes another user's signature from it. That user gets an alert.",
        yes: "Save, without the signature",
        no: "Go back",
      });
      if (!isYes) return { kind: "not" };
      saved = await changing.save({ Path, Body: { ...Body, ConfirmSignaturesCleared: true } }, options);
    }
    if (saved.ok) {
      done(isLocked ? "Group note: saved and locked." : "Group note: saved.");
      return { kind: "saved", ProcNoteNum: saved.data.ProcNoteNum ?? undefined };
    }
    if (questionOf(saved.error)?.code === "note_merge")
      try {
        return { kind: "merge", theirs: await readTheirs(before.ProcNum) };
      } catch (error) {
        refused("Group Note", error);
        return { kind: "not" };
      }
    refused("Group Note", saved.error);
    return { kind: isInDoubt(saved.error) ? "doubt" : "not" };
  };

  /** A locked one stays, struck out: then it is invalid. */
  const remove = async ({ ProcNum, ETag, IsLocked }: GroupWindow): Promise<boolean> => {
    const isYes = await ask({
      title: IsLocked ? "Invalidate" : "Delete",
      text: IsLocked ? "This group note stays in the Chart, marked as invalid." : "Delete this group note?",
      yes: IsLocked ? "Invalidate" : "Delete",
      isDanger: true,
    });
    if (!isYes) return false;
    const saved = await removing.save(
      { Path: { ProcNum }, ...(IsLocked && { Query: { Invalidate: true } }) },
      { etag: ETag, screens: screens() },
    );
    if (!saved.ok) refused("Group Note", saved.error);
    else done(IsLocked ? "Group note: invalid now." : "Group note: deleted.");
    return saved.ok;
  };

  return { create, save, remove, isSaving: creating.isSaving || changing.isSaving || removing.isSaving };
}
