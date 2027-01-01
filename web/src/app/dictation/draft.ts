// SPDX-License-Identifier: AGPL-3.0-or-later
// What the language model wrote from a dictation, as something to read and to check: sentences, each with the words that it rests on. A sentence that
// was not found in what was said is marked, and so is one from which something of the patient's was taken out. Nothing in it is ever more than
// text: no number, tooth or code of it goes anywhere by itself.
import type { Schemas } from "../../api/types";
import { type Answers, type Blank, type Book, hasPrompts, type Piece, show } from "../autoNotes";
import { plain } from "./jobs";

type Draft = Schemas["SpeechDraft"];
type Unit = Schemas["SpeechDraftUnit"];

export type Mark = "notFound" | "uncertain" | "takenOut" | "missing";
export const markWords: Readonly<Record<Mark, string>> = {
  notFound: "Not found in what was said: check",
  uncertain: "Said unclearly: check",
  missing: "The recording was interrupted here: write in what is missing, or take the brackets out",
  takenOut: "Something of the patient's was taken out before sending. Write it in, or take the brackets out",
};

/** Words of the recording, by their place in the transcript. */
export interface Quote {
  at: number;
  length: number;
  /** Seconds from the beginning, when the transcription says so. */
  start: number | null;
}
export interface Sentence {
  text: string;
  mark: Mark | null;
  quotes: readonly Quote[];
}

/** Stands in a dictated text where the recording was interrupted. */
export const gapText = "[interrupted: some seconds may be missing]";
/** The words with the places where something may be missing. By the service's times; without them the line above the text says when. */
export function withGaps(
  { Transcript, Segments }: Pick<Schemas["SpeechJob"], "Transcript" | "Segments">,
  gaps: readonly number[],
): string {
  const text = plain(Transcript);
  if (!Segments || Segments.length === 0) return text;
  let [made, done, at] = ["", 0, 0];
  const left = gaps.toSorted((one, other) => one - other);
  for (const one of Segments) {
    const begins = text.indexOf(plain(one.Text).trim(), at);
    if (begins < 0) continue;
    // A word that began just before the break ends after it.
    while (left[0] !== undefined && one.Start >= left[0] - 0.5) {
      left.shift();
      made += `${text.slice(done, begins)}${gapText} `;
      done = begins;
    }
    at = begins + plain(one.Text).trim().length;
  }
  return `${made}${text.slice(done)}${left.length > 0 ? ` ${gapText}` : ""}`;
}

const taken = /\[(patient|birth date|phone|email|address|number)\]/i;
const quotesOf = (unit: Pick<Unit, "Quotes">): readonly Quote[] =>
  (unit.Quotes ?? []).flatMap(({ Verified, Offset, Length, Start }) =>
    Verified && Offset !== null && Length !== null ? [{ at: Offset, length: Length, start: Start }] : [],
  );

/** One line of a list, whole, with what there is to check about it. */
export function lineOf(unit: Unit): Sentence {
  const text = plain(unit.Text).trim();
  const mark = taken.test(text) ? "takenOut" : unit.Verified === true ? null : "notFound";
  return { text, mark, quotes: quotesOf(unit) };
}
/** Null for a text that would read as a prompt once it is in the note: it isn't used. */
function sentenceOf(unit: Unit): Sentence | null {
  const line = lineOf(unit);
  return !line.text || hasPrompts(line.text) ? null : line;
}
const sentencesOf = (units: readonly Unit[] | undefined, whole: string | null): readonly Sentence[] => {
  const found = (units ?? []).map(sentenceOf).filter((one) => one !== null);
  // Without its sentences nothing says what it rests on, so it is one sentence to check.
  const alone = found.length > 0 || !whole ? null : sentenceOf({ Text: whole });
  return alone ? [alone] : found;
};

export const draftOf = (job: Pick<Schemas["SpeechJob"], "Drafts">, kind: Draft["Kind"]): Draft | undefined =>
  job.Drafts?.find((one) => one.Kind === kind);
export const questionsOf = (draft: Draft): readonly string[] =>
  ((draft.Content as { Questions?: readonly string[] }).Questions ?? [])
    .map((one) => plain(one).trim())
    .filter(Boolean);

export const textOf = (sentences: readonly Sentence[], between = " "): string =>
  sentences.map(({ text }) => text).join(between);

/** After somebody has changed the text: a sentence that still stands there keeps its mark and its words, in their order; what is new has neither. */
export function respan(sentences: readonly Sentence[], text: string): readonly Sentence[] {
  const now: Sentence[] = [];
  const own = (words: string) => {
    if (words.trim()) now.push({ text: words.trim(), mark: taken.test(words) ? "takenOut" : null, quotes: [] });
  };
  let done = 0;
  for (const one of sentences) {
    const at = text.indexOf(one.text, done);
    if (at < 0) continue;
    own(text.slice(done, at));
    now.push(one);
    done = at + one.text.length;
  }
  own(text.slice(done));
  return now;
}

// ---- A summary -----------------------------------------------------------------------------------------------------------------------

export const summaryOf = (draft: Draft): readonly Sentence[] => {
  const { Sentences, Note } = draft.Content as Schemas["SpeechDraftSummary"];
  return sentencesOf(Sentences, Note);
};

// ---- A filled template ---------------------------------------------------------------------------------------------------------------

const isBlank = (piece: Piece): piece is Blank => typeof piece !== "string";
export const promptsOf = (pieces: readonly Piece[]) =>
  pieces.filter(isBlank).map(({ prompt: { name, kind, options } }) => ({
    Name: name,
    ...(kind !== "Text" && { Options: [...options], Several: kind === "MultiResponse" }),
  }));

/**
 * The template with what was said in its blanks. A blank that nobody spoke about stays, to be answered later. An answer counts by the places of
 * the practice's own responses that it names, and never by its words: those may have lost a name.
 */
export function filledOf(draft: Draft, pieces: readonly Piece[], book: Book) {
  const { Fields } = draft.Content as Schemas["SpeechDraftTemplate"];
  const blanks = pieces.filter(isBlank);
  const answers = new Map<string, { words: string }>();
  const marks: (Sentence & { blank: string })[] = [];
  const unclear: string[] = [];
  for (const field of Fields) {
    const blank = blanks[field.Index ?? -1];
    if (!blank || answers.has(blank.id)) continue;
    const { kind, options, name } = blank.prompt;
    const named = (field.OptionIndexes ?? []).flatMap((at) => options[at] ?? []);
    const words = kind === "Text" ? plain(field.Value).trim() : named.join(", ");
    const isSaid = Boolean(field.Value) || (field.Values?.length ?? 0) > 0;
    if (!words || hasPrompts(words)) {
      if (isSaid) unclear.push(`${name}: what was said about it was not clear, so it was left open.`);
      continue;
    }
    answers.set(blank.id, { words });
    const mark = taken.test(words) ? "takenOut" : field.Uncertain ? "uncertain" : field.Verified ? null : "notFound";
    marks.push({ text: words, mark, quotes: quotesOf(field), blank: name });
  }
  const shown = show(pieces, answers as Answers, book, null);
  return { text: shown.map(({ text }) => text).join(""), marks, unclear };
}

// ---- The note of a visit ---------------------------------------------------------------------------------------------------------------

/** The API's sections, in its order, with the headings of the Windows app. */
const headings = {
  Complaint: "Chief complaint",
  History: "History",
  FindingsDiscussed: "Findings discussed",
  PlanDiscussed: "Plan discussed",
  PatientQuestions: "Patient's questions",
} as const;
export type SectionKind = keyof typeof headings;
export interface Section {
  kind: SectionKind;
  heading: string;
  sentences: readonly Sentence[];
  /** "ticked": read, and right as it stands. */
  state: "open" | "ticked" | "leftOut";
}
/** A question stands in a line of its own. */
const between = (kind: SectionKind) => (kind === "PatientQuestions" ? "\n" : " ");
export const sectionText = ({ kind, sentences }: Pick<Section, "kind" | "sentences">) =>
  textOf(sentences, between(kind));

/** Only the sections for which something was said. */
export function sectionsOf(draft: Draft): readonly Section[] {
  const content = draft.Content as Schemas["SpeechDraftAmbientNote"];
  return (Object.keys(headings) as SectionKind[]).flatMap((kind) => {
    const units = (content.Sentences ?? []).filter(({ Section }) => Section === kind);
    const whole = content[kind];
    const sentences =
      units.length === 0 && Array.isArray(whole)
        ? whole.flatMap((Text) => sentenceOf({ Text }) ?? [])
        : sentencesOf(units, Array.isArray(whole) ? null : whole);
    return sentences.length > 0 ? [{ kind, heading: headings[kind], sentences, state: "open" as const }] : [];
  });
}

export const marked = ({ sentences }: Pick<Section, "sentences">): readonly Sentence[] =>
  sentences.filter(({ mark }) => mark);
const isKept = (section: Section) => section.state !== "leftOut" && sectionText(section).trim() !== "";

const changed = (sections: readonly Section[], kind: SectionKind, more: (section: Section) => Partial<Section>) =>
  sections.map((one) => (one.kind === kind ? { ...one, ...more(one) } : one));
export const withState = (sections: readonly Section[], kind: SectionKind, state: Section["state"]) =>
  changed(sections, kind, () => ({ state }));
/** Its tick was for the text before. */
export const withText = (sections: readonly Section[], kind: SectionKind, text: string) =>
  changed(sections, kind, (one) =>
    text === sectionText(one)
      ? {}
      : { sentences: respan(one.sentences, text), state: one.state === "ticked" ? "open" : one.state },
  );
/** Somebody has looked at what was said: this sentence is right. */
export const withRight = (sections: readonly Section[], kind: SectionKind, sentence: Sentence) =>
  changed(sections, kind, ({ sentences }) => ({
    sentences: sentences.map((one) => (one === sentence ? { ...one, mark: null } : one)),
  }));
/** Ticks all that has nothing marked. One with a mark is ticked only for itself. */
export const withUnmarkedTicked = (sections: readonly Section[]): readonly Section[] =>
  sections.map((one) => (isKept(one) && marked(one).length === 0 ? { ...one, state: "ticked" as const } : one));

/** Why it can't go into the note yet. */
export function whyNotAdd(sections: readonly Section[]): string | null {
  const open = sections.filter((one) => isKept(one) && one.state !== "ticked").length;
  if (open > 0)
    return open === 1
      ? "1 section is not ticked yet. Tick it, or leave it out."
      : `${open} sections are not ticked yet. Tick each, or leave it out.`;
  return sections.some(isKept) ? null : "No section is kept, so there is nothing to add.";
}

/** What goes into the visit's note, under its headings, with who has read it. Null as long as `whyNotAdd` says something. */
export const visitText = (sections: readonly Section[], reviewer: string): string | null =>
  whyNotAdd(sections) !== null
    ? null
    : [
        ...sections.filter(isKept).map((one) => `${one.heading}:\n${sectionText(one).trim()}`),
        `Written from a recorded conversation, reviewed by ${plain(reviewer).split(/\s+/).join(" ").trim()}`,
      ].join("\n");

// ---- Why there is none ---------------------------------------------------------------------------------------------------------------

const problems: Readonly<Record<string, readonly [text: string, canTryAgain: boolean]>> = {
  drafts_off: ["Drafts are turned off for the practice (Setup > Chart > Dictation, Practice).", false],
  drafts_unconfigured: ["The server is not set up with a language model provider. Tell whoever looks after it.", false],
  redaction_unsafe: [
    "The patient's name and numbers could not be taken out of the text reliably, so nothing was sent.",
    false,
  ],
  patient_unavailable: ["The patient's chart could not be read, so nothing was sent.", true],
  draft_unusable: ["No usable draft came back.", true],
  draft_rejected: ["The language model provider refused this request; asking again will not help.", false],
  provider_unavailable: ["The language model provider is not answering. Try again in a few minutes.", true],
  wrong_state: ["This recording is no longer waiting to be reviewed.", false],
};
export const draftProblem = (code: string, otherwise: string) => {
  const [text, canTryAgain] = problems[code] ?? [otherwise, true];
  return { text, canTryAgain };
};
