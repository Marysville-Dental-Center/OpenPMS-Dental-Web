// SPDX-License-Identifier: AGPL-3.0-or-later
// What a text leads to: web addresses, patients and tasks by number, and paths of files.

export type Found =
  | { kind: "web"; text: string; address: string }
  | { kind: "path"; text: string }
  | { kind: "patient" | "task"; text: string; number: number };
export type Piece = string | Found;

const web = /(?<![@\w.])(?:https?:\/\/)?(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,4}(?:[/:]\S*)?\b(?![\\@])/g;
const path = /(?:\\\\[\w.$-]+|\b[a-zA-Z]:)(?:[\\/](?![\\/])[^\\/:*?"<>|,;\r\n]+)+/g;
const numbered = /(patnum|tasknum):(\d+)/gi;
/** Ends of names that look like a web address and are a file's. */
const files =
  /\.(?:docx?|xlsx?|pdf|txt|csv|rtf|jpe?g|png|gif|bmp|tiff?|dcm|zip|exe|dll|xml|html?|msg|eml|wav|mp3|mp4)$/i;

/** Takes out of the texts what the pattern finds, and leaves the rest around it. */
function split(pieces: readonly Piece[], pattern: RegExp, read: (match: RegExpMatchArray) => Found | undefined) {
  return pieces.flatMap((piece): readonly Piece[] => {
    if (typeof piece !== "string") return [piece];
    const parts: Piece[] = [];
    let at = 0;
    for (const match of piece.matchAll(pattern)) {
      const found = read(match);
      if (!found) continue;
      parts.push(piece.slice(at, match.index), found);
      at = match.index + found.text.length;
    }
    return [...parts, piece.slice(at)].filter((one) => one !== "");
  });
}

/** The whole text again, with what leads somewhere set apart. */
export function piecesOf(text: string): readonly Piece[] {
  const withPaths = split([text], path, ([found]) => ({ kind: "path", text: found.trimEnd() }));
  const withNumbers = split(withPaths, numbered, ([found, word = "", digits]) => ({
    kind: word.toLowerCase() === "patnum" ? "patient" : "task",
    text: found,
    number: Number(digits),
  }));
  return split(withNumbers, web, ([found]) => {
    const name = found.replace(/[.)]+$/, "");
    const isWeb = /^https?:/i.test(name);
    if (!isWeb && !/^www\./i.test(name) && files.test(name)) return undefined;
    return { kind: "web", text: name, address: isWeb ? name : `http://${name}` };
  });
}
