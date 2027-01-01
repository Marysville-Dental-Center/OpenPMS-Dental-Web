// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's letter prints the greeting and the signature itself. When the language model writes them all the same, they are taken off, as in
// DocumentDraftReader.cs of the Windows app. A sentence that goes on after such words is the letter's: "Thank you, and please ...".
import { type Names, takenOut, tokens } from "./request";

const greeting = /^(?:dear|hello|hi)\b(?:[^.\r\n]|(?<=\b(?:dr|mr|mrs|ms|prof|[a-z]))\.)*[,:]$/i;
const closing =
  /^(?:(?:very\s+)?sincerely(?:\s+yours)?|(?:(?:with\s+)?(?:kind|best|warm|warmest)\s+)?regards|respectfully(?:\s+yours)?|yours\s+(?:sincerely|truly|faithfully)|(?:many\s+)?thanks|thank\s+you)\s*(?:[,\r\n]|$)/i;
const signatureWord =
  /^(?:\p{Lu}[\p{L}\p{N}'\u2019.-]*|de|der|den|van|von|la|di|del|da|the|and|at|of|your|doctor|dentist|provider|hygienist|practice|office|team|staff|&)$/u;

const isGreeting = (text: string): boolean =>
  text.length <= 80 &&
  // "Dear Doctor", its comma forgotten.
  greeting.test(/^dear /i.test(text) && !/[,:]$/.test(text) ? `${text},` : text) &&
  text.split(/\s+/).length <= 6;

/** A closing with nothing after it but a name or a title. */
function isSignature(text: string, names: Names): boolean {
  const match = closing.exec(text);
  if (!match || text.length > 160) return false;
  const known = [...Object.values(tokens), names.doctor, names.practice, names.phone, ...Object.keys(takenOut)]
    .filter(Boolean)
    .sort((one, other) => other.length - one.length);
  const after = known.reduce((now, one) => {
    const at = now.toLowerCase().indexOf(one.toLowerCase());
    return at < 0 ? now : `${now.slice(0, at)} ${now.slice(at + one.length)}`;
  }, text.slice(match[0].length));
  return after.split(/[\s,]+/).every((one) => one === "" || one === "." || signatureWord.test(one));
}

/** The paragraphs between them. */
export function withoutGreeting<Paragraph extends { text: string }>(
  paragraphs: readonly Paragraph[],
  names: Names,
): readonly Paragraph[] {
  const own = paragraphs.length > 1 && isGreeting(paragraphs[0]?.text ?? "") ? paragraphs.slice(1) : paragraphs;
  // The name may be a paragraph of its own after it.
  for (let at = own.length - 1; at >= Math.max(1, own.length - 4); at--)
    if (
      isSignature(
        own
          .slice(at)
          .map((one) => one.text)
          .join("\n"),
        names,
      )
    )
      return own.slice(0, at);
  return own;
}
