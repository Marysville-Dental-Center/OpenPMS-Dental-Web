// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { looksLikeHtml, readable, textOf } from "./text";

test("the words of a page, its paragraphs, lists and lines", () => {
  expect(
    textOf(
      "<!DOCTYPE html><html><head><title>No</title><style>p{}</style></head><body><!-- no > --><p>Hello\n  Ines,</p><p>we <b>see</b> you.<br>Bye</p><ul><li>One</li><li>Two</li></ul></body></html>",
    ),
  ).toBe("Hello Ines,\n\nwe see you.\nBye\n\n- One\n- Two");
  expect(textOf("<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>")).toBe("A B\nC D");
  expect(textOf("<div>One</div><div>Two</div>")).toBe("One\nTwo");
});

test("signs are read once, and what becomes a tag by that is only text", () => {
  expect(textOf("a &lt;script&gt;x&lt;/script&gt; &amp;amp; &#8364; &#x41; &nbsp;b &unknown;")).toBe(
    "a <script>x</script> &amp; € A b &unknown;",
  );
  expect(textOf("&#0;&#xD800;&#x110000;a")).toBe("a");
});

test("nothing of a script, whatever its end looks like", () => {
  expect(textOf("a<script>alert('</p>')</script>b")).toBe("ab");
  expect(textOf("a<SCRIPT src=x>1</SCRIPT >b")).toBe("ab");
  expect(textOf("a<script>never ends")).toBe("a");
  expect(textOf('a<img src=x onerror="alert(1)" alt="Card">b')).toBe("a[Card]b");
  expect(textOf('<p title="a > b">c</p>')).toBe("c");
  expect(textOf("1 < 2 and <unfinished")).toBe("1 < 2 and <unfinished");
});

test("where a link leads stands behind its words, unless they say it", () => {
  expect(textOf('<a href="https://example.com/a">Your bank</a>')).toBe("Your bank (https://example.com/a)");
  expect(textOf('<a href="https://example.com">https://example.com</a>')).toBe("https://example.com");
  expect(textOf('<a href="javascript:alert(1)">Press</a>')).toBe("Press");
});

test("much of it takes no long time", () => {
  const began = performance.now();
  textOf("<".repeat(200_000));
  textOf('<a href="'.repeat(20_000));
  textOf("<script>".repeat(20_000));
  expect(performance.now() - began).toBeLessThan(3000);
});

test("a plain text stays as it is; the program's own markup keeps its lines", () => {
  expect(looksLikeHtml("Ines <ines@example.com> wrote: 1 < 2")).toBe(false);
  expect(readable({ BodyText: "Hello\r\nInes <ines@example.com>" })).toEqual({
    text: "Hello\nInes <ines@example.com>",
    isFormatted: false,
  });
  expect(readable({ BodyText: "<b>Hello</b>\nInes [[img:logo.png]]", HtmlType: "Html" })).toEqual({
    text: "Hello\nInes [logo.png]",
    isFormatted: true,
  });
  expect(readable({ BodyText: "<p>Hello</p>\n<p>Ines</p>" })).toEqual({ text: "Hello\n\nInes", isFormatted: true });
});
