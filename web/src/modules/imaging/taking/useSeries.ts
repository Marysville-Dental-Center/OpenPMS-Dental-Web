// SPDX-License-Identifier: AGPL-3.0-or-later
// A series as the page hears of it, and what somebody orders. While this is in the page, the series counts as shown.
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import { type Order, openSeries, order } from "../../../api/helper";
import { became } from "./order";
import type { Sound } from "./sound";
import { type Heard, hear, nothingTold, soundOf, type Told } from "./told";

/** So long a button rests after it was pressed: a second click that comes by itself must not be a second order. End twice means more than once. */
const REST = 1_500;
/** So long the helper has to answer to an order. */
const ANSWER = 8_000;

/** `lost`: nobody knows. `resting`: something was pressed just before, and nothing was sent. */
export type Became = "told" | "notTold" | "lost" | "resting";

export interface Series {
  told: Told;
  /** Something was pressed just now, and the helper hasn't answered yet. */
  isBusy: boolean;
  /** What became of the last order, when it isn't what was wanted. */
  trouble: { does: Order["does"]; is: "lost" | "notTold" | "passed" | "silent"; error?: unknown } | null;
  /** Tells the helper one after the other. Once: nothing is ever sent again by itself. */
  press: (...orders: readonly Order[]) => Promise<Became>;
  forget: () => void;
}

export function useSeries(series: string, onSound: (which: Sound) => void): Series {
  const [told, dispatch] = useReducer(hear, nothingTold);
  const [isResting, setResting] = useState(false);
  const [waiting, setWaiting] = useState<Extract<Order, { does: "target" }> | null>(null);
  const [trouble, setTrouble] = useState<Series["trouble"]>(null);
  const last = useRef({ told, onSound });
  last.current.onSound = onSound;
  const isUnderWay = useRef(false);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  useEffect(() => {
    last.current.told = nothingTold;
    const take = (heard: Heard) => {
      const before = last.current.told;
      last.current.told = hear(before, heard);
      dispatch(heard);
      const which = soundOf(before, heard);
      if (which) last.current.onSound(which);
    };
    return openSeries(series, {
      opened: () => take({ is: "opened" }),
      broken: () => take({ is: "broken" }),
      gone: () => take({ is: "gone" }),
      line: (line) => take({ is: "line", line }),
    });
  }, [series]);

  const { now, isNow } = told;
  useEffect(() => {
    if (!waiting) return;
    const is = isNow && now?.Is === "State" ? became(waiting, now) : now && now.Is !== "State" ? "done" : null;
    if (is) {
      setWaiting(null);
      if (is === "passed") setTrouble({ does: "target", is });
      return;
    }
    const timer = setTimeout(() => {
      setWaiting(null);
      setTrouble({ does: "target", is: "silent" });
    }, ANSWER);
    return () => clearTimeout(timer);
  }, [waiting, now, isNow]);

  const press = useCallback(
    async (...orders: readonly Order[]): Promise<Became> => {
      // Two clicks in the same moment, before the button has gone to rest.
      if (isUnderWay.current) return "resting";
      isUnderWay.current = true;
      setResting(true);
      setTrouble(null);
      const rested = new Promise((done) => setTimeout(done, REST));
      let does: Order["does"] = "stop";
      try {
        for (const one of orders) {
          does = one.does;
          await order(series, one);
          if (one.does === "target") setWaiting(one);
        }
        return "told";
      } catch (error) {
        const is = error instanceof ApiError && error.status < 500 ? "notTold" : "lost";
        setTrouble({ does, is, error });
        return is;
      } finally {
        void rested.then(() => {
          isUnderWay.current = false;
          if (isHere.current) setResting(false);
        });
      }
    },
    [series],
  );
  const forget = useCallback(() => setTrouble(null), []);
  return { told, isBusy: isResting || waiting !== null, trouble, press, forget };
}
