// SPDX-License-Identifier: AGPL-3.0-or-later
// Live changes: the stream of docs/web-server.md, and which answers an event makes old.

import { currentSession, onSession, setSession } from "./client";
import { tellScan } from "./scans";
import { tables } from "./tables";
import type { Operations, Schemas } from "./types";

type Event = Schemas["SystemEvent"];

/** What the stream tells the page. */
export interface Live {
  /** Everything up to here was sent before. The first one comes at once: read the screens after it. `Series` names the count; numbers of two series can't be compared. */
  position?(now: { Series: string; EventNum: number }): void;
  change?(event: Event): void;
  /** Changes may be missing: everything shown is read again. */
  reset?(): void;
  /** The quiet bar before the end; the end, with its reason; or rights that changed. */
  session?(now: { Is: "Ending"; Seconds: number } | { Is: "Ended"; EndedReason: string } | { Is: "Changed" }): void;
  version?(now: { Version: string }): void;
  /** False while changes may not show. */
  connected?(is: boolean): void;
}

/** Three of the lines that come every 5 seconds. */
const SILENCE = 15_000;

/** Opens the stream of the session. Gives back what closes it. It ends too when a patient gets the session: the staff's next sign-in opens another. */
export function openLive(live: Live, silence = SILENCE): () => void {
  const asked = currentSession();
  if (!asked) throw new Error("Nobody is signed in.");
  let stream: EventSource | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let last = "";
  let closed = false;

  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      live.connected?.(false);
      stream?.close();
      open();
    }, silence);
  };
  const open = () => {
    const query = new URLSearchParams({ Session: asked.SessionId, ...(last && { After: last }) });
    const now = new EventSource(`/app/events?${query}`);
    stream = now;
    const on = (name: string, act: (data: never) => void) =>
      now.addEventListener(name, (message: MessageEvent<string>) => {
        if (message.lastEventId) last = message.lastEventId;
        heard();
        act(JSON.parse(message.data || "null") as never);
      });
    const position = (now: { Series: string; EventNum: number }) => {
      live.connected?.(true);
      live.position?.(now);
    };
    on("position", position);
    on("change", (event) => live.change?.(event));
    on("reset", () => live.reset?.());
    on("version", (now) => live.version?.(now));
    on("scan", tellScan);
    on("session", (now: { Is: string }) => {
      if (now.Is === "InHand") {
        const session = currentSession();
        close();
        if (session?.SessionId === asked.SessionId && !session.InHand) setSession({ ...session, InHand: true });
        return;
      }
      live.session?.(now as never);
      if (now.Is !== "Ended") return;
      close();
      if (currentSession()?.SessionId === asked.SessionId) setSession(null);
    });
    now.onerror = () => live.connected?.(false);
    heard();
  };
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    stream?.close();
    unwatch();
  };
  const unwatch = onSession((now) => now?.InHand && close());
  if (asked.InHand) close();
  else open();
  return close;
}

/** What an answer shows, to decide whether an event concerns it. */
export interface Shown {
  PatNums?: readonly number[];
  /** First and last day, `2026-12-31`. */
  Days?: readonly [string, string];
}

/** Whether the event makes an answer of this operation old. In doubt it does. */
export function makesOld(operation: keyof Operations, event: Event, shown: Shown = {}): boolean {
  const all = tables();
  if (!all) return true;
  return (all.CHANGED_BY[operation] ?? []).some(({ Types, By }) => {
    if (!Types.some((type) => (type.endsWith(".*") ? event.Type.startsWith(type.slice(0, -1)) : event.Type === type)))
      return false;
    if (By === "PatNum" && shown.PatNums && typeof event.PatNum === "number")
      return shown.PatNums.includes(event.PatNum);
    const days = shown.Days;
    if (By === "Day" && days && event.Days) return event.Days.some((day) => day >= days[0] && day <= days[1]);
    return true;
  });
}
