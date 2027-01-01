// SPDX-License-Identifier: AGPL-3.0-or-later
// Fills the merge fields of a letter's Word template, as DocxMailMerge of the Windows app does, and with that it takes no Word. What can't be filled
// is found before: a template is taken whole or not at all, and no code of a field is ever left in a letter.
import {
  allNamed,
  attributeOf,
  type Document,
  type Element,
  escaped,
  exchange,
  hasName,
  isElement,
  isNamed,
  read,
  textIn,
  within,
  write,
} from "./xml";
import { bytesOf, NotTaken, type Part, textOf, unzipped, zipped } from "./zip";

export { NotTaken } from "./zip";

/** A field of the template, by the name that it has in the data of the letter. */
export interface Wanted {
  name: string;
  /** It asks for a form of its own for a date or a number. The Windows app passes over that too. */
  hasPicture: boolean;
}
export interface Template {
  parts: readonly Part[];
  /** In the order in which they stand there, each once. */
  fields: readonly Wanted[];
  /** Links to outside that the letter won't have: the source of the data of an earlier merge, the template below this one. */
  takenOff: readonly ("data source" | "template")[];
}

/** What may hold text with fields in it. */
const isText = (name: string) => /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i.test(name);
const main = "word/document.xml";

// ---- What isn't taken ----------------------------------------------------------------------------------------------------------------

const outside = (what: string) =>
  new NotTaken(
    `The template has a link to outside (${what.slice(0, 120)}). Take it out in Word and save the template again.`,
  );
const isOutside = (target: string) => /^(?:[a-z][a-z\d+.-]*:|[\\/]{2})/i.test(target);
/** Where the data of the merge came from, and the template on which the file was made: both are taken off, and nobody follows them. */
const isTakenOff = (relation: Element) =>
  /\/(?:mailMerge\w*|attachedTemplate)$/i.test(attributeOf(relation, "Type") ?? "");

/** Fields that Word counts out by itself, from the letter alone. */
const own = new Set(
  "PAGE NUMPAGES SECTION SECTIONPAGES DATE TIME CREATEDATE SAVEDATE PRINTDATE REF PAGEREF NOTEREF TOC SEQ SYMBOL FORMTEXT FORMCHECKBOX FORMDROPDOWN".split(
    " ",
  ),
);

function checkName(name: string): void {
  if (/\.(?:docm|dotm)$/i.test(name))
    throw new NotTaken("The template may have macros, which are not run here. Save it in Word as .docx.");
  if (/\.(?:doc|dot|rtf)$/i.test(name))
    throw new NotTaken(
      "The template is in an older format. Save it in Word as .docx, and choose that file in the letter's setup.",
    );
  if (!/\.(?:docx|dotx)$/i.test(name)) throw new NotTaken("The template is not a Word file in the .docx format.");
}
/** What is left out of the letter. */
function checkParts(parts: readonly Part[]): Template["takenOff"] {
  const takenOff = new Set<Template["takenOff"][number]>();
  if (!parts.some(({ name }) => name.toLowerCase() === main))
    throw new NotTaken("The template is not a Word file in the .docx format.");
  for (const { name, bytes } of parts) {
    if (/vbaProject|vbaData|activeX|macrosheets/i.test(name))
      throw new NotTaken("The template has macros, which are not run here. Save it in Word as .docx.");
    if (/^word\/embeddings\/|oleObject|afchunk/i.test(name))
      throw new NotTaken("The template has another file in it. Take it out in Word and save the template again.");
    if (name === "[Content_Types].xml" && /macroEnabled/i.test(textOf(bytes)))
      throw new NotTaken("The template may have macros, which are not run here. Save it in Word as .docx.");
    if (!/\.rels$/i.test(name)) continue;
    for (const relation of allNamed(read(textOf(bytes)).root, "Relationship")) {
      const target = attributeOf(relation, "Target") ?? "";
      const isExternal = attributeOf(relation, "TargetMode")?.toLowerCase() === "external" || isOutside(target);
      if (!isExternal) continue;
      if (!isTakenOff(relation)) throw outside(target);
      takenOff.add(/attachedTemplate$/i.test(attributeOf(relation, "Type") ?? "") ? "template" : "data source");
    }
  }
  return [...takenOff].toSorted();
}

// ---- Fields --------------------------------------------------------------------------------------------------------------------------

interface Instruction {
  name: string;
  before: string;
  after: string;
  formats: readonly string[];
  hasPicture: boolean;
}
interface Found {
  instruction: Instruction;
  /** What goes, and in whose place the value comes. */
  elements: readonly Element[];
  /** The look of the value. */
  look: Element | undefined;
  w: string;
}
const notWhole = new NotTaken("A field in the template isn't whole. Put it in again in Word, and save the template.");

/** `null`: one that Word counts out by itself. */
function instructionOf(text: string): Instruction | null {
  const [, kind = ""] = /^\s*([^\s\\"]+)/.exec(text) ?? [];
  if (own.has(kind.toUpperCase())) return null;
  // A link within the letter leads nowhere else.
  if (kind.toUpperCase() === "HYPERLINK" && /^\s*HYPERLINK\s+\\l\s/i.test(text)) return null;
  if (kind.toUpperCase() !== "MERGEFIELD")
    throw new NotTaken(
      kind
        ? `The template has a field that can't be filled here: ${kind.toUpperCase().slice(0, 40)}. Use the Windows app for it.`
        : "The template has an empty field. Take it out in Word and save the template again.",
    );
  const [, quoted, bare, rest = ""] = /^\s*MERGEFIELD\s+(?:"([^"]*)"|([^\s\\]+))([\s\S]*)$/i.exec(text) ?? [];
  const name = (quoted ?? bare ?? "").trim();
  if (!name) throw notWhole;
  let [before, after] = ["", ""];
  const formats: string[] = [];
  for (const [, kind, inQuotes, word] of rest.matchAll(/\\([bf*])\s*(?:"([^"]*)"|([^\s\\]+))/gi)) {
    const argument = inQuotes ?? word ?? "";
    if (kind === "*") formats.push(argument.toLowerCase());
    else if (kind?.toLowerCase() === "b") before = argument;
    else after = argument;
  }
  return { name, before, after, formats, hasPicture: /\\[@#]/.test(rest) };
}

const copyOf = (element: Element): Element => {
  const copy: Element = { ...element, parent: null, children: [] };
  copy.children = element.children.map((child) => {
    if (!isElement(child)) return child;
    const one = copyOf(child);
    one.parent = copy;
    return one;
  });
  return copy;
};
const lookOf = (run: Element | undefined): Element | undefined =>
  run?.children.find((child): child is Element => isNamed(child, "rPr"));
const madeOf = (name: string, children: Element["children"], attributes = ""): Element => {
  const made: Element = { name, attributes, children, parent: null };
  for (const child of children) if (isElement(child)) child.parent = made;
  return made;
};

/** A run that has the sign of a field and something else as well is taken apart, so that nothing beside a field goes with it. */
function partRuns(root: Element): void {
  for (const run of allNamed(root, "r")) {
    const rest = run.children.filter((child) => isElement(child) && !isNamed(child, "rPr"));
    if (rest.length < 2 || !rest.some((child) => isNamed(child, "fldChar"))) continue;
    const look = lookOf(run);
    exchange(
      run,
      rest.map((child) => madeOf(run.name, [...(look ? [copyOf(look)] : []), child], run.attributes)),
    );
  }
}
const paragraphOf = (element: Element): Element | null => {
  let now: Element | null = element.parent;
  while (now && !hasName(now, "p")) now = now.parent;
  return now;
};

/** All merge fields of a part, as they stand there. Word may have spread one over many runs. */
function fieldsIn({ root }: Document): Found[] {
  partRuns(root);
  const found: Found[] = [];
  const all = [...within(root)];
  for (const simple of all.filter((one) => isNamed(one, "fldSimple"))) {
    const instruction = instructionOf(attributeOf(simple, "instr") ?? "");
    if (!instruction) continue;
    if (allNamed(simple, "fldSimple").length > 0 || allNamed(simple, "fldChar").length > 0) throw notWhole;
    found.push({
      instruction,
      elements: [simple],
      look: allNamed(simple, "rPr")[0],
      w: simple.name.replace("fldSimple", ""),
    });
  }
  const runs = all.filter((one) => isNamed(one, "r"));
  interface Open {
    begin: number;
    separate: number;
    text: string;
    /** Another field stands in its instruction. */
    hasInner: boolean;
  }
  const open: Open[] = [];
  for (const [at, run] of runs.entries())
    for (const child of run.children) {
      if (!isElement(child)) continue;
      const now = open.at(-1);
      if (isNamed(child, "instrText")) {
        if (!now || now.separate >= 0) throw notWhole;
        now.text += textIn(child);
      }
      if (!isNamed(child, "fldChar")) continue;
      const type = attributeOf(child, "fldCharType");
      if (type === "begin") {
        if (now && now.separate < 0) now.hasInner = true;
        open.push({ begin: at, separate: -1, text: "", hasInner: false });
      } else if (!now) throw notWhole;
      else if (type === "separate") now.separate = at;
      else if (type === "end") {
        open.pop();
        const outer = open.at(-1);
        // It stands in a rule, such as IF: the rule itself says what it is when it ends.
        if (outer && outer.separate < 0) continue;
        const instruction = instructionOf(now.text);
        if (now.hasInner) throw notWhole;
        if (!instruction) continue;
        const elements = runs.slice(now.begin, at + 1);
        const [first] = elements;
        const paragraph = first && paragraphOf(first);
        // A field in a field, or one that goes over two paragraphs, has no value of its own.
        if (!first || open.length > 0 || elements.some((one) => paragraphOf(one) !== paragraph)) throw notWhole;
        const shown = now.separate >= 0 && now.separate + 1 < at ? runs[now.separate + 1] : undefined;
        found.push({ instruction, elements, look: lookOf(shown) ?? lookOf(first), w: first.name.slice(0, -1) });
      }
    }
  if (open.length > 0) throw notWhole;
  if (allNamed(root, "altChunk").length > 0)
    throw new NotTaken("The template has another file in it. Take it out in Word and save the template again.");
  for (const one of all) {
    const source = isNamed(one, "imagedata") || isNamed(one, "fill") ? attributeOf(one, "src") : undefined;
    if (source && isOutside(source)) throw outside(source);
  }
  const order = new Map(all.map((one, at) => [one, at]));
  const placeOf = ({ elements: [first] }: Found) => (first && order.get(first)) ?? 0;
  return found.toSorted((one, other) => placeOf(one) - placeOf(other));
}

function written({ before, after, formats }: Instruction, value: string): string {
  let text = value.replace(/\r\n?/g, "\n");
  for (const format of formats) {
    if (format === "upper") text = text.toUpperCase();
    else if (format === "lower") text = text.toLowerCase();
    else if (format === "firstcap") text = text.charAt(0).toUpperCase() + text.slice(1);
    else if (format === "caps") text = text.replace(/(?<![\p{L}\p{N}])\p{Ll}/gu, (letter) => letter.toUpperCase());
  }
  return text && `${before}${text}${after}`;
}
function runOf(text: string, look: Element | undefined, w: string): Element[] {
  if (!text) return [];
  const lines = text
    .split("\n")
    .flatMap((line, at) => [
      ...(at > 0 ? [madeOf(`${w}br`, [])] : []),
      madeOf(`${w}t`, [{ raw: escaped(line), isText: true }], ' xml:space="preserve"'),
    ]);
  return [madeOf(`${w}r`, [...(look ? [copyOf(look)] : []), ...lines])];
}

// ---- The letter ----------------------------------------------------------------------------------------------------------------------

/** Reads a template and finds its fields. What isn't taken throws `NotTaken`, with the words for it. */
export async function openTemplate(file: Uint8Array<ArrayBuffer>, name: string): Promise<Template> {
  checkName(name);
  const parts = await unzipped(file);
  const takenOff = checkParts(parts);
  const fields = new Map<string, Wanted>();
  for (const part of parts.filter((one) => isText(one.name))) {
    for (const { instruction } of fieldsIn(read(textOf(part.bytes)))) {
      const key = instruction.name.toLowerCase();
      const before = fields.get(key);
      const hasPicture = instruction.hasPicture || (before?.hasPicture ?? false);
      fields.set(key, { name: before?.name ?? instruction.name, hasPicture });
    }
  }
  return { parts, fields: [...fields.values()], takenOff };
}

const types = {
  template: "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml",
  document: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
};

/** The letter: every merge field has its value, and one without a value has nothing. `values`: by the field's name in small letters. */
function filled({ parts }: Template, values: ReadonlyMap<string, string>): Part[] {
  const changed = ({ name, bytes }: Part, change: (root: Element) => void): Part => {
    const document = read(textOf(bytes));
    change(document.root);
    return { name, bytes: bytesOf(write(document)) };
  };
  const takeOut = (all: readonly Element[]) => {
    for (const one of all) exchange(one, []);
  };
  return parts.map((part) => {
    const name = part.name.toLowerCase();
    if (isText(part.name)) {
      const document = read(textOf(part.bytes));
      for (const { instruction, elements, look, w } of fieldsIn(document)) {
        const [first, ...others] = elements;
        if (!first) continue;
        exchange(first, runOf(written(instruction, values.get(instruction.name.toLowerCase()) ?? ""), look, w));
        takeOut(others);
      }
      return { name: part.name, bytes: bytesOf(write(document)) };
    }
    if (name === "word/settings.xml")
      return changed(part, (root) => takeOut([...allNamed(root, "mailMerge"), ...allNamed(root, "attachedTemplate")]));
    if (name.endsWith(".rels"))
      return changed(part, (root) => takeOut(allNamed(root, "Relationship").filter(isTakenOff)));
    if (part.name === "[Content_Types].xml")
      return { name: part.name, bytes: bytesOf(textOf(part.bytes).replaceAll(types.template, types.document)) };
    return part;
  });
}

/** What one reads in it, a line for each paragraph. */
function linesOf(parts: readonly Part[]): readonly string[] {
  const part = parts.find(({ name }) => name.toLowerCase() === main);
  if (!part) return [];
  const { root } = read(textOf(part.bytes));
  return allNamed(root, "p")
    .filter((paragraph) => allNamed(paragraph, "p").length === 0)
    .map((paragraph) =>
      [...within(paragraph)]
        .map((one) => {
          if (hasName(one, "t")) return textIn(one);
          if (hasName(one, "br") || hasName(one, "cr")) return "\n";
          // One in the look of the paragraph is a place for tabs, and not a tab.
          return hasName(one, "tab") && one.parent && hasName(one.parent, "r") ? "\t" : "";
        })
        .join(""),
    );
}

export async function mergedLetter(
  template: Template,
  values: ReadonlyMap<string, string>,
): Promise<{ file: Uint8Array<ArrayBuffer>; lines: readonly string[] }> {
  const parts = filled(template, values);
  return { file: await zipped(parts), lines: linesOf(parts) };
}
