// SPDX-License-Identifier: AGPL-3.0-or-later
// A stored signature as it was drawn. After SignatureBox.cs (SetSigString, OnPaint): it is encrypted with the text of what was signed, so it opens
// only as long as that is the same.
import type { Schemas } from "../../api/types";
import { type Stroke, signatureSize } from "../../ui/SignatureBox";

export type Signature =
  { is: "drawn"; strokes: Stroke[]; width: number; height: number } | { is: "typed"; text: string };

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (one) => one.charCodeAt(0));

async function decrypt(signature: string, keyText: string): Promise<string | null> {
  try {
    const key = await crypto.subtle.importKey("raw", bytesOf(keyText), "AES-CBC", false, ["decrypt"]);
    const open = await crypto.subtle.decrypt({ name: "AES-CBC", iv: new Uint8Array(16) }, key, bytesOf(signature));
    return new TextDecoder("utf-8", { fatal: true }).decode(open);
  } catch {
    // Another key: what was signed has changed.
    return null;
  }
}

/** In place of two points of a drawing, before a name that somebody has signed with by a button. */
const LEAST = -2147483648;
const TYPED = `${LEAST},${LEAST};${LEAST},${LEAST};`;

/** Null when it isn't one. */
export function read(text: string): Signature | null {
  const points = text.split(";").map((one) => one.split(",").map(Number));
  if (points.some((one) => one.length !== 2 || one.some((number) => !Number.isFinite(number)))) return null;
  if (text.startsWith(TYPED)) {
    const bytes = points.flat().filter((one) => one > LEAST);
    return { is: "typed", text: new TextDecoder().decode(Uint8Array.from(bytes)) };
  }
  const strokes: [number, number][][] = [[]];
  // 0,0 is the pen that was lifted.
  for (const [x = 0, y = 0] of points) x === 0 && y === 0 ? strokes.push([]) : strokes.at(-1)?.push([x, y]);
  const drawn = strokes.filter((one) => one.length > 1);
  if (drawn.length === 0) return null;
  const all = drawn.flat();
  return {
    is: "drawn",
    strokes: drawn,
    // The box may have been larger than today's.
    width: Math.max(signatureSize.width, ...all.map(([x]) => x + 1)),
    height: Math.max(signatureSize.height, ...all.map(([, y]) => y + 1)),
  };
}

/** Null when it can't be opened: what was signed has changed, or a signature pad has made it. */
export async function openSignature(
  signature: string,
  { KeyText, KeyTextWithoutFile }: Pick<Schemas["DocumentSignatureState"], "KeyText" | "KeyTextWithoutFile">,
): Promise<Signature | null> {
  // The second is that of older versions.
  for (const key of [KeyText, KeyTextWithoutFile]) {
    const text = key ? await decrypt(signature, key) : null;
    const signed = text === null ? null : read(text);
    if (signed) return signed;
  }
  return null;
}
