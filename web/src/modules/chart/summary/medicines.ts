// SPDX-License-Identifier: AGPL-3.0-or-later
// The page's own check of a visit summary, whatever the language model says: every mention of a medicine, a strength or dose, and of how often or how
// long one takes it. After AftercareCheck.cs of the Windows app, rule for rule. In aftercare a person confirms each; in the summary itself one isn't
// asked about only where the same phrase stands in what it was written from, in a sentence that says neither an allergy nor a "not". It prefers one
// too many to one too few. The minutes on the gauze and the rinsing three times a day are no medicine's.
import { sentencesIn } from "./sentences";

export interface Finding {
  start: number;
  text: string;
  /** What it says and of which medicine, however it is written: the same for the same thing said again. */
  key: string;
}

const words = (text: string): string[] => text.trim().split(/\s+/);
const known = words(`
  acetaminophen paracetamol tylenol ibuprofen advil motrin aspirin bayer naproxen aleve excedrin ketorolac toradol
  diclofenac celecoxib celebrex meloxicam etodolac hydrocodone vicodin norco lortab oxycodone percocet codeine tramadol
  ultram morphine amoxicillin augmentin clavulanate penicillin ampicillin azithromycin zithromax clarithromycin
  erythromycin clindamycin cleocin cephalexin keflex metronidazole flagyl doxycycline tetracycline minocycline arestin
  atridox ciprofloxacin levofloxacin chlorhexidine peridex periogard benzocaine orajel anbesol lidocaine xylocaine
  articaine septocaine mepivacaine bupivacaine marcaine prilocaine epinephrine triazolam halcion diazepam valium
  lorazepam ativan midazolam alprazolam xanax hydroxyzine diphenhydramine benadryl dexamethasone prednisone prednisolone
  methylprednisolone medrol triamcinolone kenalog nystatin fluconazole diflucan clotrimazole acyclovir valacyclovir
  valtrex warfarin coumadin clopidogrel plavix apixaban eliquis rivaroxaban xarelto dabigatran pradaxa heparin
  pilocarpine cevimeline alendronate fosamax denosumab prolia insulin metformin omeprazole famotidine loperamide
  ondansetron peroxide melatonin
`);
const noDrugs = words(`
  adult aqueous buffered calcium capsule capsules chewable child children cream daily delayed dental drops elixir every
  extended extra fluoride forte generic gluconate hours liquid mouth mouthwash needed night ointment paste pediatric
  potassium powder prescription relief release rinse sodium solution spray strength suspension syrup tablet tablets
  teeth toothpaste topical vitamin vitamins water without
`);

const number =
  "zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|" +
  "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|half|quarter|couple|few|several|dozen|double|an?";
const numberPart = String.raw`(?:\d{1,9}(?:[.,\/]\d{1,9}){0,3}|\.\d{1,9}|[\u00BC\u00BD\u00BE]|(?:${number})(?!\p{L}))`;
// Every repetition has an end: a text of nothing but numbers is still read in a moment.
/** "400", "one (1)", "eight hundred", "1 to 2", "one and a half", "a couple of". */
const amount = String.raw`${numberPart}(?:(?:\s*[-\u2013(]\s*|\s+(?:to|or|and)\s+|\s+)${numberPart}\)?){0,5}(?:\s+of(?!\p{L}))?`;
const before = String.raw`(?<![\p{L}\p{N}.])`;
const after = String.raw`(?![\p{L}\p{N}])`;
const unit = String.raw`(?:mg|mgs|mcg|ug|\u00B5g|\u03BCg|g|gm|grams?|milligrams?|micrograms?|ml|mls|milliliters?|millilitres?|cc|iu|units?|ounces?|oz|percent|per\s+cent)`;
const count =
  `(?:tablets?|tabs?|pills?|capsules?|caps?|caplets?|lozenges?|teaspoons?|teaspoonfuls?|tsps?|tablespoons?|tablespoonfuls?|tbsps?|puffs?|drops|` +
  "sprays?|patch|patches|sachets?|doses?|carpules?|suppositor(?:y|ies))";
const time = "(?:minutes?|mins?|hours?|hrs?|days?|nights?|weeks?|wks?|months?)";

const all = (pattern: string) => new RegExp(pattern, "giu");
const dose = all(String.raw`${before}${amount}(?:\s*-?\s*${unit}|\s*%|\s*-?\s*(?:[\p{L}\-]+\s+){0,2}${count})${after}`);
/** "ibuprofen 800": right after a medicine's name. */
const bareDose = new RegExp(
  String.raw`[\s,(]{0,5}(\d{1,9}(?:[.,]\d{1,9}){0,3})(?![\p{L}\p{N}])(?!\s*(?:[\-\u2013\/x%]|to\s|or\s|times|${time}))`,
  "iuy",
);
const often = all(
  `${before}(?:${[
    String.raw`(?:${amount}\s*(?:times|x)|once|twice|thrice|${amount})\s*(?:a|per|each|every|\/)\s*(?:day|night|week|hour)`,
    String.raw`(?:${amount}\s*(?:times|x)|once|twice|thrice)\s*(?:daily|nightly|weekly|hourly)`,
    String.raw`${amount}\s*(?:times|x(?!-?\s?rays?))|twice|thrice`,
    String.raw`(?:every|each)\s+(?:other\s+)?(?:${amount}\s*-?\s*)?(?:hours?|hrs?|h|minutes?|mins?|days?|nights?|mornings?|evenings?|weeks?|meals?|bedtime)`,
    String.raw`${amount}\s*-?\s*hourly|daily|nightly|(?:a|per)\s+day`,
    String.raw`(?:as|when|if)\s+needed|at\s+bed\s?time|before\s+bed|morning\s+and\s+(?:night|evening)|around\s+the\s+clock|between\s+doses`,
    String.raw`${amount}\s*(?:hours?|hrs?)\s+apart`,
  ].join("|")})${after}`,
);
/** A prescription's own abbreviations, which are of a medicine wherever they stand. */
const sig = all(
  String.raw`${before}(?:q\.?\s*\d+(?:\s*-\s*\d+)?\s*h(?:ours?|rs?)?|q\.?d|q\.?h\.?s|b\.?i\.?d|t\.?i\.?d|q\.?i\.?d|p\.?r\.?n)${after}`,
);
const long = all(
  String.raw`${before}(?:${amount}\s*-?\s*${time}|until\s+(?:(?:they|it)\s+(?:are|is)|(?:\p{L}+\s+){1,4}(?:are|is))\s+(?:all\s+)?(?:gone|finished|used\s+up|empty)|overnight)${after}`,
);
const word = /\p{L}[\p{L}\p{N}]*/gu;
const ending =
  /^\p{L}{3,}(?:cillin|mycin|cycline|floxacin|conazole|dazole|azepam|azolam|codone|profen|oxicam|coxib|statin|clovir|sartan|prazole|xaban)$/iu;
const kind = all(
  String.raw`${before}(?:antibiotics?|pain\s*-?\s*(?:killers?|relievers?|medicines?|medications?|meds|pills?|tablets?)|anti-?\s?inflammator(?:y|ies)` +
    String.raw`|nsaids?|opioids?|narcotics?|steroids?|blood\s+thinners?|sedatives?|antihistamines?)${after}`,
);
/** A sentence with one of these speaks of taking a medicine. Not "take it easy", nor "it can take 2 weeks". */
const taking = new RegExp(
  String.raw`${before}(?:tak(?:e|en|ing)(?!\s+(?:it\s+easy|care|off|out|your\s+t(?:ime|emperature)|small|place|turns|an?\s+(?:break|rest|nap|shower|bath|walk|deep|seat|look|x-?ray)))` +
    String.raw`(?!\s+(?:(?:about|around|up\s+to|another|at\s+least|only|roughly|longer\s+than)\s+)*${amount}\s*-?\s*${time})|swallow|dos(?:e|es|age|ing)|tablets?|pills?|capsules?|medicines?|medications?|meds` +
    String.raw`|prescri\p{L}+|ointment|refills?)${after}`,
  "iu",
);
const repeat = new RegExp(
  String.raw`${before}(?:repeat|do\s+(?:this|so)|use\s+it|not\s+more|no\s+more|maximum|at\s+most)${after}`,
  "iu",
);
const allergy =
  /allerg|intoleran|hypersensitiv|sensitiv\p{L}*\s+to\s+(?!cold|hot|heat|air|sweet|touch|percussion|bit|chew|pressure|temperature|light)|reaction|anaphyla|adverse|side\s+effect|contraindicat|\bADRs?\b|\bhives\b|\brash\b/iu;
const against =
  /\b(?:not|no|never|avoid|avoids|cannot|without|stop|stopped|stops|refused|refuses|declined|declines|unable|instead|discontinued?|hold)\b|n['\u2019]t\b/iu;

// ---- Reading a text -----------------------------------------------------------------------------------------------------------------------

interface Mention {
  start: number;
  text: string;
  isDrug: boolean;
  /** What it says, however it is written. */
  says: string;
}
const endOf = ({ start, text }: Mention): number => start + text.length;
/** A medicine with its dose and times; `drug` is empty where none is named. */
interface Phrase {
  drug: string;
  mentions: Mention[];
  /** Its sentence is about an allergy, or says not to take it. */
  isAgainst: boolean;
}
const saysOf = ({ mentions }: Phrase): ReadonlySet<string> =>
  new Set(mentions.filter((one) => !one.isDrug).map(({ says }) => says));
const distance = (drug: Mention, one: Mention): number =>
  one.start >= endOf(drug) ? one.start - endOf(drug) : drug.start - endOf(one);

export class Medicines {
  readonly #drugs: ReadonlySet<string>;

  /** `more`: the practice's own medications and prescriptions, as it names them ("Amoxicillin 500mg caps"). */
  constructor(more: readonly string[] = []) {
    const none = new Set(noDrugs);
    const own = more.flatMap((name) => (name.match(word) ?? []).map((one) => one.toLowerCase()));
    this.#drugs = new Set([...known, ...own.filter((one) => one.length > 4 && !none.has(one))]);
  }

  /** Every mention, in the text's order. */
  all(text: string): Finding[] {
    return findings(this.#phrases(text, false));
  }

  /** Those of a phrase that stands nowhere in `sources` as it is said here. "Do not take ..." is always asked about. */
  unsaid(text: string, sources: string): Finding[] {
    const said = this.#phrases(sources, true).filter((one) => !one.isAgainst);
    return findings(
      this.#phrases(text, false).filter(
        (one) =>
          one.isAgainst || !said.some((other) => other.drug === one.drug && isWithin(saysOf(one), saysOf(other))),
      ),
    );
  }

  /** In a source a sentence that names no medicine isn't taken for one about the medicine before it, and allergies are looked for. */
  #phrases(text: string, isSource: boolean): Phrase[] {
    const phrases: Phrase[] = [];
    let isInAllergies = false;
    let done = 0;
    let last: Phrase | undefined;
    for (const { start, length } of sentencesIn(text)) {
      const sentence = text.slice(start, start + length);
      const isAllergy = allergy.test(sentence);
      if (isSource) {
        const between = text.slice(done, start);
        const lines = between.split("\n").length - 1;
        const isLine = start === 0 || lines > 0;
        // An empty line, or another heading.
        if (isInAllergies && isLine && (lines > 1 || sentence.includes(":"))) isInAllergies = false;
        // A heading, and what is listed under it.
        if (isAllergy && (sentence.endsWith(":") || !sentence.includes(" "))) isInAllergies = true;
        done = start + length;
      }
      const isAfter = last !== undefined && !isSource;
      const mentions = this.#mentions(sentence, start, isAfter && repeat.test(sentence), isAfter);
      const own: Phrase[] = mentions
        .filter((one) => one.isDrug)
        .map((one) => ({ drug: one.says, mentions: [one], isAgainst: false }));
      const named = [...own];
      for (const mention of mentions.filter((one) => !one.isDrug)) {
        // Of the medicine nearest to it; in a sentence that names none, of the one that the sentence before it spoke of.
        const near = named.toSorted(
          (one, other) =>
            distance(one.mentions[0] as Mention, mention) - distance(other.mentions[0] as Mention, mention),
        )[0];
        let phrase = near ?? own[0] ?? (isSource ? undefined : last);
        if (!phrase) {
          phrase = { drug: "", mentions: [], isAgainst: false };
          own.push(phrase);
        }
        phrase.mentions.push(mention);
      }
      for (const phrase of own)
        phrase.isAgainst =
          isInAllergies || isAllergy || against.test(sentence.slice(0, (phrase.mentions[0]?.start ?? start) - start));
      phrases.push(...own);
      last = own.at(-1) ?? (mentions.length > 0 ? last : undefined);
    }
    return phrases;
  }

  /** `isAfter`: the sentence before named a medicine, so one that begins with a dose or a time is still about it. */
  #mentions(sentence: string, from: number, isAbout: boolean, isAfter: boolean): Mention[] {
    const found: Mention[] = [];
    const add = (start: number, given: string, isDrug: boolean, isTime: boolean) => {
      const text = given.trimEnd();
      if (found.some((one) => start < endOf(one) && start + text.length > one.start)) return;
      const says = isDrug ? text.toLowerCase() : `${isTime ? "t:" : "d:"}${normal(text)}`;
      found.push({ start, text, isDrug, says });
    };
    const each = (pattern: RegExp) =>
      [...sentence.matchAll(pattern)].map((one) => ({ start: one.index, text: one[0] }));
    for (const one of each(kind)) add(one.start, one.text, true, false);
    for (const one of each(word))
      if (this.#drugs.has(one.text.toLowerCase()) || ending.test(one.text)) add(one.start, one.text, true, false);
    for (const one of each(sig)) add(one.start, one.text, false, true);
    const doses = each(dose);
    const times = [...each(often), ...each(long)];
    const isOfMedicine =
      isAbout ||
      found.length > 0 ||
      doses.length > 0 ||
      taking.test(sentence) ||
      // "Every 6 hours.", "For 7 days."
      (isAfter && times.some(({ start }) => start <= 4));
    // Else it is how long to bite on the gauze.
    if (isOfMedicine) for (const one of times) add(one.start, one.text, false, true);
    for (const one of doses) add(one.start, one.text, false, false);
    for (const drug of found.filter((one) => one.isDrug)) {
      bareDose.lastIndex = endOf(drug);
      const match = bareDose.exec(sentence);
      if (match?.[1]) add(match.index + match[0].length - match[1].length, match[1], false, false);
    }
    return found.map((one) => ({ ...one, start: one.start + from })).sort((one, other) => one.start - other.start);
  }
}

const isWithin = (some: ReadonlySet<string>, others: ReadonlySet<string>) => [...some].every((one) => others.has(one));
const findings = (phrases: readonly Phrase[]): Finding[] =>
  phrases
    .flatMap(({ drug, mentions }) => mentions.map(({ start, text, says }) => ({ start, text, key: `${drug}|${says}` })))
    .sort((one, other) => one.start - other.start);

// ---- What a dose or a time says -----------------------------------------------------------------------------------------------------------

const ones = words(
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen",
);
const tens = words("twenty thirty forty fifty sixty seventy eighty ninety");
const numbers: ReadonlyMap<string, number> = new Map([
  ...([
    ["\u00BC", 0.25],
    ["\u00BD", 0.5],
    ["\u00BE", 0.75],
    ["half", 0.5],
    ["a", 1],
    ["an", 1],
  ] as const),
  ...ones.map((one, at) => [one, at] as const),
  ...tens.map((one, at) => [one, 20 + 10 * at] as const),
]);
const token = /\d+(?:[.,/]\d+)*|\.\d+|[\u00BC\u00BD\u00BE%]|\p{L}+/gu;
const sameWords: Readonly<Record<string, string>> = {
  ...{
    milligram: "mg",
    mgs: "mg",
    microgram: "mcg",
    ug: "mcg",
    "\u00B5g": "mcg",
    "\u03BCg": "mcg",
    gram: "g",
    gm: "g",
  },
  ...{ milliliter: "ml", millilitre: "ml", mls: "ml", cc: "ml", percent: "%", tab: "tablet", cap: "capsule" },
  ...{ teaspoon: "tsp", teaspoonful: "tsp", tablespoon: "tbsp", tablespoonful: "tbsp", ounce: "oz" },
  ...{ hr: "hour", h: "hour", min: "minute", wk: "week", x: "time", each: "every", bed: "bedtime" },
};
const sameTimes: Readonly<Record<string, string>> = {
  ...{
    daily: "1 time day",
    "every day": "1 time day",
    "once day": "1 time day",
    "once daily": "1 time day",
    qd: "1 time day",
  },
  ...{ "twice day": "2 time day", "twice daily": "2 time day", bid: "2 time day", "2 time daily": "2 time day" },
  ...{ tid: "3 time day", "3 time daily": "3 time day", qid: "4 time day", "4 time daily": "4 time day" },
  ...{ prn: "needed", "as needed": "needed", "if needed": "needed", "when needed": "needed" },
  ...{ qhs: "every bedtime", "at bedtime": "every bedtime", "before bedtime": "every bedtime" },
};

/**
 * "eight hundred milligrams" and "800mg" are one, and so are "q6h" and "every six hours", "one (1) tablet" and "1 tablet". What it doesn't know stays as
 * it is written, and is asked about once more than it need be.
 */
function normal(text: string): string {
  const tokens =
    text
      .toLowerCase()
      .replace(/\bq\.?\s*(?=\d)/g, "every ")
      // "t.i.d"
      .replace(/(?<=\b\p{L})\.(?=\p{L}\b)/gu, "")
      .replace(/\bper\s+cent\b/g, "percent")
      .match(token) ?? [];
  const parts: string[] = [];
  for (let at = 0; at < tokens.length; ) {
    const read = numberAt(tokens, at);
    if (read) {
      const shown = String(Math.round(read.value * 10_000) / 10_000);
      // "one (1)"
      if (parts.at(-1) !== shown) parts.push(shown);
      at = read.next;
      continue;
    }
    let one = tokens[at++] ?? "";
    one = sameWords[one] ?? one;
    if (one.length > 3 && one.endsWith("s") && one !== "doses") one = one.slice(0, -1);
    one = sameWords[one] ?? one;
    if (!["of", "per", "a", "an"].includes(one)) parts.push(one);
  }
  const says = parts.join(" ");
  return sameTimes[says] ?? says;
}

/** A number in figures, or in words as far as they make one. An "a" that is none ("3 times a day") is left out. */
function numberAt(tokens: readonly string[], at: number): { value: number; next: number } | null {
  const first = tokens[at] ?? "";
  if (/^[\d.]/.test(first)) {
    const [above = "", below, more] = first.split("/");
    if (below !== undefined && more === undefined && figure(below))
      return { value: figure(above) / figure(below), next: at + 1 };
    const value = figure(first);
    return Number.isNaN(value) ? null : { value, next: at + 1 };
  }
  let value = numbers.get(first);
  if (value === undefined || (at > 0 && (first === "a" || first === "an"))) return null;
  let next = at + 1;
  for (; next < tokens.length; next++) {
    const one = tokens[next] ?? "";
    const more = numbers.get(one);
    if (one === "hundred") value *= 100;
    else if (one === "thousand") value *= 1000;
    else if (one === "and" && tokens[next + 1] === "a" && tokens[next + 2] === "half") {
      value += 0.5;
      next += 2;
    } else if (one === "half" && value === 1) value = 0.5;
    else if (one === "a" && first === "half") continue;
    else if (
      value >= 20 &&
      value % 10 === 0 &&
      more !== undefined &&
      more >= 1 &&
      more < value &&
      (value < 100 ? more < 10 : more < 100) &&
      one.length > 2
    )
      value += more;
    else break;
  }
  return { value, next };
}

/** "1,000" is a thousand, "0,5" a half. */
const figure = (text: string): number =>
  Number(/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text) ? text.replaceAll(",", "") : text.replaceAll(",", ".") || "x");
