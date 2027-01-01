// SPDX-License-Identifier: AGPL-3.0-or-later
// The files that go along with a claim: what is there, what is added, and what a save sends of them.
import type { Operations, Schemas } from "../../../api/types";
import { flagsOf } from "./claim-more";
import type { Data } from "./claim-rows";
import { isNarrativeFile } from "./narrative";

export type Kind = NonNullable<NonNullable<Schemas["ClaimEditSave"]["Attachments"]>[number]["ImgType"]>;
export interface Attached {
  key: string;
  name: string;
  /** In the practice's store. */
  ActualFileName: string;
  ImageReferenceId: number;
  ImgType: Kind | null;
  /** A stored one is read from the API; a new one is here. */
  ClaimAttachNum?: number | undefined;
  file?: File;
}

export const attachedOf = ({ Attachments }: Pick<Data, "Attachments">): readonly Attached[] =>
  Attachments.map((one, at) => ({
    key: `stored ${one.ClaimAttachNum ?? at}`,
    name: one.DisplayedFileName ?? "",
    ActualFileName: one.ActualFileName ?? "",
    ImageReferenceId: one.ImageReferenceId ?? 0,
    ImgType: one.ImgType ?? null,
    ClaimAttachNum: one.ClaimAttachNum,
  }));

/** By how it begins, whatever it calls itself. Nothing else can be printed with a claim. */
export async function kindOf(file: Blob): Promise<"pdf" | "image/png" | "image/jpeg" | "image/gif" | null> {
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
  if (head.includes("%PDF-")) return "pdf";
  if (head.startsWith("\x89PNG\r\n")) return "image/png";
  if (head.startsWith("\xff\xd8\xff")) return "image/jpeg";
  return /^GIF8[79]a/.test(head) ? "image/gif" : null;
}

const endings = { pdf: "pdf", "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif" } as const;
/** A name that ends as the file is. Without it nobody could open it there. */
export function nameFor(name: string, kind: keyof typeof endings): string {
  const ending = endings[kind];
  const isRight = new RegExp(kind === "image/jpeg" ? "\\.jpe?g$" : `\\.${ending}$`, "i").test(name);
  return isRight ? name.slice(-255) : `${name.replace(/\.[^.]*$/, "").slice(0, 250) || "image"}.${ending}`;
}

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");
/** As `uploadClaimAttach` takes it. The same one sent again is stored once. */
export async function uploadForm(ClaimNum: number, file: File): Promise<Operations["uploadClaimAttach"]["Body"]> {
  const Sha256 = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const attach = { ClaimNum, DisplayedFileName: file.name, FileKey: crypto.randomUUID(), Sha256 };
  const form = new FormData();
  form.append("Attach", new Blob([JSON.stringify(attach)], { type: "application/json" }));
  form.append("File", file);
  return form;
}

/** What a save sends, or nothing when all is as it was. The list is sent whole: what isn't in it is taken off the claim. */
export function attachmentsBody(
  { Claim, Attachments }: Pick<Data, "Claim" | "Attachments">,
  now: readonly Attached[],
  narrative: string,
): Schemas["ClaimEditSave"] | undefined {
  const before = attachedOf({ Attachments });
  const textOf = (all: readonly Attached[]) =>
    JSON.stringify(all.map(({ name, ActualFileName }) => [name, ActualFileName]));
  const isListed = textOf(before) !== textOf(now);
  const isTold = narrative !== (Claim.Narrative ?? "");
  if (!isListed && !isTold) return undefined;
  const added = now.filter(({ file }) => file !== undefined).length;
  // The box of the claim form that counts the radiographs, as in the Windows app.
  const Radiographs = Math.min(255, (Claim.Radiographs ?? 0) + added);
  // A narrative that goes along as a file is named among what is attached.
  const isNamed = now.some(({ file, name }) => file !== undefined && isNarrativeFile(name));
  const flags = flagsOf(Claim.AttachedFlags);
  const AttachedFlags = isNamed && !flags.includes("Note") ? ["Note", ...flags].join(",") : undefined;
  return {
    Claim: {
      ...(isTold && { Narrative: narrative }),
      ...(added > 0 && { Radiographs }),
      ...(AttachedFlags && { AttachedFlags }),
    },
    ...(isListed && {
      Attachments: now.map(({ name, ActualFileName, ImageReferenceId, ImgType }) => ({
        DisplayedFileName: name,
        ActualFileName,
        ImageReferenceId,
        ImgType,
      })),
    }),
  };
}
