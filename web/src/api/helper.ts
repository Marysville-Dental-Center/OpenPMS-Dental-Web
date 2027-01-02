// SPDX-License-Identifier: AGPL-3.0-or-later
// Taking X-rays with the helper beside this browser: requests of the web server's own, `/app/helper`, and its stream of a series (docs/web-server.md,
// "Taking X-rays"). They are answered only by a web server that was built with the helper.
import { currentSession, onSession, send } from "./client";

/** A place of the mount, and with how many bits it is taken. */
export interface Slot {
  MountItemNum: number;
  /** Its number in the mount, from 1. */
  Number: number;
  Bits: number;
}

/** Whose a series is and what it was begun with. */
export interface SeriesOf {
  PatNum: number;
  /** Null: single images. */
  MountNum: number | null;
  ImagingDeviceNum: number | null;
  DocCategory: number | null;
  ProvNum: number | null;
  /** All slots of the mount. */
  Slots: readonly Slot[];
  /** Why images are held to 8 bits, as a part of a sentence. Null: none is. */
  Why8Bits: string | null;
  /** Nothing of it runs any more. The web server names it until the sign-out. */
  IsOver?: boolean;
}

export interface Beside {
  /** Null: none was paired with this browser. */
  Helper: { Number: number; Computer: string } | null;
  /** The one that this session has begun last. */
  Series: string | null;
  Of?: SeriesOf | null;
}

export interface SeriesWanted {
  PatNum: number;
  ImagingDeviceNum: number;
  ProvNum?: number;
  /** With `Next`, the empty slots in the order in which they are taken. Without both single images are taken, into `DocCategory`. */
  MountNum?: number;
  Next?: readonly number[];
  DocCategory?: number;
}

/** Why something went wrong. A name that came later with the helper is a text like any other. */
export type Failure =
  | "NoSensor"
  | "InUse"
  | "NoDriver"
  | "NotOpened"
  | "SettingsRefused"
  | "NoImage"
  | "Closed"
  | "Broken"
  | "Incomplete"
  | "Unreadable"
  | "Crashed"
  | "Silent"
  | "HandedOver"
  | "NothingToGive"
  | "NotStored"
  | "DiskFull"
  | (string & {});

/** What is going on, and with which slot. Without a mount `Slot` is null and `Next` empty. */
export type StateLine = {
  Is: "State";
  /** Counts each time that the sensor is made ready. */
  Take: number;
  Slot: Slot | null;
  Next: readonly Slot[];
  /** The sensor's driver is another than that of the test image. */
  IsTestDue: boolean;
  /** After the last slot the sensor stays ready, and each further image goes beside the mount. Not with a helper from before. */
  Extras?: boolean;
} & (
  | { State: "Opening" | "Receiving" | "Storing" | "AllTaken" | "Stopping" }
  /** Only with `SaysSo` the sensor itself says that it is ready. */
  | { State: "Ready"; SaysSo: boolean }
  | { State: "EndWaits"; WasAsked: boolean }
  | {
      State: "Failed";
      Why: Failure;
      Code: number | null;
      MayBeExposed: boolean;
      MayHold: boolean;
      CanAskAgain: boolean;
    }
);

/** `Waits`: a person must look at it, and its slot isn't empty. */
export type ImageLine = {
  Is: "Image";
  Image: string;
  Slot: Slot | null;
  /** So many rows never came: 0 of a whole image. Null: nobody knows. An incomplete one goes into its slot too. */
  MissingRows: number | null;
  /** Of a single image: those that were chosen before it. It is filed with them. */
  ToothNumbers?: string;
  /** Of one without a slot in a series for a mount: its number, as it is called in the chart ("Extra 1"). Null: nobody knows what it is. */
  Extra?: number | null;
} & (
  | { State: "Arrived" | "Waits" }
  /** LacksWord: it is incomplete, and its description in the chart doesn't say so. */
  | { State: "Filed"; DocNum: number; LacksWord: boolean }
);

export type SeriesLine =
  | StateLine
  | ImageLine
  | { Is: "Helper"; IsConnected: boolean }
  /** Which teeth the next single image gets. */
  | { Is: "Teeth"; ToothNumbers: string }
  | { Is: "NotBegun"; Why: "Busy" | "TooLate" | "DiskFull" | (string & {}) }
  | { Is: "Over" };

const secret = () => currentSession()?.CsrfToken;
const at = (series: string, what: string) => `/app/helper/series/${encodeURIComponent(series)}/${what}`;

export async function readBeside(options: { signal?: AbortSignal; background?: boolean } = {}): Promise<Beside> {
  return (await send("GET", "/app/helper", undefined, options, undefined)).json();
}

export async function beginSeries(
  wanted: SeriesWanted,
): Promise<{ Series: string; Slots: readonly Slot[]; Why8Bits: string | null }> {
  return (await send("POST", "/app/helper/series", wanted, {}, secret())).json();
}

/** What a person decides while a series runs. */
export type Order =
  /** All that comes next, in order. `Take` is the one that the page saw: when the helper is further it passes this over. `AtOnce` leaves the slot that is waited for. */
  | { does: "target"; given: { Take: number; Next: readonly number[]; AtOnce: boolean } }
  /** Which teeth the next single image shows, as they are stored: "14,15". The web server keeps them, and the helper hears nothing of them. */
  | { does: "teeth"; given: { ToothNumbers: string } }
  /** A slot of the mount was changed: the web server reads it once more. */
  | { does: "mount" }
  /** After a failure. */
  | { does: "again"; given: { How: "SameImage" | "GoOn" | "EndPart" } }
  /** The second time means more than the first, so this is never sent again by itself. */
  | { does: "stop" };

/** Done is only that it was told. What becomes of it comes by the stream. */
export async function order(series: string, what: Order): Promise<void> {
  await send("POST", at(series, what.does), "given" in what ? what.given : undefined, {}, secret());
}

/** What the page hears of the connection itself, beside the lines. */
export interface SeriesStream {
  /** Everything that holds now is told anew after this. */
  opened(): void;
  line(line: SeriesLine): void;
  /** Nothing comes at the moment. It tries again by itself. */
  broken(): void;
  /** This session has no such series any more, or has itself ended. It doesn't try again. */
  gone(): void;
}

/** Three times as long as the web server lets pass without a word. */
const SILENCE = 15_000;
/** The first wait before another try, in milliseconds, and the longest. */
const waits = [1_000, 15_000] as const;

/**
 * Opens the stream of a series. While it is open the web server counts the page as one that shows the series, and 30 seconds after the last one is gone
 * it ends the series. Gives back what closes it. It closes by itself with the session.
 */
export function openSeries(series: string, stream: SeriesStream, silence: number = SILENCE): () => void {
  const asked = currentSession();
  let source: EventSource | undefined;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let next: ReturnType<typeof setTimeout> | undefined;
  let wait: number = waits[0];
  let isClosed = false;
  /** Whether this web server says at all that it is there. Without that nothing is known of a silence. */
  let saysAlive = false;
  const looking = new AbortController();

  const drop = () => {
    clearTimeout(quiet);
    source?.close();
    source = undefined;
  };
  const close = () => {
    if (isClosed) return;
    isClosed = true;
    clearTimeout(next);
    looking.abort();
    drop();
    unwatch();
  };
  const later = (run: () => void) => {
    next = setTimeout(run, wait);
    wait = Math.min(wait * 2, waits[1]);
  };
  const broke = () => {
    drop();
    stream.broken();
    // The browser would try by itself, but it says to nobody why it couldn't: whether the series is still there is asked first.
    later(() => void look());
  };
  const look = async () => {
    try {
      const { Series } = await readBeside({ signal: looking.signal, background: true });
      if (isClosed) return;
      if (Series === series) return open();
      close();
      stream.gone();
    } catch {
      // The end of the session closes this by itself (`onSession`).
      if (!isClosed) later(() => void look());
    }
  };
  const open = () => {
    const now = new EventSource(`${at(series, "events")}?${new URLSearchParams({ Session: asked?.SessionId ?? "" })}`);
    source = now;
    // A connection that never comes about says nothing either.
    quiet = setTimeout(broke, silence);
    const heard = () => {
      clearTimeout(quiet);
      if (saysAlive) quiet = setTimeout(broke, silence);
    };
    now.onopen = () => {
      if (now !== source) return;
      stream.opened();
      heard();
    };
    now.onerror = () => {
      if (now === source) broke();
    };
    now.addEventListener("helper", ({ data }: MessageEvent<string>) => {
      if (now !== source) return;
      const line = JSON.parse(data) as SeriesLine | { Is: "Alive" };
      wait = waits[0];
      saysAlive ||= line.Is === "Alive";
      heard();
      if (line.Is !== "Alive") stream.line(line);
    });
  };
  const unwatch = onSession((now) => {
    if (now?.SessionId === asked?.SessionId && !now?.InHand) return;
    close();
    // The series ends with the session. The page may still be there when the same person signs in again, and must not show "ready" then.
    stream.gone();
  });
  if (asked && !asked.InHand) open();
  else close();
  return close;
}
