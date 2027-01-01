// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: pictures that come when the test says so. There is no view here, so nothing ever comes near it by itself.
import { act } from "@testing-library/react";
import { vi } from "vitest";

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
