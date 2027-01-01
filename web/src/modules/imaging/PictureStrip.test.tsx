// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { type ImageRow, keyOf } from "./answers";
import { PictureStrip, type PictureStripProps } from "./PictureStrip";
import { type Asked, giveRoom, nearAll, watchPictures } from "./testing";

giveRoom();

const rows: ImageRow[] = [
  {
    DocNum: 51,
    DocCategory: 1,
    Description: "Referral letter",
    DateCreated: "2026-11-03T09:10:00-08:00",
    ImgType: "Document",
    FileName: "SampleAnna51.pdf",
    HasSmallPicture: false,
    IsSigned: true,
  },
  {
    DocNum: 7,
    DocCategory: 1,
    Description: "Bitewing right",
    DateCreated: "2027-01-12T23:30:00-08:00",
    ImgType: "Radiograph",
    FileName: "SampleAnna7.dcm",
    HasSmallPicture: true,
    SmallPictureVersion: "a1",
  },
  {
    MountNum: 7,
    DocCategory: 1,
    Description: "Full mouth",
    DateCreated: "2027-01-12T10:00:00-08:00",
    HasSmallPicture: true,
  },
];
let asked: Asked;
const load = vi.fn<PictureStripProps["loadPicture"]>();
const chose = vi.fn();
const opened = vi.fn();
const menu = vi.fn();

beforeEach(() => {
  asked = watchPictures();
  load.mockReset().mockImplementation((row, signal) => asked.ask(keyOf(row), signal));
  for (const spy of [chose, opened, menu]) spy.mockReset();
});
afterEach(() => {
  cleanup();
  asked.restore();
});

function Page(props: Partial<PictureStripProps>) {
  const [chosen, setChosen] = useState<string | null>(null);
  return (
    <PictureStrip
      patNum={912}
      label="Images"
      rows={rows}
      chosen={chosen}
      onChoose={(row) => {
        setChosen(keyOf(row));
        chose(keyOf(row));
      }}
      onOpen={(row) => opened(keyOf(row))}
      onMenu={(row, at) => menu(keyOf(row), at)}
      loadPicture={load}
      {...props}
    />
  );
}

const options = () => screen.getAllByRole("option");
const press = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });
const sources = () => [...document.querySelectorAll("img")].map((image) => image.src);

test("says of each image what it is, when it was made, and whether it is signed", async () => {
  render(<Page />);
  expect(options().map((option) => option.textContent?.replace(/\s+/g, " "))).toEqual([
    "PDFReferral letter, 11/03/2026, PDF, signed",
    "Bitewing right, 01/12/2027, X-ray",
    "Full mouth, 01/12/2027, Mount",
  ]);
  await expectNoAxeFaults();
});

test("asks only for pictures that there are, and only when they come near", async () => {
  render(<Page />);
  expect(load).not.toHaveBeenCalled();
  nearAll();
  expect(load.mock.calls.map(([row]) => keyOf(row))).toEqual(["document 7", "mount 7"]);
  await act(() => asked.answer("mount 7", "mount"));
  expect(sources()).toEqual(["blob:mount"]);
  const option = screen.getByRole("option", { name: /Full mouth/ });
  expect(option.querySelector("img")?.src).toBe("blob:mount");
});

test("the keys choose, open and ask for the menu", () => {
  render(<Page />);
  const list = screen.getByRole("listbox");
  list.focus();
  press("ArrowRight");
  press("ArrowRight");
  press("ArrowRight");
  expect(chose.mock.calls.flat()).toEqual(["document 51", "document 7", "mount 7"]);
  press("ArrowRight");
  press("ArrowLeft");
  press("Home");
  press("End");
  expect(chose.mock.calls.flat().slice(3)).toEqual(["document 7", "document 51", "mount 7"]);
  expect(document.activeElement).toBe(list);
  expect(list.getAttribute("aria-activedescendant")).toBe(options()[2]?.id);
  press("Enter");
  expect(opened).toHaveBeenCalledExactlyOnceWith("mount 7");
  fireEvent.contextMenu(options()[2] as Element);
  expect(menu).toHaveBeenCalledExactlyOnceWith("mount 7", { x: 0, y: 0 });
});

test("the mouse chooses, opens, and chooses before the menu", () => {
  render(<Page />);
  const [, xray, mount] = options() as [HTMLElement, HTMLElement, HTMLElement];
  fireEvent.click(xray);
  fireEvent.doubleClick(xray);
  expect(opened).toHaveBeenCalledExactlyOnceWith("document 7");
  fireEvent.contextMenu(mount, { clientX: 40, clientY: 12 });
  expect(chose.mock.lastCall).toEqual(["mount 7"]);
  expect(menu).toHaveBeenCalledExactlyOnceWith("mount 7", { x: 40, y: 12 });
});

test("for another patient nothing of the first one stays, and a late answer shows nowhere", async () => {
  const { rerender } = render(<Page />);
  nearAll();
  await act(() => asked.answer("document 7", "of-912"));
  expect(sources()).toEqual(["blob:of-912"]);
  const waiting = asked.signalOf("mount 7");

  // The same numbers on purpose: even then the picture is asked for anew.
  rerender(<Page patNum={913} />);
  expect(sources()).toEqual([]);
  expect(asked.freed()).toEqual(["blob:of-912"]);
  expect(waiting.aborted).toBe(true);
  await act(() => asked.answer("mount 7", "late"));
  expect(sources()).toEqual([]);
});

test("a picture that looks different now is asked for again, and the old one goes at once", async () => {
  const { rerender } = render(<Page />);
  nearAll();
  await act(() => asked.answer("document 7", "before"));
  rerender(<Page rows={rows.map((row) => (row.DocNum === 7 ? { ...row, SmallPictureVersion: "a2" } : row))} />);
  expect(sources()).toEqual([]);
  nearAll();
  await act(() => asked.answer("document 7", "after"));
  expect(sources()).toEqual(["blob:after"]);
});

test("says when a picture can't be loaded, and when there are no images", async () => {
  const { rerender } = render(<Page />);
  nearAll();
  await act(() => asked.fail("document 7"));
  expect(within(screen.getByRole("option", { name: /Bitewing/ })).getByText("Picture can't be loaded")).toBeTruthy();
  rerender(<Page rows={[]} />);
  expect(screen.getByRole("heading", { name: "No images" })).toBeTruthy();
});

test("of 500 images only those near the view are made", () => {
  const many = Array.from(
    { length: 500 },
    (_, index): ImageRow => ({
      DocNum: index + 1,
      DocCategory: 1,
      Description: `Image ${index + 1}`,
      DateCreated: null,
    }),
  );
  render(<Page rows={many} />);
  expect(options().length).toBeLessThan(20);
  expect(options()[0]?.getAttribute("aria-setsize")).toBe("500");
});
