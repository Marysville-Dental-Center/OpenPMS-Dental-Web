// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads a message as it came (RawEmailIn): its formatted part, its text, and which pictures belong inside. The API keeps it with the
// attachments' content taken out, and only there stands what was formatted: BodyText of a received message is its plain part. Translated from
// EmailMessages (GetMimePartsForMimeTypes, GetMimeFileName, ProcessMimeTextPart), which read it with a library.

/** A picture that the formatted part may name by `id` ("cid:…"). `content` is there only when it was never taken out. */
export interface Inside {
  id: string;
  name: string;
  content: string;
}
export interface Came {
  /** Null: nothing in it is formatted. */
  html: string | null;
  text: string;
  pictures: Inside[];
  /** Nothing of it can be read here. */
  isEncrypted: boolean;
}
interface Part {
  type: string;
  charset: string;
  encoding: string;
  disposition: string;
  name: string;
  id: string;
  body: string;
}

/** More than any honest message has. */
const mostParts = 500;
const mostLevels = 20;

const bytesOf = (letters: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(letters, (one) => one.charCodeAt(0) & 255);

function inCharset(bytes: Uint8Array, charset: string): string {
  for (const name of [charset || "utf-8", "utf-8", "windows-1252"])
    try {
      return new TextDecoder(name, { fatal: name !== "windows-1252" }).decode(bytes);
    } catch {
      // Not in it, or a name that the browser doesn't know: the next.
    }
  return "";
}

/** What can't be read of it is left out. */
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const clean = text.replace(/[^A-Za-z\d+/]/g, "");
  return bytesOf(atob(clean.slice(0, clean.length - (clean.length % 4 === 1 ? 1 : 0))));
}

const fromQuoted = (text: string): Uint8Array =>
  bytesOf(
    text
      .replace(/[ \t]+$/gm, "")
      .replace(/=\n/g, "")
      .replace(/=([\da-f]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16))),
  );

/** "=?utf-8?Q?R=C3=B6ntgen?=" in a name. */
const words = (text: string): string =>
  text
    .replace(/(\?=)\s+(?==\?)/g, "$1")
    .replace(/=\?([^?\s]{1,40})\?([bq])\?([^?\s]*)\?=/gi, (_, charset, how, said) =>
      inCharset(/b/i.test(how) ? fromBase64(said) : fromQuoted(said.replaceAll("_", " ")), charset),
    );

/** One line of the head: its value, and what follows after each `;`, also in pieces and with a charset (RFC 2231). */
function valued(line: string): { value: string; more: Record<string, string> } {
  const more: Record<string, string> = {};
  const pieces: Record<string, string> = {};
  const value = /^[^;]*/.exec(line)?.[0].trim().toLowerCase() ?? "";
  for (const [, name = "", quoted, bare = ""] of line.matchAll(
    /;\s*([\w*-]+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;\s]*))/g,
  )) {
    const said = quoted === undefined ? bare : quoted.replace(/\\(.)/g, "$1");
    const [, first = "", , isCoded] = /^([^*]+)(\*\d+)?(\*)?$/.exec(name.toLowerCase()) ?? [];
    if (name.includes("*")) pieces[first] = `${pieces[first] ?? ""}${isCoded ? said : said.replaceAll("%", "%25")}`;
    else more[first] = words(said);
  }
  for (const [name, said] of Object.entries(pieces)) {
    const [, charset = "", text = said] = /^([\w-]*)'[^']*'(.*)$/s.exec(said) ?? [];
    const letters = text.replace(/%([\da-f]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
    more[name] ??= inCharset(bytesOf(letters), charset);
  }
  return { value, more };
}

/** As CleanReceivedFileName: without folders, and with "_" for what a file's name can't hold. */
export const cleaned = (name: string): string =>
  name
    .slice(Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\")) + 1)
    // biome-ignore lint/suspicious/noControlCharactersInRegex: they are among what a name can't hold
    .replace(/[\x00-\x1f"<>|:*?]/g, "_")
    .trim();

function partOf(raw: string): { part: Part; boundary: string } {
  const end = raw.startsWith("\n") ? 0 : raw.indexOf("\n\n");
  const head = (end < 0 ? raw : raw.slice(0, end)).replace(/\n[ \t]+/g, " ");
  const line = (name: string) => valued(new RegExp(`^${name}:(.*)$`, "im").exec(head)?.[1] ?? "");
  const type = line("content-type");
  const disposition = line("content-disposition");
  return {
    part: {
      type: type.value || "text/plain",
      charset: type.more.charset ?? "",
      encoding: line("content-transfer-encoding").value,
      disposition: disposition.value,
      name: cleaned(type.more.name || disposition.more.filename || ""),
      id: (/^content-id:\s*<?([^>\n]*)/im.exec(head)?.[1] ?? "").trim(),
      body: end < 0 ? "" : raw.slice(end + (end === 0 ? 1 : 2)),
    },
    boundary: type.value.startsWith("multipart/") ? (type.more.boundary ?? "") : "",
  };
}

function leavesOf(raw: string, leaves: Part[] = [], level = 0): Part[] {
  const { part, boundary } = partOf(raw);
  if (!boundary || level === mostLevels) {
    leaves.push(part);
    return leaves;
  }
  let piece: string[] | null = null;
  const done = () => {
    if (piece && leaves.length < mostParts) leavesOf(piece.join("\n"), leaves, level + 1);
    piece = null;
  };
  for (const line of part.body.split("\n")) {
    const mark = line.startsWith("--") ? line.trimEnd() : "";
    if (mark === `--${boundary}`) {
      done();
      piece = [];
    } else if (mark === `--${boundary}--`) {
      done();
      break;
    } else piece?.push(line);
  }
  done();
  return leaves;
}

/** Each letter of `raw` is a byte, or the text was read already before it was stored (by its charset): then it stays as it is. */
function textIn({ body, encoding, charset }: Part): string {
  if (encoding === "base64") return inCharset(fromBase64(body), charset);
  if (encoding === "quoted-printable") return inCharset(fromQuoted(body), charset);
  if (/[\u0100-\uffff]/.test(body)) return body;
  for (const name of [charset || "utf-8", "utf-8"])
    try {
      return new TextDecoder(name, { fatal: true }).decode(bytesOf(body));
    } catch {
      // As above.
    }
  return body;
}

export function readCame(raw: string): Came {
  const leaves = leavesOf(raw.replace(/\r\n?/g, "\n"));
  const html = leaves.find(({ type, disposition }) => type === "text/html" && disposition !== "attachment");
  return {
    html: html ? textIn(html) : null,
    text: leaves
      .filter(({ type, disposition }) => type === "text/plain" && !disposition)
      .map(textIn)
      .join("\n"),
    pictures: leaves
      .filter(({ type, id }) => id && (type.startsWith("image/") || type === "application/octet-stream"))
      .map(({ id, name, body, encoding }) => ({ id, name, content: encoding === "base64" ? body.trim() : "" })),
    isEncrypted: leaves.length === 1 && /^application\/(?:x-)?pkcs7-mime$/.test(leaves[0]?.type ?? ""),
  };
}
