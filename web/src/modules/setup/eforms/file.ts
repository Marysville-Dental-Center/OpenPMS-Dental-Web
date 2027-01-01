// SPDX-License-Identifier: AGPL-3.0-or-later
// An eForm as a file, to take it from one practice to another: the XML that Export of the Windows app writes (FrmEFormDefs, by XmlSerializer) and
// Import reads (EFormDefImport). It is read as data, member by member: nothing of it is run or asked for elsewhere. What nobody knows here isn't
// left away silently: the file is refused, and why.
import type { Operations, Schemas } from "../../../api/types";
import { types, type Whole } from "./eforms";

type Given = Operations["createEFormDefs"]["Body"]["EFormDefs"][number];
type Def = Given["EFormDef"];
type Field = Given["Fields"][number];

type Kind = "text" | "number" | "switch" | readonly string[];
type Members = readonly (readonly [name: string, kind: Kind | null])[];
/** In the order of the program. `null`: its own, which a new one gets anew. */
const ofDef: Members = [
  ["IsNew", null],
  ["EFormDefNum", null],
  ["FormType", Object.keys(types)],
  ["Description", "text"],
  ["DateTCreated", null],
  ["IsInternalHidden", "switch"],
  ["MaxWidth", "number"],
  ["RevID", null],
  ["ShowLabelsBold", "switch"],
  ["SpaceBelowEachField", "number"],
  ["SpaceToRightEachField", "number"],
  ["SaveImageCategory", null],
];
const fieldTypes: readonly Schemas["EnumEFormFieldType"][] = [
  "TextField",
  "Label",
  "DateField",
  "CheckBox",
  "RadioButtons",
  "SigBox",
  "PageBreak",
  "MedicationList",
  "PatientList",
  "InsPick",
];
const ofField: Members = [
  ["IsNew", null],
  ["EFormFieldDefNum", null],
  ["EFormDefNum", null],
  ["FieldType", fieldTypes],
  ["DbLink", "text"],
  ["ValueLabel", "text"],
  ["ItemOrder", null],
  ["PickListVis", "text"],
  ["PickListDb", "text"],
  ["IsHorizStacking", "switch"],
  ["IsTextWrap", "switch"],
  ["Width", "number"],
  ["FontScale", "number"],
  ["IsRequired", "switch"],
  ["ConditionalParent", "text"],
  ["ConditionalValue", "text"],
  ["LabelAlign", ["TopLeft", "LeftLeft", "Right"]],
  ["SpaceBelow", "number"],
  ["ReportableName", "text"],
  ["IsLocked", "switch"],
  ["Border", ["None", "ThreeD"]],
  ["IsWidthPercentage", "switch"],
  ["MinWidth", "number"],
  ["WidthLabel", "number"],
  ["SpaceToRight", "number"],
  ["AutoImport", "switch"],
  ["PrefillFromGuar", "switch"],
];
/** What the program leaves in a file beside these, and reads for nothing. */
const meansNothing = new Set(["IsDeleted", "IsInternal", "TagOD"]);
/** The texts in other languages. The program's own files don't have them, and it passes over what it doesn't know. */
const inLanguages = "Translations";

// ---- Writing ---------------------------------------------------------------------------------------------------------------------------

/** No XML may have these, whatever stands in the text. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are what it is about
const forbidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
const coded = (text: string): string =>
  text
    .replace(forbidden, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    // The program writes it as it is. Then whoever reads the file makes one sign of it and the line break after it.
    .replaceAll("\r", "&#xD;");
const element = (name: string, value: unknown): string =>
  value === "" ? `<${name} />` : `<${name}>${coded(String(value))}</${name}>`;
const usual = (kind: Kind | null): unknown =>
  kind === "text" ? "" : kind === "number" ? 0 : kind === "switch" ? false : (kind?.[0] ?? null);

export function toXml({ EFormDef, Fields }: Whole): string {
  const members = (list: Members, from: object, own: Readonly<Record<string, unknown>>, room: string) =>
    list.map(([name, kind]) => {
      const value = own[name] ?? (from as Record<string, unknown>)[name] ?? usual(kind);
      return `${room}${element(name, value)}`;
    });
  const own = {
    IsNew: false,
    EFormDefNum: 0,
    DateTCreated: EFormDef.DateTCreated?.slice(0, 19) ?? "0001-01-01T00:00:00",
    RevID: EFormDef.RevID ?? 0,
    SaveImageCategory: EFormDef.SaveImageCategory ?? 0,
  };
  const fields = Fields.flatMap((field, ItemOrder) => [
    "    <EFormFieldDef>",
    ...members(ofField, field, { IsNew: false, EFormFieldDefNum: 0, EFormDefNum: 0, ItemOrder }, "      "),
    ...(field.Translations.length > 0
      ? [
          `      <${inLanguages}>`,
          ...field.Translations.map(
            ({ Language, Translation }) =>
              `        <Translation Language="${coded(Language).replaceAll('"', "&quot;")}">${coded(Translation)}</Translation>`,
          ),
          `      </${inLanguages}>`,
        ]
      : []),
    "    </EFormFieldDef>",
  ]);
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<EFormDef xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">',
    ...members(ofDef, EFormDef, own, "  "),
    ...(fields.length > 0
      ? ["  <ListEFormFieldDefs>", ...fields, "  </ListEFormFieldDefs>"]
      : ["  <ListEFormFieldDefs />"]),
    "  <IsDeleted>false</IsDeleted>",
    "</EFormDef>",
  ].join("\r\n");
}

// ---- Reading ---------------------------------------------------------------------------------------------------------------------------

/** Far more than any form has: those of the program have some 100 KB. */
export const mostBytes = 5 * 1024 * 1024;
export const mostFiles = 50;
const mostFields = 5000;

/** What isn't right about a file, for the list. */
class Wrong extends Error {}

function readValue(name: string, kind: Kind, text: string, where: string): string | number | boolean {
  if (kind === "text") return text;
  const words = text.trim();
  const shown = words.length > 40 ? `${words.slice(0, 40)}…` : words;
  if (kind === "switch") {
    if (words === "true" || words === "1") return true;
    if (words === "false" || words === "0") return false;
    throw new Wrong(`${where}${name} is “${shown}”, and not yes or no`);
  }
  if (kind === "number") {
    if (/^[+-]?\d{1,9}$/.test(words)) return Number(words);
    throw new Wrong(`${where}${name} is “${shown}”, which is no number`);
  }
  if (kind.includes(words)) return words;
  throw new Wrong(`${where}${name} is “${shown}”, which this page doesn't know`);
}

function membersOf(from: Element, list: Members, where: string, other: string): Record<string, unknown> {
  const found: Record<string, unknown> = {};
  const seen = new Set<string>();
  for (const child of from.children) {
    const name = child.localName;
    if (meansNothing.has(name)) continue;
    if (seen.has(name)) throw new Wrong(`${where}${name} stands there twice`);
    seen.add(name);
    if (name === other) continue;
    const known = list.find(([one]) => one === name);
    if (!known) throw new Wrong(`${where}it has “${name}”, which this page doesn't know`);
    const [, kind] = known;
    if (kind === null) continue;
    if (child.children.length > 0) throw new Wrong(`${where}${name} has something in it that isn't text`);
    found[name] = readValue(name, kind, child.textContent ?? "", where);
  }
  return found;
}
const only = (from: Element, name: string): Element | undefined =>
  [...from.children].find((one) => one.localName === name);

function fieldOf(from: Element, at: number): Field {
  const where = `field ${at + 1}: `;
  if (from.localName !== "EFormFieldDef") throw new Wrong(`${where}it is no field but “${from.localName}”`);
  const given = membersOf(from, ofField, where, inLanguages);
  if (given.FieldType === undefined) throw new Wrong(`${where}it has no FieldType`);
  const Translations = [...(only(from, inLanguages)?.children ?? [])].map((one) => ({
    Language: one.getAttribute("Language") ?? "",
    Translation: one.textContent ?? "",
  }));
  if (Translations.some(({ Language, Translation }) => !Language || !Translation))
    throw new Wrong(`${where}a text in another language lacks its language or its words`);
  // What an older file doesn't have is as the program takes it.
  const lacking = { FontScale: 100, SpaceBelow: -1, SpaceToRight: -1 };
  return { ...lacking, ...given, ...(Translations.length > 0 && { Translations }) } as Field;
}

export type Read =
  /** `hasCategory`: it names an image category by its number, which is another one in another practice. */
  { def: Def; fields: readonly Field[]; hasCategory: boolean } | { why: string };

export function fromXml(text: string): Read {
  // A line break in a file is one sign for whoever reads XML, however the file has it.
  const words = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  // Nothing in such a file needs one, and with one a small file could become a huge one.
  if (/<!(?:DOCTYPE|ENTITY)/i.test(words)) return { why: "it has a document type, which no exported eForm has" };
  const read = new DOMParser().parseFromString(words, "application/xml");
  const root = read.documentElement;
  if (!root || read.querySelector("parsererror")) return { why: "it can't be read as an exported eForm" };
  if (root.localName !== "EFormDef") return { why: "it is no exported eForm" };
  try {
    const given = membersOf(root, ofDef, "", "ListEFormFieldDefs");
    const Description = String(given.Description ?? "").trim();
    if (!Description) throw new Wrong("the eForm has no description");
    const rows = [...(only(root, "ListEFormFieldDefs")?.children ?? [])];
    if (rows.length > mostFields) throw new Wrong(`it has ${rows.length} fields, and ${mostFields} are the most`);
    const category = (only(root, "SaveImageCategory")?.textContent ?? "").trim();
    return {
      def: { MaxWidth: 450, ...given, Description } as Def,
      fields: rows.map(fieldOf),
      hasCategory: !["", "0"].includes(category),
    };
  } catch (error) {
    if (error instanceof Wrong) return { why: error.message };
    throw error;
  }
}

/** The program's files are UTF-8, and an editor may have made them UTF-16. Nothing when it is no text. */
export function textOf(bytes: Uint8Array): string | null {
  const [first, second] = bytes;
  const name =
    first === 0xff && second === 0xfe ? "utf-16le" : first === 0xfe && second === 0xff ? "utf-16be" : "utf-8";
  try {
    return new TextDecoder(name, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
export async function readFile(file: File): Promise<Read> {
  if (file.size > mostBytes) return { why: `it is larger than ${mostBytes / 1024 / 1024} MB, and no eForm is` };
  const text = textOf(new Uint8Array(await file.arrayBuffer()));
  return text === null ? { why: "it is no text" } : fromXml(text);
}

const collate = new Intl.Collator("en-US", { sensitivity: "base" }).compare;
/** As the program goes through them. */
export const byName = (files: readonly File[]): readonly File[] =>
  files.toSorted((one, other) => collate(one.name, other.name));
