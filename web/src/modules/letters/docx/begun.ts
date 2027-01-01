// SPDX-License-Identifier: AGPL-3.0-or-later
// A new template to begin with (DocxMailMerge.CreateTemplate of the Windows app): the letter's name, then each field in a line of its own.
import { escaped } from "./xml";
import { bytesOf, zipped } from "./zip";

const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
const types = "http://schemas.openxmlformats.org/package/2006/content-types";
const relations = "http://schemas.openxmlformats.org/package/2006/relationships";
const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const packed = "application/vnd.openxmlformats-package.relationships+xml";
const document = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";

const run = (text: string) => `<w:r><w:t xml:space="preserve">${escaped(text)}</w:t></w:r>`;
const line = (name: string) =>
  `<w:p>${run(`${name}: `)}<w:fldSimple w:instr=" MERGEFIELD ${escaped(name)} ">${run(`«${name}»`)}</w:fldSimple></w:p>`;

export async function begunTemplate(heading: string, names: readonly string[]): Promise<Uint8Array<ArrayBuffer>> {
  const body = `${heading ? `<w:p>${run(heading)}</w:p>` : ""}${names.map(line).join("")}<w:sectPr/>`;
  return await zipped([
    {
      name: "[Content_Types].xml",
      bytes: bytesOf(
        `${head}<Types xmlns="${types}"><Default Extension="rels" ContentType="${packed}"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${document}"/></Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      bytes: bytesOf(
        `${head}<Relationships xmlns="${relations}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="word/document.xml"/></Relationships>`,
      ),
    },
    {
      name: "word/document.xml",
      bytes: bytesOf(`${head}<w:document xmlns:w="${word}"><w:body>${body}</w:body></w:document>`),
    },
  ]);
}
