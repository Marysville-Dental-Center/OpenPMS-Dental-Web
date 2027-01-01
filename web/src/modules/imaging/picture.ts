// SPDX-License-Identifier: AGPL-3.0-or-later
import { type RefObject, useEffect, useRef, useState } from "react";

/** Asks for a picture's file. Null when there is none. `signal` says that nobody waits for it any more. */
export type LoadPicture = (signal: AbortSignal) => Promise<Blob | null>;

export type PictureState = { is: "waiting" | "none" | "failed" } | { is: "here"; address: string };

/**
 * One picture, asked for when `place` comes near the view. Whoever uses it gives the element a `key` of its own for each picture, so that
 * it is made anew for another one: what has been asked for here can only ever show here, and never under another name.
 */
export function usePicture(load: LoadPicture | null, place: RefObject<Element | null>): PictureState {
  const [state, setState] = useState<PictureState>({ is: load ? "waiting" : "none" });
  const first = useRef(load);

  useEffect(() => {
    const ask = first.current;
    const element = place.current;
    if (!ask || !element) return;
    const stop = new AbortController();
    let address: string | undefined;
    const near = new IntersectionObserver(
      (seen) => {
        if (!seen.some((one) => one.isIntersecting)) return;
        near.disconnect();
        ask(stop.signal)
          .then((file) => {
            if (stop.signal.aborted) return;
            if (!file) return setState({ is: "none" });
            address = URL.createObjectURL(file);
            setState({ is: "here", address });
          })
          .catch(() => {
            if (!stop.signal.aborted) setState({ is: "failed" });
          });
      },
      { rootMargin: "50%" },
    );
    near.observe(element);
    return () => {
      near.disconnect();
      stop.abort();
      // The browser keeps the picture in memory until this is said.
      if (address) URL.revokeObjectURL(address);
    };
  }, [place]);

  return state;
}
