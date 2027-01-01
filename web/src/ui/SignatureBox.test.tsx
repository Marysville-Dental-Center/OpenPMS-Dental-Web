// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { SignatureBox, type SignatureBoxProps, type Stroke, signatureOf } from "./SignatureBox";
import { expectNoAxeFaults } from "./testing";

beforeEach(cleanup);
const change = vi.fn<(strokes: readonly Stroke[]) => void>();
beforeEach(() => void change.mockClear());

function Box(props: Partial<SignatureBoxProps>) {
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  return (
    <SignatureBox
      label="Please Sign Here"
      strokes={strokes}
      onChange={(next) => {
        change(next);
        setStrokes(next);
      }}
      {...props}
    />
  );
}
const box = () => screen.getByRole("img", { name: "Please Sign Here" });
/** Twice as large as the points are counted, and not in the corner of the window. */
const place = () =>
  vi.spyOn(box(), "getBoundingClientRect").mockReturnValue(new DOMRect(100, 50, 724, 158) as unknown as DOMRect);
const at = (clientX: number, clientY: number, pointerId = 1) => ({ pointerId, button: 0, clientX, clientY });
const clear = () => screen.getByRole("button", { name: "Clear" });

test("strokes are counted in the box of the API, whatever its size on the screen", async () => {
  render(<Box />);
  place();
  await expectNoAxeFaults();
  expect(screen.getByRole("status").textContent).toBe("Nothing is signed");
  expect(clear().getAttribute("aria-disabled")).toBe("true");
  fireEvent.pointerDown(box(), at(120, 70));
  fireEvent.pointerMove(box(), at(121, 90));
  // The same point again is none.
  fireEvent.pointerMove(box(), at(121, 90));
  // Out of the box it stays at the edge.
  fireEvent.pointerMove(box(), at(2000, -5));
  fireEvent.pointerUp(box(), at(2000, -5));
  const stroke = [
    [10, 10],
    [10.5, 20],
    [362, 0],
  ];
  expect(change).toHaveBeenLastCalledWith([stroke]);
  expect(screen.getByRole("status").textContent).toBe("Signed here, not saved yet");
  // A dot is a stroke too.
  fireEvent.pointerDown(box(), at(300, 100));
  fireEvent.pointerUp(box(), at(300, 100));
  expect(box().querySelectorAll("path")[1]?.getAttribute("d")).toBe("M100 25L100 25");
  expect(signatureOf(change.mock.lastCall?.[0] ?? [])).toEqual({
    Strokes: [stroke, [[100, 25]]],
    BoxWidth: 362,
    BoxHeight: 79,
  });
  await expectNoAxeFaults();
  fireEvent.click(clear());
  expect(change).toHaveBeenLastCalledWith([]);
  expect(box().querySelector("path")).toBeNull();
});

test("one finger signs, a second one and a cancelled stroke don't", () => {
  render(<Box />);
  place();
  fireEvent.pointerDown(box(), at(120, 70));
  fireEvent.pointerDown(box(), at(400, 150, 2));
  fireEvent.pointerMove(box(), at(410, 150, 2));
  fireEvent.pointerUp(box(), at(410, 150, 2));
  expect(change).not.toHaveBeenCalled();
  fireEvent.pointerCancel(box(), at(120, 70));
  expect(change).not.toHaveBeenCalled();
  // The right button signs nothing.
  fireEvent.pointerDown(box(), { ...at(120, 70), button: 2 });
  fireEvent.pointerUp(box(), at(120, 70));
  expect(change).not.toHaveBeenCalled();
});

test("what is stored is said, and can be cleared without a stroke", () => {
  const onClear = vi.fn();
  render(<Box about="Signed on 12/31/2026" onClear={onClear} />);
  expect(screen.getByText("Signed on 12/31/2026")).toBeTruthy();
  fireEvent.click(clear());
  expect(onClear).toHaveBeenCalledOnce();
  expect(change).not.toHaveBeenCalled();
});

test("who may not sign is told why, and nothing is drawn", async () => {
  const why = "This signature box is restricted to providers.";
  render(<Box why={why} onClear={() => {}} />);
  place();
  fireEvent.pointerDown(box(), at(120, 70));
  fireEvent.pointerUp(box(), at(120, 70));
  expect(change).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toBe(why);
  expect(clear().getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
});
