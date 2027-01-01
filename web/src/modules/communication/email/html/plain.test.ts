// SPDX-License-Identifier: AGPL-3.0-or-later
// Plain text, and values that are filled in, as markup: the same tables as in the Windows app, so that both programs write the same.
import { expect, test } from "vitest";
import { plainOf, toMarkupValue, toPlainMarkup } from "./translate";

/** The text, and its markup. "_" is the sign that takes no room. */
const texts: [text: string, markup: string][] = [
  ["", ""],
  ["See you at 3, thanks.", "See you at 3, thanks."],
  ["&", "&"],
  ["&&", "&&"],
  ["a & b &amp; c", "a & b &amp; c"],
  ["<b>bold</b>", "&<b&>bold&</b&>"],
  ["&<", "&&<"],
  ["&>", "&&>"],
  ["&&<b&&>", "&&&<b&&&>"],
  ["Pat Example <pat@example.com>", "Pat Example &<pat@example.com&>"],
  ['<img src="logo.png"></img>', '&<img src="logo.png"&>&</img&>'],
  ["<h1>Heading</h1>", "&<h1&>Heading&</h1&>"],
  ["[[img:logo.png]]", "[_[img:logo.png]_]"],
  ["[[keywords: one, two]]", "[_[keywords: one, two]_]"],
  ["[[a page]]", "[_[a page]_]"],
  ["[[12]]", "[_[12]_]"],
  ["[[file:C:\\a.txt]]", "[_[file:C:\\a.txt]_]"],
  ["[[folder:C:\\a]]", "[_[folder:C:\\a]_]"],
  ["[[filecloud:AtoZ/a.txt]]", "[_[filecloud:AtoZ/a.txt]_]"],
  ["[[foldercloud:AtoZ/a]]", "[_[foldercloud:AtoZ/a]_]"],
  ["[[list:Names]]", "[_[list:Names]_]"],
  ["[[PatNum:12]]", "[_[PatNum:12]_]"],
  ["[[color:red|text]]", "[_[color:red|text]_]"],
  ["[[font:courier|text]]", "[_[font:courier|text]_]"],
  ["[[color:red|two\r\nlines]]", "[_[color:red|two\r\nlines]_]"],
  ["[[unfinished", "[_[unfinished"],
  ["the end]]", "the end]_]"],
  ["[[[a]]]", "[_[_[a]_]_]"],
  ["a[0] b[1]", "a[0] b[1]"],
  ['{|\n!Width="100"|Head\n|-\n|Cell\n|}', '{_|\n!Width="100"|Head\n|-\n|Cell\n|_}'],
  ["{|}", "{_|_}"],
  ["{{nbsp}}", "{_{nbsp}}"],
  ["{{other}}", "{{other}}"],
  ["*one\r\n*two", "{{nbsp}}*one\r\n{{nbsp}}*two"],
  ["* one\n** two", "{{nbsp}}* one\n{{nbsp}}** two"],
  ["#1\n#2", "{{nbsp}}#1\n{{nbsp}}#2"],
  ["text\n * not at the start", "text\n * not at the start"],
  ["2*3 #4", "2*3 #4"],
  ["'''bold''' ''italic''", "'''bold''' ''italic''"],
  ["== Heading ==", "== Heading =="],
  ["-----\r\n_____", "-----\r\n_____"],
  ["two  spaces", "two  spaces"],
  [
    "Gr\u00fc\u00dfe, \u00c4rztin M\u00fcller \u5c71 \ud83d\ude00",
    "Gr\u00fc\u00dfe, \u00c4rztin M\u00fcller \u5c71 \ud83d\ude00",
  ],
  ["form\ffeed, half \ud83d pair", "form feed, half   pair"],
  ["old\rlines\r*one", "old\r\nlines\r\n{{nbsp}}*one"],
  ["[cid:image001.png]", "[cid:image001.png]"],
  ["@@@body@@@", "@@@body@@@"],
];
/** The value, the template before it, and what is filled in. */
const values: [value: string, before: string, filled: string][] = [
  ["Ann", "Dear ", "Ann"],
  ["Ann & Bob", "Dear ", "Ann & Bob"],
  ["<b>x</b>", "Dear ", "&<b&>x&</b&>"],
  ["[[img:logo.png]]", "Dear ", "_[_[_img:logo.png_]_]_"],
  ["[SSN]", "Dear ", "_[_SSN_]_"],
  ["a||b!!c", "|", "a_|_|_b_!_!c"],
  ["{|x|}", "", "_{_|_x_|_}_"],
  ["Tom &", "Dear ", "Tom _&_"],
  ["#5", "Suite ", "#5"],
  ["#5", "", "{{nbsp}}#5"],
  ["#5", "Line\r\n", "{{nbsp}}#5"],
  ["#5", "a|", "#5"],
  ["#5", "[[color:red|", "#5"],
  ["#5", '{|\n!Width="100"|Head\n|-\n|', "{{nbsp}}#5"],
  ["*5", '{|\n!Width="100"|Head!!Width="100"|Head\n|-\n|a||[Title]', "{{nbsp}}*5"],
  ["#5", '{|\n!Width="100"|', "#5"],
  ["#5", '{|\n!Width="100"|Head\n|-\n|[[color:red|', "#5"],
  ["#5", '{|\n!Width="100"|Head\n|-\n|a\n|}\na||', "#5"],
  ["#5", "Line\n[Title][NameF]", "{{nbsp}}#5"],
  ["one\n*two", "List: ", "one\n{{nbsp}}*two"],
  ["a\"b'c", '<a href="', "a%22b%27c"],
  ["a\"b'c", '<a href="x">', "a\"b'c"],
  ["a\"b'c", "5 &< ", "a\"b'c"],
  ["a\"b'c", "<img src='", "a%22b%27c"],
  ["a\"b'c", '<a title="', "a\u201db'c"],
  ["a\"b'c", '<a href="x" title=\'', 'a"b\u2019c'],
  ["a\"b'c", '<a title="&<x&>" name=', "a\u201db\u2019c"],
  ["a\"b'c <d>", '<a title="3 < ', "a\u201db'c &<d&>"],
  ["a\"b'c", '<a title="3 > ', "a\u201db'c"],
  ["a\"b'c", "<a title='< 3 > ", 'a"b\u2019c'],
  ["a\"b'c", '<a href="https://www.example.com/?a=<3>&b=', "a%22b%27c"],
  ["a\"b'c", '<a title="x=\'" name="', "a\u201db'c"],
  ["a\"b'c", '<a title="3 > 2">', "a\"b'c"],
  ["a\"b'c", '<b>"3 < ', "a\"b'c"],
  ["1 Main St\r\nSuite 2\n#3", '<a href="', "1 Main St Suite 2 #3"],
  ["a\"b'c\nd", "[[img:", "a\u201db'c d"],
  ["a\"b'c\nd", "[[color:", "a\u201db'c d"],
  ["a\"b'c\nd", "[[font:courier|", "a\"b'c\nd"],
];
const marked = (text: string) => (text.includes("_____") ? text : text.replaceAll("_", "\u200B"));
const lines = (text: string) => text.replace(/\r\n?/g, "\n");

test.each(texts)("%j as markup", (text, markup) => {
  expect(toPlainMarkup(text)).toBe(lines(marked(markup)));
});

test("such markup gives the text back", () => {
  for (const [text] of texts.filter(([one]) => !/\f|[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(one)))
    expect(plainOf(toPlainMarkup(text))).toBe(lines(text));
  for (const mark of ["<b>bold</b>", "[[img:logo.png]]", "*one", "&<b&> <i>x</i>", "{|\n|}"])
    expect(plainOf(toPlainMarkup("a <b> [[c]]\r\n") + mark)).toBeNull();
});

test.each(values)("%j behind %j", (value, before, filled) => {
  expect(toMarkupValue(value, lines(before))).toBe(lines(marked(filled)));
});

test("a long template takes no time", () => {
  const began = performance.now();
  for (const sign of ["&< ", "&> ", "< ", "> ", "[[img:", "[[color:", "{|\n", "[a]", '="', "x "])
    for (const start of ["", "<b ", '<a title="', "<a title='"]) toMarkupValue("Ines", start + sign.repeat(2000));
  expect(performance.now() - began).toBeLessThan(2000);
});
