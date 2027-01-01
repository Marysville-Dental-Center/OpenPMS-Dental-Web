// SPDX-License-Identifier: AGPL-3.0-or-later
// The narrative of a claim: where a payer wants one, the claim is sent once all of it stands in Claim Note, or goes along as a file of that name.
import { ApiError } from "../../../api/client";
import { inch, linesOn, notWritten, type Paper, textPdf } from "../text-pdf";
import { flagsOf, goesThroughApi } from "./claim-more";
import type { Data } from "./claim-rows";

/** As many letters a claim's note can have. */
export const longestNote = 400;

const plain: Readonly<Record<string, string>> = {
  "\u2018": "'",
  "\u2019": "'",
  "\u201c": '"',
  "\u201d": '"',
  "\u2013": "-",
  "\u2014": "-",
  "\u2011": "-",
  "\u2026": "...",
  "\u00a0": " ",
  "\u2022": "-",
};
const withPlain = (text: string): string => [...text].map((one) => plain[one] ?? one).join("");
/** The text as a claim's note: one paragraph, with the quotes and dashes that an electronic claim can carry. */
export const toNote = (text: string): string => withPlain(text).split(/\s+/).filter(Boolean).join(" ");

/** How many letters of the note reach the payer, by how the claim goes. What is sent in front of it takes its part. */
export function noteRoom({ Claim, Sending }: Pick<Data, "Claim" | "Sending">): number {
  const { Eformat, CommBridge, CanSendElect } = Sending;
  // On paper it is as much as the program keeps.
  if (!CanSendElect || !Eformat || Eformat === "None") return longestNote;
  const isLeftOut =
    Eformat !== "x837D_4010" &&
    (CommBridge === "DentiCal" || CommBridge === "ClaimConnect" || CommBridge === "OpenPmsApi");
  const before = Claim.AttachmentID && !isLeftOut ? Claim.AttachmentID.length + 1 : 0;
  const isShort = Eformat === "x837D_4010" || (Eformat.startsWith("x837") && (Claim.MedType ?? "Dental") === "Medical");
  return Math.max(0, (isShort ? 80 : Eformat === "Ramq" ? 200 : longestNote) - before);
}

/** All of it counts, by its letters and digits. */
const lettersOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const isInNote = (note: string | undefined, narrative: string): boolean =>
  lettersOf(note ?? "").includes(lettersOf(narrative));
export const isNarrativeFile = (name: string | undefined): boolean => /^\s*narrative/i.test(name ?? "");

export interface OpenNarrative {
  narrative: string;
  /** What is there, and the narrative behind it. */
  note: string;
  /** So many letters more than reach the payer with the note. It is never cut: a part of it doesn't count. */
  tooMany: number;
  /** The note can have it: the claim is sent once all of it stands there, also where less reaches the payer. */
  fits: boolean;
  /** So many letters of the note reach the payer. */
  room: number;
  /** Why it can't go along as a file. */
  noFile: string | undefined;
}
const goesByMail = ({ Claim }: Pick<Data, "Claim">) => flagsOf(Claim.AttachedFlags).includes("Mail");
/** Why a narrative can't go along with this claim as a file. */
export const whyNoFile = (data: Pick<Data, "Claim" | "Sending">): string | undefined =>
  !goesThroughApi(data)
    ? "The files of this claim don't go with it."
    : goesByMail(data)
      ? "The attachments of this claim go by mail. Choose Electronically at the attachments first."
      : undefined;

/** Nothing for a preauthorization, which waits for none, where there is none, where it stands in the note or goes along already, and once the claim was sent. */
export function openNarrative(data: Data): OpenNarrative | undefined {
  const { Claim, Attachments } = data;
  const narrative = Claim.Narrative?.trim() ?? "";
  const isOut = Claim.ClaimStatus === "S" || Claim.ClaimStatus === "R" || Claim.ClaimType === "PreAuth";
  if (!lettersOf(narrative) || isOut || isInNote(Claim.ClaimNote, narrative)) return undefined;
  const isByMail = goesByMail(data);
  if (!isByMail && Attachments.some((one) => isNarrativeFile(one.DisplayedFileName))) return undefined;
  const note = [Claim.ClaimNote?.trim(), toNote(narrative)].filter(Boolean).join(" ");
  const room = noteRoom(data);
  return {
    narrative,
    note,
    room,
    tooMany: Math.max(0, note.length - room),
    fits: note.length <= longestNote,
    noFile: whyNoFile(data),
  };
}

export interface Waiting {
  text: string;
  address: string;
}
/** A claim isn't sent before its attachments are finished: the refusal names the procedures that wait, or the claims whose narrative does. */
export function waitsFor(error: unknown, ClaimNum: number): readonly Waiting[] {
  if (!(error instanceof ApiError) || error.code !== "attachments_incomplete") return [];
  return (error.problem.references ?? []).flatMap(({ kind, num, name, text, withheld }) => {
    const shown = (!withheld && name) || text;
    if (kind === "Procedure") return [{ text: `Open ${shown}`, address: `/procedures/${num}` }];
    return kind === "Claim" && num !== ClaimNum ? [{ text: `Open ${shown}`, address: `/claims/${num}` }] : [];
  });
}

const letter: Paper = {
  width: 8.5 * inch,
  height: 11 * inch,
  margin: inch,
  size: 11,
  lineHeight: 15,
};
/** Letters that the file can't show, each once: question marks stand there. */
export const lettersNotShown = (narrative: string): readonly string[] => notWritten(withPlain(narrative));
/** By its name it is known as the narrative. */
export const narrativeFile = (narrative: string): File =>
  new File([textPdf(linesOn(withPlain(narrative), letter, { byWords: true }), letter)], "Narrative.pdf", {
    type: "application/pdf",
  });
