// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useUnsaved } from "../../../app/panel";

interface GoTo {
  /** `onThere`: a panel belongs to its page, so one for the next page opens once that is there. */
  goTo: (to: string, by?: { isInstead?: boolean; onThere?: () => void }) => void;
  /** For the panel around the form, which asks by itself too: no more, once it leads on. */
  isUnsaved: boolean;
}

/** For a form that leads to another page once it is saved: it stops being unsaved first, so that nobody is asked about leaving. */
export function useGoTo(isTyped: boolean): GoTo {
  const router = useRouter();
  const [next, setNext] = useState<{ to: string; isInstead?: boolean; onThere?: () => void } | null>(null);
  const isUnsaved = isTyped && next === null;
  useUnsaved(isUnsaved);
  useEffect(() => {
    if (!next) return;
    const { onThere } = next;
    if (onThere) {
      const stop = router.history.subscribe(() => {
        stop();
        onThere();
      });
    }
    if (next.isInstead) router.history.replace(next.to);
    else router.history.push(next.to);
  }, [next, router]);
  return { goTo: (to, by = {}) => setNext({ to, ...by }), isUnsaved };
}
