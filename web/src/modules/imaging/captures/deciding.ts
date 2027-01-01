// SPDX-License-Identifier: AGPL-3.0-or-later
// One image, one decision. What is begun goes on when one leaves the page, so what became of it is kept beside the page, for as long as the
// same person is signed in. After an answer that was lost nobody knows whether the image is in a chart: then only the same can be sent again,
// which the web server does once (docs/web-server.md, "Images that wait for a person").
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { type Capture, type Captures, type CaptureWay, decideCapture, placeIn } from "../../../api/captures";
import { ApiError } from "../../../api/client";
import { isInDoubt } from "../../../app/saving";

export interface Decision {
  capture: Capture;
  sent: CaptureWay;
  /** Under way; without an answer; or in another chart than this person thought. */
  is: "Running" | "Lost" | "Elsewhere";
  place?: { PatNum: number; DocNum: number };
}

export type Outcome =
  | { is: "Filed"; PatNum: number; DocNum: number; LacksWord: boolean }
  | { is: "Discarded" }
  | { is: "Elsewhere"; PatNum: number; DocNum: number }
  /** It doesn't wait any more, somebody else has it just now, or its computer is away. */
  | { is: "Gone" }
  | { is: "Lost" }
  | { is: "Refused"; error: unknown };

/** The web server asks the API more than once for one decision, and says of each lost answer that the API can't be reached. */
export const isLost = (error: unknown): boolean =>
  isInDoubt(error) || (error instanceof ApiError && error.status >= 500);

/** These come before anything is filed, or are for this try alone. Of a try before whose answer was lost they say nothing. */
const ofThisTry = new Set(["plan_changed", "incomplete", "category_missing", "reason_missing"]);
const endsDoubt = (error: unknown): boolean =>
  error instanceof ApiError && ![401, 403, 408, 429].includes(error.status) && !ofThisTry.has(error.code);

export const LIST = ["app", "captures"] as const;

export class Decisions {
  #all: ReadonlyMap<string, Decision> = new Map();
  readonly #listeners = new Set<() => void>();
  readonly #memory: QueryClient;

  constructor(memory: QueryClient) {
    this.#memory = memory;
  }

  readonly now = (): ReadonlyMap<string, Decision> => this.#all;
  readonly listen = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  #put(image: string, decision: Decision | null): void {
    const next = new Map(this.#all);
    if (decision) next.set(image, decision);
    else next.delete(image);
    this.#all = next;
    for (const listener of this.#listeners) listener();
  }

  /** What is kept of an image that waits no more. One whose answer was lost stays as long as it is in the list. */
  forget(image: string): void {
    if (this.#all.get(image)?.is !== "Running") this.#put(image, null);
  }

  /** Null: another one is under way, or this isn't the same as what was lost. Nothing was sent. */
  async decide(capture: Capture, sent: CaptureWay): Promise<Outcome | null> {
    const { Image } = capture;
    const before = this.#all.get(Image);
    if ([...this.#all.values()].some(({ is }) => is === "Running")) return null;
    if (before?.is === "Lost" && !isSame(before.sent, sent)) return null;
    this.#put(Image, { capture, sent, is: "Running" });
    const outcome = await this.#send(Image, sent);
    const wasLost = before?.is === "Lost";
    // After a lost answer "gone" is no news: it was done, or is being done.
    const isOpen = outcome.is === "Gone" || (outcome.is === "Refused" && !endsDoubt(outcome.error));
    if (outcome.is === "Lost" || (wasLost && isOpen)) this.#put(Image, { capture, sent, is: "Lost" });
    else if (outcome.is === "Elsewhere") {
      const { PatNum, DocNum } = outcome;
      this.#put(Image, { capture, sent, is: "Elsewhere", place: { PatNum, DocNum } });
    } else this.#put(Image, null);
    if (["Filed", "Discarded", "Elsewhere"].includes(outcome.is))
      this.#memory.setQueryData<Captures>(
        LIST,
        (list) => list && { ...list, Captures: list.Captures.filter((one) => one.Image !== Image) },
      );
    void this.#memory.invalidateQueries({ queryKey: LIST, exact: true });
    return outcome;
  }

  async #send(image: string, sent: CaptureWay): Promise<Outcome> {
    try {
      const filed = await decideCapture(image, sent);
      return filed ? { is: "Filed", ...filed } : { is: "Discarded" };
    } catch (error) {
      if (isLost(error)) return { is: "Lost" };
      const place = placeIn(error);
      if (place) return { is: "Elsewhere", PatNum: place.PatNum, DocNum: place.DocNum };
      if (error instanceof ApiError && error.code === "no_capture") return { is: "Gone" };
      return { is: "Refused", error };
    }
  }
}

/** To the patient it was taken for it is always the same, wherever it goes now: its own image may be what has taken the slot. */
export const isSame = (one: CaptureWay, other: CaptureWay): boolean =>
  one.way === other.way && (one.way === "Assign" || JSON.stringify(one.given) === JSON.stringify(other.given));

const all = new WeakMap<QueryClient, Decisions>();

export function useDecisions() {
  const memory = useQueryClient();
  let decisions = all.get(memory);
  if (!decisions) {
    decisions = new Decisions(memory);
    all.set(memory, decisions);
  }
  const own = decisions;
  return {
    decisions: useSyncExternalStore(own.listen, own.now),
    decide: useCallback((capture: Capture, sent: CaptureWay) => own.decide(capture, sent), [own]),
    forget: useCallback((image: string) => own.forget(image), [own]),
  };
}
