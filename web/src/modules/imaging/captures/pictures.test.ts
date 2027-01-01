// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Pictures } from "./pictures";

let asked: { image: string; background: boolean; give: (file: Blob) => void; fail: () => void; signal: AbortSignal }[];
let pictures: Pictures;
const settled = () => new Promise((done) => setTimeout(done));
const give = async (at: number) => {
  asked[at]?.give(new Blob(["x"]));
  await settled();
};

beforeEach(() => {
  asked = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${asked.length}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  pictures = new Pictures(
    (image, options) =>
      new Promise((done, reject) => {
        asked.push({ image, ...options, give: done, fail: () => reject(new Error("made up")) });
      }),
  );
});
afterEach(() => vi.restoreAllMocks());

test("those of the list come one after the other, and what left the view isn't asked for", async () => {
  pictures.want("a");
  const leave = pictures.want("b");
  pictures.want("c");
  expect(asked.map(({ image }) => image)).toEqual(["a"]);
  leave();
  await give(0);
  expect(asked.map(({ image }) => image)).toEqual(["a", "c"]);
  expect(asked.every(({ background }) => background)).toBe(true);
});

test("the chosen one doesn't wait for its turn, and comes once", async () => {
  pictures.want("a");
  pictures.want("b");
  pictures.choose("b");
  pictures.choose("b");
  expect(asked.map(({ image, background }) => [image, background])).toEqual([
    ["a", true],
    ["b", false],
  ]);
  await give(1);
  expect(pictures.get("b")?.address).toMatch(/^blob:/);
  await give(0);
  expect(asked).toHaveLength(2);
});

test("one that failed is asked for again only when somebody chooses it", async () => {
  pictures.want("a");
  asked[0]?.fail();
  await settled();
  expect(pictures.get("a")).toMatchObject({ address: null });
  pictures.want("a");
  expect(asked).toHaveLength(1);
  pictures.choose("a");
  expect(asked).toHaveLength(2);
  expect(pictures.get("a")).toBeUndefined();
});

test("with the page all pictures go", async () => {
  pictures.want("a");
  await give(0);
  pictures.choose("b");
  pictures.clear();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  expect(asked[1]?.signal.aborted).toBe(true);
  await give(1);
  expect(pictures.get("b")).toBeUndefined();
});
