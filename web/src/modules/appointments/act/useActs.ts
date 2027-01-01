// SPDX-License-Identifier: AGPL-3.0-or-later
// What may be done with an appointment, for a menu or a button. Doing it is `want` in asked.ts.
import { useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import { useToday } from "../../../ui/dates";
import { type Act, type Kind, kindsCharted, type Subject, whyNot } from "./rules";

const waiting: Blocked = { why: "The practice's lists are still being read." };
const none: readonly Kind[] = [];

export interface Acts {
  blocked: (act: Act, one: Subject) => Blocked;
  /** Missed and canceled, as far as the practice charts them. */
  kinds: readonly Kind[];
}

export function useActs(): Acts {
  const today = useToday();
  const rights = useRights();
  const { lists } = useLists("Prefs", "ProcedureCodes");
  return {
    blocked: (act, one) => (lists ? whyNot(act, one, rights, lists, today) : waiting),
    kinds: lists ? kindsCharted(lists.Prefs) : none,
  };
}
