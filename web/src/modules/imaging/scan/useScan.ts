// SPDX-License-Identifier: AGPL-3.0-or-later
// Paper on its way from a scanner in the network into a patient's images (docs/pages/scan.md). The pages are in the web server's memory until they
// are filed; what somebody has done with them stands here. The patient is the one for whom Scan was pressed, as in ControlImages.Scan.cs.
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ApiError, currentSession } from "../../../api/client";
import {
  beginScan,
  dropScan,
  type Filing,
  fileScan,
  onScan,
  openScanIn,
  readScan,
  type Scan,
  type ScanWanted,
  stopScan,
} from "../../../api/scans";
import { readAgain } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { mayBeDone } from "../../../app/saving";
import { listOf } from "../changes/shown";
import { type Beside, useBeside } from "../useBeside";
import { useWho } from "../who";
import { leaveOut, move, pagesWords, type ScannedPage, toFile, turn, withNew } from "./pages";

/** So often the page asks by itself while the scanner works, should the stream of events be interrupted. */
const PAUSE = 2000;
/** The web server keeps pages that nobody touches for 15 minutes; 5 before that it is said. */
const SOON = 10 * 60_000;

export interface Now {
  scan: Scan | null;
  /** In the order in which they will be filed. */
  pages: readonly ScannedPage[];
  /** They were there when somebody began here, so they may be another patient's. */
  isFound: boolean;
  doing: "beginning" | "stopping" | "filing" | null;
  /** What the last press came to. */
  error: unknown;
  /** Nobody knows whether they are filed. Only the same can be sent again. */
  sent: Omit<Filing, "PatNum" | "Pages"> | null;
  /** The web server has them no more. */
  isGone: boolean;
  /** Nobody has touched them for long. */
  isSoonGone: boolean;
  /** It didn't answer when the page last asked how far the scanner is. */
  isAway: boolean;
}
const nothing: Now = {
  scan: null,
  pages: [],
  isFound: false,
  doing: null,
  error: null,
  sent: null,
  isGone: false,
  isSoonGone: false,
  isAway: false,
};

export interface Scanning extends Beside {
  shown: () => Now;
  subscribe: (listener: () => void) => () => void;
  begin: (scanner: string, wanted: Omit<ScanWanted, "ScanId">) => Promise<void>;
  stop: () => Promise<void>;
  turn: (number: number) => void;
  leaveOut: (number: number) => void;
  move: (number: number, by: -1 | 1) => void;
  /** Somebody is still at it. */
  touch: () => void;
  /** Takes the pages from before, which `error` names. */
  takeFound: () => Promise<void>;
  file: (about: Omit<Filing, "PatNum" | "Pages">) => Promise<void>;
  /** Without a question. */
  drop: () => void;
}

export const isRunning = ({ scan, doing }: Now): boolean => scan?.Is === "Running" || doing === "beginning";
/** Pages that only the web server's memory has. */
export const unfiled = ({ scan, pages, isGone }: Now): number => (isGone || scan?.Is === "Filed" ? 0 : pages.length);

const isGoneBy = (error: unknown) => error instanceof ApiError && error.code === "no_such_scan";

/** `start` makes the work and gives it to `open`, which shows its panel and says whether it did. Null: one is open already. */
export function useScan(patNum: number) {
  const tell = useTell();
  const memory = useQueryClient();
  const who = useRef("");
  who.current = useWho(patNum);
  const [item, setItem] = useState<Scanning | null>(null);
  useBeside(item);

  return async (
    open: (work: Scanning) => Promise<boolean>,
    onFiled: (docNum: number, pages: number) => void,
  ): Promise<void> => {
    if (item && item.panels > 0) return;
    const session = currentSession();
    const forWhom = who.current;
    let now = nothing;
    let isLeft = false;
    let poll: ReturnType<typeof setTimeout> | undefined;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const listeners = new Set<() => void>();
    const set = (change: Partial<Now>) => {
      now = { ...now, ...change };
      clearTimeout(poll);
      if (!isLeft && now.scan?.Is === "Running") poll = setTimeout(() => void look({ background: true }), PAUSE);
      for (const listener of listeners) listener();
    };
    const touched = () => {
      clearTimeout(soon);
      if (now.isSoonGone) set({ isSoonGone: false });
      if (!isLeft) soon = setTimeout(() => unfiled(now) > 0 && set({ isSoonGone: true }), SOON);
    };
    const take = (scan: Scan) => {
      if (isLeft || (now.scan && now.scan.ScanId !== scan.ScanId)) return;
      touched();
      if (now.isAway) set({ isAway: false });
      // Of two answers the one with more pages is the newer one.
      if (scan.Is !== "Filed" && scan.Pages < now.pages.length) return;
      set({ scan, pages: withNew(now.pages, scan.Pages) });
    };
    const failed = (error: unknown, more: Partial<Now> = {}) =>
      set({ doing: null, error, ...(isGoneBy(error) && { isGone: true }), ...more });
    const look = async (how: { background?: boolean } = {}) => {
      const id = now.scan?.ScanId;
      if (!id) return;
      try {
        take(await readScan(id, how));
      } catch (error) {
        if (isLeft) return;
        if (isGoneBy(error)) failed(error);
        // It may be there again at the next look.
        else set({ isAway: true });
      }
    };
    /** The events of another window's scan have another number. */
    const unhear = onScan((scan) => now.scan?.ScanId === scan.ScanId && take(scan));
    const end = () => {
      isLeft = true;
      unhear();
      clearTimeout(poll);
      clearTimeout(soon);
      setItem((before) => (before === own ? null : before));
    };
    const dropIt = (id: string) => void dropScan(id).catch(() => {});

    const own: Scanning = {
      panels: 0,
      shown: () => now,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      begin: async (scanner, wanted) => {
        if (now.doing) return;
        set({ doing: "beginning", error: null });
        const before = now.scan?.ScanId;
        try {
          const ScanId = await beginScan(scanner, { ...wanted, ...(before && { ScanId: before }) });
          if (isLeft) return dropIt(ScanId);
          set({ doing: null, scan: { ScanId, Pages: now.pages.length, Is: "Running" } });
          touched();
          await look();
        } catch (error) {
          if (!isLeft) failed(error);
        }
      },
      stop: async () => {
        const id = now.scan?.ScanId;
        if (!id || now.doing) return;
        set({ doing: "stopping", error: null });
        try {
          await stopScan(id);
          if (isLeft) return;
          set({ doing: null });
          await look();
        } catch (error) {
          if (!isLeft) failed(error);
        }
      },
      turn: (number) => set({ pages: turn(now.pages, number) }),
      leaveOut: (number) => set({ pages: leaveOut(now.pages, number) }),
      move: (number, by) => set({ pages: move(now.pages, number, by) }),
      touch: () => void look(),
      takeFound: async () => {
        const id = openScanIn(now.error);
        if (!id || now.doing) return;
        try {
          const scan = await readScan(id, {});
          if (isLeft) return;
          set({ error: null, isFound: true, scan: null, pages: [] });
          take(scan);
        } catch (error) {
          // They have gone meanwhile, so there is room for new ones.
          if (!isLeft) set({ error: isGoneBy(error) ? null : error });
        }
      },
      file: async (about) => {
        const id = now.scan?.ScanId;
        if (!id || now.doing) return;
        const Pages = toFile(now.pages);
        set({ doing: "filing", error: null });
        try {
          const DocNum = await fileScan(id, { PatNum: patNum, ...about, Pages });
          // To nobody who has signed in meanwhile.
          if (currentSession() !== session) return;
          readAgain(memory, [listOf(patNum).name, listOf(patNum).inputs]);
          if (isLeft)
            return tell({ kind: "done", text: `${pagesWords(Pages.length)} were filed in the images of ${forWhom}.` });
          set({ doing: null, sent: null, scan: { ScanId: id, Pages: 0, Is: "Filed", DocNum } });
          onFiled(DocNum, Pages.length);
        } catch (error) {
          const isInDoubt = mayBeDone(error);
          if (!isLeft) return failed(error, { sent: isInDoubt || (now.sent && isGoneBy(error)) ? about : null });
          if (currentSession() !== session) return;
          const { title, text } = troubleOf(error);
          tell({
            kind: "danger",
            text: isInDoubt
              ? `Nobody knows whether the scanned pages were filed in the images of ${forWhom}. Look there before you scan them again.`
              : `The scanned pages for ${forWhom} weren't filed. ${title}. ${text} They are still there for a few minutes: press Scan.`,
          });
        }
      },
      drop: () => {
        const id = now.scan?.ScanId;
        if (id && !now.isGone) dropIt(id);
        set({ ...nothing });
        clearTimeout(soon);
      },
      leave: () => {
        const { scan, doing, sent, isGone } = now;
        end();
        // What is being filed goes to its end, and what may be filed isn't thrown away: the web server drops it by itself.
        if (!scan || doing === "filing" || sent || isGone || scan.Is === "Filed" || currentSession() !== session)
          return;
        dropIt(scan.ScanId);
      },
    };
    if (await open(own)) setItem(own);
    else end();
  };
}
