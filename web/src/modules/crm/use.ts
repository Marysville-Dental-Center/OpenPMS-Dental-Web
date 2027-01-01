// SPDX-License-Identifier: AGPL-3.0-or-later
// What every part of the CRM needs: the practice's clock by the server's time, who is who, and what the practice has set.
import { useEffect, useMemo, useState } from "react";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import type { Around } from "./words";

/** What changes the inbox and the lists of contacts. The specification doesn't say it for these operations. */
export const ofInbox = { types: ["comm.inboxitem.*", "comm.contact.*"] } as const;
export const ofCalls = { types: ["comm.call.*"] } as const;

/** The time now by the server's clock, in milliseconds, anew after each `every` of them. */
export function useServerNow(serverTime: string | undefined, every: number): number {
  const ahead = useMemo(() => (serverTime ? Date.parse(serverTime) - Date.now() : 0), [serverTime]);
  const [, turn] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => turn((count) => count + 1), every);
    return () => clearInterval(timer);
  }, [every]);
  return Date.now() + ahead;
}

export interface User {
  number: number;
  name: string;
}

export function useCrmUsers(): { users: readonly User[]; nameOf: (UserNum: number) => string } {
  const { lists } = useLists("Userods");
  const settings = useSettings();
  return useMemo(() => {
    const all = new Map(lists?.Userods.map((one) => [one.UserNum, one.UserName]));
    const left = new Set((settings?.ExcludedUserNames ?? []).map((name) => name.toLowerCase()));
    return {
      users: (lists?.Userods ?? [])
        .filter((one) => !one.IsHidden && !left.has(one.UserName.toLowerCase()))
        .map((one) => ({ number: one.UserNum, name: one.UserName }))
        .toSorted((one, other) => one.name.localeCompare(other.name, "en-US")),
      nameOf: (number) => all.get(number) ?? "",
    };
  }, [lists, settings]);
}

/** Undefined as long as they aren't there, and for whoever may not read them: then no time is colored. */
export function useSettings() {
  return useApi("getCommSettings", {}, { old: { types: ["comm.settings.updated"] } }).data?.data;
}

export function useAround(serverTime: string | undefined, every = 30_000): Around {
  const inPractice = useInPractice();
  const { nameOf } = useCrmUsers();
  const now = useServerNow(serverTime, every);
  return useMemo(() => ({ inPractice, now, user: nameOf }), [inPractice, now, nameOf]);
}
