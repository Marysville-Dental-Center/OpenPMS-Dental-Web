// SPDX-License-Identifier: AGPL-3.0-or-later
// What a visit summary, a claim's narrative or a letter is written from, as it is sent: the ticked texts of the chart under their headings. After DocumentParts.cs and DraftPlaceholders.cs
// of the Windows app. The patient's name and numbers never stand in it: there are four words in brackets for the names, which the server leaves as they
// are and which alone are filled in afterwards. What the server took out itself stays in brackets, for a person to write in or to take out.
import { plain } from "../../../app/dictation/jobs";

const headings = [
  "Referral",
  "Procedures of the claim",
  "Completed at the visit",
  "Notes",
  "Findings on the chart",
  "Perio readings",
  "Planned treatment",
  "Next appointment",
] as const;
export type Heading = (typeof headings)[number];
export interface Source {
  heading: Heading;
  /** In the list that somebody ticks: "EX274 Crown, tooth 14". */
  what: string;
  /** Where it stands: "Group note, 12/03/2026". */
  from: string;
  /** As it is sent. */
  text: string;
}
export const inOrder = (sources: readonly Source[]): Source[] =>
  sources.toSorted((one, other) => headings.indexOf(one.heading) - headings.indexOf(other.heading));

export interface Names {
  /** As the document names them: in their own summary by the name that they go by. */
  patient: string;
  /** Every name of the patient, to find it again in a text. */
  all: readonly string[];
  doctor: string;
  practice: string;
  phone: string;
}
export const tokens = {
  patient: "[patient name]",
  doctor: "[doctor]",
  practice: "[practice]",
  phone: "[practice phone]",
} as const;

/** What the server writes for something of the patient's that it took out. */
export const takenOut: Readonly<Record<string, string>> = {
  "[patient]": "a name or number",
  "[birth date]": "a birth date",
  "[phone]": "a phone number",
  "[email]": "an e-mail address",
  "[address]": "an address",
  "[number]": "a chart, insurance or Social Security number",
};

/** The page's own words filled in. One for which there is no name stays, and is a blank. */
export const fill = (text: string, names: Names): string =>
  (Object.keys(tokens) as (keyof typeof tokens)[]).reduce(
    (now, one) => (names[one] ? now.replaceAll(tokens[one], names[one]) : now),
    text,
  );

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const inBrackets = new RegExp(`(${[...Object.values(tokens), ...Object.keys(takenOut)].map(escaped).join("|")})`, "i");
function swap(text: string, name: string, token: string, flags: string): string {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, `gu${flags}`);
  // What is a word in brackets already is left: "[patient name]", for a patient named Name.
  return text
    .split(inBrackets)
    .map((part, at) => (at % 2 === 1 ? part : part.replace(pattern, () => token)))
    .join("");
}
const longest = (all: readonly string[]) =>
  [...new Set(all.map((one) => one.trim()).filter((one) => one.length > 1))].sort(
    (one, other) => other.length - one.length,
  );

function withoutPatient(text: string, { patient, all }: Names): string {
  return longest([...all, patient]).reduce((now, name) => {
    // A name alone can be somebody else's, as the mother's: only what was filled in, or the whole name, is the patient.
    const isWhole = /\s/.test(name) || name.toLowerCase() === patient.trim().toLowerCase();
    return swap(now, name, isWhole ? tokens.patient : "[patient]", "i");
  }, text);
}
export const isPatientNamed = (text: string, names: Names): boolean => withoutPatient(text, names) !== text;

/** The other way round, for a text that is sent again. */
export function takeOut(text: string, names: Names): string {
  const others = (["doctor", "practice", "phone"] as const)
    .filter((one) => names[one].trim().length > 1)
    .sort((one, other) => names[other].length - names[one].length);
  return withoutPatient(
    others.reduce((now, one) => swap(now, names[one].trim(), tokens[one], ""), text),
    names,
  );
}

export interface Request {
  /** All of it that stands in the chart: nothing can rest on what comes after. */
  chart: string;
}
/** The server takes so much. */
export const longestRequest = 100_000;
export const longestChange = 500;
export const longestBefore = 20_000;

/** A note's own blank that is spelled like one of ours would be filled in. */
const withoutTokens = (text: string): string =>
  Object.values(tokens).reduce(
    (now, one) => now.replaceAll(new RegExp(escaped(one), "gi"), `(${one.slice(1, -1)})`),
    text,
  );

/** Same texts, same order, same words each time. `isLetter`: the layout has what stands around the text. */
export function requestOf(ticked: readonly Source[], isLetter = false): Request {
  const { patient, doctor, practice, phone } = tokens;
  const lines = [`Patient: ${patient}`, `Treating provider: ${doctor}`, `Practice: ${practice}, telephone ${phone}`];
  if (isLetter)
    lines.push("The practice's letter prints the address, the date, the greeting and the signature around this text.");
  let heading = "";
  for (const one of inOrder(ticked)) {
    if (one.heading !== heading) lines.push("", one.heading);
    heading = one.heading;
    lines.push(`- ${withoutTokens(plain(one.text))}`);
  }
  return { chart: `${lines.join("\n")}\n` };
}

/** One line of what to change, without what the server mustn't get, and not half a word in brackets at its end. */
export function changeOf(typed: string, names: Names): string {
  const text = takeOut(plain(typed).split(/\s+/).filter(Boolean).join(" "), names);
  if (text.length <= longestChange) return text;
  const cut = text.slice(0, longestChange);
  return (cut.lastIndexOf("[") > cut.lastIndexOf("]") ? cut.slice(0, cut.lastIndexOf("[")) : cut).trimEnd();
}
