// SPDX-License-Identifier: AGPL-3.0-or-later
// What the browser prints of filled sheets: a page of paper for each page, each line at its place.
import { render } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { Filled, SheetField } from "./drawing";
import { SheetPaper } from "./SheetPaper";

const text = (YPos: number, FieldValue: string, more: SheetField = {}): SheetField => ({
  FieldType: "OutputText",
  FieldValue,
  FontName: "Arial",
  FontSize: 9,
  XPos: 50,
  YPos,
  Width: 300,
  Height: 15,
  ...more,
});
const many = Array.from({ length: 90 }, (_, at) => `Made-up line ${at + 1}`).join("\n");

async function drawn(sheets: readonly Filled[]) {
  const onReady = vi.fn();
  render(<SheetPaper sheets={sheets} pictures={new Map([["logo.png", "blob:made-up"]])} onReady={onReady} />);
  await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
  const papers = [...document.querySelectorAll<HTMLElement>("[data-paper] > div")];
  return papers.map((paper) => ({
    paper,
    texts: [...paper.querySelectorAll("text")].map((one) => one.textContent),
  }));
}

test("a sheet that grows over its page goes on on a second one, and no line is lost", async () => {
  const pages = await drawn([
    {
      Sheet: { SheetType: "RoutingSlip" },
      Fields: [text(50, many, { GrowthBehavior: "DownGlobal" }), text(70, "end")],
    },
  ]);
  expect(pages).toHaveLength(2);
  expect(pages.flatMap(({ texts }) => texts)).toEqual([...many.split("\n"), "end"]);
});

test("a label is one page, and a text that is too long for its place ends at its foot", async () => {
  const label = { Sheet: { SheetType: "LabelPatient", Width: 108, Height: 346, IsLandscape: true } } as const;
  const [first, second, ...others] = await drawn([
    { ...label, Fields: [text(10, "one\ntwo\nthree")] },
    { ...label, Fields: [text(10, "next"), { FieldType: "Image", FieldName: "logo.png" }] },
  ]);
  expect(others).toEqual([]);
  expect(first?.texts).toEqual(["one", "two"]);
  // The field's height as it is printed.
  const edge = first?.paper.querySelector("clipPath rect");
  expect([edge?.getAttribute("y"), Number(edge?.getAttribute("height")).toFixed(2)]).toEqual(["10", "15.60"]);
  expect(second?.paper.querySelector("clipPath")).toBeNull();
  expect([first?.paper.style.width, first?.paper.style.height]).toEqual(["3.46in", "1.08in"]);
  expect(second?.paper.querySelector("img")?.src).toBe("blob:made-up");
});

test("lines, frames and ticks have their colors and places", async () => {
  const shape = (FieldType: NonNullable<SheetField["FieldType"]>, more: SheetField = {}): SheetField => ({
    FieldType,
    XPos: 10,
    YPos: 20,
    Width: 30,
    Height: 40,
    ...more,
  });
  const [page] = await drawn([
    {
      Sheet: {},
      Fields: [
        shape("Line", { ItemColor: -65536 }),
        shape("Rectangle"),
        shape("CheckBox", { FieldValue: "X" }),
        shape("CheckBox"),
      ],
    },
  ]);
  const paths = [...(page?.paper.querySelectorAll("path") ?? [])];
  expect(paths.map((path) => path.getAttribute("d"))).toEqual([
    "M10 20l30 40",
    "M10 20h30v40h-30z",
    "M10 20l30 40M40 20l-30 40",
  ]);
  expect(paths[0]?.getAttribute("style")).toMatch(/stroke/);
});
