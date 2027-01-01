// SPDX-License-Identifier: AGPL-3.0-or-later
// Which view the book shows. The address says it once a person has chosen; before that it is the one that they used last.
import { useRef } from "react";
import { useClinicHere } from "../../app/clinicHere";
import { useApi } from "../../app/data";
import { isPrefOn } from "../../app/lists";
import { useSave } from "../../app/saving";
import { useSession } from "../../app/session";
import type { BookLists } from "./book/answers";
import { viewsOf } from "./book/view";

/** The view "none": every operatory that isn't hidden. */
export const none = 0;

/** Larger practices take "none" out of the list. Where there are no views it is all there is. */
export const hasNone = (lists: BookLists): boolean =>
  lists.ApptViews.length === 0 || !isPrefOn(lists.Prefs, "EnterpriseNoneApptViewDefaultDisabled");

/**
 * The first of `wanted` that there is, otherwise the practice's first view. One that is gone is never asked for: the API has no
 * appointments for it, and a full day would look empty.
 */
export function viewOf(
  lists: BookLists,
  clinic: number | undefined,
  ...wanted: readonly (number | null | undefined)[]
): number {
  const views = viewsOf(lists, clinic);
  const isThere = (number: number) =>
    number === none ? hasNone(lists) : views.some((one) => one.ApptViewNum === number);
  return (
    wanted.find((one): one is number => one !== undefined && one !== null && isThere(one)) ??
    views[0]?.ApptViewNum ??
    none
  );
}

/** `undefined` until it is known. `keep` notes the choice, so that the book opens with it the next time. */
export function useView(wanted: string | undefined, lists: BookLists | undefined, isOn: boolean) {
  const { session } = useSession();
  const { UserNum } = session.User;
  const isGiven = wanted !== undefined && /^\d+$/.test(wanted);
  // Each clinic has views of its own, and one's last choice among them.
  const clinic = useClinicHere();
  const mine = useApi(
    "listUserodApptViews",
    { Query: { UserNum, ClinicNum: clinic ?? 0 } },
    { isOn: isOn && !isGiven && clinic !== undefined },
  );
  const row = mine.data?.data.Items.find((one) => one.UserNum === UserNum);
  // Taken once: a choice in another window doesn't change what somebody is looking at here.
  const last = useRef<{ clinic: number | undefined; number: number | undefined } | null>(null);
  if (last.current && last.current.clinic !== clinic) last.current = null;
  // Without an answer the book opens all the same. In a row of one's own, nothing is the view "none".
  if (!last.current && (mine.data || mine.error)) last.current = { clinic, number: row && (row.ApptViewNum ?? none) };

  const { save } = useSave("setUserApptView");
  return {
    number:
      !lists || clinic === undefined || !(isGiven || last.current)
        ? undefined
        : viewOf(lists, clinic, isGiven ? Number(wanted) : undefined, last.current?.number),
    // When it can't be noted, nothing is lost that anybody would miss now.
    keep: (ApptViewNum: number) => void save({ Body: { ApptViewNum, ClinicNum: clinic || null } }),
  };
}
