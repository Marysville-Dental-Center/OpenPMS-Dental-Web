// SPDX-License-Identifier: AGPL-3.0-or-later
// Whose page this is. It stays under the cover when the sign-in ends, and somebody else may sign in before it goes away.
import { createContext, use, useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { ApiError, currentSession, onSession } from "../api/client";

/** The user's number; null where no page is anybody's, as in a part that is shown by itself. */
export const WhosePage = createContext<number | null>(null);

/** Whether somebody else than the one whose page this is is signed in now. Nothing of this page is saved then. */
export function useIsAnothers(): () => boolean {
  const owner = use(WhosePage);
  return useCallback(() => {
    if (owner === null) return false;
    const now = currentSession()?.User.UserNum;
    return now !== undefined && now !== owner;
  }, [owner]);
}

/** As the web server says it: this page belongs to somebody who was signed in before. */
export const anotherUser = (): ApiError =>
  new ApiError({ type: "", title: "Another user is signed in now", status: 409, code: "another_user" }, null);

/** It was refused only because the one whose page this is wasn't signed in any more. */
export const isForSignIn = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 401 || error.code === "another_user");

/**
 * For what saves by itself. `isWaiting`: a save was refused for want of a sign-in (`isForSignIn`). It goes again once the same person is signed
 * in, once for each sign-in, and never with another person's.
 */
export function useSignedInAgain(isWaiting: boolean, again: () => void): void {
  const now = useSyncExternalStore(onSession, currentSession);
  const isAnothers = useIsAnothers();
  const latest = useRef(again);
  latest.current = again;
  const tried = useRef<string | null>(null);
  useEffect(() => {
    if (!isWaiting || !now || now.InHand || isAnothers() || tried.current === now.SessionId) return;
    tried.current = now.SessionId;
    latest.current();
  }, [isWaiting, now, isAnothers]);
}
