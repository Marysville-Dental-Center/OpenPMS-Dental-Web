// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { markFault, plainOf, toHtml, toMarkupValue, toPlainMarkup } from "./translate";
import { markupFault, missingPicture } from "./validate";

/** Without the lines on which the blocks stand. */
const body = (markup: string) =>
  toHtml(markup, null)
    .replace(/^<body>|\n?<\/body>$/g, "")
    .replaceAll("\n\t", "");

test("text, line breaks, colors, fonts and pictures", () => {
  expect(body("Hello")).toBe("<p>Hello</p>");
  expect(body("One\nTwo\n\n three  four")).toBe("<p>One<br />Two<br /><br />&nbsp;three&nbsp;&nbsp;four</p>");
  expect(body("A & B, 3 &< 4")).toBe("<p>A &amp; B, 3 &lt; 4</p>");
  expect(body("<h1>News</h1>\nHello <b>you</b>")).toBe("<h1>News</h1><p>Hello <b>you</b></p>");
  expect(body("[[color:red|Now]] and [[font:courier|a|b]]")).toBe(
    '<p><span style="color:red;">Now</span> and <span style="font-family:courier;">a|b</span></p>',
  );
  expect(body("See[[img:logos\\a & b.png]]there")).toBe(
    '<p>See</p><p><img src="logos\\a &amp; b.png"></img></p><p>there</p>',
  );
  expect(body('<a href="https://example.com/?a=1&b=2">Here</a>')).toBe(
    '<p><a href="https://example.com/?a=1&amp;b=2">Here</a></p>',
  );
  expect(toHtml("Hi $&", "<html>@@@body@@@</html>")).toBe("<html><body>\n\t<p>Hi $&amp;</p>\n</body></html>");
});

test("lists, also in the cells of a table", () => {
  const item = (words: string) => `<li><span class="ListItemContent">${words}</span></li>`;
  expect(body("Bring:\n*card\n*forms\nThanks #1")).toBe(
    `<p>Bring:</p><ul>${item("card")}\n${item("forms")}</ul><p>Thanks #1</p>`,
  );
  expect(body("#one\n#two")).toBe(`<ol>${item("one")}\n${item("two")}</ol>`);
  const table = body('{|\n!Width="100"|Day!!Width="50"|\n|-\n|*a\n*b||\n|}');
  expect(table.replaceAll("\n", "")).toBe(
    `<table><tr><th Width="100"><p>Day</p></th><th Width="50"></th></tr><tr><td Width="100"><p><ul>${item("a")}${item("b")}</ul></p></td><td Width="50"></td></tr></table>`,
  );
});

test("plain text as markup shows as it is, and comes back", () => {
  for (const text of ["Hello", "a < b > c & d", "*no list\n#1", "[[img:x]] {| |} {{nbsp}}", "[[[", "é \u{1f600}"]) {
    const markup = toPlainMarkup(text);
    expect(markupFault(markup)).toBeNull();
    expect(plainOf(markup)).toBe(text);
  }
  expect(body(toPlainMarkup("*1 <b>"))).toBe("<p>&nbsp;*1 &lt;b&gt;</p>");
  expect(plainOf("<b>Hello</b>")).toBeNull();
  expect(plainOf("*a")).toBeNull();
});

test("a value that is filled in ends no mark, tag or address", () => {
  const filled = (before: string, value: string, after: string) => before + toMarkupValue(value, before) + after;
  expect(body(filled("Dear ", "<b>Ines", ","))).toBe("<p>Dear &lt;b&gt;Ines,</p>");
  expect(body(filled('<a href="https://example.com/', 'a"b', '">x</a>'))).toContain('href="https://example.com/a%22b"');
  expect(filled("", "*Ines", "")).toBe("{{nbsp}}*Ines");
  expect(filled("Dear ", "*Ines", "")).toBe("Dear *Ines");
  expect(filled('3 < 4, "', 'a "b"', '"')).toBe('3 < 4, "a "b""');
  expect(body(filled('<a href="https://example.com" title="3 < ', 'a" b="c', '">x</a>'))).toContain(
    'title="3 &lt; a” b=”c"',
  );
  expect(markupFault(filled("[[color:red|", "a]]b", "]]"))).toBeNull();
  expect(markupFault(filled('{|\n!Width="100"|A\n|-\n|', "a||b|}", "\n|}"))).toBeNull();
});

test("what can't be kept is said with its line", () => {
  for (const [markup, words] of [
    ["a\n<b>b", "Line 2: this mark has no end: <b>"],
    ["a</b>", "Line 1: this mark ends nothing: </b>"],
    ["one<br/>two", "Line 1: for a new line, press Enter instead of this mark: <br/>"],
    ['<a\nhref="x">a</a>', 'Line 1: a mark must stand on one line: <a href="x">'],
    ["[[color:red|x", "Line 1: these brackets have no end: [[color:red|x"],
    ["a\n *b", "Line 2: Stars used for lists may not have a space before them."],
    ["# b", "Line 1: Hashes used for lists may not have a space after them."],
    ['[[img:a"b]]', 'Line 1: Link cannot contain double quotes: [[img:a"b]]'],
    ["[[a|b]]", "Line 1: Internal link cannot contain a pipe character: [[a|b]]"],
    ["{|\n!Day\n|}", 'Line 1: In the table markup, each header must be formatted like this: Width="#"|...'],
  ] as const)
    expect([markup, markupFault(markup)]).toEqual([markup, expect.stringContaining(words)]);
});

test("a picture has to be there, unless it is on the web", async () => {
  const has = async (name: string) => name === "logo.png";
  expect(await missingPicture("[[img:logo.png]] [[img:https://example.com/a.png]]", has)).toBeNull();
  expect(await missingPicture("[[img:logo.png]] [[img:gone.png]]", has)).toBe("gone.png");
});

test("a value that is filled into an attribute stays in it", () => {
  const value = `Ann "O'Neil" name="x" <b>`;
  for (const before of ["", "3 < ", "3 > ", "< 3 > "])
    for (const [quote, shown] of [
      ['"', "Ann \u201DO'Neil\u201D name=\u201Dx\u201D <b>"],
      ["'", 'Ann "O\u2019Neil" name="x" <b>'],
    ]) {
      const start = `<a title=${quote}${before}`;
      const page = document.createElement("div");
      page.innerHTML = toHtml(`${start}${toMarkupValue(value, start)}${quote}>One</a>`, null);
      const link = page.querySelector("a");
      expect(Array.from(link?.attributes ?? [], ({ name, value: held }) => [name, held])).toEqual([
        ["title", before + shown],
      ]);
      expect(link?.textContent).toBe("One");
    }
});

test("what is wrong in a long text is said at once", () => {
  const began = performance.now();
  for (const sign of ["&< ", "&> ", "< ", "&&< ", "&"])
    expect(markupFault(`<b ${sign.repeat(40)}`)).toMatch(/^Line 1: /);
  expect(performance.now() - began).toBeLessThan(1000);
});

test("whether each tag has its end", () => {
  const isWhole = (markup: string) => markFault(markup) === null;
  expect(isWhole('<b>Hello</b> & <br></br> &< 5 &> 4 <span style="color:red">x</span>')).toBe(true);
  for (const wrong of ["Hello<br/>you", "<br />", "<b>one</b><br/>"]) expect(isWhole(wrong)).toBe(false);
  for (const right of [
    "<b>one <b>two</b> three</b>",
    "<b>one<br/>two</b>",
    '{|\n!Width="100"|Day\n|-\n|One<br/>two\n|}',
  ])
    expect(isWhole(right)).toBe(true);
  expect(isWhole("<b>Hello")).toBe(false);
  expect(isWhole("<b><i>Hello</b></i>")).toBe(false);
});
