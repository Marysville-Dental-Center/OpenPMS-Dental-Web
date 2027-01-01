// SPDX-License-Identifier: AGPL-3.0-or-later
// What the modules have. A file at the right place is enough, so nobody changes anything here for it:
//   modules/<module>/pages/<place>.tsx    the page of that place, at the address of docs/parity.md
//   modules/<module>/panels/<place>.tsx   the panel of that place, which any module may open (panels.tsx)
//   modules/<module>/inside/<name>.tsx    a part that pages of other modules have within them (Inside.tsx)
//   modules/<module>/over/<name>.tsx      what may come up over any page: a task's popup, a patient's popups
// Each has one component as its default export and comes when it is needed.
import { type ComponentType, type LazyExoticComponent, lazy } from "react";
import { loadTables } from "../api/tables";

export interface PageProps {
  /** The number in the address: a patient's, a claim's. */
  number: number | undefined;
  /** The word in the address, where one place holds many: "operatories". */
  page: string | undefined;
}

/** So long after the first try comes the second, in milliseconds. */
const pause = 1500;

type Loader<Props> = () => Promise<{ default: ComponentType<Props> }>;

/** The file didn't come. Mostly the web server has a newer version by now, which has others. */
export class PartMissing extends Error {
  override readonly name = "PartMissing";
}

export class Parts<Props> {
  readonly #loaders = new Map<string, Loader<Props>>();
  readonly #made = new Map<string, LazyExoticComponent<ComponentType<Props>>>();

  constructor(files: Record<string, Loader<Props>>) {
    for (const [path, loader] of Object.entries(files)) {
      const id = /([^/]+)\.tsx$/.exec(path)?.[1] ?? path;
      if (this.#loaders.has(id)) throw new Error(`Two modules have "${id}".`);
      this.#loaders.set(id, loader);
    }
  }

  get ids(): readonly string[] {
    return [...this.#loaders.keys()];
  }

  get(id: string): LazyExoticComponent<ComponentType<Props>> | undefined {
    const loader = this.#loaders.get(id);
    if (!loader) return undefined;
    let part = this.#made.get(id);
    if (!part) {
      part = lazy(() =>
        Promise.all([loader(), loadTables()])
          .then(([part]) => part)
          // A server with much to do, or a moment without the network. After an update the old parts are gone for good.
          .catch(() => new Promise((done) => setTimeout(done, pause)).then(loadTables).then(loader))
          .catch((cause: unknown) => {
            // The next try asks anew.
            this.#made.delete(id);
            throw new PartMissing("A part of the page is missing.", { cause });
          }),
      );
      this.#made.set(id, part);
    }
    return part;
  }
}

export const pageParts = new Parts<PageProps>(
  import.meta.glob(["../modules/*/pages/*.tsx", "!../modules/*/pages/*.test.tsx"]) as Record<string, Loader<PageProps>>,
);

/** What a panel gets is told apart by its place, in panels.tsx. */
export interface AnyPanelProps {
  inputs: never;
  onClose: () => void;
}
export const panelParts = new Parts<AnyPanelProps>(
  import.meta.glob(["../modules/*/panels/*.tsx", "!../modules/*/panels/*.test.tsx"]) as Record<
    string,
    Loader<AnyPanelProps>
  >,
);

/** A part of one module that a page of another has within it, by `Inside` (Inside.tsx). */
export const insideParts = new Parts<never>(
  import.meta.glob(["../modules/*/inside/*.tsx", "!../modules/*/inside/*.test.tsx"]) as Record<string, Loader<never>>,
);

/**
 * These stand over every page, in a layer below the header that lets every click through but those on what is in it. Each places itself there
 * (`position: absolute`), says what it is as a region or dialog, and draws nothing as long as there is nothing to say. It gets nothing.
 */
export const overParts = new Parts<object>(
  import.meta.glob(["../modules/*/over/*.tsx", "!../modules/*/over/*.test.tsx"]) as Record<string, Loader<object>>,
);
