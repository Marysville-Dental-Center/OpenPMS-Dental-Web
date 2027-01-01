// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether a note may be typed, added to or signed, as far as it is known beforehand, so that one is told before one types (ProcNoteEditing and
// GroupNotes in the Windows app). The API judges again with the save.
import type { Schemas } from "../../../api/types";
import { permissionName, type Rights } from "../../../app/rights";
import { type Blocked, blockedText } from "../../../ui/Button";
import type { Lists } from "../lists";
import type { Line, ProcNote } from "../rows";

type Status = Schemas["ProcStatOfRow"];
/** What is asked about the person. */
type Asked = Pick<Rights, "missing" | "missingAny">;

export const inAudit = "Audit mode: notes are read-only.";
export const isLockedText = "Locked: use Append... to add to the note.";

const isBlocked = (blocked: Blocked) => blockedText(blocked) !== undefined;
const done: ReadonlySet<Status> = new Set<Status>(["C", "EC", "EO"]);

/** What a note needs to be known by. */
export interface NoteFacts {
  isGroupNote: boolean;
  status: Status;
  isLocked: boolean;
  day: string | null;
  dayOfEntry: string | null;
  /** Of a group note: the statuses of its procedures. */
  attached: readonly Status[];
  /** Who has signed in the first and in the second box. */
  signers: readonly number[];
}

export function factsOf({ row, isGroupNote }: Line, statusOf: (ProcNum: number) => Status | undefined): NoteFacts {
  const procedure = row.Procedure;
  const newest: ProcNote | undefined = procedure?.Notes?.[0];
  return {
    isGroupNote,
    status: procedure?.ProcStatus ?? "D",
    isLocked: Boolean(procedure?.IsLocked),
    day: row.Date,
    dayOfEntry: procedure?.DateEntryC ?? null,
    attached: (procedure?.GroupProcNums ?? []).flatMap((one) => statusOf(one) ?? []),
    signers: [
      ...(newest?.IsSigned && newest.UserNum ? [newest.UserNum] : []),
      ...(newest?.IsSigned2 && newest.UserNum2 ? [newest.UserNum2] : []),
    ],
  };
}

/** A group note counts as done when one of its procedures is, or when it has none. */
function ofGroupNote({ attached, day, dayOfEntry }: NoteFacts, { missing }: Asked): Blocked {
  const isDone = attached.length === 0 || attached.some((status) => done.has(status));
  return isDone
    ? missing("ProcCompleteNote", { day: day ?? undefined })
    : missing("ProcDelete", { day: dayOfEntry ?? undefined });
}

const noteUser = ({ missingAny }: Asked): Blocked => missingAny(["ProcedureNoteFull", "ProcedureNoteUser"]);

const signedByOther = `Signed by another user: you need "${permissionName("GroupNoteEditSigned")}" to change it.`;

/** Nothing when the person may change the text. A locked note is added to, by who could change it otherwise. */
function forText(facts: NoteFacts, UserNum: number, rights: Asked): Blocked {
  const { missing } = rights;
  const isOthers = facts.signers.some((signer) => signer !== UserNum);
  if (facts.isGroupNote) {
    const own = ofGroupNote(facts, rights);
    if (isBlocked(own)) return own;
    if (!isOthers) return {};
    const signed = missing("GroupNoteEditSigned");
    return signed.needs ? { why: signedByOther } : signed;
  }
  const typing = noteUser(rights);
  if (isBlocked(typing)) return typing;
  if (isOthers && isBlocked(missing("ProcedureNoteFull")))
    return { why: "Signed by another user: you may change only your own or unsigned notes." };
  if (facts.status === "C") return missing("ProcCompleteNote", { day: facts.day ?? undefined });
  return facts.status === "EC" || facts.status === "EO"
    ? missing("ProcExistingEdit", { day: facts.dayOfEntry ?? undefined })
    : {};
}

export function whyNotType(facts: NoteFacts, isAudit: boolean, UserNum: number, rights: Asked): Blocked {
  if (isAudit) return { why: inAudit };
  if (facts.status === "D") return { why: "It was deleted or made invalid." };
  if (facts.isLocked) return { why: isLockedText };
  // The save of a note asks for one of these two, whichever note it is.
  const typing = noteUser(rights);
  return isBlocked(typing) ? typing : forText(facts, UserNum, rights);
}

/** Its day, provider and procedures: as for changing a procedure, done or planned by what is attached. */
export function whyNotRearrange(facts: NoteFacts, isAudit: boolean, UserNum: number, rights: Asked): Blocked {
  const text = whyNotType(facts, isAudit, UserNum, rights);
  if (isBlocked(text)) return text;
  const { missing } = rights;
  const isDone = facts.attached.length === 0 || facts.attached.some((status) => done.has(status));
  return isDone
    ? missing("ProcCompleteEdit", { day: facts.day ?? undefined })
    : missing("ProcDelete", { day: facts.dayOfEntry ?? undefined });
}

export function whyNotAppend(facts: NoteFacts, isAudit: boolean, UserNum: number, rights: Asked): Blocked {
  if (isAudit) return { why: inAudit };
  if (!facts.isLocked) return { why: "Only a locked note is added to." };
  return forText(facts, UserNum, rights);
}

/**
 * The second box of a group note. Who signs there changes no text, so somebody else's signature in the first one doesn't stand in the way; one
 * in this box does.
 */
export function whyNotSecond(
  facts: NoteFacts,
  second: number | null,
  isAudit: boolean,
  UserNum: number,
  rights: Asked,
): Blocked {
  const text = whyNotType({ ...facts, signers: [] }, isAudit, UserNum, rights);
  if (isBlocked(text) || second === null || second === UserNum) return text;
  return isBlocked(rights.missing("GroupNoteEditSigned")) ? { why: signedByOther } : {};
}

export const sameSigner = "The second signature must be made by a different user than the first signature.";
export const promptsLeft =
  "Remaining auto note prompts must be completed to sign this note. Use Edit Auto Note to resume.";

/** Left open when an auto note was inserted: [Prompt:"Shade"] */
export const hasPrompts = (note: string): boolean => /\[Prompt:"[a-zA-Z_0-9 ]+"\]/.test(note);

export interface SignAbout {
  isAudit: boolean;
  UserNum: number;
  rights: Asked;
  /** Who may sign at all. */
  maySign: boolean;
  /** The practice wants the prompts answered first. */
  blocksPrompts: boolean;
  hasDraft: boolean;
}

/** Why this note isn't signed, in the words of Sign Note. Null when it will be. */
export function whyNotSign(facts: NoteFacts, note: string, about: SignAbout): string | null {
  const { isAudit, UserNum, rights, maySign, blocksPrompts, hasDraft } = about;
  if (!maySign) return "Notes can only be signed by providers.";
  if (hasDraft) return "The note has unsaved changes in its row: save them first.";
  const why = blockedText(whyNotType(facts, isAudit, UserNum, rights));
  if (why) return why;
  if (facts.signers.length > 0) return "Is signed already";
  if (!note.trim()) return "Has no note";
  return blocksPrompts && hasPrompts(note) ? promptsLeft : null;
}

/** Where the practice lets only providers sign, a user needs to be one. */
export const maySignNotes = (lists: Lists, UserNum: number): boolean =>
  !lists.isOn("NotesProviderSignatureOnly") || Boolean(lists.user(UserNum)?.ProvNum);
