// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: Word templates as Word itself writes them, with fields spread over several runs.
import { bytesOf, type Part, zipped } from "./zip";

const w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const r = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
const main = "application/vnd.openxmlformats-officedocument.wordprocessingml.";

export const words = (text: string, look = "") => `<w:r>${look}<w:t xml:space="preserve">${text}</w:t></w:r>`;
export const paragraph = (...runs: readonly string[]) =>
  `<w:p w:rsidR="00A77B3E"><w:pPr><w:spacing w:after="0"/></w:pPr>${runs.join("")}</w:p>`;
/** As Word writes one that was edited: the instruction is cut in the middle, with marks of the spelling check between. */
export const field = (instruction: string, look = "<w:rPr><w:b/></w:rPr>") => {
  const middle = Math.ceil(instruction.length / 2);
  return [
    '<w:r w:rsidR="005D2C11"><w:fldChar w:fldCharType="begin"/></w:r>',
    `<w:r><w:instrText xml:space="preserve"> ${instruction.slice(0, middle)}</w:instrText></w:r>`,
    '<w:proofErr w:type="spellStart"/>',
    `<w:r w:rsidR="00F12A07"><w:instrText>${instruction.slice(middle)} </w:instrText></w:r>`,
    '<w:proofErr w:type="spellEnd"/>',
    '<w:r><w:fldChar w:fldCharType="separate"/></w:r>',
    `<w:r>${look}<w:t>«shown</w:t></w:r><w:r>${look}<w:t> before»</w:t></w:r>`,
    '<w:r><w:fldChar w:fldCharType="end"/></w:r>',
  ].join("");
};
export const simpleField = (instruction: string) =>
  `<w:fldSimple w:instr=" ${instruction.replaceAll('"', "&quot;")} "><w:r><w:rPr><w:i/></w:rPr><w:t>«shown»</w:t></w:r></w:fldSimple>`;
export const table = (...cells: readonly string[]) =>
  `<w:tbl><w:tblPr/><w:tr>${cells.map((cell) => `<w:tc><w:tcPr/>${cell}</w:tc>`).join("")}</w:tr></w:tbl>`;

const relations = (...all: readonly string[]) =>
  `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all.join("")}</Relationships>`;
export const relation = (id: string, type: string, target: string, isExternal = false) =>
  `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"${isExternal ? ' TargetMode="External"' : ""}/>`;

export interface Made {
  body: string;
  header?: string;
  footer?: string;
  /** Relations of the document. */
  links?: readonly string[];
  more?: readonly { name: string; text: string }[];
  isTemplate?: boolean;
}
/** With the data source of its last merge and the template it was made on, as most of them have. */
export function partsOf({ body, header, footer, links = [], more = [], isTemplate = false }: Made): Part[] {
  const part = (name: string, text: string): Part => ({ name, bytes: bytesOf(text) });
  const beside = (kind: "hdr" | "ftr", text: string) => `${head}<w:${kind} ${w}>${text}</w:${kind}>`;
  return [
    part(
      "[Content_Types].xml",
      `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${main}${isTemplate ? "template" : "document"}.main+xml"/></Types>`,
    ),
    part("_rels/.rels", relations(relation("rId1", "officeDocument", "word/document.xml"))),
    part(
      "word/document.xml",
      `${head}<w:document ${w} ${r}><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:body></w:document>`,
    ),
    part("word/_rels/document.xml.rels", relations(relation("rId1", "settings", "settings.xml"), ...links)),
    part(
      "word/settings.xml",
      `${head}<w:settings ${w} ${r}><w:zoom w:percent="100"/><w:attachedTemplate r:id="rId1"/><w:mailMerge><w:mainDocumentType w:val="formLetters"/><w:dataSource r:id="rId2"/></w:mailMerge></w:settings>`,
    ),
    part(
      "word/_rels/settings.xml.rels",
      relations(
        relation("rId1", "attachedTemplate", "file:///C:\\Made-up\\Letters.dotx", true),
        relation("rId2", "mailMergeSource", "file:///C:\\Made-up\\data.txt", true),
      ),
    ),
    ...(header ? [part("word/header1.xml", beside("hdr", header))] : []),
    ...(footer ? [part("word/footer1.xml", beside("ftr", footer))] : []),
    ...more.map(({ name, text }) => part(name, text)),
  ];
}
export const templateOf = (made: Made) => zipped(partsOf(made));
