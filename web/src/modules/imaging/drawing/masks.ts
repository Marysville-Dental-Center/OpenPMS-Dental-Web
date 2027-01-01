// SPDX-License-Identifier: AGPL-3.0-or-later
// Birth dates and Social Security numbers in the texts on an image or a mount, for who may not see them. The page doesn't know the patient's own,
// and doesn't ask for them: so by their shape, and by the word before them. After the Windows app (PrivateShapes.cs, PictureTextMask.cs, and of
// MessageTextShown.cs what it does with words and not with messages). Only what shows has the masks. What is stored or goes out is whole.
import { type MountSlot, wordsOf } from "../answers";
import { type Drawing, wordsOf as writtenOn } from "../changes/drawings";

/** What the person may not see. */
export interface Hidden {
  birthdate: boolean;
  ssn: boolean;
}

// ---- By shape. A date has day, month and year: a year alone, a tooth, a length, a time or an exposure is none -----------------------------

/** 3/17/1984, 17.03.84, 84-3-17. */
const SEPARATED = /(?<!\d)(\d{4}|\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{1,2})(?!\d)/g;
/** With blanks only when the year has four digits, as teeth are written so too. */
const YEAR_LAST = /(?<!\d)(\d{1,2}) +(\d{1,2}) +(\d{4})(?!\d)/g;
const YEAR_FIRST = /(?<!\d)(\d{4}) +(\d{1,2}) +(\d{1,2})(?!\d)/g;
/** 19840317, 03171984, 031784. */
const RUN = /(?<![\d.,])(?:\d{8}|\d{6})(?!\d|[.,]\d)/g;
const NAMES =
  "(?:September|February|November|December|January|October|August|March|April|June|July|Sept|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";
/** Of two digits it is none when a unit follows: May 5, 14 mm. */
const YEAR = String.raw`(?:\d{4}|'?\d{2}(?!\s*(?:mm|cm|kv|ma|mas|ms|sec|s|%)(?![a-z])))(?!\d)`;
const DAY = String.raw`\d{1,2}(?:st|nd|rd|th)?`;
const ANY = String.raw`[ .,\-/]*`;
/** Mar 17, 1984; 17 March 1984; 17-Mar-84; 1984 Mar 17. */
const IN_WORDS = new RegExp(
  `(?<![a-z0-9])(?:${NAMES}${ANY}${DAY}[ .,\\-/]+${YEAR}|${DAY}${ANY}(?:of )?${NAMES}${ANY}${YEAR}|\\d{4}${ANY}${NAMES}${ANY}\\d{1,2}(?!\\d))`,
  "gi",
);
const NUMBER = /(?<!\d)\d{3}([-. ]?)\d{2}\1\d{4}(?!\d)/g;
/** The last four alone, with what stands for the others. */
const LAST_FOUR =
  /(?<![a-z])(?:SSN|SS ?#|SS ?No\.?|Social(?: Security)?(?: (?:Number|No\.?|#))?)[^a-z0-9]{0,4}(?:[x*#-]{1,8})?\d{4}(?!\d)/gi;

const isYear = (text: string) =>
  text.length === 2 || (text.length === 4 && Number(text) >= 1850 && Number(text) <= 2100);
function isDayAndMonth(one: string, other: string): boolean {
  const [less, more] = [Math.min(Number(one), Number(other)), Math.max(Number(one), Number(other))];
  return one.length <= 2 && other.length <= 2 && less >= 1 && less <= 12 && more <= 31;
}
/** The year first or last, day and month in either order. */
const isDate = (a: string, b: string, c: string) =>
  (isYear(c) && isDayAndMonth(a, b)) || (isYear(a) && isDayAndMonth(b, c));
function isDateRun(run: string): boolean {
  const year = run.length - 4;
  return (
    isDate(run.slice(0, 2), run.slice(2, 4), run.slice(4)) ||
    isDate(run.slice(0, year), run.slice(year, year + 2), run.slice(year + 2))
  );
}
const hide = (text: string) => text.replace(/[\p{L}\d]/gu, "x");
/** As every screen shows one: xxx-xx-1234. */
const hideButFour = (text: string) => hide(text.slice(0, -4)) + text.slice(-4);

function byShape(text: string, { birthdate, ssn }: Hidden): string {
  let shown = text;
  if (ssn) shown = shown.replace(LAST_FOUR, (all) => `${all.slice(0, -4)}xxxx`).replace(NUMBER, hideButFour);
  if (!birthdate) return shown;
  const ifDate = (all: string, a: string, b: string, c: string) => (isDate(a, b, c) ? hide(all) : all);
  return shown
    .replace(SEPARATED, (all, a: string, _, b: string, c: string) => ifDate(all, a, b, c))
    .replace(YEAR_LAST, ifDate)
    .replace(YEAR_FIRST, ifDate)
    .replace(RUN, (all) => (isDateRun(all) ? hide(all) : all))
    .replace(IN_WORDS, hide);
}

// ---- After a word, on the same line, unless it is about something else --------------------------------------------------------------------

const MONTH = String.raw`(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\.?`;
const BORN = new RegExp(
  `(?<![A-Z])(?:PATIENT|SUBSCRIBER|MEMBER|INSURED)?(?:DOB(?![A-Z])|D\\.O\\.B|BIRTH|BORN)(?:(?!SERVICE|DOS|RECEIVED|PROCESSED|SENT|ENTERED|EFFECTIVE|CLAIM|PAID)[^0-9\\r\\n]){0,40}?(?<value>(?:\\d{1,4}(?<between>[-/.])\\d{1,2}\\k<between>\\d{1,4}|\\d{8}|\\d{6}|${MONTH}[ -]\\d{1,2},?[ -]\\d{4}|\\d{1,2}[ -]${MONTH}[ -]\\d{4})(?!\\d))`,
  "gi",
);
const NUMBER_OF =
  /(?<![A-Z])(?:SSN|SS ?#|SS ?NO(?![A-Z])|SOC(?:IAL)? SEC|SOCIAL|(?:SUBSCRIBER|SUBSCR|MEMBER|MBR|INSURED|POLICYHOLDER|PATIENT)(?:'?S)?[ _.-]*(?:ID|NO(?![A-Z])|NUM|#))(?:(?!CLAIM|BATCH|CONTROL|TRACE|CHECK|REFERENCE|PAYER|PROVIDER|NPI|TAX|ZIP|PHONE|CARRIER|GROUP|SERVICE)[^0-9\r\n]){0,40}?(?<value>(?:(?<=SSN)|(?<![A-Z0-9]))\d{3}[- ]?\d{2}[- ]?\d{4}(?!\d))/gi;

/** The value stands at the end of what is found. */
const afterWord = (line: string, found: RegExp, mask: (value: string) => string) =>
  line.replace(found, (all: string, ...rest) => {
    const { value } = rest.at(-1) as { value: string };
    return all.slice(0, all.length - value.length) + mask(value);
  });
function byWords(line: string, { birthdate, ssn }: Hidden): string {
  const shown = birthdate ? afterWord(line, BORN, hide) : line;
  if (!ssn) return shown;
  const numbers = new Set<string>();
  const masked = afterWord(shown, NUMBER_OF, (value) => {
    numbers.add(value.replace(/\D/g, ""));
    return hideButFour(value);
  });
  // The same number where no word names it, however it is written.
  return [...numbers].reduce(
    (text, one) =>
      text.replace(new RegExp(`${one.slice(0, 3)}[-. ]?${one.slice(3, 5)}[-. ]?${one.slice(5)}`, "g"), hideButFour),
    masked,
  );
}

// ---- What shows ---------------------------------------------------------------------------------------------------------------------------

/** As long as before. The same text when nothing in it is hidden. */
export function shownText(text: string, hidden: Hidden): string {
  if (!(hidden.birthdate || hidden.ssn) || !/\d/.test(text)) return text;
  return byShape(text, hidden)
    .split("\n")
    .map((line) => byWords(line, hidden))
    .join("\n");
}

/** What somebody wrote on it. The words of the image analysis are about the image alone and stay. */
export function shownDrawing(drawing: Drawing, hidden: Hidden): Drawing {
  if (drawing.DrawType !== "Text" || drawing.Finding) return drawing;
  const { text } = writtenOn(drawing);
  const shown = shownText(text, hidden);
  const { DrawText = "" } = drawing;
  return shown === text ? drawing : { ...drawing, DrawText: DrawText.slice(0, DrawText.indexOf(";") + 1) + shown };
}

/** A text of a mount. Where its fields aren't filled in, the two private ones have their mask. */
export const shownSlotText = (slot: MountSlot, hidden: Hidden): string => shownMountText(wordsOf(slot), hidden);

/** The same of its words alone, such as the name of a view that the camera takes. */
export function shownMountText(words: string, hidden: Hidden): string {
  let text = shownText(words, hidden);
  if (hidden.birthdate)
    text = text.replace(/\[Birthdate\]/gi, "xx/xx/xxxx").replace(/\[Birthdate_yyyyMMdd\]/gi, "xxxxxxxx");
  return hidden.ssn ? text.replace(/\[SSN\]/gi, "xxx-xx-xxxx") : text;
}
