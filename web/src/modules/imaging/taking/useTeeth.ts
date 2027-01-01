// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth of single images, chosen before the exposure. An image gets those that stood there when it came, and they are stored as soon as it is in
// the chart. They stay for the next image, as in the Windows app (CaptureSessionController.cs, SetToothNumbers and _toothNumbersSingle).
import { useEffect, useRef, useState } from "react";
import { ask } from "../../../api/client";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import type { Told } from "./told";

/** `other`: somebody has given it others. `unread`: what was typed wasn't a tooth, so it has none. */
export type TeethOf =
  { teeth: string; is: "waits" | "stored" | "other" | "unread" } | { teeth: string; is: "failed"; why: string };

/** They can only change between two images: while one is on its way it must be certain which teeth it gets. */
const between = new Set(["Opening", "Ready", "Failed", "AllTaken"]);

export function useTeeth(isOn: boolean, told: Told) {
  const [chosen, setChosen] = useState<{ value: string; fault: string | null }>({ value: "", fault: null });
  const [given, setGiven] = useState<ReadonlyMap<string, TeethOf>>(new Map());
  const set = (image: string, one: TeethOf) => setGiven((before) => new Map(before).set(image, one));
  const { save } = useSave("updateDocument");

  const store = async (image: string, docNum: number, teeth: string) => {
    set(image, { teeth, is: "waits" });
    const inputs = { Path: { DocNum: docNum } };
    const failed = (error: unknown) => {
      const { title, text } = troubleOf(error);
      set(image, { teeth, is: "failed", why: [title, text].filter(Boolean).join(". ") });
    };
    try {
      const { Document, ETag } = (await ask("getDocumentView", inputs)).data;
      const there = Document.ToothNumbers ?? "";
      // Also after an answer that was lost. What somebody else has chosen since stays.
      if (there) return set(image, { teeth: there, is: there === teeth ? "stored" : "other" });
      // As its details, for which the right to make images is enough in the first hour.
      const saved = await save(
        { ...inputs, Body: { ToothNumbers: teeth, Reason: "ItemInfo" } },
        { etag: ETag, screens: [{ name: "getDocumentView", inputs }] },
      );
      if (saved.ok) set(image, { teeth, is: "stored" });
      else failed(saved.error);
    } catch (error) {
      failed(error);
    }
  };

  const seen = useRef(new Map<string, TeethOf | null>());
  const begun = useRef(new Set<string>());
  const queue = useRef(Promise.resolve());
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each word about an image, with the teeth of that moment
  useEffect(() => {
    if (!isOn) return;
    for (const line of told.images) {
      if (!seen.current.has(line.Image)) {
        const { value, fault } = chosen;
        const own: TeethOf | null =
          fault !== null ? { teeth: "", is: "unread" } : value ? { teeth: value, is: "waits" } : null;
        seen.current.set(line.Image, own);
        if (own) set(line.Image, own);
      }
      const own = seen.current.get(line.Image);
      if (own?.is !== "waits" || line.State !== "Filed" || begun.current.has(line.Image)) continue;
      begun.current.add(line.Image);
      queue.current = queue.current.then(() => store(line.Image, line.DocNum, own.teeth));
    }
  }, [isOn, told.images]);

  const { now, isNow } = told;
  return {
    chosen,
    choose: (value: string, fault: string | null) => setChosen({ value, fault }),
    isOff: !(isNow && now?.Is === "State" && between.has(now.State)),
    of: given,
    again: (image: string, docNum: number) => {
      const own = given.get(image);
      if (own?.is === "failed") void store(image, docNum, own.teeth);
    },
    /** Some would be lost by leaving the page. One that waits for a person gets its teeth there. */
    isOpen: [...given].some(
      ([image, { is }]) =>
        is === "failed" || (is === "waits" && told.images.some((one) => one.Image === image && one.State !== "Waits")),
    ),
  };
}
export type Teeth = ReturnType<typeof useTeeth>;
