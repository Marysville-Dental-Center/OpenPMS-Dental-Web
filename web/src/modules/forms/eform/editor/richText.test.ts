// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { blocksOf, cssColor, textOfLabel } from "../rich";
import {
  allText,
  divided,
  labelOf,
  lookAt,
  type Range,
  type Rich,
  replaced,
  richOf,
  textOf,
  typed,
  withList,
  withLook,
  withParagraphs,
  withWords,
} from "./richText";

const inDocument = (inner: string) => `<FlowDocument>${inner}</FlowDocument>`;
const rich = (label: string): Rich => {
  const { rich: found, unknown } = richOf(label);
  expect(unknown).toEqual([]);
  return found;
};
const range = (paragraph: number, at: number, toParagraph = paragraph, to = at): Range => ({
  from: { paragraph, at },
  to: { paragraph: toParagraph, at: to },
});
const words = (one: Rich) => one.map(textOf);

// As the Windows app's editor writes them, with invented words.
const written = [
  "<Paragraph>Made-up heading</Paragraph>",
  '<Paragraph TextIndent="25" Margin="0,0,0,0" TextAlignment="Center"><Run FontWeight="Bold" FontSize="16.33" Foreground="#FFFF0000">Big &amp; red</Run><Run xml:space="preserve"> and plain</Run></Paragraph>',
  '<Paragraph Margin="0,0,0,0" FontFamily="Arial" FontSize="13.3333333333333">Another font</Paragraph>',
  '<Paragraph Margin="0,0,0,0"><Run FontFamily="Arial" xml:lang="en-us">a<Run.TextDecorations><TextDecoration Location="Underline" /></Run.TextDecorations></Run><LineBreak /><Run Background="#FFFFFF00">b</Run></Paragraph>',
  '<List MarkerStyle="Decimal" Margin="0,0,0,0"><ListItem><Paragraph>one</Paragraph><Paragraph>more</Paragraph></ListItem><ListItem><Paragraph>two</Paragraph></ListItem></List><List><ListItem><Paragraph>dot</Paragraph></ListItem></List>',
  "<Paragraph><Bold>old <Italic>way</Italic></Bold></Paragraph><Paragraph />",
];

test.each(written)(
  "read, written and read again it is the same text, and looks the same where it is filled in: %s",
  (one) => {
    const label = inDocument(one);
    const first = rich(label);
    const again = labelOf(first);
    expect(rich(again)).toEqual(first);
    expect(labelOf(rich(again))).toBe(again);
    expect(blocksOf(again)).toEqual(blocksOf(label));
  },
);

test("fonts, languages and the numbers of a list go along untouched", () => {
  const again = written.map((one) => labelOf(rich(inDocument(one)))).join("");
  expect(again.match(/FontFamily="Arial"/g)).toHaveLength(2);
  expect(again).toContain('xml:lang="en-us"');
  expect(again).toContain('<List MarkerStyle="Decimal" Margin="0,0,0,0"><ListItem>');
});

test("what the page doesn't know is named, and then there is nothing to change", () => {
  const unknown = (inner: string) => richOf(inDocument(inner)).unknown;
  expect(unknown("<Table />")).toEqual(["Table"]);
  expect(unknown('<Paragraph><Run TextDecorations="Strikethrough">a</Run></Paragraph>')).toHaveLength(1);
  expect(unknown('<List MarkerStyle="UpperRoman"><ListItem><Paragraph>a</Paragraph></ListItem></List>')).toHaveLength(
    1,
  );
  expect(unknown("<Paragraph>a")).toEqual(["a text that isn't whole"]);
  expect(richOf(inDocument("<Table />")).rich).toEqual([]);
});

test("words alone become paragraphs, signs of markup stay signs, and no words are no text", () => {
  const two = rich("Address\r\nCity");
  expect(words(two)).toEqual(["Address", "City"]);
  const sign = typed(rich(""), range(0, 0), 'a < b & "c"').rich;
  expect(textOfLabel(labelOf(sign))).toBe('a < b & "c"');
  expect(labelOf(typed(rich(""), range(0, 0), "  ").rich)).toBe("");
});

test("bold for a few letters, and a word in brackets as a whole", () => {
  const now = withLook(rich("Dear [nameFL], welcome"), range(0, 7, 0, 9), { isBold: true });
  expect(now[0]?.runs.map(({ text, isBold }) => [text, isBold])).toEqual([
    ["Dear ", false],
    ["[nameFL]", true],
    [", welcome", false],
  ]);
  // Put together from two looks it has that of its first sign.
  const half = withLook(rich("[nameFL"), range(0, 0, 0, 3), { isItalic: true });
  const whole = typed(half, range(0, 7), "]").rich;
  expect(whole[0]?.runs).toHaveLength(1);
  expect(whole[0]?.runs[0]).toMatchObject({ text: "[nameFL]", isItalic: true });
  // Over several paragraphs.
  const all = withLook(rich("one\ntwo"), range(0, 1, 1, 2), { isUnderlined: true });
  expect(all.map(({ runs }) => runs.map(({ text }) => text))).toEqual([
    ["o", "ne"],
    ["tw", "o"],
  ]);
});

test("Enter goes on as this paragraph is, and ends a list in an empty entry", () => {
  const centered = withParagraphs(rich("ab"), range(0, 0), { align: "Center" });
  const two = divided(centered, range(0, 1));
  expect(words(two.rich)).toEqual(["a", "b"]);
  expect(two.rich.map(({ align }) => align)).toEqual(["Center", "Center"]);
  expect(two.at).toEqual({ paragraph: 1, at: 0 });

  const list = withList(rich("one"), range(0, 0), "Disc");
  const next = divided(list, range(0, 3));
  expect(next.rich.map((one) => [one.list, one.isFirst])).toEqual([
    ["Disc", true],
    ["Disc", false],
  ]);
  expect(divided(next.rich, { from: next.at, to: next.at }).rich.map((one) => one.list)).toEqual(["Disc", null]);
});

test("a list is taken from the middle: what comes after begins one of its own", () => {
  const list = withList(rich("a\nb\nc"), range(0, 0, 2, 0), "Decimal");
  expect(blocksOf(labelOf(list)).map(({ marker }) => marker)).toEqual(["1.", "2.", "3."]);
  const parted = withList(list, range(1, 0), "Decimal");
  expect(blocksOf(labelOf(parted)).map(({ marker }) => marker)).toEqual(["1.", undefined, "1."]);
});

test("what the browser has changed itself is found, with the look beside it", () => {
  const begun = withLook(rich("one two\nthree"), range(0, 4, 0, 7), { isBold: true });
  const more = withWords(begun, ["one twos", "three"]);
  expect(more[0]?.runs.at(-1)).toMatchObject({ text: "twos", isBold: true });
  // Deleted over the end of a paragraph.
  const joined = withWords(begun, ["one three"]);
  expect(words(joined)).toEqual(["one three"]);
  expect(withWords(begun, ["one two", "three"])).toBe(begun);
  expect(words(withWords(begun, [""]))).toEqual([""]);
});

test("pasted paragraphs stand between what was there", () => {
  const { rich: now, at } = replaced(rich("ab"), range(0, 1), rich("x\ny\nz"));
  expect(words(now)).toEqual(["ax", "y", "zb"]);
  expect(at).toEqual({ paragraph: 2, at: 1 });
  expect(allText(now)).toContain("zb");
  expect(lookAt(now, { paragraph: 9, at: 0 })).toMatchObject({ isBold: false });
});

test("colors of the program in a page", () => {
  expect(cssColor("#FFFF0000")).toBe("#ff0000ff");
  expect(cssColor("#00FF00")).toBe("#00ff00");
  expect(cssColor("Red")).toBe("red");
  expect(cssColor("url(x)")).toBeUndefined();
  expect(cssColor(null)).toBeUndefined();
});
