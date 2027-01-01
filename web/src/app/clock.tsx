// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's time. The API writes each time with the practice's offset, so day and time stand in the text; only "now" needs the zone.
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useState } from "react";
import { type Day, Today } from "../ui/dates";
import { useApi } from "./data";

export interface Now {
  day: Day;
  /** Since midnight. */
  minutes: number;
}

/** What the server's clock is ahead of this computer's, in milliseconds. */
let ahead = 0;
/** Each answer that carries the server's time sets the clock. Less than a few seconds is only the way here. */
export function noteServerTime(time: string): void {
  const difference = Date.parse(time) - Date.now();
  if (!Number.isNaN(difference)) ahead = Math.abs(difference) < 5_000 ? 0 : difference;
}

/** Without a zone that the browser knows: the computer's own. */
export function nowIn(timeZone: string | undefined, at = Date.now() + ahead): Now {
  let format: Intl.DateTimeFormat;
  const two = "2-digit";
  const how = { year: "numeric", month: two, day: two, hour: two, minute: two, hourCycle: "h23" } as const;
  try {
    format = new Intl.DateTimeFormat("en-CA", { ...how, ...(timeZone && { timeZone }) });
  } catch {
    format = new Intl.DateTimeFormat("en-CA", how);
  }
  const part = (type: string) => format.formatToParts(at).find((one) => one.type === type)?.value ?? "0";
  return {
    day: `${part("year")}-${part("month")}-${part("day")}`,
    minutes: Number(part("hour")) * 60 + Number(part("minute")),
  };
}

const Zone = createContext<string | undefined>(undefined);

/** Now in the practice, anew each minute. Only for what shows the time: it draws again each time. */
export function useNow(): Now {
  const zone = use(Zone);
  const [now, setNow] = useState(() => nowIn(zone));
  useEffect(() => {
    const look = () =>
      setNow((before) => {
        const next = nowIn(zone);
        return next.day === before.day && next.minutes === before.minutes ? before : next;
      });
    look();
    const timer = setInterval(look, 5_000);
    return () => clearInterval(timer);
  }, [zone]);
  return now;
}

/** Day and time in the practice of any moment: of the API's times that are written in UTC (calls, texts, forms). */
export function useInPractice(): (at: number | string) => Now {
  const zone = use(Zone);
  return useCallback((at) => nowIn(zone, typeof at === "string" ? Date.parse(at) : at), [zone]);
}

/** Tells everything in it which day it is in the practice, also over midnight. */
export function PracticeTime({ children }: { children: ReactNode }) {
  const zone = useApi("getCapabilities", {}).data?.data.TimeZone;
  return (
    <Zone value={zone}>
      <TheDay>{children}</TheDay>
    </Zone>
  );
}

function TheDay({ children }: { children: ReactNode }) {
  const { day } = useNow();
  return useMemo(() => <Today value={day}>{children}</Today>, [day, children]);
}
