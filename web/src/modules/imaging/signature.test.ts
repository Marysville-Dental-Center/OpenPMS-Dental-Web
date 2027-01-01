// SPDX-License-Identifier: AGPL-3.0-or-later
import { createCipheriv } from "node:crypto";
import { expect, test } from "vitest";
import { openSignature, read } from "./signature";

const locked = (text: string, key: string) => {
  const lock = createCipheriv("aes-128-cbc", key, Buffer.alloc(16));
  return Buffer.concat([lock.update(text), lock.final()]).toString("base64");
};
const key = "0123456789abcdef";
const KeyText = btoa(key);

test("the strokes, with the pen lifted in between", async () => {
  const stored = locked("10,20;11.5,21;0,0;40,50;41,51;42,52", key);
  const signature = {
    is: "drawn",
    strokes: [
      [
        [10, 20],
        [11.5, 21],
      ],
      [
        [40, 50],
        [41, 51],
        [42, 52],
      ],
    ],
    width: 362,
    height: 79,
  };
  expect(await openSignature(stored, { KeyText, KeyTextWithoutFile: "" })).toEqual(signature);
  // An older one was locked without the file.
  expect(await openSignature(stored, { KeyText: btoa("another document"), KeyTextWithoutFile: KeyText })).toEqual(
    signature,
  );
  expect(await openSignature(stored, { KeyText: null, KeyTextWithoutFile: btoa("another document") })).toBeNull();
  expect(await openSignature("no signature", { KeyText, KeyTextWithoutFile: "" })).toBeNull();
});

test("a name that somebody has signed with by a button", () => {
  const none = "-2147483648";
  // "Ana" and the place of a fourth letter that isn't there.
  expect(read(`${none},${none};${none},${none};65,110;97,${none}`)).toEqual({ is: "typed", text: "Ana" });
});

test("a box that was larger than today's shows whole", () => {
  expect(read("10,10;500,120")).toMatchObject({ width: 501, height: 121 });
});
