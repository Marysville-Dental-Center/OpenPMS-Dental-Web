// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { contrast, fromArgb, mixWithWhite, selectedColor, sixDigits, textOn, tintOf, token } from "./colors";

test("colors come from the API as numbers", () => {
  expect(fromArgb(-16711936)).toBe("#00ff00");
  expect(fromArgb(-1)).toBe("#ffffff");
  expect(fromArgb(0)).toBeUndefined();
});

test("text on a color of the practice can be read", () => {
  for (const ground of ["#ffff00", "#000080", "#ff0000", "#808080", "#00ffff", "#777777"])
    expect(contrast(textOn(ground), ground)).toBeGreaterThanOrEqual(4.5);
  expect(contrast("#000000", "#ffffff")).toBe(21);
});

test("a color that the build has written shorter is the same color", () => {
  expect(sixDigits("#fff")).toBe("#ffffff");
  expect(sixDigits("#1a2")).toBe("#11aa22");
  expect(sixDigits("#17469e")).toBe("#17469e");
  document.documentElement.style.setProperty("--tried", "#fff");
  expect(token("--tried")).toBe("#ffffff");
  document.documentElement.style.removeProperty("--tried");
});

test("a selected row keeps half of its own color", () => {
  const selection = "#dce6f5";
  expect(selectedColor("#ffffff", selection)).toBe(selection);
  expect(selectedColor("#ffc0cb", selection)).toBe("#edd3e0");
  expect(selectedColor("#c8d2ff", selection)).toBe(selectedColor("#c8d2fe", selection));
  expect(selectedColor("#dce6fa", selection)).toBe("#d2dcf7");
});

test("a color is made lighter as the Windows app does it, a half rounded up", () => {
  expect(mixWithWhite("#000000", 0.7)).toBe("#b3b3b3");
  expect(mixWithWhite("#ff0000", 0.7)).toBe("#ffb3b3");
  expect(mixWithWhite("#3c5a96", 0)).toBe("#3c5a96");
});

test("a ground made from any color of a practice lets the theme's letters be read", () => {
  for (const color of ["#000000", "#ff0000", "#0000ff", "#00ff00", "#ffff00", "#7f007f", "#ffffff"])
    for (const ink of ["#14213d", "#52607a"])
      expect(contrast(tintOf(color), ink), `${color} ${ink}`).toBeGreaterThanOrEqual(4.5);
  expect(tintOf("#ffffff")).toBe("#ffffff");
});
