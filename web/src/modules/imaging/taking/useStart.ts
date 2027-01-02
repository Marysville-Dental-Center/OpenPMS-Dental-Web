// SPDX-License-Identifier: AGPL-3.0-or-later
// The beginning of a series: the mount is made where there is none yet, then the helper is told. Each step happens once, also when its answer is lost.
import { useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import { beginSeries, readBeside, type SeriesOf } from "../../../api/helper";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { imageAt, seen } from "../changes/mounts";
import { refusalForLog, refusalOf } from "./refusals";
import { emptyOf } from "./slots";
import { useTakeBackMount } from "./useEmptyMount";
import type { Retake } from "./useWanted";

export type Into =
  | { is: "layout"; number: number; category: number | null }
  /** `retake`: only that slot, and the image in it goes beside the mount first. */
  | { is: "mount"; number: number; retake?: Retake }
  | { is: "single"; category: number };

export interface Begun {
  series: string;
  of: SeriesOf;
  /** The layout of which its mount was made just now. */
  layout?: number;
}

export function useStart(patNum: number, onBegun: (begun: Begun) => void) {
  const { save } = useSave("createMountFromDef");
  const { save: saveRetake } = useSave("retakeMountImage");
  const takeBack = useTakeBackMount(patNum);
  /** The same mount for the same layout until a series has begun with it: a second press after a refusal makes no second one. */
  const keys = useRef(new Map<number, string>());
  const isUnderWay = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);

  const make = async (number: number, category: number | null): Promise<number> => {
    const MountKey = keys.current.get(number) ?? crypto.randomUUID();
    keys.current.set(number, MountKey);
    const made = await save({
      Body: { PatNum: patNum, MountDefNum: number, MountKey, ...(category !== null && { DocCategory: category }) },
    });
    if (!made.ok) {
      // It was made and somebody has deleted it since: the next press makes another.
      if (made.error instanceof ApiError && made.error.status === 404) keys.current.delete(number);
      const { title, text } = troubleOf(made.error);
      const isLost = !(made.error instanceof ApiError) || made.error.status >= 500 || made.error.status === 0;
      throw new Stop(
        isLost
          ? "The answer was lost, so nobody knows whether the mount was made. Press the same once more: it is made only once."
          : `The mount wasn't made. ${title}. ${text}`,
      );
    }
    return made.data.MountNum ?? 0;
  };

  /** Never the other way around, or an image could come for a slot that isn't free (CaptureSessionController.Retake.cs, RetakeAtStart). */
  const free = async (MountNum: number, { image, order }: Retake) => {
    if (!image) throw new Stop(`Slot ${order} has an image again. Look at the mount first.`);
    const moved = await saveRetake(
      { Path: { MountNum }, Body: { Document: seen(image), Session: "Xray" } },
      { screens: [{ name: "getMountView", inputs: { Path: { MountNum } } }] },
    );
    if (moved.ok) return;
    const { title, text } = troubleOf(moved.error);
    throw new Stop(`The image of slot ${order} wasn't moved, and no series has begun. ${title}. ${text}`.trim());
  };

  const once = async (run: () => Promise<void>) => {
    if (isUnderWay.current) return;
    isUnderWay.current = true;
    setBusy(true);
    setTrouble(null);
    try {
      await run();
    } catch (error) {
      setTrouble(error instanceof Stop ? error.message : refusalOf(error));
    } finally {
      isUnderWay.current = false;
      setBusy(false);
    }
  };

  const start = (into: Into, { device, provider }: { device: number; provider: number }) =>
    once(async () => {
      const from = { PatNum: patNum, ImagingDeviceNum: device, ...(provider !== 0 && { ProvNum: provider }) };
      const of = { PatNum: patNum, ImagingDeviceNum: device, ProvNum: provider || null, IsOver: false };
      const before = (await readBeside()).Series;
      const made = into.is === "layout" && { layout: into.number };
      let MountNum: number | null = null;
      let target: { MountNum: number; Next: number[] } | { DocCategory: number };
      if (into.is === "single") target = { DocCategory: into.category };
      else {
        MountNum = into.is === "mount" ? into.number : await make(into.number, into.category);
        const view = (await ask("getMountView", { Path: { MountNum } })).data;
        if (view.Mount.PatNum !== patNum) throw new Stop("This mount belongs to another patient now. Choose another.");
        const retake = into.is === "mount" ? into.retake : undefined;
        if (retake && imageAt(view, retake.slot)) await free(MountNum, retake);
        const Next = retake ? [retake.slot] : emptyOf(view);
        if (Next.length === 0) throw new Stop("This mount is full by now. Choose another.");
        target = { MountNum, Next };
      }
      try {
        const { Series, Slots, Why8Bits } = await beginSeries({ ...from, ...target });
        const DocCategory = into.is === "single" ? into.category : null;
        onBegun({ series: Series, of: { ...of, MountNum, DocCategory, Slots, Why8Bits }, ...made });
      } catch (error) {
        if (error instanceof ApiError && error.status < 500 && error.status > 0) {
          // None has begun, so the mount that was made for it goes again. The next press makes another, or takes this one if it is still there.
          if (into.is === "layout" && MountNum !== null && (await takeBack(MountNum, refusalForLog(error))))
            keys.current.delete(into.number);
          throw error;
        }
        // Nobody knows. What the web server says now does.
        const now = await readBeside().catch(() => null);
        const isOurs = now?.Of?.PatNum === patNum && now.Of.MountNum === MountNum && !now.Of.IsOver;
        if (now?.Series && now.Series !== before && now.Of && isOurs)
          onBegun({ series: now.Series, of: now.Of, ...made });
        // One that has begun and can't be told for this one is no reason to say that none has.
        else
          throw new Stop(
            now && (now.Series === before || now.Of?.IsOver)
              ? "The answer was lost, and no series has begun. Press Start once more."
              : "The answer was lost, so nobody knows whether the series has begun. Do not expose. Look at the helper's window on this computer.",
          );
      }
      if (into.is === "layout") keys.current.delete(into.number);
    });
  const makeOnly = (number: number, category: number | null, onMade: (mountNum: number) => void) =>
    once(async () => {
      const mountNum = await make(number, category);
      keys.current.delete(number);
      onMade(mountNum);
    });
  return { start, makeOnly, isBusy, trouble };
}

/** A reason in words of its own. */
class Stop extends Error {}
