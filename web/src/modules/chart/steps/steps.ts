// SPDX-License-Identifier: AGPL-3.0-or-later
// Next steps that were dictated, as somebody reads them: an appointment, a task or a referral, each a line that fills a panel the program has already, and
// only that panel's own Save stores it. A model wrote the lines, so what isn't the practice's is left out and said. After DictationDraftReader.Orders.cs,
// DictatedOrders.cs, SpokenReferral.cs and TreatmentDraftLists.cs of the Windows app.
import type { Schemas } from "../../../api/types";
import { lineOf, type Mark, markWords, type Quote } from "../../../app/dictation/draft";
import { type Day, shortDate } from "../../../ui/dates";
import { sentencesIn } from "../documents/sentences";
import { teethNamed, teethOn } from "../documents/sources";
import type { Lists } from "../lists";
import type { Procedure, Row } from "../rows";
import { type Numbering, showTooth } from "../teeth";

type Context = Schemas["SpeechDraftContext"];
type Given = Schemas["SpeechDraftNextSteps"];
type Kind = Given["Steps"][number]["Kind"];

// ---- What is sent along -------------------------------------------------------------------------------------------------------------------

/** What the service takes. */
const [mostCodes, mostLetters, mostProviders] = [3000, 500_000, 200];
const cut = (text: string | undefined, most: number): string | null =>
  (text ?? "").replace(/\s+/g, " ").trim().slice(0, most).trim() || null;

/** The practice's codes and providers, of which the draft can name some. With more codes than can be sent, those of dental work go first. */
export function contextOf(
  lists: Pick<Lists, "codes" | "def" | "providers">,
): Pick<Context, "ProcedureCodes" | "Providers"> {
  const isDental = (ProcCode: string) => (/^D\d{4}/.test(ProcCode) ? 0 : 1);
  const codes = lists.codes
    .filter(
      (one) =>
        one.ProcCode.trim() !== "" &&
        one.ProcCode.length <= 15 &&
        !one.ProcCode.startsWith("~") &&
        !one.IsCanadianLab &&
        !lists.def(one.ProcCat)?.IsHidden,
    )
    .toSorted(
      (one, other) =>
        isDental(one.ProcCode) - isDental(other.ProcCode) || one.ProcCode.localeCompare(other.ProcCode, "en-US"),
    )
    .slice(0, mostCodes);
  const sent = (most: number) =>
    codes.map(({ CodeNum, ProcCode, AbbrDesc, Descript, TreatArea }) => ({
      ...{ CodeNum, ProcCode, AbbrDesc: cut(AbbrDesc, 50), Descript: cut(Descript, most) },
      TreatArea: TreatArea && TreatArea !== "None" ? TreatArea : null,
    }));
  const lettersOf = (all: ReturnType<typeof sent>) =>
    all.reduce(
      (sum, one) =>
        sum +
        one.ProcCode.length +
        (one.AbbrDesc?.length ?? 0) +
        (one.Descript?.length ?? 0) +
        (one.TreatArea?.length ?? 0),
      0,
    );
  const ProcedureCodes = [255, 120].map(sent).find((all) => lettersOf(all) <= mostLetters) ?? sent(80);
  const Providers = lists.providers
    .filter((one) => !one.IsNotPerson && one.Abbr.trim() !== "")
    .slice(0, mostProviders)
    .map(({ ProvNum, Abbr }) => ({ ProvNum, Abbr: cut(Abbr, 255) ?? "" }));
  return { ProcedureCodes, Providers };
}

// ---- The lines ----------------------------------------------------------------------------------------------------------------------------

export interface Step {
  key: string;
  /** "Prescription": it is listed as it was said, and never opens anything. */
  kind: Kind | "Prescription";
  text: string;
  /** In the words said: "in two weeks". */
  when: string;
  CodeNums: readonly number[];
  ProvNum: number;
  question: string;
  quotes: readonly Quote[];
  /** What to look at. */
  marks: readonly string[];
}

const prescription =
  /\b(prescribe|prescribes|prescribed|prescribing|prescription|prescriptions|rx|refill|refills|milligram|milligrams|mg)\b/i;
const noPrescription = "Prescriptions are not dictated: use New Rx.";

/** `transcript`: as it was written out. What was said of a prescription and is in no line has one of its own, so that it isn't passed over. */
export function stepsOf(given: Given, transcript: string, lists: Pick<Lists, "codes" | "provider">): readonly Step[] {
  const said = (quotes: readonly Quote[]) =>
    quotes.map(({ at, length }) => transcript.slice(at, at + length)).join(". ");
  const byCode = new Map(lists.codes.map((one) => [one.ProcCode.toLowerCase(), one.CodeNum]));
  const steps = given.Steps.map((one, at): Step => {
    const { text, mark, quotes } = lineOf(one);
    const isPrescription = prescription.test(text) || prescription.test(said(quotes));
    const CodeNums = one.ProcCodes.flatMap((code) => byCode.get(code.toLowerCase()) ?? []);
    const ProvNum = one.ProvNum && lists.provider(one.ProvNum) ? one.ProvNum : 0;
    const marks: (string | false)[] = isPrescription
      ? [noPrescription]
      : [
          mark !== null && `${markWords[mark satisfies Mark]}.`,
          CodeNums.length < one.ProcCodes.length && "The draft named a code that is not one of the practice's.",
          Boolean(one.ProvNum && !ProvNum) && "The draft's provider is not one of the practice's.",
        ];
    return {
      key: `step ${at}`,
      kind: isPrescription ? "Prescription" : one.Kind,
      ...{ text, quotes, ProvNum },
      when: one.When?.trim() ?? "",
      CodeNums: [...new Set(CodeNums)],
      question: one.Question?.trim() ?? "",
      marks: marks.filter((text) => text !== false),
    };
  });
  const listed = steps.filter(({ kind }) => kind === "Prescription").map(({ quotes }) => said(quotes).toLowerCase());
  const leftOut = sentencesIn(transcript)
    .map(({ start, length }) => ({ at: start, length, start: null, text: transcript.slice(start, start + length) }))
    .filter(({ text }) => prescription.test(text))
    .filter(
      ({ text }) =>
        !listed.some((one) => one && (one.includes(text.toLowerCase()) || text.toLowerCase().includes(one))),
    );
  return [
    ...steps,
    ...leftOut.map(({ text, ...quote }): Step => {
      const none = { when: "", CodeNums: [], ProvNum: 0, question: "" };
      return { key: `said ${quote.at}`, kind: "Prescription", text, quotes: [quote], marks: [noPrescription], ...none };
    }),
  ];
}

/** For the note of what opens: what to do, and when in the words said. `saidOn`: the day of the dictation, when that isn't today. */
export function noteOf({ text, when }: Pick<Step, "text" | "when">, saidOn: Day | null): string {
  if (!when || (!saidOn && text.toLowerCase().includes(when.toLowerCase()))) return text;
  return [text, `When: ${when}${saidOn ? ` (said on ${shortDate(saidOn)})` : ""}`].filter(Boolean).join("\n");
}

// ---- The procedures of an appointment -------------------------------------------------------------------------------------------------------

const quadrants = { UR: /\bupper right\b/i, UL: /\bupper left\b/i, LL: /\blower left\b/i, LR: /\blower right\b/i };
type Planned = Row & { Procedure: Procedure };

/** Those of these codes that are planned and on no appointment yet; where teeth or a quadrant were said, only those there. */
export function proceduresFor(
  { CodeNums, text, quotes }: Pick<Step, "CodeNums" | "text" | "quotes">,
  transcript: string,
  rows: readonly Row[],
  numbering: Numbering,
): readonly Planned[] {
  const placeIn = (words: string) => ({
    teeth: teethNamed(words, numbering),
    areas: Object.entries(quadrants).flatMap(([area, said]) => (said.test(words) ? [area] : [])),
  });
  const heard = placeIn(quotes.map(({ at, length }) => transcript.slice(at, at + length)).join(". "));
  // The draft's own words, where those that were heard name no place.
  const { teeth, areas } = heard.teeth.length + heard.areas.length > 0 ? heard : placeIn(text);
  return rows
    .filter((row): row is Planned => row.Procedure?.ProcStatus === "TP")
    .filter(({ Procedure: one }) => !one.AptNum && !one.PlannedAptNum && CodeNums.includes(one.CodeNum))
    .filter(({ Procedure: one }) => {
      const own = teethOn({ ToothNum: one.ToothNum ?? "", ToothRange: one.ToothRange ?? "" });
      if (own.length > 0 && teeth.length > 0) return own.some((tooth) => teeth.includes(tooth));
      return (
        Boolean(one.ToothNum) || !(one.Surf && one.Surf in quadrants && areas.length > 0 && !areas.includes(one.Surf))
      );
    });
}

/** What to look at of them, for each code that was named. */
export function countsOf(CodeNums: readonly number[], found: readonly Planned[], lists: Pick<Lists, "code">): string[] {
  return CodeNums.flatMap((CodeNum) => {
    const count = found.filter((one) => one.Procedure.CodeNum === CodeNum).length;
    const code = lists.code(CodeNum)?.ProcCode ?? "";
    if (count === 1) return [];
    return count === 0
      ? [`Nothing planned and without an appointment has the code ${code} there.`]
      : [`${count} planned procedures have the code ${code}: check which belong to this appointment.`];
  });
}

export const placeOf = ({ ToothNum, ToothRange, Surf }: Procedure, numbering: Numbering): string =>
  ToothNum ? `#${showTooth(ToothNum, numbering)}` : ToothRange || Surf || "";

// ---- To whom ------------------------------------------------------------------------------------------------------------------------------

/** Small letters and digits, each word between spaces: "Dr. O'Example" is " dr oexample ". */
const wordsIn = (text: string | undefined): string =>
  ` ${(text ?? "")
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `.replace(/^ +$/, " ");
/** Shorter names are words of their own: "An", "To". */
const isSaid = (words: string, name: string | undefined) =>
  wordsIn(name).trim().length >= 3 && words.includes(wordsIn(name));

type Source = Pick<Schemas["Referral"], "ReferralNum" | "LName" | "FName" | "BusinessName" | "PatNum" | "IsHidden">;
/** "Doctor Example", "Alex Example": the one whom the words name for sure. Null for none, or when more than one may be meant: a person chooses. */
export function referralSaid(text: string, referrals: readonly Source[]): number | null {
  const words = wordsIn(text);
  const all = referrals.filter((one) => !one.PatNum && !one.IsHidden);
  const isDoctorSaid = ({ LName, FName }: Source) => {
    if (!isSaid(words, LName)) return false;
    const [first, name] = [wordsIn(FName).trim(), wordsIn(LName)];
    const before = ["doctor", "dr", ...(first ? [first, first.charAt(0)] : [])];
    return before.some((one) => words.includes(` ${one}${name}`));
  };
  // A name of one word can be a word of its own.
  const isBusinessSaid = ({ BusinessName }: Source) =>
    wordsIn(BusinessName).trim().includes(" ") && isSaid(words, BusinessName);
  const named = all.filter((one) => isDoctorSaid(one) || isBusinessSaid(one));
  const sure = named.length > 1 ? named.filter((one) => isSaid(words, one.FName)) : named;
  const [only] = sure;
  if (!only || sure.length !== 1) return null;
  const isAnother = all.some((one) => isSaid(words, one.LName) && wordsIn(one.LName) !== wordsIn(only.LName));
  return isAnother ? null : (only.ReferralNum ?? null);
}
