// SPDX-License-Identifier: AGPL-3.0-or-later
// Which code stands for which kind of work that is said at an exam (WorkWords.cs, WorkCodeTable.cs, WorkCodeChoices.cs). What is saved is
// a text that the Windows app reads too.
import type { Code } from "../codes";

type Fact = "surfaces" | "position" | "toothType" | "arch" | "dentition";
export type Area = "Tooth" | "Surfaces" | "Arch" | "Mouth" | "Quadrant";
export interface Word {
  key: string;
  name: string;
  area: Area;
  facts: readonly Fact[];
}
const filling: readonly Fact[] = ["surfaces", "position", "dentition"];
const word = (key: string, name: string, area: Area = "Tooth", facts: readonly Fact[] = []): Word => ({
  key,
  name,
  area,
  facts,
});
/** Without a bridge and its parts of which no material was said: those are asked about each time. */
export const allWords: readonly Word[] = [
  word("Amalgam", "Amalgam", "Surfaces", filling),
  word("Composite", "Composite", "Surfaces", filling),
  word("GlassIonomer", "Glass ionomer", "Surfaces", filling),
  word("Filling", "Filling (material not said)", "Surfaces", filling),
  word("Inlay", "Inlay", "Surfaces", ["surfaces"]),
  word("Onlay", "Onlay", "Surfaces", ["surfaces"]),
  word("Sealant", "Sealant"),
  word("Veneer", "Veneer"),
  word("Crown", "Crown (material not said)"),
  word("CrownPfm", "PFM crown"),
  word("CrownZirconia", "Zirconia crown"),
  word("CrownCeramic", "Ceramic crown"),
  word("CrownGold", "Gold crown"),
  word("CrownStainless", "Stainless steel crown", "Tooth", ["dentition"]),
  word("RootCanal", "Root canal", "Tooth", ["toothType"]),
  word("Apicoectomy", "Apicoectomy", "Tooth", ["toothType"]),
  word("PostCore", "Post and core"),
  word("Post", "Post"),
  word("Buildup", "Core buildup"),
  word("Implant", "Implant"),
  word("ImplantCrown", "Implant crown"),
  word("PonticPfm", "PFM pontic"),
  word("PonticCeramic", "Ceramic or zirconia pontic"),
  word("PonticMetal", "Full metal pontic"),
  word("BridgeRetainerPfm", "PFM bridge retainer"),
  word("BridgeRetainerCeramic", "Ceramic or zirconia bridge retainer"),
  word("BridgeRetainerMetal", "Full metal bridge retainer"),
  word("Denture", "Denture", "Arch", ["arch"]),
  word("PartialDenture", "Partial denture", "Arch", ["arch"]),
  word("NightGuard", "Night guard", "Mouth"),
  word("BondedRetainer", "Bonded retainer", "Arch", ["arch"]),
  word("ScalingRootPlaning", "Scaling and root planing", "Quadrant"),
];

/** When a code counts. Blank is always. */
export interface Case {
  key: string;
  /** "1" to "5" */
  surfaces: string;
  position: string;
  /** "U", "L" */
  arch: string;
  dentition: string;
}
export interface Choice extends Case {
  code: string;
}
const names = ["surfaces", "position", "arch", "dentition"] as const;
type Name = (typeof names)[number];

/** What each condition of a word can be, without "always". */
export const valuesOf = ({ facts }: Word, name: Name): readonly string[] => {
  const has = (fact: Fact) => facts.includes(fact);
  if (name === "surfaces") return has("surfaces") ? ["1", "2", "3", "4", "5"] : [];
  if (name === "arch") return has("arch") ? ["U", "L"] : [];
  if (name === "dentition") return has("dentition") ? ["Primary", "Permanent"] : [];
  return has("toothType") ? ["Anterior", "Premolar", "Molar"] : has("position") ? ["Anterior", "Posterior"] : [];
};
export const nameOfValue = (name: Name, value: string): string =>
  name === "surfaces"
    ? `${value} ${value === "1" ? "surface" : "surfaces"}`
    : name === "arch"
      ? value === "U"
        ? "upper"
        : "lower"
      : name === "dentition"
        ? `${value.toLowerCase()} tooth`
        : value.toLowerCase();

export function caseText(one: Case): string {
  const text = names
    .filter((name) => one[name])
    .map((name) => nameOfValue(name, one[name]))
    .join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Every case of a word by itself. */
export function casesOf(of: Word): readonly Case[] {
  let all: Case[] = [{ key: of.key, surfaces: "", position: "", arch: "", dentition: "" }];
  for (const name of names) {
    const values = valuesOf(of, name);
    if (values.length > 0) all = all.flatMap((one) => values.map((value) => ({ ...one, [name]: value })));
  }
  return all;
}

/** Whether the single case is one of those for which the other speaks. */
export const isWithin = (single: Case, wide: Case): boolean =>
  single.key === wide.key && names.every((name) => !wide[name] || wide[name] === single[name]);
const countOf = (one: Case): number => names.filter((name) => one[name]).length;

/** As it is saved: "Filling|2|Anterior||Primary=EX001;...". Nothing when it can't be read: then nothing of it counts. */
export function readChoices(text: string): readonly Choice[] | null {
  const all: Choice[] = [];
  for (const part of text.split(";").filter(Boolean)) {
    const [conditions = "", code = "", ...more] = part.split("=");
    const [key = "", surfaces = "", position = "", arch = "", dentition = "", ...others] = conditions.split("|");
    const of = allWords.find((one) => one.key === key);
    const isKnown = of || /^(Bridge|Pontic)/.test(key);
    if (!isKnown || !code || more.length > 0 || others.length > 0 || conditions.split("|").length !== 5) return null;
    all.push({ key, surfaces, position, arch, dentition, code });
  }
  return all;
}
export const choicesText = (all: readonly Choice[]): string =>
  all.map((one) => `${one.key}|${one.surfaces}|${one.position}|${one.arch}|${one.dentition}=${one.code}`).join(";");

/** That with the most conditions counts; with two different ones of the same rank none does. */
export function codeFor(single: Case, all: readonly Choice[]): string {
  const fitting = all.filter((one) => isWithin(single, one));
  const most = Math.max(0, ...fitting.map(countOf));
  const codes = new Set(fitting.filter((one) => countOf(one) === most).map(({ code }) => code));
  const [first = ""] = codes;
  return codes.size === 1 ? first : "";
}

/** Cases with the same code as one line, where together they are all of a condition. */
export function joined(singles: readonly Choice[]): readonly Choice[] {
  let all = [...singles];
  for (const name of ["dentition", "position", "surfaces", "arch"] as const) {
    const next: Choice[] = [];
    const done = new Set<Choice>();
    for (const one of all) {
      if (done.has(one)) continue;
      const of = allWords.find(({ key }) => key === one.key);
      const count = of ? valuesOf(of, name).length : 0;
      const isLike = (other: Choice) =>
        other.key === one.key &&
        other.code === one.code &&
        other[name] !== "" &&
        names.every((each) => each === name || other[each] === one[each]);
      const like = one[name] ? all.filter(isLike) : [];
      if (count > 0 && like.length === count) {
        for (const each of like) done.add(each);
        next.push({ ...one, [name]: "" });
      } else next.push(one);
    }
    all = next;
  }
  return all;
}

/** All lines of the table, those without a code too. */
export const linesOf = (choices: readonly Choice[]): readonly Choice[] =>
  allWords.flatMap((of) => joined(casesOf(of).map((one) => ({ ...one, code: codeFor(one, choices) }))));

/** With another code for all cases that `next` speaks for. Blank takes it away. */
export function withCode(choices: readonly Choice[], next: Choice): readonly Choice[] {
  const others = choices.filter(({ key }) => key !== next.key);
  const of = allWords.find(({ key }) => key === next.key);
  if (!of) return choices;
  const singles = casesOf(of).map((one) => ({
    ...one,
    code: isWithin(one, next) ? next.code : codeFor(one, choices),
  }));
  return [...others, ...joined(singles.filter(({ code }) => code))];
}

const areas: Readonly<Record<string, string>> = {
  Surf: "surfaces of a tooth",
  Tooth: "a tooth",
  Quad: "a quadrant",
  Sextant: "a sextant",
  Arch: "an arch",
  ToothRange: "a range of teeth",
};
const own: Readonly<Record<Area, string>> = {
  Surfaces: "surfaces of a tooth",
  Tooth: "a tooth",
  Arch: "an arch",
  Quadrant: "a quadrant",
  Mouth: "the mouth",
};
const fits: Readonly<Record<Area, readonly string[]>> = {
  Surfaces: ["Surf", "Tooth"],
  Tooth: ["Tooth"],
  Arch: ["Arch", "ToothRange", "None", "Mouth"],
  Quadrant: ["Quad"],
  Mouth: ["None", "Mouth", "Arch"],
};
export function codeFault({ name, area }: Word, code: Code | undefined): string | null {
  if (!code) return "Pick a procedure code.";
  if (/[|;=]/.test(code.ProcCode)) return "This procedure code cannot be kept for a spoken word.";
  return fits[area].includes(code.TreatArea)
    ? null
    : `This code is entered for ${areas[code.TreatArea] ?? "the mouth"}, and ${name.toLowerCase()} is said of ${own[area]}.`;
}

/* Devices */

const keyNames: Readonly<Record<string, string>> = {
  PageUp: "Page Up",
  PageDown: "Page Down",
  Left: "Left Arrow",
  Right: "Right Arrow",
  Up: "Up Arrow",
  Down: "Down Arrow",
  VolumeUp: "Volume Up",
  VolumeDown: "Volume Down",
  VolumeMute: "Mute",
  MediaNext: "Next Track",
  MediaPrevious: "Previous Track",
  MediaStop: "Stop",
  MediaPlayPause: "Play/Pause",
};
/** "Key.F13" as "F13". Those of media buttons are numbers that only the Windows app names. */
export const buttonText = (button: string): string => {
  const name = button.replace(/^Key\./, "");
  return keyNames[name] ?? name.replace(/^Num(\d)$/, "Number pad $1").replace(/^Consumer\./, "Media button ");
};
export const actionText = (action: string): string => (action === "NextTooth" ? "Next Tooth" : action);
