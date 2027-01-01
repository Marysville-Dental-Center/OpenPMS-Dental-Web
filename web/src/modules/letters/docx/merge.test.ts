// SPDX-License-Identifier: AGPL-3.0-or-later
// Letters from Word templates: every field finds its value, wherever Word has put it, and what isn't understood is never half filled.
import { expect, test } from "vitest";
import { mergedLetter, NotTaken, openTemplate } from "./merge";
import { field, type Made, paragraph, partsOf, relation, simpleField, table, templateOf, words } from "./templates";
import { read, write } from "./xml";
import { limits, textOf, unzipped, zipped } from "./zip";

const values = new Map([
  ["fname", "Ines"],
  ["lname", "Demo & <Sample>"],
  ["reffname", "Carla"],
  ["address", "12 Example Street\nApt. 4"],
  ["city", "sampletown"],
  ["salutation", ""],
]);
const merge = async (made: Made) => {
  const template = await openTemplate(await templateOf(made), "letter.docx");
  const { file, lines } = await mergedLetter(template, values);
  const parts = await unzipped(file);
  const partOf = (name: string) => textOf(parts.find((one) => one.name === name)?.bytes ?? new Uint8Array());
  return { template, lines, parts, partOf, document: partOf("word/document.xml") };
};
const opened = async (made: Made, name = "letter.docx") => openTemplate(await templateOf(made), name);

test("a field that Word spread over several runs, a simple one, in a table, a header and a footer", async () => {
  const { template, lines, partOf, document } = await merge({
    body: [
      paragraph(words("Dear "), field("MERGEFIELD RefFName"), words(",")),
      table(
        paragraph(simpleField('MERGEFIELD "FName" \\* Upper')),
        paragraph(field("MERGEFIELD LName \\* MERGEFORMAT")),
      ),
      paragraph(field("MERGEFIELD Address")),
      paragraph(
        field('MERGEFIELD Salutation \\b "Dear " \\f "!"'),
        field('MERGEFIELD City \\b "in " \\f "." \\* Caps'),
      ),
    ].join(""),
    header: paragraph(field("MERGEFIELD FName")),
    footer: paragraph(words("Page "), field("PAGE"), words(" for "), simpleField("MERGEFIELD FName")),
  });
  expect(template.fields.map(({ name }) => name)).toEqual([
    "RefFName",
    "FName",
    "LName",
    "Address",
    "Salutation",
    "City",
  ]);
  // One without a value leaves nothing behind, and neither do its words before and after.
  expect(lines).toEqual(["Dear Carla,", "INES", "Demo & <Sample>", "12 Example Street\nApt. 4", "in Sampletown."]);
  expect(document).not.toMatch(/MERGEFIELD|fldChar|«|fldSimple/);
  expect(document).toContain("Demo &amp; &lt;Sample&gt;");
  // The value looks as the field did.
  expect(document).toContain('<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Carla</w:t></w:r>');
  expect(partOf("word/header1.xml")).toContain(">Ines<");
  expect(partOf("word/footer1.xml")).toContain(">Ines<");
  // The number of the page Word counts out by itself.
  expect(partOf("word/footer1.xml")).toMatch(/fldCharType="begin"/);
});

test("nothing beside a field goes with it, though Word has put both into one run", async () => {
  const { lines } = await merge({
    body: paragraph(
      '<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Dear </w:t><w:fldChar w:fldCharType="begin"/><w:instrText> MERGEFIELD FName </w:instrText><w:fldChar w:fldCharType="separate"/><w:t>x</w:t><w:fldChar w:fldCharType="end"/><w:t>, welcome</w:t></w:r>',
    ),
  });
  expect(lines).toEqual(["Dear Ines, welcome"]);
});

test("what the letter doesn't name is known before, and so is a form of its own for a date", async () => {
  const { fields } = await opened({
    body: paragraph(field("MERGEFIELD Nobody"), field('MERGEFIELD Birthdate \\@ "MMMM d, yyyy"')),
  });
  expect(fields).toEqual([
    { name: "Nobody", hasPicture: false },
    { name: "Birthdate", hasPicture: true },
  ]);
});

test("the source of the data and the template below it are taken off, and a template becomes a letter", async () => {
  const { partOf, template } = await merge({ body: paragraph(words("Made up")), isTemplate: true });
  // And that is known, so that the page says it.
  expect(template.takenOff).toEqual(["data source", "template"]);
  expect(partOf("word/settings.xml")).not.toMatch(/mailMerge|attachedTemplate/);
  expect(partOf("word/settings.xml")).toContain("w:zoom");
  expect(partOf("word/_rels/settings.xml.rels")).not.toMatch(/External|Made-up/);
  expect(partOf("[Content_Types].xml")).toContain("wordprocessingml.document.main+xml");
  expect(partOf("[Content_Types].xml")).not.toContain("template.main");
});

test("the same letter is the same file, so that one sent again is known", async () => {
  const template = await opened({ body: paragraph(field("MERGEFIELD FName")) });
  const [one, other] = [await mergedLetter(template, values), await mergedLetter(template, values)];
  expect(one.file).toEqual(other.file);
});

const refused: readonly [what: string, made: Made, name: string, words: RegExp][] = [
  ["macros by its name", { body: "" }, "letter.docm", /macros/],
  ["an older format", { body: "" }, "letter.doc", /older format/],
  ["another format", { body: "" }, "letter.exe", /not a Word file/],
  ["macros inside", { body: "", more: [{ name: "word/vbaProject.bin", text: "x" }] }, "letter.docx", /macros/],
  [
    "a file inside",
    { body: "", more: [{ name: "word/embeddings/oleObject1.bin", text: "x" }] },
    "a.docx",
    /another file/,
  ],
  [
    "a picture from outside",
    { body: "", links: [relation("rId7", "image", "https://example.com/a.png", true)] },
    "a.docx",
    /link to outside \(https:\/\/example.com/,
  ],
  [
    "a share without its mark",
    { body: "", links: [relation("rId7", "image", "\\\\made-up\\a.png")] },
    "a.docx",
    /outside/,
  ],
  [
    "text from outside",
    { body: paragraph(field('INCLUDETEXT "C:\\\\a.docx"')) },
    "a.docx",
    /can't be filled here: INCLUDETEXT/,
  ],
  ["a link in a field", { body: paragraph(field('HYPERLINK "https://example.com"')) }, "a.docx", /HYPERLINK/],
  ["a rule", { body: paragraph(field('IF a = b "x" "y"')) }, "a.docx", /can't be filled here: IF/],
  ["a block of Word's own", { body: paragraph(simpleField("ADDRESSBLOCK")) }, "a.docx", /ADDRESSBLOCK/],
  [
    "a field that doesn't end",
    {
      body: paragraph(
        '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>MERGEFIELD FName</w:instrText></w:r>',
      ),
    },
    "a.docx",
    /isn't whole/,
  ],
  ["entities", { body: "", footer: '<!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>' }, "a.docx", /part that/],
  ["XML that is cut off", { body: "", footer: "<a><b></a>" }, "a.docx", /isn't whole/],
];
test.each(refused)("a template with %s is refused with words", async (_, made, name, said) => {
  const fault = await opened(made, name).then(
    () => null,
    (error: unknown) => error,
  );
  expect(fault).toBeInstanceOf(NotTaken);
  expect((fault as Error).message).toMatch(said);
});

test("a merge field in a rule is no letter: the rule is named", async () => {
  const inner = field("MERGEFIELD FName");
  const body = paragraph(
    `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> IF </w:instrText></w:r>${inner}<w:r><w:instrText> = "a" "b" "c" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>b</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`,
  );
  await expect(opened({ body })).rejects.toThrow(/can't be filled here: IF/);
});

test("a file that isn't one, or that would fill the memory", async () => {
  await expect(openTemplate(new Uint8Array(40), "a.docx")).rejects.toThrow(/not a Word file/);
  await expect(openTemplate(new TextEncoder().encode("PK made up"), "a.docx")).rejects.toThrow(/not a Word file/);
  const whole = await templateOf({ body: paragraph(words("Made up")) });
  await expect(openTemplate(whole.slice(0, whole.length - 30), "a.docx")).rejects.toThrow(NotTaken);
  const many = Array.from({ length: limits.parts + 1 }, (_, at) => ({ name: `${at}`, bytes: new Uint8Array(1) }));
  await expect(unzipped(await zipped(many))).rejects.toThrow(/too large/);
  const twice = [...partsOf({ body: "" }), { name: "WORD/document.xml", bytes: new Uint8Array(1) }];
  await expect(unzipped(await zipped(twice))).rejects.toThrow(/not a Word file/);
  // A few thousand bytes that unpack to more than the limit.
  const large = await zipped([{ name: "a", bytes: new Uint8Array(limits.bytes + 1) }]);
  expect(large.length).toBeLessThan(200_000);
  await expect(unzipped(large)).rejects.toThrow(/too large/);
});

test("what isn't changed is written as it was", () => {
  const text =
    '<?xml version="1.0"?>\r\n<!-- made up --><a b="1 > 0" c=\'d\'><e/>x &amp; &#233;<!-- f --><g><![CDATA[<h>]]></g></a>';
  expect(write(read(text))).toBe(text);
});
