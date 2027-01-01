// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's time. The API writes each time with the practice's offset, so day and time stand in the text; only "now" needs the zone.
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PartMissing } from "../api/tables";
import { Button } from "../ui/Button";
import { type Day, Today } from "../ui/dates";
import { Failed, Loading } from "../ui/States";
import { useApi } from "./data";
import { troubleOf } from "./problems";

export interface Now {
  day: Day;
  /** Since midnight. */
  minutes: number;
}

/** What the server's clock is ahead of this computer's, in milliseconds. */
let ahead = 0;
let isMeasured = false;
/** Each answer that carries the server's time sets the clock. Less than a few seconds is only the way here. */
export function noteServerTime(time: string): void {
  const difference = Date.parse(time) - Date.now();
  if (Number.isNaN(difference)) return;
  ahead = Math.abs(difference) < 5_000 ? 0 : difference;
  isMeasured = true;
}

/** This moment by the server's clock, in milliseconds. Null: no answer has told it yet, and nobody knows how far this computer's is off. */
export const serverNow = (): number | null => (isMeasured ? Date.now() + ahead : null);

/** Without a zone it is that of the computer: only for a part that stands alone in a test. Every page has the practice's (`PracticeTime`). */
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
  const [seen, setSeen] = useState(() => ({ zone, now: nowIn(zone) }));
  useEffect(() => {
    const look = () =>
      setSeen((before) => {
        const now = nowIn(zone);
        const isSame = before.zone === zone && now.day === before.now.day && now.minutes === before.now.minutes;
        return isSame ? before : { zone, now };
      });
    look();
    const timer = setInterval(look, 5_000);
    return () => clearInterval(timer);
  }, [zone]);
  // What was seen in another zone counts no more, not even for the moment until it is seen anew.
  return seen.zone === zone ? seen.now : nowIn(zone);
}

/** Day and time in the practice of any moment: of the API's times that are written in UTC (calls, texts, forms). */
export function useInPractice(): (at: number | string) => Now {
  const zone = use(Zone);
  return useCallback((at) => nowIn(zone, typeof at === "string" ? Date.parse(at) : at), [zone]);
}

/** What the clock in that zone is ahead of UTC at that moment, in minutes. */
function aheadAt(moment: number, zone: string | undefined): number {
  const now = nowIn(zone, moment);
  return Math.round((Date.parse(`${now.day}T00:00:00Z`) - moment) / 60_000) + now.minutes;
}

const two = (number: number) => String(number).padStart(2, "0");

/** A day and time of the practice as the API wants it, with the offset of that day: "2027-07-12T08:55:00-07:00". */
export function timeAt(day: Day, minutes: number, zone: string | undefined): string {
  const local = `${day}T${two(Math.floor(minutes / 60))}:${two(minutes % 60)}:00`;
  const asUtc = Date.parse(`${local}Z`);
  // Near the hours when summer time begins or ends the first guess is off by one, and the second is right.
  const ahead = aheadAt(asUtc - aheadAt(asUtc, zone) * 60_000, zone);
  const size = Math.abs(ahead);
  return `${local}${ahead < 0 ? "-" : "+"}${two(Math.floor(size / 60))}:${two(size % 60)}`;
}

/** `timeAt` in the practice's zone. */
export function useTimeAt(): (day: Day, minutes: number) => string {
  const zone = use(Zone);
  return useCallback((day, minutes) => timeAt(day, minutes, zone), [zone]);
}

/** As long as this window is open, also when it can't be read anew. */
let lastZone: string | undefined;
function isZone(name: string | undefined): name is string {
  try {
    return Boolean(name) && Boolean(new Intl.DateTimeFormat("en-CA", { timeZone: name }));
  } catch {
    return false;
  }
}

/** Tells everything in it which day it is in the practice, also over midnight. Nothing in it is there before the practice's zone is known. */
export function PracticeTime({ children }: { children: ReactNode }) {
  const { data, error, refetch, isPending } = useApi("getCapabilities", {});
  const told = data?.data.TimeZone;
  if (isZone(told)) lastZone = told;
  const zone = lastZone;
  // By this computer's zone "today" could be another day, and a page would ask for that one.
  // The copy of the schedule is for the time when the server is away, and has its own day and time.
  // Once it is open it stays so: what stands in it may ask the same again, and would be taken away with each question.
  const isAway = useRef(false);
  if (!isPending) isAway.current = error !== null;
  if (zone === undefined && location.pathname === "/offline" && (!isPending || isAway.current)) return children;
  if (zone === undefined) {
    if (!data && !error) return <Loading />;
    const trouble = error ? troubleOf(error) : null;
    return (
      <main>
        <Failed
          title={trouble?.title ?? "The practice's time zone isn't known"}
          request={trouble?.request}
          onRetry={() => void refetch()}
        >
          <p>{trouble?.text ?? "The server names none that this browser knows."}</p>
          {error instanceof PartMissing && <Button onPress={() => location.reload()}>Load the page anew</Button>}
          <p>Without it nobody can say which day it is in the practice, so nothing is shown.</p>
          <p>
            For the time when the server is away there may be a <a href="/offline">copy of the schedule</a>.
          </p>
        </Failed>
      </main>
    );
  }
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
