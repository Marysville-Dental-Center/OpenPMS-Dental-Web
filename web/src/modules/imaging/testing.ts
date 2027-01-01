// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: pictures that come when the test says so. There is no view here, so nothing ever comes near it by itself.
import { act } from "@testing-library/react";
import { vi } from "vitest";
import type { MountAnswer } from "./answers";

/** Nothing has a size here, so a long list would make none of its items. This makes each list 800 wide and 600 high. */
export function giveRoom(): void {
  for (const [name, size] of [
    ["offsetWidth", 800],
    ["clientWidth", 800],
    ["offsetHeight", 600],
    ["clientHeight", 600],
  ] as const)
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: () => size });
}

let watchers: { tell: () => void }[] = [];

/** Everything that waits to come near the view is near now. */
export function nearAll(): void {
  act(() => {
    for (const watcher of watchers.splice(0)) watcher.tell();
  });
}

export interface Asked {
  ask(name: string, signal: AbortSignal): Promise<Blob | null>;
  /** The picture that was asked for last under this name comes, and has the address "blob:<words>". Null: there is none. */
  answer(name: string, words: string | null): Promise<void>;
  fail(name: string): Promise<void>;
  signalOf(name: string): AbortSignal;
  /** The addresses that were given back to the browser. */
  freed(): string[];
  restore(): void;
}

export function watchPictures(): Asked {
  watchers = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      #watcher: { tell: () => void };
      constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
        this.#watcher = { tell: () => seen([{ isIntersecting: true }]) };
      }
      observe() {
        watchers.push(this.#watcher);
      }
      disconnect() {
        watchers = watchers.filter((one) => one !== this.#watcher);
      }
    },
  );
  const waiting = new Map<string, { give(file: Blob | null): void; refuse(): void; signal: AbortSignal }>();
  const words = new Map<Blob, string>();
  const create = vi.spyOn(URL, "createObjectURL").mockImplementation((file) => `blob:${words.get(file as Blob)}`);
  const free = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const get = (name: string) => {
    const found = waiting.get(name);
    if (!found) throw new Error(`Nobody asked for ${name}.`);
    return found;
  };
  return {
    ask(name, signal) {
      return new Promise((give, reject) => {
        waiting.set(name, { give, refuse: () => reject(new Error("made up")), signal });
      });
    },
    async answer(name, text) {
      const file = text === null ? null : new Blob([text]);
      if (file && text) words.set(file, text);
      get(name).give(file);
    },
    async fail(name) {
      get(name).refuse();
    },
    signalOf: (name) => get(name).signal,
    freed: () => free.mock.calls.map(([address]) => address),
    restore() {
      create.mockRestore();
      free.mockRestore();
      vi.unstubAllGlobals();
    },
  };
}

/** Four slots, two above two, with a text and an image beside them. Slot 3 holds two images, slot 4 none. */
export const madeUpMount: MountAnswer = {
  Mount: {
    MountNum: 7,
    PatNum: 912,
    Description: "Bitewings",
    Width: 1000,
    Height: 800,
    ColorBack: -16777216,
    ColorFore: -1,
    ColorTextBack: 16777215,
  },
  Items: [
    { MountItemNum: 30, ItemOrder: -1, Xpos: 0, Ypos: 0, Width: 400, Height: 300 },
    {
      MountItemNum: 31,
      ItemOrder: 0,
      Xpos: 0,
      Ypos: 700,
      Width: 1000,
      Height: 100,
      TextShowing: "Right side",
      FontSize: 40,
    },
    { MountItemNum: 22, ItemOrder: 2, Xpos: 500, Ypos: 0, Width: 400, Height: 300 },
    { MountItemNum: 21, ItemOrder: 1, Xpos: 0, Ypos: 0, Width: 400, Height: 300 },
    { MountItemNum: 23, ItemOrder: 3, Xpos: 0, Ypos: 350, Width: 400, Height: 300 },
    { MountItemNum: 24, ItemOrder: 4, Xpos: 500, Ypos: 350, Width: 400, Height: 300 },
  ],
  Guides: [{ MountItemNum: 24, GuideLabel: "Lower left", IsMirror: false }],
  Documents: [
    { ETag: "a", Document: { DocNum: 61, PatNum: 912, MountItemNum: 21, ToothNumbers: "1,2,3" } },
    { ETag: "b", Document: { DocNum: 62, PatNum: 912, MountItemNum: 22, IsFlipped: true, DegreesRotated: 90 } },
    { ETag: "c", Document: { DocNum: 64, PatNum: 912, MountItemNum: 23 } },
    { ETag: "d", Document: { DocNum: 63, PatNum: 912, MountItemNum: 23 } },
    { ETag: "e", Document: { DocNum: 65, PatNum: 912, MountItemNum: 30, Description: "Retake: slot 2" } },
  ],
};
