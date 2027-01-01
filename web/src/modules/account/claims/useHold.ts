// SPDX-License-Identifier: AGPL-3.0-or-later
// Who has this claim open to change it. One person at a time: for the others the page only shows it. The server's own sending waits for a claim
// that somebody has open. It guards the page and no save; each save compares versions all the same.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask, currentSession, giveBack } from "../../../api/client";
import type { Schemas } from "../../../api/types";

type Holder = Schemas["ClaimEditLockHolder"];
export type Hold =
  /** Nobody knows yet, or the server gave no answer: the claim opens as it would without all this. */
  | { is: "open" }
  | { is: "mine" }
  | { is: "theirs"; holder: Holder }
  /** They have closed it. It isn't taken by itself, as two who wait would race. */
  | { is: "free"; holder: Holder }
  | { is: "lost" };

/** None of this is work of the person, so it keeps no session awake. */
const key = () => ({ idempotencyKey: crypto.randomUUID(), background: true });

/** `isWanted`: this person may change the claim at all. `onTaken`: it was free again, and is to be read anew. */
export function useHold(
  ClaimNum: number,
  { isWanted, onTaken }: { isWanted: boolean; onTaken: () => void },
): { hold: Hold; take: () => void; release: (asked: Holder) => Promise<unknown> } {
  // The name by which others read it. All pages of one person at one computer share a hold.
  const ComputerName = `Web, ${currentSession()?.Workstation.Name ?? "a browser"}`;
  const [hold, setHold] = useState<Hold>({ is: "open" });
  const [seconds, setSeconds] = useState(0);
  const now = useRef(hold);
  now.current = hold;
  const taken = useRef(onTaken);
  taken.current = onTaken;

  const take = useCallback(
    async (isHere: () => boolean = () => true) => {
      try {
        const inputs = { Path: { ClaimNum }, Body: { ComputerName } };
        const { data } = await ask("takeClaimEditLock", inputs, key());
        if (!isHere()) {
          if (data.IsMine) void ask("giveBackClaimEditLock", inputs, key()).catch(() => {});
          return false;
        }
        setSeconds(data.KeepSeconds);
        if (data.IsMine) setHold({ is: "mine" });
        else if (data.Holder) setHold({ is: "theirs", holder: data.Holder });
        return data.IsMine;
      } catch {
        // Without an answer the claim opens as before.
        return false;
      }
    },
    [ClaimNum, ComputerName],
  );

  useEffect(() => {
    if (!isWanted) return;
    let isHere = true;
    void take(() => isHere);
    const leave = () => {
      if (now.current.is !== "mine") return;
      now.current = { is: "open" };
      giveBack("giveBackClaimEditLock", { Path: { ClaimNum }, Body: { ComputerName } });
    };
    // The browser can bring a page back from its memory.
    const comeBack = ({ persisted }: PageTransitionEvent) => void (persisted && take(() => isHere));
    // Also when the window is closed. What doesn't get through runs out by itself.
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", comeBack);
    return () => {
      isHere = false;
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", comeBack);
      leave();
    };
  }, [isWanted, take, ClaimNum, ComputerName]);

  const { is } = hold;
  useEffect(() => {
    if (!seconds || !["mine", "theirs"].includes(is)) return;
    const look = async () => {
      try {
        if (now.current.is === "mine") {
          const { data } = await ask("keepClaimEditLock", { Path: { ClaimNum }, Body: { ComputerName } }, key());
          if (data.IsMine || now.current.is !== "mine") return;
          // Another page of one's own gave it back: then it is taken again.
          if (data.Holder || !(await take())) setHold({ is: "lost" });
        } else if (now.current.is === "theirs") {
          const { holder } = now.current;
          const { data } = await ask("getClaimEditLock", { Path: { ClaimNum } }, { background: true });
          if (now.current.is === "theirs")
            setHold(data.Holder ? { is: "theirs", holder: data.Holder } : { is: "free", holder });
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) setSeconds(0);
      }
    };
    const timer = setInterval(() => void look(), seconds * 1000);
    return () => clearInterval(timer);
  }, [is, seconds, ClaimNum, ComputerName, take]);

  return {
    hold,
    /** Edit now: the claim is read anew, as the other one may have changed it. */
    take: () => void take().then((isMine) => isMine && taken.current()),
    /** `asked`: whose hold the question was about. Another one's, taken since, stays. */
    release: async (asked: Holder) => {
      const { data } = await ask("getClaimEditLock", { Path: { ClaimNum } });
      if (data.Holder && data.Holder.LockNum !== asked.LockNum) return setHold({ is: "theirs", holder: data.Holder });
      if (data.Holder)
        await ask("releaseClaimEditLock", { Path: { ClaimNum } }, { idempotencyKey: crypto.randomUUID() });
      await take().then((isMine) => isMine && taken.current());
    },
  };
}
