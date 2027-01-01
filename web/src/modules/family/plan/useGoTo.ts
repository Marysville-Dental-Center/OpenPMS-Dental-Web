// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useUnsaved } from "../../../app/panel";

/** For a form that leads to another page once it is saved: it stops being unsaved first, so that nobody is asked about leaving. */
export function useGoTo(isUnsaved: boolean): (to: string, by?: { isInstead?: boolean }) => void {
  const router = useRouter();
  const [next, setNext] = useState<{ to: string; isInstead?: boolean } | null>(null);
  useUnsaved(isUnsaved && next === null);
  useEffect(() => {
    if (!next) return;
    if (next.isInstead) router.history.replace(next.to);
    else router.history.push(next.to);
  }, [next, router]);
  return (to, by = {}) => setNext({ to, ...by });
}
