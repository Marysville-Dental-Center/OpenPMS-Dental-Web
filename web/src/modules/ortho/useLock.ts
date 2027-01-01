// SPDX-License-Identifier: AGPL-3.0-or-later
// Who has the patient's ortho chart open for changes. One person at a time: who opens it while nobody has it takes it, everybody else reads and
// may take it over. Whoever it is taken from saves first what was typed (timerLocked_Tick and buttonTakeControl_Click in the Windows app).
import { useCallback, useEffect, useRef, useState } from "react";
import { ask, giveBack } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useHear } from "../../app/hear";
import { useSave } from "../../app/saving";

export type Lock = Schemas["OrthoChartLock"];
/** With the server after 1.0.0: it changes hands only if it still stands as this says. This type goes when the specification has it. */
type From = Pick<Lock, "Holder" | "UserNum">;
type SetBody = { Holder: Lock["Holder"]; From?: From };
/** `taking`: it is ours, and the one before us still saves. */
export type Hold = "reading" | "readOnly" | "mine" | "others" | "taking";

/**
 * `look`: how often it is asked who has it, for a page that hears no events. `save`: so long the one before us has for saving; the Windows app
 * asks every four seconds.
 */
export const times = { look: 4_000, save: 5_500 };
const mentioned = ({ Holder, UserNum }: Lock): From => ({ Holder, UserNum });
const wait = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

const isSame = (one: Lock | null, other: Lock | null) =>
  one?.Holder === other?.Holder && one?.UserNum === other?.UserNum;

interface State {
  hold: Hold;
  /** Who else has it, as far as it is known. */
  lock: Lock | null;
  trouble: unknown;
}

export function useLock({
  PatNum,
  UserNum,
  isOn,
  takesFrom,
  onLost,
}: {
  PatNum: number;
  /** Who is signed in. */
  UserNum: number;
  /** False: one may only read, and takes nothing. */
  isOn: boolean;
  /** The server lists `LockFrom`: then nothing is taken from, or freed for, somebody of whom the page doesn't know yet. */
  takesFrom: boolean;
  /** Somebody has taken it. */
  onLost: (lock: Lock) => void;
}) {
  const [state, setState] = useState<State>({ hold: isOn ? "reading" : "readOnly", lock: null, trouble: null });
  const { save } = useSave("setOrthoChartLock", { hasOwnRule: true, isAside: true });
  const last = useRef({ state, onLost, UserNum, takesFrom });
  last.current = { state, onLost, UserNum, takesFrom };
  /**
   * `changes`: an answer that was on its way while it changed here says nothing any more.
   * `holds`: by the last word of the server the chart is this page's, also while one still waits for whoever had it before.
   * `isUnsure`: something was told since that may mean that somebody else has it. Until it is known, nothing is given back to a server that
   * doesn't know `From`: there `Free` would take it from them.
   * `own`: how it stood when it was last known as this page's.
   */
  const now = useRef({
    isHere: false,
    isMine: false,
    holds: false,
    isUnsure: false,
    isTaking: false,
    changes: 0,
    own: null as Lock | null,
  });

  const read = useCallback(
    async () => (await ask("getOrthoChartLock", { Path: { PatNum } }, { background: true })).data,
    [PatNum],
  );
  const set = useCallback(
    async (Holder: Lock["Holder"], from: Lock | null) => {
      now.current.changes += 1;
      const Body: SetBody = { Holder, ...(from && last.current.takesFrom && { From: mentioned(from) }) };
      const saved = await save({ Path: { PatNum }, Body });
      now.current.changes += 1;
      return saved;
    },
    [save, PatNum],
  );
  const isMe = useCallback((lock: Lock) => lock.Holder === "User" && lock.UserNum === last.current.UserNum, []);

  const grab = useCallback(
    async (seen: Lock) => {
      const saved = await set("User", seen);
      // Gone meanwhile: nobody is there who would hold it.
      if (!now.current.isHere) {
        if (saved.ok && isMe(saved.data)) await set("Free", saved.data);
        return;
      }
      now.current.isUnsure = false;
      if (!saved.ok) setState((before) => ({ ...before, hold: "others", trouble: saved.error }));
      else {
        now.current.isMine = isMe(saved.data);
        now.current.holds = now.current.isMine;
        if (now.current.isMine) now.current.own = saved.data;
        setState({ hold: now.current.isMine ? "mine" : "others", lock: saved.data, trouble: null });
      }
    },
    [set, isMe],
  );

  const look = useCallback(async () => {
    const { changes, isTaking } = now.current;
    if (isTaking) return;
    const lock = await read();
    const { isHere, isMine, isTaking: isNowTaking, changes: later } = now.current;
    if (!isHere || isNowTaking || later !== changes) return;
    now.current.isUnsure = false;
    if (!isMine) {
      // Nobody has it any more, or somebody else. It isn't taken by itself: of several who wait, all would.
      setState((before) =>
        before.hold === "others" && isSame(before.lock, lock) ? before : { hold: "others", lock, trouble: null },
      );
      return;
    }
    if (isMe(lock) || lock.Holder === "LocalSwitch") {
      now.current.own = lock;
      return;
    }
    if (lock.Holder === "Free") {
      await grab(lock);
      return;
    }
    now.current.isMine = false;
    now.current.holds = false;
    setState({ hold: "others", lock, trouble: null });
    last.current.onLost(lock);
  }, [read, grab, isMe]);

  useEffect(() => {
    if (!isOn) {
      setState({ hold: "readOnly", lock: null, trouble: null });
      return;
    }
    const own = now.current;
    own.isHere = true;
    const open = async () => {
      const lock = await read();
      if (!own.isHere) return;
      if (lock.Holder === "Free") await grab(lock);
      else setState({ hold: "others", lock, trouble: null });
    };
    // Without an answer it opens to read; Take Control tries again.
    open().catch((trouble: unknown) => setState({ hold: "others", lock: null, trouble }));
    const timer = setInterval(() => {
      if (last.current.state.hold !== "reading") void look().catch(() => {});
    }, times.look);
    // A window that is closed or loaded anew waits for no answer. The frame loads a page anew that comes back from the browser's memory.
    const close = () => {
      const From = last.current.takesFrom && own.own ? mentioned(own.own) : undefined;
      const Body = { Holder: "Free" as const, ...(From && { From }) };
      if (own.holds && (From || !own.isUnsure)) giveBack("setOrthoChartLock", { Path: { PatNum }, Body });
      own.isMine = false;
      own.holds = false;
    };
    window.addEventListener("pagehide", close);
    return () => {
      own.isHere = false;
      window.removeEventListener("pagehide", close);
      clearInterval(timer);
      const { holds, isUnsure } = own;
      own.isMine = false;
      own.holds = false;
      if (!holds) return;
      // Here there is time to look first, where the server doesn't do that itself.
      if (!isUnsure || last.current.takesFrom) void set("Free", own.own);
      else
        void read()
          .then(async (lock) => {
            if (isMe(lock)) await set("Free", lock);
          })
          .catch(() => {});
    };
  }, [isOn, PatNum, read, grab, look, set, isMe]);

  useHear(["patientnote.*"], (event) => {
    if (!isOn || event.PatNum !== PatNum) return;
    now.current.isUnsure = true;
    if (last.current.state.hold !== "reading") void look().catch(() => {});
  });

  /** Takes it from whoever has it. `false`: somebody else was quicker, or it was refused. */
  const take = useCallback(async (): Promise<"taken" | "changed" | "refused"> => {
    const own = now.current;
    if (own.isTaking) return "refused";
    own.isTaking = true;
    const shown = last.current.state.lock;
    const back = (lock: Lock | null, trouble: unknown = null) => {
      if (own.isHere) setState({ hold: "others", lock, trouble });
    };
    try {
      setState((before) => ({ ...before, hold: "taking", trouble: null }));
      const seen = await read();
      const isLeft = seen.Holder === "Free" || seen.Holder === "LocalSwitch";
      if (!isLeft && shown && !isSame(seen, shown)) {
        back(seen);
        return "changed";
      }
      // One's own other window knows only so that it isn't meant.
      let from = seen;
      if (isMe(seen)) {
        const told = await set("SameUserTakeover", seen);
        if (!told.ok) throw told.error;
        from = told.data;
        // Somebody else was quicker.
        if (from.Holder !== "SameUserTakeover") {
          back(from);
          return "changed";
        }
        await wait(times.save);
      }
      const saved = await set("User", from);
      if (!saved.ok) throw saved.error;
      own.holds = isMe(saved.data);
      if (!own.holds) {
        back(saved.data);
        return "changed";
      }
      own.own = saved.data;
      if (!isMe(seen) && seen.Holder !== "Free") await wait(times.save);
      const lock = await read();
      own.isUnsure = false;
      own.holds = own.holds && isMe(lock);
      // Gone meanwhile: that has given it back.
      if (!own.isHere) return "refused";
      if (!isMe(lock)) {
        back(lock);
        return "changed";
      }
      own.isMine = true;
      setState({ hold: "mine", lock, trouble: null });
      return "taken";
    } catch (trouble) {
      back(shown, trouble);
      return "refused";
    } finally {
      own.isTaking = false;
    }
  }, [read, set, isMe]);

  /** A save was refused because we don't have it, so somebody else does. */
  const notOurs = useCallback(() => {
    now.current.isUnsure = true;
    void look().catch(() => {});
  }, [look]);
  return { ...state, take, notOurs };
}
