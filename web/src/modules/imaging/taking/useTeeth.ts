// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth of single images, chosen before the exposure. The web server keeps them: an image gets those that stood there when it came, and is filed
// with them. They stay for the next image, as in the Windows app (CaptureSessionController.cs, SetToothNumbers and _toothNumbersSingle).
import { useEffect, useRef, useState } from "react";
import { order } from "../../../api/helper";
import { troubleOf } from "../../../app/problems";
import type { Told } from "./told";

/** They can only change between two images: while one is on its way it must be certain which teeth it gets. */
const between = new Set(["Opening", "Ready", "Failed", "AllTaken"]);

interface Chosen {
  value: string;
  /** What was typed isn't a tooth. Until it is one the next image gets none. */
  fault: string | null;
}
const sentOf = ({ value, fault }: Chosen) => (fault === null ? value : "");

export function useTeeth(series: string, told: Told) {
  const kept = told.teeth;
  /** What somebody has chosen here, until the web server has said the same. */
  const [own, setOwn] = useState<Chosen | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const sending = useRef<{ isBusy: boolean; next: string | null }>({ isBusy: false, next: null });

  /** One after the other, and of several only the last, or an older choice could come after a newer one. */
  const tell = async (teeth: string) => {
    sending.current.next = teeth;
    if (sending.current.isBusy) return;
    sending.current.isBusy = true;
    for (let now: string | null = teeth; now !== null; now = sending.current.next) {
      sending.current.next = null;
      try {
        await order(series, { does: "teeth", given: { ToothNumbers: now } });
        setTrouble(null);
      } catch (error) {
        const { title, text } = troubleOf(error);
        setTrouble([title, text].filter(Boolean).join(". "));
      }
    }
    sending.current.isBusy = false;
  };

  useEffect(() => {
    if (own?.fault === null && own.value === kept) setOwn(null);
  }, [own, kept]);

  const { now, isNow } = told;
  return {
    chosen: own ?? { value: kept, fault: null },
    choose: (value: string, fault: string | null) => {
      const next = { value, fault };
      const isSame = sentOf(next) === sentOf(own ?? { value: kept, fault: null });
      setOwn(next);
      if (!isSame) void tell(sentOf(next));
    },
    isOff: !(isNow && now?.Is === "State" && between.has(now.State)),
    /** What the next image gets, by the web server's word. */
    kept,
    /** Why that isn't what was chosen here. Where only the answer was lost, the web server's word says so. */
    trouble: own && sentOf(own) !== kept ? trouble : null,
    again: () => own && void tell(sentOf(own)),
  };
}
export type Teeth = ReturnType<typeof useTeeth>;
