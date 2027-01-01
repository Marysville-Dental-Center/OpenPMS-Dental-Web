// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { MountLayout, type MountLayoutProps } from "./MountLayout";
import { type Asked, madeUpMount, nearAll, watchPictures } from "./testing";

let asked: Asked;
const load = vi.fn<MountLayoutProps["loadPicture"]>();
const chose = vi.fn();
const opened = vi.fn();

beforeEach(() => {
  asked = watchPictures();
  for (const spy of [chose, opened]) spy.mockReset();
  load.mockReset().mockImplementation(async (document, signal) => {
    const file = await asked.ask(`${document.DocNum}`, signal);
    return file && { file, width: 800, height: 400 };
  });
});
afterEach(() => {
  cleanup();
  asked.restore();
});

function Page(props: Partial<MountLayoutProps>) {
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <MountLayout
      patNum={912}
      mount={madeUpMount}
      chosen={chosen}
      onChoose={(slot) => {
        setChosen(slot);
        chose(slot);
      }}
      onOpen={opened}
      loadPicture={load}
      teethWords={(stored) => `Teeth: ${stored}`}
      hidden={{ birthdate: true, ssn: true }}
      {...props}
    />
  );
}

/** The made-up mount with one of its images changed. */
const withImage = (docNum: number, change: object, etag?: string) => ({
  ...madeUpMount,
  Documents: madeUpMount.Documents.map((one) =>
    one.Document.DocNum === docNum ? { ETag: etag ?? one.ETag, Document: { ...one.Document, ...change } } : one,
  ),
});
const slots = () => within(screen.getByRole("listbox", { name: "Bitewings" })).getAllByRole("option");
const slot = (name: RegExp) => screen.getByRole("option", { name });
const pictureIn = (name: RegExp) => slot(name).querySelector("image");
const press = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });

test("a text of the mount has its masks for who may not see a birth date", () => {
  const Items = madeUpMount.Items.map((one) => ({
    ...one,
    ...(one.TextShowing && { TextShowing: "born 3/17/1984 [SSN]" }),
  }));
  const { rerender } = render(<Page mount={{ ...madeUpMount, Items }} />);
  expect(screen.getByText("born x/xx/xxxx xxx-xx-xxxx")).toBeTruthy();
  rerender(<Page mount={{ ...madeUpMount, Items }} hidden={{ birthdate: false, ssn: false }} />);
  expect(screen.getByText("born 3/17/1984 [SSN]")).toBeTruthy();
});

test("each slot has its name, its place on the mount, and its number while it is empty", async () => {
  render(<Page />);
  expect(slots().map((one) => one.querySelector(".only-read")?.textContent)).toEqual([
    "Slot 1, Teeth: 1,2,3",
    "Slot 2",
    "Slot 3, 1 more here",
    "Slot 4, empty, Lower left",
  ]);
  expect(slots()[1]?.getAttribute("style")).toContain("left: 50%; top: 0%; width: 40%; height: 37.5%");
  expect([...document.querySelectorAll("text")].map((number) => number.textContent)).toEqual(["4"]);
  expect(screen.getByText("Right side").style.background).toBe("transparent");
  expect(screen.getByText("Slot 3: more than one image is filed here. Only the first shows.")).toBeTruthy();
  await expectNoAxeFaults();
});

test("a picture comes into its own slot, flipped and turned", async () => {
  render(<Page />);
  nearAll();
  expect(load.mock.calls.map(([image]) => image.DocNum)).toEqual([61, 62, 63, 65]);
  await act(() => asked.answer("62", "sixty-two"));
  expect(pictureIn(/Slot 1/)).toBeNull();
  expect(within(slot(/Slot 1/)).getByText("Loading")).toBeTruthy();
  const picture = pictureIn(/Slot 2/);
  expect(picture?.getAttribute("href")).toBe("blob:sixty-two");
  const [a, b, c, d] = (picture?.getAttribute("transform")?.match(/-?[\d.]+/g) ?? []).map(Number);
  // Flipped first, then a quarter to the right: right becomes up, down becomes left.
  expect([a, Math.sign(b ?? 0), Math.sign(c ?? 0), d]).toEqual([0, -1, -1, 0]);
});

test("an image beside the mount stands the right way around, and uncropped", async () => {
  render(<Page mount={withImage(65, { DegreesRotated: 180, CropX: 9, CropW: 10, CropH: 10 })} />);
  const beside = within(screen.getByRole("region", { name: "Unmounted" }));
  nearAll();
  await act(() => asked.answer("65", "beside"));
  expect(
    beside
      .getByRole("option", { name: /Retake: slot 2/ })
      .querySelector("image")
      ?.getAttribute("transform"),
  ).toBe("matrix(-0.105 0 0 -0.105 84 49)");
});

test("the keys go by number and by place, and open what there is", () => {
  render(<Page />);
  slots()[0]?.focus();
  press("ArrowRight");
  press("ArrowRight");
  press("ArrowDown");
  press("ArrowUp");
  press("End");
  press("Enter");
  press("Home");
  press("ArrowLeft");
  expect(chose.mock.calls.flat()).toEqual([21, 22, 24, 22, 24, 21]);
  expect(opened).not.toHaveBeenCalled();
  press("Enter");
  expect(opened).toHaveBeenCalledExactlyOnceWith(61);
  expect(document.activeElement).toBe(slots()[0]);
  expect(slots().map((one) => one.tabIndex)).toEqual([0, -1, -1, -1]);
});

test("the mouse chooses, also an empty slot, and a double click opens an image", () => {
  render(<Page />);
  fireEvent.click(slot(/Slot 4/));
  fireEvent.doubleClick(slot(/Slot 4/));
  expect(chose).toHaveBeenCalledExactlyOnceWith(24);
  expect(opened).not.toHaveBeenCalled();
  fireEvent.doubleClick(slot(/Slot 3/));
  expect(opened).toHaveBeenCalledExactlyOnceWith(63);
});

test("a mount of another patient isn't shown, and nothing of it is asked for", async () => {
  render(<Page patNum={913} />);
  nearAll();
  expect(screen.getByRole("alert").textContent).toContain("This mount isn't this patient's");
  expect(screen.queryByRole("option")).toBeNull();
  expect(load).not.toHaveBeenCalled();
  await expectNoAxeFaults();
});

test("an image of another patient in a slot isn't shown, asked for or opened", async () => {
  render(<Page mount={withImage(61, { PatNum: 913, Description: "Crown", ToothNumbers: "8" })} />);
  nearAll();
  expect(load.mock.calls.map(([image]) => image.DocNum)).not.toContain(61);
  const first = slot(/Slot 1/);
  expect(first.querySelector(".only-read")?.textContent).toBe("Slot 1, not this patient's image");
  expect(first.textContent).not.toContain("Crown");
  fireEvent.doubleClick(first);
  expect(opened).not.toHaveBeenCalled();
  await expectNoAxeFaults();
});

test("what can't be shown doesn't look like an empty slot", async () => {
  render(<Page />);
  nearAll();
  await act(() => asked.fail("61"));
  await act(() => asked.answer("62", null));
  for (const name of [/Slot 1/, /Slot 2/]) {
    expect(within(slot(name)).getByText("Can't be shown")).toBeTruthy();
    expect(slot(name).querySelector("text")).toBeNull();
  }
});

test("when another image comes into a slot, the one before goes at once, and its late answer shows nowhere", async () => {
  const { rerender } = render(<Page />);
  nearAll();
  await act(() => asked.answer("61", "before"));
  rerender(<Page mount={withImage(61, { DocNum: 71 })} />);
  expect(pictureIn(/Slot 1/)).toBeNull();
  nearAll();
  await act(() => asked.answer("71", "after"));
  expect(pictureIn(/Slot 1/)?.getAttribute("href")).toBe("blob:after");

  const late = asked.signalOf("62");
  rerender(<Page mount={withImage(62, { DegreesRotated: 0 }, "b2")} />);
  expect(late.aborted).toBe(true);
  await act(() => asked.answer("62", "late"));
  expect(pictureIn(/Slot 2/)).toBeNull();
});

test("new filters are a new picture, although the image itself is unchanged", async () => {
  const { rerender } = render(<Page />);
  nearAll();
  await act(() => asked.answer("61", "before"));
  const Documents = madeUpMount.Documents.map((one) => ({ ...one, Adjustments: { Gamma: 1.3 } }));
  rerender(<Page mount={{ ...madeUpMount, Documents }} />);
  expect(pictureIn(/Slot 1/)).toBeNull();
  // Whoever reads it is told that it has filters.
  expect(screen.getByRole("option", { name: /Slot 1.*, adjusted/ }).textContent).toContain("Adjusted");
});

test("the mount is made larger by key, wheel and button, moved by dragging, and fits again", async () => {
  const moved = vi.fn();
  HTMLElement.prototype.scrollBy = moved as never;
  const dropped = vi.fn();
  const changing = {
    isAdjusting: false,
    whyNot: () => undefined,
    onBlocked: () => {},
    onDrop: dropped,
    onAdjust: () => {},
    onAdjusted: () => {},
    onMenu: () => {},
    adjust: null,
    willDo: () => "",
  } as unknown as NonNullable<MountLayoutProps["changing"]>;
  const { rerender } = render(<Page changing={changing} />);
  const view = screen.getByRole("listbox", { name: "Bitewings" }).parentElement?.parentElement as HTMLElement;
  const percent = () => screen.getByText(/^\d+%$/, { selector: "span" }).textContent;
  const drag = (to: number) => {
    const one = slot(/^Slot 1,/);
    fireEvent.pointerDown(one, { pointerId: 1, isPrimary: true, button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(one, { pointerId: 1, clientX: to, clientY: 10 });
    fireEvent.pointerUp(one, { pointerId: 1, clientX: to, clientY: 10 });
  };
  expect(view.dataset.larger).toBe("false");

  fireEvent.click(slot(/^Slot 1,/));
  expect(fireEvent.keyDown(slot(/^Slot 1,/), { key: "+", shiftKey: true })).toBe(false);
  expect([view.dataset.larger, percent()]).toEqual(["true", "120%"]);
  expect(fireEvent.wheel(view, { deltaY: -100 })).toBe(false);
  expect(percent()).toBe("144%");
  await expectNoAxeFaults();

  // Now a drag moves the mount, and no image to another slot.
  drag(60);
  expect(moved).toHaveBeenLastCalledWith(-50, 0);
  expect(screen.getByText(/press Fit first/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Fit" }));
  expect([view.dataset.larger, percent()]).toEqual(["false", "100%"]);
  moved.mockClear();
  drag(60);
  expect(moved).not.toHaveBeenCalled();

  // In Adjust the wheel does nothing, as in the Windows app. The buttons do.
  rerender(<Page changing={{ ...changing, isAdjusting: true }} />);
  expect(fireEvent.wheel(view, { deltaY: -100 })).toBe(true);
  expect(percent()).toBe("100%");
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  expect([percent(), view.dataset.pan]).toEqual(["120%", "false"]);
});
