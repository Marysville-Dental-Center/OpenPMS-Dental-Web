// SPDX-License-Identifier: AGPL-3.0-or-later
// The pictures of the images that wait. The helper sends the whole image each time that one is asked for, so each comes once, and those of
// the list one after the other. They are in the memory of the page only, and gone with it.
import { useEffect, useState, useSyncExternalStore } from "react";
import { readCapturePicture } from "../../../api/captures";

/** Points at the longer side: enough to tell whose it may be and what it shows. */
const LONGEST = 1000;

export interface Picture {
  /** For an `img`. */
  address: string | null;
  error: unknown;
}

type Read = (image: string, options: { signal: AbortSignal; background: boolean }) => Promise<Blob>;

export class Pictures {
  readonly #read: Read;
  readonly #got = new Map<string, Picture>();
  readonly #coming = new Set<string>();
  /** Those of the list, until it is their turn. */
  #waiting: string[] = [];
  #isOne = false;
  #stop = new AbortController();
  readonly #listeners = new Set<() => void>();

  constructor(read: Read = (image, options) => readCapturePicture(image, LONGEST, options)) {
    this.#read = read;
  }

  readonly listen = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  get(image: string): Picture | undefined {
    return this.#got.get(image);
  }

  /** A small one in the list. One that couldn't be read isn't asked for again until somebody chooses it. */
  want(image: string): () => void {
    if (!this.#got.has(image) && !this.#waiting.includes(image)) this.#waiting.push(image);
    void this.#next();
    return () => {
      this.#waiting = this.#waiting.filter((one) => one !== image);
    };
  }

  /** Somebody has chosen it: at once, and once more if it failed. */
  choose(image: string): void {
    if (this.#got.get(image)?.address) return;
    this.#waiting = this.#waiting.filter((one) => one !== image);
    void this.#load(image, false);
  }

  /** The browser can't draw it. */
  broken(image: string): void {
    this.#put(image, { address: null, error: new Error("The picture can't be drawn.") });
  }

  clear(): void {
    this.#stop.abort();
    this.#stop = new AbortController();
    this.#waiting = [];
    this.#coming.clear();
    this.#isOne = false;
    for (const { address } of this.#got.values()) if (address) URL.revokeObjectURL(address);
    this.#got.clear();
  }

  #put(image: string, picture: Picture): void {
    const before = this.#got.get(image)?.address;
    if (before) URL.revokeObjectURL(before);
    this.#got.set(image, picture);
    for (const listener of this.#listeners) listener();
  }

  async #next(): Promise<void> {
    if (this.#isOne) return;
    const image = this.#waiting.shift();
    if (image === undefined) return;
    const { signal } = this.#stop;
    this.#isOne = true;
    await this.#load(image, true);
    if (signal.aborted) return;
    this.#isOne = false;
    void this.#next();
  }

  async #load(image: string, background: boolean): Promise<void> {
    if (this.#coming.has(image) || this.#got.get(image)?.address) return;
    this.#coming.add(image);
    if (this.#got.delete(image)) for (const listener of this.#listeners) listener();
    const { signal } = this.#stop;
    let picture: Picture;
    try {
      const file = await this.#read(image, { signal, background });
      if (signal.aborted) return;
      picture = { address: URL.createObjectURL(file), error: null };
    } catch (error) {
      if (signal.aborted) return;
      picture = { address: null, error };
    }
    this.#coming.delete(image);
    this.#put(image, picture);
  }
}

/** For as long as the page is there. */
export function usePictures(): Pictures {
  const [pictures] = useState(() => new Pictures());
  useEffect(() => () => pictures.clear(), [pictures]);
  return pictures;
}

export const usePicture = (pictures: Pictures, image: string): Picture | undefined =>
  useSyncExternalStore(pictures.listen, () => pictures.get(image));
