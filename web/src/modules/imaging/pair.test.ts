// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { madeWords, renderingWords, turnedWords } from "./pair";

test("how a display image was made, as the Windows app says it", () => {
  const made = { Rendering: "vendor8-hd", Adjustments: "flip=h;sharpen=2;rotate=90;gamma..." };
  expect(madeWords(made)).toBe("Enhanced image from the sensor software (High Definition)");
  expect(turnedWords(made)).toBe(
    "The display image was rotated 90 degrees and mirrored left to right by the sensor software.",
  );
  expect(renderingWords(made)).toBe("vendor8-hd, sharpen 2, rotated 90 degrees and mirrored left to right");
});

test("nothing was reported, or nothing was turned", () => {
  const made = { Rendering: "", Adjustments: "rotate=0;flip=none" };
  expect([madeWords(made), turnedWords(made), renderingWords(made)]).toEqual([
    "Image from the sensor software",
    "",
    "not reported",
  ]);
});
