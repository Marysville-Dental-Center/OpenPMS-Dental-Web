// SPDX-License-Identifier: AGPL-3.0-or-later
// The pictures that came inside a message, as files for its frame. Only what begins as a picture is one, whatever it calls itself.
import type { Schemas } from "../../../../api/types";
import { kindOf } from "../images";
import { cleaned, fromBase64, type Inside } from "./mime";

type Attach = Schemas["EmailAttach"];

/** Which attachment a picture was taken out into: by its name, and of several with one name in their order. */
function attachOf(one: Inside, all: readonly Inside[], files: readonly Attach[]): Attach | undefined {
  const isOne = (name: string) => cleaned(name).toLowerCase() === one.name.toLowerCase();
  const same = files.filter(({ DisplayedFileName = "" }) => isOne(DisplayedFileName));
  return same[all.filter(({ name }) => isOne(name)).indexOf(one)] ?? same[0];
}

function inAddress(source: string): Uint8Array<ArrayBuffer> | null {
  const [, isBase64, said = ""] = /^data:[^,]{0,200}?(;base64)?,(.*)$/is.exec(source) ?? [];
  return isBase64 ? fromBase64(said) : null;
}

/** Null when there is none, or when it is no picture. */
export async function pictureOf(
  source: string,
  all: readonly Inside[],
  files: readonly Attach[],
  read: (EmailAttachNum: number) => Promise<Blob>,
): Promise<Blob | null> {
  let file: Blob | null = null;
  const inIt = inAddress(source);
  if (inIt) file = new Blob([inIt]);
  else {
    const named = /^cid:(.*)$/is.exec(source)?.[1] ?? "";
    let id = named;
    try {
      id = decodeURIComponent(named);
    } catch {
      // It has a "%" of its own.
    }
    const one = all.find((other) => other.id === id || other.id === named);
    if (!one) return null;
    const { EmailAttachNum } = attachOf(one, all, files) ?? {};
    if (one.content) file = new Blob([fromBase64(one.content)]);
    else if (EmailAttachNum !== undefined) file = await read(EmailAttachNum);
  }
  const kind = file && (await kindOf(file));
  return file && kind && kind !== "pdf" ? new Blob([file], { type: kind }) : null;
}
