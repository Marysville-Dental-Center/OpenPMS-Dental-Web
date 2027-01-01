// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../ui/testing";
import { FormattedText } from "./FormattedText";
import { formattedOf } from "./formatted";

test("tags, colors, fonts and pictures of the practice's markup", () => {
  expect(formattedOf("Hi <b>Ines</b> & co &<3")).toEqual(["Hi ", { is: "b", of: ["Ines"] }, " & co <3"]);
  expect(formattedOf("[[color:red|Due]] [[font:courier|now]] [[img:logo.png]]")).toEqual([
    { is: "span", color: "red", of: ["Due"] },
    " ",
    { is: "span", font: "courier", of: ["now"] },
    " ",
    { is: "picture", name: "logo.png" },
  ]);
});

test("lists and tables are lines of their own", () => {
  expect(formattedOf("Bring:\n*card\n*form\nThanks")).toEqual([
    "Bring:\n",
    {
      is: "ul",
      of: [
        { is: "li", of: ["card"] },
        { is: "li", of: ["form"] },
      ],
    },
    "Thanks",
  ]);
  expect(formattedOf('{|\n!Width="100"|Day!!Fee\n|-\n|Mon||5\n|}')).toEqual([
    {
      is: "table",
      of: [
        {
          is: "tr",
          of: [
            { is: "th", of: ["Day"] },
            { is: "th", of: ["Fee"] },
          ],
        },
        {
          is: "tr",
          of: [
            { is: "td", of: ["Mon"] },
            { is: "td", of: ["5"] },
          ],
        },
      ],
    },
  ]);
});

test("nothing of a text becomes more than words: no script, no address, no style of its own", async () => {
  const body =
    '<a href="https://example.com/x">pay</a><script>alert(1)</script><span style="color:red;background:url(https://example.com/y)">z</span><img src="https://example.com/p.png"></img><iframe src="https://example.com">f</iframe>';
  const { container } = render(<FormattedText body={body} label="Preview" />);
  expect(container.querySelector("a, script, img, iframe")).toBeNull();
  expect(container.innerHTML).not.toMatch(/example\.com|alert/);
  expect(screen.getByText("z").getAttribute("style")).toMatch(/^color: red;?$/);
  await expectNoAxeFaults();
});

test("one whose tags aren't whole says so; raw HTML is taken as it was written", () => {
  expect(formattedOf("<b>x")).toBeNull();
  expect(formattedOf("<p>*x</p>", { isRaw: true })).toEqual([{ is: "p", of: ["*x"] }]);
  render(<FormattedText body="<br>x" isRaw label="Preview" />);
  screen.getByText(/can't be shown here/);
});
