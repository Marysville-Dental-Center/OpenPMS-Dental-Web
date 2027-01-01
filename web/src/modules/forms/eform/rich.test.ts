// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { blocksOf, hasMore, textOfLabel } from "./rich";

const look = { isBold: false, isItalic: false, isUnderlined: false, size: 1 };
const inDocument = (inner: string) => `<FlowDocument>${inner}</FlowDocument>`;

test("paragraphs with their place and the look of their words", () => {
  const label = inDocument(
    '<Paragraph TextIndent="0" Margin="0,0,0,0" TextAlignment="Center"><Run FontWeight="Bold" FontSize="23">Made-up &amp; short</Run></Paragraph>\r\n<Paragraph TextIndent="25"><Run xml:space="preserve">Dear </Run><Italic>Ines</Italic><LineBreak /><Underline>now</Underline></Paragraph>',
  );
  expect(blocksOf(label)).toEqual([
    { align: "center", indent: 0, left: 0, pieces: [{ ...look, text: "Made-up & short", isBold: true, size: 2 }] },
    {
      align: "left",
      indent: 25 / 11.5,
      left: 0,
      pieces: [
        { ...look, text: "Dear " },
        { ...look, text: "Ines", isItalic: true },
        { ...look, text: "\n" },
        { ...look, text: "now", isUnderlined: true },
      ],
    },
  ]);
  expect(textOfLabel(label)).toBe("Made-up & short Dear Ines now");
});

test("lists have their marks, and only before the first paragraph of an entry", () => {
  const item = (...words: string[]) =>
    `<ListItem>${words.map((one) => `<Paragraph>${one}</Paragraph>`).join("")}</ListItem>`;
  const blocks = blocksOf(
    inDocument(`<List MarkerStyle="Decimal">${item("a", "b")}${item("c")}</List><List>${item("d")}</List>`),
  );
  expect(blocks.map(({ marker, pieces }) => [marker, pieces[0]?.text])).toEqual([
    ["1.", "a"],
    [undefined, "b"],
    ["2.", "c"],
    ["•", "d"],
  ]);
});

test("the long way of an underlined word", () => {
  const long =
    '<Run>before </Run><Run><Run.TextDecorations><TextDecoration Location="Underline" /></Run.TextDecorations>word</Run>';
  const [block] = blocksOf(inDocument(`<Paragraph>${long}</Paragraph>`));
  expect(block?.pieces.map(({ text, isUnderlined }) => [text, isUnderlined])).toEqual([
    ["before ", false],
    ["word", true],
  ]);
});

test("one that isn't whole shows its words, and nothing of it is ever markup", () => {
  expect(textOfLabel("<FlowDocument><Paragraph>12 Example St & more</Paragraph>")).toBe("12 Example St & more");
  expect(textOfLabel(inDocument("<Paragraph>a &lt;script&gt; b</Paragraph>"))).toBe("a <script> b");
  expect(blocksOf("Address\r\nCity").map(({ pieces }) => pieces[0]?.text)).toEqual(["Address", "City"]);
  expect(blocksOf(" ")).toEqual([]);
});

test("a text that has more than words says so", () => {
  expect(
    hasMore(inDocument('<Paragraph><InlineUIContainer><Image Source="x" /></InlineUIContainer></Paragraph>')),
  ).toBe(true);
  expect(hasMore(inDocument("<Table><TableRowGroup /></Table>"))).toBe(true);
  expect(hasMore(inDocument("<Paragraph>Table and &lt;Image /&gt;</Paragraph>"))).toBe(false);
  expect(hasMore("<Image />")).toBe(false);
});
