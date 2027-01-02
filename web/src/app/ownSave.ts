// SPDX-License-Identifier: AGPL-3.0-or-later
// A save is refused because its record has changed, and an earlier save of the same version got no answer: then the change may be one's own. Nobody
// knows, so that is what is said, and not that somebody else did it.
import { ApiError } from "../api/client";

const own = new WeakSet<ApiError>();
export const markMaybeOwn = (error: ApiError): void => void own.add(error);
/** `useSave` marks the refusal. */
export const isMaybeOwn = (error: unknown): boolean => error instanceof ApiError && own.has(error);

/** `record`: "This plan". */
export const maybeOwnText = (record = "This"): string => `${record} has changed since you opened it. ${maybeOwn}`;
export const maybeOwn =
  "It may be your own save from a moment ago, whose answer didn't arrive: look at it before you save again.";
/** What a page says about such a refusal in words of its own: `theirs`, unless it may be one's own. */
export const changedText = (error: unknown, record: string, theirs: string): string =>
  isMaybeOwn(error) ? maybeOwnText(record) : theirs;
/** What was typed is what is stored now. */
export const hadArrived = "Your save had arrived.";
