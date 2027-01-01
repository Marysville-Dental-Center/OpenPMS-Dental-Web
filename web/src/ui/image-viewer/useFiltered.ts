// SPDX-License-Identifier: AGPL-3.0-or-later
// The picture to draw for an image with its filters. They take up to a second, so a worker calculates them, and until it has done so the picture
// from before stays.
import { useEffect, useRef, useState } from "react";
import { type Filtered, type Filters, filterOf, isAmongNeighbors, nameOf } from "./filters";
import type { Job } from "./filterWorker";
import filterWorkerAddress from "./filterWorker?worker&url";
import type { ViewerImage } from "./image";
import type { GrayWindow } from "./window";

/** The page's security policy lets a script begin only at an address that the page's own code has vouched for (docs/design.md, section 15). */
type Vouching = {
  createPolicy: (
    name: string,
    rules: { createScriptURL: (address: string) => string },
  ) => { createScriptURL: (address: string) => string };
};
/** The worker files that the page's code has imported. Nothing else is vouched for. */
const own = new Set<string>();
// The policy names each voucher, and this is the one for workers: a worker of another part goes through here too.
const vouching = (globalThis as { trustedTypes?: Vouching }).trustedTypes?.createPolicy("filter-worker", {
  createScriptURL: (address) => {
    if (!own.has(address)) throw new TypeError("This is no worker of the page.");
    return address;
  },
});
/** `address`: from an import with `?worker&url`, never from data. Called once for each file, where that is imported. */
export function ownWorker(address: string): () => Worker {
  own.add(address);
  return () => new Worker(vouching ? vouching.createScriptURL(address) : address, { type: "module" });
}
const newWorker = ownWorker(filterWorkerAddress);

type Wish = { image: ViewerImage; window: GrayWindow; filters: Filters; done: (result: Filtered) => void };

/** One at a time. Of what is asked for meanwhile only the last is done: a slider asks faster than that. */
function startFiltering() {
  let worker: Worker | null = null;
  let isStopped = false;
  let now: Wish | null = null;
  let next: Wish | null = null;
  let known: ViewerImage["pixels"] | null = null;

  /** Without a worker the page stands still meanwhile, but it shows the right picture. */
  const onPage = ({ image, window, filters, done }: Wish) => done(filterOf(image)(window, filters));
  const goOn = () => {
    now = next;
    next = null;
    if (now) send(now);
  };
  const send = (wish: Wish) => {
    if (!worker) {
      onPage(wish);
      goOn();
      return;
    }
    const { image, window, filters } = wish;
    const job: Job = { image: image.pixels === known ? null : image, window, filters };
    known = image.pixels;
    worker.postMessage(job);
  };
  if (typeof Worker !== "undefined") {
    worker = newWorker();
    worker.addEventListener("message", ({ data }: MessageEvent<Filtered>) => {
      if (isStopped) return;
      now?.done(data);
      goOn();
    });
    worker.addEventListener("error", () => {
      worker?.terminate();
      worker = null;
      if (isStopped || !now) return;
      onPage(now);
      goOn();
    });
  }
  return {
    ask(wish: Wish) {
      if (now) next = wish;
      else {
        now = wish;
        send(wish);
      }
    },
    stop() {
      isStopped = true;
      next = null;
      worker?.terminate();
    },
  };
}

type Shown = { pixels: ViewerImage["pixels"]; name: string; drawn: Filtered };

/**
 * `drawn` is null until there is a first picture with the filters: the image without them is never shown in its place. `isBehind`: what shows
 * isn't yet what was asked for.
 */
export function useFiltered(image: ViewerImage, window: GrayWindow, filters: Filters) {
  const { pixels } = image;
  const name = isAmongNeighbors(filters) ? nameOf(image, window, filters) : "";
  const [shown, setShown] = useState<Shown | null>(null);
  if (!name && (shown?.name !== "" || shown.pixels !== pixels))
    setShown({ pixels, name, drawn: { image, isWindowed: false } });

  const filtering = useRef<ReturnType<typeof startFiltering> | null>(null);
  const wanted = useRef<Omit<Shown, "drawn"> | null>(null);
  useEffect(
    () => () => {
      filtering.current?.stop();
      filtering.current = null;
    },
    [],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: the name says all that the result depends on
  useEffect(() => {
    wanted.current = { pixels, name };
    if (!name) return;
    filtering.current ??= startFiltering();
    filtering.current.ask({
      image,
      window,
      filters,
      done: (drawn) => {
        // Somebody may have gone back to no filters meanwhile, or to another picture.
        if (wanted.current?.name && wanted.current.pixels === pixels) setShown({ pixels, name, drawn });
      },
    });
  }, [pixels, name]);

  const drawn = shown?.pixels === pixels ? shown.drawn : null;
  return { drawn, isBehind: !drawn || shown?.name !== name };
}
