// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  cropped,
  cutBy,
  flipped,
  matrixOf,
  pixelAt,
  placeOf,
  pushed,
  shaped,
  turned,
  turnOf,
  unfilled,
  whole,
  zoomed,
} from "./frame";
import type { Frame } from "./server";

const picture = { width: 4000, height: 3000 };
const straight: Frame = { X: 0.5, Y: 0.5, Width: 1, Degrees: 0, IsFlipped: false };
const odd: Frame = { X: 0.43, Y: 0.61, Width: 0.37, Degrees: 17.3, IsFlipped: false };
const mirrored: Frame = { ...odd, Degrees: -23.1, IsFlipped: true };
const places = [
  { u: 0, v: 0 },
  { u: -0.5, v: -0.3 },
  { u: 0.21, v: 0.34 },
];
const near = (one: object, other: object) => {
  for (const [name, value] of Object.entries(other)) expect(one[name as keyof typeof one]).toBeCloseTo(value, 6);
};

test("a place in the frame shows the pixel that the specification says", () => {
  near(pixelAt(straight, picture, { u: -0.5, v: -0.375 }), { x: 0, y: 0 });
  near(pixelAt({ ...straight, Width: 0.5 }, picture, { u: 0.5, v: 0 }), { x: 3000, y: 1500 });
  near(pixelAt({ ...straight, IsFlipped: true }, picture, { u: 0.5, v: 0 }), { x: 0, y: 1500 });
  // The frame lies turned clockwise on the picture: what is at its right is below the middle.
  near(pixelAt({ ...straight, Degrees: 90 }, picture, { u: 0.25, v: 0 }), { x: 2000, y: 2500 });
});

test("there and back is the same place", () => {
  for (const frame of [straight, odd, mirrored])
    for (const place of places) near(placeOf(frame, picture, pixelAt(frame, picture, place)), place);
});

test("the browser draws each pixel where the sums say", () => {
  for (const frame of [straight, odd, mirrored])
    for (const place of places) {
      const [a, b, c, d, e, f] = matrixOf(frame, picture, 1.5, 600).slice(7, -1).split(",").map(Number) as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const { x, y } = pixelAt(frame, picture, place);
      // Within a twentieth of a point on the screen
      expect(a * x + c * y + e).toBeCloseTo(300 + place.u * 600, 1);
      expect(b * x + d * y + f).toBeCloseTo(200 + place.v * 600, 1);
    }
});

test("a push moves what one sees by just that, also when it is turned or mirrored", () => {
  for (const frame of [straight, odd, mirrored]) {
    const pixel = pixelAt(frame, picture, { u: 0.1, v: -0.05 });
    near(placeOf(pushed(frame, picture, { u: 0.07, v: 0.02 }), picture, pixel), { u: 0.17, v: -0.03 });
  }
});

test("a zoom keeps the place under the pointer", () => {
  for (const frame of [straight, odd, mirrored]) {
    const at = { u: 0.3, v: -0.2 };
    const next = zoomed(frame, picture, 1.25, at);
    near(pixelAt(next, picture, at), pixelAt(frame, picture, at));
    expect(next.Width).toBeCloseTo(frame.Width / 1.25);
  }
  expect(zoomed(straight, picture, 1000).Width).toBe(0.02);
});

test("a turn is clockwise as one sees it, mirrored or not, and the middle stays", () => {
  for (const frame of [straight, odd, mirrored]) {
    const right = pixelAt(frame, picture, { u: 0.25, v: 0 });
    near(placeOf(turned(frame, 90), picture, right), { u: 0, v: 0.25 });
    expect(turnOf(turned(frame, 10))).toBeCloseTo(turnOf(frame) + 10);
  }
  expect(turnOf(turned(straight, 350))).toBeCloseTo(-10);
});

test("flipped, left is right, and twice is as before", () => {
  for (const frame of [odd, mirrored]) {
    near(placeOf(flipped(frame), picture, pixelAt(frame, picture, { u: 0.2, v: 0.1 })), { u: -0.2, v: 0.1 });
    expect(flipped(flipped(frame))).toEqual(frame);
  }
});

test("two pictures that are cropped alike stay as they lie on each other", () => {
  const cut = { left: -0.4, right: 0.2, top: -0.1, bottom: 0.3 };
  const other = { width: 1600, height: 1200 };
  const [one, two] = [cropped(odd, picture, cut), cropped(mirrored, other, cut)];
  // The corner of the part is the corner of the new frame, in both.
  near(pixelAt(one, picture, { u: -0.5, v: -0.2 / 0.6 }), pixelAt(odd, picture, { u: -0.4, v: -0.1 }));
  near(pixelAt(two, other, { u: -0.5, v: -0.2 / 0.6 }), pixelAt(mirrored, other, { u: -0.4, v: -0.1 }));
});

test("a handle moves its own edges; with a fixed shape the opposite corner stays", () => {
  const cut = whole(1.5);
  expect(cutBy(cut, ["left"], { u: 0.1, v: 9 }, null)).toEqual({ ...cut, left: -0.4 });
  const corner = cutBy(cut, ["right", "bottom"], { u: -0.2, v: -0.01 }, 1.5);
  near(corner, { left: cut.left, top: cut.top });
  expect((corner.right - corner.left) / (corner.bottom - corner.top)).toBeCloseTo(1.5);
  // Nobody can make it vanish or turn it inside out.
  expect(cutBy(cut, ["left"], { u: 5, v: 0 }, null).left).toBeCloseTo(0.4);
  near(shaped(1.5, 1), { left: -1 / 3, right: 1 / 3, top: -1 / 3, bottom: 1 / 3 });
  near(shaped(1, 2), { left: -0.5, right: 0.5, top: -0.25, bottom: 0.25 });
});

test("it is known how much of the frame stays empty", () => {
  expect(unfilled(straight, picture, 4 / 3)).toBe(0);
  expect(unfilled({ ...straight, X: 0.75 }, picture, 4 / 3)).toBeCloseTo(0.25);
  expect(unfilled({ ...straight, Width: 2 }, picture, 4 / 3)).toBeCloseTo(0.75);
  expect(unfilled({ ...straight, X: 3 }, picture, 4 / 3)).toBe(1);
  // Turned by 45 degrees, a square frame half as wide as a square picture still fits.
  expect(unfilled({ ...straight, Width: 0.7, Degrees: 45 }, { width: 900, height: 900 }, 1)).toBe(0);
  expect(unfilled({ ...straight, Width: 1, Degrees: 45 }, { width: 900, height: 900 }, 1)).toBeCloseTo(0.1716, 3);
});
