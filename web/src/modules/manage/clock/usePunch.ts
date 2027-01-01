// SPDX-License-Identifier: AGPL-3.0-or-later
// Clocking in and out. Nothing is sent a second time by itself. When an answer is lost, it is read what the server has, and a person decides.
import { useEffect, useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useNow } from "../../../app/clock";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { isInDoubt, useSave } from "../../../app/saving";
import { doneText, type Punch, refusalText } from "./standing";

type Body = Operations["punchClockEvent"]["Body"];

/** What became of the last punch. */
export type Outcome =
  | { is: "recorded"; text: string; hasPayPeriod: boolean }
  /** The answer was lost. `isRead`: what the server has was read since, so the status shown says whether it counts. */
  | { is: "lost"; punch: Punch; pressed: number; isRead: boolean }
  | { is: "refused"; text: string };

/** Nobody knows whether it was recorded. A server that is at fault may have recorded it before. */
const isLost = (error: unknown): boolean => isInDoubt(error) || (error instanceof ApiError && error.status >= 500);

export function usePunch({
  EmployeeNum,
  ClinicNum,
  isTimeSent,
  hasBreaks,
  read,
}: {
  EmployeeNum: number;
  /** Where one clocks in; `undefined` in a practice without clinics. */
  ClinicNum: number | undefined;
  /** Preference LocalTimeOverridesServerTime: the API wants a time with each punch. It gets the server's, never this computer's. */
  isTimeSent: boolean;
  hasBreaks: boolean;
  /** Reads where the employee stands. Whether it could be read. */
  read: () => Promise<boolean>;
}) {
  const now = useNow();
  const tell = useTell();
  const { save } = useSave("punchClockEvent", { hasOwnRule: true });
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [isBusy, setBusy] = useState(false);
  const isPunching = useRef(false);
  /** A punch whose fate nobody knows: pressed again it goes out as the same one, which the API records once. */
  const open = useRef<Body | null>(null);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  /** Where the clock was closed meanwhile, the word comes over the page. */
  const say = (next: Outcome) => {
    if (isHere.current) setOutcome(next);
    else if (next.is === "recorded") tell({ kind: "done", text: next.text });
    else
      tell({
        kind: "danger",
        text:
          next.is === "refused" ? next.text : "The answer of the time clock was lost. Look at the time clock again.",
      });
  };

  const bodyOf = async (punch: Punch): Promise<Body> => {
    const before = open.current;
    if (before?.Punch === punch && before.EmployeeNum === EmployeeNum) return before;
    return {
      PunchKey: crypto.randomUUID(),
      EmployeeNum,
      Punch: punch,
      ...(punch === "In" && ClinicNum !== undefined && { ClinicNum }),
      ...(isTimeSent && { DateTime: await serverTime(now.day) }),
    };
  };

  /** Whether it is recorded for sure. */
  const send = async (punch: Punch): Promise<boolean> => {
    const pressed = now.minutes;
    // The word about the punch before doesn't stand for this one.
    setOutcome(null);
    let body: Body;
    try {
      body = await bodyOf(punch);
    } catch {
      say({
        is: "refused",
        text: "Nothing was recorded: the server's time isn't known, and this computer's time doesn't count. Try again in a moment.",
      });
      return false;
    }
    const saved = await save({ Body: body });
    if (saved.ok) {
      open.current = null;
      const { DateTime, HasPayPeriod } = saved.data;
      say({ is: "recorded", text: doneText(punch, DateTime, hasBreaks), hasPayPeriod: HasPayPeriod || punch !== "In" });
      await read();
      return true;
    }
    if (!isLost(saved.error)) {
      open.current = null;
      say({ is: "refused", text: refusalText(saved.error) ?? wordsFor(saved.error) });
      await read();
      return false;
    }
    open.current = body;
    const isRead = await read();
    // The server has told what it has. Who presses again after that makes a new punch.
    if (isRead) open.current = null;
    say({ is: "lost", punch, pressed, isRead });
    return false;
  };

  const run = async (act: () => Promise<boolean>): Promise<boolean> => {
    // At once, and not with the next drawing: two clicks are one punch.
    if (isPunching.current) return false;
    isPunching.current = true;
    setBusy(true);
    try {
      return await act();
    } finally {
      isPunching.current = false;
      if (isHere.current) setBusy(false);
    }
  };
  return {
    outcome,
    isBusy,
    clear: () => setOutcome(null),
    punch: (punch: Punch) => run(() => send(punch)),
    /** After a lost answer: reads once more what the server has. */
    look: () =>
      run(async () => {
        if (!(await read())) return false;
        open.current = null;
        setOutcome((before) => (before?.is === "lost" ? { ...before, isRead: true } : before));
        return true;
      }),
  };
}

/** Read for this punch, a moment before it: no clock of this computer has a part in it. */
async function serverTime(day: string): Promise<string> {
  const { data } = await ask("listPayPeriods", { Query: { Date: day, Limit: 1 } });
  return data.ServerDateTime;
}
