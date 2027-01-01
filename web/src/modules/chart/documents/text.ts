// SPDX-License-Identifier: AGPL-3.0-or-later
// A visit summary as somebody reads and corrects it: what the language model wrote, what of it is still to check, and why it can't go out yet. After
// DocumentDraft.cs, DocumentDraftReader.cs and DocumentDraftTexts.cs of the Windows app. Nothing here saves, prints or sends anything.
import type { Schemas } from "../../../api/types";
import { plain } from "../../../app/dictation/jobs";
import { withoutGreeting } from "./greeting";
import type { Finding, Medicines } from "./medicines";
import { fill, type Names, type Request, takenOut } from "./request";
import { type Span, sentencesIn } from "./sentences";

/** A sentence as it was written. `quotes`: the places in the request that it rests on. */
export interface Sentence {
  text: string;
  isMarked: boolean;
  quotes: readonly Span[];
}
export interface Part {
  text: string;
  /** Before anybody changed it. */
  made: string;
  sentences: readonly Sentence[];
}
/** A medicine, dose or time that somebody has confirmed. Each lets one such place pass. */
interface Confirmed {
  isInAftercare: boolean;
  key: string;
}
export interface Written {
  request: Request;
  main: Part;
  /** Null: there is none, or it was taken out. */
  aftercare: Part | null;
  /** It is the practice's own text and not the language model's. */
  isOwn: boolean;
  isTicked: boolean;
  /** General aftercare was asked for, and none came. */
  isMissing: boolean;
  questions: readonly string[];
  confirmed: readonly Confirmed[];
}

const between = "\n\n";
export const ownPart = (text: string): Part => ({ text, made: text, sentences: [] });

const joined = (paragraphs: readonly { text: string; isMarked: boolean; quotes: readonly Span[] }[]): Part => {
  const text = paragraphs.map((one) => one.text).join(between);
  const sentences = paragraphs.flatMap(({ text: own, isMarked, quotes }) =>
    sentencesIn(own).map(({ start, length }) => ({ text: own.slice(start, start + length), isMarked, quotes })),
  );
  return { text, made: text, sentences };
};

/** Null for one that has nothing in it. `isAsked`: general aftercare may be in it. `isLetter`: it stands on the practice's letter. */
export function read(
  content: Schemas["SpeechDraftDocument"],
  request: Request,
  names: Names,
  isAsked: boolean,
  isLetter = false,
): Pick<Written, "main" | "aftercare" | "questions"> | null {
  const clean = (text: string) => fill(plain(text).trim(), names);
  const questions = content.Questions.map(clean).filter(Boolean);
  const paragraphs = (content.Paragraphs ?? []).flatMap((unit) => {
    const text = clean(unit.Text);
    if (!text) return [];
    const quotes = (unit.Quotes ?? []).flatMap(({ Verified, Offset, Length }) =>
      Verified && Offset !== null && Length !== null ? [{ start: Offset, length: Length }] : [],
    );
    const inChart = quotes.filter(({ start, length }) => start + length <= request.chart.length);
    const isMarked = unit.Verified !== true || inChart.length < quotes.length;
    return [{ text, isMarked, quotes: inChart, isAftercare: unit.Aftercare === true }];
  });
  const own = paragraphs.filter((one) => !one.isAftercare);
  const general = paragraphs.filter((one) => one.isAftercare);
  // Without paragraphs nothing says what it rests on; with them the whole text could hide aftercare.
  const alone =
    (content.Paragraphs ?? []).length > 0
      ? []
      : clean(content.Text)
          .split(/\n{2,}/)
          .filter((one) => one.trim())
          .map((text) => ({ text: text.trim(), isMarked: true, quotes: [] }));
  if (own.length + alone.length + questions.length === 0) return null;
  if (general.length > 0 && !isAsked)
    questions.push("General aftercare came with the draft and was left out: it was not asked for.");
  const main = [...own, ...alone];
  return {
    main: joined(isLetter ? withoutGreeting(main, names) : main),
    // General advice rests on nothing: the whole of it has a tick of its own.
    aftercare: isAsked && general.length > 0 ? joined(general.map((one) => ({ ...one, isMarked: false }))) : null,
    questions,
  };
}

// ---- What to check --------------------------------------------------------------------------------------------------------------------------

export interface Check {
  kind: "notFound" | "blank" | "medicine" | "question";
  what: string;
  why: string;
  isInAftercare: boolean;
  /** Its place in the text; null for a question, which is about none. */
  at: Span | null;
  /** Of a medicine: what a confirmation is for. */
  key?: string;
}

/** The sentences that still stand in the text, each at its place. One that somebody has changed is their own now. */
export function placed({ text, sentences }: Part): (Sentence & Span & { index: number })[] {
  let done = 0;
  return sentences.flatMap((one, index) => {
    const start = text.indexOf(one.text, done);
    if (start < 0) return [];
    done = start + one.text.length;
    return [{ ...one, start, length: one.text.length, index }];
  });
}

/** Everything in brackets, for somebody to write in or to take out. One half alone is what is left of a pair. */
export const blanksIn = (text: string): (Span & { text: string })[] =>
  [...text.matchAll(/\[[^[\]]{0,200}\]|[[\]]/g)].map((one) => ({
    start: one.index,
    length: one[0].length,
    text: one[0],
  }));

function whyBlank(text: string): string {
  const kind = takenOut[text.toLowerCase()];
  if (kind === undefined) return "A blank: fill it in, or take it out";
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} was taken out before sending: write it in, or take it out`;
}

function marksOf(part: Part, isInAftercare: boolean): Check[] {
  return [
    ...placed(part)
      .filter((one) => one.isMarked)
      .map(({ text, start, length }) => ({
        ...{ kind: "notFound" as const, what: text, why: "Not found in the notes: check", isInAftercare },
        at: { start, length },
      })),
    ...blanksIn(part.text).map(({ text, start, length }) => ({
      ...{ kind: "blank" as const, what: text, why: whyBlank(text), isInAftercare, at: { start, length } },
    })),
  ];
}

/**
 * In the text's order: sentences that weren't found, blanks, medicines; then those of the aftercare; then what the draft asks. `medicines`: null for a
 * text that doesn't go to a patient, as the one who reads it knows them.
 */
export function checksOf(written: Written, medicines: Medicines | null): Check[] {
  const { main, aftercare, request, questions } = written;
  const left = [...written.confirmed];
  const asked = (found: readonly Finding[], isInAftercare: boolean): Check[] =>
    found.flatMap(({ start, text, key }) => {
      const at = left.findIndex((one) => one.isInAftercare === isInAftercare && one.key === key);
      if (at >= 0) {
        left.splice(at, 1);
        return [];
      }
      const why = isInAftercare
        ? "Right for this patient? Confirm or take out"
        : "Not said so in the notes: confirm or take out";
      return [{ kind: "medicine" as const, what: text, why, isInAftercare, at: { start, length: text.length }, key }];
    });
  return [
    ...marksOf(main, false),
    ...asked(medicines?.unsaid(main.text, request.chart) ?? [], false),
    ...(aftercare ? [...marksOf(aftercare, true), ...asked(medicines?.all(aftercare.text) ?? [], true)] : []),
    ...questions.map((what) => ({
      ...{ kind: "question" as const, what, why: what.includes("?") ? "Question" : "Remark", isInAftercare: false },
      at: null,
    })),
  ];
}
export const canConfirm = ({ kind }: Check): boolean => kind === "notFound" || kind === "medicine";

/** Somebody says that this is right as it stands. */
export function confirm(written: Written, { kind, key, isInAftercare, at, what }: Check): Written {
  if (kind === "medicine" && key !== undefined)
    return { ...written, confirmed: [...written.confirmed, { isInAftercare, key }] };
  const part = isInAftercare ? written.aftercare : written.main;
  if (kind !== "notFound" || !part || !at) return written;
  const here = placed(part).find((one) => one.start === at.start && one.text === what);
  const sentences = part.sentences.map((one, index) => (index === here?.index ? { ...one, isMarked: false } : one));
  return { ...written, [isInAftercare ? "aftercare" : "main"]: { ...part, sentences } };
}

// ---- What goes out --------------------------------------------------------------------------------------------------------------------------

export const heading = "Aftercare";
/** The whole of it. */
export function textOf({ main, aftercare }: Pick<Written, "main" | "aftercare">): string {
  const care = aftercare?.text.trim();
  return [main.text.trim(), care && `${heading}\n${care}`].filter(Boolean).join(between);
}
export const isCorrected = ({ main, aftercare }: Written): boolean =>
  main.text !== main.made || (aftercare !== null && aftercare.text !== aftercare.made);

const unread = 'Read the aftercare and tick "I have read the aftercare", or press Take Out.';
/** Why it can't be printed, sent or filed now. */
export function whyNotUse(written: Written, checks: readonly Check[]): string | undefined {
  const text = textOf(written);
  if (!text) return "There is no text yet.";
  const [blank] = blanksIn(text);
  if (blank) return `The text still has ${blank.text} in it. Write in what belongs there, or take it out.`;
  const count = checks.filter(({ kind }) => kind === "medicine").length;
  if (count > 0)
    return count === 1
      ? "1 medicine, dose or time is to be confirmed. Press Confirm beside it in the list, or take it out."
      : `${count} medicines, doses or times are to be confirmed. Press Confirm beside each in the list, or take it out.`;
  return written.aftercare && !written.isTicked ? unread : undefined;
}

/** Over the draft: to read it, how much there is to check, and what didn't come. */
export function draftLine(written: Written, checks: readonly Check[]): string {
  if (!written.main.made && !textOf(written))
    return "No text came back. What it asks is listed below: answer it with other ticks or in What to change and press Write Again, or write the text yourself.";
  const places = checks.length === 1 ? "1 place is" : `${checks.length} places are`;
  return [
    "This is a draft: read it before you use it.",
    checks.length > 0 && `${places} listed below to check.`,
    written.isMissing &&
      (written.questions.length > 0
        ? "No aftercare came with it: see what is listed below."
        : "No aftercare came with it."),
  ]
    .filter(Boolean)
    .join(" ");
}

/** Why the aftercare can't be kept for other patients. */
export function whyNotKeep(written: Written, medicines: Medicines, isPatientNamed: (text: string) => boolean) {
  const text = written.aftercare?.text.trim() ?? "";
  if (!text) return "There is no aftercare to keep.";
  if (!written.isTicked) return unread;
  // One patient's medicine is no advice for the next, whoever confirmed it for this one.
  const named = [...new Set(medicines.all(text).map((one) => one.text))];
  if (named.length > 0)
    return `The aftercare says ${named
      .slice(0, 4)
      .map((one) => `"${one}"`)
      .join(
        ", ",
      )}${named.length > 4 ? " and more" : ""}. A medicine, a dose or how long to take one is not kept for other patients: take it out first.`;
  if (blanksIn(text).length > 0) return "A blank: fill it in, or take it out.";
  return isPatientNamed(text)
    ? "The aftercare names the patient. Take the name out before you keep it for other patients."
    : undefined;
}
