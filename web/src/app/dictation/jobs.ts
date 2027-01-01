// SPDX-License-Identifier: AGPL-3.0-or-later
// A dictation on its way: where it is, why it waits, what failed, and where its words go. The words are those of the Windows app.
import type { Schemas } from "../../api/types";
import { type Day, shortDate } from "../../ui/dates";

export type Job = Schemas["SpeechJob"];
export type Transcriber = Schemas["SpeechTranscriber"];
export type Place = Schemas["SpeechPlace"];

// ---- Where its words go ---------------------------------------------------------------------------------------------------------------

/** The notes that take a dictation, by the names that the Windows app keeps with a job, so that either program finds the other's. */
const windows = {
  ProcedureNote: "FormProcEdit",
  GroupNote: "FormProcGroup",
  AppendNote: "FormProcNoteAppend",
} as const;
export type NoteKind = keyof typeof windows;
export const notePlace = (kind: NoteKind, ProcNum: number | null): Place => ({
  Window: windows[kind],
  Field: "Note",
  ...(ProcNum && { Keys: { ProcNum } }),
});
/** What is dictated as a list or an order, not as a note: of a kind of its own, and kept under the Chart as the Windows app does it. */
const lists = { MedHistory: "Medical history", LabSlip: "Lab case", NextSteps: "Next steps" } as const;
const listFields = { MedHistory: "MedHistory", LabSlip: "LabCase", NextSteps: "NextSteps" } as const;
export type ListKind = keyof typeof lists;
export const listPlace = (kind: ListKind): Place => ({ Window: "ControlChart", Field: listFields[kind] });
export const isList = (kind: Job["Kind"]): kind is ListKind => kind in lists;

const names: Readonly<Record<string, string>> = {
  FormProcEdit: "Procedure note",
  FormProcGroup: "Group note",
  FormProcNoteAppend: "Added to a signed note",
};
export const isVisit = ({ Kind }: Pick<Job, "Kind">): boolean => Kind === "Ambient";
export const whereOf = (job: Pick<Job, "Kind" | "Place">): string =>
  isVisit(job) ? "Recorded visit" : isList(job.Kind) ? lists[job.Kind] : (names[job.Place.Window] ?? "Dictation");

/** Two places are the same when window, field and record are. */
export const placeKey = (PatNum: number, { Window, Field, Keys = {} }: Place): string =>
  JSON.stringify([PatNum, Window, Field ?? "", Object.entries(Keys).toSorted()]);

// ---- On its way -----------------------------------------------------------------------------------------------------------------------

/** What the transcription computer's state says; empty when it is ready, or nothing is known. */
export function transcriberWords(one: Transcriber | undefined): string {
  const states: Partial<Record<Transcriber["State"], string>> = {
    Loading: "The transcription computer is getting ready.",
    PausedForOtherProgram:
      "The transcription computer is busy with another program. Your recording will be transcribed when it is free.",
    Offline: "The transcription computer is off. Your recording is kept and will be transcribed when it is back.",
  };
  const unreachable =
    one?.Problem === "FolderUnreachable"
      ? "The transcription computer cannot reach the dictation folder. Tell whoever looks after the network."
      : "";
  return [one && states[one.State], unreachable].filter(Boolean).join(" ");
}

export interface Failure {
  text: string;
  canRetry: boolean;
}
export function failureOf(reason: string | undefined): Failure {
  switch (reason) {
    case "no_speech":
      return { text: "Nothing was heard in the recording.", canRetry: false };
    case "missing_file":
      return { text: "The recording could not be reached.", canRetry: true };
    case "wrong_hash":
    case "bad_format":
    case "bad_name":
    case "outside_folder":
      return { text: "The recording could not be read. Dictate it again.", canRetry: false };
    case "too_long":
      return { text: "The recording is too long to transcribe. Dictate it again in shorter parts.", canRetry: false };
    default:
      return { text: "The transcription computer could not finish it.", canRetry: true };
  }
}

const closed: Partial<Record<Job["State"], string>> = {
  Accepted: "This dictation was already added to a note.",
  Discarded: "This dictation was already thrown away.",
  Expired: "This dictation was not reviewed in time and was deleted.",
};
export const isClosed = ({ State }: Pick<Job, "State">): boolean => State in closed;
export const closedWords = ({ State }: Pick<Job, "State">): string => closed[State] ?? "";

export function stateWords(job: Pick<Job, "State" | "Failure">): string {
  if (job.State === "Ready") return "Ready to review";
  if (job.State === "Transcribing") return "Being transcribed";
  if (job.State === "Failed") return failureOf(job.Failure?.Reason).text;
  return closed[job.State] ?? "Waiting to be transcribed";
}

/** From two days before: "Deleted on 12/28/2026 if not reviewed". */
export function deletedWords(
  { DateTimeExpires }: Pick<Job, "DateTimeExpires">,
  now: number,
  dayOf: (moment: string) => Day,
) {
  const left = Date.parse(DateTimeExpires) - now;
  return left > 2 * 86_400_000 || Number.isNaN(left)
    ? ""
    : `Deleted on ${shortDate(dayOf(DateTimeExpires))} if not reviewed`;
}

/** One's own are those that one recorded, and those in which one speaks, while somebody else was signed in. */
export const isMine = (job: Pick<Job, "AuthorUserNum" | "ProvNum">, UserNum: number, ProvNum: number | null): boolean =>
  job.AuthorUserNum === UserNum || (ProvNum !== null && job.ProvNum === ProvNum);

// ---- Into the note --------------------------------------------------------------------------------------------------------------------

/** The words come from outside: no character that isn't one, and every line end the same. */
export const plain = (text: string | null | undefined): string =>
  (text ?? "")
    .replace(/\r\n?/g, "\n")
    .replaceAll("\t", " ")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: these are what is taken out
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, "");

/** What goes in at the cursor, with a space or a new line where the text beside it needs one. */
export function fitted(note: string, at: number, dictated: string): string {
  const words = plain(dictated).trim();
  if (!words) return "";
  const gap = words.includes("\n") ? "\n" : " ";
  const [before, after] = [note[at - 1], note[at]];
  const first = before === undefined || /\s/.test(before) || (gap === " " && "([{/\"'".includes(before)) ? "" : gap;
  const last = after === undefined || /\s/.test(after) || (gap === " " && ".,;:!?)]}".includes(after)) ? "" : gap;
  return first + words + last;
}

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
export interface Insert {
  JobNum: number;
  DraftKind: Schemas["SpeechDraftKind"] | null;
  text: string;
}
/**
 * Which dictations are done now that the note is saved: those of whose words at least half are still in it, beside what stood there before. Any
 * other was taken out again, and stays with those that wait: to accept one deletes its text and its recording.
 */
export function acceptedOf(inserts: readonly Insert[], before: string, saved: string): readonly Insert[] {
  const counts = new Map<string, number>();
  for (const word of wordsOf(saved)) counts.set(word, (counts.get(word) ?? 0) + 1);
  const take = (word: string) => {
    const count = counts.get(word) ?? 0;
    if (count > 0) counts.set(word, count - 1);
    return count > 0;
  };
  wordsOf(before).forEach(take);
  return inserts.filter(({ text }) => {
    // Prompts that are still open are replaced by answers, so they don't count.
    const words = wordsOf(text.replace(/\[Prompt:"[^"]*"\]/g, " "));
    const kept = words.filter(take).length;
    return kept > 0 && kept * 2 >= words.length;
  });
}
