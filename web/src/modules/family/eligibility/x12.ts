// SPDX-License-Identifier: AGPL-3.0-or-later
// A message of the insurance format (X12), cut into its lines, and what of it isn't shown to everybody.

/** The name of the line stands first, its elements behind it: `["EB", "C", "IND"]`. */
export type Segment = readonly string[];

export interface Message {
  segments: readonly Segment[];
  /** Between the parts of one element. */
  component: string;
  /** Between several values of one element. Older messages have none. */
  repetition: string;
}

const isSign = (one: string | undefined): one is string => one !== undefined && /^[^\p{L}\p{N}\s]$/u.test(one);

/** The first line has a fixed length and names the signs that the others are cut by. `null`: it is no such message. */
export function messageOf(given: string): Message | null {
  const text = given.replace(/[\r\n]/g, "").trimStart();
  const [element, component, end] = [text[3], text[104], text[105]];
  if (!text.startsWith("ISA") || !isSign(element) || !isSign(component) || !isSign(end)) return null;
  if (element === component || element === end || component === end) return null;
  const segments = text
    .split(end)
    .filter((one) => one.trim() !== "")
    .map((one) => one.trim().split(element));
  const repetition = segments[0]?.[11];
  return { segments, component, repetition: isSign(repetition) ? repetition : "" };
}

/** An element, or one part of it. Counted from 1, as the format does. */
export const at = (segment: Segment, element: number): string => segment[element]?.trim() ?? "";
export const partAt = (segment: Segment, element: number, part: number, { component }: Message): string =>
  at(segment, element).split(component)[part - 1]?.trim() ?? "";

/** Some payers write addresses of pages with "%3A" and the like, as their signs would cut the line. */
export function readable(text: string): string {
  if (!text.includes("%")) return text;
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
/** The pages that a line names. */
export const linksIn = (segment: Segment): readonly string[] => [
  ...new Set(segment.flatMap((element) => readable(element).match(/https?:\/\/[^\s"<>]+/gi) ?? [])),
];

/** The group number that the payer has. "" when it names none. */
export const groupNumOf = ({ segments }: Message): string => {
  const found = segments.find((one) => one[0] === "REF" && at(one, 1) === "6P");
  return found ? at(found, 2) : "";
};

// ---- What isn't shown to everybody ----

export interface Hidden {
  /** Without "Patient Birthdate View". */
  birthdate: boolean;
  /** Without "Patient Social Security Number View". */
  ssn: boolean;
}

const bare = (text: string) => text.replace(/[-\s]/g, "");
const isNine = (text: string) => /^\d{9}$/.test(bare(text));
const isSsn = (qualifier: string | undefined) => qualifier !== undefined && ["34", "SY"].includes(qualifier.trim());
const allX = (text: string) => text.replace(/[\p{L}\p{N}]/gu, "x");
const butFour = (text: string) => bare(text).slice(-4).padStart(bare(text).length, "x");
/** The insured person, the one who depends on them, and the patient. */
const persons = new Set(["IL", "03", "QC"]);

/**
 * The message for the raw view. Birth dates and Social Security numbers as the Windows app hides them, also where such a number stands
 * again without its name. Who it is, and the member number, stand on the page already and never in the raw view.
 */
export function masked(message: Message, { birthdate, ssn }: Hidden): Message {
  const { component } = message;
  const numbers = new Set<string>();
  const number = (text: string) => {
    if (bare(text).length <= 4) return text;
    if (bare(text).length >= 9) numbers.add(bare(text));
    return butFour(text);
  };
  const first = message.segments.map((segment) => {
    const [id = ""] = segment;
    const next = [...segment];
    if (id === "DMG" && birthdate) next[2] = allX(next[2] ?? "");
    if (ssn) {
      const isNumber = ["NM1", "N1", "REF"].includes(id);
      for (let place = 1; place < next.length; place++) {
        const element = next[place] ?? "";
        if (place > 1 && isSsn(segment[place - 1]) && (isNumber || isNine(element))) {
          next[place] = number(element);
          continue;
        }
        const parts = element.split(component);
        next[place] = parts
          .map((part, count) =>
            count > 0 && isSsn(parts[count - 1]) && (id === "REF" || isNine(part)) ? number(part) : part,
          )
          .join(component);
      }
    }
    if (id === "NM1" && persons.has(at(segment, 1)))
      for (const place of [3, 4, 5, 9]) if (next[place]) next[place] = allX(next[place]);
    return next;
  });
  const segments = first.map((segment) =>
    numbers.size === 0
      ? segment
      : segment.map((element) =>
          element
            .split(component)
            .map((part) => (numbers.has(bare(part)) ? butFour(part) : part))
            .join(component),
        ),
  );
  return { ...message, segments };
}
