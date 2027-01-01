// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test, vi } from "vitest";
import { pastedFrom } from "./pasted";
import { textOf } from "./richText";

const lines = (html: string) => pastedFrom(html, "the words alone").map((one) => [one.list, textOf(one)]);

test("paragraphs, lists and new lines, as a browser and as a word processor write them", () => {
  const html =
    "<html><head><title>no</title></head><body><!--StartFragment--><p>Uno &amp; <b>dos</b><br></p>\r\n<div>tres<br>cuatro</div><ol><li><p>one</p></li><li>two</li></ol><ul><li>dot</ul>after<!--EndFragment--></body></html>";
  expect(lines(html)).toEqual([
    [null, "Uno & dos"],
    [null, "tres\ncuatro"],
    ["Decimal", "one"],
    ["Decimal", "two"],
    ["Disc", "dot"],
    [null, "after"],
  ]);
});

test("looks by tag and by style, and none that the page doesn't have", () => {
  const [one] = pastedFrom(
    '<p>a<span style="font-weight:700; color:red">b</span><strong style="font-weight: normal">c</strong><em>d</em><u>e</u></p>',
    "",
  );
  expect(
    one?.runs.map(({ text, isBold, isItalic, isUnderlined, color }) => [text, isBold, isItalic, isUnderlined, color]),
  ).toEqual([
    ["a", false, false, false, null],
    ["b", true, false, false, null],
    ["c", false, false, false, null],
    ["d", false, true, false, null],
    ["e", false, false, true, null],
  ]);
});

test("nothing in it is ever made an element, and what runs isn't even read as words", () => {
  // As in a page whose server forbids it: whoever tries fails.
  vi.stubGlobal("document", undefined);
  vi.stubGlobal("DOMParser", undefined);
  expect(
    lines(
      '<style>p{}</style><p>a<img src=x onerror="bad()">b</p><script>if (a<b) bad("</p>")</script><svg><p>x</p></svg>&lt;script&gt; 1 < 2',
    ),
  ).toEqual([
    [null, "ab"],
    [null, "<script> 1 < 2"],
  ]);
  vi.unstubAllGlobals();
});

test("without markup the words alone, and a picture without words leaves them too", () => {
  expect(pastedFrom("", "one\r\ntwo").map(textOf)).toEqual(["one", "two"]);
  expect(lines('<img src="x">')).toEqual([[null, "the words alone"]]);
});
